#pragma once

#include <cstdint>
#include <vector>

namespace atelier {

/**
 * Exact 7-band spectral Kubelka-Munk pigment mixing (ported from src/utils/kubelkaMunk.ts).
 * Guaranteed INT * BASIS = I_3 with residual preservation so:
 *   - Ultramarine Blue + Cadmium Yellow -> vivid Emerald/Sap Green (no muddy gray)
 *   - Endpoints t = 0 and t = 1 are bit-exact.
 */
void mixKubelkaMunk7BandRgb(
    uint8_t r1, uint8_t g1, uint8_t b1,
    uint8_t r2, uint8_t g2, uint8_t b2,
    float t,
    uint8_t& outR, uint8_t& outG, uint8_t& outB
) noexcept;

uint32_t mixKubelkaMunk7BandArgb(uint32_t argbA, uint32_t argbB, float t) noexcept;

/**
 * Real-time anisotropic paper-capillary watercolor fluid simulation (ported from
 * src/utils/watercolorSim.ts and src/utils/watercolorPostProcess.ts).
 *
 * Zero per-frame heap allocations; runs 8-connected Moore cellular automata with:
 *   - Procedural FBM paper height-field tailored to all 7 studio paper stocks
 *   - Strict dry-paper moisture barrier (wet washes never bleed across dry edges)
 *   - Outward capillary edge suction (authentic coffee-ring / backrun fringe)
 *   - Paper-valley granulation settling & Beer-Lambert optical translucency
 *   - Clear Water reactivation & Thirsty Sponge peak-preferential pigment lifting
 */
class WatercolorFluidSim {
public:
    void init(int32_t docWidth, int32_t docHeight, int32_t paperPreset);
    void setPaperPreset(int32_t paperPreset);

    void depositWaterDab(float docX, float docY, float docRadius, float amount, float feather = 0.72f);
    void wetAll(float amount);

    /**
     * Injects mobile watercolor pigment into the simulation grid.
     * On damp paper: blooms freely across connected wet puddles (Wet-on-Wet).
     * On dry paper: deposits crisp Wet-on-Dry pigment with subtle capillary drying rim.
     */
    void injectPigmentDab(
        float docX, float docY, float docRadius,
        uint8_t r, uint8_t g, uint8_t b,
        float alpha, float wetness
    );

    /**
     * Thirsty lifting brush: removes mobile & lightly settled pigment preferentially
     * from paper peaks while leaving delicate granulation in deep valleys.
     */
    void liftPigmentDab(float docX, float docY, float docRadius, float strength);

    /**
     * Erases active water, mobile pigment, and settled pigment from the fluid simulation
     * when the Eraser tool passes over wet watercolor washes (ported from watercolorSim.ts).
     */
    void eraseDab(float docX, float docY, float docRadius, float opacity);

    /**
     * Clear Water reactivation: wakes up settled dry-rim pigment back into mobile pools
     * so wet-on-dry edges can be softened seamlessly without adding new color.
     */
    void reactivateWetPigmentDab(float docX, float docY, float docRadius, float strength);

    /** Advances capillary flow, backrun edge suction, settling, and gentle evaporation. */
    bool step(int32_t substeps = 2);

    void setPaused(bool paused) noexcept { paused_ = paused; }
    bool isPaused() const noexcept { return paused_; }
    bool isFlowActive() const noexcept { return hasActiveFlow_ && !paused_; }
    bool hasWater() const noexcept { return hasWater_; }
    bool hasPigment() const noexcept { return hasPigment_; }
    bool isOverlayDirty() const noexcept { return overlayDirty_; }

    int32_t gridWidth() const noexcept { return w_; }
    int32_t gridHeight() const noexcept { return h_; }
    uint64_t overlayVersion() const noexcept { return overlayVersion_; }

    /**
     * Rebuilds the premultiplied RGBA8888 live overlay texture (mobile + settled pigment
     * + coffee-ring edge-fringe darkening + paper granulation + cool wet water sheen).
     */
    const uint8_t* buildOverlayRgba();

    /**
     * Bakes all mobile + settled pigment cleanly into a full-resolution premultiplied
     * RGBA8888 layer buffer using bilinear upsampling + coffee-ring fringe + fine paper
     * tooth modulation, then clears the live simulation. Returns true if any pigment was baked.
     */
    bool bakeAndClearIntoLayerRgba(std::vector<uint8_t>& layerRgba, int32_t docW, int32_t docH);

    /** Clears all water and suspended pigment immediately without baking. */
    void clearAll();

    /** Samples local moisture at full document coordinates (0..1). */
    float sampleWaterAtDoc(float docX, float docY) const noexcept;

private:
    void rebuildPaperHeight();
    void expandActiveBounds(int32_t x0, int32_t y0, int32_t x1, int32_t y1) noexcept;
    void stepOnce();
    bool evalOpticalPigment(
        int32_t x, int32_t y,
        float& outPremulR, float& outPremulG, float& outPremulB, float& outA
    ) const noexcept;

    int32_t docW_ = 2400;
    int32_t docH_ = 3200;
    int32_t w_ = 0;
    int32_t h_ = 0;
    float scaleX_ = 0.2f;
    float scaleY_ = 0.2f;
    int32_t paperPreset_ = 3; // ColdPress default
    float paperRoughness_ = 0.72f;
    uint32_t stepCount_ = 0;
    int32_t waterLevelTicks_ = 0;

    bool paused_ = false;
    bool hasWater_ = false;
    bool hasPigment_ = false;
    bool hasActiveFlow_ = false;
    bool overlayDirty_ = false;
    uint64_t overlayVersion_ = 1;

    int32_t actMinX_ = 0;
    int32_t actMinY_ = 0;
    int32_t actMaxX_ = -1;
    int32_t actMaxY_ = -1;

    std::vector<float> paperHeight_;
    std::vector<float> basinField_;
    std::vector<float> microJitter_;
    std::vector<float> water_;
    std::vector<float> nextWater_;
    std::vector<float> edgeProximity_;
    std::vector<float> edgePin_;
    std::vector<float> poolAccum_;

    // Mobile pigment (optical density * color)
    std::vector<float> mR_, mG_, mB_, mA_;
    std::vector<float> nR_, nG_, nB_, nA_;

    // Settled pigment in paper valleys (optical density * color)
    std::vector<float> sR_, sG_, sB_, sA_;

    // Premultiplied RGBA8888 texture buffer for zero-copy GLES upload
    std::vector<uint8_t> overlayRgba_;
};

} // namespace atelier
