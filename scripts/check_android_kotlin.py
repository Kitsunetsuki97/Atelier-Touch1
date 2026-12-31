#!/usr/bin/env python3
"""Pre-push & CI Kotlin/Compose/NDK verifier for Atelier Touch (com.ateliertouch.studio).

Catches Kotlin/Compose compilation bugs in <1s even without an Android SDK:
  - Unbalanced delimiters ({}, (), [])
  - Invalid enum entries (ActiveModal.*, DrawerTab.*, ToolMode.*, etc.)
  - Invalid NativeEngineBridge / StudioCatalog / StudioPresets constants & members
  - Invalid property accesses on StudioPalette, EngineSnapshot, LayerUiInfo,
    ProjectEntry, StudioExtendedCallbacks, and typed StudioUiState sub-objects
  - Cross-file calls to file-private functions/values
  - Unresolved *Glyph() calls
  - Positional StudioChip() calls or unknown/missing named arguments
  - Missing Compose / Material3 / Foundation / Graphics / Math imports
  - 6-digit Color(0xRRGGBB) hex typos
  - Forbidden WebView / Capacitor / Cordova references
  - 16 KB ELF page alignment & arm64-v8a / armeabi-v7a / x86_64 ABI config

Pass --compile to also run `./gradlew :app:compileDebugKotlin` when JDK + Android SDK exist.
"""

from __future__ import annotations

import glob
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KT_DIR = os.path.join(ROOT, "android", "app", "src", "main", "java", "com", "ateliertouch", "studio")
CMAKE_PATH = os.path.join(ROOT, "android", "app", "src", "main", "cpp", "CMakeLists.txt")
GRADLE_PATH = os.path.join(ROOT, "android", "app", "build.gradle")
if not os.path.exists(GRADLE_PATH):
    GRADLE_PATH = os.path.join(ROOT, "android", "app", "build.gradle.kts")


def strip_comments_and_strings(src: str) -> str:
    out: list[str] = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        if c == "/" and i + 1 < n and src[i + 1] == "/":
            while i < n and src[i] != "\n":
                i += 1
            out.append("\n")
        elif c == "/" and i + 1 < n and src[i + 1] == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                if src[i] == "\n":
                    out.append("\n")
                i += 1
            i += 2
        elif c == '"' and i + 2 < n and src[i : i + 3] == '"""':
            i += 3
            while i + 2 < n and src[i : i + 3] != '"""':
                if src[i] == "\n":
                    out.append("\n")
                i += 1
            i += 3
            out.append('""')
        elif c == '"':
            i += 1
            while i < n and src[i] != '"':
                i += 2 if src[i] == "\\" else 1
            i += 1
            out.append('""')
        elif c == "'":
            i += 1
            while i < n and src[i] != "'":
                i += 2 if src[i] == "\\" else 1
            i += 1
            out.append("''")
        else:
            out.append(c)
            i += 1
    return "".join(out)


def split_top_level_commas(sig: str) -> list[str]:
    parts: list[str] = []
    cur: list[str] = []
    dp = db = dc = da = 0
    i = 0
    while i < len(sig):
        ch = sig[i]
        if ch == "-" and i + 1 < len(sig) and sig[i + 1] == ">":
            cur.append("->")
            i += 2
            continue
        if ch == "(":
            dp += 1
        elif ch == ")":
            dp -= 1
        elif ch == "[":
            db += 1
        elif ch == "]":
            db -= 1
        elif ch == "{":
            dc += 1
        elif ch == "}":
            dc -= 1
        elif ch == "<":
            da += 1
        elif ch == ">" and da > 0:
            da -= 1
        if ch == "," and dp == 0 and db == 0 and dc == 0 and da == 0:
            parts.append("".join(cur).strip())
            cur = []
        else:
            cur.append(ch)
        i += 1
    tail = "".join(cur).strip()
    if tail:
        parts.append(tail)
    return parts


def get_class_fields(clean_files: dict[str, str], cname: str) -> set[str]:
    fields: set[str] = set()
    for clean in clean_files.values():
        for m in re.finditer(rf"\bclass\s+{re.escape(cname)}\b", clean):
            j = m.end()
            while j < len(clean) and clean[j] in " \t\n\r":
                j += 1
            if j < len(clean) and clean[j] == "(":
                d, k = 1, j + 1
                while k < len(clean) and d > 0:
                    if clean[k] == "(":
                        d += 1
                    elif clean[k] == ")":
                        d -= 1
                    k += 1
                fields.update(re.findall(r"\b(?:val|var)\s+([a-zA-Z_]\w*)", clean[j + 1 : k - 1]))
                j = k
            while j < len(clean) and clean[j] not in "{;\n":
                j += 1
            if j < len(clean) and clean[j] == "{":
                d, k = 1, j + 1
                while k < len(clean) and d > 0:
                    if clean[k] == "{":
                        d += 1
                    elif clean[k] == "}":
                        d -= 1
                    k += 1
                fields.update(re.findall(r"\b(?:val|var|fun)\s+([a-zA-Z_]\w*)", clean[j + 1 : k - 1]))
    return fields


def get_enums(clean_files: dict[str, str]) -> dict[str, set[str]]:
    enums: dict[str, set[str]] = {}
    for clean in clean_files.values():
        for m in re.finditer(r"\benum\s+class\s+([A-Z]\w*)\s*(?:\([^)]*\))?\s*\{", clean):
            ename = m.group(1)
            d, j = 1, m.end()
            while j < len(clean) and d > 0:
                if clean[j] == "{":
                    d += 1
                elif clean[j] == "}":
                    d -= 1
                j += 1
            body = clean[m.end() : j - 1].split(";")[0]
            entries = set()
            for part in split_top_level_commas(body):
                em = re.match(r"^(?:@\w+(?:\([^)]*\))?\s*)*([A-Z][A-Z0-9_]*)\b", part.strip())
                if em:
                    entries.add(em.group(1))
            enums.setdefault(ename, set()).update(entries)
    return enums


def run_static_checks() -> list[str]:
    kt_files = sorted(glob.glob(os.path.join(KT_DIR, "*.kt")))
    if not kt_files:
        return [f"[SETUP] No .kt files found in {KT_DIR}"]

    raw_files = {os.path.basename(p): open(p, encoding="utf-8").read() for p in kt_files}
    clean_files = {fn: strip_comments_and_strings(raw) for fn, raw in raw_files.items()}

    errors: list[str] = []
    private_syms: dict[str, set[str]] = {}
    public_syms: set[str] = set()

    enums = get_enums(clean_files)
    pal_f = get_class_fields(clean_files, "StudioPalette")
    sn_f = get_class_fields(clean_files, "EngineSnapshot")
    lay_f = get_class_fields(clean_files, "LayerUiInfo")
    proj_f = get_class_fields(clean_files, "ProjectEntry")
    ext_f = get_class_fields(clean_files, "StudioExtendedCallbacks")

    neb_consts = set(re.findall(r"\b(?:const\s+)?val\s+([A-Z0-9_]+)\b", clean_files.get("NativeEngineBridge.kt", "")))
    cat_members = set(re.findall(r"\b(?:const\s+val|val|fun)\s+([A-Za-z0-9_]+)", clean_files.get("StudioCatalog.kt", "")))
    pre_members = set(re.findall(r"\b(?:const\s+val|val|fun)\s+([A-Za-z0-9_]+)", clean_files.get("StudioPresets.kt", "")))

    # Map StudioUiState sub-object fields -> class names
    sub_types: dict[str, str] = {}
    for m in re.finditer(r"\bval\s+([a-zA-Z_]\w*)\s*:\s*([A-Z]\w*)", clean_files.get("StudioModels.kt", "")):
        sub_types[m.group(1)] = m.group(2)
    class_field_cache: dict[str, set[str]] = {}

    # 1. Per-file syntax, visibility collection, property, enum & hygiene checks
    for fn, clean in clean_files.items():
        raw = raw_files[fn]

        # Delimiter balance
        stack: list[tuple[str, int]] = []
        pairs = {")": "(", "]": "[", "}": "{"}
        line = 1
        for ch in clean:
            if ch == "\n":
                line += 1
            elif ch in "([{":
                stack.append((ch, line))
            elif ch in ")]}":
                if not stack or stack[-1][0] != pairs[ch]:
                    errors.append(f"[BALANCE] {fn}:{line} unexpected '{ch}'")
                    break
                stack.pop()
        if stack:
            errors.append(f"[BALANCE] {fn} unclosed delimiters: {stack[:5]}")

        # Top-level symbol visibility collection
        for m in re.finditer(
            r"(?m)^(?:@\w+(?:\([^)]*\))?\s*\n)*\s*(private|internal|public)?\s*(?:suspend\s+|inline\s+)?(fun|val|var|class|data\s+class|enum\s+class|object)\s+([A-Za-z_][A-Za-z0-9_]*)",
            clean,
        ):
            vis, _, name = m.group(1), m.group(2), m.group(3)
            if vis == "private":
                private_syms.setdefault(name, set()).add(fn)
            else:
                public_syms.add(name)

        # StudioChip positional argument check
        for m in re.finditer(r"(?<!fun\s)\bStudioChip\s*\(", clean):
            pos, depth = m.end(), 1
            j = pos
            while j < len(clean) and depth > 0:
                if clean[j] == "(":
                    depth += 1
                elif clean[j] == ")":
                    depth -= 1
                j += 1
            args_str = clean[pos : j - 1].strip()
            if args_str and not re.match(r"^(label|selected|palette|onClick|modifier)\s*=", args_str):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[STUDIOCHIP_POS] {fn}:{ln} positional StudioChip arg: {args_str[:60]!r}")

        # Enum member verification
        for ename, valid_entries in enums.items():
            for m in re.finditer(rf"(?<![.\w]){re.escape(ename)}\.([A-Z][A-Z0-9_]*)\b", clean):
                val = m.group(1)
                if val not in valid_entries:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(f"[BAD_ENUM] {fn}:{ln} {ename}.{val} (valid: {sorted(valid_entries)})")

        # NativeEngineBridge / StudioCatalog / StudioPresets checks
        if neb_consts:
            for m in re.finditer(r"\bNativeEngineBridge\.([A-Z][A-Z0-9_]+)\b", clean):
                if m.group(1) not in neb_consts:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(f"[BAD_NEB_CONST] {fn}:{ln} NativeEngineBridge.{m.group(1)}")
        if cat_members:
            for m in re.finditer(r"\bStudioCatalog\.([A-Za-z_][A-Za-z0-9_]*)\b", clean):
                if m.group(1) not in cat_members:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(f"[BAD_CATALOG] {fn}:{ln} StudioCatalog.{m.group(1)}")
        if pre_members:
            for m in re.finditer(r"\bStudioPresets\.([A-Za-z_][A-Za-z0-9_]*)\b", clean):
                if m.group(1) not in pre_members:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(f"[BAD_PRESETS] {fn}:{ln} StudioPresets.{m.group(1)}")

        # Typed property checks
        for m in re.finditer(r"(?<![\w.])palette\.([a-zA-Z_]\w*)", clean):
            prop = m.group(1)
            if prop not in pal_f and prop not in ("let", "also", "apply", "run", "copy", "name", "colors", "id"):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_PALETTE_PROP] {fn}:{ln} palette.{prop}")

        for m in re.finditer(r"\bstate\.snapshot\.([a-zA-Z_]\w*)", clean):
            if m.group(1) not in sn_f:
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_SNAPSHOT_PROP] {fn}:{ln} state.snapshot.{m.group(1)}")

        for m in re.finditer(r"(?<![\w.])ext\.([a-zA-Z_]\w*)", clean):
            if m.group(1) not in ext_f and m.group(1) not in ("let", "also", "apply", "run", "copy"):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_EXT_PROP] {fn}:{ln} ext.{m.group(1)}")

        for m in re.finditer(r"(?<![\w.])(?:layer|activeLayer)\.([a-zA-Z_]\w*)", clean):
            if m.group(1) not in lay_f and m.group(1) not in ("let", "also", "apply", "run", "copy", "equals", "hashCode", "toString"):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_LAYER_PROP] {fn}:{ln} {m.group(0)}")

        for m in re.finditer(r"(?<![\w.])(?:proj|project)\.([a-zA-Z_]\w*)", clean):
            if m.group(1) not in proj_f and m.group(1) not in ("let", "also", "apply", "run", "copy", "equals", "hashCode", "toString"):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_PROJECT_PROP] {fn}:{ln} {m.group(0)}")

        for m in re.finditer(r"\bstate\.([a-zA-Z_]\w*)\.([a-zA-Z_]\w*)", clean):
            sub, prop = m.group(1), m.group(2)
            tname = sub_types.get(sub)
            if not tname or tname in ("String", "Int", "Float", "Double", "Boolean", "Long", "List", "Set", "Map", "Bitmap"):
                continue
            if tname not in class_field_cache:
                class_field_cache[tname] = get_class_fields(clean_files, tname)
            fields = class_field_cache[tname]
            if fields and prop not in fields and prop not in ("let", "also", "apply", "run", "copy", "equals", "hashCode", "toString", "name", "ordinal"):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[BAD_SUBPROP] {fn}:{ln} state.{sub}.{prop} (type {tname})")

        # 6-digit Color(0xRRGGBB) hex check
        for m in re.finditer(r"\bColor\(\s*0x([0-9a-fA-F]+)\s*\)", clean):
            if len(m.group(1)) != 8:
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[COLOR_HEX] {fn}:{ln} Color(0x{m.group(1)}) should be 8-digit ARGB")

        # Missing Compose/Foundation/Material3/Math imports
        imports = set(re.findall(r"(?m)^import\s+([\w.*]+)", raw))

        def has_imp(req: str) -> bool:
            if req in imports:
                return True
            return (req.rsplit(".", 1)[0] + ".*") in imports

        ext_imports = {
            "navigationBarsPadding": "androidx.compose.foundation.layout.navigationBarsPadding",
            "statusBarsPadding": "androidx.compose.foundation.layout.statusBarsPadding",
            "displayCutoutPadding": "androidx.compose.foundation.layout.displayCutoutPadding",
            "widthIn": "androidx.compose.foundation.layout.widthIn",
            "heightIn": "androidx.compose.foundation.layout.heightIn",
            "fillMaxHeight": "androidx.compose.foundation.layout.fillMaxHeight",
            "verticalScroll": "androidx.compose.foundation.verticalScroll",
            "horizontalScroll": "androidx.compose.foundation.horizontalScroll",
            "shadow": "androidx.compose.ui.draw.shadow",
            "clip": "androidx.compose.ui.draw.clip",
        }
        for ext_fn, req in ext_imports.items():
            if re.search(rf"\.{ext_fn}\s*\(", clean) and not has_imp(req):
                errors.append(f"[MISSING_IMPORT] {fn} uses .{ext_fn}() without {req}")
        if re.search(r"(?:Modifier|\))\s*\.\s*rotate\s*\(", clean) and not has_imp("androidx.compose.ui.draw.rotate"):
            errors.append(f"[MISSING_IMPORT] {fn} uses Modifier.rotate() without androidx.compose.ui.draw.rotate")

        sym_imports = {
            "Slider": "androidx.compose.material3.Slider",
            "SliderDefaults": "androidx.compose.material3.SliderDefaults",
            "Switch": "androidx.compose.material3.Switch",
            "SwitchDefaults": "androidx.compose.material3.SwitchDefaults",
            "OutlinedTextField": "androidx.compose.material3.OutlinedTextField",
            "MutableInteractionSource": "androidx.compose.foundation.interaction.MutableInteractionSource",
            "FontFamily": "androidx.compose.ui.text.font.FontFamily",
            "TextAlign": "androidx.compose.ui.text.style.TextAlign",
            "TextOverflow": "androidx.compose.ui.text.style.TextOverflow",
            "StrokeCap": "androidx.compose.ui.graphics.StrokeCap",
            "StrokeJoin": "androidx.compose.ui.graphics.StrokeJoin",
            "CornerRadius": "androidx.compose.ui.geometry.CornerRadius",
            "AnimatedContent": "androidx.compose.animation.AnimatedContent",
            "AnimatedVisibility": "androidx.compose.animation.AnimatedVisibility",
            "animateColorAsState": "androidx.compose.animation.animateColorAsState",
            "animateFloatAsState": "androidx.compose.animation.core.animateFloatAsState",
            "slideInVertically": "androidx.compose.animation.slideInVertically",
            "slideOutVertically": "androidx.compose.animation.slideOutVertically",
            "scaleIn": "androidx.compose.animation.scaleIn",
            "scaleOut": "androidx.compose.animation.scaleOut",
            "expandVertically": "androidx.compose.animation.expandVertically",
            "shrinkVertically": "androidx.compose.animation.shrinkVertically",
            "togetherWith": "androidx.compose.animation.togetherWith",
        }
        for sym, req in sym_imports.items():
            if re.search(rf"(?<![.\w]){sym}(?![\w])", clean) and not has_imp(req):
                errors.append(f"[MISSING_IMPORT] {fn} uses {sym} without {req}")

        # Forbidden WebView / Capacitor / Cordova check
        for bad in ("android.webkit", "WebView", "Capacitor", "Cordova", "org.apache.cordova"):
            if bad in raw:
                errors.append(f"[FORBIDDEN] {fn} contains '{bad}'")

    # 2. Cross-file private symbol access & unresolved *Glyph() calls
    for fn, clean in clean_files.items():
        for sym, def_files in private_syms.items():
            if sym in public_syms or fn in def_files:
                continue
            for m in re.finditer(rf"\b{re.escape(sym)}\s*\(", clean):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[PRIVATE_CROSS_FILE] {fn}:{ln} calls private '{sym}' from {sorted(def_files)}")

        for m in re.finditer(r"(?<!fun\s)\b([A-Z][A-Za-z0-9_]*Glyph)\s*\(", clean):
            g = m.group(1)
            if g not in public_syms and fn not in private_syms.get(g, set()):
                ln = clean[: m.start()].count("\n") + 1
                errors.append(f"[UNRESOLVED_GLYPH] {fn}:{ln} calls unresolved '{g}'")

    # 2b. Data class constructor & top-level Composable parameter/trailing-lambda checks + return@Label inside named lambdas
    def find_matching_paren(src: str, start_idx: int) -> int:
        d = 0
        for idx in range(start_idx, len(src)):
            if src[idx] == "(":
                d += 1
            elif src[idx] == ")":
                d -= 1
                if d == 0:
                    return idx
        return -1

    def split_call_args(body: str) -> list[str]:
        parts: list[str] = []
        cur: list[str] = []
        dp = db = dc = 0
        for ch in body:
            if ch == "(":
                dp += 1
            elif ch == ")":
                dp -= 1
            elif ch == "[":
                db += 1
            elif ch == "]":
                db -= 1
            elif ch == "{":
                dc += 1
            elif ch == "}":
                dc -= 1
            if ch == "," and dp == 0 and db == 0 and dc == 0:
                parts.append("".join(cur).strip())
                cur = []
            else:
                cur.append(ch)
        tail = "".join(cur).strip()
        if tail:
            parts.append(tail)
        return parts

    def has_default_val(chunk: str) -> bool:
        dp = db = dc = da = 0
        i = 0
        while i < len(chunk):
            ch = chunk[i]
            if ch == "-" and i + 1 < len(chunk) and chunk[i + 1] == ">":
                i += 2
                continue
            if ch == "(":
                dp += 1
            elif ch == ")":
                dp -= 1
            elif ch == "[":
                db += 1
            elif ch == "]":
                db -= 1
            elif ch == "{":
                dc += 1
            elif ch == "}":
                dc -= 1
            elif ch == "<":
                da += 1
            elif ch == ">" and da > 0:
                da -= 1
            elif ch == "=" and dp == 0 and db == 0 and dc == 0 and da == 0:
                nxt = chunk[i + 1] if i + 1 < len(chunk) else ""
                prv = chunk[i - 1] if i > 0 else ""
                if nxt != "=" and prv not in ("!", "=", "<", ">"):
                    return True
            i += 1
        return False

    dc_sigs: dict[str, list[tuple[str, bool]]] = {}
    comp_sigs: dict[str, list[list[tuple[str, bool, bool]]]] = {}
    for clean in clean_files.values():
        for m in re.finditer(r"\bdata\s+class\s+([A-Z]\w*)\s*\(", clean):
            end = find_matching_paren(clean, m.end() - 1)
            if end == -1:
                continue
            params: list[tuple[str, bool]] = []
            for ch in split_top_level_commas(clean[m.end() : end]):
                pm = re.search(r"\b(?:val|var)\s+(\w+)\s*:", ch)
                if pm:
                    params.append((pm.group(1), has_default_val(ch)))
            dc_sigs[m.group(1)] = params

        for m in re.finditer(r"(?m)^(?:@\w+(?:\([^)]*\))?\s*\n)*\s*(?:private\s+|internal\s+)?fun\s+([A-Z]\w*)\s*\(", clean):
            end = find_matching_paren(clean, m.end() - 1)
            if end == -1:
                continue
            cparams: list[tuple[str, bool, bool]] = []
            for ch in split_top_level_commas(clean[m.end() : end]):
                ch2 = re.sub(r"@\w+(?:\([^)]*\))?\s*", "", ch)
                pm = re.match(r"(\w+)\s*:(.*)", ch2, re.S)
                if pm:
                    cparams.append((pm.group(1), has_default_val(ch), "->" in pm.group(2)))
            comp_sigs.setdefault(m.group(1), []).append(cparams)

    for fn, clean in clean_files.items():
        # Data class constructor checks
        for dc_name, params in dc_sigs.items():
            pnames = [p[0] for p in params]
            req = [p[0] for p in params if not p[1]]
            for m in re.finditer(rf"(?<!\.)\b{re.escape(dc_name)}\s*\(", clean):
                prefix = clean[max(0, m.start() - 25) : m.start()]
                if re.search(r"\b(class|fun|typealias)\s+$", prefix):
                    continue
                end = find_matching_paren(clean, m.end() - 1)
                if end == -1:
                    continue
                args = split_call_args(clean[m.end() : end])
                pos, named, unk = 0, set(), []
                for a in args:
                    nm = re.match(r"^(\w+)\s*=(?!=)", a)
                    if nm:
                        k = nm.group(1)
                        named.add(k)
                        if k not in pnames:
                            unk.append(k)
                    else:
                        pos += 1
                covered = set(pnames[:pos]) | named
                missing = [r for r in req if r not in covered]
                if unk or missing:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(f"[BAD_DATACLASS_CALL] {fn}:{ln} {dc_name}(...) unknown={unk} missing={missing}")

        # Top-level Composable call argument & trailing-lambda checks
        for cname, overloads in comp_sigs.items():
            for m in re.finditer(rf"(?<![.\w]){re.escape(cname)}\s*\(", clean):
                prefix = clean[max(0, m.start() - 20) : m.start()]
                if re.search(r"\bfun\s+$", prefix):
                    continue
                end = find_matching_paren(clean, m.end() - 1)
                if end == -1:
                    continue
                args = split_call_args(clean[m.end() : end])
                has_trail = clean[end + 1 : end + 25].lstrip().startswith("{")
                matched = False
                first_err = None
                for cparams in overloads:
                    pnames = [p[0] for p in cparams]
                    req = [p[0] for p in cparams if not p[1]]
                    pos, named, unk = 0, set(), []
                    for a in args:
                        nm = re.match(r"^(\w+)\s*=(?!=)", a)
                        if nm:
                            k = nm.group(1)
                            named.add(k)
                            if k not in pnames:
                                unk.append(k)
                        else:
                            pos += 1
                    covered = set(pnames[:pos]) | named
                    trail_bad = False
                    if has_trail:
                        if not cparams or not cparams[-1][2]:
                            trail_bad = True
                        else:
                            covered.add(cparams[-1][0])
                    missing = [r for r in req if r not in covered]
                    if not unk and not missing and not trail_bad and pos <= len(pnames):
                        matched = True
                        break
                    if first_err is None:
                        first_err = (unk, missing, trail_bad)
                if not matched and first_err is not None:
                    ln = clean[: m.start()].count("\n") + 1
                    errors.append(
                        f"[BAD_COMPOSABLE_CALL] {fn}:{ln} {cname}(...) unknown={first_err[0]} missing={first_err[1]} badTrailingLambda={first_err[2]}"
                    )

        # Invalid return@Label inside named lambda arguments (param = { ... return@Outer ... })
        for m in re.finditer(r"\breturn@(\w+)", clean):
            pos = m.start()
            depth = 0
            enclosing = -1
            for idx in range(pos - 1, -1, -1):
                if clean[idx] == "}":
                    depth += 1
                elif clean[idx] == "{":
                    if depth == 0:
                        enclosing = idx
                        break
                    depth -= 1
            if enclosing != -1:
                before = " ".join(clean[max(0, enclosing - 80) : enclosing].split())
                if re.search(r"\b\w+\s*=\s*$", before):
                    ln = clean[: pos].count("\n") + 1
                    errors.append(f"[BAD_RETURN_LABEL] {fn}:{ln} return@{m.group(1)} inside named lambda argument")

        # Invalid qualified Compose DrawScope extension calls (must be imported & called unqualified)
        for m in re.finditer(r"androidx\.compose\.ui\.graphics\.drawscope\.(withTransform|translate|rotate|scale|clipRect|clipPath)\s*\(", clean):
            ln = clean[: m.start()].count("\n") + 1
            errors.append(f"[QUALIFIED_EXT_CALL] {fn}:{ln} '{m.group(0)}' must be imported and called unqualified on DrawScope")

        # Public data classes exposing private-in-file types
        private_types = set(re.findall(r"(?m)^\s*private\s+(?:data\s+class|enum\s+class|class|interface|object)\s+([A-Z]\w*)\b", clean))
        if private_types:
            for m in re.finditer(r"(?m)^(?!\s*private\b)(?:\s*(?:public|internal)\s+)?data\s+class\s+([A-Z]\w*)\s*\(", clean):
                end = find_matching_paren(clean, m.end() - 1)
                if end == -1:
                    continue
                sig_body = clean[m.end() : end]
                for pt in private_types:
                    if re.search(rf":\s*[^,=]*\b{re.escape(pt)}\b", sig_body):
                        ln = clean[: m.start()].count("\n") + 1
                        errors.append(f"[PRIVATE_TYPE_EXPOSED] {fn}:{ln} public data class {m.group(1)} exposes private type '{pt}'")

    # 3. 16 KB ELF alignment & ABI config checks
    if os.path.exists(CMAKE_PATH):
        cmake = open(CMAKE_PATH, encoding="utf-8").read()
        if "max-page-size=16384" not in cmake:
            errors.append("[ABI_16KB] CMakeLists.txt is missing -Wl,-z,max-page-size=16384")
    if os.path.exists(GRADLE_PATH):
        gradle = open(GRADLE_PATH, encoding="utf-8").read()
        for abi in ("arm64-v8a", "armeabi-v7a", "x86_64"):
            if abi not in gradle:
                errors.append(f"[ABI_MISSING] {os.path.basename(GRADLE_PATH)} is missing ABI '{abi}'")

    return errors


def maybe_run_gradle_kotlin_compile() -> int:
    gradlew = os.path.join(ROOT, "android", "gradlew")
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    has_java = shutil.which("java") is not None
    if not (os.path.exists(gradlew) and sdk and os.path.isdir(sdk) and has_java):
        print("Skipping Gradle :app:compileDebugKotlin (no local Android SDK/JDK detected).")
        return 0
    print("Running Gradle :app:compileDebugKotlin...")
    res = subprocess.run(
        ["./gradlew", ":app:compileDebugKotlin", "--stacktrace"],
        cwd=os.path.join(ROOT, "android"),
    )
    return res.returncode


def main() -> int:
    errors = run_static_checks()
    if errors:
        print(f"Kotlin pre-flight check FAILED ({len(errors)} issue(s)):", file=sys.stderr)
        for err in errors:
            print(f"  {err}", file=sys.stderr)
        return 1

    kt_count = len(glob.glob(os.path.join(KT_DIR, "*.kt")))
    print(f"Kotlin pre-flight check PASSED ({kt_count} files, 0 issues, 16 KB alignment & ABIs verified).")

    if "--compile" in sys.argv:
        return maybe_run_gradle_kotlin_compile()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
