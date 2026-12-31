#include "atelier_watercolor_sim.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace atelier {

namespace {

constexpr float kWaterThreshold = 0.045f;
constexpr float kMobileEps = 0.0008f;
constexpr float kSettleSnapEps = 0.0022f;

inline float clampF(float v, float lo, float hi) noexcept {
    return v < lo ? lo : (v > hi ? hi : v);
}

inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) noexcept {
    return v < lo ? lo : (v > hi ? hi : v);
}

inline uint8_t toByte(float v) noexcept {
    const float c = clampF(v, 0.0f, 1.0f);
    return static_cast<uint8_t>(c * 255.0f + 0.5f);
}

// ─── Exact 7-band spectral basis & Moore-Penrose pseudoinverse (bit-exact with src/utils/kubelkaMunk.ts) ───
// Bands (nm): 420 (Violet), 465 (Blue), 500 (Cyan), 540 (Green), 580 (Yellow), 620 (Orange), 665 (Red)
// Normalized so B_R + B_G + B_B <= 0.992 on every band and INT * BASIS === I_3 to 1e-6.
constexpr float kBasisR[7] = { 0.012f, 0.017286f, 0.038902f, 0.060243f, 0.353085f, 0.843475f, 0.935481f };
constexpr float kBasisG[7] = { 0.016f, 0.062420f, 0.408471f, 0.755045f, 0.605288f, 0.128355f, 0.038978f };
constexpr float kBasisB[7] = { 0.950f, 0.912294f, 0.544627f, 0.176713f, 0.033627f, 0.020170f, 0.017540f };

constexpr float kIntR[7] = {  0.024680f,  0.015677f, -0.064770f, -0.145529f,  0.076700f,  0.510178f,  0.591477f };
constexpr float kIntG[7] = { -0.196435f, -0.139692f,  0.306935f,  0.754246f,  0.552657f, -0.077192f, -0.195228f };
constexpr float kIntB[7] = {  0.501895f,  0.471672f,  0.199931f, -0.072064f, -0.108496f,  0.000884f,  0.021326f };

constexpr float kKmMinReflectance = 0.014f;
constexpr float kKmMaxReflectance = 0.996f;
constexpr int32_t kLinToSrgbSize = 4096;

struct SrgbLut {
    float toLin[256];
    uint8_t toSrgb[kLinToSrgbSize + 1];
    SrgbLut() {
        for (int i = 0; i < 256; ++i) {
            const float c = static_cast<float>(i) / 255.0f;
            toLin[i] = c <= 0.04045f ? (c / 12.92f) : std::pow((c + 0.055f) / 1.055f, 2.4f);
        }
        for (int i = 0; i <= kLinToSrgbSize; ++i) {
            const float cl = static_cast<float>(i) / static_cast<float>(kLinToSrgbSize);
            const float s = cl <= 0.0031308f ? (cl * 12.92f) : (1.055f * std::pow(cl, 1.0f / 2.4f) - 0.055f);
            toSrgb[i] = toByte(s);
        }
    }
};

const SrgbLut& srgbLut() noexcept {
    static const SrgbLut lut;
    return lut;
}

inline uint8_t linToSrgbByte(float v) noexcept {
    const float cl = clampF(v, 0.0f, 1.0f);
    const int32_t idx = static_cast<int32_t>(cl * static_cast<float>(kLinToSrgbSize) + 0.5f);
    return srgbLut().toSrgb[clampI(idx, 0, kLinToSrgbSize)];
}

inline float reflToKS(float r) noexcept {
    const float rc = clampF(r, kKmMinReflectance, kKmMaxReflectance);
    const float oneMinus = 1.0f - rc;
    return (oneMinus * oneMinus) / (2.0f * rc);
}

inline float ksToRefl(float ks) noexcept {
    const float k = ks < 0.0f ? 0.0f : ks;
    return clampF(1.0f + k - std::sqrt(k * k + 2.0f * k), 0.0f, 1.0f);
}

// Fast deterministic hash & value noise for procedural paper height-fields
inline float hash2D(int32_t x, int32_t y) noexcept {
    uint32_t h = static_cast<uint32_t>(x) * 374761393u + static_cast<uint32_t>(y) * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return static_cast<float>((h ^ (h >> 16)) & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

inline float valueNoise(float x, float y) noexcept {
    const int32_t ix = static_cast<int32_t>(std::floor(x));
    const int32_t iy = static_cast<int32_t>(std::floor(y));
    const float fx = x - static_cast<float>(ix);
    const float fy = y - static_cast<float>(iy);
    const float ux = fx * fx * (3.0f - 2.0f * fx);
    const float uy = fy * fy * (3.0f - 2.0f * fy);
    const float a = hash2D(ix, iy);
    const float b = hash2D(ix + 1, iy);
    const float c = hash2D(ix, iy + 1);
    const float d = hash2D(ix + 1, iy + 1);
    return (a * (1.0f - ux) + b * ux) * (1.0f - uy) + (c * (1.0f - ux) + d * ux) * uy;
}

inline float fbmPaper(float x, float y, int octaves) noexcept {
    float sum = 0.0f;
    float amp = 0.55f;
    float freq = 1.0f;
    float norm = 0.0f;
    for (int i = 0; i < octaves; ++i) {
        sum += valueNoise(x * freq, y * freq) * amp;
        norm += amp;
        freq *= 2.07f;
        amp *= 0.5f;
    }
    return norm > 0.0f ? (sum / norm) : 0.5f;
}

constexpr float   kNbrW[8]  = { 1.0f, 1.0f, 1.0f, 1.0f, 0.68f, 0.68f, 0.68f, 0.68f };

} // namespace

void mixKubelkaMunk7BandRgb(
    uint8_t r1, uint8_t g1, uint8_t b1,
    uint8_t r2, uint8_t g2, uint8_t b2,
    float t,
    uint8_t& outR, uint8_t& outG, uint8_t& outB
) noexcept {
    const float ratio = clampF(t, 0.0f, 1.0f);
    if (ratio <= 0.0001f) {
        outR = r1; outG = g1; outB = b1;
        return;
    }
    if (ratio >= 0.9999f) {
        outR = r2; outG = g2; outB = b2;
        return;
    }

    const auto& lut = srgbLut();
    const float lr1 = lut.toLin[r1];
    const float lg1 = lut.toLin[g1];
    const float lb1 = lut.toLin[b1];
    const float lr2 = lut.toLin[r2];
    const float lg2 = lut.toLin[g2];
    const float lb2 = lut.toLin[b2];

    const float w1 = 1.0f - ratio;
    const float w2 = ratio;

    float mR = 0.0f, mG = 0.0f, mB = 0.0f;
    float e1R = 0.0f, e1G = 0.0f, e1B = 0.0f;
    float e2R = 0.0f, e2G = 0.0f, e2B = 0.0f;

    for (int i = 0; i < 7; ++i) {
        const float bR = kBasisR[i];
        const float bG = kBasisG[i];
        const float bB = kBasisB[i];
        const float iR = kIntR[i];
        const float iG = kIntG[i];
        const float iB = kIntB[i];

        const float s1 = clampF(lr1 * bR + lg1 * bG + lb1 * bB, kKmMinReflectance, kKmMaxReflectance);
        const float s2 = clampF(lr2 * bR + lg2 * bG + lb2 * bB, kKmMinReflectance, kKmMaxReflectance);

        const float ksMix = reflToKS(s1) * w1 + reflToKS(s2) * w2;
        const float rMix = ksToRefl(ksMix);

        mR += rMix * iR;
        mG += rMix * iG;
        mB += rMix * iB;

        e1R += s1 * iR;
        e1G += s1 * iG;
        e1B += s1 * iB;

        e2R += s2 * iR;
        e2G += s2 * iG;
        e2B += s2 * iB;
    }

    // Residual preservation ensures exact endpoints and avoids spectral clipping artifacts
    const float resR = (lr1 - e1R) * w1 + (lr2 - e2R) * w2;
    const float resG = (lg1 - e1G) * w1 + (lg2 - e2G) * w2;
    const float resB = (lb1 - e1B) * w1 + (lb2 - e2B) * w2;

    outR = linToSrgbByte(mR + resR);
    outG = linToSrgbByte(mG + resG);
    outB = linToSrgbByte(mB + resB);
}

uint32_t mixKubelkaMunk7BandArgb(uint32_t argbA, uint32_t argbB, float t) noexcept {
    uint8_t r = 0, g = 0, b = 0;
    mixKubelkaMunk7BandRgb(
        static_cast<uint8_t>((argbA >> 16) & 0xFFu),
        static_cast<uint8_t>((argbA >> 8) & 0xFFu),
        static_cast<uint8_t>(argbA & 0xFFu),
        static_cast<uint8_t>((argbB >> 16) & 0xFFu),
        static_cast<uint8_t>((argbB >> 8) & 0xFFu),
        static_cast<uint8_t>(argbB & 0xFFu),
        t,
        r, g, b
    );
    return 0xFF000000u | (static_cast<uint32_t>(r) << 16) | (static_cast<uint32_t>(g) << 8) | static_cast<uint32_t>(b);
}

// ─── Real-Time Anisotropic Watercolor Fluid Simulation ───

void WatercolorFluidSim::init(int32_t docWidth, int32_t docHeight, int32_t paperPreset) {
    docW_ = std::max(64, docWidth);
    docH_ = std::max(64, docHeight);
    paperPreset_ = paperPreset;

    const float maxSide = static_cast<float>(std::max(docW_, docH_));
    const float scale = std::min(0.45f, 768.0f / std::max(1.0f, maxSide));
    w_ = std::max(32, static_cast<int32_t>(std::round(static_cast<float>(docW_) * scale)));
    h_ = std::max(32, static_cast<int32_t>(std::round(static_cast<float>(docH_) * scale)));
    scaleX_ = static_cast<float>(w_) / static_cast<float>(docW_);
    scaleY_ = static_cast<float>(h_) / static_cast<float>(docH_);

    const std::size_t n = static_cast<std::size_t>(w_) * static_cast<std::size_t>(h_);
    paperHeight_.assign(n, 0.5f);
    basinField_.assign(n, 0.0f);
    microJitter_.assign(n, 0.5f);
    water_.assign(n, 0.0f);
    nextWater_.assign(n, 0.0f);
    edgeProximity_.assign(n, 0.0f);
    edgePin_.assign(n, 0.0f);
    poolAccum_.assign(n, 0.0f);
    mR_.assign(n, 0.0f); mG_.assign(n, 0.0f); mB_.assign(n, 0.0f); mA_.assign(n, 0.0f);
    nR_.assign(n, 0.0f); nG_.assign(n, 0.0f); nB_.assign(n, 0.0f); nA_.assign(n, 0.0f);
    sR_.assign(n, 0.0f); sG_.assign(n, 0.0f); sB_.assign(n, 0.0f); sA_.assign(n, 0.0f);
    overlayRgba_.assign(n * 4u, 0u);

    stepCount_ = 0;
    waterLevelTicks_ = 0;
    hasWater_ = false;
    hasPigment_ = false;
    hasActiveFlow_ = false;
    overlayDirty_ = true;
    actMinX_ = w_; actMinY_ = h_; actMaxX_ = -1; actMaxY_ = -1;
    ++overlayVersion_;

    rebuildPaperHeight();
}

void WatercolorFluidSim::setPaperPreset(int32_t paperPreset) {
    if (paperPreset_ == paperPreset && !paperHeight_.empty()) return;
    paperPreset_ = paperPreset;
    if (w_ > 0 && h_ > 0) rebuildPaperHeight();
}

void WatercolorFluidSim::rebuildPaperHeight() {
    if (w_ <= 0 || h_ <= 0) return;
    switch (paperPreset_) {
        case 0: paperRoughness_ = 0.24f; break; // Smooth (gentle cotton tooth)
        case 1: paperRoughness_ = 0.48f; break; // Sketch
        case 2: paperRoughness_ = 0.38f; break; // HotPress
        case 3: paperRoughness_ = 0.82f; break; // ColdPress
        case 4: paperRoughness_ = 0.98f; break; // RoughTorchon
        case 5: paperRoughness_ = 0.70f; break; // CanvasWeave
        default: paperRoughness_ = 0.74f; break; // LaidCharcoal
    }
    const std::size_t n = static_cast<std::size_t>(w_) * static_cast<std::size_t>(h_);
    if (microJitter_.size() != n) microJitter_.assign(n, 0.5f);
    if (basinField_.size() != n) basinField_.assign(n, 0.0f);

    // Normalize paper height-field frequency to document space so grain physical size stays consistent at higher grid resolution
    const float grainNormX = 0.22f / std::max(0.08f, scaleX_);
    const float grainNormY = 0.22f / std::max(0.08f, scaleY_);
    for (int32_t y = 0; y < h_; ++y) {
        const float fy = static_cast<float>(y) * grainNormY;
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = 0; x < w_; ++x) {
            const float fx = static_cast<float>(x) * grainNormX;
            const std::size_t idx = row + x;
            microJitter_[idx] = valueNoise(fx * 0.55f + 13.7f, fy * 0.55f + 29.3f);
            float hVal = 0.5f;
            switch (paperPreset_) {
                case 0: { // Smooth
                    const float base = fbmPaper(fx * 0.28f, fy * 0.28f, 3);
                    const float fiber = 0.5f * valueNoise(fx * 0.44f + 4.1f, fy * 0.20f + 11.3f)
                                      + 0.5f * valueNoise(fx * 0.21f + 19.7f, fy * 0.42f + 2.9f);
                    hVal = 0.38f + 0.24f * (base * 0.76f + fiber * 0.24f);
                    break;
                }
                case 1: { // Sketch
                    const float base = fbmPaper(fx * 0.28f, fy * 0.28f, 3);
                    const float fiber = valueNoise(fx * 0.48f + 7.2f, fy * 0.22f + 3.1f);
                    hVal = 0.26f + 0.50f * (base * 0.80f + fiber * 0.20f);
                    break;
                }
                case 2: { // HotPress
                    const float base = fbmPaper(fx * 0.34f, fy * 0.34f, 3);
                    const float fiber = 0.5f * valueNoise(fx * 0.52f + 3.7f, fy * 0.26f + 9.4f)
                                      + 0.5f * valueNoise(fx * 0.25f + 15.1f, fy * 0.50f + 5.2f);
                    hVal = 0.32f + 0.38f * (base * 0.78f + fiber * 0.22f);
                    break;
                }
                case 3: { // ColdPress (classic anisotropic cotton rag grain)
                    const float base = fbmPaper(fx * 0.21f, fy * 0.21f, 4);
                    const float fA = valueNoise(fx * 0.35f + 4.1f, fy * 0.16f + 11.3f);
                    const float fB = valueNoise(fx * 0.17f + 19.7f, fy * 0.34f + 2.9f);
                    hVal = 0.12f + 0.82f * (base * 0.76f + (fA * 0.52f + fB * 0.48f) * 0.24f);
                    break;
                }
                case 4: { // RoughTorchon (deep dramatic valleys for granulation & pooling)
                    const float base = fbmPaper(fx * 0.15f, fy * 0.15f, 4);
                    const float fA = valueNoise(fx * 0.27f + 8.3f, fy * 0.13f + 5.7f);
                    const float fB = valueNoise(fx * 0.14f + 13.9f, fy * 0.26f + 17.1f);
                    const float mixed = base * 0.78f + (fA * 0.5f + fB * 0.5f) * 0.22f;
                    hVal = 0.05f + 0.92f * std::pow(clampF(mixed, 0.0f, 1.0f), 1.12f);
                    break;
                }
                case 5: { // CanvasWeave
                    const float wx = 0.5f + 0.5f * std::cos(fx * 1.25f);
                    const float wy = 0.5f + 0.5f * std::cos(fy * 1.25f);
                    hVal = 0.18f + 0.54f * (wx * wy) + 0.24f * fbmPaper(fx * 0.28f, fy * 0.28f, 3);
                    break;
                }
                case 6: { // LaidCharcoal (horizontal chain lines)
                    const float rib = 0.5f + 0.5f * std::sin(fy * 1.30f);
                    hVal = 0.16f + 0.46f * rib + 0.34f * fbmPaper(fx * 0.24f, fy * 0.24f, 3);
                    break;
                }
                default:
                    hVal = 0.16f + 0.74f * fbmPaper(fx * 0.21f, fy * 0.21f, 3);
                    break;
            }
            paperHeight_[idx] = clampF(hVal, 0.02f, 0.98f);
        }
    }

    // Precompute local micro-basin concavity field (8-neighbor Laplacian depression + valley depth)
    // Used in stepOnce() and evalOpticalPigment() for O(1) hydraulic pigment pooling & flocculation
    const float basinScale = 0.54f + paperRoughness_ * 0.46f;
    for (int32_t y = 0; y < h_; ++y) {
        const int32_t ym = y > 0 ? y - 1 : 0;
        const int32_t yp = y + 1 < h_ ? y + 1 : h_ - 1;
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        const std::size_t rowM = static_cast<std::size_t>(ym) * w_;
        const std::size_t rowP = static_cast<std::size_t>(yp) * w_;
        for (int32_t x = 0; x < w_; ++x) {
            const int32_t xm = x > 0 ? x - 1 : 0;
            const int32_t xp = x + 1 < w_ ? x + 1 : w_ - 1;
            const float hi = paperHeight_[row + x];
            const float avgNbrH =
                (paperHeight_[row + xm] +
                 paperHeight_[row + xp] +
                 paperHeight_[rowM + x] +
                 paperHeight_[rowP + x] +
                 (paperHeight_[rowM + xm] + paperHeight_[rowM + xp] +
                  paperHeight_[rowP + xm] + paperHeight_[rowP + xp]) * 0.70f) *
                (1.0f / 6.80f);
            const float concavity = clampF((avgNbrH - hi) * 4.2f, 0.0f, 1.0f);
            const float valley = 1.0f - hi;
            basinField_[row + x] = clampF((concavity * 0.62f + valley * valley * 0.38f) * basinScale, 0.0f, 1.0f);
        }
    }
}

void WatercolorFluidSim::expandActiveBounds(int32_t x0, int32_t y0, int32_t x1, int32_t y1) noexcept {
    x0 = clampI(x0, 0, w_ - 1);
    y0 = clampI(y0, 0, h_ - 1);
    x1 = clampI(x1, 0, w_ - 1);
    y1 = clampI(y1, 0, h_ - 1);
    if (actMaxX_ < actMinX_) {
        actMinX_ = x0; actMinY_ = y0; actMaxX_ = x1; actMaxY_ = y1;
    } else {
        if (x0 < actMinX_) actMinX_ = x0;
        if (y0 < actMinY_) actMinY_ = y0;
        if (x1 > actMaxX_) actMaxX_ = x1;
        if (y1 > actMaxY_) actMaxY_ = y1;
    }
}

void WatercolorFluidSim::depositWaterDab(float docX, float docY, float docRadius, float amount, float feather) {
    if (w_ <= 0 || h_ <= 0 || amount <= 0.001f) return;
    const float gx = docX * scaleX_;
    const float gy = docY * scaleY_;
    const float gr = std::max(1.6f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.0f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.0f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.0f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.0f)), 0, h_ - 1);
    const float invR = 1.0f / gr;
    const float fStart = clampF(1.0f - feather, 0.1f, 0.9f);

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f) continue;

            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float ph = paperHeight_[idx];
            // Paper valleys absorb water slightly further than high peaks
            const float organicD = clampF(d + (ph - 0.5f) * 0.14f, 0.0f, 1.0f);
            if (organicD >= 1.0f) continue;

            float falloff = 1.0f;
            if (organicD > fStart) {
                const float t = (organicD - fStart) / std::max(0.05f, 1.0f - fStart);
                falloff = 1.0f - t * t * (3.0f - 2.0f * t);
            }
            const float wAdd = amount * falloff * (0.88f + 0.24f * (1.0f - ph));
            water_[idx] = clampF(water_[idx] + wAdd, 0.0f, 1.0f);

            // Clear Water reactivation: re-wetting settled watercolor wakes pigment back into mobile flow
            // and softens previously pinned coffee-ring rims for organic backrun blooms!
            if (sA_[idx] > 0.004f && water_[idx] > kWaterThreshold) {
                const float react = clampF(0.34f * falloff * amount, 0.0f, 0.55f);
                const float dR = sR_[idx] * react;
                const float dG = sG_[idx] * react;
                const float dB = sB_[idx] * react;
                const float dA = sA_[idx] * react;
                sR_[idx] -= dR; sG_[idx] -= dG; sB_[idx] -= dB; sA_[idx] -= dA;
                mR_[idx] += dR; mG_[idx] += dG; mB_[idx] += dB; mA_[idx] += dA;
                edgePin_[idx] *= (1.0f - react * 0.65f);
                poolAccum_[idx] *= (1.0f - react * 0.45f);
                hasActiveFlow_ = true;
            }
        }
    }

    expandActiveBounds(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
    waterLevelTicks_ = std::max(waterLevelTicks_, 16);
    hasWater_ = true;
    hasActiveFlow_ = true;
    overlayDirty_ = true;
    ++overlayVersion_;
}

void WatercolorFluidSim::wetAll(float amount) {
    if (w_ <= 0 || h_ <= 0) return;
    const float amt = clampF(amount, 0.12f, 1.0f);
    const std::size_t n = water_.size();
    for (std::size_t i = 0; i < n; ++i) {
        const float ph = paperHeight_[i];
        const float target = clampF(amt * (0.85f + 0.28f * (1.0f - ph)), 0.0f, 1.0f);
        if (target > water_[i]) water_[i] = target;
        if (sA_[i] > 0.004f) {
            const float react = 0.25f * amt;
            mR_[i] += sR_[i] * react; mG_[i] += sG_[i] * react; mB_[i] += sB_[i] * react; mA_[i] += sA_[i] * react;
            sR_[i] *= (1.0f - react); sG_[i] *= (1.0f - react); sB_[i] *= (1.0f - react); sA_[i] *= (1.0f - react);
            edgePin_[i] *= (1.0f - react * 0.55f);
            poolAccum_[i] *= (1.0f - react * 0.35f);
        }
    }
    actMinX_ = 0; actMinY_ = 0; actMaxX_ = w_ - 1; actMaxY_ = h_ - 1;
    waterLevelTicks_ = std::max(waterLevelTicks_, 12);
    hasWater_ = true;
    hasActiveFlow_ = true;
    overlayDirty_ = true;
    ++overlayVersion_;
}

void WatercolorFluidSim::injectPigmentDab(
    float docX, float docY, float docRadius,
    uint8_t r, uint8_t g, uint8_t b,
    float alpha, float wetness
) {
    if (w_ <= 0 || h_ <= 0 || alpha <= 0.001f) return;
    const float gx = docX * scaleX_;
    const float gy = docY * scaleY_;
    const float gr = std::max(1.35f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.5f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.5f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.5f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.5f)), 0, h_ - 1);
    const float invR = 1.0f / gr;
    const float aaBand = clampF(1.15f * invR, 0.08f, 0.48f);

    const float rf = static_cast<float>(r) * (1.0f / 255.0f);
    const float gf = static_cast<float>(g) * (1.0f / 255.0f);
    const float bf = static_cast<float>(b) * (1.0f / 255.0f);
    const float wetAdd = clampF(wetness, 0.15f, 1.0f);

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f + aaBand * 0.5f) continue;

            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float ph = paperHeight_[idx];
            const float basin = basinField_[idx];
            const float organicD = clampF(d + (ph - 0.5f) * 0.10f, 0.0f, 1.0f + aaBand);
            if (organicD >= 1.0f) continue;

            // C1 smoothstep radial profile with sub-cell anti-aliased outer feather (prevents grid staircasing on thin strokes)
            const float edgeT = clampF((organicD - (1.0f - aaBand)) / std::max(0.05f, aaBand), 0.0f, 1.0f);
            const float edgeAA = 1.0f - edgeT * edgeT * (3.0f - 2.0f * edgeT);
            const float bodyProfile = 1.0f - organicD * organicD * (0.65f + 0.35f * organicD);
            const float soft = bodyProfile * edgeAA;
            // Gentle broad capillary rim profile inside stroke perimeter + paper-basin pooling affinity
            const float rim = 1.0f + 0.24f * std::exp(-std::pow((organicD - 0.72f) / 0.24f, 2.0f));
            const float valleyBoost = 0.80f + 0.26f * (1.0f - ph) + 0.20f * basin;
            const float depA = clampF(alpha * soft * rim * valleyBoost * 0.52f, 0.0f, 0.74f);
            if (depA <= 0.001f) continue;

            const float existingWater = water_[idx];
            const bool isWetOnWet = existingWater > kWaterThreshold;

            // Watercolor carries its own water vehicle onto the paper
            const float nextW = clampF(existingWater + wetAdd * soft * 0.56f, 0.0f, 1.0f);
            water_[idx] = nextW;

            if (isWetOnWet || nextW > kWaterThreshold) {
                // Wet-on-Wet / Wet-on-Dry fluid deposit: blend with suspended mobile pigment via 7-band KM!
                const float curA = mA_[idx];
                if (curA > 0.01f) {
                    const uint8_t curR = toByte(mR_[idx] / curA);
                    const uint8_t curG = toByte(mG_[idx] / curA);
                    const uint8_t curB = toByte(mB_[idx] / curA);
                    uint8_t mixR = r, mixG = g, mixB = b;
                    const float mixRatio = clampF(depA / (curA + depA), 0.0f, 1.0f);
                    mixKubelkaMunk7BandRgb(curR, curG, curB, r, g, b, mixRatio, mixR, mixG, mixB);
                    const float totalA = std::min(3.5f, curA + depA);
                    mR_[idx] = (static_cast<float>(mixR) * (1.0f / 255.0f)) * totalA;
                    mG_[idx] = (static_cast<float>(mixG) * (1.0f / 255.0f)) * totalA;
                    mB_[idx] = (static_cast<float>(mixB) * (1.0f / 255.0f)) * totalA;
                    mA_[idx] = totalA;
                } else {
                    mR_[idx] += rf * depA;
                    mG_[idx] += gf * depA;
                    mB_[idx] += bf * depA;
                    mA_[idx] += depA;
                }
                if (!isWetOnWet && organicD > 0.68f) {
                    edgePin_[idx] = std::min(1.5f, edgePin_[idx] + depA * (organicD - 0.64f) * 0.55f);
                }
            } else {
                // Dry glaze settles directly into paper valleys & basins
                sR_[idx] += rf * depA;
                sG_[idx] += gf * depA;
                sB_[idx] += bf * depA;
                sA_[idx] = std::min(3.5f, sA_[idx] + depA);
                if (basin > 0.24f) {
                    poolAccum_[idx] = std::min(1.5f, poolAccum_[idx] + depA * basin);
                }
            }
        }
    }

    expandActiveBounds(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
    waterLevelTicks_ = std::max(waterLevelTicks_, 12);
    hasWater_ = true;
    hasPigment_ = true;
    hasActiveFlow_ = true;
    overlayDirty_ = true;
    ++overlayVersion_;
}

void WatercolorFluidSim::liftPigmentDab(float docX, float docY, float docRadius, float strength) {
    if (w_ <= 0 || h_ <= 0 || strength <= 0.001f) return;
    const float gx = docX * scaleX_;
    const float gy = docY * scaleY_;
    const float gr = std::max(1.5f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.0f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.0f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.0f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.0f)), 0, h_ - 1);
    const float invR = 1.0f / gr;

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f) continue;

            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float ph = paperHeight_[idx];
            const float soft = (1.0f - d * d);
            // Paper peaks release pigment faster than deep valleys (authentic watercolor lifting)
            const float peakFactor = 0.58f + 0.68f * ph;
            const float keepMobile = clampF(1.0f - strength * soft * peakFactor * 0.72f, 0.08f, 1.0f);
            const float keepSettled = clampF(1.0f - strength * soft * peakFactor * 0.48f, 0.16f, 1.0f);

            mR_[idx] *= keepMobile; mG_[idx] *= keepMobile; mB_[idx] *= keepMobile; mA_[idx] *= keepMobile;
            sR_[idx] *= keepSettled; sG_[idx] *= keepSettled; sB_[idx] *= keepSettled; sA_[idx] *= keepSettled;
            edgePin_[idx] *= keepMobile * 0.85f;
            poolAccum_[idx] *= keepSettled;
            // Leave gentle dampness so remaining edge pigment feathers softly into the lifted highlight
            const float curW = water_[idx];
            water_[idx] = clampF(curW + strength * soft * 0.20f * (1.0f - curW * 0.5f), 0.0f, 0.82f);
        }
    }

    expandActiveBounds(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
    hasWater_ = true;
    overlayDirty_ = true;
    ++overlayVersion_;
}

void WatercolorFluidSim::eraseDab(float docX, float docY, float docRadius, float opacity) {
    if (w_ <= 0 || h_ <= 0 || opacity <= 0.001f || (!hasWater_ && !hasPigment_)) return;
    const float gx = docX * scaleX_;
    const float gy = docY * scaleY_;
    const float gr = std::max(1.5f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.0f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.0f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.0f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.0f)), 0, h_ - 1);
    const float invR = 1.0f / gr;
    const float eff = clampF(opacity, 0.05f, 1.0f);

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f) continue;
            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float soft = 1.0f - d * d;
            const float keep = clampF(1.0f - eff * soft, 0.0f, 1.0f);
            mR_[idx] *= keep; mG_[idx] *= keep; mB_[idx] *= keep; mA_[idx] *= keep;
            sR_[idx] *= keep; sG_[idx] *= keep; sB_[idx] *= keep; sA_[idx] *= keep;
            edgePin_[idx] *= keep;
            poolAccum_[idx] *= keep;
            water_[idx] *= keep;
        }
    }
    overlayDirty_ = true;
    ++overlayVersion_;
}

void WatercolorFluidSim::reactivateWetPigmentDab(float docX, float docY, float docRadius, float strength) {
    if (w_ <= 0 || h_ <= 0 || strength <= 0.001f) return;
    const float gx = docX * scaleX_;
    const float gy = docY * scaleY_;
    const float gr = std::max(1.5f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.0f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.0f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.0f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.0f)), 0, h_ - 1);
    const float invR = 1.0f / gr;
    bool wokeAny = false;

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f) continue;
            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            if (sA_[idx] <= 0.002f) continue;
            const float soft = 1.0f - d * d;
            const float wakeFrac = clampF(strength * soft * 0.54f, 0.0f, 0.68f);
            const float wR = sR_[idx] * wakeFrac;
            const float wG = sG_[idx] * wakeFrac;
            const float wB = sB_[idx] * wakeFrac;
            const float wA = sA_[idx] * wakeFrac;
            sR_[idx] -= wR; sG_[idx] -= wG; sB_[idx] -= wB; sA_[idx] -= wA;
            mR_[idx] += wR; mG_[idx] += wG; mB_[idx] += wB; mA_[idx] += wA;
            edgePin_[idx] *= std::max(0.20f, 1.0f - wakeFrac * 0.85f);
            poolAccum_[idx] *= std::max(0.35f, 1.0f - wakeFrac * 0.60f);
            wokeAny = true;
        }
    }
    if (wokeAny) {
        expandActiveBounds(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
        hasActiveFlow_ = true;
        overlayDirty_ = true;
        ++overlayVersion_;
    }
}

bool WatercolorFluidSim::step(int32_t substeps) {
    if (paused_ || !hasActiveFlow_ || w_ <= 0 || h_ <= 0 || actMaxX_ < actMinX_) return false;
    const int32_t nSteps = clampI(substeps, 1, 6);
    bool didStep = false;
    for (int32_t s = 0; s < nSteps; ++s) {
        if (!hasActiveFlow_) break;
        stepOnce();
        didStep = true;
    }
    if (didStep) {
        overlayDirty_ = true;
        ++overlayVersion_;
    }
    return didStep;
}

void WatercolorFluidSim::stepOnce() {
    const int32_t x0 = clampI(actMinX_, 1, w_ - 2);
    const int32_t y0 = clampI(actMinY_, 1, h_ - 2);
    const int32_t x1 = clampI(actMaxX_, 1, w_ - 2);
    const int32_t y1 = clampI(actMaxY_, 1, h_ - 2);

    // 1-cell pigment scatter margin & 3-cell extended margin for multi-ring dry-edge capillary suction
    const int32_t px0 = std::max(0, x0 - 1);
    const int32_t py0 = std::max(0, y0 - 1);
    const int32_t px1 = std::min(w_ - 1, x1 + 1);
    const int32_t py1 = std::min(h_ - 1, y1 + 1);

    const int32_t ex0 = std::max(1, x0 - 3);
    const int32_t ey0 = std::max(1, y0 - 3);
    const int32_t ex1 = std::min(w_ - 2, x1 + 3);
    const int32_t ey1 = std::min(h_ - 2, y1 + 3);

    // Clear pigment ping-pong accumulators inside scatter window (strict mass conservation)
    for (int32_t y = py0; y <= py1; ++y) {
        const std::size_t rowOff = static_cast<std::size_t>(y) * w_ + static_cast<std::size_t>(px0);
        const std::size_t rowLen = static_cast<std::size_t>(px1 - px0 + 1);
        std::memset(nR_.data() + rowOff, 0, rowLen * sizeof(float));
        std::memset(nG_.data() + rowOff, 0, rowLen * sizeof(float));
        std::memset(nB_.data() + rowOff, 0, rowLen * sizeof(float));
        std::memset(nA_.data() + rowOff, 0, rowLen * sizeof(float));
    }

    // Clear dry-edge proximity buffer inside extended window + 1-cell border
    const int32_t epX0 = std::max(0, ex0 - 1);
    const int32_t epY0 = std::max(0, ey0 - 1);
    const int32_t epX1 = std::min(w_ - 1, ex1 + 1);
    const int32_t epY1 = std::min(h_ - 1, ey1 + 1);
    for (int32_t y = epY0; y <= epY1; ++y) {
        const std::size_t rowOff = static_cast<std::size_t>(y) * w_ + static_cast<std::size_t>(epX0);
        const std::size_t rowLen = static_cast<std::size_t>(epX1 - epX0 + 1);
        std::memset(edgeProximity_.data() + rowOff, 0, rowLen * sizeof(float));
    }

    // 0a. Dry-edge shoreline detection + strict-barrier hydraulic water-film leveling
    const float waterHeadScale = 0.28f * paperRoughness_;
    for (int32_t y = ey0; y <= ey1; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = ex0; x <= ex1; ++x) {
            const std::size_t i = row + x;
            const float wi = water_[i];
            if (wi <= kWaterThreshold) {
                nextWater_[i] = wi;
                continue;
            }

            const float wL = water_[i - 1];
            const float wR = water_[i + 1];
            const float wU = water_[i - w_];
            const float wD = water_[i + w_];
            const float wUL = water_[i - w_ - 1];
            const float wUR = water_[i - w_ + 1];
            const float wDL = water_[i + w_ - 1];
            const float wDR = water_[i + w_ + 1];

            // Weighted dry 8-neighbor exposure: convex corners & peninsulas evaporate fastest (Deegan coffee-ring)
            float dryScore = 0.0f;
            if (wL <= kWaterThreshold) dryScore += 1.0f;
            if (wR <= kWaterThreshold) dryScore += 1.0f;
            if (wU <= kWaterThreshold) dryScore += 1.0f;
            if (wD <= kWaterThreshold) dryScore += 1.0f;
            if (wUL <= kWaterThreshold) dryScore += 0.65f;
            if (wUR <= kWaterThreshold) dryScore += 0.65f;
            if (wDL <= kWaterThreshold) dryScore += 0.65f;
            if (wDR <= kWaterThreshold) dryScore += 0.65f;

            const float minCardW = std::min(std::min(wL, wR), std::min(wU, wD));
            if (dryScore > 0.0f) {
                const float dryFrac = dryScore * 0.151515f; // 1 / 6.6
                edgeProximity_[i] = clampF(0.56f + dryFrac * 0.44f, 0.56f, 1.0f);
            } else if (wi - minCardW > 0.12f) {
                // Wet-into-damp meniscus front (drives organic backrun/cauliflower ridges)
                edgeProximity_[i] = clampF((wi - minCardW) * 0.78f, 0.14f, 0.48f);
            }

            // Hydraulic water leveling strictly within wet cells (NEVER crosses dry-paper barrier)
            const float headI = paperHeight_[i] * waterHeadScale + wi * 0.85f;
            float wFlux = 0.0f;
            if (wL > kWaterThreshold) wFlux += (paperHeight_[i - 1] * waterHeadScale + wL * 0.85f) - headI;
            if (wR > kWaterThreshold) wFlux += (paperHeight_[i + 1] * waterHeadScale + wR * 0.85f) - headI;
            if (wU > kWaterThreshold) wFlux += (paperHeight_[i - w_] * waterHeadScale + wU * 0.85f) - headI;
            if (wD > kWaterThreshold) wFlux += (paperHeight_[i + w_] * waterHeadScale + wD * 0.85f) - headI;

            float nextW = wi + wFlux * 0.036f;
            // Gentle evaporative rim thinning at active painted shorelines sustains outward capillary outflow
            // Floored above kWaterThreshold so pre-wetted puddles stay usable until the artist taps Dry
            if (dryScore > 0.0f && mA_[i] > kMobileEps) {
                const float evap = 0.0024f * (0.5f + dryScore * 0.151515f);
                nextW = std::max(kWaterThreshold + 0.055f, nextW - evap);
            }
            nextWater_[i] = clampF(nextW, kWaterThreshold + 0.012f, 1.0f);
        }
    }

    for (int32_t y = ey0; y <= ey1; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = ex0; x <= ex1; ++x) {
            const std::size_t i = row + x;
            if (water_[i] > kWaterThreshold) {
                water_[i] = nextWater_[i];
            }
        }
    }

    // 0b. Fast-sweeping multi-ring inward propagation of dry-edge proximity (forward + backward chamfer)
    // Creates a smooth 3–5 cell outward capillary suction gradient inside every wet wash
    for (int32_t y = ey0; y <= ey1; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = ex0; x <= ex1; ++x) {
            const std::size_t i = row + x;
            if (water_[i] <= kWaterThreshold) continue;
            float cur = edgeProximity_[i];
            const float c1 = edgeProximity_[i - 1] * 0.68f;
            const float c2 = edgeProximity_[i - w_] * 0.68f;
            const float c3 = edgeProximity_[i - w_ - 1] * 0.54f;
            const float c4 = edgeProximity_[i - w_ + 1] * 0.54f;
            if (c1 > cur) cur = c1;
            if (c2 > cur) cur = c2;
            if (c3 > cur) cur = c3;
            if (c4 > cur) cur = c4;
            edgeProximity_[i] = cur;
        }
    }
    for (int32_t y = ey1; y >= ey0; --y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = ex1; x >= ex0; --x) {
            const std::size_t i = row + x;
            if (water_[i] <= kWaterThreshold) continue;
            float cur = edgeProximity_[i];
            const float c1 = edgeProximity_[i + 1] * 0.68f;
            const float c2 = edgeProximity_[i + w_] * 0.68f;
            const float c3 = edgeProximity_[i + w_ + 1] * 0.54f;
            const float c4 = edgeProximity_[i + w_ - 1] * 0.54f;
            if (c1 > cur) cur = c1;
            if (c2 > cur) cur = c2;
            if (c3 > cur) cur = c3;
            if (c4 > cur) cur = c4;
            edgeProximity_[i] = cur;
        }
    }

    ++stepCount_;
    const float stepPhase = static_cast<float>(stepCount_ & 7u) * 0.125f;
    const float headElevScale = 0.58f + paperRoughness_ * 0.48f;

    const int32_t nbrOffsets[8] = { -1, 1, -w_, w_, -w_ - 1, -w_ + 1, w_ - 1, w_ + 1 };
    float cArr[8];

    // 1. Coupled hydraulic-basin pooling + dry-edge capillary advection + backrun surge pass
    for (int32_t y = y0; y <= y1; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = x0; x <= x1; ++x) {
            const std::size_t i = row + x;
            const float ma = mA_[i];
            if (ma <= kMobileEps) continue;

            const float wi = water_[i];
            const float mr = mR_[i];
            const float mg = mG_[i];
            const float mb = mB_[i];

            if (wi <= kWaterThreshold) {
                sR_[i] += mr;
                sG_[i] += mg;
                sB_[i] += mb;
                sA_[i] += ma;
                edgePin_[i] = std::min(1.5f, edgePin_[i] + ma * 0.90f);
                continue;
            }

            const float hi = paperHeight_[i];
            const float basinI = basinField_[i];
            const float epI = edgeProximity_[i];
            const float headI = hi * headElevScale + wi * 0.46f;

            // Contact-line pinning: pigment anchored on the drying shoreline resists washing back inland
            const float edgeRetention = epI >= 0.56f ? clampF(1.0f - (epI - 0.52f) * 1.18f, 0.26f, 0.92f) : 1.0f;

            float sumC = 0.0f;
            for (int k = 0; k < 8; ++k) {
                const std::size_t j = static_cast<std::size_t>(static_cast<int32_t>(i) + nbrOffsets[k]);
                const float wj = water_[j];
                // Hard dry-paper barrier: pigment NEVER leaves the damp water film!
                if (wj <= kWaterThreshold) {
                    cArr[k] = 0.0f;
                    continue;
                }

                const float wetConduct = wj > 0.72f ? 1.0f : clampF((wj - kWaterThreshold) * 1.52f, 0.06f, 1.0f);

                // A. Hydraulic head & micro-basin pooling pull: pigment glides downhill into concave paper troughs
                const float hj = paperHeight_[j];
                const float basinJ = basinField_[j];
                const float headJ = hj * headElevScale + wj * 0.46f;
                const float dHead = headI - headJ;
                float basinPull =
                    0.30f +
                    basinJ * (0.76f + paperRoughness_ * 0.68f) +
                    (1.0f - hj) * 0.26f +
                    (dHead > 0.0f ? dHead * (0.98f + paperRoughness_ * 0.68f) : dHead * 0.26f);
                // Basin retention: pigment pooled inside a deep paper trough stays pooled rather than climbing out
                if (basinI > basinJ + 0.12f) {
                    basinPull *= clampF(1.0f - (basinI - basinJ) * 0.52f, 0.42f, 1.0f);
                }

                // B. Multi-ring dry-edge capillary suction (coffee-ring evaporative outflow)
                const float epJ = edgeProximity_[j];
                const float dEp = epJ - epI;
                float capillaryPull = 1.0f;
                if (dEp > 0.012f) {
                    const float thinRimBoost = 1.0f + (1.0f - std::min(wj, 0.68f)) * 1.35f;
                    capillaryPull = 1.0f + dEp * (1.85f * thinRimBoost);
                    if (epJ >= 0.56f && epI < 0.56f) {
                        capillaryPull *= 1.36f;
                    }
                } else if (dEp < -0.045f) {
                    capillaryPull = clampF(1.0f + dEp * 1.22f, 0.32f, 1.0f);
                }

                // C. Wet-into-damp hydraulic backrun ("cauliflower") surge when fresh water pushes into drier wash
                const float dW = wi - wj;
                const float backrunBoost = dW > 0.09f ? (1.0f + clampF((dW - 0.09f) * 2.55f, 0.0f, 1.48f)) : 1.0f;

                // D. Subtle organic cellulose fiber jitter so rims & pools feather organically
                const float mj = microJitter_[j] + stepPhase;
                const float jitter = 0.74f + 0.52f * (mj - std::floor(mj));

                // E. Concentration gradient with counter-gradient capillary/basin pooling support
                const float diffA = ma - mA_[j];
                const float uphillFloor = (dEp > 0.035f || basinJ > basinI + 0.14f) ? 0.36f : 0.16f;
                const float gradFactor = diffA > 0.0f ? (0.25f + 0.94f * diffA) : uphillFloor;

                const float c =
                    kNbrW[k] *
                    wetConduct *
                    std::max(0.06f, basinPull) *
                    capillaryPull *
                    backrunBoost *
                    jitter *
                    gradFactor;
                cArr[k] = c;
                sumC += c;
            }

            if (sumC > 1e-5f) {
                const float maxOut = clampF((0.17f + wi * 0.31f) * edgeRetention, 0.08f, 0.47f);
                const float totalOut = std::min(maxOut, sumC * 0.088f);
                const float scaleOut = totalOut / sumC;
                const float keep = 1.0f - totalOut;

                nR_[i] += mr * keep;
                nG_[i] += mg * keep;
                nB_[i] += mb * keep;
                nA_[i] += ma * keep;

                for (int k = 0; k < 8; ++k) {
                    const float ck = cArr[k];
                    if (ck <= 0.0f) continue;
                    const float f = ck * scaleOut;
                    const std::size_t j = static_cast<std::size_t>(static_cast<int32_t>(i) + nbrOffsets[k]);
                    nR_[j] += mr * f;
                    nG_[j] += mg * f;
                    nB_[j] += mb * f;
                    nA_[j] += ma * f;
                }
            } else {
                nR_[i] += mr;
                nG_[i] += mg;
                nB_[i] += mb;
                nA_[i] += ma;
            }
        }
    }

    // 2. Write back + basin-pooling flocculation settling + dry-edge rim pinning + active bounds tightening
    int32_t newMinX = w_, newMinY = h_, newMaxX = -1, newMaxY = -1;
    bool anyMobile = false;

    const int32_t bx0 = std::max(1, px0);
    const int32_t by0 = std::max(1, py0);
    const int32_t bx1 = std::min(w_ - 2, px1);
    const int32_t by1 = std::min(h_ - 2, py1);

    for (int32_t y = by0; y <= by1; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = bx0; x <= bx1; ++x) {
            const std::size_t i = row + x;
            const float na = nA_[i];
            if (na <= 1e-6f) {
                mR_[i] = 0.0f; mG_[i] = 0.0f; mB_[i] = 0.0f; mA_[i] = 0.0f;
                continue;
            }

            const float nr = nR_[i];
            const float ng = nG_[i];
            const float nb = nB_[i];
            const float wi = water_[i];
            const float epI = edgeProximity_[i];
            const float basinI = basinField_[i];
            const float valleyDepth = 1.0f - paperHeight_[i];

            // Contact-line pinning scales continuously with dry-edge exposure (convex corners pin fastest)
            float edgeDryBoost = 0.0f;
            if (epI >= 0.56f) {
                const float cornerFactor = (epI - 0.56f) * 2.2727f; // 0..1
                edgeDryBoost = 0.044f + cornerFactor * 0.072f;
            } else if (wi < 0.24f) {
                edgeDryBoost = 0.024f;
            }

            // Basin pooling & concentration-driven flocculation inside concave troughs
            const float basinSettle =
                basinI * (0.024f + paperRoughness_ * 0.028f) + std::min(na, 0.85f) * basinI * 0.020f;
            const float valleySettle = valleyDepth * 0.015f * paperRoughness_;

            const float settleRate =
                na < kSettleSnapEps
                    ? 1.0f
                    : clampF(0.010f + valleySettle + basinSettle + edgeDryBoost, 0.010f, 0.22f);

            const float srAdd = nr * settleRate;
            const float sgAdd = ng * settleRate;
            const float sbAdd = nb * settleRate;
            const float saAdd = na * settleRate;

            sR_[i] += srAdd;
            sG_[i] += sgAdd;
            sB_[i] += sbAdd;
            sA_[i] += saAdd;

            // Record physically advected coffee-ring / backrun rim pinning & basin pooling deposits
            if (epI >= 0.54f) {
                const float pinStrength = 0.72f + (epI - 0.54f) * 1.55f;
                edgePin_[i] = std::min(1.5f, edgePin_[i] + saAdd * pinStrength * 1.75f);
            } else if (epI >= 0.20f && wi < 0.38f) {
                edgePin_[i] = std::min(1.5f, edgePin_[i] + saAdd * epI * 0.95f);
            }
            if (basinI > 0.24f) {
                poolAccum_[i] = std::min(1.5f, poolAccum_[i] + saAdd * (basinI - 0.20f) * 1.45f);
            }

            const float rem = 1.0f - settleRate;
            const float remA = na * rem;
            if (remA > kMobileEps) {
                mR_[i] = nr * rem;
                mG_[i] = ng * rem;
                mB_[i] = nb * rem;
                mA_[i] = remA;
                anyMobile = true;
                if (x < newMinX) newMinX = x;
                if (y < newMinY) newMinY = y;
                if (x > newMaxX) newMaxX = x;
                if (y > newMaxY) newMaxY = y;
            } else {
                // Snap residual tail directly into settled paper pigment for clean convergence
                sR_[i] += nr * rem;
                sG_[i] += ng * rem;
                sB_[i] += nb * rem;
                sA_[i] += remA;
                if (epI >= 0.54f) {
                    edgePin_[i] = std::min(1.5f, edgePin_[i] + remA * 1.25f);
                }
                if (basinI > 0.24f) {
                    poolAccum_[i] = std::min(1.5f, poolAccum_[i] + remA * (basinI - 0.20f));
                }
                mR_[i] = 0.0f; mG_[i] = 0.0f; mB_[i] = 0.0f; mA_[i] = 0.0f;
            }
        }
    }

    if (waterLevelTicks_ > 0) --waterLevelTicks_;

    if (anyMobile) {
        hasPigment_ = true;
        actMinX_ = newMinX;
        actMinY_ = newMinY;
        actMaxX_ = newMaxX;
        actMaxY_ = newMaxY;
        hasActiveFlow_ = true;
    } else if (waterLevelTicks_ > 0 && hasWater_) {
        hasActiveFlow_ = true;
    } else {
        hasActiveFlow_ = false;
        actMinX_ = w_; actMinY_ = h_; actMaxX_ = -1; actMaxY_ = -1;
    }
}

bool WatercolorFluidSim::evalOpticalPigment(
    int32_t x, int32_t y,
    float& outPremulR, float& outPremulG, float& outPremulB, float& outA
) const noexcept {
    const std::size_t i = static_cast<std::size_t>(y) * w_ + x;
    const float rawA = mA_[i] + sA_[i];
    if (rawA <= 0.0018f) {
        outPremulR = outPremulG = outPremulB = outA = 0.0f;
        return false;
    }

    const float invA = 1.0f / rawA;
    float r = clampF((mR_[i] + sR_[i]) * invA, 0.0f, 1.0f);
    float g = clampF((mG_[i] + sG_[i]) * invA, 0.0f, 1.0f);
    float b = clampF((mB_[i] + sB_[i]) * invA, 0.0f, 1.0f);

    // Smooth continuous meniscus & pigment-edge rim (avoids hard 1-cell staircase rings)
    float liveFringe = 0.0f;
    if (x > 0 && x + 1 < w_ && y > 0 && y + 1 < h_) {
        const float wi = water_[i];
        const float avgNbrW = 0.25f * (water_[i - 1] + water_[i + 1] + water_[i - w_] + water_[i + w_]);
        if (wi > kWaterThreshold && avgNbrW < wi) {
            const float dryProx = clampF(1.0f - (avgNbrW - kWaterThreshold) * 3.2f, 0.0f, 1.0f);
            liveFringe = clampF((wi - avgNbrW) * 0.52f * dryProx, 0.0f, 0.24f);
        }
        const float avgNbrA = 0.25f * (
            (mA_[i - 1] + sA_[i - 1]) + (mA_[i + 1] + sA_[i + 1]) +
            (mA_[i - w_] + sA_[i - w_]) + (mA_[i + w_] + sA_[i + w_])
        );
        if (avgNbrA < rawA) {
            const float edgeGrad = clampF((rawA - avgNbrA) * 0.58f, 0.0f, 0.22f);
            if (edgeGrad > liveFringe) liveFringe = edgeGrad;
        }
    }

    // Use smooth continuous microJitter_ (valueNoise) instead of per-cell white noise so upscaled washes stay silky
    const float organicRimMod = 0.86f + 0.28f * microJitter_[i];
    const float rimFactor = clampF((edgePin_[i] * 0.42f + liveFringe * 0.34f) * organicRimMod, 0.0f, 0.46f);

    // Paper-basin pooling & granulation depth: settled pigment concentrates into velvety micro-pools
    const float settledFrac = sA_[i] * invA;
    const float poolFactor = clampF(
        poolAccum_[i] * 0.38f + basinField_[i] * settledFrac * (0.12f + paperRoughness_ * 0.16f),
        0.0f,
        0.42f
    );

    // Gentle low-frequency paper-tooth modulation (fine cotton tooth is added at native full resolution in GLES3 & bake)
    const float granStrength = paperRoughness_ * 0.18f;
    const float thinWashHighlight = clampF(1.0f - rawA * 0.82f, 0.24f, 1.0f);
    const float granMod =
        1.0f -
        (0.30f + settledFrac * 0.70f) * granStrength * thinWashHighlight * (paperHeight_[i] - 0.38f) +
        poolFactor * 0.16f;

    // Fast pow-free Beer-Lambert spectral deepening: c * (1 - shift * (1 - c))
    const float spectralShift = clampF(rimFactor * 0.46f + poolFactor * 0.32f, 0.0f, 0.42f);
    if (spectralShift > 0.008f) {
        const float rimDark = 1.0f - rimFactor * 0.12f;
        r = clampF(r * (1.0f - spectralShift * (1.0f - r)) * rimDark, 0.0f, 1.0f);
        g = clampF(g * (1.0f - spectralShift * (1.0f - g)) * rimDark, 0.0f, 1.0f);
        b = clampF(b * (1.0f - spectralShift * (1.0f - b)) * rimDark, 0.0f, 1.0f);
    }

    const float density = rawA * (1.0f + rimFactor * 0.76f + poolFactor * 0.42f);
    const float opticalA = clampF((1.0f - std::exp(-density * 1.48f)) * granMod, 0.0f, 0.96f);

    outPremulR = r * opticalA;
    outPremulG = g * opticalA;
    outPremulB = b * opticalA;
    outA = opticalA;
    return true;
}

const uint8_t* WatercolorFluidSim::buildOverlayRgba() {
    if (!overlayDirty_ || w_ <= 0 || h_ <= 0) return overlayRgba_.data();

    for (int32_t y = 0; y < h_; ++y) {
        const std::size_t row = static_cast<std::size_t>(y) * w_;
        for (int32_t x = 0; x < w_; ++x) {
            const std::size_t i = row + x;
            const float wVal = water_[i];
            uint8_t* px = overlayRgba_.data() + i * 4u;

            float outR = 0.0f, outG = 0.0f, outB = 0.0f, outA = 0.0f;
            const bool hasPig = evalOpticalPigment(x, y, outR, outG, outB, outA);

            if (!hasPig && wVal <= kWaterThreshold) {
                px[0] = 0; px[1] = 0; px[2] = 0; px[3] = 0;
                continue;
            }

            // Delicate glistening wet-sheen indicator on damp puddles so Clear Water is readable without washing out pigment
            if (wVal > kWaterThreshold) {
                const float hillSheen = 0.86f + 0.14f * paperHeight_[i];
                const float pigAtten = 1.0f - outA * 0.55f;
                const float sheenA = clampF((wVal - kWaterThreshold) * 0.13f * hillSheen * pigAtten, 0.0f, 0.12f);
                const float sR = 0.58f * sheenA;
                const float sG = 0.82f * sheenA;
                const float sB = 0.98f * sheenA;
                const float invS = 1.0f - sheenA;
                outR = sR + outR * invS;
                outG = sG + outG * invS;
                outB = sB + outB * invS;
                outA = sheenA + outA * invS;
            }

            px[0] = toByte(outR);
            px[1] = toByte(outG);
            px[2] = toByte(outB);
            px[3] = toByte(outA);
        }
    }

    overlayDirty_ = false;
    return overlayRgba_.data();
}

bool WatercolorFluidSim::bakeAndClearIntoLayerRgba(std::vector<uint8_t>& layerRgba, int32_t docW, int32_t docH) {
    if (w_ <= 0 || h_ <= 0 || docW <= 0 || docH <= 0) {
        clearAll();
        return false;
    }
    if (!hasPigment_) {
        clearAll();
        return false;
    }
    const std::size_t expected = static_cast<std::size_t>(docW) * static_cast<std::size_t>(docH) * 4u;
    if (layerRgba.size() < expected) {
        clearAll();
        return false;
    }

    // Reuse pre-allocated nR_/nG_/nB_/nA_ scratch buffers (zero heap allocation!) for WYSIWYG optical baking
    std::fill(nR_.begin(), nR_.end(), 0.0f);
    std::fill(nG_.begin(), nG_.end(), 0.0f);
    std::fill(nB_.begin(), nB_.end(), 0.0f);
    std::fill(nA_.begin(), nA_.end(), 0.0f);

    int32_t minGx = w_, minGy = h_, maxGx = -1, maxGy = -1;
    for (int32_t gy = 0; gy < h_; ++gy) {
        const std::size_t row = static_cast<std::size_t>(gy) * w_;
        for (int32_t gx = 0; gx < w_; ++gx) {
            const std::size_t idx = row + gx;
            float pr = 0.0f, pg = 0.0f, pb = 0.0f, pa = 0.0f;
            if (!evalOpticalPigment(gx, gy, pr, pg, pb, pa)) continue;
            nR_[idx] = pr;
            nG_[idx] = pg;
            nB_[idx] = pb;
            nA_[idx] = pa;
            if (gx < minGx) minGx = gx;
            if (gy < minGy) minGy = gy;
            if (gx > maxGx) maxGx = gx;
            if (gy > maxGy) maxGy = gy;
        }
    }

    if (maxGx < minGx) {
        clearAll();
        return false;
    }

    const int32_t x0 = clampI(static_cast<int32_t>(std::floor((static_cast<float>(minGx) - 2.0f) / scaleX_)), 0, docW - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil((static_cast<float>(maxGx) + 3.0f) / scaleX_)), 0, docW - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor((static_cast<float>(minGy) - 2.0f) / scaleY_)), 0, docH - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil((static_cast<float>(maxGy) + 3.0f) / scaleY_)), 0, docH - 1);
    const float fineToothAmp = paperRoughness_ * 0.13f;

    // Overshoot-free C2 Cubic B-Spline bicubic upsampling (matches live GLES3 watercolorProgram_ WYSIWYG)
    auto bsplineWeights = [](float t, float outW[4]) noexcept {
        const float t2 = t * t;
        const float t3 = t2 * t;
        const float omt = 1.0f - t;
        outW[0] = (omt * omt * omt) * (1.0f / 6.0f);
        outW[1] = (3.0f * t3 - 6.0f * t2 + 4.0f) * (1.0f / 6.0f);
        outW[2] = (-3.0f * t3 + 3.0f * t2 + 3.0f * t + 1.0f) * (1.0f / 6.0f);
        outW[3] = t3 * (1.0f / 6.0f);
    };

    for (int32_t py = y0; py <= y1; ++py) {
        const float fy = (static_cast<float>(py) + 0.5f) * scaleY_ - 0.5f;
        const int32_t baseY = static_cast<int32_t>(std::floor(fy));
        float wy[4];
        bsplineWeights(fy - static_cast<float>(baseY), wy);
        const std::size_t rowOff[4] = {
            static_cast<std::size_t>(clampI(baseY - 1, 0, h_ - 1)) * w_,
            static_cast<std::size_t>(clampI(baseY,     0, h_ - 1)) * w_,
            static_cast<std::size_t>(clampI(baseY + 1, 0, h_ - 1)) * w_,
            static_cast<std::size_t>(clampI(baseY + 2, 0, h_ - 1)) * w_,
        };

        for (int32_t px = x0; px <= x1; ++px) {
            const float fx = (static_cast<float>(px) + 0.5f) * scaleX_ - 0.5f;
            const int32_t baseX = static_cast<int32_t>(std::floor(fx));
            float wx[4];
            bsplineWeights(fx - static_cast<float>(baseX), wx);
            const int32_t xs[4] = {
                clampI(baseX - 1, 0, w_ - 1),
                clampI(baseX,     0, w_ - 1),
                clampI(baseX + 1, 0, w_ - 1),
                clampI(baseX + 2, 0, w_ - 1),
            };

            float rawSA = 0.0f;
            float rawSR = 0.0f, rawSG = 0.0f, rawSB = 0.0f;
            for (int ry = 0; ry < 4; ++ry) {
                const float wry = wy[ry];
                const std::size_t rOff = rowOff[ry];
                float rA = 0.0f, rR = 0.0f, rG = 0.0f, rB = 0.0f;
                for (int rx = 0; rx < 4; ++rx) {
                    const float w = wx[rx];
                    const std::size_t idx = rOff + static_cast<std::size_t>(xs[rx]);
                    rA += nA_[idx] * w;
                    rR += nR_[idx] * w;
                    rG += nG_[idx] * w;
                    rB += nB_[idx] * w;
                }
                rawSA += rA * wry;
                rawSR += rR * wry;
                rawSG += rG * wry;
                rawSB += rB * wry;
            }
            if (rawSA <= 0.002f) continue;

            // Smooth full-resolution cotton paper tooth micro-modulation (matches live GLES3 watercolor shader)
            const float toothN = valueNoise(static_cast<float>(px) * 0.16f, static_cast<float>(py) * 0.16f) * 0.62f
                               + valueNoise(static_cast<float>(px) * 0.42f, static_cast<float>(py) * 0.42f) * 0.38f;
            const float fineTooth = 1.0f + (0.5f - toothN) * fineToothAmp * (1.0f - rawSA * 0.42f);
            const float sA = clampF(rawSA * fineTooth, 0.0f, 0.98f);
            const float scalePm = sA / rawSA;

            const float sR_pm = rawSR * scalePm;
            const float sG_pm = rawSG * scalePm;
            const float sB_pm = rawSB * scalePm;

            uint8_t* dst = layerRgba.data() + (static_cast<std::size_t>(py) * docW + px) * 4u;
            const float dA = static_cast<float>(dst[3]) * (1.0f / 255.0f);
            const float invSA = 1.0f - sA;

            if (dA <= 0.002f) {
                dst[0] = toByte(sR_pm);
                dst[1] = toByte(sG_pm);
                dst[2] = toByte(sB_pm);
                dst[3] = toByte(sA);
            } else {
                // Kubelka-Munk optical glazing over existing layer paint
                const float invDA = 1.0f / dA;
                const uint8_t dR8 = toByte((static_cast<float>(dst[0]) * (1.0f / 255.0f)) * invDA);
                const uint8_t dG8 = toByte((static_cast<float>(dst[1]) * (1.0f / 255.0f)) * invDA);
                const uint8_t dB8 = toByte((static_cast<float>(dst[2]) * (1.0f / 255.0f)) * invDA);
                const uint8_t sR8 = toByte(sR_pm / sA);
                const uint8_t sG8 = toByte(sG_pm / sA);
                const uint8_t sB8 = toByte(sB_pm / sA);
                const float outA = sA + dA * invSA;
                const float mixW = clampF(sA / std::max(0.001f, outA), 0.0f, 1.0f);
                uint8_t mR8 = sR8, mG8 = sG8, mB8 = sB8;
                mixKubelkaMunk7BandRgb(dR8, dG8, dB8, sR8, sG8, sB8, mixW, mR8, mG8, mB8);
                dst[0] = toByte((static_cast<float>(mR8) * (1.0f / 255.0f)) * outA);
                dst[1] = toByte((static_cast<float>(mG8) * (1.0f / 255.0f)) * outA);
                dst[2] = toByte((static_cast<float>(mB8) * (1.0f / 255.0f)) * outA);
                dst[3] = toByte(outA);
            }
        }
    }

    clearAll();
    return true;
}

void WatercolorFluidSim::clearAll() {
    std::fill(water_.begin(), water_.end(), 0.0f);
    std::fill(nextWater_.begin(), nextWater_.end(), 0.0f);
    std::fill(edgeProximity_.begin(), edgeProximity_.end(), 0.0f);
    std::fill(edgePin_.begin(), edgePin_.end(), 0.0f);
    std::fill(poolAccum_.begin(), poolAccum_.end(), 0.0f);
    std::fill(mR_.begin(), mR_.end(), 0.0f);
    std::fill(mG_.begin(), mG_.end(), 0.0f);
    std::fill(mB_.begin(), mB_.end(), 0.0f);
    std::fill(mA_.begin(), mA_.end(), 0.0f);
    std::fill(nR_.begin(), nR_.end(), 0.0f);
    std::fill(nG_.begin(), nG_.end(), 0.0f);
    std::fill(nB_.begin(), nB_.end(), 0.0f);
    std::fill(nA_.begin(), nA_.end(), 0.0f);
    std::fill(sR_.begin(), sR_.end(), 0.0f);
    std::fill(sG_.begin(), sG_.end(), 0.0f);
    std::fill(sB_.begin(), sB_.end(), 0.0f);
    std::fill(sA_.begin(), sA_.end(), 0.0f);
    std::fill(overlayRgba_.begin(), overlayRgba_.end(), 0u);
    waterLevelTicks_ = 0;
    hasWater_ = false;
    hasPigment_ = false;
    hasActiveFlow_ = false;
    overlayDirty_ = false;
    actMinX_ = w_; actMinY_ = h_; actMaxX_ = -1; actMaxY_ = -1;
    ++overlayVersion_;
}

float WatercolorFluidSim::sampleWaterAtDoc(float docX, float docY) const noexcept {
    if (w_ <= 0 || h_ <= 0) return 0.0f;
    const int32_t gx = clampI(static_cast<int32_t>(docX * scaleX_), 0, w_ - 1);
    const int32_t gy = clampI(static_cast<int32_t>(docY * scaleY_), 0, h_ - 1);
    return water_[static_cast<std::size_t>(gy) * w_ + gx];
}

} // namespace atelier
