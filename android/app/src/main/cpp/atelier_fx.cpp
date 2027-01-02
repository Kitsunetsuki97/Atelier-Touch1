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

inline float smoothstepf(float e0, float e1, float x) noexcept {
    if (e1 <= e0) return x >= e1 ? 1.0f : 0.0f;
    const float t = clampf((x - e0) / (e1 - e0), 0.0f, 1.0f);
    return t * t * (3.0f - 2.0f * t);
}

// Sub-pixel SDF anti-aliasing mask: signedDist <= 0 is inside shape, aa is half-transition width in local coords
inline float aaMask(float signedDist, float aa) noexcept {
    return 1.0f - smoothstepf(-aa, aa, signedDist);
}

// Smooth 2-octave bilinear FBM noise (eliminates harsh 1px digital white-noise static)
inline float fbmNoise(float x, float y) noexcept {
    return valueNoise(x, y) * 0.66f + valueNoise(x * 2.13f + 17.3f, y * 2.13f - 9.7f) * 0.34f;
}

// Exact signed distance to a rounded rectangle centered at origin with half-extents (bx, by) and corner radius r
inline float sdRoundBox(float px, float py, float bx, float by, float r) noexcept {
    const float qx = std::fabs(px) - bx + r;
    const float qy = std::fabs(py) - by + r;
    const float outD = std::hypot(std::max(qx, 0.0f), std::max(qy, 0.0f));
    const float inD = std::min(std::max(qx, qy), 0.0f);
    return outD + inD - r;
}

// Exact distance from point (px, py) to line segment (ax, ay)-(bx, by)
inline float sdSegment(float px, float py, float ax, float ay, float bx, float by) noexcept {
    const float pax = px - ax, pay = py - ay;
    const float bax = bx - ax, bay = by - ay;
    const float denom = bax * bax + bay * bay;
    const float h = denom > 1e-6f ? clampf((pax * bax + pay * bay) / denom, 0.0f, 1.0f) : 0.0f;
    return std::hypot(pax - bax * h, pay - bay * h);
}

// Periodic distance to nearest grid line of period P (0 at line center, P*0.5 at midpoint)
inline float periodicLineDist(float v, float period) noexcept {
    const float m = std::fmod(std::fmod(v, period) + period, period);
    return std::min(m, period - m);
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
    int32_t py,
    float radiusPx
) noexcept {
    const float dist = std::hypot(lx, ly);
    if (dist > 1.0f) return 0.0f;

    // Exact pixel-scale half-width for smoothstep SDF anti-aliasing (~1.5px full AA transition at any size)
    const float safeR = std::max(1.25f, radiusPx);
    const float aa = clampf(0.82f / safeR, 0.012f, 0.34f);
    const float effHard = std::min(clampf(hardness, 0.0f, 0.99f), std::max(0.0f, 1.0f - aa * 2.0f));
    const float smooth = 1.0f - smoothstepf(effHard, 1.0f, dist);
    const float fpx = static_cast<float>(px);
    const float fpy = static_cast<float>(py);

    switch (kernel) {
        case StampKernel::TechnicalInk: {
            // Razor-crisp technical fineliner with guaranteed sub-pixel anti-aliasing at 1px..500px
            const float rimAA = std::max(aa, 0.032f);
            return aaMask(dist - (1.0f - rimAA), rimAA);
        }
        case StampKernel::PencilGrain: {
            // Porous crystalline graphite core + crisp tooth valleys + airy dust halo catching paper peaks
            const float gCoarse = valueNoise(fpx * 0.22f + seed * 7.3f, fpy * 0.22f - seed * 3.1f);
            const float gFine = valueNoise(fpx * 0.56f - seed * 5.7f, fpy * 0.56f + seed * 11.1f);
            const float gMicro = valueNoise(fpx * 1.15f + 19.1f, fpy * 1.15f - 13.7f);
            const float rawTooth = gCoarse * 0.40f + gFine * 0.38f + gMicro * 0.22f;
            const float tooth = smoothstepf(0.24f, 0.80f, rawTooth);
            const float core = std::pow(smooth, 1.08f);
            const float halo = smoothstepf(1.0f, 0.22f, dist) * 0.28f;
            return clampf((core * (0.14f + 0.86f * tooth) + halo * tooth * tooth) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::CrayonRough: {
            // Waxy Conté / dry-crayon clumps grabbing paper peaks with crisp mineral break
            const float g = valueNoise(fpx * 0.20f, fpy * 0.20f + seed * 5.3f);
            const float fine = valueNoise(fpx * 0.52f + seed * 3.7f, fpy * 0.52f);
            const float wax = g * 0.58f + fine * 0.42f;
            const float tooth = smoothstepf(0.32f, 0.74f, wax);
            const float boxMask = aaMask(sdRoundBox(lx, ly, 0.86f, 0.82f, 0.18f), std::max(aa, 0.036f));
            return clampf((smooth * 0.52f + boxMask * 0.48f) * (0.06f + 0.94f * tooth) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::CharcoalDust: {
            // Faceted fractured willow/vine charcoal chunk with deep paper pores & dusty crumble halo
            const float ang = std::atan2(ly, lx);
            const float facet = 0.115f * std::cos(ang * 3.0f + seed * 6.283f) +
                                0.078f * std::sin(ang * 5.0f - seed * 4.12f) +
                                0.045f * std::cos(ang * 7.0f + seed * 2.71f);
            const float dFacet = dist + facet;
            const float cSmooth = 1.0f - smoothstepf(0.50f, 0.88f + aa, dFacet);
            const float halo = (1.0f - smoothstepf(0.36f, 1.0f, dFacet)) * 0.38f;
            const float n = fbmNoise(fpx * 0.26f + seed * 3.3f, fpy * 0.26f - seed * 2.1f);
            const float micro = valueNoise(fpx * 0.84f + 7.1f, fpy * 0.84f + 3.9f);
            const float pores = smoothstepf(0.28f, 0.78f, n * 0.62f + micro * 0.38f);
            return clampf(cSmooth * (0.08f + 0.92f * pores) + halo * pores * 0.92f, 0.0f, 1.0f);
        }
        case StampKernel::PastelWax: {
            // Rich opaque chalk/oil pastel wedge with crumbly tooth skips and broken dusty borders
            const float tooth = valueNoise(fpx * 0.19f + seed * 4.3f, fpy * 0.19f);
            const float micro = valueNoise(fpx * 0.48f, fpy * 0.48f + seed * 7.1f);
            const float crumble = smoothstepf(0.28f, 0.80f, tooth * 0.56f + micro * 0.44f);
            const float edgeGrain = 1.0f - smoothstepf(0.60f, 0.98f, dist) * (1.0f - crumble) * 0.76f;
            return clampf(std::pow(smooth, 0.84f) * (0.14f + 0.86f * crumble) * edgeGrain, 0.0f, 1.0f);
        }
        case StampKernel::ChiselMarker: {
            // Crisp beveled alcohol felt chisel with micro-felt weave & delicate capillary dye rim
            const float sx = lx + ly * 0.14f;
            const float sdf = sdRoundBox(sx, ly, 0.86f, 0.76f, 0.11f);
            const float mask = aaMask(sdf, std::max(aa, 0.030f));
            if (mask <= 0.001f) return 0.0f;
            const float felt = 0.93f + 0.07f * valueNoise(lx * 9.0f + seed * 5.0f, ly * 9.0f);
            const float rimPool = 0.90f + 0.14f * smoothstepf(-0.20f, -0.02f, sdf);
            return clampf(mask * felt * rimPool, 0.0f, 1.0f);
        }
        case StampKernel::CalligraphyNib: {
            // Crisp beveled italic blade & pointed flexible sable nib with zero mushy corners
            const float sx = lx - ly * 0.12f;
            const float sdf = sdRoundBox(sx, ly, 0.88f, 0.74f, 0.16f);
            const float bladeMask = aaMask(sdf, std::max(aa, 0.026f));
            // Tapered pointed-oval sable nib profile for expressive G-Pen & Brush Pen swells
            const float ovalD = std::hypot(lx * 0.96f, ly * (1.0f + 0.14f * std::fabs(lx)));
            const float sableMask = aaMask(ovalD - (1.0f - std::max(aa, 0.028f)), std::max(aa, 0.028f));
            const float flatWeight = clampf((0.92f - hardness) * 0.5f + 0.45f, 0.32f, 0.74f);
            return clampf(bladeMask * flatWeight + sableMask * (1.0f - flatWeight), 0.0f, 1.0f);
        }
        case StampKernel::WatercolorWash: {
            // Organic multi-lobed wet wash puddle with feathered cotton edge, bold capillary backrun rim & mineral flocculation
            const float ang = std::atan2(ly, lx);
            const float lobes = 0.10f * std::sin(ang * 3.0f + seed * 6.283f) +
                                0.065f * std::cos(ang * 5.0f - seed * 4.10f);
            const float wobble = (fbmNoise(lx * 3.0f + seed * 8.3f, ly * 3.0f - seed * 4.7f) - 0.5f) * 0.18f;
            const float dW = dist + lobes + wobble;
            if (dW >= 1.0f) return 0.0f;
            const float featherStart = std::min(effHard * 0.62f, 0.50f);
            const float sEdge = 1.0f - smoothstepf(featherStart, 1.0f, dW);
            const float capillaryRim = smoothstepf(0.56f, 0.80f, dW) * (1.0f - smoothstepf(0.84f, 0.99f, dW));
            const float granMacro = fbmNoise(fpx * 0.14f, fpy * 0.14f);
            const float granFine = valueNoise(fpx * 0.42f + 5.1f, fpy * 0.42f - 3.7f);
            const float granRaw = smoothstepf(0.18f, 0.84f, granMacro * 0.58f + granFine * 0.42f);
            const float gran = 0.58f + granRaw * 0.46f;
            return clampf(sEdge * (0.58f + capillaryRim * 0.44f) * gran, 0.0f, 1.0f);
        }
        case StampKernel::OilBristle:
        case StampKernel::AcrylicFlat:
        case StampKernel::GouacheMatte: {
            // Multi-bundle hog-bristle comb with deep carved hair gaps & velvety matte gouache tooth
            const float wobble = (valueNoise(lx * 3.4f + seed * 5.0f, ly * 6.8f) - 0.5f) * 0.22f;
            const float fib1Raw = 0.5f + 0.5f * std::sin((ly + wobble) * 22.0f + seed * 11.0f);
            const float fib2Raw = 0.5f + 0.5f * std::sin((ly - wobble * 0.65f) * 42.0f + lx * 2.8f + seed * 5.3f);
            const float fib1 = fib1Raw * std::sqrt(fib1Raw);
            const float bristle = clampf(0.12f + fib1 * 0.58f + fib2Raw * 0.34f, 0.0f, 1.0f);
            if (kernel == StampKernel::GouacheMatte) {
                const float chalk = fbmNoise(fpx * 0.28f + seed * 2.3f, fpy * 0.28f);
                const float dryEdge = 1.0f - smoothstepf(0.68f, 0.98f, dist) * (1.0f - chalk) * 0.46f;
                const float velvety = 0.74f + 0.26f * chalk;
                return clampf(smooth * velvety * dryEdge, 0.0f, 1.0f);
            }
            if (kernel == StampKernel::AcrylicFlat) {
                const float boxSdf = sdRoundBox(lx, ly, 0.88f, 0.78f, 0.10f);
                const float boxMask = aaMask(boxSdf, std::max(aa, 0.040f));
                return clampf(boxMask * bristle, 0.0f, 1.0f);
            }
            return clampf(smooth * bristle, 0.0f, 1.0f);
        }
        case StampKernel::PaletteKnife: {
            // Razor-beveled steel palette-knife edge with paint-scrape notches & clean outer lip
            const float sx = lx + ly * 0.09f;
            const float boxSdf = sdRoundBox(sx, ly, 0.92f, 0.74f, 0.06f);
            const float boxMask = aaMask(boxSdf, std::max(aa, 0.028f));
            const float scrape = valueNoise(lx * 4.6f + seed * 4.3f, ly * 22.0f);
            const float notch = 0.56f + 0.44f * smoothstepf(0.18f, 0.46f, scrape);
            const float lipBead = 0.92f + 0.12f * smoothstepf(-0.14f, 0.0f, boxSdf);
            return clampf(boxMask * notch * lipBead, 0.0f, 1.0f);
        }
        case StampKernel::AirbrushMist: {
            // Silky Gaussian-like bell curve (matches webapp softAirbrush, zero hard halo)
            const float d = dist / 0.97f;
            if (d >= 1.0f) return 0.0f;
            const float q = 1.0f - d * d;
            return q * q * std::pow(q, 0.2f);
        }
        case StampKernel::SplatterDrops: {
            // Organic multi-droplet ink/paint flick cluster SDF (matches webapp splatterFlick; replaces 2x2 pixel blocks)
            const float rimAA = std::max(aa, 0.038f);
            const float ang = std::atan2(ly, lx);
            const float mainR = 0.34f + 0.10f * std::sin(ang * 3.0f + seed * 19.0f) +
                                0.06f * std::cos(ang * 5.0f - seed * 11.0f);
            float cov = aaMask(dist - mainR, rimAA);
            // 5 deterministic radial satellite droplets around the central splash
            for (int32_t k = 0; k < 5; ++k) {
                const float hA = hash21(k * 31 + static_cast<int32_t>(seed * 997.0f), 17);
                const float hD = hash21(k * 47 + 13, static_cast<int32_t>(seed * 881.0f));
                const float hR = hash21(k * 73 + 29, static_cast<int32_t>(seed * 613.0f));
                const float a = (static_cast<float>(k) * 1.2566f) + hA * 1.15f + seed * 6.283f;
                const float rOff = 0.42f + hD * 0.42f;
                const float dx = lx - std::cos(a) * rOff;
                const float dy = ly - std::sin(a) * rOff;
                const float dropR = 0.07f + hR * 0.13f;
                cov = std::max(cov, aaMask(std::hypot(dx, dy) - dropR, rimAA));
            }
            return clampf(cov, 0.0f, 1.0f);
        }
        case StampKernel::GrassBlade: {
            // Curved tapering organic grass blade SDF with smoothstep anti-aliasing
            const float rimAA = std::max(aa, 0.035f);
            const float u = clampf((ly + 1.0f) * 0.5f, 0.0f, 1.0f); // 0=tip, 1=root
            const float curveX = std::sin(ly * 2.1f + seed * 2.0f) * 0.14f;
            const float halfW = 0.04f + u * (1.0f - u * 0.35f) * 0.24f;
            const float dBlade = std::fabs(lx - curveX) - halfW;
            const float dEnds = std::fabs(ly) - 0.90f;
            const float mask = aaMask(std::max(dBlade, dEnds), rimAA);
            const float rootTipFade = smoothstepf(0.0f, 0.14f, u) * smoothstepf(1.0f, 0.88f, u);
            return clampf(mask * (0.35f + 0.65f * rootTipFade) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::LeafSprig: {
            // Botanical pointed leaf SDF with smooth outline & soft recessed central midrib vein
            const float rimAA = std::max(aa, 0.035f);
            const float yNorm = clampf(std::fabs(ly) / 0.90f, 0.0f, 1.2f);
            const float halfW = std::max(0.0f, (1.0f - yNorm * yNorm)) * 0.50f;
            const float dLeaf = std::max(std::fabs(lx) - halfW, std::fabs(ly) - 0.90f);
            const float mask = aaMask(dLeaf, rimAA);
            if (mask <= 0.001f) return 0.0f;
            const float vein = smoothstepf(0.0f, 0.08f, std::fabs(lx));
            const float shade = 0.68f + 0.32f * vein;
            return clampf(mask * shade * 0.95f, 0.0f, 1.0f);
        }
        case StampKernel::FlowerBlossom: {
            // 5-petal wild blossom SDF with silky anti-aliased petals & soft stamen shading
            const float rimAA = std::max(aa, 0.035f);
            const float ang = std::atan2(ly, lx);
            const float petalR = 0.54f + 0.34f * std::cos(ang * 5.0f + seed * 6.283f);
            const float mask = aaMask(dist - petalR, rimAA);
            if (mask <= 0.001f) return 0.0f;
            const float centerDepth = 0.72f + 0.28f * smoothstepf(0.08f, 0.34f, dist);
            return clampf(mask * centerDepth * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::CloudPuff: {
            // Billowy cumulus sky puff with layered soft FBM lobes
            const float n = fbmNoise(lx * 2.2f + seed * 9.1f, ly * 2.2f - seed * 4.3f);
            const float edge = 1.0f - smoothstepf(0.18f, 0.98f, dist - (n - 0.5f) * 0.28f);
            return clampf(edge * (0.42f + 0.58f * n) * 0.62f, 0.0f, 1.0f);
        }
        case StampKernel::BarkGrain:
        case StampKernel::WoodGrain: {
            // Anisotropic organic wood & oak bark grain ridges with smooth edges
            const float warp = fbmNoise(fpx * 0.045f, fpy * 0.018f) * 5.2f;
            const float rings = 0.5f + 0.5f * std::sin(lx * 13.0f + warp);
            const float ridge = smoothstepf(0.22f, 0.80f, rings);
            const float fine = 0.82f + 0.18f * valueNoise(fpx * 0.35f, fpy * 0.08f);
            return clampf(smooth * (0.20f + 0.80f * ridge) * fine, 0.0f, 1.0f);
        }
        case StampKernel::FoliageCluster: {
            // Impressionist multi-leaf canopy cluster SDF (replaces harsh binary noise cutout)
            const float rimAA = std::max(aa, 0.045f);
            float cov = 0.0f;
            for (int32_t k = 0; k < 5; ++k) {
                const float a = static_cast<float>(k) * 1.2566f + seed * 6.283f;
                const float cxL = std::cos(a) * 0.34f;
                const float cyL = std::sin(a) * 0.34f;
                const float dx = lx - cxL, dy = ly - cyL;
                const float c = std::cos(a), s = std::sin(a);
                const float rx = dx * c + dy * s;
                const float ry = -dx * s + dy * c;
                const float dLeaf = std::hypot(rx / 0.44f, ry / 0.24f) - 1.0f;
                cov = std::max(cov, aaMask(dLeaf * 0.30f, rimAA));
            }
            const float tex = 0.72f + 0.28f * fbmNoise(fpx * 0.16f + seed * 4.0f, fpy * 0.16f);
            return clampf(cov * tex * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::SandSpeck:
        case StampKernel::SkinPore: {
            // Smooth cellular mineral dune pebbles / ultra-soft portrait skin micro-pores (zero 1px noise static)
            const float scale = (kernel == StampKernel::SkinPore) ? 0.26f : 0.34f;
            const float gx = fpx * scale + seed * 5.0f;
            const float gy = fpy * scale - seed * 3.0f;
            const int32_t ix = static_cast<int32_t>(std::floor(gx));
            const int32_t iy = static_cast<int32_t>(std::floor(gy));
            const float fx = gx - static_cast<float>(ix);
            const float fy = gy - static_cast<float>(iy);
            const float jx = 0.20f + 0.60f * hash21(ix, iy);
            const float jy = 0.20f + 0.60f * hash21(ix + 37, iy + 91);
            const float dCell = std::hypot(fx - jx, fy - jy);
            const float dotR = (kernel == StampKernel::SkinPore) ? 0.22f : (0.18f + 0.14f * hash21(ix + 11, iy + 53));
            const float dotMask = 1.0f - smoothstepf(dotR * 0.45f, dotR + 0.14f, dCell);
            const float prob = hash21(ix * 3 + 7, iy * 5 + 19);
            const float keep = smoothstepf(kernel == StampKernel::SkinPore ? 0.45f : 0.30f, 0.75f, prob);
            return clampf(smooth * dotMask * keep * 0.88f, 0.0f, 1.0f);
        }
        case StampKernel::SnowCrystal: {
            // Crisp 6-fold symmetric crystalline snowflake with dendritic side branches (anti-aliased SDF)
            const float rimAA = std::max(aa, 0.032f);
            const float a = std::atan2(ly, lx);
            const float sector = kPi / 3.0f;
            const float folded = std::fabs(std::fmod(std::fabs(a) + sector * 0.5f, sector) - sector * 0.5f);
            const float rx = dist * std::cos(folded);
            const float ry = dist * std::sin(folded);
            const float dArm = sdSegment(rx, ry, 0.0f, 0.0f, 0.86f, 0.0f) - 0.052f;
            const float dB1 = sdSegment(rx, ry, 0.36f, 0.0f, 0.58f, 0.22f) - 0.040f;
            const float dB2 = sdSegment(rx, ry, 0.58f, 0.0f, 0.74f, 0.16f) - 0.035f;
            const float dCore = dist - 0.14f;
            const float dAll = std::min(std::min(dArm, dCore), std::min(dB1, dB2));
            return clampf(aaMask(dAll, rimAA) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::SparkleStar: {
            // Silky 4-point diamond star glint with crisp anti-aliased rays & soft radial glow
            const float ax = std::fabs(lx), ay = std::fabs(ly);
            const float rayX = (1.0f - smoothstepf(0.0f, 0.94f, ax)) * (1.0f - smoothstepf(0.015f, 0.16f + aa, ay));
            const float rayY = (1.0f - smoothstepf(0.0f, 0.94f, ay)) * (1.0f - smoothstepf(0.015f, 0.16f + aa, ax));
            const float glow = std::exp(-dist * dist * 12.0f) * 0.82f;
            return clampf(std::max(rayX, rayY) + glow, 0.0f, 1.0f);
        }
        case StampKernel::RainStreak: {
            // Smooth tapered diagonal raindrop streak with anti-aliased perpendicular & tip fade
            const float rimAA = std::max(aa, 0.032f);
            const float perp = std::fabs(lx * 0.92f + ly * 0.39f);
            const float along = -lx * 0.39f + ly * 0.92f;
            const float u = clampf((along + 0.92f) / 1.84f, 0.0f, 1.0f);
            const float halfW = 0.025f + u * 0.055f;
            const float mask = aaMask(perp - halfW, rimAA) * aaMask(std::fabs(along) - 0.92f, rimAA);
            return clampf(mask * (0.25f + 0.75f * u) * 0.88f, 0.0f, 1.0f);
        }
        case StampKernel::HairStrand:
        case StampKernel::FurTuft: {
            // Silky multi-strand flowing locks / tapered fur bristles (smooth continuous filaments, zero jagged stripes)
            const float freq = (kernel == StampKernel::FurTuft) ? 20.0f : 26.0f;
            const float s1 = 0.5f + 0.5f * std::sin(ly * freq + lx * 2.4f + seed * 9.3f);
            const float s2 = 0.5f + 0.5f * std::sin(ly * (freq * 1.65f) - lx * 1.8f + seed * 4.7f);
            const float strand = smoothstepf(0.28f, 0.76f, s1 * 0.65f + s2 * 0.35f);
            const float endTaper = 1.0f - smoothstepf(0.30f, 0.98f, std::fabs(lx));
            const float sideSoft = 1.0f - smoothstepf(0.45f, 0.98f, std::fabs(ly));
            return clampf(endTaper * sideSoft * (0.22f + 0.78f * strand) * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::FishScale: {
            // Smooth overlapping iridescent fish/dragon scale arc SDF
            const float rimAA = std::max(aa, 0.036f);
            const float ringMask = aaMask(std::fabs(dist - 0.76f) - 0.11f, rimAA);
            const float bodyMask = aaMask(dist - 0.76f, rimAA);
            const float halfCut = smoothstepf(-0.14f - rimAA, -0.02f + rimAA, ly);
            const float shade = 0.24f + 0.30f * smoothstepf(0.10f, 0.78f, dist);
            return clampf(halfCut * std::max(ringMask * 0.94f, bodyMask * shade), 0.0f, 1.0f);
        }
        case StampKernel::FeatherPlume: {
            // Soft tapered avian plume with smooth central quill & anti-aliased diagonal barbs
            const float rimAA = std::max(aa, 0.035f);
            const float envW = std::max(0.0f, (1.0f - ly * ly)) * 0.52f;
            const float plumeMask = aaMask(std::fabs(lx) - envW, rimAA) * aaMask(std::fabs(ly) - 0.94f, rimAA);
            if (plumeMask <= 0.001f) return 0.0f;
            const float quill = aaMask(std::fabs(lx) - 0.042f, rimAA);
            const float barbWave = 0.5f + 0.5f * std::sin((std::fabs(lx) + ly * 0.55f) * 24.0f);
            const float barb = 0.38f + 0.62f * smoothstepf(0.22f, 0.72f, barbWave);
            return clampf(std::max(quill * 0.96f, plumeMask * barb * 0.90f), 0.0f, 1.0f);
        }
        case StampKernel::SpotsOrganic: {
            // Organic leopard rosette / wild coat marking with smooth AA perimeter & subtle center fade
            const float rimAA = std::max(aa, 0.040f);
            const float n = fbmNoise(lx * 2.6f + seed * 7.1f, ly * 2.6f - seed * 3.7f);
            const float rEdge = 0.68f + (n - 0.5f) * 0.32f;
            const float mask = aaMask(dist - rEdge, rimAA);
            const float rosette = 0.72f + 0.28f * smoothstepf(0.18f, 0.58f, dist);
            return clampf(mask * rosette * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::StoneNoise:
        case StampKernel::LeatherPebble: {
            // Smooth granite facets / pebbled leather grain with soft crease depth
            const float freq = (kernel == StampKernel::LeatherPebble) ? 0.19f : 0.24f;
            const float c1 = valueNoise(fpx * freq, fpy * freq);
            const float c2 = valueNoise(fpx * (freq * 2.1f) + 11.3f, fpy * (freq * 2.1f) - 7.1f);
            const float grain = smoothstepf(0.18f, 0.86f, c1 * 0.68f + c2 * 0.32f);
            return clampf(smooth * (0.32f + 0.68f * grain), 0.0f, 1.0f);
        }
        case StampKernel::FabricWeave: {
            // Smooth interlocking linen warp & weft threads with anti-aliased over/under depth
            const float wx = 0.5f + 0.5f * std::sin(fpx * 0.95f);
            const float wy = 0.5f + 0.5f * std::sin(fpy * 0.95f);
            const float chk = 0.5f + 0.5f * std::sin(fpx * 0.475f) * std::sin(fpy * 0.475f);
            const float weave = (wx * chk + wy * (1.0f - chk));
            return clampf(smooth * (0.34f + 0.66f * weave), 0.0f, 1.0f);
        }
        case StampKernel::BrickWall:
        case StampKernel::TileGrid: {
            // Smooth anti-aliased masonry bricks / tile grid with soft 1.5px beveled mortar joints
            const float rowH = 18.0f;
            const float colW = (kernel == StampKernel::BrickWall) ? 34.0f : 18.0f;
            const int32_t rowIdx = static_cast<int32_t>(std::floor(fpy / rowH));
            const float xShift = (kernel == StampKernel::BrickWall && (rowIdx & 1)) ? (colW * 0.5f) : 0.0f;
            const float dxMortar = periodicLineDist(fpx + xShift, colW);
            const float dyMortar = periodicLineDist(fpy, rowH);
            const float mx = smoothstepf(0.9f, 2.3f, dxMortar);
            const float my = smoothstepf(0.9f, 2.3f, dyMortar);
            const float stoneVar = 0.86f + 0.14f * valueNoise(fpx * 0.12f, fpy * 0.12f);
            return clampf(smooth * mx * my * stoneVar * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::MetalBrush:
            return clampf(smooth * (0.46f + 0.54f * fbmNoise(fpx * 0.04f, fpy * 0.72f)), 0.0f, 1.0f);
        case StampKernel::MetalRivet: {
            // Smooth beveled steel rivet ring + metallic dome highlight (anti-aliased SDF)
            const float rimAA = std::max(aa, 0.036f);
            const float ring = aaMask(std::fabs(dist - 0.74f) - 0.12f, rimAA);
            const float dome = aaMask(dist - 0.36f, rimAA) * (0.55f + 0.45f * smoothstepf(0.36f, 0.0f, std::hypot(lx + 0.10f, ly + 0.10f)));
            return clampf(std::max(ring * 0.95f, dome * 0.78f), 0.0f, 1.0f);
        }
        case StampKernel::QuiltDiamond: {
            // Smooth anti-aliased diamond quilting stitches + softly tufted cushion
            const float d1 = periodicLineDist(fpx + fpy, 24.0f);
            const float d2 = periodicLineDist(fpx - fpy, 24.0f);
            const float stitch = std::max(1.0f - smoothstepf(0.8f, 2.2f, d1), 1.0f - smoothstepf(0.8f, 2.2f, d2));
            return clampf(smooth * (0.18f + 0.78f * stitch), 0.0f, 1.0f);
        }
        case StampKernel::LightGlow:
            return std::exp(-dist * dist * 4.8f) * 0.68f;
        case StampKernel::BubbleRing:
        case StampKernel::OutlineRing: {
            // Glossy soap bubble with smooth AA ring + crescent highlight / clean hollow ring
            const float rimAA = std::max(aa, 0.034f);
            const float ring = aaMask(std::fabs(dist - 0.80f) - 0.10f, rimAA);
            if (kernel == StampKernel::OutlineRing) return clampf(ring * 0.94f, 0.0f, 1.0f);
            const float film = aaMask(dist - 0.80f, rimAA) * 0.12f;
            const float spec = aaMask(std::hypot(lx + 0.34f, ly + 0.34f) - 0.16f, rimAA * 1.4f) * 0.58f;
            return clampf(std::max(ring * 0.90f, film + spec), 0.0f, 1.0f);
        }
        case StampKernel::BokehDisc: {
            // Creamy photographic bokeh orb with soft bright optical rim & translucent center
            const float rimAA = std::max(aa, 0.048f);
            const float body = aaMask(dist - 0.86f, rimAA);
            const float rim = smoothstepf(0.64f, 0.82f, dist) * body;
            return clampf(body * 0.32f + rim * 0.42f, 0.0f, 1.0f);
        }
        case StampKernel::FivePointStar: {
            // Crisp sharp-pointed 5-point celestial star SDF with sub-pixel anti-aliasing
            const float rimAA = std::max(aa, 0.032f);
            const float sector = (2.0f * kPi) / 5.0f;
            const float a = std::atan2(ly, lx) + kPi * 0.5f;
            const float fa = std::fabs(std::fmod(std::fmod(a, sector) + sector, sector) - sector * 0.5f);
            // Linear edge from outer tip (r=0.92, fa=0) to inner valley (r=0.38, fa=pi/5)
            const float t = fa / (sector * 0.5f);
            const float pxS = dist * std::cos(fa);
            const float pyS = dist * std::sin(fa);
            const float ax = 0.92f, ay = 0.0f;
            const float bx = 0.38f * std::cos(sector * 0.5f), by = 0.38f * std::sin(sector * 0.5f);
            const float ex = bx - ax, ey = by - ay;
            const float edgeLen = std::hypot(ex, ey);
            // Signed perpendicular distance to star edge (negative = inside)
            const float signedD = ((pxS - ax) * ey - (pyS - ay) * ex) / std::max(1e-5f, edgeLen);
            (void)t;
            return clampf(aaMask(signedD, rimAA) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::SmokeWisp: {
            const float n = fbmNoise(fpx * 0.075f + seed * 6.3f, fpy * 0.075f - seed * 3.1f);
            return clampf(std::pow(smooth, 1.65f) * smoothstepf(0.15f, 0.85f, n) * 0.62f, 0.0f, 1.0f);
        }
        case StampKernel::FireFlame: {
            // Smooth licking flame tongue with turbulent rising wisps
            const float turb = (fbmNoise(lx * 3.0f + seed * 7.0f, ly * 2.5f) - 0.5f) * 0.22f;
            const float u = clampf((1.0f - ly) * 0.5f, 0.0f, 1.0f); // 0=base, 1=tip
            const float halfW = std::sin(u * kPi) * (0.64f - u * 0.26f);
            const float dFlame = std::fabs(lx + turb * u) - halfW;
            const float mask = aaMask(dFlame, std::max(aa * 2.2f, 0.08f));
            return clampf(mask * (0.55f + 0.45f * (1.0f - u * 0.55f)), 0.0f, 1.0f);
        }
        case StampKernel::HeartShape: {
            // Smooth gradient-normalized symmetric heart SDF with uniform AA edge
            const float rimAA = std::max(aa, 0.036f);
            const float x = lx * 1.24f;
            const float y = -ly * 1.24f + 0.24f;
            const float ax = std::fabs(x);
            const float s = std::sqrt(ax + 0.004f);
            const float dyH = y - s * 0.82f;
            const float f = x * x + dyH * dyH - 0.72f;
            const float grad = std::max(0.45f, 2.0f * std::hypot(x, dyH));
            return clampf(aaMask(f / grad, rimAA) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::ArrowShape: {
            // Clean SDF union of rounded shaft + crisp arrowhead triangle with sub-pixel AA
            const float rimAA = std::max(aa, 0.032f);
            const float dShaft = sdRoundBox(lx + 0.30f, ly, 0.58f, 0.17f, 0.05f);
            const float dHeadLeft = 0.12f - lx;
            const float dHeadSlope = (std::fabs(ly) * 0.76f + (lx - 0.92f) * 0.65f);
            const float dHead = std::max(dHeadLeft, dHeadSlope);
            return clampf(aaMask(std::min(dShaft, dHead), rimAA) * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::GeoPoly: {
            // Crisp regular hexagon / diamond polygon SDF with smooth sub-pixel AA
            const float rimAA = std::max(aa, 0.032f);
            const float ax = std::fabs(lx), ay = std::fabs(ly);
            const float dHex = std::max(ax * 0.866025f + ay * 0.5f, ay) - 0.82f;
            return clampf(aaMask(dHex, rimAA) * 0.95f, 0.0f, 1.0f);
        }
        case StampKernel::RibbonStrip: {
            // Flowing satin ribbon band with crisp AA edges & smooth cylindrical sheen
            const float rimAA = std::max(aa, 0.036f);
            const float mask = aaMask(std::fabs(ly) - 0.34f, rimAA) * aaMask(std::fabs(lx) - 0.92f, rimAA);
            const float sheen = 0.76f + 0.24f * std::cos(ly * 4.5f);
            return clampf(mask * sheen * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::SpeechBubble: {
            // Crisp comic speech balloon SDF (oval body + tapered pointer tail) with smooth AA
            const float rimAA = std::max(aa, 0.032f);
            const float dOval = (std::hypot(lx / 0.86f, (ly + 0.12f) / 0.62f) - 1.0f) * 0.68f;
            const float tU = clampf((ly - 0.42f) / 0.50f, 0.0f, 1.0f);
            const float tailCx = -0.22f - tU * 0.18f;
            const float tailHw = (1.0f - tU) * 0.18f;
            const float dTail = std::max(std::fabs(lx - tailCx) - tailHw, std::max(0.40f - ly, ly - 0.92f));
            return clampf(aaMask(std::min(dOval, dTail), rimAA) * 0.95f, 0.0f, 1.0f);
        }
        case StampKernel::HalftoneDot: {
            // Authentic staggered comic halftone screen with smooth AA circular dots
            const float cell = 11.0f;
            const int32_t row = static_cast<int32_t>(std::floor(fpy / cell));
            const float sx = fpx + ((row & 1) ? cell * 0.5f : 0.0f);
            const float cx = (std::fmod(std::fmod(sx, cell) + cell, cell) - cell * 0.5f);
            const float cy = (std::fmod(std::fmod(fpy, cell) + cell, cell) - cell * 0.5f);
            const float dDot = std::hypot(cx, cy) - (cell * 0.30f);
            const float dotMask = 1.0f - smoothstepf(-0.75f, 0.75f, dDot);
            return clampf(smooth * dotMask * 0.95f, 0.0f, 1.0f);
        }
        case StampKernel::StripeBand: {
            const float dStripe = periodicLineDist(fpy, 12.0f) - 3.0f;
            const float stripeMask = 1.0f - smoothstepf(-0.75f, 0.75f, dStripe);
            return clampf(smooth * stripeMask * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::GridLines: {
            const float gx = 1.0f - smoothstepf(0.65f, 1.75f, periodicLineDist(fpx, 16.0f));
            const float gy = 1.0f - smoothstepf(0.65f, 1.75f, periodicLineDist(fpy, 16.0f));
            return clampf(smooth * std::max(gx, gy) * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::CrossHatch: {
            const float d1 = 1.0f - smoothstepf(0.6f, 1.65f, periodicLineDist(fpx + fpy, 11.0f));
            const float d2 = 1.0f - smoothstepf(0.6f, 1.65f, periodicLineDist(fpx - fpy, 11.0f));
            return clampf(smooth * std::max(d1, d2) * 0.90f, 0.0f, 1.0f);
        }
        case StampKernel::ChainLink: {
            // Smooth interlocking metallic stadium chain link SDF
            const float rimAA = std::max(aa, 0.036f);
            const float dOval = (std::hypot(lx / 0.84f, ly / 0.46f) - 0.82f) * 0.56f;
            const float link = aaMask(std::fabs(dOval) - 0.11f, rimAA);
            const float sheen = 0.78f + 0.22f * std::cos(ly * 4.0f);
            return clampf(link * sheen * 0.96f, 0.0f, 1.0f);
        }
        case StampKernel::FenceMesh: {
            const float d1 = 1.0f - smoothstepf(0.75f, 1.85f, periodicLineDist(fpx + fpy, 15.0f));
            const float d2 = 1.0f - smoothstepf(0.75f, 1.85f, periodicLineDist(fpx - fpy, 15.0f));
            return clampf(smooth * std::max(d1, d2) * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::RopeTwist: {
            // Smooth helical twisted 3-strand cord with shaded ridges & crisp AA boundary
            const float rimAA = std::max(aa, 0.038f);
            const float cordMask = aaMask(std::fabs(ly) - 0.40f, rimAA) * aaMask(std::fabs(lx) - 0.94f, rimAA);
            const float twist = 0.5f + 0.5f * std::sin(lx * 10.5f + ly * 7.5f);
            const float strand = smoothstepf(0.18f, 0.72f, twist);
            return clampf(cordMask * (0.28f + 0.72f * strand) * 0.94f, 0.0f, 1.0f);
        }
        case StampKernel::LaceScallop: {
            // Delicate scalloped decorative lace eyelet ring with smooth AA
            const float rimAA = std::max(aa, 0.036f);
            const float ang = std::atan2(ly, lx);
            const float outerR = 0.66f + 0.24f * std::fabs(std::sin(ang * 4.0f));
            const float outerMask = aaMask(dist - outerR, rimAA);
            const float innerHole = smoothstepf(0.36f - rimAA, 0.42f + rimAA, dist);
            return clampf(outerMask * innerHole * 0.92f, 0.0f, 1.0f);
        }
        case StampKernel::WaterRipple: {
            // Smooth concentric shimmering caustic water ripple rings
            const float wave = 0.5f + 0.5f * std::sin(dist * 17.5f);
            const float crest = smoothstepf(0.32f, 0.84f, wave);
            return clampf(smooth * (0.14f + 0.66f * crest), 0.0f, 1.0f);
        }
        case StampKernel::Round:
        default:
            return smooth;
    }
}

} // namespace atelier
