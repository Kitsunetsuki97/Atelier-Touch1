#pragma once

#include <cstdint>
#include <deque>
#include <mutex>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace atelier {

constexpr int32_t kTileSize = 256;
constexpr int32_t kTileBytes = kTileSize * kTileSize * 4;
constexpr std::size_t kMaxUndoEntries = 40;
constexpr std::size_t kMaxUndoBytes = 64u * 1024u * 1024u;

enum class BrushMode : int32_t {
    Paint = 0,
    Eraser = 1,
    Smudge = 2,
    PigmentKM = 3,
};

enum class PaperPreset : int32_t {
    Smooth = 0,
    ColdPress = 1,
    HotPress = 2,
    Charcoal = 3,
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
    bool isEraser = false;

    float lastX = 0.0f;
    float lastY = 0.0f;
    float lastPressure = 0.5f;
    float smoothedPressure = 0.5f;
    float lastTilt = 0.0f;
    float lastAzimuth = 0.0f;
    double lastTimestampMs = 0.0;
    int64_t dabCount = 0;

    // Carryover pigment for Smudge mode (premultiplied linear RGBA)
    bool carryInitialized = false;
    float carryR = 0.0f;
    float carryG = 0.0f;
    float carryB = 0.0f;
    float carryA = 0.0f;
};

struct LayerSummary {
    int32_t id = 0;
    bool visible = true;
    float opacity = 1.0f;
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
    uint64_t canvasGeneration = 0;
};

/**
 * Sparse 256x256 tile-backed C++20 raster painting engine.
 * Supports low-latency stylus stamping, smudge carryover, Kubelka-Munk
 * two-constant pigment mixing, and bounded per-tile undo/redo patches.
 */
class AtelierEngine {
public:
    AtelierEngine() = default;

    void initCanvas(int32_t width, int32_t height);
    int32_t createLayer();
    bool destroyLayer(int32_t layerId);
    bool clearLayer(int32_t layerId);
    bool setLayerVisible(int32_t layerId, bool visible);
    bool setLayerOpacity(int32_t layerId, float opacity);
    void setPaperPreset(int32_t preset);
    int32_t getPaperPreset() const;

    bool beginStroke(
        int32_t layerId,
        uint32_t argb,
        float size,
        float opacity,
        float hardness,
        float spacing,
        bool isEraser,
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs
    );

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

    int32_t undoTiles();
    int32_t redoTiles();

    std::vector<int32_t> getDirtyTileCoords(int32_t layerId) const;
    bool readTileRgba(int32_t layerId, int32_t tx, int32_t ty, uint8_t* dst, std::size_t dstSize) const;
    void clearDirtyTiles(int32_t layerId);

    /**
     * Collects dirty & removed tiles across all layers for zero-readback GPU upload.
     * Callback signature:
     *   onUpload(layerId, tx, ty, rgbaPtr) -> rgbaPtr is kTileBytes or nullptr if tile was removed
     */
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

    /**
     * Explicitly composites visible layers over paper background for export/share ONLY.
     * Never called on the interactive stroke or render hot path.
     */
    bool exportFlattenedRgba(std::vector<uint8_t>& outRgba, int32_t& outW, int32_t& outH) const;

private:
    Layer* findLayerLocked(int32_t layerId);
    const Layer* findLayerLocked(int32_t layerId) const;
    void captureTileBeforeStrokeLocked(Layer& layer, const TileKey& key);
    void sampleRegionLocked(const Layer& layer, float cx, float cy, float radius, float& outR, float& outG, float& outB, float& outA) const;
    void commitUndoEntryLocked(UndoEntry entry);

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
        BrushMode mode
    );

    mutable std::mutex mutex_;
    int32_t canvasWidth_ = 2480;
    int32_t canvasHeight_ = 3508;
    int32_t nextLayerId_ = 1;
    std::vector<int32_t> layerOrder_;
    int64_t totalDabsStamped_ = 0;
    int32_t paperPreset_ = static_cast<int32_t>(PaperPreset::ColdPress);
    uint64_t canvasGeneration_ = 1;

    std::unordered_map<int32_t, Layer> layers_;
    StrokeState stroke_;

    // Per-stroke pending undo snapshots
    std::unordered_map<TileKey, TileDelta, TileKeyHash> pendingStrokeDeltas_;
    std::deque<UndoEntry> undoStack_;
    std::deque<UndoEntry> redoStack_;
    std::size_t undoMemoryBytes_ = 0;
};

} // namespace atelier
