#pragma once

#include <cstdint>
#include <vector>

namespace atelier {

/**
 * Full v1.0.35 pixel effect kinds (matching src/utils/canvasEffects.ts).
 */
enum class EffectKind : int32_t {
    Invert = 0,
    Darken = 1,
    Lighten = 2,
    Grayscale = 3,
    Sepia = 4,
    Adjust = 5,          // p0=brightness(-60..60), p1=contrast(-60..60), p2=sat(-100..100), p3=hue(-180..180)
    GradientMap = 6,     // presetId=0..5, p0=intensity(0..1)
    GaussianBlur = 7,    // p0=radius(1..28)
    ReliefHQ = 8,        // p0=depth(2..24), p1=lightAngleDeg(0..360), p2=gloss(0..1)
    OilPaint = 9,        // p0=radius(2..12), p1=intensity(0..1)
    OilVarnish = 10,     // p0=warmth(0..1), p1=canvasGrain(0..1), p2=impasto(0..1)
    SketchbookPaper = 11 // p0=paperTooth(0..1), p1=fluffyEdge(0..1), p2=warmth(0..1)
};

enum class LiquifyMode : int32_t {
    Push = 0,
    Pinch = 1,
    Bloat = 2,
    TwirlCW = 3,
    TwirlCCW = 4,
};

enum class PerspectiveMode : int32_t {
    Off = 0,
    OnePoint = 1,
    TwoPoint = 2,
    ThreePoint = 3,
    Isometric = 4,
};

enum class PrecisionShapeKind : int32_t {
    Line = 0,
    Rect = 1,
    Ellipse = 2,
    Polygon = 3,
    Star = 4,
    LinearGradient = 5,
    RadialGradient = 6,
};

/**
 * Procedural stamp pattern family used by the 61+ v1.0.35 brushes.
 */
enum class StampKernel : int32_t {
    Round = 0,
    PencilGrain = 1,
    TechnicalInk = 2,
    CalligraphyNib = 3,
    ChiselMarker = 4,
    CharcoalDust = 5,
    PastelWax = 6,
    WatercolorWash = 7,
    OilBristle = 8,
    AcrylicFlat = 9,
    GouacheMatte = 10,
    PaletteKnife = 11,
    AirbrushMist = 12,
    SplatterDrops = 13,
    GrassBlade = 14,
    LeafSprig = 15,
    FlowerBlossom = 16,
    CloudPuff = 17,
    BarkGrain = 18,
    FoliageCluster = 19,
    SandSpeck = 20,
    SnowCrystal = 21,
    RainStreak = 22,
    HairStrand = 23,
    FurTuft = 24,
    FishScale = 25,
    FeatherPlume = 26,
    SpotsOrganic = 27,
    WoodGrain = 28,
    StoneNoise = 29,
    FabricWeave = 30,
    BrickWall = 31,
    MetalBrush = 32,
    LeatherPebble = 33,
    TileGrid = 34,
    QuiltDiamond = 35,
    LightGlow = 36,
    BubbleRing = 37,
    SparkleStar = 38,
    FivePointStar = 39,
    SmokeWisp = 40,
    FireFlame = 41,
    BokehDisc = 42,
    GeoPoly = 43,
    OutlineRing = 44,
    HeartShape = 45,
    ArrowShape = 46,
    RibbonStrip = 47,
    SpeechBubble = 48,
    HalftoneDot = 49,
    StripeBand = 50,
    GridLines = 51,
    CrossHatch = 52,
    ChainLink = 53,
    FenceMesh = 54,
    RopeTwist = 55,
    LaceScallop = 56,
    WaterRipple = 57,
    SkinPore = 58,
    CrayonRough = 59,
    MetalRivet = 60,
};

struct GradientPreset {
    uint32_t stops[4];
};

// Exact 6 Gradient Map presets from src/types/layerTypes.ts
const GradientPreset& getGradientPreset(int32_t presetId) noexcept;

/**
 * Applies a full v1.0.35 pixel effect to a premultiplied RGBA8888 buffer (width x height).
 */
void applyEffectToRgbaBuffer(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    EffectKind kind,
    float p0,
    float p1,
    float p2,
    float p3,
    int32_t presetId
);

/**
 * Evaluates procedural coverage (0..1) for a stamp kernel at normalized local coords (lx, ly in [-1, 1]).
 * radiusPx provides exact pixel-scale anti-aliasing width so kernels stay crisp and smooth at any brush size.
 */
float evalStampKernel(
    StampKernel kernel,
    float lx,
    float ly,
    float hardness,
    float jitterSeed,
    int32_t px,
    int32_t py,
    float radiusPx = 16.0f
) noexcept;

} // namespace atelier
