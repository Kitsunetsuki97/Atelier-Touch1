#pragma once

#include <cstdint>
#include <mutex>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace atelier {

constexpr int32_t kTileSize = 256;
constexpr int32_t kTileBytes = kTileSize * kTileSize * 4;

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
};

struct Layer {
    int32_t id = 0;
    bool visible = true;
    float opacity = 1.0f;
    std::unordered_map<TileKey, TileData, TileKeyHash> tiles;
    std::unordered_set<TileKey, TileKeyHash> dirtyTiles;
};

struct StrokeState {
    bool active = false;
    int32_t layerId = 0;
    uint32_t argb = 0xFF000000u;
    float baseSize = 8.0f;
    float baseOpacity = 1.0f;
    float hardness = 0.92f;
    float spacing = 0.12f;
    bool isEraser = false;

    float lastX = 0.0f;
    float lastY = 0.0f;
    float lastPressure = 0.5f;
    float smoothedPressure = 0.5f;
    float lastTilt = 0.0f;
    double lastTimestampMs = 0.0;
    int64_t dabCount = 0;
};

struct EngineStats {
    int32_t canvasWidth = 0;
    int32_t canvasHeight = 0;
    int32_t layerCount = 0;
    int32_t allocatedTiles = 0;
    int64_t memoryBytes = 0;
    int64_t totalDabsStamped = 0;
};

/**
 * Sparse 256x256 tile-backed C++20 raster painting engine.
 * Designed for low-latency S Pen / touch stroke stamping with zero GC pauses.
 */
class AtelierEngine {
public:
    AtelierEngine() = default;

    void initCanvas(int32_t width, int32_t height);
    int32_t createLayer();
    bool destroyLayer(int32_t layerId);
    bool clearLayer(int32_t layerId);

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

    int32_t moveStroke(
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs
    );

    void endStroke();

    std::vector<int32_t> getDirtyTileCoords(int32_t layerId) const;
    bool readTileRgba(int32_t layerId, int32_t tx, int32_t ty, uint8_t* dst, std::size_t dstSize) const;
    void clearDirtyTiles(int32_t layerId);

    EngineStats getStats() const;

private:
    Layer* findLayerLocked(int32_t layerId);
    const Layer* findLayerLocked(int32_t layerId) const;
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
        bool isEraser
    );

    mutable std::mutex mutex_;
    int32_t canvasWidth_ = 2048;
    int32_t canvasHeight_ = 2048;
    int32_t nextLayerId_ = 1;
    int64_t totalDabsStamped_ = 0;
    std::unordered_map<int32_t, Layer> layers_;
    StrokeState stroke_;
};

} // namespace atelier
