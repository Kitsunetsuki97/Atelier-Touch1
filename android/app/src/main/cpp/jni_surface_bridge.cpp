#include <jni.h>
#include <android/bitmap.h>
#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>

#ifndef EGL_OPENGL_ES3_BIT
#define EGL_OPENGL_ES3_BIT 0x00000040
#endif

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

#include "atelier_abr_codec.h"
#include "atelier_engine.h"
#include "native_platform.h"

#define LOG_TAG "AtelierSurface"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

constexpr int32_t kMotionSampleStrideBytes = 32;
constexpr int32_t kSnapshotBytes = 88;
constexpr float kPi = 3.14159265358979323846f;

const char* currentAbi() noexcept {
#if defined(__aarch64__)
    return "arm64-v8a";
#elif defined(__arm__)
    return "armeabi-v7a";
#elif defined(__x86_64__)
    return "x86_64";
#elif defined(__i386__)
    return "x86";
#else
    return "unknown";
#endif
}

std::string jstringToUtf8(JNIEnv* env, jstring str) {
    if (!str) return "";
    const char* chars = env->GetStringUTFChars(str, nullptr);
    if (!chars) return "";
    std::string out(chars);
    env->ReleaseStringUTFChars(str, chars);
    return out;
}

#pragma pack(push, 1)
struct PackedMotionSample {
    float x;
    float y;
    float pressure;
    float tilt;
    float azimuth;
    float dtMs;
    int32_t toolType;
    int32_t action;
};
#pragma pack(pop)
static_assert(sizeof(PackedMotionSample) == kMotionSampleStrideBytes, "PackedMotionSample must be 32 bytes");

struct GpuTileKey {
    int32_t layerId = 0;
    int32_t tx = 0;
    int32_t ty = 0;

    bool operator==(const GpuTileKey& o) const noexcept {
        return layerId == o.layerId && tx == o.tx && ty == o.ty;
    }
};

struct GpuTileKeyHash {
    std::size_t operator()(const GpuTileKey& k) const noexcept {
        std::size_t h = std::hash<int32_t>{}(k.layerId);
        h ^= std::hash<int32_t>{}(k.tx) + 0x9e3779b9u + (h << 6) + (h >> 2);
        h ^= std::hash<int32_t>{}(k.ty) + 0x9e3779b9u + (h << 6) + (h >> 2);
        return h;
    }
};

constexpr const char* kQuadVertSrc = R"(#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform vec2 uViewport;
uniform vec2 uCanvasSize;
uniform vec2 uPan;
uniform float uZoom;
uniform float uRotation;
uniform int uFlipX;
uniform vec4 uRect; // x, y, w, h in canvas space

out vec2 vUv;
out vec2 vCanvasPos;

void main() {
    vec2 canvasPos = uRect.xy + aPos * uRect.zw;
    vec2 centered = canvasPos - uCanvasSize * 0.5;
    if (uFlipX != 0) centered.x = -centered.x;
    float c = cos(uRotation);
    float s = sin(uRotation);
    vec2 rotated = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c);
    vec2 screenPos = rotated * uZoom + uViewport * 0.5 + uPan;
    vec2 ndc = (screenPos / uViewport) * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
    vUv = aUv;
    vCanvasPos = canvasPos;
}
)";

constexpr const char* kScreenVertSrc = R"(#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
    gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
    vUv = vec2(aUv.x, 1.0 - aUv.y);
}
)";

constexpr const char* kBackdropFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uViewport;
uniform vec2 uCanvasSize;
uniform vec2 uPan;
uniform float uZoom;
uniform float uRotation;
uniform int uFlipX;
uniform int uDarkBackdrop;
out vec4 fragColor;

float sdCanvasBoxScreen(vec2 sp, vec2 halfCanvas) {
    float safeZ = max(0.05, uZoom);
    vec2 rel = (sp - uViewport * 0.5 - uPan) / safeZ;
    float c = cos(-uRotation);
    float s = sin(-uRotation);
    vec2 p = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
    if (uFlipX != 0) p.x = -p.x;
    vec2 d = abs(p) - halfCanvas;
    float canvasDist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    return canvasDist * safeZ;
}

void main() {
    vec2 screenPos = vUv * uViewport;
    bool isDark = (uDarkBackdrop != 0);

    // Base studio desk tone (#ECEEF2 light / #121215 dark)
    vec3 deskCol = isDark ? vec3(0.0706, 0.0706, 0.0824) : vec3(0.9255, 0.9333, 0.9490);

    // Subtle regular studio desk dot grid (~20dp spacing)
    float minDim = min(uViewport.x, uViewport.y);
    float dotSpacing = clamp(minDim / 20.0, 42.0, 68.0);
    vec2 gridUv = fract(screenPos / dotSpacing) - 0.5;
    float dotDist = length(gridUv * dotSpacing);
    float dotR = max(2.1, dotSpacing * 0.048);
    float dotMask = 1.0 - smoothstep(dotR - 0.9, dotR + 0.9, dotDist);
    vec3 dotTarget = isDark ? vec3(1.0) : vec3(0.078, 0.078, 0.094);
    float dotAlpha = isDark ? 0.068 : 0.092;
    vec3 col = mix(deskCol, dotTarget, dotMask * dotAlpha);

    // Soft realistic layered drop shadow + subtle 1px border around the canvas sheet
    vec2 halfCanvas = uCanvasSize * 0.5;
    float scaleRef = clamp(minDim / 1080.0, 0.75, 2.2);
    float sdNear = sdCanvasBoxScreen(screenPos - vec2(0.0, 5.0 * scaleRef), halfCanvas);
    float sdWide = sdCanvasBoxScreen(screenPos - vec2(0.0, 14.0 * scaleRef), halfCanvas);
    float sdEdge = sdCanvasBoxScreen(screenPos, halfCanvas);

    float nearAlpha = exp(-max(0.0, sdNear) / (11.0 * scaleRef)) * smoothstep(-6.0, 1.0, sdNear);
    float wideAlpha = exp(-max(0.0, sdWide) / (36.0 * scaleRef)) * smoothstep(-6.0, 1.0, sdWide);
    float shadowA = clamp(
        nearAlpha * (isDark ? 0.34 : 0.085) + wideAlpha * (isDark ? 0.42 : 0.080),
        0.0,
        0.65
    );
    col = mix(col, vec3(0.0), shadowA);

    // Crisp hairline sheet border right outside the paper quad
    float borderMask = smoothstep(0.0, 0.8, sdEdge) * (1.0 - smoothstep(1.2 * scaleRef, 2.4 * scaleRef, sdEdge));
    vec3 borderCol = isDark ? vec3(1.0) : vec3(0.08, 0.08, 0.11);
    float borderA = isDark ? 0.10 : 0.11;
    col = mix(col, borderCol, borderMask * borderA);

    fragColor = vec4(col, 1.0);
}
)";

constexpr const char* kTileFragSrc = R"(#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTileTex;
uniform float uOpacity;
out vec4 fragColor;

void main() {
    vec4 texel = texture(uTileTex, vUv);
    fragColor = texel * uOpacity;
}
)";

// 4-tap hardware-accelerated C2 Cubic B-Spline bicubic upsampler + native full-resolution cotton paper tooth
// & Beer-Lambert valley granulation (matches bakeAndClearIntoLayerRgba 100% WYSIWYG at any zoom level).
constexpr const char* kWatercolorFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vCanvasPos;
uniform sampler2D uWcTex;
uniform vec2 uTexSize;
uniform int uPaperPreset;
uniform float uPaperStrength;
out vec4 fragColor;

float wcHash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float wcValueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = wcHash21(i);
    float b = wcHash21(i + vec2(1.0, 0.0));
    float c = wcHash21(i + vec2(0.0, 1.0));
    float d = wcHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float evalWcPaperTooth(vec2 pos, int preset) {
    if (preset == 0) {
        return mix(wcValueNoise(pos * 0.20), wcValueNoise(pos * 0.52), 0.40);
    } else if (preset == 3 || preset == 4) {
        float n1 = wcValueNoise(pos * 0.09);
        float n2 = wcValueNoise(pos * 0.24 + vec2(7.3, 2.1));
        float n3 = wcValueNoise(pos * 0.58 + vec2(13.1, 9.7));
        return clamp(n1 * 0.44 + n2 * 0.34 + n3 * 0.22, 0.0, 1.0);
    } else if (preset == 5) {
        vec2 wp = fract(pos / 12.0);
        float weave = sin(wp.x * 3.1415926) * sin(wp.y * 3.1415926);
        return clamp(weave * 0.62 + wcValueNoise(pos * 0.34) * 0.38, 0.0, 1.0);
    } else {
        return clamp(wcValueNoise(pos * 0.15) * 0.60 + wcValueNoise(pos * 0.40) * 0.40, 0.0, 1.0);
    }
}

vec4 sampleBicubicBSpline(sampler2D tex, vec2 uv, vec2 texSize) {
    vec2 invSize = 1.0 / max(texSize, vec2(1.0));
    vec2 texCoords = uv * texSize - 0.5;
    vec2 fxy = fract(texCoords);
    vec2 ixy = floor(texCoords);

    vec2 fxy2 = fxy * fxy;
    vec2 fxy3 = fxy2 * fxy;

    vec2 w0 = (1.0 - 3.0 * fxy + 3.0 * fxy2 - fxy3) * (1.0 / 6.0);
    vec2 w1 = (4.0 - 6.0 * fxy2 + 3.0 * fxy3) * (1.0 / 6.0);
    vec2 w2 = (1.0 + 3.0 * fxy + 3.0 * fxy2 - 3.0 * fxy3) * (1.0 / 6.0);
    vec2 w3 = fxy3 * (1.0 / 6.0);

    vec2 g0 = w0 + w1;
    vec2 g1 = w2 + w3;
    vec2 h0 = (w1 / max(g0, vec2(1e-5))) - 0.5 + ixy;
    vec2 h1 = (w3 / max(g1, vec2(1e-5))) + 1.5 + ixy;

    vec2 uv00 = clamp(h0 * invSize, vec2(0.0), vec2(1.0));
    vec2 uv10 = clamp(vec2(h1.x, h0.y) * invSize, vec2(0.0), vec2(1.0));
    vec2 uv01 = clamp(vec2(h0.x, h1.y) * invSize, vec2(0.0), vec2(1.0));
    vec2 uv11 = clamp(h1 * invSize, vec2(0.0), vec2(1.0));

    vec4 s00 = texture(tex, uv00);
    vec4 s10 = texture(tex, uv10);
    vec4 s01 = texture(tex, uv01);
    vec4 s11 = texture(tex, uv11);

    return mix(mix(s11, s01, g0.x), mix(s10, s00, g0.x), g0.y);
}

void main() {
    // Organic sub-texel cotton-fiber edge displacement so translucent wash contours hug real paper fibers
    float tooth = evalWcPaperTooth(vCanvasPos, uPaperPreset);
    float toothX = evalWcPaperTooth(vCanvasPos + vec2(2.6, 0.0), uPaperPreset);
    float toothY = evalWcPaperTooth(vCanvasPos + vec2(0.0, 2.6), uPaperPreset);
    float rough = (uPaperPreset == 4) ? 0.98 : ((uPaperPreset == 3) ? 0.82 : ((uPaperPreset == 0) ? 0.24 : 0.56));
    vec2 fiberWarp = vec2(toothX - tooth, toothY - tooth) * ((0.55 + rough * 0.42) / max(uTexSize, vec2(1.0)));

    vec4 col = sampleBicubicBSpline(uWcTex, clamp(vUv + fiberWarp, vec2(0.0), vec2(1.0)), uTexSize);
    if (col.a <= 0.002) {
        discard;
    }

    // Native full-resolution cotton paper tooth & Beer-Lambert valley granulation (crisp even at 400% zoom)
    float toothAmp = rough * clamp(uPaperStrength + 0.45, 0.30, 1.0) * 0.22;
    float valley = clamp(0.54 - tooth, -0.50, 0.54);
    float modFactor = 1.0 + valley * toothAmp * (1.0 - col.a * 0.36);
    float newA = clamp(col.a * modFactor, 0.0, 0.96);

    vec3 straightRgb = clamp(col.rgb / max(col.a, 1e-5), vec3(0.0), vec3(1.0));
    float valDeep = clamp(valley * toothAmp * 0.65, 0.0, 0.16);
    straightRgb = clamp(straightRgb * (vec3(1.0) - valDeep * (vec3(1.0) - straightRgb)), vec3(0.0), vec3(1.0));

    fragColor = vec4(straightRgb * newA, newA);
}
)";

constexpr const char* kPaperFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vCanvasPos;
uniform int uPaperPreset;
uniform float uPaperStrength;
uniform vec3 uBgColor;
uniform int uIsTransparent;
out vec4 fragColor;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float evalPaperHeight(vec2 pos, int preset) {
    if (preset == 1) {
        // Fine Grain Sketch
        float med = valueNoise(pos * 0.16);
        float fine = valueNoise(pos * 0.45);
        float laid = sin(pos.y * 0.72) * 0.08;
        return clamp(med * 0.55 + fine * 0.45 + laid, 0.0, 1.0);
    } else if (preset == 2) {
        // Hot-Press Cotton
        float rag = valueNoise(pos * 0.09);
        float fine = valueNoise(pos * 0.34);
        return clamp(rag * 0.42 + fine * 0.58, 0.0, 1.0);
    } else if (preset == 3) {
        // Cold-Press Cotton Block
        float n1 = valueNoise(pos * 0.08);
        float n2 = valueNoise(pos * 0.22);
        float n3 = valueNoise(pos * 0.52);
        return clamp(n1 * 0.45 + n2 * 0.35 + n3 * 0.20, 0.0, 1.0);
    } else if (preset == 4) {
        // Rough Torchon
        float n1 = valueNoise(pos * 0.06);
        float n2 = valueNoise(pos * 0.18);
        float raw = n1 * 0.60 + n2 * 0.40;
        return clamp(raw * raw * (3.0 - 2.0 * raw), 0.0, 1.0);
    } else if (preset == 5) {
        // Linen Canvas Weave
        vec2 wp = fract(pos / 12.0);
        float warp = sin(wp.x * 3.1415926);
        float weft = sin(wp.y * 3.1415926);
        vec2 cell = floor(pos / 12.0);
        float chk = mod(cell.x + cell.y, 2.0);
        return clamp(mix(warp * 0.76 + weft * 0.24, weft * 0.76 + warp * 0.24, chk), 0.0, 1.0);
    } else {
        // Laid Charcoal
        float rib = sin(pos.y * 0.92) * 0.18;
        float chain = step(0.95, abs(sin(pos.x * 0.075))) * -0.18;
        float tooth = valueNoise(pos * 0.55);
        return clamp(tooth * 0.72 + 0.14 + rib + chain, 0.0, 1.0);
    }
}

void main() {
    if (uIsTransparent != 0) {
        vec2 cell = floor(vCanvasPos / 28.0);
        float checker = mod(cell.x + cell.y, 2.0);
        vec3 col = mix(vec3(0.84, 0.84, 0.86), vec3(0.95, 0.95, 0.96), checker);
        fragColor = vec4(col, 1.0);
        return;
    }

    if (uPaperPreset == 0 || uPaperStrength <= 0.001) {
        fragColor = vec4(uBgColor, 1.0);
        return;
    }

    // 3x3 Sobel directional raking-light embossed relief (ported from src/utils/paperTexture.ts)
    float stepPx = (uPaperPreset == 4 || uPaperPreset == 3) ? 1.65 : 1.15;
    float hTL = evalPaperHeight(vCanvasPos + vec2(-stepPx, -stepPx), uPaperPreset);
    float hT  = evalPaperHeight(vCanvasPos + vec2(0.0,     -stepPx), uPaperPreset);
    float hTR = evalPaperHeight(vCanvasPos + vec2( stepPx, -stepPx), uPaperPreset);
    float hL  = evalPaperHeight(vCanvasPos + vec2(-stepPx,  0.0),    uPaperPreset);
    float hC  = evalPaperHeight(vCanvasPos,                          uPaperPreset);
    float hR  = evalPaperHeight(vCanvasPos + vec2( stepPx,  0.0),    uPaperPreset);
    float hBL = evalPaperHeight(vCanvasPos + vec2(-stepPx,  stepPx), uPaperPreset);
    float hB  = evalPaperHeight(vCanvasPos + vec2(0.0,      stepPx), uPaperPreset);
    float hBR = evalPaperHeight(vCanvasPos + vec2( stepPx,  stepPx), uPaperPreset);

    float gx = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
    float gy = (hBL + 2.0 * hB + hBR) - (hTL + 2.0 * hT + hTR);

    float reliefScale = (uPaperPreset == 4) ? 2.45 : ((uPaperPreset == 3 || uPaperPreset == 5 || uPaperPreset == 6) ? 1.85 : 1.05);
    vec3 normal = normalize(vec3(-gx * reliefScale, -gy * reliefScale, 1.0));
    vec3 lightDir = normalize(vec3(-0.54, -0.62, 0.57));
    float ndotl = dot(normal, lightDir);
    float baseDot = lightDir.z;
    float relief = (ndotl - baseDot) * 0.22 + (hC - 0.5) * 0.055;

    // Subtle warm cotton tooth tone on dark/light stock
    vec3 outCol = clamp(uBgColor + vec3(relief, relief * 0.99, relief * 0.96) * uPaperStrength, 0.0, 1.0);
    fragColor = vec4(outCol, 1.0);
}
)";

constexpr const char* kBlendFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDstTex;
uniform sampler2D uSrcTex;
uniform int uBlendMode;
out vec4 fragColor;

float blendChannel(int mode, float s, float d) {
    if (mode == 1) return s * d; // Multiply
    if (mode == 2) return s <= 0.001 ? 0.0 : clamp(1.0 - (1.0 - d) / s, 0.0, 1.0); // Color Burn
    if (mode == 3) return 1.0 - (1.0 - s) * (1.0 - d); // Screen
    if (mode == 4) return d < 0.5 ? (2.0 * s * d) : (1.0 - 2.0 * (1.0 - s) * (1.0 - d)); // Overlay
    if (mode == 5) { // Soft Light
        return s <= 0.5
            ? (d - (1.0 - 2.0 * s) * d * (1.0 - d))
            : (d + (2.0 * s - 1.0) * (sqrt(max(0.0, d)) - d));
    }
    if (mode == 6) return min(s, d); // Darken
    if (mode == 7) return max(s, d); // Lighten
    if (mode == 8) return s >= 0.999 ? 1.0 : clamp(d / (1.0 - s), 0.0, 1.0); // Color Dodge
    if (mode == 9) return abs(d - s); // Difference
    if (mode == 10) return s < 0.5 ? (2.0 * s * d) : (1.0 - 2.0 * (1.0 - s) * (1.0 - d)); // Hard Light
    if (mode == 11) return s + d - 2.0 * s * d; // Exclusion
    return s;
}

void main() {
    vec4 d = texture(uDstTex, vUv);
    vec4 s = texture(uSrcTex, vUv);
    float sA = s.a;
    float dA = d.a;
    if (sA <= 0.001) {
        fragColor = d;
        return;
    }
    if (uBlendMode == 0 || dA <= 0.001) {
        fragColor = s + d * (1.0 - sA);
        return;
    }
    vec3 sr = clamp(s.rgb / sA, 0.0, 1.0);
    vec3 dr = clamp(d.rgb / dA, 0.0, 1.0);
    vec3 br = vec3(
        blendChannel(uBlendMode, sr.r, dr.r),
        blendChannel(uBlendMode, sr.g, dr.g),
        blendChannel(uBlendMode, sr.b, dr.b)
    );
    vec3 outRgb = (1.0 - dA) * s.rgb + (1.0 - sA) * d.rgb + sA * dA * br;
    float outA = sA + dA * (1.0 - sA);
    fragColor = vec4(outRgb, outA);
}
)";

constexpr const char* kDesatFragSrc = R"(#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
    vec4 c = texture(uTex, vUv);
    float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    fragColor = vec4(vec3(lum), c.a);
}
)";

constexpr const char* kAdjFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform int uAdjKind;
uniform vec3 uAdjParams;
uniform float uOpacity;
out vec4 fragColor;

float hue2rgb(float p, float q, float t) {
    if (t < 0.0) t += 1.0;
    if (t > 1.0) t -= 1.0;
    if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
    if (t < 0.5) return q;
    if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    return p;
}

void main() {
    vec4 src = texture(uTex, vUv);
    float a = src.a;
    if (a <= 0.001 || uAdjKind == 0) {
        fragColor = src;
        return;
    }
    vec3 rgb = clamp(src.rgb / a, 0.0, 1.0);
    vec3 outRgb = rgb;

    if (uAdjKind == 1) {
        // HSL Shift (p0 = hue deg, p1 = sat delta, p2 = light delta)
        float maxC = max(rgb.r, max(rgb.g, rgb.b));
        float minC = min(rgb.r, min(rgb.g, rgb.b));
        float h = 0.0, s = 0.0, l = (maxC + minC) * 0.5;
        float d = maxC - minC;
        if (d > 0.0001) {
            s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
            if (maxC == rgb.r) h = (rgb.g - rgb.b) / d + (rgb.g < rgb.b ? 6.0 : 0.0);
            else if (maxC == rgb.g) h = (rgb.b - rgb.r) / d + 2.0;
            else h = (rgb.r - rgb.g) / d + 4.0;
            h /= 6.0;
        }
        h = fract(h + uAdjParams.x / 360.0 + 10.0);
        s = clamp(s + uAdjParams.y, 0.0, 1.0);
        l = clamp(l + uAdjParams.z, 0.0, 1.0);
        float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
        float p = 2.0 * l - q;
        outRgb = vec3(hue2rgb(p, q, h + 1.0 / 3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0 / 3.0));
    } else if (uAdjKind == 2) {
        // Brightness & Contrast
        float ctr = clamp(1.0 + uAdjParams.y, 0.2, 2.5);
        outRgb = clamp((rgb + uAdjParams.x - 0.5) * ctr + 0.5, 0.0, 1.0);
    } else if (uAdjKind == 3) {
        // Color Balance
        outRgb = clamp(rgb + uAdjParams * 0.45, 0.0, 1.0);
    } else if (uAdjKind == 4) {
        // Curves (p0=S-contrast, p1=gamma delta, p2=lift)
        float gam = clamp(1.0 / max(0.25, 1.0 + uAdjParams.y), 0.35, 2.8);
        vec3 v = pow(clamp(rgb + uAdjParams.z, 0.0, 1.0), vec3(gam));
        vec3 sCurve = v * v * (3.0 - 2.0 * v);
        outRgb = clamp(mix(v, sCurve, uAdjParams.x), 0.0, 1.0);
    } else if (uAdjKind == 5) {
        // Vignette (p0=strength, p1=radius)
        float dist = length(vUv - vec2(0.5)) * 1.414;
        float vig = 1.0 - clamp(uAdjParams.x, 0.0, 1.0) * smoothstep(clamp(uAdjParams.y, 0.15, 0.9), 1.05, dist);
        outRgb = rgb * vig;
    }

    vec3 mixed = mix(rgb, outRgb, clamp(uOpacity, 0.0, 1.0));
    fragColor = vec4(mixed * a, a);
}
)";

constexpr const char* kGuideVertSrc = R"(#version 300 es
precision highp float;
layout(location = 0) in vec2 aCanvasPos;
uniform vec2 uViewport;
uniform vec2 uCanvasSize;
uniform vec2 uPan;
uniform float uZoom;
uniform float uRotation;
uniform int uFlipX;

void main() {
    vec2 centered = aCanvasPos - uCanvasSize * 0.5;
    if (uFlipX != 0) centered.x = -centered.x;
    float c = cos(uRotation);
    float s = sin(uRotation);
    vec2 rotated = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c);
    vec2 screenPos = rotated * uZoom + uViewport * 0.5 + uPan;
    vec2 ndc = (screenPos / uViewport) * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}
)";

constexpr const char* kGuideFragSrc = R"(#version 300 es
precision mediump float;
uniform vec4 uColor;
out vec4 fragColor;
void main() {
    fragColor = uColor;
}
)";

GLuint compileShader(GLenum type, const char* src) {
    GLuint shader = glCreateShader(type);
    if (!shader) return 0;
    glShaderSource(shader, 1, &src, nullptr);
    glCompileShader(shader);
    GLint compiled = 0;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &compiled);
    if (!compiled) {
        char log[512];
        glGetShaderInfoLog(shader, sizeof(log), nullptr, log);
        LOGE("Shader compile failed: %s", log);
        glDeleteShader(shader);
        return 0;
    }
    return shader;
}

GLuint linkProgram(const char* vertSrc, const char* fragSrc) {
    GLuint vs = compileShader(GL_VERTEX_SHADER, vertSrc);
    GLuint fs = compileShader(GL_FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
        if (vs) glDeleteShader(vs);
        if (fs) glDeleteShader(fs);
        return 0;
    }
    GLuint prog = glCreateProgram();
    glAttachShader(prog, vs);
    glAttachShader(prog, fs);
    glLinkProgram(prog);
    glDeleteShader(vs);
    glDeleteShader(fs);

    GLint linked = 0;
    glGetProgramiv(prog, GL_LINK_STATUS, &linked);
    if (!linked) {
        char log[512];
        glGetProgramInfoLog(prog, sizeof(log), nullptr, log);
        LOGE("Program link failed: %s", log);
        glDeleteProgram(prog);
        return 0;
    }
    return prog;
}

class NativeSurfaceHost {
public:
    atelier::AtelierEngine engine;
    int32_t activeLayerId = 0;
    int64_t lastFrameTimeUs = 0;
    int32_t lastUploadedTiles = 0;
    bool viewFlipX = false;
    bool darkBackdrop = false;
    bool valueCheckBW = false;

    NativeSurfaceHost() {
        engine.initCanvas(2400, 3200);
        activeLayerId = engine.createLayer();
    }

    ~NativeSurfaceHost() {
        releaseSurfaceAndContext();
    }

    bool attachSurface(ANativeWindow* win) {
        releaseSurfaceAndContext();
        if (!win) return false;
        window_ = win;

        display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
        if (display_ == EGL_NO_DISPLAY) return false;
        EGLint major = 0, minor = 0;
        if (!eglInitialize(display_, &major, &minor)) return false;

        const EGLint configAttribs[] = {
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RED_SIZE, 8,
            EGL_GREEN_SIZE, 8,
            EGL_BLUE_SIZE, 8,
            EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, 0,
            EGL_STENCIL_SIZE, 0,
            EGL_NONE
        };
        EGLint numConfigs = 0;
        if (!eglChooseConfig(display_, configAttribs, &config_, 1, &numConfigs) || numConfigs == 0) return false;

        EGLint format = 0;
        eglGetConfigAttrib(display_, config_, EGL_NATIVE_VISUAL_ID, &format);
        ANativeWindow_setBuffersGeometry(window_, 0, 0, format);

        surface_ = eglCreateWindowSurface(display_, config_, window_, nullptr);
        if (surface_ == EGL_NO_SURFACE) return false;

        const EGLint ctxAttribs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
        context_ = eglCreateContext(display_, config_, EGL_NO_CONTEXT, ctxAttribs);
        if (context_ == EGL_NO_CONTEXT) return false;

        if (!eglMakeCurrent(display_, surface_, surface_, context_)) return false;
        eglSwapInterval(display_, 1);

        if (!initGlResources()) return false;

        surfaceWidth_ = ANativeWindow_getWidth(window_);
        surfaceHeight_ = ANativeWindow_getHeight(window_);
        knownGeneration_ = engine.getStats().canvasGeneration;
        return true;
    }

    void resizeSurface(int32_t width, int32_t height) {
        if (width > 0 && height > 0) {
            surfaceWidth_ = width;
            surfaceHeight_ = height;
        }
    }

    void releaseSurfaceAndContext() {
        if (display_ != EGL_NO_DISPLAY && context_ != EGL_NO_CONTEXT && surface_ != EGL_NO_SURFACE) {
            eglMakeCurrent(display_, surface_, surface_, context_);
            clearTileTextures();
            releaseOffscreenFbos();
            if (backdropProgram_) { glDeleteProgram(backdropProgram_); backdropProgram_ = 0; }
            if (tileProgram_) { glDeleteProgram(tileProgram_); tileProgram_ = 0; }
            if (watercolorProgram_) { glDeleteProgram(watercolorProgram_); watercolorProgram_ = 0; }
            if (paperProgram_) { glDeleteProgram(paperProgram_); paperProgram_ = 0; }
            if (blendProgram_) { glDeleteProgram(blendProgram_); blendProgram_ = 0; }
            if (guideProgram_) { glDeleteProgram(guideProgram_); guideProgram_ = 0; }
            if (desatProgram_) { glDeleteProgram(desatProgram_); desatProgram_ = 0; }
            if (adjProgram_) { glDeleteProgram(adjProgram_); adjProgram_ = 0; }
            if (quadVbo_) { glDeleteBuffers(1, &quadVbo_); quadVbo_ = 0; }
            if (quadVao_) { glDeleteVertexArrays(1, &quadVao_); quadVao_ = 0; }
            if (guideVbo_) { glDeleteBuffers(1, &guideVbo_); guideVbo_ = 0; }
            if (guideVao_) { glDeleteVertexArrays(1, &guideVao_); guideVao_ = 0; }
            eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
        }
        if (surface_ != EGL_NO_SURFACE && display_ != EGL_NO_DISPLAY) eglDestroySurface(display_, surface_);
        if (context_ != EGL_NO_CONTEXT && display_ != EGL_NO_DISPLAY) eglDestroyContext(display_, context_);
        if (display_ != EGL_NO_DISPLAY) eglTerminate(display_);
        surface_ = EGL_NO_SURFACE;
        context_ = EGL_NO_CONTEXT;
        display_ = EGL_NO_DISPLAY;
        if (window_) {
            ANativeWindow_release(window_);
            window_ = nullptr;
        }
    }

    bool renderFrame(
        int32_t viewportWidth,
        int32_t viewportHeight,
        float panX,
        float panY,
        float zoom,
        float rotationRad
    ) {
        if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE || context_ == EGL_NO_CONTEXT) {
            return false;
        }
        const auto start = std::chrono::steady_clock::now();

        if (eglGetCurrentContext() != context_) {
            if (!eglMakeCurrent(display_, surface_, surface_, context_)) return false;
        }

        const int32_t vpW = viewportWidth > 0 ? viewportWidth : surfaceWidth_;
        const int32_t vpH = viewportHeight > 0 ? viewportHeight : surfaceHeight_;
        if (vpW <= 0 || vpH <= 0) return false;

        const atelier::EngineStats stats = engine.getStats();
        if (stats.canvasGeneration != knownGeneration_) {
            clearTileTextures();
            knownGeneration_ = stats.canvasGeneration;
        }

        // Upload ONLY dirty 256x256 tiles — zero CPU readbacks on the stroke/frame hot path
        const auto dirtyUploads = engine.consumeDirtyTileUploads();
        int32_t uploadedCount = 0;
        for (const auto& u : dirtyUploads) {
            const GpuTileKey key{u.layerId, u.tx, u.ty};
            if (!u.exists) {
                auto it = tileTextures_.find(key);
                if (it != tileTextures_.end()) {
                    glDeleteTextures(1, &it->second);
                    tileTextures_.erase(it);
                }
                continue;
            }
            auto it = tileTextures_.find(key);
            if (it == tileTextures_.end()) {
                GLuint tex = 0;
                glGenTextures(1, &tex);
                glBindTexture(GL_TEXTURE_2D, tex);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
                glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
                glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, atelier::kTileSize, atelier::kTileSize, 0, GL_RGBA, GL_UNSIGNED_BYTE, u.pixels.data());
                tileTextures_.emplace(key, tex);
            } else {
                glBindTexture(GL_TEXTURE_2D, it->second);
                glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
                glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, atelier::kTileSize, atelier::kTileSize, GL_RGBA, GL_UNSIGNED_BYTE, u.pixels.data());
            }
            ++uploadedCount;
        }
        lastUploadedTiles = uploadedCount;

        // Upload live WatercolorFluidSim overlay texture ONLY when dirty (sub-ms, zero glReadPixels)
        bool hasWcOverlay = false;
        {
            int32_t wcW = 0, wcH = 0;
            const bool dirty = engine.copyWatercolorOverlayIfDirty(wcOverlayVersion_, wcW, wcH, wcScratchRgba_, hasWcOverlay);
            if (dirty && wcW > 0 && wcH > 0 && !wcScratchRgba_.empty()) {
                if (wcOverlayTex_ == 0) {
                    glGenTextures(1, &wcOverlayTex_);
                    glBindTexture(GL_TEXTURE_2D, wcOverlayTex_);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
                    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
                } else {
                    glBindTexture(GL_TEXTURE_2D, wcOverlayTex_);
                }
                glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
                if (wcTexW_ != wcW || wcTexH_ != wcH) {
                    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, wcW, wcH, 0, GL_RGBA, GL_UNSIGNED_BYTE, wcScratchRgba_.data());
                    wcTexW_ = wcW;
                    wcTexH_ = wcH;
                } else {
                    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, wcW, wcH, GL_RGBA, GL_UNSIGNED_BYTE, wcScratchRgba_.data());
                }
            }
        }

        const auto summaries = engine.getLayerSummaries();
        std::unordered_map<int32_t, bool> groupVisible;
        for (const auto& layer : summaries) {
            if (layer.kind == 2) groupVisible[layer.id] = layer.visible;
        }
        const auto isLayerVisibleEff = [&](const atelier::LayerSummary& l) -> bool {
            if (!l.visible || l.opacity <= 0.001f || l.kind == 2) return false;
            if (l.groupId > 0) {
                auto git = groupVisible.find(l.groupId);
                if (git != groupVisible.end() && !git->second) return false;
            }
            return true;
        };

        bool needsBlendFbo = valueCheckBW;
        for (const auto& layer : summaries) {
            if (isLayerVisibleEff(layer) && (layer.blendMode != 0 || layer.clipped || (layer.kind == 1 && layer.adjustment.kind != 0))) {
                needsBlendFbo = true;
                break;
            }
        }

        const float bgR = static_cast<float>((stats.bgArgb >> 16) & 0xFFu) / 255.0f;
        const float bgG = static_cast<float>((stats.bgArgb >> 8) & 0xFFu) / 255.0f;
        const float bgB = static_cast<float>(stats.bgArgb & 0xFFu) / 255.0f;
        const float safeZoom = std::max(0.05f, zoom);

        const auto drawBackdropPass = [&]() {
            if (!backdropProgram_) return;
            glDisable(GL_BLEND);
            glUseProgram(backdropProgram_);
            glUniform2f(backdropLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
            glUniform2f(backdropLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            glUniform2f(backdropLocPan_, panX, panY);
            glUniform1f(backdropLocZoom_, safeZoom);
            glUniform1f(backdropLocRotation_, rotationRad);
            glUniform1i(backdropLocFlipX_, viewFlipX ? 1 : 0);
            glUniform1i(backdropLocDark_, darkBackdrop ? 1 : 0);
            glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        };

        const auto drawPaperPass = [&]() {
            glDisable(GL_BLEND);
            glUseProgram(paperProgram_);
            glUniform2f(paperLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
            glUniform2f(paperLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            glUniform2f(paperLocPan_, panX, panY);
            glUniform1f(paperLocZoom_, safeZoom);
            glUniform1f(paperLocRotation_, rotationRad);
            glUniform1i(paperLocFlipX_, viewFlipX ? 1 : 0);
            glUniform4f(paperLocRect_, 0.0f, 0.0f, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            glUniform1i(paperLocPreset_, stats.paperPreset);
            glUniform1f(paperLocStrength_, stats.paperStrength);
            glUniform3f(paperLocBgColor_, bgR, bgG, bgB);
            glUniform1i(paperLocTransparent_, stats.bgTransparent ? 1 : 0);
            glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        };

        const auto drawLayerTiles = [&](const atelier::LayerSummary& layer, float opacityOverride) {
            glUseProgram(tileProgram_);
            glUniform2f(tileLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
            glUniform2f(tileLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            glUniform2f(tileLocPan_, panX, panY);
            glUniform1f(tileLocZoom_, safeZoom);
            glUniform1f(tileLocRotation_, rotationRad);
            glUniform1i(tileLocFlipX_, viewFlipX ? 1 : 0);
            glUniform1i(tileLocTex_, 0);
            glUniform1f(tileLocOpacity_, opacityOverride);
            glActiveTexture(GL_TEXTURE0);
            for (const auto& kv : tileTextures_) {
                if (kv.first.layerId != layer.id) continue;
                glUniform4f(
                    tileLocRect_,
                    static_cast<float>(kv.first.tx * atelier::kTileSize),
                    static_cast<float>(kv.first.ty * atelier::kTileSize),
                    static_cast<float>(atelier::kTileSize),
                    static_cast<float>(atelier::kTileSize)
                );
                glBindTexture(GL_TEXTURE_2D, kv.second);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
            }
        };

        const auto drawClippedLayerTiles = [&](const atelier::LayerSummary& layer, const atelier::LayerSummary& baseLayer) {
            glUseProgram(tileProgram_);
            glUniform2f(tileLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
            glUniform2f(tileLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            glUniform2f(tileLocPan_, panX, panY);
            glUniform1f(tileLocZoom_, safeZoom);
            glUniform1f(tileLocRotation_, rotationRad);
            glUniform1i(tileLocFlipX_, viewFlipX ? 1 : 0);
            glUniform1i(tileLocTex_, 0);
            glActiveTexture(GL_TEXTURE0);
            for (const auto& kv : tileTextures_) {
                if (kv.first.layerId != layer.id) continue;
                const auto baseIt = tileTextures_.find(GpuTileKey{baseLayer.id, kv.first.tx, kv.first.ty});
                if (baseIt == tileTextures_.end()) continue;
                glUniform4f(
                    tileLocRect_,
                    static_cast<float>(kv.first.tx * atelier::kTileSize),
                    static_cast<float>(kv.first.ty * atelier::kTileSize),
                    static_cast<float>(atelier::kTileSize),
                    static_cast<float>(atelier::kTileSize)
                );
                glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
                glUniform1f(tileLocOpacity_, layer.opacity);
                glBindTexture(GL_TEXTURE_2D, kv.second);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);

                glBlendFunc(GL_ZERO, GL_SRC_ALPHA);
                glUniform1f(tileLocOpacity_, baseLayer.opacity);
                glBindTexture(GL_TEXTURE_2D, baseIt->second);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
            }
            glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
        };

        const auto drawWatercolorOverlayPass = [&]() {
            if (!hasWcOverlay || wcOverlayTex_ == 0 || wcTexW_ <= 0 || wcTexH_ <= 0) return;
            glEnable(GL_BLEND);
            glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
            if (watercolorProgram_ != 0) {
                glUseProgram(watercolorProgram_);
                glUniform2f(wcLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
                glUniform2f(wcLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
                glUniform2f(wcLocPan_, panX, panY);
                glUniform1f(wcLocZoom_, safeZoom);
                glUniform1f(wcLocRotation_, rotationRad);
                glUniform1i(wcLocFlipX_, viewFlipX ? 1 : 0);
                glUniform4f(wcLocRect_, 0.0f, 0.0f, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
                glUniform1i(wcLocTex_, 0);
                glUniform2f(wcLocTexSize_, static_cast<float>(wcTexW_), static_cast<float>(wcTexH_));
                glUniform1i(wcLocPaperPreset_, stats.paperPreset);
                glUniform1f(wcLocPaperStrength_, stats.paperStrength);
            } else {
                glUseProgram(tileProgram_);
                glUniform2f(tileLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
                glUniform2f(tileLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
                glUniform2f(tileLocPan_, panX, panY);
                glUniform1f(tileLocZoom_, safeZoom);
                glUniform1f(tileLocRotation_, rotationRad);
                glUniform1i(tileLocFlipX_, viewFlipX ? 1 : 0);
                glUniform1i(tileLocTex_, 0);
                glUniform1f(tileLocOpacity_, 1.0f);
                glUniform4f(tileLocRect_, 0.0f, 0.0f, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
            }
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D, wcOverlayTex_);
            glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        };

        const float clrR = darkBackdrop ? 0.0706f : 0.9255f;
        const float clrG = darkBackdrop ? 0.0706f : 0.9333f;
        const float clrB = darkBackdrop ? 0.0824f : 0.9490f;

        if (!needsBlendFbo) {
            glBindFramebuffer(GL_FRAMEBUFFER, 0);
            glViewport(0, 0, vpW, vpH);
            glClearColor(clrR, clrG, clrB, 1.0f);
            glClear(GL_COLOR_BUFFER_BIT);
            glBindVertexArray(quadVao_);
            drawBackdropPass();
            drawPaperPass();
            glEnable(GL_BLEND);
            glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
            for (const auto& layer : summaries) {
                if (!isLayerVisibleEff(layer)) continue;
                drawLayerTiles(layer, layer.opacity);
            }
            drawWatercolorOverlayPass();
        } else {
            ensureOffscreenFbos(vpW, vpH);
            glBindVertexArray(quadVao_);

            // Start scene in FBO A with dotted studio desk + canvas drop shadow + paper background
            glBindFramebuffer(GL_FRAMEBUFFER, sceneFboA_);
            glViewport(0, 0, vpW, vpH);
            glClearColor(clrR, clrG, clrB, 1.0f);
            glClear(GL_COLOR_BUFFER_BIT);
            drawBackdropPass();
            drawPaperPass();

            GLuint curFbo = sceneFboA_;
            GLuint curTex = sceneTexA_;
            GLuint altFbo = sceneFboB_;
            GLuint altTex = sceneTexB_;

            const atelier::LayerSummary* clipBase = nullptr;
            for (const auto& layer : summaries) {
                if (layer.kind == 2) continue;
                const bool visibleEff = isLayerVisibleEff(layer);
                if (layer.kind == 0 && !layer.clipped) {
                    clipBase = visibleEff ? &layer : nullptr;
                }
                if (!visibleEff) continue;
                if (layer.clipped && !clipBase) continue;

                if (layer.kind == 1 && layer.adjustment.kind != 0 && adjProgram_) {
                    // Real-time non-destructive GPU Adjustment Layer pass (full-canvas or clipped to clipBase)
                    if (layer.clipped && clipBase != nullptr) {
                        // 1. Render clipBase alpha mask into layerFbo_
                        glBindFramebuffer(GL_FRAMEBUFFER, layerFbo_);
                        glDisable(GL_BLEND);
                        glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
                        glClear(GL_COLOR_BUFFER_BIT);
                        glEnable(GL_BLEND);
                        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
                        drawLayerTiles(*clipBase, clipBase->opacity);

                        // 2. Render adjusted curTex into layerFbo_ multiplied by clipBase alpha (DST_ALPHA, ZERO)
                        glBlendFunc(GL_DST_ALPHA, GL_ZERO);
                        glUseProgram(adjProgram_);
                        glActiveTexture(GL_TEXTURE0);
                        glBindTexture(GL_TEXTURE_2D, curTex);
                        glUniform1i(adjLocTex_, 0);
                        glUniform1i(adjLocKind_, layer.adjustment.kind);
                        glUniform3f(adjLocParams_, layer.adjustment.p0, layer.adjustment.p1, layer.adjustment.p2);
                        glUniform1f(adjLocOpacity_, layer.opacity);
                        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);

                        // 3. Composite clipped adjusted layerTex_ over curTex into altFbo (Normal mode)
                        glBindFramebuffer(GL_FRAMEBUFFER, altFbo);
                        glDisable(GL_BLEND);
                        glUseProgram(blendProgram_);
                        glActiveTexture(GL_TEXTURE0);
                        glBindTexture(GL_TEXTURE_2D, curTex);
                        glUniform1i(blendLocDst_, 0);
                        glActiveTexture(GL_TEXTURE1);
                        glBindTexture(GL_TEXTURE_2D, layerTex_);
                        glUniform1i(blendLocSrc_, 1);
                        glUniform1i(blendLocMode_, 0);
                        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
                        glActiveTexture(GL_TEXTURE0);
                        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
                    } else {
                        glBindFramebuffer(GL_FRAMEBUFFER, altFbo);
                        glDisable(GL_BLEND);
                        glUseProgram(adjProgram_);
                        glActiveTexture(GL_TEXTURE0);
                        glBindTexture(GL_TEXTURE_2D, curTex);
                        glUniform1i(adjLocTex_, 0);
                        glUniform1i(adjLocKind_, layer.adjustment.kind);
                        glUniform3f(adjLocParams_, layer.adjustment.p0, layer.adjustment.p1, layer.adjustment.p2);
                        glUniform1f(adjLocOpacity_, layer.opacity);
                        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
                    }
                    std::swap(curFbo, altFbo);
                    std::swap(curTex, altTex);
                } else if (layer.clipped) {
                    // Render clipped raster layer into layerFbo_ masked by clipBase effective alpha
                    glBindFramebuffer(GL_FRAMEBUFFER, layerFbo_);
                    glDisable(GL_BLEND);
                    glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
                    glClear(GL_COLOR_BUFFER_BIT);
                    glEnable(GL_BLEND);
                    drawClippedLayerTiles(layer, *clipBase);

                    glBindFramebuffer(GL_FRAMEBUFFER, altFbo);
                    glDisable(GL_BLEND);
                    glUseProgram(blendProgram_);
                    glActiveTexture(GL_TEXTURE0);
                    glBindTexture(GL_TEXTURE_2D, curTex);
                    glUniform1i(blendLocDst_, 0);
                    glActiveTexture(GL_TEXTURE1);
                    glBindTexture(GL_TEXTURE_2D, layerTex_);
                    glUniform1i(blendLocSrc_, 1);
                    glUniform1i(blendLocMode_, layer.blendMode);
                    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
                    glActiveTexture(GL_TEXTURE0);
                    std::swap(curFbo, altFbo);
                    std::swap(curTex, altTex);
                } else if (layer.blendMode == 0) {
                    glBindFramebuffer(GL_FRAMEBUFFER, curFbo);
                    glEnable(GL_BLEND);
                    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
                    drawLayerTiles(layer, layer.opacity);
                } else {
                    // Render layer alone into layerFbo_
                    glBindFramebuffer(GL_FRAMEBUFFER, layerFbo_);
                    glDisable(GL_BLEND);
                    glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
                    glClear(GL_COLOR_BUFFER_BIT);
                    glEnable(GL_BLEND);
                    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
                    drawLayerTiles(layer, layer.opacity);

                    // Composite curTex + layerTex_ into altFbo using exact W3C blend mode shader
                    glBindFramebuffer(GL_FRAMEBUFFER, altFbo);
                    glDisable(GL_BLEND);
                    glUseProgram(blendProgram_);
                    glActiveTexture(GL_TEXTURE0);
                    glBindTexture(GL_TEXTURE_2D, curTex);
                    glUniform1i(blendLocDst_, 0);
                    glActiveTexture(GL_TEXTURE1);
                    glBindTexture(GL_TEXTURE_2D, layerTex_);
                    glUniform1i(blendLocSrc_, 1);
                    glUniform1i(blendLocMode_, layer.blendMode);
                    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
                    glActiveTexture(GL_TEXTURE0);
                    std::swap(curFbo, altFbo);
                    std::swap(curTex, altTex);
                }
            }

            if (hasWcOverlay && wcOverlayTex_ != 0) {
                glBindFramebuffer(GL_FRAMEBUFFER, curFbo);
                drawWatercolorOverlayPass();
            }

            // Blit final composed image directly to screen (with optional live GPU B&W Value Check)
            glBindFramebuffer(GL_FRAMEBUFFER, 0);
            glViewport(0, 0, vpW, vpH);
            glDisable(GL_BLEND);
            if (valueCheckBW && desatProgram_) {
                glUseProgram(desatProgram_);
                glActiveTexture(GL_TEXTURE0);
                glBindTexture(GL_TEXTURE_2D, curTex);
                glUniform1i(desatLocTex_, 0);
                glBindVertexArray(quadVao_);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
            } else {
                glBindFramebuffer(GL_READ_FRAMEBUFFER, curFbo);
                glBindFramebuffer(GL_DRAW_FRAMEBUFFER, 0);
                glBlitFramebuffer(0, 0, vpW, vpH, 0, 0, vpW, vpH, GL_COLOR_BUFFER_BIT, GL_NEAREST);
            }
            glBindFramebuffer(GL_FRAMEBUFFER, 0);
            glActiveTexture(GL_TEXTURE0);
        }

        // 3. Live Symmetry, Perspective & Selection Guide Overlays
        if (stats.symmetryMode != 0) {
            drawSymmetryGuides(vpW, vpH, stats.canvasWidth, stats.canvasHeight, panX, panY, safeZoom, rotationRad, stats.symmetryMode);
        }
        if (stats.perspective.mode != 0) {
            drawPerspectiveGuides(vpW, vpH, stats.canvasWidth, stats.canvasHeight, panX, panY, safeZoom, rotationRad, stats.perspective);
        }
        if (stats.selection.mode != 0) {
            drawSelectionOverlay(vpW, vpH, stats.canvasWidth, stats.canvasHeight, panX, panY, safeZoom, rotationRad, stats.selection);
        }

        glBindVertexArray(0);
        const EGLBoolean swapped = eglSwapBuffers(display_, surface_);

        const auto end = std::chrono::steady_clock::now();
        lastFrameTimeUs = std::chrono::duration_cast<std::chrono::microseconds>(end - start).count();
        return swapped == EGL_TRUE;
    }

private:
    void drawSymmetryGuides(int32_t vpW, int32_t vpH, int32_t cW, int32_t cH, float panX, float panY, float zoom, float rot, int32_t mode) {
        const float w = static_cast<float>(cW);
        const float h = static_cast<float>(cH);
        const float cx = w * 0.5f;
        const float cy = h * 0.5f;
        std::vector<float> verts;
        const auto addLine = [&](float x0, float y0, float x1, float y1) {
            verts.push_back(x0); verts.push_back(y0);
            verts.push_back(x1); verts.push_back(y1);
        };
        if (mode == 1 || mode == 3) addLine(cx, 0.0f, cx, h);
        if (mode == 2 || mode == 3) addLine(0.0f, cy, w, cy);
        if (mode == 4) {
            const float r = std::hypot(cx, cy);
            for (int32_t k = 0; k < 4; ++k) {
                const float a = static_cast<float>(k) * (kPi * 0.25f);
                addLine(cx - std::cos(a) * r, cy - std::sin(a) * r, cx + std::cos(a) * r, cy + std::sin(a) * r);
            }
        }
        if (verts.empty()) return;

        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glUseProgram(guideProgram_);
        glUniform2f(guideLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
        glUniform2f(guideLocCanvas_, w, h);
        glUniform2f(guideLocPan_, panX, panY);
        glUniform1f(guideLocZoom_, zoom);
        glUniform1f(guideLocRotation_, rot);
        glUniform1i(guideLocFlipX_, viewFlipX ? 1 : 0);
        glUniform4f(guideLocColor_, 0.91f, 0.36f, 0.25f, 0.65f);

        glBindVertexArray(guideVao_);
        glBindBuffer(GL_ARRAY_BUFFER, guideVbo_);
        glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(verts.size() * sizeof(float)), verts.data(), GL_DYNAMIC_DRAW);
        glLineWidth(2.0f);
        glDrawArrays(GL_LINES, 0, static_cast<GLsizei>(verts.size() / 2));
    }

    void drawPerspectiveGuides(
        int32_t vpW, int32_t vpH, int32_t cW, int32_t cH,
        float panX, float panY, float zoom, float rot,
        const atelier::PerspectiveState& p
    ) {
        const float w = static_cast<float>(cW);
        const float h = static_cast<float>(cH);
        std::vector<float> verts;
        const auto addLine = [&](float x0, float y0, float x1, float y1) {
            verts.push_back(x0); verts.push_back(y0);
            verts.push_back(x1); verts.push_back(y1);
        };
        if (p.mode == 4) {
            // Isometric 30-degree grid
            const float step = std::max(120.0f, w / 10.0f);
            const float slope = 0.57735026f; // tan(30 deg)
            for (float x = -h; x <= w + h; x += step) {
                addLine(x, 0.0f, x, h);
                addLine(0.0f, x * slope, w, (w + x) * slope);
                addLine(w, x * slope, 0.0f, (w + x) * slope);
            }
        } else {
            // Horizon line
            const float hy = p.horizonY * h;
            addLine(0.0f, hy, w, hy);
            const auto addVpFan = [&](float vxNorm, float vyNorm) {
                const float vx = vxNorm * w;
                const float vy = vyNorm * h;
                const float r = std::hypot(w, h) * 1.4f;
                for (int i = 0; i < 12; ++i) {
                    const float a = static_cast<float>(i) * (2.0f * kPi / 12.0f);
                    addLine(vx, vy, vx + std::cos(a) * r, vy + std::sin(a) * r);
                }
            };
            addVpFan(p.vp1x, p.vp1y);
            if (p.mode >= 2) addVpFan(p.vp2x, p.vp2y);
            if (p.mode >= 3) addVpFan(p.vp3x, p.vp3y);
        }
        if (verts.empty()) return;

        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glUseProgram(guideProgram_);
        glUniform2f(guideLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
        glUniform2f(guideLocCanvas_, w, h);
        glUniform2f(guideLocPan_, panX, panY);
        glUniform1f(guideLocZoom_, zoom);
        glUniform1f(guideLocRotation_, rot);
        glUniform1i(guideLocFlipX_, viewFlipX ? 1 : 0);
        glUniform4f(guideLocColor_, 0.18f, 0.52f, 0.90f, 0.42f);

        glBindVertexArray(guideVao_);
        glBindBuffer(GL_ARRAY_BUFFER, guideVbo_);
        glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(verts.size() * sizeof(float)), verts.data(), GL_DYNAMIC_DRAW);
        glLineWidth(1.5f);
        glDrawArrays(GL_LINES, 0, static_cast<GLsizei>(verts.size() / 2));
    }

    void drawSelectionOverlay(
        int32_t vpW, int32_t vpH, int32_t cW, int32_t cH,
        float panX, float panY, float zoom, float rot,
        const atelier::SelectionState& s
    ) {
        const float minX = std::min(s.x0, s.x1), maxX = std::max(s.x0, s.x1);
        const float minY = std::min(s.y0, s.y1), maxY = std::max(s.y0, s.y1);
        std::vector<float> verts;
        if (s.mode == 1 || s.mode == 4) {
            verts = {minX, minY, maxX, minY, maxX, maxY, minX, maxY};
        } else if (s.mode == 2) {
            const float cx = (minX + maxX) * 0.5f, cy = (minY + maxY) * 0.5f;
            const float rx = (maxX - minX) * 0.5f, ry = (maxY - minY) * 0.5f;
            for (int i = 0; i < 48; ++i) {
                const float a = static_cast<float>(i) * (2.0f * kPi / 48.0f);
                verts.push_back(cx + std::cos(a) * rx);
                verts.push_back(cy + std::sin(a) * ry);
            }
        } else if (s.mode == 3 && s.polygon.size() >= 3) {
            verts.reserve(s.polygon.size() * 2);
            for (const auto& pt : s.polygon) {
                verts.push_back(pt.x);
                verts.push_back(pt.y);
            }
        }
        if (verts.empty()) return;

        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glUseProgram(guideProgram_);
        glUniform2f(guideLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
        glUniform2f(guideLocCanvas_, static_cast<float>(cW), static_cast<float>(cH));
        glUniform2f(guideLocPan_, panX, panY);
        glUniform1f(guideLocZoom_, zoom);
        glUniform1f(guideLocRotation_, rot);
        glUniform1i(guideLocFlipX_, viewFlipX ? 1 : 0);
        glUniform4f(guideLocColor_, s.inverted ? 0.95f : 0.12f, s.inverted ? 0.35f : 0.72f, 0.96f, 0.85f);

        glBindVertexArray(guideVao_);
        glBindBuffer(GL_ARRAY_BUFFER, guideVbo_);
        glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(verts.size() * sizeof(float)), verts.data(), GL_DYNAMIC_DRAW);
        glLineWidth(2.5f);
        glDrawArrays(GL_LINE_LOOP, 0, static_cast<GLsizei>(verts.size() / 2));
    }

    void ensureOffscreenFbos(int32_t w, int32_t h) {
        if (fboW_ == w && fboH_ == h && sceneFboA_ && sceneFboB_ && layerFbo_) return;
        releaseOffscreenFbos();
        const auto makeTarget = [&](GLuint& fbo, GLuint& tex) {
            glGenTextures(1, &tex);
            glBindTexture(GL_TEXTURE_2D, tex);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
            glGenFramebuffers(1, &fbo);
            glBindFramebuffer(GL_FRAMEBUFFER, fbo);
            glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
        };
        makeTarget(sceneFboA_, sceneTexA_);
        makeTarget(sceneFboB_, sceneTexB_);
        makeTarget(layerFbo_, layerTex_);
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
        fboW_ = w;
        fboH_ = h;
    }

    void releaseOffscreenFbos() {
        if (sceneFboA_) { glDeleteFramebuffers(1, &sceneFboA_); sceneFboA_ = 0; }
        if (sceneTexA_) { glDeleteTextures(1, &sceneTexA_); sceneTexA_ = 0; }
        if (sceneFboB_) { glDeleteFramebuffers(1, &sceneFboB_); sceneFboB_ = 0; }
        if (sceneTexB_) { glDeleteTextures(1, &sceneTexB_); sceneTexB_ = 0; }
        if (layerFbo_) { glDeleteFramebuffers(1, &layerFbo_); layerFbo_ = 0; }
        if (layerTex_) { glDeleteTextures(1, &layerTex_); layerTex_ = 0; }
        fboW_ = fboH_ = 0;
    }

    bool initGlResources() {
        backdropProgram_ = linkProgram(kScreenVertSrc, kBackdropFragSrc);
        paperProgram_ = linkProgram(kQuadVertSrc, kPaperFragSrc);
        tileProgram_ = linkProgram(kQuadVertSrc, kTileFragSrc);
        watercolorProgram_ = linkProgram(kQuadVertSrc, kWatercolorFragSrc);
        blendProgram_ = linkProgram(kScreenVertSrc, kBlendFragSrc);
        guideProgram_ = linkProgram(kGuideVertSrc, kGuideFragSrc);
        desatProgram_ = linkProgram(kScreenVertSrc, kDesatFragSrc);
        adjProgram_ = linkProgram(kScreenVertSrc, kAdjFragSrc);
        if (!paperProgram_ || !tileProgram_ || !blendProgram_ || !guideProgram_) return false;
        if (watercolorProgram_) {
            wcLocViewport_ = glGetUniformLocation(watercolorProgram_, "uViewport");
            wcLocCanvas_ = glGetUniformLocation(watercolorProgram_, "uCanvasSize");
            wcLocPan_ = glGetUniformLocation(watercolorProgram_, "uPan");
            wcLocZoom_ = glGetUniformLocation(watercolorProgram_, "uZoom");
            wcLocRotation_ = glGetUniformLocation(watercolorProgram_, "uRotation");
            wcLocFlipX_ = glGetUniformLocation(watercolorProgram_, "uFlipX");
            wcLocRect_ = glGetUniformLocation(watercolorProgram_, "uRect");
            wcLocTex_ = glGetUniformLocation(watercolorProgram_, "uWcTex");
            wcLocTexSize_ = glGetUniformLocation(watercolorProgram_, "uTexSize");
            wcLocPaperPreset_ = glGetUniformLocation(watercolorProgram_, "uPaperPreset");
            wcLocPaperStrength_ = glGetUniformLocation(watercolorProgram_, "uPaperStrength");
        }
        if (desatProgram_) desatLocTex_ = glGetUniformLocation(desatProgram_, "uTex");
        if (adjProgram_) {
            adjLocTex_ = glGetUniformLocation(adjProgram_, "uTex");
            adjLocKind_ = glGetUniformLocation(adjProgram_, "uAdjKind");
            adjLocParams_ = glGetUniformLocation(adjProgram_, "uAdjParams");
            adjLocOpacity_ = glGetUniformLocation(adjProgram_, "uOpacity");
        }
        if (backdropProgram_) {
            backdropLocViewport_ = glGetUniformLocation(backdropProgram_, "uViewport");
            backdropLocCanvas_ = glGetUniformLocation(backdropProgram_, "uCanvasSize");
            backdropLocPan_ = glGetUniformLocation(backdropProgram_, "uPan");
            backdropLocZoom_ = glGetUniformLocation(backdropProgram_, "uZoom");
            backdropLocRotation_ = glGetUniformLocation(backdropProgram_, "uRotation");
            backdropLocFlipX_ = glGetUniformLocation(backdropProgram_, "uFlipX");
            backdropLocDark_ = glGetUniformLocation(backdropProgram_, "uDarkBackdrop");
        }

        paperLocViewport_ = glGetUniformLocation(paperProgram_, "uViewport");
        paperLocCanvas_ = glGetUniformLocation(paperProgram_, "uCanvasSize");
        paperLocPan_ = glGetUniformLocation(paperProgram_, "uPan");
        paperLocZoom_ = glGetUniformLocation(paperProgram_, "uZoom");
        paperLocRotation_ = glGetUniformLocation(paperProgram_, "uRotation");
        paperLocFlipX_ = glGetUniformLocation(paperProgram_, "uFlipX");
        paperLocRect_ = glGetUniformLocation(paperProgram_, "uRect");
        paperLocPreset_ = glGetUniformLocation(paperProgram_, "uPaperPreset");
        paperLocStrength_ = glGetUniformLocation(paperProgram_, "uPaperStrength");
        paperLocBgColor_ = glGetUniformLocation(paperProgram_, "uBgColor");
        paperLocTransparent_ = glGetUniformLocation(paperProgram_, "uIsTransparent");

        tileLocViewport_ = glGetUniformLocation(tileProgram_, "uViewport");
        tileLocCanvas_ = glGetUniformLocation(tileProgram_, "uCanvasSize");
        tileLocPan_ = glGetUniformLocation(tileProgram_, "uPan");
        tileLocZoom_ = glGetUniformLocation(tileProgram_, "uZoom");
        tileLocRotation_ = glGetUniformLocation(tileProgram_, "uRotation");
        tileLocFlipX_ = glGetUniformLocation(tileProgram_, "uFlipX");
        tileLocRect_ = glGetUniformLocation(tileProgram_, "uRect");
        tileLocTex_ = glGetUniformLocation(tileProgram_, "uTileTex");
        tileLocOpacity_ = glGetUniformLocation(tileProgram_, "uOpacity");

        blendLocDst_ = glGetUniformLocation(blendProgram_, "uDstTex");
        blendLocSrc_ = glGetUniformLocation(blendProgram_, "uSrcTex");
        blendLocMode_ = glGetUniformLocation(blendProgram_, "uBlendMode");

        guideLocViewport_ = glGetUniformLocation(guideProgram_, "uViewport");
        guideLocCanvas_ = glGetUniformLocation(guideProgram_, "uCanvasSize");
        guideLocPan_ = glGetUniformLocation(guideProgram_, "uPan");
        guideLocZoom_ = glGetUniformLocation(guideProgram_, "uZoom");
        guideLocRotation_ = glGetUniformLocation(guideProgram_, "uRotation");
        guideLocFlipX_ = glGetUniformLocation(guideProgram_, "uFlipX");
        guideLocColor_ = glGetUniformLocation(guideProgram_, "uColor");

        static constexpr float kQuadVerts[] = {
            0.0f, 0.0f, 0.0f, 0.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 1.0f, 1.0f, 1.0f,
        };
        glGenVertexArrays(1, &quadVao_);
        glGenBuffers(1, &quadVbo_);
        glBindVertexArray(quadVao_);
        glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
        glBufferData(GL_ARRAY_BUFFER, sizeof(kQuadVerts), kQuadVerts, GL_STATIC_DRAW);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 4 * sizeof(float), reinterpret_cast<void*>(0));
        glEnableVertexAttribArray(1);
        glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 4 * sizeof(float), reinterpret_cast<void*>(2 * sizeof(float)));

        glGenVertexArrays(1, &guideVao_);
        glGenBuffers(1, &guideVbo_);
        glBindVertexArray(guideVao_);
        glBindBuffer(GL_ARRAY_BUFFER, guideVbo_);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), reinterpret_cast<void*>(0));

        glBindVertexArray(0);
        return true;
    }

    void clearTileTextures() {
        for (const auto& kv : tileTextures_) {
            glDeleteTextures(1, &kv.second);
        }
        tileTextures_.clear();
        if (wcOverlayTex_ != 0) {
            glDeleteTextures(1, &wcOverlayTex_);
            wcOverlayTex_ = 0;
            wcTexW_ = 0;
            wcTexH_ = 0;
            wcOverlayVersion_ = 0;
        }
    }

    ANativeWindow* window_ = nullptr;
    EGLDisplay display_ = EGL_NO_DISPLAY;
    EGLConfig config_ = nullptr;
    EGLContext context_ = EGL_NO_CONTEXT;
    EGLSurface surface_ = EGL_NO_SURFACE;
    int32_t surfaceWidth_ = 0;
    int32_t surfaceHeight_ = 0;
    uint64_t knownGeneration_ = 0;

    GLuint backdropProgram_ = 0;
    GLuint paperProgram_ = 0;
    GLuint tileProgram_ = 0;
    GLuint watercolorProgram_ = 0;
    GLuint blendProgram_ = 0;
    GLuint guideProgram_ = 0;
    GLuint quadVao_ = 0;
    GLuint quadVbo_ = 0;
    GLuint guideVao_ = 0;
    GLuint guideVbo_ = 0;

    GLuint sceneFboA_ = 0, sceneTexA_ = 0;
    GLuint sceneFboB_ = 0, sceneTexB_ = 0;
    GLuint layerFbo_ = 0, layerTex_ = 0;
    int32_t fboW_ = 0, fboH_ = 0;

    GLint backdropLocViewport_ = -1, backdropLocCanvas_ = -1, backdropLocPan_ = -1, backdropLocZoom_ = -1, backdropLocRotation_ = -1, backdropLocFlipX_ = -1, backdropLocDark_ = -1;
    GLint paperLocViewport_ = -1, paperLocCanvas_ = -1, paperLocPan_ = -1, paperLocZoom_ = -1, paperLocRotation_ = -1, paperLocFlipX_ = -1, paperLocRect_ = -1;
    GLint paperLocPreset_ = -1, paperLocStrength_ = -1, paperLocBgColor_ = -1, paperLocTransparent_ = -1;
    GLuint desatProgram_ = 0;
    GLint desatLocTex_ = -1;
    GLuint adjProgram_ = 0;
    GLint adjLocTex_ = -1, adjLocKind_ = -1, adjLocParams_ = -1, adjLocOpacity_ = -1;
    GLint tileLocViewport_ = -1, tileLocCanvas_ = -1, tileLocPan_ = -1, tileLocZoom_ = -1, tileLocRotation_ = -1, tileLocFlipX_ = -1, tileLocRect_ = -1, tileLocTex_ = -1, tileLocOpacity_ = -1;
    GLint wcLocViewport_ = -1, wcLocCanvas_ = -1, wcLocPan_ = -1, wcLocZoom_ = -1, wcLocRotation_ = -1, wcLocFlipX_ = -1, wcLocRect_ = -1, wcLocTex_ = -1, wcLocTexSize_ = -1, wcLocPaperPreset_ = -1, wcLocPaperStrength_ = -1;
    GLint blendLocDst_ = -1, blendLocSrc_ = -1, blendLocMode_ = -1;
    GLint guideLocViewport_ = -1, guideLocCanvas_ = -1, guideLocPan_ = -1, guideLocZoom_ = -1, guideLocRotation_ = -1, guideLocFlipX_ = -1, guideLocColor_ = -1;

    std::unordered_map<GpuTileKey, GLuint, GpuTileKeyHash> tileTextures_;
    GLuint wcOverlayTex_ = 0;
    int32_t wcTexW_ = 0;
    int32_t wcTexH_ = 0;
    uint64_t wcOverlayVersion_ = 0;
    std::vector<uint8_t> wcScratchRgba_;
};

NativeSurfaceHost* fromHandle(jlong handle) noexcept {
    return reinterpret_cast<NativeSurfaceHost*>(static_cast<uintptr_t>(handle));
}

} // namespace

extern "C" {

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM*, void*) {
    LOGI("Loaded libatelier_native.so (C++20 GLES3 Full Studio, ABI=%s, tile=%d)", currentAbi(), atelier::kTileSize);
    return JNI_VERSION_1_6;
}

JNIEXPORT jlong JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreate(JNIEnv*, jclass) {
    return static_cast<jlong>(reinterpret_cast<uintptr_t>(new NativeSurfaceHost()));
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDestroy(JNIEnv*, jclass, jlong handle) {
    delete fromHandle(handle);
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceCreated(JNIEnv* env, jclass, jlong handle, jobject surface) {
    auto* host = fromHandle(handle);
    if (!host || !surface) return JNI_FALSE;
    ANativeWindow* win = ANativeWindow_fromSurface(env, surface);
    return (win && host->attachSurface(win)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceChanged(JNIEnv*, jclass, jlong handle, jint width, jint height) {
    if (auto* host = fromHandle(handle)) host->resizeSurface(width, height);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceDestroyed(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) host->releaseSurfaceAndContext();
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeInitCanvas(JNIEnv*, jclass, jlong handle, jint width, jint height) {
    if (auto* host = fromHandle(handle)) {
        host->engine.initCanvas(width, height);
        host->activeLayerId = host->engine.createLayer();
    }
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreateLayer(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) {
        const int32_t id = host->engine.createLayer();
        host->activeLayerId = id;
        return id;
    }
    return 0;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDestroyLayer(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const bool ok = host->engine.destroyLayer(layerId);
    if (ok && host->activeLayerId == layerId) {
        const auto layers = host->engine.getLayerSummaries();
        host->activeLayerId = layers.empty() ? 0 : layers.back().id;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearLayer(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    return (host && host->engine.clearLayer(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDuplicateLayer(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    if (!host) return 0;
    const int32_t id = host->engine.duplicateLayer(layerId);
    if (id > 0) host->activeLayerId = id;
    return id;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeMergeLayerDown(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const bool ok = host->engine.mergeLayerDown(layerId);
    if (ok) {
        const auto layers = host->engine.getLayerSummaries();
        host->activeLayerId = layers.empty() ? 0 : layers.back().id;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeReorderLayer(JNIEnv*, jclass, jlong handle, jint fromIndex, jint toIndex) {
    auto* host = fromHandle(handle);
    return (host && host->engine.reorderLayer(fromIndex, toIndex)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFlipLayerHorizontal(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    return (host && host->engine.flipLayerHorizontal(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFlipLayerVertical(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    return (host && host->engine.flipLayerVertical(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetActiveLayer(JNIEnv*, jclass, jlong handle, jint layerId) {
    if (auto* host = fromHandle(handle)) host->activeLayerId = layerId;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerVisible(JNIEnv*, jclass, jlong handle, jint layerId, jboolean visible) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerVisible(layerId, visible == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerOpacity(JNIEnv*, jclass, jlong handle, jint layerId, jfloat opacity) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerOpacity(layerId, opacity)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerBlendMode(JNIEnv*, jclass, jlong handle, jint layerId, jint blendMode) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerBlendMode(layerId, blendMode)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerAlphaLock(JNIEnv*, jclass, jlong handle, jint layerId, jboolean alphaLock) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerAlphaLock(layerId, alphaLock == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerClipped(JNIEnv*, jclass, jlong handle, jint layerId, jboolean clipped) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerClipped(layerId, clipped == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetPaperPreset(JNIEnv*, jclass, jlong handle, jint preset) {
    if (auto* host = fromHandle(handle)) host->engine.setPaperPreset(preset);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetPaperStrength(JNIEnv*, jclass, jlong handle, jfloat strength) {
    if (auto* host = fromHandle(handle)) host->engine.setPaperStrength(strength);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetBackground(JNIEnv*, jclass, jlong handle, jint argb, jboolean transparent) {
    if (auto* host = fromHandle(handle)) host->engine.setBackground(static_cast<uint32_t>(argb), transparent == JNI_TRUE);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetSymmetryMode(JNIEnv*, jclass, jlong handle, jint mode) {
    if (auto* host = fromHandle(handle)) host->engine.setSymmetryMode(mode);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetStabilizer(JNIEnv*, jclass, jlong handle, jfloat amount) {
    if (auto* host = fromHandle(handle)) host->engine.setStabilizer(amount);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetPressureGamma(JNIEnv*, jclass, jlong handle, jfloat gamma) {
    if (auto* host = fromHandle(handle)) host->engine.setPressureGamma(gamma);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetViewFlipX(JNIEnv*, jclass, jlong handle, jboolean flipX) {
    if (auto* host = fromHandle(handle)) host->viewFlipX = (flipX == JNI_TRUE);
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeBeginStroke(
    JNIEnv*, jclass, jlong handle, jint layerId, jint argb, jfloat size, jfloat opacity,
    jfloat hardness, jfloat spacing, jint brushMode, jfloat x, jfloat y,
    jfloat pressure, jfloat tilt, jfloat azimuth, jdouble timestampMs
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t targetLayer = layerId > 0 ? layerId : host->activeLayerId;
    const auto mode = static_cast<atelier::BrushMode>(std::clamp(brushMode, 0, 16));
    return host->engine.beginStrokeEx(
               targetLayer, static_cast<uint32_t>(argb), size, opacity, hardness, spacing,
               mode, x, y, pressure, tilt, azimuth, timestampMs
           ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativePushMotionBatch(
    JNIEnv* env, jclass, jlong handle, jobject directBuffer, jint sampleCount, jdouble baseTimestampMs
) {
    auto* host = fromHandle(handle);
    if (!host || !directBuffer || sampleCount <= 0) return 0;
    const void* rawPtr = env->GetDirectBufferAddress(directBuffer);
    const jlong capacity = env->GetDirectBufferCapacity(directBuffer);
    if (!rawPtr) return 0;
    const int32_t count = std::min(sampleCount, static_cast<int32_t>(capacity / kMotionSampleStrideBytes));
    const auto* samples = static_cast<const PackedMotionSample*>(rawPtr);
    int32_t totalDabs = 0;
    for (int32_t i = 0; i < count; ++i) {
        const PackedMotionSample& s = samples[i];
        totalDabs += host->engine.moveStroke(s.x, s.y, s.pressure, s.tilt, baseTimestampMs + static_cast<double>(s.dtMs), s.azimuth);
    }
    return totalDabs;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeEndStroke(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) host->engine.endStroke();
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFillAt(
    JNIEnv*, jclass, jlong handle, jint layerId, jint x, jint y, jint argb, jfloat tolerance, jfloat opacity
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.fillAt(target, x, y, static_cast<uint32_t>(argb), tolerance, opacity) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDrawShape(
    JNIEnv*, jclass, jlong handle, jint layerId, jint shapeKind, jint argb,
    jfloat size, jfloat opacity, jfloat hardness, jfloat x0, jfloat y0, jfloat x1, jfloat y1
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.drawShape(
               target, static_cast<atelier::ShapeKind>(std::clamp(shapeKind, 0, 2)),
               static_cast<uint32_t>(argb), size, opacity, hardness, x0, y0, x1, y1
           ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSampleColorAt(JNIEnv*, jclass, jlong handle, jint x, jint y) {
    auto* host = fromHandle(handle);
    return host ? static_cast<jint>(host->engine.sampleCompositeColor(x, y)) : static_cast<jint>(0xFFFFFFFFu);
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeMixColorsKM(JNIEnv*, jclass, jint argbA, jint argbB, jfloat t) {
    return static_cast<jint>(atelier::AtelierEngine::mixColorsKubelkaMunk(static_cast<uint32_t>(argbA), static_cast<uint32_t>(argbB), t));
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeRenderFrame(
    JNIEnv*, jclass, jlong handle, jint viewportWidth, jint viewportHeight,
    jfloat panX, jfloat panY, jfloat zoom, jfloat rotationRad
) {
    auto* host = fromHandle(handle);
    return (host && host->renderFrame(viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeUndoTiles(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    return host ? host->engine.undoTiles() : 0;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeRedoTiles(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    return host ? host->engine.redoTiles() : 0;
}

JNIEXPORT jstring JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeScanBrushFolder(JNIEnv* env, jclass, jstring dirPath) {
    const std::string path = jstringToUtf8(env, dirPath);
    if (path.empty()) return env->NewStringUTF("[]");
    atelier::ensureDirectory(path);
    const std::string json = atelier::listDirectoryJson(path);
    return env->NewStringUTF(json.c_str());
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeWriteSnapshot(JNIEnv* env, jclass, jlong handle, jobject directBuffer) {
    auto* host = fromHandle(handle);
    if (!host || !directBuffer) return JNI_FALSE;
    void* ptr = env->GetDirectBufferAddress(directBuffer);
    const jlong capacity = env->GetDirectBufferCapacity(directBuffer);
    if (!ptr || capacity < kSnapshotBytes) return JNI_FALSE;

    const atelier::EngineStats s = host->engine.getStats();
    const int32_t bgTrans = s.bgTransparent ? 1 : 0;
    const int32_t bgArgb = static_cast<int32_t>(s.bgArgb);
    uint8_t* out = static_cast<uint8_t*>(ptr);
    std::memcpy(out + 0, &s.canvasWidth, sizeof(int32_t));
    std::memcpy(out + 4, &s.canvasHeight, sizeof(int32_t));
    std::memcpy(out + 8, &s.layerCount, sizeof(int32_t));
    std::memcpy(out + 12, &s.allocatedTiles, sizeof(int32_t));
    std::memcpy(out + 16, &s.memoryBytes, sizeof(int64_t));
    std::memcpy(out + 24, &s.totalDabsStamped, sizeof(int64_t));
    std::memcpy(out + 32, &s.dirtyTileCount, sizeof(int32_t));
    std::memcpy(out + 36, &s.undoCount, sizeof(int32_t));
    std::memcpy(out + 40, &s.redoCount, sizeof(int32_t));
    std::memcpy(out + 44, &s.paperPreset, sizeof(int32_t));
    std::memcpy(out + 48, &host->lastFrameTimeUs, sizeof(int64_t));
    std::memcpy(out + 56, &host->lastUploadedTiles, sizeof(int32_t));
    std::memcpy(out + 60, &host->activeLayerId, sizeof(int32_t));
    std::memcpy(out + 64, &s.paperStrength, sizeof(float));
    std::memcpy(out + 68, &bgArgb, sizeof(int32_t));
    std::memcpy(out + 72, &bgTrans, sizeof(int32_t));
    std::memcpy(out + 76, &s.symmetryMode, sizeof(int32_t));
    std::memcpy(out + 80, &s.stabilizer, sizeof(float));
    std::memcpy(out + 84, &s.pressureGamma, sizeof(float));
    return JNI_TRUE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCopyLayerSummaries(
    JNIEnv* env, jclass, jlong handle,
    jintArray outIds, jintArray outVisible, jfloatArray outOpacity,
    jintArray outBlend, jintArray outFlags, jintArray outTiles
) {
    auto* host = fromHandle(handle);
    if (!host || !outIds || !outVisible || !outOpacity || !outBlend || !outFlags || !outTiles) return 0;

    const auto layers = host->engine.getLayerSummaries();
    const int32_t count = std::min<int32_t>(static_cast<int32_t>(layers.size()), static_cast<int32_t>(env->GetArrayLength(outIds)));

    std::vector<jint> ids(count), vis(count), blend(count), flags(count), tiles(count);
    std::vector<jfloat> ops(count);
    for (int32_t i = 0; i < count; ++i) {
        ids[i] = layers[i].id;
        vis[i] = layers[i].visible ? 1 : 0;
        ops[i] = layers[i].opacity;
        blend[i] = layers[i].blendMode;
        flags[i] =
            (layers[i].alphaLock ? 1 : 0) |
            (layers[i].clipped ? 2 : 0) |
            (layers[i].maskEnabled ? 4 : 0) |
            (layers[i].maskEditing ? 8 : 0) |
            (layers[i].groupExpanded ? 16 : 0) |
            ((layers[i].kind & 0x7) << 8) |
            ((layers[i].adjustment.kind & 0xF) << 12);
        tiles[i] = layers[i].allocatedTiles;
    }
    if (count > 0) {
        env->SetIntArrayRegion(outIds, 0, count, ids.data());
        env->SetIntArrayRegion(outVisible, 0, count, vis.data());
        env->SetFloatArrayRegion(outOpacity, 0, count, ops.data());
        env->SetIntArrayRegion(outBlend, 0, count, blend.data());
        env->SetIntArrayRegion(outFlags, 0, count, flags.data());
        env->SetIntArrayRegion(outTiles, 0, count, tiles.data());
    }
    return count;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportToBitmap(JNIEnv* env, jclass, jlong handle, jobject bitmap) {
    auto* host = fromHandle(handle);
    if (!host || !bitmap) return JNI_FALSE;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return JNI_FALSE;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return JNI_FALSE;

    std::vector<uint8_t> flat;
    int32_t w = 0, h = 0;
    if (!host->engine.exportFlattenedRgba(flat, w, h)) return JNI_FALSE;
    if (static_cast<int32_t>(info.width) != w || static_cast<int32_t>(info.height) != h) return JNI_FALSE;

    void* dst = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &dst) != ANDROID_BITMAP_RESULT_SUCCESS || !dst) return JNI_FALSE;
    const uint32_t rowBytes = static_cast<uint32_t>(w) * 4u;
    for (int32_t y = 0; y < h; ++y) {
        std::memcpy(static_cast<uint8_t*>(dst) + static_cast<std::size_t>(y) * info.stride, flat.data() + static_cast<std::size_t>(y) * rowBytes, rowBytes);
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    return JNI_TRUE;
}

JNIEXPORT jstring JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeGetAbi(JNIEnv* env, jclass) {
    return env->NewStringUTF(currentAbi());
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetBrushParams(
    JNIEnv*, jclass, jlong handle, jint kernelId, jfloat scatter, jfloat taper,
    jfloat flow, jfloat grainAmount, jfloat wetMix, jboolean kmMix
) {
    if (auto* host = fromHandle(handle)) {
        atelier::BrushParams bp;
        bp.kernel = static_cast<atelier::StampKernel>(std::clamp(kernelId, 0, 60));
        bp.scatter = scatter;
        bp.taper = taper;
        bp.flow = flow;
        bp.grainAmount = grainAmount;
        bp.wetMix = wetMix;
        bp.kmMix = (kmMix == JNI_TRUE);
        host->engine.setBrushParams(bp);
    }
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetPerspectiveGuide(
    JNIEnv*, jclass, jlong handle, jint mode, jfloat horizonY,
    jfloat vp1x, jfloat vp1y, jfloat vp2x, jfloat vp2y, jfloat vp3x, jfloat vp3y
) {
    if (auto* host = fromHandle(handle)) {
        atelier::PerspectiveState ps;
        ps.mode = mode;
        ps.horizonY = horizonY;
        ps.vp1x = vp1x; ps.vp1y = vp1y;
        ps.vp2x = vp2x; ps.vp2y = vp2y;
        ps.vp3x = vp3x; ps.vp3y = vp3y;
        host->engine.setPerspectiveGuide(ps);
    }
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyEffect(
    JNIEnv*, jclass, jlong handle, jint layerId, jint effectKind,
    jfloat p0, jfloat p1, jfloat p2, jfloat p3, jint presetId
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.applyEffectToLayer(
               target, static_cast<atelier::EffectKind>(std::clamp(effectKind, 0, 11)),
               p0, p1, p2, p3, presetId
           ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeLiquifyAt(
    JNIEnv*, jclass, jlong handle, jint layerId, jint mode,
    jfloat cx, jfloat cy, jfloat dx, jfloat dy, jfloat radius, jfloat strength
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.liquifyAt(
               target, static_cast<atelier::LiquifyMode>(std::clamp(mode, 0, 4)),
               cx, cy, dx, dy, radius, strength
           ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeTransformLayer(
    JNIEnv*, jclass, jlong handle, jint layerId,
    jfloat tx, jfloat ty, jfloat scaleX, jfloat scaleY, jfloat rotationRad
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.transformLayer(target, tx, ty, scaleX, scaleY, rotationRad) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetSelectionRect(
    JNIEnv*, jclass, jlong handle, jfloat x0, jfloat y0, jfloat x1, jfloat y1
) {
    if (auto* host = fromHandle(handle)) host->engine.setSelectionRect(x0, y0, x1, y1);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetSelectionEllipse(
    JNIEnv*, jclass, jlong handle, jfloat x0, jfloat y0, jfloat x1, jfloat y1
) {
    if (auto* host = fromHandle(handle)) host->engine.setSelectionEllipse(x0, y0, x1, y1);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeInvertSelection(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) host->engine.invertSelection();
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearSelection(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) host->engine.clearSelection();
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDeleteInsideSelection(JNIEnv*, jclass, jlong handle, jint layerId) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.deleteInsideSelection(target) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFillInsideSelection(
    JNIEnv*, jclass, jlong handle, jint layerId, jint argb, jfloat opacity
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.fillInsideSelection(target, static_cast<uint32_t>(argb), opacity) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDrawPrecisionShape(
    JNIEnv*, jclass, jlong handle, jint layerId, jint shapeKind, jint strokeArgb, jint fillArgb,
    jboolean strokeEnabled, jboolean fillEnabled, jfloat strokeWidth, jfloat opacity,
    jfloat cornerRadius, jint polygonSides, jfloat x0, jfloat y0, jfloat x1, jfloat y1
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.drawPrecisionShape(
               target, static_cast<atelier::PrecisionShapeKind>(std::clamp(shapeKind, 0, 6)),
               static_cast<uint32_t>(strokeArgb), static_cast<uint32_t>(fillArgb),
               strokeEnabled == JNI_TRUE, fillEnabled == JNI_TRUE,
               strokeWidth, opacity, cornerRadius, polygonSides, x0, y0, x1, y1
           ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeMergeVisibleLayers(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const bool ok = host->engine.mergeVisibleLayers();
    if (ok) {
        const auto layers = host->engine.getLayerSummaries();
        host->activeLayerId = layers.empty() ? 0 : layers.front().id;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFlattenAllLayers(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const bool ok = host->engine.flattenAllLayers();
    if (ok) {
        const auto layers = host->engine.getLayerSummaries();
        host->activeLayerId = layers.empty() ? 0 : layers.front().id;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportLayerToBitmap(
    JNIEnv* env, jclass, jlong handle, jint layerId, jobject bitmap
) {
    auto* host = fromHandle(handle);
    if (!host || !bitmap) return JNI_FALSE;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return JNI_FALSE;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return JNI_FALSE;
    std::vector<uint8_t> rgba;
    int32_t w = 0, h = 0;
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    if (!host->engine.exportLayerRgba(target, rgba, w, h)) return JNI_FALSE;
    void* dst = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &dst) != ANDROID_BITMAP_RESULT_SUCCESS || !dst) return JNI_FALSE;
    const int32_t outW = static_cast<int32_t>(info.width);
    const int32_t outH = static_cast<int32_t>(info.height);
    for (int32_t y = 0; y < outH; ++y) {
        const int32_t sy = (y * h) / std::max(1, outH);
        uint8_t* row = static_cast<uint8_t*>(dst) + static_cast<std::size_t>(y) * info.stride;
        for (int32_t x = 0; x < outW; ++x) {
            const int32_t sx = (x * w) / std::max(1, outW);
            std::memcpy(row + x * 4, rgba.data() + (static_cast<std::size_t>(sy) * w + sx) * 4, 4);
        }
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    return JNI_TRUE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeImportBitmapToLayer(
    JNIEnv* env, jclass, jlong handle, jint layerId, jobject bitmap
) {
    auto* host = fromHandle(handle);
    if (!host || !bitmap) return JNI_FALSE;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return JNI_FALSE;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return JNI_FALSE;
    void* src = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &src) != ANDROID_BITMAP_RESULT_SUCCESS || !src) return JNI_FALSE;
    const int32_t w = static_cast<int32_t>(info.width);
    const int32_t h = static_cast<int32_t>(info.height);
    std::vector<uint8_t> tight(static_cast<std::size_t>(w) * h * 4);
    for (int32_t y = 0; y < h; ++y) {
        std::memcpy(tight.data() + static_cast<std::size_t>(y) * w * 4,
                    static_cast<const uint8_t*>(src) + static_cast<std::size_t>(y) * info.stride,
                    static_cast<std::size_t>(w) * 4);
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    const int32_t target = layerId > 0 ? layerId : host->activeLayerId;
    return host->engine.importLayerRgba(target, tight.data(), w, h) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportCompositePreview(
    JNIEnv* env, jclass, jlong handle, jobject bitmap
) {
    auto* host = fromHandle(handle);
    if (!host || !bitmap) return JNI_FALSE;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return JNI_FALSE;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return JNI_FALSE;
    std::vector<uint8_t> flat;
    int32_t w = 0, h = 0;
    if (!host->engine.exportFlattenedRgba(flat, w, h)) return JNI_FALSE;
    void* dst = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &dst) != ANDROID_BITMAP_RESULT_SUCCESS || !dst) return JNI_FALSE;
    const int32_t outW = static_cast<int32_t>(info.width);
    const int32_t outH = static_cast<int32_t>(info.height);
    for (int32_t y = 0; y < outH; ++y) {
        const int32_t sy = (y * h) / std::max(1, outH);
        uint8_t* row = static_cast<uint8_t*>(dst) + static_cast<std::size_t>(y) * info.stride;
        for (int32_t x = 0; x < outW; ++x) {
            const int32_t sx = (x * w) / std::max(1, outW);
            std::memcpy(row + x * 4, flat.data() + (static_cast<std::size_t>(sy) * w + sx) * 4, 4);
        }
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    return JNI_TRUE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetBackdropDark(
    JNIEnv*, jclass, jlong handle, jboolean dark
) {
    if (auto* host = fromHandle(handle)) host->darkBackdrop = (dark == JNI_TRUE);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetValueCheckBW(
    JNIEnv*, jclass, jlong handle, jboolean enabled
) {
    if (auto* host = fromHandle(handle)) host->valueCheckBW = (enabled == JNI_TRUE);
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetSelectionLasso(
    JNIEnv* env, jclass, jlong handle, jfloatArray xyArray
) {
    auto* host = fromHandle(handle);
    if (!host || !xyArray) return JNI_FALSE;
    const jsize n = env->GetArrayLength(xyArray);
    if (n < 6 || (n % 2) != 0) return JNI_FALSE;
    std::vector<float> buf(static_cast<std::size_t>(n));
    env->GetFloatArrayRegion(xyArray, 0, n, buf.data());
    std::vector<atelier::Point2D> pts;
    pts.reserve(static_cast<std::size_t>(n / 2));
    for (jsize i = 0; i < n; i += 2) pts.push_back({buf[i], buf[i + 1]});
    return host->engine.setSelectionLasso(pts) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetSelectionMagicWand(
    JNIEnv*, jclass, jlong handle, jint layerId, jint seedX, jint seedY, jfloat tolerance
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setSelectionMagicWand(layerId, seedX, seedY, tolerance)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCopySelection(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.copySelection(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCutSelection(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.cutSelection(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativePasteClipboard(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.pasteClipboard(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeWarpLayerHomography(
    JNIEnv* env, jclass, jlong handle, jint layerId, jfloatArray quad8
) {
    auto* host = fromHandle(handle);
    if (!host || !quad8 || env->GetArrayLength(quad8) < 8) return JNI_FALSE;
    float q[8] = {};
    env->GetFloatArrayRegion(quad8, 0, 8, q);
    atelier::Point2D pts[4] = {{q[0], q[1]}, {q[2], q[3]}, {q[4], q[5]}, {q[6], q[7]}};
    return host->engine.warpLayerHomography(layerId, pts) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyLevels(
    JNIEnv*, jclass, jlong handle, jint layerId, jfloat bp, jfloat gamma, jfloat wp, jfloat outB, jfloat outW, jfloat op
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.applyLevelsAdjust(layerId, bp, gamma, wp, outB, outW, op)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyHsl(
    JNIEnv*, jclass, jlong handle, jint layerId, jfloat hueDeg, jfloat satDelta, jfloat lightDelta, jfloat op
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.applyHslAdjust(layerId, hueDeg, satDelta, lightDelta, op)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyColorBalance(
    JNIEnv*, jclass, jlong handle, jint layerId, jfloat cr, jfloat mg, jfloat yb, jfloat op
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.applyColorBalanceAdjust(layerId, cr, mg, yb, op)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyCurvesPreset(
    JNIEnv*, jclass, jlong handle, jint layerId, jint presetId, jfloat op
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.applyCurvesPreset(layerId, presetId, op)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeBeginAdjustmentPreview(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.beginAdjustmentPreview(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativePreviewHsb(
    JNIEnv*, jclass, jlong handle, jfloat hueDeg, jfloat satDelta, jfloat lightDelta, jfloat opacity
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.previewHsb(hueDeg, satDelta, lightDelta, opacity)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativePreviewCurves(
    JNIEnv*, jclass, jlong handle, jfloat shadowY, jfloat midY, jfloat highlightY, jfloat opacity
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.previewCurves(shadowY, midY, highlightY, opacity)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativePreviewEffect(
    JNIEnv*, jclass, jlong handle, jint kind, jfloat p0, jfloat p1, jfloat p2, jfloat p3, jint presetId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.previewEffect(static_cast<atelier::EffectKind>(kind), p0, p1, p2, p3, presetId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetAdjustmentCompareOriginal(
    JNIEnv*, jclass, jlong handle, jboolean showOriginal
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setAdjustmentCompareOriginal(showOriginal == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCommitAdjustmentPreview(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.commitAdjustmentPreview()) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCancelAdjustmentPreview(
    JNIEnv*, jclass, jlong handle
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.cancelAdjustmentPreview();
    }
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeWetPaperSpot(
    JNIEnv*, jclass, jlong handle, jfloat x, jfloat y, jfloat radius, jfloat amount
) {
    if (auto* host = fromHandle(handle)) host->engine.wetPaperSpot(x, y, radius, amount);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeWetPaperAll(
    JNIEnv*, jclass, jlong handle, jfloat amount
) {
    if (auto* host = fromHandle(handle)) host->engine.wetPaperAll(amount);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDryPaperAll(
    JNIEnv*, jclass, jlong handle
) {
    if (auto* host = fromHandle(handle)) host->engine.dryPaperAll();
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeApplyWatercolorBloom(
    JNIEnv*, jclass, jlong handle, jint layerId, jfloat wetness
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.applyWatercolorBloom(layerId, wetness)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeStepWatercolorSim(
    JNIEnv*, jclass, jlong handle, jint substeps
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.stepWatercolorSim(substeps)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetWatercolorFlowPaused(
    JNIEnv*, jclass, jlong handle, jboolean paused
) {
    if (auto* host = fromHandle(handle)) host->engine.setWatercolorFlowPaused(paused == JNI_TRUE);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetWatercolorPhysics(
    JNIEnv*, jclass, jlong handle, jfloat granulationDensity, jfloat wetEdgeBleedRadius
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.setWatercolorPhysics(granulationDensity, wetEdgeBleedRadius);
    }
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeIsWatercolorFlowActive(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.isWatercolorFlowActive()) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeHasWatercolorWater(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.hasWatercolorWater()) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeBakeAndDryWatercolor(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.bakeAndDryWatercolor(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeAddVectorStroke(
    JNIEnv* env, jclass, jlong handle, jint argb, jfloat size, jfloat opacity, jfloat taper, jfloat streamline, jfloatArray xypArray
) {
    auto* host = fromHandle(handle);
    if (!host || !xypArray) return -1;
    const jsize n = env->GetArrayLength(xypArray);
    if (n < 3 || (n % 3) != 0) return -1;
    std::vector<float> buf(static_cast<std::size_t>(n));
    env->GetFloatArrayRegion(xypArray, 0, n, buf.data());
    std::vector<atelier::VectorInkPoint> pts;
    pts.reserve(static_cast<std::size_t>(n / 3));
    for (jsize i = 0; i < n; i += 3) pts.push_back({buf[i], buf[i + 1], buf[i + 2]});
    return host->engine.addVectorStroke(static_cast<uint32_t>(argb), size, opacity, taper, streamline, pts);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearVectorStrokes(
    JNIEnv*, jclass, jlong handle
) {
    if (auto* host = fromHandle(handle)) host->engine.clearVectorStrokes();
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeGetVectorStrokeCount(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    return host ? host->engine.getVectorStrokeCount() : 0;
}

JNIEXPORT jstring JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportVectorSvg(
    JNIEnv* env, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    const std::string svg = host ? host->engine.exportVectorSvg() : "";
    return env->NewStringUTF(svg.c_str());
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeRasterizeVectorStrokes(
    JNIEnv*, jclass, jlong handle, jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.rasterizeVectorStrokesToLayer(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jstring JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeRecognizeAndDrawQuickShape(
    JNIEnv* env, jclass, jlong handle, jint layerId, jfloatArray xyArray, jint argb, jfloat strokeWidth, jfloat opacity, jboolean fillShape
) {
    auto* host = fromHandle(handle);
    if (!host || !xyArray) return env->NewStringUTF("");
    const jsize n = env->GetArrayLength(xyArray);
    if (n < 12 || (n % 2) != 0) return env->NewStringUTF("");
    std::vector<float> buf(static_cast<std::size_t>(n));
    env->GetFloatArrayRegion(xyArray, 0, n, buf.data());
    std::vector<atelier::Point2D> pts;
    pts.reserve(static_cast<std::size_t>(n / 2));
    for (jsize i = 0; i < n; i += 2) pts.push_back({buf[i], buf[i + 1]});
    const std::string label = host->engine.recognizeAndDrawQuickShape(
        layerId, pts, static_cast<uint32_t>(argb), strokeWidth, opacity, fillShape == JNI_TRUE
    );
    return env->NewStringUTF(label.c_str());
}

JNIEXPORT jbyteArray JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportPsdBytes(
    JNIEnv* env, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    if (!host) return nullptr;
    auto bytes = host->engine.exportPsdBytes();
    if (bytes.empty()) return nullptr;
    jbyteArray out = env->NewByteArray(static_cast<jsize>(bytes.size()));
    if (out) env->SetByteArrayRegion(out, 0, static_cast<jsize>(bytes.size()), reinterpret_cast<const jbyte*>(bytes.data()));
    return out;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeImportPsdBytes(
    JNIEnv* env, jclass, jlong handle, jbyteArray data
) {
    auto* host = fromHandle(handle);
    if (!host || !data) return 0;
    const jsize len = env->GetArrayLength(data);
    if (len <= 0) return 0;
    std::vector<uint8_t> buf(static_cast<std::size_t>(len));
    env->GetByteArrayRegion(data, 0, len, reinterpret_cast<jbyte*>(buf.data()));
    return host->engine.importPsdBytes(buf.data(), buf.size());
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreateAdjustmentLayer(
    JNIEnv*, jclass, jlong handle, jint adjKind, jfloat p0, jfloat p1, jfloat p2
) {
    auto* host = fromHandle(handle);
    return host ? host->engine.createAdjustmentLayer(adjKind, p0, p1, p2) : -1;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerAdjustment(
    JNIEnv*, jclass, jlong handle, jint layerId, jint adjKind, jfloat p0, jfloat p1, jfloat p2
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerAdjustment(layerId, adjKind, p0, p1, p2)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreateLayerGroup(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    return host ? host->engine.createLayerGroup() : -1;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerGroup(
    JNIEnv*, jclass, jlong handle, jint layerId, jint groupId, jboolean expanded
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerGroup(layerId, groupId, expanded == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerMaskMode(
    JNIEnv*, jclass, jlong handle, jint layerId, jboolean enabled, jboolean editing
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerMaskMode(layerId, enabled == JNI_TRUE, editing == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearOrInvertLayerMask(
    JNIEnv*, jclass, jlong handle, jint layerId, jboolean invert
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.clearOrInvertLayerMask(layerId, invert == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jint JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCopyLayerExtras(
    JNIEnv* env, jclass, jlong handle,
    jintArray outGroupIds, jfloatArray outP0, jfloatArray outP1, jfloatArray outP2
) {
    auto* host = fromHandle(handle);
    if (!host || !outGroupIds || !outP0 || !outP1 || !outP2) return 0;
    auto summaries = host->engine.getLayerSummaries();
    const jsize cap = env->GetArrayLength(outGroupIds);
    const jsize count = std::min<jsize>(cap, static_cast<jsize>(summaries.size()));
    std::vector<jint> gids(static_cast<std::size_t>(count));
    std::vector<jfloat> p0s(static_cast<std::size_t>(count));
    std::vector<jfloat> p1s(static_cast<std::size_t>(count));
    std::vector<jfloat> p2s(static_cast<std::size_t>(count));
    for (jsize i = 0; i < count; ++i) {
        gids[i] = summaries[i].groupId;
        p0s[i] = summaries[i].adjustment.p0;
        p1s[i] = summaries[i].adjustment.p1;
        p2s[i] = summaries[i].adjustment.p2;
    }
    if (count > 0) {
        env->SetIntArrayRegion(outGroupIds, 0, count, gids.data());
        env->SetFloatArrayRegion(outP0, 0, count, p0s.data());
        env->SetFloatArrayRegion(outP1, 0, count, p1s.data());
        env->SetFloatArrayRegion(outP2, 0, count, p2s.data());
    }
    return count;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetCustomTipAlpha(
    JNIEnv* env, jclass, jlong handle, jbyteArray alphaBytes, jint w, jint h
) {
    auto* host = fromHandle(handle);
    if (!host || !alphaBytes || w <= 0 || h <= 0) return;
    const jsize len = env->GetArrayLength(alphaBytes);
    if (len < w * h) return;
    std::vector<uint8_t> buf(static_cast<std::size_t>(w) * static_cast<std::size_t>(h));
    env->GetByteArrayRegion(alphaBytes, 0, w * h, reinterpret_cast<jbyte*>(buf.data()));
    host->engine.setCustomTipAlpha(buf.data(), w, h);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetCustomGrainAlpha(
    JNIEnv* env, jclass, jlong handle, jbyteArray alphaBytes, jint w, jint h
) {
    auto* host = fromHandle(handle);
    if (!host || !alphaBytes || w <= 0 || h <= 0) return;
    const jsize len = env->GetArrayLength(alphaBytes);
    if (len < w * h) return;
    std::vector<uint8_t> buf(static_cast<std::size_t>(w) * static_cast<std::size_t>(h));
    env->GetByteArrayRegion(alphaBytes, 0, w * h, reinterpret_cast<jbyte*>(buf.data()));
    host->engine.setCustomGrainAlpha(buf.data(), w, h);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearCustomTipGrain(
    JNIEnv*, jclass, jlong handle, jboolean clearTip, jboolean clearGrain
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.clearCustomTipGrain(clearTip == JNI_TRUE, clearGrain == JNI_TRUE);
    }
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetBrushExtraDynamics(
    JNIEnv*, jclass, jlong handle, jint eraserStyle, jint blendSubMode, jfloat bristleSpread, jboolean sampleAllLayers
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.setBrushExtraDynamics(eraserStyle, blendSubMode, bristleSpread, sampleAllLayers == JNI_TRUE);
    }
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetMultiColorBrush(
    JNIEnv* env, jclass, jlong handle, jboolean enabled, jint mode, jintArray colorsArgb
) {
    auto* host = fromHandle(handle);
    if (!host) return;
    if (!colorsArgb) {
        host->engine.setMultiColorBrush(enabled == JNI_TRUE, mode, nullptr, 0);
        return;
    }
    const jsize len = env->GetArrayLength(colorsArgb);
    const int32_t count = std::min<int32_t>(8, static_cast<int32_t>(len));
    uint32_t buf[8] = {};
    if (count > 0) {
        jint tmp[8] = {};
        env->GetIntArrayRegion(colorsArgb, 0, count, tmp);
        for (int32_t i = 0; i < count; ++i) {
            buf[i] = static_cast<uint32_t>(tmp[i]);
        }
    }
    host->engine.setMultiColorBrush(enabled == JNI_TRUE, mode, buf, count);
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetBrushDynamicsEx(
    JNIEnv*, jclass, jlong handle,
    jfloat roundness, jfloat angleDeg, jfloat angleJitter,
    jfloat sizeJitter, jfloat opacityJitter, jfloat hueJitter,
    jfloat velocityTaper, jfloat ropeRadiusPx, jfloat paintLoad,
    jboolean usePaperAsGrain, jint dashStyle
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.setBrushDynamicsEx(
            roundness, angleDeg, angleJitter,
            sizeJitter, opacityJitter, hueJitter,
            velocityTaper, ropeRadiusPx, paintLoad,
            usePaperAsGrain == JNI_TRUE, dashStyle
        );
    }
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeFillAtEx(
    JNIEnv*, jclass, jlong handle,
    jint layerId, jint x, jint y, jint argb,
    jfloat tolerance, jfloat opacity,
    jboolean sampleAllLayers, jint expandPx
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    return host->engine.fillAtEx(
        layerId, x, y, static_cast<uint32_t>(argb),
        tolerance, opacity, sampleAllLayers == JNI_TRUE, expandPx
    ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeBeginColorDropPreview(
    JNIEnv*, jclass, jlong handle,
    jint layerId, jint x, jint y, jint argb,
    jfloat tolerance, jfloat opacity,
    jboolean sampleAllLayers, jint expandPx
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    return host->engine.beginColorDropPreview(
        layerId, x, y, static_cast<uint32_t>(argb),
        tolerance, opacity, sampleAllLayers == JNI_TRUE, expandPx
    ) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeUpdateColorDropThreshold(
    JNIEnv*, jclass, jlong handle, jfloat tolerance
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    return host->engine.updateColorDropThreshold(tolerance) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCommitColorDropPreview(
    JNIEnv*, jclass, jlong handle
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    return host->engine.commitColorDropPreview() ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeCancelColorDropPreview(
    JNIEnv*, jclass, jlong handle
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.cancelColorDropPreview();
    }
}

JNIEXPORT jstring JNICALL Java_com_ateliertouch_studio_NativeEngineBridge_nativeDecodeAbrAndApplyTip(
    JNIEnv* env, jclass, jlong handle, jbyteArray abrBytes, jint tipIndex
) {
    auto* host = fromHandle(handle);
    if (!host || !abrBytes) return env->NewStringUTF("");
    const jsize len = env->GetArrayLength(abrBytes);
    if (len < 8) return env->NewStringUTF("");

    std::vector<uint8_t> raw(static_cast<std::size_t>(len));
    env->GetByteArrayRegion(abrBytes, 0, len, reinterpret_cast<jbyte*>(raw.data()));

    atelier::DecodedAbrPack pack;
    if (!atelier::decodeAbrBytes(raw.data(), raw.size(), "ABR Brush", pack) || pack.brushes.empty()) {
        return env->NewStringUTF("");
    }

    const int32_t idx = std::max(0, std::min(tipIndex, static_cast<int32_t>(pack.brushes.size()) - 1));
    const auto& chosen = pack.brushes[static_cast<std::size_t>(idx)];
    host->engine.setCustomTipAlpha(chosen.alpha.data(), chosen.width, chosen.height);

    // Build compact pipe-delimited summary: "<count>|<activeIndex>|<activeName>|<w>x<h>|<name0>;<name1>;..."
    std::string out = std::to_string(pack.brushes.size()) + "|" +
        std::to_string(idx) + "|" + chosen.name + "|" +
        std::to_string(chosen.width) + "x" + std::to_string(chosen.height) + "|";
    for (std::size_t i = 0; i < pack.brushes.size(); ++i) {
        if (i > 0) out += ";";
        out += pack.brushes[i].name;
    }
    return env->NewStringUTF(out.c_str());
}

} // extern "C"
