#include "atelier_engine.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace atelier {

namespace {

inline float clampf(float v, float lo, float hi) noexcept {
    return std::max(lo, std::min(hi, v));
}

inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) noexcept {
    return std::max(lo, std::min(hi, v));
}

inline uint8_t floatToByte(float v) noexcept {
    return static_cast<uint8_t>(clampf(v * 255.0f + 0.5f, 0.0f, 255.0f));
}

inline float smoothstep(float edge0, float edge1, float x) noexcept {
    if (edge1 <= edge0) return x >= edge1 ? 1.0f : 0.0f;
    const float t = clampf((x - edge0) / (edge1 - edge0), 0.0f, 1.0f);
    return t * t * (3.0f - 2.0f * t);
}

} // namespace

void AtelierEngine::initCanvas(int32_t width, int32_t height) {
    std::lock_guard<std::mutex> lock(mutex_);
    canvasWidth_ = clampi(width, 64, 8192);
    canvasHeight_ = clampi(height, 64, 8192);
    layers_.clear();
    nextLayerId_ = 1;
    totalDabsStamped_ = 0;
    stroke_ = StrokeState{};
}

int32_t AtelierEngine::createLayer() {
    std::lock_guard<std::mutex> lock(mutex_);
    const int32_t id = nextLayerId_++;
    Layer layer;
    layer.id = id;
    layers_.emplace(id, std::move(layer));
    return id;
}

bool AtelierEngine::destroyLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (stroke_.active && stroke_.layerId == layerId) {
        stroke_.active = false;
    }
    return layers_.erase(layerId) > 0;
}

bool AtelierEngine::clearLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    for (const auto& kv : layer->tiles) {
        layer->dirtyTiles.insert(kv.first);
    }
    layer->tiles.clear();
    return true;
}

Layer* AtelierEngine::findLayerLocked(int32_t layerId) {
    auto it = layers_.find(layerId);
    return it == layers_.end() ? nullptr : &it->second;
}

const Layer* AtelierEngine::findLayerLocked(int32_t layerId) const {
    auto it = layers_.find(layerId);
    return it == layers_.end() ? nullptr : &it->second;
}

void AtelierEngine::stampDabLocked(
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
) {
    if (alpha <= 0.001f || radius <= 0.1f) return;

    const float pad = radius + 1.0f;
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - pad)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - pad)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + pad)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + pad)), 0, canvasHeight_ - 1);
    if (x1 < x0 || y1 < y0) return;

    const float invR = 1.0f / radius;
    const float innerEdge = clampf(hardness, 0.0f, 0.99f);
    const float srcRf = static_cast<float>(srcR) * (1.0f / 255.0f);
    const float srcGf = static_cast<float>(srcG) * (1.0f / 255.0f);
    const float srcBf = static_cast<float>(srcB) * (1.0f / 255.0f);

    const int32_t startTx = x0 / kTileSize;
    const int32_t endTx = x1 / kTileSize;
    const int32_t startTy = y0 / kTileSize;
    const int32_t endTy = y1 / kTileSize;

    for (int32_t ty = startTy; ty <= endTy; ++ty) {
        const int32_t tileOriginY = ty * kTileSize;
        const int32_t py0 = std::max(y0, tileOriginY);
        const int32_t py1 = std::min(y1, tileOriginY + kTileSize - 1);

        for (int32_t tx = startTx; tx <= endTx; ++tx) {
            const int32_t tileOriginX = tx * kTileSize;
            const int32_t px0 = std::max(x0, tileOriginX);
            const int32_t px1 = std::min(x1, tileOriginX + kTileSize - 1);

            const TileKey key{tx, ty};
            auto it = layer.tiles.find(key);
            if (it == layer.tiles.end()) {
                if (isEraser) continue;
                it = layer.tiles.emplace(key, TileData{}).first;
            }
            uint8_t* pixels = it->second.pixels.data();
            bool modified = false;

            for (int32_t py = py0; py <= py1; ++py) {
                const float dy = (static_cast<float>(py) + 0.5f) - cy;
                const float dy2 = dy * dy;
                const int32_t ly = py - tileOriginY;
                uint8_t* rowPtr = pixels + (ly * kTileSize * 4);

                for (int32_t px = px0; px <= px1; ++px) {
                    const float dx = (static_cast<float>(px) + 0.5f) - cx;
                    const float dist2 = dx * dx + dy2;
                    if (dist2 > radius * radius) continue;

                    const float normDist = std::sqrt(dist2) * invR;
                    const float falloff = 1.0f - smoothstep(innerEdge, 1.0f, normDist);
                    const float a = alpha * falloff;
                    if (a <= 0.001f) continue;

                    uint8_t* p = rowPtr + ((px - tileOriginX) * 4);
                    const float invA = 1.0f - a;

                    if (isEraser) {
                        // destination-out on premultiplied RGBA
                        p[0] = floatToByte((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invA);
                        p[1] = floatToByte((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invA);
                        p[2] = floatToByte((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invA);
                        p[3] = floatToByte((static_cast<float>(p[3]) * (1.0f / 255.0f)) * invA);
                    } else {
                        // source-over on premultiplied RGBA
                        const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
                        const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
                        const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
                        const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);

                        p[0] = floatToByte(srcRf * a + dR * invA);
                        p[1] = floatToByte(srcGf * a + dG * invA);
                        p[2] = floatToByte(srcBf * a + dB * invA);
                        p[3] = floatToByte(a + dA * invA);
                    }
                    modified = true;
                }
            }

            if (modified) {
                layer.dirtyTiles.insert(key);
            }
        }
    }

    ++totalDabsStamped_;
    ++stroke_.dabCount;
}

bool AtelierEngine::beginStroke(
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
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;

    const float p = clampf(pressure > 0.0f ? pressure : 0.5f, 0.02f, 1.0f);
    stroke_ = StrokeState{};
    stroke_.active = true;
    stroke_.layerId = layerId;
    stroke_.argb = argb;
    stroke_.baseSize = clampf(size, 0.5f, 1024.0f);
    stroke_.baseOpacity = clampf(opacity, 0.01f, 1.0f);
    stroke_.hardness = clampf(hardness, 0.0f, 1.0f);
    stroke_.spacing = clampf(spacing, 0.02f, 1.0f);
    stroke_.isEraser = isEraser;
    stroke_.lastX = x;
    stroke_.lastY = y;
    stroke_.lastPressure = p;
    stroke_.smoothedPressure = p;
    stroke_.lastTilt = clampf(tilt, 0.0f, 1.0f);
    stroke_.lastTimestampMs = timestampMs;

    const uint8_t srcR = static_cast<uint8_t>((argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(argb & 0xFFu);
    const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * p));
    stampDabLocked(*layer, x, y, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, isEraser);
    return true;
}

int32_t AtelierEngine::moveStroke(
    float x,
    float y,
    float pressure,
    float tilt,
    double timestampMs
) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!stroke_.active) return 0;

    Layer* layer = findLayerLocked(stroke_.layerId);
    if (!layer) {
        stroke_.active = false;
        return 0;
    }

    const float dx = x - stroke_.lastX;
    const float dy = y - stroke_.lastY;
    const float dist = std::hypot(dx, dy);
    if (dist < 0.1f) return 0;

    const float dt = static_cast<float>(clampf(static_cast<float>(timestampMs - stroke_.lastTimestampMs), 1.0f, 64.0f));
    const float pTarget = clampf(pressure > 0.0f ? pressure : stroke_.smoothedPressure, 0.02f, 1.0f);
    const float pLerp = clampf(1.0f - std::exp(-dt / 10.0f), 0.15f, 0.92f);
    const float nextP = stroke_.smoothedPressure + (pTarget - stroke_.smoothedPressure) * pLerp;

    // Guarantee solid continuous overlap even on ultra-fast S Pen flicks (never dotted beads)
    const float baseStep = std::max(0.5f, stroke_.baseSize * stroke_.spacing);
    const float maxContinuousGap = std::max(0.55f, stroke_.baseSize * 0.25f);
    const float stepDist = std::min(baseStep, maxContinuousGap);
    const int32_t steps = clampi(static_cast<int32_t>(std::ceil(dist / stepDist)), 1, 512);

    const uint8_t srcR = static_cast<uint8_t>((stroke_.argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((stroke_.argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(stroke_.argb & 0xFFu);

    const float startX = stroke_.lastX;
    const float startY = stroke_.lastY;
    const float startP = stroke_.smoothedPressure;

    for (int32_t i = 1; i <= steps; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(steps);
        const float px = startX + dx * t;
        const float py = startY + dy * t;
        const float pp = startP + (nextP - startP) * t;
        const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * pp));
        stampDabLocked(*layer, px, py, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, stroke_.isEraser);
    }

    stroke_.lastX = x;
    stroke_.lastY = y;
    stroke_.lastPressure = pTarget;
    stroke_.smoothedPressure = nextP;
    stroke_.lastTilt = clampf(tilt, 0.0f, 1.0f);
    stroke_.lastTimestampMs = timestampMs;
    return steps;
}

void AtelierEngine::endStroke() {
    std::lock_guard<std::mutex> lock(mutex_);
    stroke_.active = false;
}

std::vector<int32_t> AtelierEngine::getDirtyTileCoords(int32_t layerId) const {
    std::lock_guard<std::mutex> lock(mutex_);
    std::vector<int32_t> out;
    const Layer* layer = findLayerLocked(layerId);
    if (!layer) return out;
    out.reserve(layer->dirtyTiles.size() * 2);
    for (const TileKey& key : layer->dirtyTiles) {
        out.push_back(key.tx);
        out.push_back(key.ty);
    }
    return out;
}

bool AtelierEngine::readTileRgba(
    int32_t layerId,
    int32_t tx,
    int32_t ty,
    uint8_t* dst,
    std::size_t dstSize
) const {
    if (!dst || dstSize < static_cast<std::size_t>(kTileBytes)) return false;
    std::lock_guard<std::mutex> lock(mutex_);
    const Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    auto it = layer->tiles.find(TileKey{tx, ty});
    if (it == layer->tiles.end()) {
        std::memset(dst, 0, static_cast<std::size_t>(kTileBytes));
        return true;
    }
    std::memcpy(dst, it->second.pixels.data(), static_cast<std::size_t>(kTileBytes));
    return true;
}

void AtelierEngine::clearDirtyTiles(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return;
    layer->dirtyTiles.clear();
}

EngineStats AtelierEngine::getStats() const {
    std::lock_guard<std::mutex> lock(mutex_);
    EngineStats stats;
    stats.canvasWidth = canvasWidth_;
    stats.canvasHeight = canvasHeight_;
    stats.layerCount = static_cast<int32_t>(layers_.size());
    stats.totalDabsStamped = totalDabsStamped_;
    int32_t tiles = 0;
    for (const auto& kv : layers_) {
        tiles += static_cast<int32_t>(kv.second.tiles.size());
    }
    stats.allocatedTiles = tiles;
    stats.memoryBytes = static_cast<int64_t>(tiles) * static_cast<int64_t>(kTileBytes);
    return stats;
}

} // namespace atelier
