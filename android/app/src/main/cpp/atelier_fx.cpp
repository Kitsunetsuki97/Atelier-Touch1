#include "atelier_fx.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>
#include <vector>

namespace atelier {
namespace {

constexpr float kPi = 3.14159265358979323846f;

inline float clampf(float v, float lo, float hi) noexcept {
    return std::max(lo, std::min(v, hi));
}

inline uint8_t toByte(float v) noexcept {
    return static_cast<uint8_t>(clampf(std::round(v), 0.0f, 255.0f));
}

inline float hash21(int32_t x, int32_t y) noexcept {
    uint32_t h = static_cast<uint32_t>(x) * 374761393u + static_cast<uint32_t>(y) * 668265263u;
    h = (h ^ (h >> 13u)) * 1274126177u;
    return static_cast<float>(h & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

inline float valueNoise(float x, float y) noexcept {
    const int32_t ix = static_cast<int32_t>(std::floor(x));
    const int32_t iy = static_cast<int32_t>(std::floor(y));
    float fx = x - static_cast<float>(ix);
    float fy = y - static_cast<float>(iy);
    fx = fx * fx * (3.0f - 2.0f * fx);
    fy = fy * fy * (3.0f - 2.0f * fy);
    const float a = hash21(ix, iy);
    const float b = hash21(ix + 1, iy);
    const float c = hash21(ix, iy + 1);
    const float d = hash21(ix + 1, iy + 1);
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}

inline void rgbToHsv(float r, float g, float b, float& h, float& s, float& v) noexcept {
    const float rf = r / 255.0f;
    const float gf = g / 255.0f;
    const float bf = b / 255.0f;
    const float maxC = std::max({rf, gf, bf});
    const float minC = std::min({rf, gf, bf});
    const float d = maxC - minC;
    v = maxC;
    s = maxC <= 1e-5f ? 0.0f : (d / maxC);
    if (d <= 1e-5f) {
        h = 0.0f;
    } else if (maxC == rf) {
        h = 60.0f * std::fmod(((gf - bf) / d) + 6.0f, 6.0f);
    } else if (maxC == gf) {
        h = 60.0f * (((bf - rf) / d) + 2.0f);
    } else {
        h = 60.0f * (((rf - gf) / d) + 4.0f);
    }
}

inline void hsvToRgb(float h, float s, float v, float& r, float& g, float& b) noexcept {
    const float c = v * s;
    const float hh = std::fmod(std::fmod(h, 360.0f) + 360.0f, 360.0f) / 60.0f;
    const float x = c * (1.0f - std::fabs(std::fmod(hh, 2.0f) - 1.0f));
    float rf = 0.0f, gf = 0.0f, bf = 0.0f;
    if (hh < 1.0f) { rf = c; gf = x; }
    else if (hh < 2.0f) { rf = x; gf = c; }
    else if (hh < 3.0f) { gf = c; bf = x; }
    else if (hh < 4.0f) { gf = x; bf = c; }
    else if (hh < 5.0f) { rf = x; bf = c; }
    else { rf = c; bf = x; }
    const float m = v - c;
    r = (rf + m) * 255.0f;
    g = (gf + m) * 255.0f;
    b = (bf + m) * 255.0f;
}

void boxBlurHorizRgba(const std::vector<float>& src, std::vector<float>& dst, int32_t w, int32_t h, int32_t r) {
    const float inv = 1.0f / static_cast<float>(r * 2 + 1);
    for (int32_t y = 0; y < h; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w * 4;
        float sr = src[row] * (r + 1);
        float sg = src[row + 1] * (r + 1);
        float sb = src[row + 2] * (r + 1);
        float sa = src[row + 3] * (r + 1);
        for (int32_t k = 1; k <= r; ++k) {
            const std::size_t cx = static_cast<std::size_t>(std::min(k, w - 1)) * 4;
            sr += src[row + cx]; sg += src[row + cx + 1]; sb += src[row + cx + 2]; sa += src[row + cx + 3];
        }
        for (int32_t x = 0; x < w; ++x) {
            const std::size_t o = row + static_cast<std::size_t>(x) * 4;
            dst[o] = sr * inv; dst[o + 1] = sg * inv; dst[o + 2] = sb * inv; dst[o + 3] = sa * inv;
            const std::size_t ax = static_cast<std::size_t>(std::min(x + r + 1, w - 1)) * 4;
            const std::size_t sx = static_cast<std::size_t>(std::max(x - r, 0)) * 4;
            sr += src[row + ax] - src[row + sx];
            sg += src[row + ax + 1] - src[row + sx + 1];
            sb += src[row + ax + 2] - src[row + sx + 2];
            sa += src[row + ax + 3] - src[row + sx + 3];
        }
    }
}

void boxBlurVertRgba(const std::vector<float>& src, std::vector<float>& dst, int32_t w, int32_t h, int32_t r) {
    const float inv = 1.0f / static_cast<float>(r * 2 + 1);
    const std::size_t stride = static_cast<std::size_t>(w) * 4;
    for (int32_t x = 0; x < w; ++x) {
        const std::size_t col = static_cast<std::size_t>(x) * 4;
        float sr = src[col] * (r + 1);
        float sg = src[col + 1] * (r + 1);
        float sb = src[col + 2] * (r + 1);
        float sa = src[col + 3] * (r + 1);
        for (int32_t k = 1; k <= r; ++k) {
            const std::size_t cy = static_cast<std::size_t>(std::min(k, h - 1)) * stride + col;
            sr += src[cy]; sg += src[cy + 1]; sb += src[cy + 2]; sa += src[cy + 3];
        }
        for (int32_t y = 0; y < h; ++y) {
            const std::size_t o = static_cast<std::size_t>(y) * stride + col;
            dst[o] = sr * inv; dst[o + 1] = sg * inv; dst[o + 2] = sb * inv; dst[o + 3] = sa * inv;
            const std::size_t ay = static_cast<std::size_t>(std::min(y + r + 1, h - 1)) * stride + col;
            const std::size_t sy = static_cast<std::size_t>(std::max(y - r, 0)) * stride + col;
            sr += src[ay] - src[sy];
            sg += src[ay + 1] - src[sy + 1];
            sb += src[ay + 2] - src[sy + 2];
            sa += src[ay + 3] - src[sy + 3];
        }
    }
}

void boxBlurScalar(std::vector<float>& a, std::vector<float>& b, int32_t w, int32_t h, int32_t r) {
    const float inv = 1.0f / static_cast<float>(r * 2 + 1);
    for (int32_t y = 0; y < h; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w;
        float s = a[row] * (r + 1);
        for (int32_t k = 1; k <= r; ++k) s += a[row + std::min(k, w - 1)];
        for (int32_t x = 0; x < w; ++x) {
            b[row + x] = s * inv;
            s += a[row + std::min(x + r + 1, w - 1)] - a[row + std::max(x - r, 0)];
        }
    }
    for (int32_t x = 0; x < w; ++x) {
        float s = b[x] * (r + 1);
        for (int32_t k = 1; k <= r; ++k) s += b[static_cast<std::size_t>(std::min(k, h - 1)) * w + x];
        for (int32_t y = 0; y < h; ++y) {
            a[static_cast<std::size_t>(y) * w + x] = s * inv;
            s += b[static_cast<std::size_t>(std::min(y + r + 1, h - 1)) * w + x] - b[static_cast<std::size_t>(std::max(y - r, 0)) * w + x];
        }
    }
}

void gaussianBlurBuffer(std::vector<uint8_t>& rgba, int32_t w, int32_t h, int32_t radius) {
    const int32_t r = std::max(1, std::min(radius, 36));
    const std::size_t len = static_cast<std::size_t>(w) * h * 4;
    std::vector<float> bufA(len), bufB(len);
    for (std::size_t i = 0; i < len; ++i) bufA[i] = static_cast<float>(rgba[i]);
    const int32_t passR = std::max(1, static_cast<int32_t>(std::round(r * 0.65f)));
    for (int pass = 0; pass < 3; ++pass) {
        boxBlurHorizRgba(bufA, bufB, w, h, passR);
        boxBlurVertRgba(bufB, bufA, w, h, passR);
    }
    for (std::size_t i = 0; i < len; ++i) rgba[i] = toByte(bufA[i]);
}

void applyOilPaint(std::vector<uint8_t>& rgba, int32_t w, int32_t h, float radiusUnits, float intensity) {
    const int32_t sw = w + 1;
    const std::size_t satLen = static_cast<std::size_t>(sw) * (h + 1);
    std::vector<double> satR(satLen, 0.0), satG(satLen, 0.0), satB(satLen, 0.0);
    std::vector<double> satL(satLen, 0.0), satL2(satLen, 0.0), satW(satLen, 0.0);
    std::vector<uint8_t> out(rgba.size(), 0);

    for (int32_t y = 1; y <= h; ++y) {
        double rr = 0, rg = 0, rb = 0, rl = 0, rl2 = 0, rw = 0;
        const std::size_t srcRow = static_cast<std::size_t>(y - 1) * w;
        const std::size_t satRow = static_cast<std::size_t>(y) * sw;
        const std::size_t upRow = static_cast<std::size_t>(y - 1) * sw;
        for (int32_t x = 1; x <= w; ++x) {
            const std::size_t o = (srcRow + (x - 1)) * 4;
            const double a = static_cast<double>(rgba[o + 3]) / 255.0;
            const double r = static_cast<double>(rgba[o]);
            const double g = static_cast<double>(rgba[o + 1]);
            const double b = static_cast<double>(rgba[o + 2]);
            const double lum = (r * 0.299 + g * 0.587 + b * 0.114);
            rr += r; rg += g; rb += b; rl += lum; rl2 += lum * lum; rw += a;
            const std::size_t idx = satRow + x;
            const std::size_t up = upRow + x;
            satR[idx] = satR[up] + rr;
            satG[idx] = satG[up] + rg;
            satB[idx] = satB[up] + rb;
            satL[idx] = satL[up] + rl;
            satL2[idx] = satL2[up] + rl2;
            satW[idx] = satW[up] + rw;
        }
    }

    const int32_t r = std::max(2, std::min(static_cast<int32_t>(std::round(radiusUnits)), 10));
    const float blend = clampf(0.45f + intensity * 0.55f, 0.35f, 1.0f);
    const float impasto = clampf(intensity, 0.0f, 1.0f) * 0.38f;
    const auto qRect = [&](const std::vector<double>& sat, int32_t x0, int32_t y0, int32_t x1, int32_t y1) -> double {
        const std::size_t r1 = static_cast<std::size_t>(y1 + 1) * sw;
        const std::size_t r0 = static_cast<std::size_t>(y0) * sw;
        return sat[r1 + (x1 + 1)] - sat[r0 + (x1 + 1)] - sat[r1 + x0] + sat[r0 + x0];
    };

    for (int32_t y = 0; y < h; ++y) {
        const int32_t yMin = std::max(0, y - r), yMax = std::min(h - 1, y + r);
        for (int32_t x = 0; x < w; ++x) {
            const std::size_t o = (static_cast<std::size_t>(y) * w + x) * 4;
            const uint8_t alpha = rgba[o + 3];
            if (alpha == 0) continue;
            const int32_t xMin = std::max(0, x - r), xMax = std::min(w - 1, x + r);
            double bestVar = std::numeric_limits<double>::infinity();
            double br = rgba[o], bg = rgba[o + 1], bb = rgba[o + 2];
            const int32_t qx0[4] = {xMin, x, xMin, x};
            const int32_t qy0[4] = {yMin, yMin, y, y};
            const int32_t qx1[4] = {x, xMax, x, xMax};
            const int32_t qy1[4] = {y, y, yMax, yMax};
            for (int q = 0; q < 4; ++q) {
                const double wSum = qRect(satW, qx0[q], qy0[q], qx1[q], qy1[q]);
                if (wSum <= 0.01) continue;
                const double mL = qRect(satL, qx0[q], qy0[q], qx1[q], qy1[q]) / wSum;
                const double mL2 = qRect(satL2, qx0[q], qy0[q], qx1[q], qy1[q]) / wSum;
                const double var = std::max(0.0, mL2 - mL * mL);
                if (var < bestVar) {
                    bestVar = var;
                    br = qRect(satR, qx0[q], qy0[q], qx1[q], qy1[q]) / wSum;
                    bg = qRect(satG, qx0[q], qy0[q], qx1[q], qy1[q]) / wSum;
                    bb = qRect(satB, qx0[q], qy0[q], qx1[q], qy1[q]) / wSum;
                }
            }
            float ridge = 0.0f;
            if (impasto > 0.02f && x > 0 && y > 0 && x < w - 1 && y < h - 1) {
                const std::size_t oL = o - 4;
                const std::size_t oU = o - static_cast<std::size_t>(w) * 4;
                const float lc = rgba[o] * 0.299f + rgba[o + 1] * 0.587f + rgba[o + 2] * 0.114f;
                const float ll = rgba[oL] * 0.299f + rgba[oL + 1] * 0.587f + rgba[oL + 2] * 0.114f;
                const float lu = rgba[oU] * 0.299f + rgba[oU + 1] * 0.587f + rgba[oU + 2] * 0.114f;
                ridge = clampf(((lc - ll) + (lc - lu)) * impasto, -24.0f, 24.0f);
            }
            const float af = static_cast<float>(alpha);
            out[o] = static_cast<uint8_t>(clampf(static_cast<float>(rgba[o]) * (1.0f - blend) + static_cast<float>(br) * blend + ridge, 0.0f, af));
            out[o + 1] = static_cast<uint8_t>(clampf(static_cast<float>(rgba[o + 1]) * (1.0f - blend) + static_cast<float>(bg) * blend + ridge, 0.0f, af));
            out[o + 2] = static_cast<uint8_t>(clampf(static_cast<float>(rgba[o + 2]) * (1.0f - blend) + static_cast<float>(bb) * blend + ridge, 0.0f, af));
            out[o + 3] = alpha;
        }
    }
    rgba.swap(out);
}

} // namespace

const GradientPreset& getGradientPreset(int32_t presetId) noexcept {
    static constexpr GradientPreset kPresets[6] = {
        {{0xFF1C1033u, 0xFF9D2B5Cu, 0xFFF27D3Bu, 0xFFFFE8A3u}}, // Sunset Gold
        {{0xFF0A1926u, 0xFF16536Eu, 0xFFD97B48u, 0xFFFCE4B6u}}, // Teal & Amber
        {{0xFF0B0F2Eu, 0xFF5B21B6u, 0xFFEC4899u, 0xFF38BDF8u}}, // Cyber Neon
        {{0xFF090A0Fu, 0xFF2E3446u, 0xFF94A3B8u, 0xFFF8FAFCu}}, // Noir Ink
        {{0xFF0C1C16u, 0xFF1B4D3Eu, 0xFF679B74u, 0xFFE8F3DCu}}, // Emerald Mist
        {{0xFF1A120Bu, 0xFF5C3A21u, 0xFFB88454u, 0xFFF5E6CCu}}, // Warm Sepia
    };
    const int32_t idx = std::max(0, std::min(presetId, 5));
    return kPresets[idx];
}

void applyEffectToRgbaBuffer(
    std::vector<uint8_t>& rgba,
    int32_t w,
    int32_t h,
    EffectKind kind,
    float p0,
    float p1,
    float p2,
    float p3,
    int32_t presetId
) {
    if (w <= 0 || h <= 0 || rgba.size() < static_cast<std::size_t>(w) * h * 4) return;
    const std::size_t pxCount = static_cast<std::size_t>(w) * h;

    if (kind == EffectKind::GaussianBlur) {
        gaussianBlurBuffer(rgba, w, h, static_cast<int32_t>(std::round(clampf(p0, 1.0f, 36.0f))));
        return;
    }

    if (kind == EffectKind::OilPaint) {
        applyOilPaint(rgba, w, h, clampf(p0, 2.0f, 10.0f), clampf(p1, 0.0f, 1.0f));
        return;
    }

    if (kind == EffectKind::ReliefHQ) {
        std::vector<float> hA(pxCount, 0.0f), hB(pxCount, 0.0f);
        for (std::size_t i = 0; i < pxCount; ++i) {
            const std::size_t o = i * 4;
            const float a = static_cast<float>(rgba[o + 3]) / 255.0f;
            if (a > 0.005f) {
                const float invA = 1.0f / a;
                const float lum = (rgba[o] * 0.299f + rgba[o + 1] * 0.587f + rgba[o + 2] * 0.114f) * invA / 255.0f;
                hA[i] = a * (0.82f + lum * 0.18f);
            }
        }
        const int32_t passR = std::max(1, std::min(static_cast<int32_t>(std::round(p0 * 0.5f)), 16));
        for (int p = 0; p < 3; ++p) boxBlurScalar(hA, hB, w, h, passR);
        const float rad = p1 * (kPi / 180.0f);
        const float lx = std::cos(rad) * 0.72f, ly = std::sin(rad) * 0.72f, lz = 0.694f;
        const float hl = std::hypot(lx, ly, lz + 1.0f);
        const float hx = lx / hl, hy = ly / hl, hz = (lz + 1.0f) / hl;
        const float slope = 3.2f + (clampf(p0, 1.0f, 24.0f) / 24.0f) * 7.5f;
        const float gloss = clampf(p2, 0.0f, 1.0f);
        for (int32_t y = 0; y < h; ++y) {
            const int32_t ym = std::max(0, y - 1), yp = std::min(h - 1, y + 1);
            for (int32_t x = 0; x < w; ++x) {
                const std::size_t idx = static_cast<std::size_t>(y) * w + x;
                const std::size_t o = idx * 4;
                const uint8_t a8 = rgba[o + 3];
                if (a8 == 0) continue;
                const int32_t xm = std::max(0, x - 1), xp = std::min(w - 1, x + 1);
                const float gx = hA[static_cast<std::size_t>(ym) * w + xp] + 2.0f * hA[static_cast<std::size_t>(y) * w + xp] + hA[static_cast<std::size_t>(yp) * w + xp]
                               - (hA[static_cast<std::size_t>(ym) * w + xm] + 2.0f * hA[static_cast<std::size_t>(y) * w + xm] + hA[static_cast<std::size_t>(yp) * w + xm]);
                const float gy = hA[static_cast<std::size_t>(yp) * w + xm] + 2.0f * hA[static_cast<std::size_t>(yp) * w + x] + hA[static_cast<std::size_t>(yp) * w + xp]
                               - (hA[static_cast<std::size_t>(ym) * w + xm] + 2.0f * hA[static_cast<std::size_t>(ym) * w + x] + hA[static_cast<std::size_t>(ym) * w + xp]);
                const float nLen = std::hypot(-gx * slope, -gy * slope, 1.0f);
                const float nx = (-gx * slope) / nLen, ny = (-gy * slope) / nLen, nz = 1.0f / nLen;
                const float wrap = clampf((nx * lx + ny * ly + nz * lz + 0.42f) / 1.42f, 0.0f, 1.0f);
                const float ao = 0.72f + 0.28f * clampf(hA[idx] * 1.25f, 0.0f, 1.0f);
                const float shade = (0.48f + wrap * 0.74f) * ao;
                const float a = static_cast<float>(a8) / 255.0f;
                const float spec = std::pow(std::max(0.0f, nx * hx + ny * hy + nz * hz), 18.0f) * gloss * 145.0f * a;
                const float rim = std::pow(clampf(1.0f - nz, 0.0f, 1.0f), 1.6f) * 24.0f * a;
                rgba[o] = static_cast<uint8_t>(clampf(rgba[o] * shade + spec + rim, 0.0f, static_cast<float>(a8)));
                rgba[o + 1] = static_cast<uint8_t>(clampf(rgba[o + 1] * shade + spec + rim, 0.0f, static_cast<float>(a8)));
                rgba[o + 2] = static_cast<uint8_t>(clampf(rgba[o + 2] * shade + spec + rim, 0.0f, static_cast<float>(a8)));
            }
        }
        return;
    }

    if (kind == EffectKind::OilVarnish || kind == EffectKind::SketchbookPaper) {
        const float a0 = clampf(p0, 0.0f, 1.0f);
        const float a1 = clampf(p1, 0.0f, 1.0f);
        const float a2 = clampf(p2, 0.0f, 1.0f);
        for (int32_t y = 0; y < h; ++y) {
            const float fy = static_cast<float>(y);
            for (int32_t x = 0; x < w; ++x) {
                const std::size_t o = (static_cast<std::size_t>(y) * w + x) * 4;
                const uint8_t alpha = rgba[o + 3];
                if (alpha == 0) continue;
                const float a = static_cast<float>(alpha) / 255.0f;
                const float invA = 1.0f / a;
                float r = rgba[o] * invA;
                float g = rgba[o + 1] * invA;
                float b = rgba[o + 2] * invA;
                const float fx = static_cast<float>(x);
                const float lum = (r * 0.299f + g * 0.587f + b * 0.114f) / 255.0f;

                if (kind == EffectKind::OilVarnish) {
                    const float weave = (std::sin(fx * 0.52f) * 0.5f + std::sin(fy * 0.52f) * 0.5f) * 14.0f * a1 * (1.0f - lum * 0.5f);
                    r += weave + a0 * 11.0f;
                    g += weave + a0 * 4.5f;
                    b += weave - a0 * 10.0f;
                    const float sc = 1.0f + a2 * 0.18f;
                    r = (r - 126.0f) * sc + 126.0f;
                    g = (g - 126.0f) * sc + 126.0f;
                    b = (b - 126.0f) * sc + 126.0f;
                } else {
                    const float n = valueNoise(fx * 0.35f, fy * 0.35f);
                    const float valley = clampf((0.46f - n) * 2.1f, 0.0f, 1.0f) * a0 * 32.0f * (0.4f + (1.0f - lum) * 0.6f);
                    const float lift = a1 * 14.0f * (1.0f - lum);
                    r += valley + lift + a2 * 9.0f;
                    g += valley * 0.98f + lift + a2 * 5.0f;
                    b += valley * 0.90f + lift - a2 * 7.5f;
                }
                rgba[o] = toByte(clampf(r, 0.0f, 255.0f) * a);
                rgba[o + 1] = toByte(clampf(g, 0.0f, 255.0f) * a);
                rgba[o + 2] = toByte(clampf(b, 0.0f, 255.0f) * a);
            }
        }
        return;
    }

    // Build Gradient Map 256 LUT when needed
    uint8_t lutR[256]{}, lutG[256]{}, lutB[256]{};
    if (kind == EffectKind::GradientMap) {
        const auto& preset = getGradientPreset(presetId);
        for (int i = 0; i < 256; ++i) {
            const float t = static_cast<float>(i) / 255.0f * 3.0f;
            const int s = std::min(2, static_cast<int>(std::floor(t)));
            const float f = t - static_cast<float>(s);
            const uint32_t c0 = preset.stops[s], c1 = preset.stops[s + 1];
            lutR[i] = toByte(((c0 >> 16) & 0xFFu) * (1.0f - f) + ((c1 >> 16) & 0xFFu) * f);
            lutG[i] = toByte(((c0 >> 8) & 0xFFu) * (1.0f - f) + ((c1 >> 8) & 0xFFu) * f);
            lutB[i] = toByte((c0 & 0xFFu) * (1.0f - f) + (c1 & 0xFFu) * f);
        }
    }

    const float brightOff = p0 * 2.25f;
    const float contrastFac = (259.0f * (p1 * 2.2f + 255.0f)) / (255.0f * (259.0f - p1 * 2.2f));
    const float satMul = 1.0f + p2 / 100.0f;
    const float mixAmt = clampf(p0, 0.0f, 1.0f);

    for (std::size_t i = 0; i < pxCount; ++i) {
        const std::size_t o = i * 4;
        const uint8_t alpha = rgba[o + 3];
        if (alpha == 0) continue;
        const float a = static_cast<float>(alpha) / 255.0f;
        const float invA = 1.0f / a;
        float r = rgba[o] * invA;
        float g = rgba[o + 1] * invA;
        float b = rgba[o + 2] * invA;

        switch (kind) {
            case EffectKind::Invert:
                r = 255.0f - r; g = 255.0f - g; b = 255.0f - b;
                break;
            case EffectKind::Darken: {
                const float fac = 1.0f - clampf(p0, 0.05f, 0.7f);
                r *= fac; g *= fac; b *= fac;
                break;
            }
            case EffectKind::Lighten: {
                const float amt = clampf(p0, 0.05f, 0.7f);
                r += (255.0f - r) * amt;
                g += (255.0f - g) * amt;
                b += (255.0f - b) * amt;
                break;
            }
            case EffectKind::Grayscale: {
                const float lum = r * 0.299f + g * 0.587f + b * 0.114f;
                r = g = b = lum;
                break;
            }
            case EffectKind::Sepia: {
                const float nr = r * 0.393f + g * 0.769f + b * 0.189f + 22.0f;
                const float ng = r * 0.349f + g * 0.686f + b * 0.168f + 12.0f;
                const float nb = r * 0.272f + g * 0.534f + b * 0.131f;
                r = nr; g = ng; b = nb;
                break;
            }
            case EffectKind::Adjust: {
                r = clampf(r + brightOff, 0.0f, 255.0f);
                g = clampf(g + brightOff, 0.0f, 255.0f);
                b = clampf(b + brightOff, 0.0f, 255.0f);
                if (std::fabs(p1) > 0.5f) {
                    r = clampf(contrastFac * (r - 128.0f) + 128.0f, 0.0f, 255.0f);
                    g = clampf(contrastFac * (g - 128.0f) + 128.0f, 0.0f, 255.0f);
                    b = clampf(contrastFac * (b - 128.0f) + 128.0f, 0.0f, 255.0f);
                }
                if (std::fabs(p2) > 0.5f || std::fabs(p3) > 0.5f) {
                    float h0, s0, v0;
                    rgbToHsv(r, g, b, h0, s0, v0);
                    hsvToRgb(h0 + p3, clampf(s0 * satMul, 0.0f, 1.0f), v0, r, g, b);
                }
                break;
            }
            case EffectKind::GradientMap: {
                const int lum = std::max(0, std::min(255, static_cast<int>(std::round(0.2126f * r + 0.7152f * g + 0.0722f * b))));
                r = r * (1.0f - mixAmt) + lutR[lum] * mixAmt;
                g = g * (1.0f - mixAmt) + lutG[lum] * mixAmt;
                b = b * (1.0f - mixAmt) + lutB[lum] * mixAmt;
                break;
            }
            default: break;
        }
        rgba[o] = toByte(clampf(r, 0.0f, 255.0f) * a);
        rgba[o + 1] = toByte(clampf(g, 0.0f, 255.0f) * a);
        rgba[o + 2] = toByte(clampf(b, 0.0f, 255.0f) * a);
    }
}

float evalStampKernel(
    StampKernel kernel,
    float lx,
    float ly,
    float hardness,
    float seed,
    int32_t px,
    int32_t py
) noexcept {
    const float dist = std::hypot(lx, ly);
    if (dist > 1.0f) return 0.0f;

    const float baseEdge = (dist <= hardness) ? 1.0f : (1.0f - (dist - hardness) / std::max(0.01f, 1.0f - hardness));
    const float smooth = clampf(baseEdge, 0.0f, 1.0f);

    switch (kernel) {
        case StampKernel::TechnicalInk: {
            const float edge = clampf((0.92f - dist) / 0.08f, 0.0f, 1.0f);
            return edge * edge * (3.0f - 2.0f * edge);
        }
        case StampKernel::PencilGrain: {
            // Porous graphite cluster with airy dust halo & multi-frequency paper-tooth catch (matches webapp fluffyGraphiteTip)
            const float gCoarse = valueNoise(px * 0.24f + seed * 7.0f, py * 0.24f);
            const float gFine = valueNoise(px * 0.56f, py * 0.56f + seed * 11.0f);
            const float micro = hash21(px, py);
            const float tooth = clampf((gCoarse * 0.52f + gFine * 0.34f + micro * 0.14f - 0.18f) * 1.55f, 0.0f, 1.0f);
            const float core = std::pow(smooth, 1.15f);
            const float halo = clampf((1.0f - dist) * 1.35f, 0.0f, 1.0f) * 0.28f;
            return clampf((core * (0.34f + 0.66f * tooth) + halo * tooth) * 0.92f, 0.0f, 1.0f);
        }
        case StampKernel::CrayonRough: {
            const float g = valueNoise(px * 0.22f, py * 0.22f + seed * 5.0f);
            const float fine = valueNoise(px * 0.50f + seed * 3.0f, py * 0.50f);
            const float wax = g * 0.68f + fine * 0.32f;
            const float tooth = clampf((wax - 0.28f) * 2.1f, 0.08f, 1.0f);
            return smooth * tooth * 0.92f;
        }
        case StampKernel::CharcoalDust: {
            // Faceted fractured charcoal chunk with powdery dust halo (matches webapp charcoalChunk)
            const float ang = std::atan2(ly, lx);
            const float facet = 0.10f * std::cos(ang * 3.0f + seed * 6.28f) + 0.07f * std::sin(ang * 5.0f - seed * 4.0f);
            const float dFacet = dist + facet;
            const float core = clampf((0.88f - dFacet) / 0.22f, 0.0f, 1.0f);
            const float cSmooth = core * core * (3.0f - 2.0f * core);
            const float halo = clampf((1.0f - dFacet) / 0.36f, 0.0f, 1.0f) * 0.30f;
            const float n = valueNoise(px * 0.26f + seed * 3.0f, py * 0.26f);
            const float micro = hash21(px, py);
            const float pores = clampf((n * 0.66f + micro * 0.34f - 0.20f) * 1.65f, 0.0f, 1.0f);
            return clampf(cSmooth * (0.28f + 0.72f * pores) + halo * pores, 0.0f, 1.0f);
        }
        case StampKernel::PastelWax: {
            const float tooth = valueNoise(px * 0.18f + seed * 4.0f, py * 0.18f);
            const float micro = valueNoise(px * 0.44f, py * 0.44f + seed * 7.0f);
            const float chalk = clampf(0.36f + (tooth * 0.65f + micro * 0.35f) * 0.85f, 0.0f, 1.0f);
            return std::pow(smooth, 0.90f) * chalk;
        }
        case StampKernel::ChiselMarker: {
            // Smooth beveled alcohol chisel felt slab (rotation & roundness applied by engine transform)
            const float ax = std::fabs(lx + ly * 0.14f);
            const float ay = std::fabs(ly);
            const float qx = std::max(ax - 0.80f, 0.0f);
            const float qy = std::max(ay - 0.76f, 0.0f);
            const float sdf = std::hypot(qx, qy) - 0.10f + std::min(std::max(ax - 0.80f, ay - 0.76f), 0.0f);
            const float edge = clampf((0.02f - sdf) / 0.075f, 0.0f, 1.0f);
            const float mask = edge * edge * (3.0f - 2.0f * edge);
            if (mask <= 0.001f) return 0.0f;
            const float rimPool = 0.88f + 0.12f * clampf((sdf + 0.12f) / 0.12f, 0.0f, 1.0f);
            return clampf(mask * rimPool, 0.0f, 1.0f);
        }
        case StampKernel::CalligraphyNib: {
            // Crisp oblique calligraphy blade (angle & roundness applied by engine transform)
            const float ax = std::fabs(lx - ly * 0.12f);
            const float ay = std::fabs(ly);
            const float qx = std::max(ax - 0.84f, 0.0f);
            const float qy = std::max(ay - 0.78f, 0.0f);
            const float sdf = std::hypot(qx, qy) - 0.06f + std::min(std::max(ax - 0.84f, ay - 0.78f), 0.0f);
            const float edge = clampf((0.016f - sdf) / 0.055f, 0.0f, 1.0f);
            return edge * edge * (3.0f - 2.0f * edge);
        }
        case StampKernel::WatercolorWash: {
            const float wobble = (valueNoise(lx * 3.5f + seed * 8.0f, ly * 3.5f) - 0.5f) * 0.18f;
            const float dW = dist + wobble;
            if (dW >= 1.0f) return 0.0f;
            const float soft = clampf((1.0f - dW) / std::max(0.18f, 1.0f - hardness * 0.7f), 0.0f, 1.0f);
            const float sEdge = soft * soft * (3.0f - 2.0f * soft);
            const float ring = clampf((dW - 0.54f) / 0.36f, 0.0f, 1.0f) * (1.0f - clampf((dW - 0.88f) / 0.12f, 0.0f, 1.0f));
            const float gran = valueNoise(px * 0.14f, py * 0.14f);
            return clampf(sEdge * (0.56f + ring * 0.44f) * (0.76f + gran * 0.34f), 0.0f, 1.0f);
        }
        case StampKernel::OilBristle:
        case StampKernel::AcrylicFlat:
        case StampKernel::GouacheMatte: {
            // Multi-bundle hog-bristle clumps perpendicular to stroke (matches webapp flatBristle/filbertBristle)
            const float fib1 = 0.5f + 0.5f * std::sin(ly * 22.0f + seed * 11.0f);
            const float fib2 = 0.5f + 0.5f * std::sin(ly * 47.0f + lx * 3.0f + seed * 5.0f);
            const float bristle = clampf(0.32f + fib1 * 0.48f + fib2 * 0.24f, 0.0f, 1.0f);
            const float grain = (kernel == StampKernel::GouacheMatte) ? (0.84f + 0.16f * hash21(px, py)) : bristle;
            if (kernel == StampKernel::AcrylicFlat) {
                const float ax = std::fabs(lx);
                const float ay = std::fabs(ly);
                const float ex = clampf((0.92f - ax) / 0.08f, 0.0f, 1.0f);
                const float ey = clampf((0.88f - ay) / 0.10f, 0.0f, 1.0f);
                return ex * ey * grain;
            }
            return smooth * grain;
        }
        case StampKernel::PaletteKnife: {
            const float ax = std::fabs(lx + ly * 0.10f);
            const float ay = std::fabs(ly);
            const float ex = clampf((0.94f - ax) / 0.06f, 0.0f, 1.0f);
            const float ey = clampf((0.82f - ay) / 0.08f, 0.0f, 1.0f);
            const float scrape = valueNoise(lx * 6.0f + seed * 4.0f, ly * 24.0f);
            const float notch = scrape < 0.24f ? (0.52f + scrape * 2.0f) : 1.0f;
            return ex * ey * notch;
        }
        case StampKernel::AirbrushMist: {
            // Exact webapp softAirbrush Gaussian-like bell curve (zero hard halo)
            const float d = dist / 0.96f;
            if (d >= 1.0f) return 0.0f;
            return std::pow(1.0f - d * d, 2.2f);
        }
        case StampKernel::SplatterDrops: {
            const float d = hash21(px / 2, py / 2);
            return (d > 0.72f && dist < 0.96f) ? 1.0f : 0.0f;
        }
        case StampKernel::GrassBlade: {
            const float taper = 1.0f - clampf((ly + 1.0f) * 0.5f, 0.0f, 1.0f);
            return (std::fabs(lx - std::sin(ly * 2.2f) * 0.12f) <= 0.08f + taper * 0.16f) ? 0.95f : 0.0f;
        }
        case StampKernel::LeafSprig: {
            const float w = (1.0f - ly * ly) * 0.48f;
            return (std::fabs(lx) <= w && std::fabs(ly) <= 0.92f) ? (std::fabs(lx) < 0.05f ? 0.45f : 0.95f) : 0.0f;
        }
        case StampKernel::FlowerBlossom: {
            const float ang = std::atan2(ly, lx);
            const float petal = 0.52f + 0.36f * std::cos(ang * 5.0f + seed * 6.28f);
            return dist <= petal ? 0.92f : 0.0f;
        }
        case StampKernel::CloudPuff: {
            const float n = valueNoise(px * 0.06f + seed * 9.0f, py * 0.06f);
            return std::pow(smooth, 1.4f) * clampf(n * 1.45f, 0.0f, 1.0f) * 0.55f;
        }
        case StampKernel::BarkGrain:
        case StampKernel::WoodGrain: {
            const float rings = 0.5f + 0.5f * std::sin(lx * 14.0f + valueNoise(px * 0.05f, py * 0.02f) * 6.0f);
            return smooth * clampf((rings - 0.25f) * 1.3f, 0.0f, 1.0f);
        }
        case StampKernel::FoliageCluster: {
            const float n = valueNoise(px * 0.18f + seed * 4.0f, py * 0.18f);
            return (dist < 0.95f && n > 0.44f) ? 0.90f : 0.0f;
        }
        case StampKernel::SandSpeck:
        case StampKernel::SkinPore: {
            const float sp = hash21(px, py);
            return (sp > (kernel == StampKernel::SkinPore ? 0.88f : 0.76f)) ? smooth * 0.85f : 0.0f;
        }
        case StampKernel::SnowCrystal:
        case StampKernel::SparkleStar: {
            const float ax = std::fabs(lx), ay = std::fabs(ly);
            const float star = std::max(std::max(0.0f, 1.0f - (ax * 4.2f + ay * 0.7f)), std::max(0.0f, 1.0f - (ay * 4.2f + ax * 0.7f)));
            return clampf(star + std::exp(-dist * dist * 16.0f) * 0.8f, 0.0f, 1.0f);
        }
        case StampKernel::RainStreak:
            return (std::fabs(lx * 0.92f + ly * 0.39f) <= 0.06f && std::fabs(ly) <= 0.95f) ? 0.85f : 0.0f;
        case StampKernel::HairStrand:
        case StampKernel::FurTuft: {
            const float strand = 0.5f + 0.5f * std::sin(ly * 28.0f + lx * 3.0f + seed * 9.0f);
            return smooth * (strand > 0.55f ? 0.88f : 0.0f);
        }
        case StampKernel::FishScale: {
            const float ring = std::fabs(dist - 0.78f);
            return (ly >= -0.1f && ring < 0.14f) ? 0.9f : (dist < 0.78f && ly >= 0.0f ? 0.25f : 0.0f);
        }
        case StampKernel::FeatherPlume: {
            const float env = 1.0f - std::fabs(ly);
            const float barb = 0.5f + 0.5f * std::sin((std::fabs(lx) + ly * 0.6f) * 26.0f);
            return (std::fabs(lx) < env * 0.52f) ? (barb > 0.35f ? 0.9f : 0.3f) : 0.0f;
        }
        case StampKernel::SpotsOrganic: {
            const float n = valueNoise(px * 0.10f, py * 0.10f);
            return (dist < 0.65f + (n - 0.5f) * 0.4f) ? 0.92f : 0.0f;
        }
        case StampKernel::StoneNoise:
        case StampKernel::LeatherPebble: {
            const float cell = valueNoise(px * 0.22f, py * 0.22f);
            return smooth * clampf(0.35f + cell * 0.9f, 0.0f, 1.0f);
        }
        case StampKernel::FabricWeave: {
            const int32_t gx = (px / 4) & 1, gy = (py / 4) & 1;
            const float warp = 0.55f + 0.45f * std::sin(px * 1.1f);
            const float weft = 0.55f + 0.45f * std::sin(py * 1.1f);
            return smooth * ((gx ^ gy) ? warp : weft);
        }
        case StampKernel::BrickWall:
        case StampKernel::TileGrid: {
            const int32_t row = py / 16;
            const int32_t bx = (px + ((kernel == StampKernel::BrickWall && (row & 1)) ? 16 : 0)) % 32;
            const int32_t by = py % 16;
            return (bx > 2 && by > 2) ? smooth * 0.9f : 0.0f;
        }
        case StampKernel::MetalBrush:
            return smooth * (0.45f + 0.55f * valueNoise(px * 0.04f, py * 0.85f));
        case StampKernel::MetalRivet:
            return (dist < 0.85f && dist > 0.62f) ? 0.95f : (dist < 0.35f ? 0.65f : 0.0f);
        case StampKernel::QuiltDiamond: {
            const float m = std::fmod(std::fabs(static_cast<float>(px + py)), 24.0f);
            const float n = std::fmod(std::fabs(static_cast<float>(px - py)), 24.0f);
            return (m < 2.5f || n < 2.5f) ? smooth * 0.95f : smooth * 0.16f;
        }
        case StampKernel::LightGlow:
            return std::exp(-dist * dist * 5.2f) * 0.65f;
        case StampKernel::BubbleRing:
        case StampKernel::OutlineRing:
            return (std::fabs(dist - 0.80f) < 0.12f) ? 0.90f : (kernel == StampKernel::BubbleRing ? 0.10f : 0.0f);
        case StampKernel::BokehDisc:
            return dist <= 0.88f ? (dist >= 0.72f ? 0.68f : 0.34f) : 0.0f;
        case StampKernel::FivePointStar: {
            const float a = std::atan2(ly, lx);
            const float r = 0.42f + 0.52f * std::max(0.0f, std::cos(a * 5.0f - kPi * 0.5f));
            return dist <= r ? 0.95f : 0.0f;
        }
        case StampKernel::SmokeWisp:
            return std::pow(smooth, 1.8f) * valueNoise(px * 0.09f + seed * 6.0f, py * 0.09f) * 0.55f;
        case StampKernel::FireFlame: {
            const float env = clampf(1.0f - (std::fabs(lx) * 1.4f + std::max(0.0f, -ly) * 0.8f), 0.0f, 1.0f);
            return env * (0.6f + 0.4f * valueNoise(px * 0.12f, py * 0.12f + seed * 8.0f));
        }
        case StampKernel::HeartShape: {
            const float x = lx * 1.25f, y = -ly * 1.25f + 0.25f;
            const float f = x * x + std::pow(y - std::sqrt(std::fabs(x)), 2.0f);
            return f <= 0.78f ? 0.96f : 0.0f;
        }
        case StampKernel::ArrowShape: {
            const bool shaft = std::fabs(ly) < 0.18f && lx < 0.3f && lx > -0.9f;
            const bool head = lx >= 0.15f && std::fabs(ly) <= (0.95f - lx) * 1.15f;
            return (shaft || head) ? 0.96f : 0.0f;
        }
        case StampKernel::GeoPoly:
            return (std::fabs(lx) + std::fabs(ly) <= 0.96f) ? 0.92f : 0.0f;
        case StampKernel::RibbonStrip:
            return (std::fabs(ly) < 0.32f) ? 0.92f : 0.0f;
        case StampKernel::SpeechBubble: {
            const bool oval = std::hypot(lx / 0.86f, (ly + 0.10f) / 0.66f) <= 1.0f;
            const bool tail = ly >= 0.45f && ly <= 0.92f && lx >= -0.35f && lx <= -0.05f && (ly - 0.45f) > std::fabs(lx + 0.2f);
            return (oval || tail) ? 0.92f : 0.0f;
        }
        case StampKernel::HalftoneDot: {
            const float cx = (std::fmod(std::fabs(static_cast<float>(px)), 12.0f) - 6.0f) / 6.0f;
            const float cy = (std::fmod(std::fabs(static_cast<float>(py)), 12.0f) - 6.0f) / 6.0f;
            return (std::hypot(cx, cy) < 0.58f) ? smooth * 0.95f : 0.0f;
        }
        case StampKernel::StripeBand:
            return ((py / 6) & 1) == 0 ? smooth * 0.92f : 0.0f;
        case StampKernel::GridLines:
            return ((px % 16) < 2 || (py % 16) < 2) ? smooth * 0.92f : 0.0f;
        case StampKernel::CrossHatch:
            return (std::fmod(std::fabs(static_cast<float>(px + py)), 10.0f) < 1.8f ||
                    std::fmod(std::fabs(static_cast<float>(px - py)), 10.0f) < 1.8f) ? smooth * 0.88f : 0.0f;
        case StampKernel::ChainLink:
            return (std::fabs(std::hypot(lx / 0.86f, ly / 0.48f) - 0.82f) < 0.18f) ? 0.95f : 0.0f;
        case StampKernel::FenceMesh:
            return (std::fmod(std::fabs(static_cast<float>(px + py)), 14.0f) < 2.0f ||
                    std::fmod(std::fabs(static_cast<float>(px - py)), 14.0f) < 2.0f) ? smooth * 0.92f : 0.0f;
        case StampKernel::RopeTwist:
            return (std::fabs(ly) < 0.42f && std::sin(lx * 10.0f + ly * 8.0f) > -0.25f) ? 0.92f : 0.0f;
        case StampKernel::LaceScallop: {
            const float ang = std::atan2(ly, lx);
            const float sc = 0.65f + 0.25f * std::fabs(std::sin(ang * 4.0f));
            return (dist <= sc && dist >= 0.42f) ? 0.88f : 0.0f;
        }
        case StampKernel::WaterRipple: {
            const float r = std::sin(dist * 18.0f);
            return smooth * (r > 0.35f ? 0.72f : 0.14f);
        }
        case StampKernel::Round:
        default:
            return smooth;
    }
}

} // namespace atelier
