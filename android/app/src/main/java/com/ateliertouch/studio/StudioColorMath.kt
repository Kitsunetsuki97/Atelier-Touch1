package com.ateliertouch.studio

import android.content.Context
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.widget.Toast
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.util.Locale
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Exact 7-band spectral Kubelka-Munk pigment mixing (1:1 port of src/utils/kubelkaMunk.ts).
 * Calibrated basis + Moore-Penrose pseudoinverse guarantees INT * BASIS = I_3 with
 * residual preservation so Ultramarine Blue + Cadmium Yellow mixes cleanly into vivid Green.
 */
object KubelkaMunkSpectral {
    private val BASIS_R = floatArrayOf(0.05f, 0.02f, 0.01f, 0.03f, 0.42f, 0.94f, 1.00f)
    private val BASIS_G = floatArrayOf(0.01f, 0.14f, 0.72f, 1.00f, 0.68f, 0.08f, 0.00f)
    private val BASIS_B = floatArrayOf(0.98f, 1.00f, 0.42f, 0.04f, 0.01f, 0.00f, 0.00f)

    private val INT_R = floatArrayOf(-0.003347f, -0.029758f, -0.172638f, -0.231559f, 0.072578f, 0.506210f, 0.556746f)
    private val INT_G = floatArrayOf(-0.161641f, -0.123523f, 0.340774f, 0.588055f, 0.335036f, -0.107089f, -0.163621f)
    private val INT_B = floatArrayOf(0.529086f, 0.520955f, 0.119406f, -0.144618f, -0.102124f, 0.006742f, 0.014834f)

    private val SRGB_TO_LIN = FloatArray(256) { i ->
        val c = i / 255f
        if (c <= 0.04045f) c / 12.92f else ((c + 0.055f) / 1.055f).toDouble().pow(2.4).toFloat()
    }

    private fun linToSrgbByte(v: Float): Int {
        val c = v.coerceIn(0f, 1f)
        val s = if (c <= 0.0031308f) 12.92f * c else (1.055f * c.toDouble().pow(1.0 / 2.4).toFloat() - 0.055f)
        return (s.coerceIn(0f, 1f) * 255f).roundToInt().coerceIn(0, 255)
    }

    private fun reflToKS(r: Float): Float {
        val rc = r.coerceIn(0.0035f, 0.9965f)
        val d = 1f - rc
        return (d * d) / (2f * rc)
    }

    private fun ksToRefl(ks: Float): Float {
        val k = ks.coerceAtLeast(0f)
        return (1f + k - sqrt(k * k + 2f * k)).coerceIn(0f, 1f)
    }

    fun mixRgb(r1: Int, g1: Int, b1: Int, r2: Int, g2: Int, b2: Int, t: Float): Int {
        val ratio = t.coerceIn(0f, 1f)
        if (ratio <= 0.0001f) return (0xFF shl 24) or ((r1 and 0xFF) shl 16) or ((g1 and 0xFF) shl 8) or (b1 and 0xFF)
        if (ratio >= 0.9999f) return (0xFF shl 24) or ((r2 and 0xFF) shl 16) or ((g2 and 0xFF) shl 8) or (b2 and 0xFF)

        val lr1 = SRGB_TO_LIN[r1.coerceIn(0, 255)]
        val lg1 = SRGB_TO_LIN[g1.coerceIn(0, 255)]
        val lb1 = SRGB_TO_LIN[b1.coerceIn(0, 255)]
        val lr2 = SRGB_TO_LIN[r2.coerceIn(0, 255)]
        val lg2 = SRGB_TO_LIN[g2.coerceIn(0, 255)]
        val lb2 = SRGB_TO_LIN[b2.coerceIn(0, 255)]

        val w1 = 1f - ratio
        val w2 = ratio

        var mR = 0f; var mG = 0f; var mB = 0f
        var e1R = 0f; var e1G = 0f; var e1B = 0f
        var e2R = 0f; var e2G = 0f; var e2B = 0f

        for (i in 0 until 7) {
            val bR = BASIS_R[i]; val bG = BASIS_G[i]; val bB = BASIS_B[i]
            val iR = INT_R[i]; val iG = INT_G[i]; val iB = INT_B[i]

            val s1 = (lr1 * bR + lg1 * bG + lb1 * bB).coerceIn(0.0035f, 0.9965f)
            val s2 = (lr2 * bR + lg2 * bG + lb2 * bB).coerceIn(0.0035f, 0.9965f)

            val rMix = ksToRefl(reflToKS(s1) * w1 + reflToKS(s2) * w2)

            mR += rMix * iR; mG += rMix * iG; mB += rMix * iB
            e1R += s1 * iR; e1G += s1 * iG; e1B += s1 * iB
            e2R += s2 * iR; e2G += s2 * iG; e2B += s2 * iB
        }

        val resR = (lr1 - e1R) * w1 + (lr2 - e2R) * w2
        val resG = (lg1 - e1G) * w1 + (lg2 - e2G) * w2
        val resB = (lb1 - e1B) * w1 + (lb2 - e2B) * w2

        val outR = linToSrgbByte(mR + resR)
        val outG = linToSrgbByte(mG + resG)
        val outB = linToSrgbByte(mB + resB)
        return (0xFF shl 24) or (outR shl 16) or (outG shl 8) or outB
    }

    fun mixArgb(argbA: Int, argbB: Int, t: Float): Int = mixRgb(
        (argbA shr 16) and 0xFF, (argbA shr 8) and 0xFF, argbA and 0xFF,
        (argbB shr 16) and 0xFF, (argbB shr 8) and 0xFF, argbB and 0xFF,
        t,
    )

    fun samplePalette(colors: List<Int>, t: Float): Int {
        if (colors.isEmpty()) return 0xFF141418.toInt()
        if (colors.size == 1) return colors[0]
        val clamped = t.coerceIn(0f, 1f) * (colors.size - 1)
        val idx = clamped.toInt().coerceIn(0, colors.size - 2)
        val frac = clamped - idx
        return mixArgb(colors[idx], colors[idx + 1], frac)
    }
}

data class ArtistColorDescription(
    val name: String,
    val family: String,
    val toneSummary: String,
    val luminance: Int,
    val isLight: Boolean,
)

private data class PigmentRef(val name: String, val family: String, val argb: Int)

/**
 * Perceptual artist pigment naming & tone analysis (ported from src/utils/colorNames.ts
 * with fine-art studio pigments).
 */
object StudioColorNaming {
    private val REFS = listOf(
        PigmentRef("Pure White", "White", 0xFFFFFFFF.toInt()),
        PigmentRef("Titanium White", "White", 0xFFFAF8F2.toInt()),
        PigmentRef("Warm Ivory", "White", 0xFFFAF6EE.toInt()),
        PigmentRef("Cool Snow", "White", 0xFFF1F5F9.toInt()),
        PigmentRef("Light Silver", "Gray", 0xFFCBD5E1.toInt()),
        PigmentRef("Warm Stone", "Gray", 0xFFB8B2A6.toInt()),
        PigmentRef("Medium Gray", "Gray", 0xFF808088.toInt()),
        PigmentRef("Payne's Gray", "Gray", 0xFF475569.toInt()),
        PigmentRef("Slate Gray", "Gray", 0xFF525866.toInt()),
        PigmentRef("Charcoal", "Gray", 0xFF2B2C32.toInt()),
        PigmentRef("Ivory Black", "Black", 0xFF1C1B21.toInt()),
        PigmentRef("Jet Black", "Black", 0xFF101014.toInt()),
        // Reds & Pinks
        PigmentRef("Alizarin Crimson", "Red", 0xFFB91C45.toInt()),
        PigmentRef("Cadmium Red", "Red", 0xFFDC2626.toInt()),
        PigmentRef("Scarlet Red", "Red", 0xFFEF4444.toInt()),
        PigmentRef("Vermilion", "Red", 0xFFE8542C.toInt()),
        PigmentRef("Terracotta Red", "Red", 0xFFE85D3F.toInt()),
        PigmentRef("Burgundy Red", "Red", 0xFF7F1D1D.toInt()),
        PigmentRef("Coral Red", "Red", 0xFFF97066.toInt()),
        PigmentRef("Quinacridone Rose", "Pink", 0xFFDB2777.toInt()),
        PigmentRef("Rose Pink", "Pink", 0xFFEC4899.toInt()),
        PigmentRef("Soft Blush Pink", "Pink", 0xFFF9A8D4.toInt()),
        PigmentRef("Dusty Rose", "Pink", 0xFFC07A86.toInt()),
        PigmentRef("Magenta", "Magenta", 0xFFD946EF.toInt()),
        PigmentRef("Deep Plum", "Magenta", 0xFF701A75.toInt()),
        // Oranges & Earths
        PigmentRef("Tangerine Orange", "Orange", 0xFFF97316.toInt()),
        PigmentRef("Amber Orange", "Orange", 0xFFF59E0B.toInt()),
        PigmentRef("Peach", "Orange", 0xFFFDBA74.toInt()),
        PigmentRef("Burnt Sienna", "Brown", 0xFF9A3412.toInt()),
        PigmentRef("Raw Sienna", "Brown", 0xFFB46927.toInt()),
        PigmentRef("Burnt Umber", "Brown", 0xFF6B4226.toInt()),
        PigmentRef("Raw Umber", "Brown", 0xFF6B4423.toInt()),
        PigmentRef("Warm Tan", "Brown", 0xFFC8A27A.toInt()),
        PigmentRef("Sand Beige", "Brown", 0xFFE5D3B3.toInt()),
        PigmentRef("Espresso Brown", "Brown", 0xFF3B2314.toInt()),
        // Yellows & Golds
        PigmentRef("Cadmium Yellow", "Yellow", 0xFFF7D12E.toInt()),
        PigmentRef("Sunflower Yellow", "Yellow", 0xFFFACC15.toInt()),
        PigmentRef("Hansa Lemon", "Yellow", 0xFFFEF08A.toInt()),
        PigmentRef("Yellow Ochre", "Yellow", 0xFFCA8A04.toInt()),
        PigmentRef("Pale Cream", "Yellow", 0xFFFEF9C3.toInt()),
        // Greens
        PigmentRef("Chartreuse Lime", "Green", 0xFF84CC16.toInt()),
        PigmentRef("Sap Green", "Green", 0xFF4D7C0F.toInt()),
        PigmentRef("Olive Green", "Green", 0xFF657A2C.toInt()),
        PigmentRef("Viridian Green", "Green", 0xFF19875E.toInt()),
        PigmentRef("Emerald Green", "Green", 0xFF10B981.toInt()),
        PigmentRef("Leaf Green", "Green", 0xFF22C55E.toInt()),
        PigmentRef("Hooker's Green", "Green", 0xFF166534.toInt()),
        PigmentRef("Sage Green", "Green", 0xFF8FA893.toInt()),
        PigmentRef("Mint Green", "Green", 0xFF86EFAC.toInt()),
        // Teals & Cyans
        PigmentRef("Phthalo Teal", "Teal", 0xFF0D9488.toInt()),
        PigmentRef("Deep Pine Teal", "Teal", 0xFF115E59.toInt()),
        PigmentRef("Cerulean Teal", "Cyan", 0xFF1A9CB8.toInt()),
        PigmentRef("Turquoise", "Cyan", 0xFF2DD4BF.toInt()),
        PigmentRef("Cyan", "Cyan", 0xFF06B6D4.toInt()),
        PigmentRef("Ice Blue", "Cyan", 0xFFBAE6FD.toInt()),
        // Blues
        PigmentRef("Sky Blue", "Blue", 0xFF38BDF8.toInt()),
        PigmentRef("Cerulean Blue", "Blue", 0xFF0284C7.toInt()),
        PigmentRef("Cobalt Blue", "Blue", 0xFF2563EB.toInt()),
        PigmentRef("Ultramarine Blue", "Blue", 0xFF1E46B8.toInt()),
        PigmentRef("Prussian Blue", "Blue", 0xFF1E3A8A.toInt()),
        PigmentRef("Steel Blue", "Blue", 0xFF64748B.toInt()),
        PigmentRef("Periwinkle Blue", "Blue", 0xFF818CF8.toInt()),
        // Purples & Violets
        PigmentRef("Indigo", "Purple", 0xFF4F46E5.toInt()),
        PigmentRef("Dioxazine Violet", "Purple", 0xFF6D28D9.toInt()),
        PigmentRef("Violet Purple", "Purple", 0xFF8B5CF6.toInt()),
        PigmentRef("Lavender Purple", "Purple", 0xFFC4B5FD.toInt()),
        PigmentRef("Deep Aubergine", "Purple", 0xFF3B0764.toInt()),
    )

    private fun hueFamilyName(hue: Float): String {
        val h = ((hue % 360f) + 360f) % 360f
        return when {
            h < 14f || h >= 346f -> "Red"
            h < 38f -> "Orange"
            h < 64f -> "Yellow"
            h < 88f -> "Yellow-Green"
            h < 154f -> "Green"
            h < 184f -> "Teal"
            h < 204f -> "Cyan"
            h < 248f -> "Blue"
            h < 276f -> "Indigo"
            h < 304f -> "Purple"
            h < 328f -> "Magenta"
            else -> "Pink"
        }
    }

    private fun tempLabel(hue: Float, sat: Float): String {
        if (sat < 0.09f) return "Neutral"
        val h = ((hue % 360f) + 360f) % 360f
        return if (h < 72f || h >= 305f) "Warm" else "Cool"
    }

    fun describe(argb: Int): ArtistColorDescription {
        val r = (argb shr 16) and 0xFF
        val g = (argb shr 8) and 0xFF
        val b = argb and 0xFF
        val hsv = FloatArray(3)
        AndroidColor.colorToHSV(argb, hsv)
        val lumF = (0.2126f * r + 0.7152f * g + 0.0722f * b) / 255f
        val luminance = (lumF * 100f).roundToInt()
        val isLight = lumF > 0.60f

        val valueWord = when {
            luminance >= 86 -> "Very Light"
            luminance >= 66 -> "Light"
            luminance <= 15 -> "Very Dark"
            luminance <= 34 -> "Dark"
            else -> "Mid"
        }
        val chromaWord = when {
            hsv[1] < 0.09f -> "Neutral"
            hsv[1] < 0.28f -> "Soft"
            hsv[1] > 0.72f && hsv[2] > 0.45f -> "Vivid"
            hsv[1] > 0.48f -> "Rich"
            else -> "Muted"
        }
        val temp = tempLabel(hsv[0], hsv[1])

        if (hsv[1] < 0.08f || hsv[2] < 0.08f) {
            val (nName, fam) = when {
                luminance >= 95 -> "Pure White" to "White"
                luminance >= 82 -> "Off White" to "White"
                luminance >= 62 -> "Light Gray" to "Gray"
                luminance <= 10 -> "Jet Black" to "Black"
                luminance <= 24 -> "Charcoal Gray" to "Gray"
                luminance <= 42 -> "Dark Gray" to "Gray"
                else -> "Medium Gray" to "Gray"
            }
            return ArtistColorDescription(nName, fam, "$valueWord · Neutral · $luminance% Light", luminance, isLight)
        }

        var best = REFS[0]
        var bestDist = Float.POSITIVE_INFINITY
        for (ref in REFS) {
            val rr = (ref.argb shr 16) and 0xFF
            val rg = (ref.argb shr 8) and 0xFF
            val rb = ref.argb and 0xFF
            val rMean = (r + rr) * 0.5f
            val dr = (r - rr).toFloat()
            val dg = (g - rg).toFloat()
            val db = (b - rb).toFloat()
            val dist = (2f + rMean / 256f) * dr * dr + 4f * dg * dg + (2f + (255f - rMean) / 256f) * db * db
            if (dist < bestDist) {
                bestDist = dist
                best = ref
            }
        }

        val (finalName, family) = if (bestDist <= 2800f) {
            best.name to best.family
        } else {
            val hFam = hueFamilyName(hsv[0])
            val composed = when {
                luminance >= 74 -> "Pale $hFam"
                luminance <= 26 -> "Deep $hFam"
                hsv[1] < 0.34f -> "Muted $hFam"
                hsv[1] > 0.78f -> "Bright $hFam"
                else -> if (temp == "Neutral") hFam else "$temp $hFam"
            }
            composed to hFam
        }

        return ArtistColorDescription(finalName, family, "$valueWord · $chromaWord · $temp", luminance, isLight)
    }

    fun parseHexOrNull(raw: String): Int? {
        val clean = raw.trim().removePrefix("#")
        if (clean.length != 6) return null
        val rgb = clean.toIntOrNull(16) ?: return null
        return (0xFF shl 24) or (rgb and 0xFFFFFF)
    }
}

enum class ColorHarmonyKind(val label: String) {
    COMPLEMENTARY("Comp"),
    ANALOGOUS("Analog"),
    TRIADIC("Triad"),
    SPLIT_COMP("Split"),
    TETRADIC("Tetrad"),
    MONOCHROME("Mono"),
}

object StudioColorHarmonies {
    fun generate(argb: Int, kind: ColorHarmonyKind): List<Int> {
        val hsv = FloatArray(3)
        AndroidColor.colorToHSV(argb, hsv)
        val h = hsv[0]; val s = hsv[1]; val v = hsv[2]
        fun at(dh: Float, ds: Float = 0f, dv: Float = 0f): Int =
            AndroidColor.HSVToColor(floatArrayOf((h + dh + 720f) % 360f, (s + ds).coerceIn(0.05f, 1f), (v + dv).coerceIn(0.08f, 1f)))

        return when (kind) {
            ColorHarmonyKind.COMPLEMENTARY -> listOf(at(0f, 0f, -0.18f), argb, at(0f, -0.22f, 0.16f), at(180f, 0f, -0.14f), at(180f))
            ColorHarmonyKind.ANALOGOUS -> listOf(at(-40f), at(-20f), argb, at(20f), at(40f))
            ColorHarmonyKind.TRIADIC -> listOf(argb, at(120f), at(240f), at(120f, -0.18f, 0.14f), at(240f, -0.18f, 0.14f))
            ColorHarmonyKind.SPLIT_COMP -> listOf(argb, at(150f), at(210f), at(150f, -0.15f, 0.14f), at(210f, -0.15f, 0.14f))
            ColorHarmonyKind.TETRADIC -> listOf(argb, at(90f), at(180f), at(270f), at(0f, -0.25f, 0.18f))
            ColorHarmonyKind.MONOCHROME -> listOf(
                at(0f, 0.08f, -0.40f), at(0f, 0.04f, -0.20f), argb,
                at(0f, -0.16f, 0.18f), at(0f, -0.34f, 0.34f),
            )
        }
    }
}

/**
 * Pure-Kotlin Adobe Color Swatch (.ACO Version 1 + Version 2) and .JSON palette exporter
 * for sharing custom swatches and palettes natively via FileProvider.
 */
object StudioPaletteExporter {
    fun encodeAco(entries: List<Pair<String, Int>>): ByteArray {
        val clamped = entries.take(65535)
        val baos = ByteArrayOutputStream(64 + clamped.size * 36)
        val dos = DataOutputStream(baos)

        // Version 1 section (RGB16 compatibility)
        dos.writeShort(1)
        dos.writeShort(clamped.size)
        for ((_, argb) in clamped) {
            val r = (argb shr 16) and 0xFF
            val g = (argb shr 8) and 0xFF
            val b = argb and 0xFF
            dos.writeShort(0) // Color space 0 = RGB
            dos.writeShort(r * 257)
            dos.writeShort(g * 257)
            dos.writeShort(b * 257)
            dos.writeShort(0)
        }

        // Version 2 section (RGB16 + UTF-16BE swatch names + NUL terminator)
        dos.writeShort(2)
        dos.writeShort(clamped.size)
        for ((rawName, argb) in clamped) {
            val r = (argb shr 16) and 0xFF
            val g = (argb shr 8) and 0xFF
            val b = argb and 0xFF
            val safeName = rawName.take(255)
            dos.writeShort(0)
            dos.writeShort(r * 257)
            dos.writeShort(g * 257)
            dos.writeShort(b * 257)
            dos.writeShort(0)
            dos.writeInt(safeName.length + 1)
            for (ch in safeName) {
                dos.writeShort(ch.code)
            }
            dos.writeShort(0)
        }

        dos.flush()
        return baos.toByteArray()
    }

    fun encodeJson(paletteName: String, entries: List<Pair<String, Int>>): String {
        val arr = JSONArray()
        for ((name, argb) in entries) {
            val r = (argb shr 16) and 0xFF
            val g = (argb shr 8) and 0xFF
            val b = argb and 0xFF
            val hex = String.format(Locale.US, "#%02X%02X%02X", r, g, b)
            arr.put(
                JSONObject()
                    .put("name", name)
                    .put("hex", hex)
                    .put("rgb", JSONArray().put(r).put(g).put(b)),
            )
        }
        return JSONObject()
            .put("format", "atelier-touch-palette")
            .put("version", 1)
            .put("name", paletteName.ifBlank { "Atelier Palette" })
            .put("swatches", arr)
            .toString(2)
    }

    private fun sanitizeFileSlug(raw: String): String {
        val sb = StringBuilder(48)
        var prevDash = false
        for (ch in raw.trim().lowercase(Locale.US)) {
            if ((ch in 'a'..'z') || (ch in '0'..'9')) {
                sb.append(ch)
                prevDash = false
            } else if (!prevDash && sb.isNotEmpty()) {
                sb.append('-')
                prevDash = true
            }
            if (sb.length >= 44) break
        }
        return sb.toString().trim('-').ifEmpty { "atelier-palette" }
    }

    fun exportAndShare(
        context: Context,
        paletteName: String,
        colors: List<Int>,
        asAco: Boolean,
    ): Boolean {
        val distinct = colors.distinct()
        if (distinct.isEmpty()) return false
        val entries = distinct.map { argb -> StudioColorNaming.describe(argb).name to argb }
        val ext = if (asAco) "aco" else "json"
        val mime = if (asAco) "application/octet-stream" else "application/json"
        return try {
            val dir = File(context.cacheDir, "AtelierShare")
            if (!dir.exists()) dir.mkdirs()
            val file = File(dir, "${sanitizeFileSlug(paletteName)}.$ext")
            if (asAco) {
                file.writeBytes(encodeAco(entries))
            } else {
                file.writeText(encodeJson(paletteName, entries), Charsets.UTF_8)
            }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "$paletteName (.$ext)")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            Toast.makeText(context, "Exported ${file.name}", Toast.LENGTH_SHORT).show()
            context.startActivity(Intent.createChooser(intent, "Export Palette (.$ext)"))
            true
        } catch (_: Throwable) {
            Toast.makeText(context, "Could not export .$ext palette", Toast.LENGTH_SHORT).show()
            false
        }
    }
}

