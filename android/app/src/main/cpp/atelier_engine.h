#pragma once

#include <cstdint>
#include <deque>
#include <mutex>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "atelier_fx.h"
#include "atelier_studio_ext.h"

namespace atelier {

constexpr int32_t kTileSize = 256;
constexpr int32_t kTileBytes = kTileSize * kTileSize * 4;
constexpr std::size_t kMaxUndoEntries = 48;
constexpr std::size_t kMaxUndoBytes = 96u * 1024u * 1024u;

enum class BrushMode : int32_t {
    Paint = 0,
    Eraser = 1,
    Smudge = 2,
    PigmentKM = 3,
    Pencil = 4,
    Rotring = 5,
    Calligraphy = 6,
    Marker = 7,
    Charcoal = 8,
    Pastel = 9,
    Watercolor = 10,
    Oil = 11,
    Acrylic = 12,
    Airbrush = 13,
    Splatter = 14,
};

enum class BlendMode : int32_t {
    Normal = 0,
    Multiply = 1,
    ColorBurn = 2,
    Screen = 3,
    Overlay = 4,
    SoftLight = 5,
    Darken = 6,
    Lighten = 7,
    ColorDodge = 8,
    Difference = 9,
    HardLight = 10,
    Exclusion = 11,
};

enum class PaperPreset : int32_t {
    Smooth = 0,
    Sketch = 1,
    HotPress = 2,
    ColdPress = 3,
    RoughTorchon = 4,
    CanvasWeave = 5,
    LaidCharcoal = 6,
};

enum class SymmetryMode : int32_t {
    Off = 0,
    Vertical = 1,
    Horizontal = 2,
    Quadrant = 3,
    Radial8 = 4,
};

enum class ShapeKind : int32_t {
    Line = 0,
    Rectangle = 1,
    Ellipse = 2,
};

struct TileKey {
    int32_t tx = 0;
    int32_t ty = 0;

    bool operator==(const TileKey& other) const noexcept {
        return tx == other.tx && ty == other.ty;
    }
};

struct TileKeyHash {
    std::size_t operator()(const TileKey& k) const noexcept {
        const uint64_t a = static_cast<uint32_t>(k.tx);
        const uint64_t b = static_cast<uint32_t>(k.ty);
        return std::hash<uint64_t>{}((a << 32) | b);
    }
};

struct TileData {
    // Premultiplied RGBA8888 pixels (kTileSize * kTileSize * 4)
    std::vector<uint8_t> pixels;

    TileData() : pixels(static_cast<std::size_t>(kTileBytes), 0) {}
    explicit TileData(const std::vector<uint8_t>& src) : pixels(src) {}
};

struct Layer {
    int32_t id = 0;
    bool visible = true;
    float opacity = 1.0f;
    int32_t blendMode = 0;
    bool alphaLock = false;
    bool clipped = false;
    std::unordered_map<TileKey, TileData, TileKeyHash> tiles;
    std::unordered_set<TileKey, TileKeyHash> dirtyTiles;
    std::unordered_set<TileKey, TileKeyHash> clearedTiles;
};

struct TileDelta {
    int32_t layerId = 0;
    TileKey key;
    bool hadBefore = false;
    bool hadAfter = false;
    std::vector<uint8_t> beforePixels;
    std::vector<uint8_t> afterPixels;
};

struct UndoEntry {
    std::vector<TileDelta> deltas;
    std::size_t byteSize = 0;
};

struct StrokeState {
    bool active = false;
    int32_t layerId = 0;
    uint32_t argb = 0xFF000000u;
    float baseSize = 8.0f;
    float baseOpacity = 1.0f;
    float hardness = 0.92f;
    float spacing = 0.12f;
    BrushMode mode = BrushMode::Paint;

    float lastX = 0.0f;
    float lastY = 0.0f;
    float smoothedX = 0.0f;
    float smoothedY = 0.0f;
    float lastPressure = 0.5f;
    float smoothedPressure = 0.5f;
    float lastTilt = 0.0f;
    float lastAzimuth = 0.0f;
    double lastTimestampMs = 0.0;
    int64_t dabCount = 0;
    uint32_t rngState = 0x9E3779B9u;

    // Carryover pigment for Smudge / Oil modes (linear premultiplied RGBA)
    bool carryInitialized = false;
    float carryR = 0.0f;
    float carryG = 0.0f;
    float carryB = 0.0f;
    float carryA = 0.0f;
};

struct BrushParams {
    StampKernel kernel = StampKernel::Round;
    float scatter = 0.0f;     // 0..1
    float taper = 0.3f;       // 0..1
    float flow = 1.0f;        // 0.05..1
    float grainAmount = 0.5f; // 0..1
    float wetMix = 0.0f;      // 0..1
    bool kmMix = false;
};

struct SelectionState {
    int32_t mode = 0; // 0=none, 1=rect, 2=ellipse, 3=lasso, 4=mask
    float x0 = 0.0f;
    float y0 = 0.0f;
    float x1 = 0.0f;
    float y1 = 0.0f;
    bool inverted = false;
    std::vector<Point2D> polygon;
    std::vector<uint8_t> mask; // canvasWidth * canvasHeight (0/1) for Magic Wand
    int32_t maskW = 0;
    int32_t maskH = 0;
};

struct PerspectiveState {
    int32_t mode = 0; // 0=off, 1=1pt, 2=2pt, 3=3pt, 4=isometric
    float horizonY = 0.45f;
    float vp1x = 0.50f, vp1y = 0.45f;
    float vp2x = 0.12f, vp2y = 0.45f;
    float vp3x = 0.50f, vp3y = 1.25f;
};

struct LayerSummary {
    int32_t id = 0;
    bool visible = true;
    float opacity = 1.0f;
    int32_t blendMode = 0;
    bool alphaLock = false;
    bool clipped = false;
    int32_t allocatedTiles = 0;
};

struct EngineStats {
    int32_t canvasWidth = 0;
    int32_t canvasHeight = 0;
    int32_t layerCount = 0;
    int32_t allocatedTiles = 0;
    int64_t memoryBytes = 0;
    int64_t totalDabsStamped = 0;
    int32_t dirtyTileCount = 0;
    int32_t undoCount = 0;
    int32_t redoCount = 0;
    int32_t paperPreset = 0;
    float paperStrength = 0.72f;
    uint32_t bgArgb = 0xFFF7F3EAu;
    bool bgTransparent = false;
    int32_t symmetryMode = 0;
    float stabilizer = 0.25f;
    float pressureGamma = 1.0f;
    uint64_t canvasGeneration = 0;
    SelectionState selection;
    PerspectiveState perspective;
};

/**
 * Sparse 256x256 tile-backed C++20 raster painting engine.
 * Supports 15 brush engines, Kubelka-Munk pigment mixing, smudge carryover,
 * 5 symmetry modes, alpha lock, clipping masks, 10 blend modes, flood fill,
 * shape drawing, eyedropper sampling, layer ops, 7 paper stocks, and undo/redo.
 */
class AtelierEngine {
public:
    AtelierEngine() = default;

    void initCanvas(int32_t width, int32_t height);
    int32_t createLayer();
    bool destroyLayer(int32_t layerId);
    bool clearLayer(int32_t layerId);
    int32_t duplicateLayer(int32_t layerId);
    bool mergeLayerDown(int32_t layerId);
    bool reorderLayer(int32_t fromIndex, int32_t toIndex);
    bool flipLayerHorizontal(int32_t layerId);
    bool flipLayerVertical(int32_t layerId);

    bool setLayerVisible(int32_t layerId, bool visible);
    bool setLayerOpacity(int32_t layerId, float opacity);
    bool setLayerBlendMode(int32_t layerId, int32_t blendMode);
    bool setLayerAlphaLock(int32_t layerId, bool alphaLock);
    bool setLayerClipped(int32_t layerId, bool clipped);

    void setPaperPreset(int32_t preset);
    void setPaperStrength(float strength);
    void setBackground(uint32_t argb, bool transparent);
    void setSymmetryMode(int32_t mode);
    void setStabilizer(float amount);
    void setPressureGamma(float gamma);
    void setBrushParams(const BrushParams& params);
    void setPerspectiveGuide(const PerspectiveState& state);
    int32_t getPaperPreset() const;

    bool beginStrokeEx(
        int32_t layerId,
        uint32_t argb,
        float size,
        float opacity,
        float hardness,
        float spacing,
        BrushMode mode,
        float x,
        float y,
        float pressure,
        float tilt,
        float azimuth,
        double timestampMs
    );

    int32_t moveStroke(
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs,
        float azimuth = 0.0f
    );

    void endStroke();

    bool fillAt(
        int32_t layerId,
        int32_t seedX,
        int32_t seedY,
        uint32_t argb,
        float tolerance,
        float opacity
    );

    bool drawShape(
        int32_t layerId,
        ShapeKind kind,
        uint32_t argb,
        float size,
        float opacity,
        float hardness,
        float x0,
        float y0,
        float x1,
        float y1
    );

    bool drawPrecisionShape(
        int32_t layerId,
        PrecisionShapeKind kind,
        uint32_t strokeArgb,
        uint32_t fillArgb,
        bool strokeEnabled,
        bool fillEnabled,
        float strokeWidth,
        float opacity,
        float cornerRadius,
        int32_t polygonSides,
        float x0,
        float y0,
        float x1,
        float y1
    );

    bool applyEffectToLayer(
        int32_t layerId,
        EffectKind kind,
        float p0,
        float p1,
        float p2,
        float p3,
        int32_t presetId
    );

    bool liquifyAt(
        int32_t layerId,
        LiquifyMode mode,
        float cx,
        float cy,
        float dx,
        float dy,
        float radius,
        float strength
    );

    bool transformLayer(
        int32_t layerId,
        float tx,
        float ty,
        float scaleX,
        float scaleY,
        float rotationRad
    );

    void setSelectionRect(float x0, float y0, float x1, float y1);
    void setSelectionEllipse(float x0, float y0, float x1, float y1);
    bool setSelectionLasso(const std::vector<Point2D>& points);
    bool setSelectionMagicWand(int32_t layerId, int32_t seedX, int32_t seedY, float tolerance);
    void invertSelection();
    void clearSelection();
    bool deleteInsideSelection(int32_t layerId);
    bool fillInsideSelection(int32_t layerId, uint32_t argb, float opacity);
    bool copySelection(int32_t layerId);
    bool cutSelection(int32_t layerId);
    bool pasteClipboard(int32_t layerId);

    // Non-destructive perspective warp (4-corner projective homography)
    bool warpLayerHomography(int32_t layerId, const Point2D dstQuad[4]);

    // Live adjustment LUT engines (Curves / Levels / HSL / Color Balance)
    bool applyLevelsAdjust(int32_t layerId, float blackPt, float gamma, float whitePt, float outBlack, float outWhite, float opacity);
    bool applyHslAdjust(int32_t layerId, float hueDeg, float satDelta, float lightDelta, float opacity);
    bool applyColorBalanceAdjust(int32_t layerId, float cyanRed, float magentaGreen, float yellowBlue, float opacity);
    bool applyCurvesPreset(int32_t layerId, int32_t presetId, float opacity);

    // Wet-on-wet watercolor moisture field
    void wetPaperSpot(float x, float y, float radius, float amount);
    void wetPaperAll(float amount);
    void dryPaperAll();
    bool applyWatercolorBloom(int32_t layerId, float wetness);

    // Vector ink layer recording & SVG export
    int32_t addVectorStroke(uint32_t argb, float size, float opacity, float taper, float streamline, const std::vector<VectorInkPoint>& pts);
    void clearVectorStrokes();
    int32_t getVectorStrokeCount() const;
    std::string exportVectorSvg() const;
    bool rasterizeVectorStrokesToLayer(int32_t layerId);

    // QuickShape auto-recognition + render onto layer
    std::string recognizeAndDrawQuickShape(int32_t layerId, const std::vector<Point2D>& rawPts, uint32_t argb, float strokeWidth, float opacity, bool fillShape);

    // Multi-layer Adobe Photoshop .PSD (8BPS) PackBits RLE encode/decode
    std::vector<uint8_t> exportPsdBytes() const;
    int32_t importPsdBytes(const uint8_t* data, std::size_t size);

    bool mergeVisibleLayers();
    bool flattenAllLayers();
    bool exportLayerRgba(int32_t layerId, std::vector<uint8_t>& outRgba, int32_t& outW, int32_t& outH) const;
    bool importLayerRgba(int32_t layerId, const uint8_t* rgba, int32_t width, int32_t height);

    uint32_t sampleCompositeColor(int32_t x, int32_t y) const;
    int32_t undoTiles();
    int32_t redoTiles();

    std::vector<int32_t> getDirtyTileCoords(int32_t layerId) const;
    bool readTileRgba(int32_t layerId, int32_t tx, int32_t ty, uint8_t* dst, std::size_t dstSize) const;
    void clearDirtyTiles(int32_t layerId);

    struct DirtyTileUpload {
        int32_t layerId = 0;
        int32_t tx = 0;
        int32_t ty = 0;
        bool exists = false;
        std::vector<uint8_t> pixels;
    };

    std::vector<DirtyTileUpload> consumeDirtyTileUploads();
    std::vector<LayerSummary> getLayerSummaries() const;
    EngineStats getStats() const;

    // Explicit export helper ONLY (never called on stroke/frame hot path)
    bool exportFlattenedRgba(std::vector<uint8_t>& outRgba, int32_t& outW, int32_t& outH) const;

    // Static spectral Kubelka-Munk two-color mix helper for UI Paint Dish
    static uint32_t mixColorsKubelkaMunk(uint32_t argbA, uint32_t argbB, float t) noexcept;

private:
    Layer* findLayerLocked(int32_t layerId);
    const Layer* findLayerLocked(int32_t layerId) const;
    void captureTileBeforeStrokeLocked(Layer& layer, const TileKey& key);
    void sampleRegionLocked(const Layer& layer, float cx, float cy, float radius, float& outR, float& outG, float& outB, float& outA) const;
    void commitUndoEntryLocked(UndoEntry entry);
    void finishPendingDeltasLocked(Layer& layer);
    float nextRandLocked() noexcept;
    bool isPixelSelectedLocked(int32_t x, int32_t y) const noexcept;
    bool extractLayerBufferLocked(const Layer& layer, std::vector<uint8_t>& out) const;
    void writeLayerBufferLocked(Layer& layer, const std::vector<uint8_t>& buf, bool recordUndo);

    void stampWithSymmetryLocked(
        Layer& layer,
        float cx,
        float cy,
        float radius,
        float alpha,
        float hardness,
        uint8_t srcR,
        uint8_t srcG,
        uint8_t srcB,
        float dirAngle,
        float tilt,
        BrushMode mode
    );

    void stampDabLocked(
        Layer& layer,
        float cx,
        float cy,
        float radius,
        float alpha,
        float hardness,
        uint8_t srcR,
        uint8_t srcG,
        uint8_t srcB,
        float dirAngle,
        float tilt,
        BrushMode mode
    );

    mutable std::mutex mutex_;
    int32_t canvasWidth_ = 2400;
    int32_t canvasHeight_ = 3200;
    int32_t nextLayerId_ = 1;
    std::vector<int32_t> layerOrder_;
    int64_t totalDabsStamped_ = 0;

    int32_t paperPreset_ = static_cast<int32_t>(PaperPreset::ColdPress);
    float paperStrength_ = 0.72f;
    uint32_t bgArgb_ = 0xFFF7F3EAu;
    bool bgTransparent_ = false;
    int32_t symmetryMode_ = static_cast<int32_t>(SymmetryMode::Off);
    float stabilizer_ = 0.25f;
    float pressureGamma_ = 1.0f;
    uint64_t canvasGeneration_ = 1;

    std::unordered_map<int32_t, Layer> layers_;
    StrokeState stroke_;
    BrushParams brushParams_;
    SelectionState selection_;
    PerspectiveState perspective_;

    std::unordered_map<TileKey, TileDelta, TileKeyHash> pendingStrokeDeltas_;
    std::deque<UndoEntry> undoStack_;
    std::deque<UndoEntry> redoStack_;
    std::size_t undoMemoryBytes_ = 0;

    std::vector<uint8_t> clipboardRgba_;
    int32_t clipboardW_ = 0;
    int32_t clipboardH_ = 0;
    WatercolorField watercolorField_;
    std::vector<VectorInkStroke> vectorStrokes_;
    int32_t nextVectorId_ = 1;
};

} // namespace atelier
