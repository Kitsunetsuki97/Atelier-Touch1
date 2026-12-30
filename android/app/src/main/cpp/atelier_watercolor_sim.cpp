#include "atelier_watercolor_sim.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace atelier {

namespace {

constexpr float kWaterThreshold = 0.045f;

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

constexpr int32_t kNbrDx[8] = { -1, 1,  0, 0, -1,  1, -1, 1 };
constexpr int32_t kNbrDy[8] = {  0, 0, -1, 1, -1, -1,  1, 1 };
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
    const float scale = std::min(0.24f, 384.0f / std::max(1.0f, maxSide));
    w_ = std::max(24, static_cast<int32_t>(std::round(static_cast<float>(docW_) * scale)));
    h_ = std::max(24, static_cast<int32_t>(std::round(static_cast<float>(docH_) * scale)));
    scaleX_ = static_cast<float>(w_) / static_cast<float>(docW_);
    scaleY_ = static_cast<float>(h_) / static_cast<float>(docH_);

    const std::size_t n = static_cast<std::size_t>(w_) * static_cast<std::size_t>(h_);
    paperHeight_.assign(n, 0.5f);
    microJitter_.assign(n, 0.5f);
    water_.assign(n, 0.0f);
    nextWater_.assign(n, 0.0f);
    mR_.assign(n, 0.0f); mG_.assign(n, 0.0f); mB_.assign(n, 0.0f); mA_.assign(n, 0.0f);
    nR_.assign(n, 0.0f); nG_.assign(n, 0.0f); nB_.assign(n, 0.0f); nA_.assign(n, 0.0f);
    sR_.assign(n, 0.0f); sG_.assign(n, 0.0f); sB_.assign(n, 0.0f); sA_.assign(n, 0.0f);
    overlayRgba_.assign(n * 4u, 0u);

    stepCount_ = 0;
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
        case 0: paperRoughness_ = 0.08f; break; // Smooth
        case 1: paperRoughness_ = 0.30f; break; // Sketch
        case 2: paperRoughness_ = 0.25f; break; // HotPress
        case 3: paperRoughness_ = 0.72f; break; // ColdPress
        case 4: paperRoughness_ = 0.95f; break; // RoughTorchon
        case 5: paperRoughness_ = 0.65f; break; // CanvasWeave
        default: paperRoughness_ = 0.75f; break; // LaidCharcoal
    }
    if (microJitter_.size() != paperHeight_.size()) {
        microJitter_.assign(paperHeight_.size(), 0.5f);
    }
    for (int32_t y = 0; y < h_; ++y) {
        for (int32_t x = 0; x < w_; ++x) {
            const float fx = static_cast<float>(x);
            const float fy = static_cast<float>(y);
            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            microJitter_[idx] = hash2D(x * 3 + 17, y * 5 + 31);
            float hVal = 0.5f;
            switch (paperPreset_) {
                case 0: // Smooth
                    hVal = 0.45f + 0.10f * valueNoise(fx * 0.25f, fy * 0.25f);
                    break;
                case 1: // Sketch
                    hVal = 0.30f + 0.45f * fbmPaper(fx * 0.28f, fy * 0.28f, 3);
                    break;
                case 2: // HotPress
                    hVal = 0.36f + 0.32f * fbmPaper(fx * 0.34f, fy * 0.34f, 3);
                    break;
                case 3: // ColdPress (classic cotton rag grain)
                    hVal = 0.14f + 0.78f * fbmPaper(fx * 0.20f, fy * 0.20f, 4);
                    break;
                case 4: // RoughTorchon (deep dramatic valleys for granulation)
                    hVal = 0.06f + 0.92f * std::pow(fbmPaper(fx * 0.14f, fy * 0.14f, 4), 1.15f);
                    break;
                case 5: { // CanvasWeave
                    const float wx = 0.5f + 0.5f * std::sin(fx * 1.45f);
                    const float wy = 0.5f + 0.5f * std::sin(fy * 1.45f);
                    hVal = 0.20f + 0.55f * (wx * 0.5f + wy * 0.5f) + 0.20f * valueNoise(fx * 0.3f, fy * 0.3f);
                    break;
                }
                case 6: { // LaidCharcoal (horizontal chain lines)
                    const float rib = 0.5f + 0.5f * std::sin(fy * 1.25f);
                    hVal = 0.18f + 0.48f * rib + 0.32f * fbmPaper(fx * 0.22f, fy * 0.22f, 3);
                    break;
                }
                default:
                    hVal = 0.18f + 0.72f * fbmPaper(fx * 0.20f, fy * 0.20f, 3);
                    break;
            }
            paperHeight_[static_cast<std::size_t>(y) * w_ + x] = clampF(hVal, 0.02f, 0.98f);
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

            // Clear Water reactivation: re-wetting settled watercolor wakes pigment back into mobile flow!
            if (sA_[idx] > 0.008f && water_[idx] > kWaterThreshold) {
                const float react = clampF(0.32f * falloff * amount, 0.0f, 0.55f);
                const float dR = sR_[idx] * react;
                const float dG = sG_[idx] * react;
                const float dB = sB_[idx] * react;
                const float dA = sA_[idx] * react;
                sR_[idx] -= dR; sG_[idx] -= dG; sB_[idx] -= dB; sA_[idx] -= dA;
                mR_[idx] += dR; mG_[idx] += dG; mB_[idx] += dB; mA_[idx] += dA;
                hasActiveFlow_ = true;
            }
        }
    }

    expandActiveBounds(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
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
        if (sA_[i] > 0.008f) {
            const float react = 0.25f * amt;
            mR_[i] += sR_[i] * react; mG_[i] += sG_[i] * react; mB_[i] += sB_[i] * react; mA_[i] += sA_[i] * react;
            sR_[i] *= (1.0f - react); sG_[i] *= (1.0f - react); sB_[i] *= (1.0f - react); sA_[i] *= (1.0f - react);
        }
    }
    actMinX_ = 0; actMinY_ = 0; actMaxX_ = w_ - 1; actMaxY_ = h_ - 1;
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
    const float gr = std::max(1.5f, docRadius * std::min(scaleX_, scaleY_));
    const int32_t x0 = clampI(static_cast<int32_t>(std::floor(gx - gr - 1.0f)), 0, w_ - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil(gx + gr + 1.0f)), 0, w_ - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor(gy - gr - 1.0f)), 0, h_ - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil(gy + gr + 1.0f)), 0, h_ - 1);
    const float invR = 1.0f / gr;

    const float rf = static_cast<float>(r) * (1.0f / 255.0f);
    const float gf = static_cast<float>(g) * (1.0f / 255.0f);
    const float bf = static_cast<float>(b) * (1.0f / 255.0f);
    const float wetAdd = clampF(wetness, 0.15f, 1.0f);

    for (int32_t y = y0; y <= y1; ++y) {
        const float dy = static_cast<float>(y) + 0.5f - gy;
        for (int32_t x = x0; x <= x1; ++x) {
            const float dx = static_cast<float>(x) + 0.5f - gx;
            const float d = std::sqrt(dx * dx + dy * dy) * invR;
            if (d >= 1.0f) continue;

            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float ph = paperHeight_[idx];
            const float organicD = clampF(d + (ph - 0.5f) * 0.12f, 0.0f, 1.0f);
            if (organicD >= 1.0f) continue;

            const float soft = 1.0f - organicD * organicD;
            // Subtle capillary rim boost right inside stroke perimeter
            const float rim = 1.0f + 0.36f * std::exp(-std::pow((organicD - 0.80f) / 0.16f, 2.0f));
            const float valleyBoost = 0.78f + 0.44f * (1.0f - ph);
            const float depA = clampF(alpha * soft * rim * valleyBoost * 0.50f, 0.0f, 0.72f);
            if (depA <= 0.001f) continue;

            const float existingWater = water_[idx];
            const bool isWetOnWet = existingWater > kWaterThreshold;

            // Watercolor always carries its own water vehicle onto the paper
            const float nextW = clampF(existingWater + wetAdd * soft * 0.54f, 0.0f, 1.0f);
            water_[idx] = nextW;

            if (isWetOnWet || nextW > kWaterThreshold) {
                // Wet-on-Wet: blend new pigment with suspended mobile pigment via 7-band KM!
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
            } else {
                // Dry glaze settles directly into paper valleys
                sR_[idx] += rf * depA;
                sG_[idx] += gf * depA;
                sB_[idx] += bf * depA;
                sA_[idx] = std::min(3.5f, sA_[idx] + depA);
            }
        }
    }

    expandActiveBounds(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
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
            const float peakFactor = 0.55f + 0.70f * ph;
            const float keepMobile = clampF(1.0f - strength * soft * peakFactor * 0.72f, 0.08f, 1.0f);
            const float keepSettled = clampF(1.0f - strength * soft * peakFactor * 0.45f, 0.18f, 1.0f);

            mR_[idx] *= keepMobile; mG_[idx] *= keepMobile; mB_[idx] *= keepMobile; mA_[idx] *= keepMobile;
            sR_[idx] *= keepSettled; sG_[idx] *= keepSettled; sB_[idx] *= keepSettled; sA_[idx] *= keepSettled;
            water_[idx] *= clampF(1.0f - strength * soft * 0.35f, 0.0f, 1.0f);
        }
    }

    expandActiveBounds(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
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
            const float wakeFrac = clampF(strength * soft * 0.52f, 0.0f, 0.65f);
            const float wR = sR_[idx] * wakeFrac;
            const float wG = sG_[idx] * wakeFrac;
            const float wB = sB_[idx] * wakeFrac;
            const float wA = sA_[idx] * wakeFrac;
            sR_[idx] -= wR; sG_[idx] -= wG; sB_[idx] -= wB; sA_[idx] -= wA;
            mR_[idx] += wR; mG_[idx] += wG; mB_[idx] += wB; mA_[idx] += wA;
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
    for (int32_t s = 0; s < nSteps; ++s) {
        if (!hasActiveFlow_) break;
        stepOnce();
    }
    overlayDirty_ = true;
    ++overlayVersion_;
    return hasActiveFlow_;
}

void WatercolorFluidSim::stepOnce() {
    const int32_t bx0 = clampI(actMinX_ - 1, 1, w_ - 2);
    const int32_t by0 = clampI(actMinY_ - 1, 1, h_ - 2);
    const int32_t bx1 = clampI(actMaxX_ + 1, 1, w_ - 2);
    const int32_t by1 = clampI(actMaxY_ + 1, 1, h_ - 2);

    // Copy active region into ping-pong buffers
    for (int32_t y = by0 - 1; y <= by1 + 1; ++y) {
        const std::size_t rowOff = static_cast<std::size_t>(y) * w_ + static_cast<std::size_t>(bx0 - 1);
        const std::size_t rowLen = static_cast<std::size_t>(bx1 - bx0 + 3);
        std::memcpy(nextWater_.data() + rowOff, water_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(nR_.data() + rowOff, mR_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(nG_.data() + rowOff, mG_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(nB_.data() + rowOff, mB_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(nA_.data() + rowOff, mA_.data() + rowOff, rowLen * sizeof(float));
    }

    int32_t newMinX = w_, newMinY = h_, newMaxX = -1, newMaxY = -1;
    bool anyWater = false;
    bool anyMobile = false;
    bool anyPigment = false;

    ++stepCount_;
    const float stepPhase = std::fmod(static_cast<float>(stepCount_) * 0.6180339f, 1.0f);

    for (int32_t y = by0; y <= by1; ++y) {
        for (int32_t x = bx0; x <= bx1; ++x) {
            const std::size_t idx = static_cast<std::size_t>(y) * w_ + x;
            const float wCur = water_[idx];
            const float aCur = mA_[idx];

            if (sA_[idx] > 0.002f) anyPigment = true;
            if (wCur <= kWaterThreshold && aCur <= 0.001f) continue;

            if (wCur > kWaterThreshold) {
                anyWater = true;
                if (x < newMinX) newMinX = x;
                if (y < newMinY) newMinY = y;
                if (x > newMaxX) newMaxX = x;
                if (y > newMaxY) newMaxY = y;
            }

            const float ph = paperHeight_[idx];

            // 1. Subtle water capillary creep into valleys (strictly damped so dry boundaries hold)
            if (wCur > 0.24f) {
                float wOut = 0.0f;
                for (int k = 0; k < 4; ++k) {
                    const std::size_t nIdx = static_cast<std::size_t>(y + kNbrDy[k]) * w_ + static_cast<std::size_t>(x + kNbrDx[k]);
                    const float nW = water_[nIdx];
                    if (nW > kWaterThreshold * 0.65f && wCur > nW + 0.03f) {
                        const float valleyPull = std::max(0.28f, 1.0f + (ph - paperHeight_[nIdx]) * (1.25f + paperRoughness_ * 1.15f));
                        const float f = (wCur - nW) * 0.032f * valleyPull;
                        nextWater_[nIdx] = std::min(1.0f, nextWater_[nIdx] + f);
                        wOut += f;
                    }
                }
                nextWater_[idx] = std::max(0.0f, nextWater_[idx] - wOut);
            }

            // 2. Anisotropic capillary pigment advection inside wet puddle (exact watercolorSim.ts tendrils + edge suction)
            if (aCur > 0.0025f && wCur > kWaterThreshold) {
                anyMobile = true;
                anyPigment = true;

                float weights[8];
                float wSum = 0.0f;
                bool touchesDry = false;
                for (int k = 0; k < 8; ++k) {
                    const int32_t nx = x + kNbrDx[k];
                    const int32_t ny = y + kNbrDy[k];
                    const std::size_t nIdx = static_cast<std::size_t>(ny) * w_ + nx;
                    const float nW = water_[nIdx];
                    if (nW <= kWaterThreshold) {
                        weights[k] = 0.0f;
                        touchesDry = true;
                        continue;
                    }
                    // Downhill capillary valley pull + organic fiber tendril jitter (prevents octagon blooms)
                    const float valleyPref = std::max(0.28f, 1.0f + (ph - paperHeight_[nIdx]) * (1.25f + paperRoughness_ * 1.15f));
                    const float mj = microJitter_[nIdx] + stepPhase;
                    const float tendril = 0.78f + 0.44f * (mj - std::floor(mj));
                    const float concGrad = std::max(0.18f, 1.0f + (aCur - mA_[nIdx]) * 1.15f);
                    // Outward capillary coffee-ring suction toward damp edges near dry paper
                    const float edgeSuction = (wCur > nW + 0.06f) ? 1.56f : (nW < 0.24f ? 1.24f : 1.0f);
                    const float wt = kNbrW[k] * valleyPref * tendril * concGrad * edgeSuction;
                    weights[k] = wt;
                    wSum += wt;
                }

                // Flow mobility scales with water wetness; slightly slows near drying rim to deposit backrun fringe
                const float flowRate = clampF(0.30f * wCur * (touchesDry ? 0.68f : 1.0f), 0.025f, 0.38f);
                if (wSum > 0.0001f) {
                    const float outA = aCur * flowRate;
                    const float outR = mR_[idx] * flowRate;
                    const float outG = mG_[idx] * flowRate;
                    const float outB = mB_[idx] * flowRate;

                    nR_[idx] -= outR; nG_[idx] -= outG; nB_[idx] -= outB; nA_[idx] -= outA;
                    const float invSum = 1.0f / wSum;
                    for (int k = 0; k < 8; ++k) {
                        if (weights[k] <= 0.0f) continue;
                        const std::size_t nIdx = static_cast<std::size_t>(y + kNbrDy[k]) * w_ + static_cast<std::size_t>(x + kNbrDx[k]);
                        const float frac = weights[k] * invSum;
                        nR_[nIdx] += outR * frac;
                        nG_[nIdx] += outG * frac;
                        nB_[nIdx] += outB * frac;
                        nA_[nIdx] += outA * frac;
                    }
                }
            }

            // 3. Paper-valley granulation settling (pigment locks into cold-press valleys & drying rims)
            if (nA_[idx] > 0.001f) {
                const float dryFactor = clampF(1.0f - wCur, 0.0f, 1.0f);
                const float valleyTrap = 0.65f + 0.85f * (1.0f - ph);
                const float settleRate = (wCur <= kWaterThreshold * 1.25f)
                    ? 0.55f
                    : clampF((0.022f + 0.068f * dryFactor) * valleyTrap, 0.012f, 0.34f);
                const float dR = nR_[idx] * settleRate;
                const float dG = nG_[idx] * settleRate;
                const float dB = nB_[idx] * settleRate;
                const float dA = nA_[idx] * settleRate;
                sR_[idx] += dR; sG_[idx] += dG; sB_[idx] += dB; sA_[idx] += dA;
                nR_[idx] -= dR; nG_[idx] -= dG; nB_[idx] -= dB; nA_[idx] -= dA;
                anyPigment = true;
            }

            // 4. Natural gentle evaporation (allows visible wet-on-wet blooming before drying cleanly)
            const float evap = 0.0014f + 0.0009f * ph;
            nextWater_[idx] = std::max(0.0f, nextWater_[idx] - evap);
            if (nextWater_[idx] < 0.004f) nextWater_[idx] = 0.0f;
        }
    }

    // Commit ping-pong region back to primary arrays
    for (int32_t y = by0 - 1; y <= by1 + 1; ++y) {
        const std::size_t rowOff = static_cast<std::size_t>(y) * w_ + static_cast<std::size_t>(bx0 - 1);
        const std::size_t rowLen = static_cast<std::size_t>(bx1 - bx0 + 3);
        std::memcpy(water_.data() + rowOff, nextWater_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(mR_.data() + rowOff, nR_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(mG_.data() + rowOff, nG_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(mB_.data() + rowOff, nB_.data() + rowOff, rowLen * sizeof(float));
        std::memcpy(mA_.data() + rowOff, nA_.data() + rowOff, rowLen * sizeof(float));
    }

    hasWater_ = anyWater;
    hasPigment_ = anyPigment;
    hasActiveFlow_ = anyWater || anyMobile;
    if (newMaxX >= newMinX) {
        actMinX_ = clampI(newMinX - 1, 0, w_ - 1);
        actMinY_ = clampI(newMinY - 1, 0, h_ - 1);
        actMaxX_ = clampI(newMaxX + 1, 0, w_ - 1);
        actMaxY_ = clampI(newMaxY + 1, 0, h_ - 1);
    } else if (!hasActiveFlow_) {
        actMinX_ = w_; actMinY_ = h_; actMaxX_ = -1; actMaxY_ = -1;
    }
}

const uint8_t* WatercolorFluidSim::buildOverlayRgba() {
    if (!overlayDirty_ || w_ <= 0 || h_ <= 0) return overlayRgba_.data();

    for (int32_t y = 0; y < h_; ++y) {
        const bool innerY = (y > 0 && y + 1 < h_);
        for (int32_t x = 0; x < w_; ++x) {
            const std::size_t i = static_cast<std::size_t>(y) * w_ + x;
            const float totA = mA_[i] + sA_[i];
            const float wVal = water_[i];
            uint8_t* px = overlayRgba_.data() + i * 4u;

            if (totA <= 0.0015f && wVal <= kWaterThreshold) {
                px[0] = 0; px[1] = 0; px[2] = 0; px[3] = 0;
                continue;
            }

            // Beer-Lambert optical opacity + coffee-ring edge-fringe darkening + paper-tooth granulation
            float outR = 0.0f, outG = 0.0f, outB = 0.0f, outA = 0.0f;
            if (totA > 0.0015f) {
                const float invA = 1.0f / totA;
                float cr = clampF((mR_[i] + sR_[i]) * invA, 0.0f, 1.0f);
                float cg = clampF((mG_[i] + sG_[i]) * invA, 0.0f, 1.0f);
                float cb = clampF((mB_[i] + sB_[i]) * invA, 0.0f, 1.0f);
                const float ph = paperHeight_[i];

                // Detect wash boundary for authentic coffee-ring / capillary drying rim darkening
                float fringeBoost = 0.0f;
                if (innerY && x > 0 && x + 1 < w_) {
                    const float nMin = std::min(
                        std::min(mA_[i - 1] + sA_[i - 1], mA_[i + 1] + sA_[i + 1]),
                        std::min(mA_[i - w_] + sA_[i - w_], mA_[i + w_] + sA_[i + w_])
                    );
                    if (nMin < totA * 0.45f) {
                        fringeBoost = clampF((totA - nMin) * 1.1f, 0.0f, 0.55f);
                    }
                }
                const float fringeDarken = 1.0f - fringeBoost * 0.28f;
                cr *= fringeDarken;
                cg *= fringeDarken;
                cb *= fringeDarken;

                const float granMod = 1.0f + (0.5f - ph) * (0.28f + paperRoughness_ * 0.28f);
                const float effDensity = totA * granMod * (1.0f + fringeBoost * 0.42f);
                const float opticalA = clampF(1.0f - std::exp(-effDensity * 1.50f), 0.0f, 0.94f);
                outR = cr * opticalA;
                outG = cg * opticalA;
                outB = cb * opticalA;
                outA = opticalA;
            }

            // Delicate cool wet-sheen indicator on damp puddles so Clear Water is visually readable
            if (wVal > kWaterThreshold) {
                const float sheenA = clampF((wVal - kWaterThreshold) * 0.14f, 0.0f, 0.13f);
                const float sR = 0.62f * sheenA;
                const float sG = 0.84f * sheenA;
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

    // Build pure pigment-only optical buffer with coffee-ring fringe & granulation (no blue sheen baked!)
    std::vector<float> pigR(static_cast<std::size_t>(w_) * h_, 0.0f);
    std::vector<float> pigG(static_cast<std::size_t>(w_) * h_, 0.0f);
    std::vector<float> pigB(static_cast<std::size_t>(w_) * h_, 0.0f);
    std::vector<float> pigA(static_cast<std::size_t>(w_) * h_, 0.0f);

    int32_t minGx = w_, minGy = h_, maxGx = -1, maxGy = -1;
    for (int32_t gy = 0; gy < h_; ++gy) {
        const bool innerY = (gy > 0 && gy + 1 < h_);
        for (int32_t gx = 0; gx < w_; ++gx) {
            const std::size_t idx = static_cast<std::size_t>(gy) * w_ + gx;
            const float totA = mA_[idx] + sA_[idx];
            if (totA <= 0.002f) continue;
            const float invA = 1.0f / totA;
            float cr = clampF((mR_[idx] + sR_[idx]) * invA, 0.0f, 1.0f);
            float cg = clampF((mG_[idx] + sG_[idx]) * invA, 0.0f, 1.0f);
            float cb = clampF((mB_[idx] + sB_[idx]) * invA, 0.0f, 1.0f);

            float fringeBoost = 0.0f;
            if (innerY && gx > 0 && gx + 1 < w_) {
                const float nMin = std::min(
                    std::min(mA_[idx - 1] + sA_[idx - 1], mA_[idx + 1] + sA_[idx + 1]),
                    std::min(mA_[idx - w_] + sA_[idx - w_], mA_[idx + w_] + sA_[idx + w_])
                );
                if (nMin < totA * 0.45f) {
                    fringeBoost = clampF((totA - nMin) * 1.1f, 0.0f, 0.55f);
                }
            }
            const float fringeDarken = 1.0f - fringeBoost * 0.28f;
            cr *= fringeDarken;
            cg *= fringeDarken;
            cb *= fringeDarken;

            const float granMod = 1.0f + (0.5f - paperHeight_[idx]) * (0.28f + paperRoughness_ * 0.28f);
            const float effDensity = totA * granMod * (1.0f + fringeBoost * 0.42f);
            const float opticalA = clampF(1.0f - std::exp(-effDensity * 1.50f), 0.0f, 0.94f);
            pigR[idx] = cr * opticalA;
            pigG[idx] = cg * opticalA;
            pigB[idx] = cb * opticalA;
            pigA[idx] = opticalA;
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

    const int32_t x0 = clampI(static_cast<int32_t>(std::floor((static_cast<float>(minGx) - 1.0f) / scaleX_)), 0, docW - 1);
    const int32_t x1 = clampI(static_cast<int32_t>(std::ceil((static_cast<float>(maxGx) + 2.0f) / scaleX_)), 0, docW - 1);
    const int32_t y0 = clampI(static_cast<int32_t>(std::floor((static_cast<float>(minGy) - 1.0f) / scaleY_)), 0, docH - 1);
    const int32_t y1 = clampI(static_cast<int32_t>(std::ceil((static_cast<float>(maxGy) + 2.0f) / scaleY_)), 0, docH - 1);

    for (int32_t py = y0; py <= y1; ++py) {
        const float fy = clampF((static_cast<float>(py) + 0.5f) * scaleY_ - 0.5f, 0.0f, static_cast<float>(h_ - 1));
        const int32_t iy0 = static_cast<int32_t>(fy);
        const int32_t iy1 = std::min(iy0 + 1, h_ - 1);
        const float ty = fy - static_cast<float>(iy0);
        const float ity = 1.0f - ty;

        for (int32_t px = x0; px <= x1; ++px) {
            const float fx = clampF((static_cast<float>(px) + 0.5f) * scaleX_ - 0.5f, 0.0f, static_cast<float>(w_ - 1));
            const int32_t ix0 = static_cast<int32_t>(fx);
            const int32_t ix1 = std::min(ix0 + 1, w_ - 1);
            const float tx = fx - static_cast<float>(ix0);
            const float itx = 1.0f - tx;

            const std::size_t i00 = static_cast<std::size_t>(iy0) * w_ + ix0;
            const std::size_t i10 = static_cast<std::size_t>(iy0) * w_ + ix1;
            const std::size_t i01 = static_cast<std::size_t>(iy1) * w_ + ix0;
            const std::size_t i11 = static_cast<std::size_t>(iy1) * w_ + ix1;

            const float w00 = itx * ity;
            const float w10 = tx * ity;
            const float w01 = itx * ty;
            const float w11 = tx * ty;

            const float sA = pigA[i00] * w00 + pigA[i10] * w10 + pigA[i01] * w01 + pigA[i11] * w11;
            if (sA <= 0.002f) continue;

            const float sR_pm = pigR[i00] * w00 + pigR[i10] * w10 + pigR[i01] * w01 + pigR[i11] * w11;
            const float sG_pm = pigG[i00] * w00 + pigG[i10] * w10 + pigG[i01] * w01 + pigG[i11] * w11;
            const float sB_pm = pigB[i00] * w00 + pigB[i10] * w10 + pigB[i01] * w01 + pigB[i11] * w11;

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
