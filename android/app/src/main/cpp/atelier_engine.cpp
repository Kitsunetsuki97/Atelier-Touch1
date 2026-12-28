#include "atelier_engine.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <queue>

namespace atelier {

namespace {

constexpr float kPi = 3.14159265358979323846f;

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

inline float srgbToLinear(float c) noexcept {
    return c <= 0.04045f ? c / 12.92f : std::pow((c + 0.055f) / 1.055f, 2.4f);
}

inline float linearToSrgb(float c) noexcept {
    c = clampf(c, 0.0f, 1.0f);
    return c <= 0.0031308f ? c * 12.92f : 1.055f * std::pow(c, 1.0f / 2.4f) - 0.055f;
}

inline float reflectanceToKS(float r) noexcept {
    const float rc = clampf(r, 0.001f, 0.999f);
    const float om = 1.0f - rc;
    return (om * om) / (2.0f * rc);
}

inline float ksToReflectance(float ks) noexcept {
    const float k = std::max(0.0f, ks);
    return clampf(1.0f + k - std::sqrt(k * k + 2.0f * k), 0.0f, 1.0f);
}

inline float hash21(int32_t x, int32_t y) noexcept {
    uint32_t h = static_cast<uint32_t>(x) * 374761393u + static_cast<uint32_t>(y) * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    h = h ^ (h >> 16);
    return static_cast<float>(h) * (1.0f / 4294967295.0f);
}

// Fast procedural paper tooth (0..1) in canvas coordinates for grain-aware brushes
inline float samplePaperTooth(int32_t preset, int32_t px, int32_t py) noexcept {
    switch (static_cast<PaperPreset>(preset)) {
        case PaperPreset::Smooth:
            return 0.92f + 0.08f * hash21(px, py);
        case PaperPreset::Sketch: {
            const float fine = hash21(px >> 1, py >> 1);
            const float rib = 0.5f + 0.5f * std::sin(static_cast<float>(py) * 0.65f);
            return clampf(0.55f + 0.30f * fine + 0.15f * rib, 0.0f, 1.0f);
        }
        case PaperPreset::HotPress: {
            const float n = hash21(px >> 1, py >> 1) * 0.6f + hash21(px, py) * 0.4f;
            return clampf(0.52f + 0.48f * n, 0.0f, 1.0f);
        }
        case PaperPreset::ColdPress: {
            const float c = hash21(px >> 2, py >> 2) * 0.55f + hash21(px >> 1, py >> 1) * 0.3f + hash21(px, py) * 0.15f;
            return clampf(0.28f + 0.72f * c, 0.0f, 1.0f);
        }
        case PaperPreset::RoughTorchon: {
            const float c = hash21(px >> 3, py >> 3) * 0.5f + hash21(px >> 1, py >> 1) * 0.35f + hash21(px, py) * 0.15f;
            return clampf(c * c * (3.0f - 2.0f * c), 0.0f, 1.0f);
        }
        case PaperPreset::CanvasWeave: {
            const float wx = std::sin(static_cast<float>(px & 7) * (kPi / 8.0f));
            const float wy = std::sin(static_cast<float>(py & 7) * (kPi / 8.0f));
            const bool chk = (((px >> 3) + (py >> 3)) & 1) == 0;
            const float t = chk ? wx * 0.75f + wy * 0.25f : wy * 0.75f + wx * 0.25f;
            return clampf(0.22f + 0.78f * t, 0.0f, 1.0f);
        }
        case PaperPreset::LaidCharcoal: {
            const float rib = 0.5f + 0.5f * std::sin(static_cast<float>(py) * 0.85f);
            const float g = hash21(px >> 1, py >> 1);
            return clampf(0.25f + 0.45f * rib + 0.30f * g, 0.0f, 1.0f);
        }
    }
    return 1.0f;
}

inline float blendChannel(int32_t mode, float s, float d) noexcept {
    switch (static_cast<BlendMode>(mode)) {
        case BlendMode::Normal: return s;
        case BlendMode::Multiply: return s * d;
        case BlendMode::ColorBurn: return s <= 0.001f ? 0.0f : clampf(1.0f - (1.0f - d) / s, 0.0f, 1.0f);
        case BlendMode::Screen: return 1.0f - (1.0f - s) * (1.0f - d);
        case BlendMode::Overlay: return d < 0.5f ? (2.0f * s * d) : (1.0f - 2.0f * (1.0f - s) * (1.0f - d));
        case BlendMode::SoftLight:
            return s <= 0.5f
                ? (d - (1.0f - 2.0f * s) * d * (1.0f - d))
                : (d + (2.0f * s - 1.0f) * (std::sqrt(std::max(0.0f, d)) - d));
        case BlendMode::Darken: return std::min(s, d);
        case BlendMode::Lighten: return std::max(s, d);
        case BlendMode::ColorDodge: return s >= 0.999f ? 1.0f : clampf(d / (1.0f - s), 0.0f, 1.0f);
        case BlendMode::Difference: return std::fabs(d - s);
    }
    return s;
}

inline void compositePixel(int32_t mode, float lOp, const uint8_t* srcPx, uint8_t* dstPx) noexcept {
    const float sA = (static_cast<float>(srcPx[3]) * (1.0f / 255.0f)) * lOp;
    if (sA <= 0.001f) return;
    const float sR_pm = (static_cast<float>(srcPx[0]) * (1.0f / 255.0f)) * lOp;
    const float sG_pm = (static_cast<float>(srcPx[1]) * (1.0f / 255.0f)) * lOp;
    const float sB_pm = (static_cast<float>(srcPx[2]) * (1.0f / 255.0f)) * lOp;

    const float dA = static_cast<float>(dstPx[3]) * (1.0f / 255.0f);
    const float dR_pm = static_cast<float>(dstPx[0]) * (1.0f / 255.0f);
    const float dG_pm = static_cast<float>(dstPx[1]) * (1.0f / 255.0f);
    const float dB_pm = static_cast<float>(dstPx[2]) * (1.0f / 255.0f);

    const float outA = sA + dA * (1.0f - sA);
    if (mode == 0 || dA <= 0.001f) {
        dstPx[0] = floatToByte(sR_pm + dR_pm * (1.0f - sA));
        dstPx[1] = floatToByte(sG_pm + dG_pm * (1.0f - sA));
        dstPx[2] = floatToByte(sB_pm + dB_pm * (1.0f - sA));
        dstPx[3] = floatToByte(outA);
        return;
    }

    const float sr = clampf(sR_pm / sA, 0.0f, 1.0f);
    const float sg = clampf(sG_pm / sA, 0.0f, 1.0f);
    const float sb = clampf(sB_pm / sA, 0.0f, 1.0f);
    const float dr = clampf(dR_pm / dA, 0.0f, 1.0f);
    const float dg = clampf(dG_pm / dA, 0.0f, 1.0f);
    const float db = clampf(dB_pm / dA, 0.0f, 1.0f);

    const float br = blendChannel(mode, sr, dr);
    const float bg = blendChannel(mode, sg, dg);
    const float bb = blendChannel(mode, sb, db);

    // Porter-Duff + W3C non-separable/separable blend equation in premultiplied form
    const float oR = (1.0f - dA) * sR_pm + (1.0f - sA) * dR_pm + sA * dA * br;
    const float oG = (1.0f - dA) * sG_pm + (1.0f - sA) * dG_pm + sA * dA * bg;
    const float oB = (1.0f - dA) * sB_pm + (1.0f - sA) * dB_pm + sA * dA * bb;
    dstPx[0] = floatToByte(oR);
    dstPx[1] = floatToByte(oG);
    dstPx[2] = floatToByte(oB);
    dstPx[3] = floatToByte(outA);
}

} // namespace

uint32_t AtelierEngine::mixColorsKubelkaMunk(uint32_t argbA, uint32_t argbB, float t) noexcept {
    const float wB = clampf(t, 0.0f, 1.0f);
    const float wA = 1.0f - wB;
    const float aR = clampf(srgbToLinear(static_cast<float>((argbA >> 16) & 0xFFu) / 255.0f), 0.04f, 0.99f);
    const float aG = clampf(srgbToLinear(static_cast<float>((argbA >> 8) & 0xFFu) / 255.0f), 0.04f, 0.99f);
    const float aB = clampf(srgbToLinear(static_cast<float>(argbA & 0xFFu) / 255.0f), 0.04f, 0.99f);
    const float bR = clampf(srgbToLinear(static_cast<float>((argbB >> 16) & 0xFFu) / 255.0f), 0.04f, 0.99f);
    const float bG = clampf(srgbToLinear(static_cast<float>((argbB >> 8) & 0xFFu) / 255.0f), 0.04f, 0.99f);
    const float bB = clampf(srgbToLinear(static_cast<float>(argbB & 0xFFu) / 255.0f), 0.04f, 0.99f);

    const uint32_t outR = floatToByte(linearToSrgb(ksToReflectance(reflectanceToKS(aR) * wA + reflectanceToKS(bR) * wB)));
    const uint32_t outG = floatToByte(linearToSrgb(ksToReflectance(reflectanceToKS(aG) * wA + reflectanceToKS(bG) * wB)));
    const uint32_t outB = floatToByte(linearToSrgb(ksToReflectance(reflectanceToKS(aB) * wA + reflectanceToKS(bB) * wB)));
    return 0xFF000000u | (outR << 16) | (outG << 8) | outB;
}

float AtelierEngine::nextRandLocked() noexcept {
    uint32_t x = stroke_.rngState;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    stroke_.rngState = x ? x : 0xA341316Cu;
    return static_cast<float>(x & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

void AtelierEngine::initCanvas(int32_t width, int32_t height) {
    std::lock_guard<std::mutex> lock(mutex_);
    canvasWidth_ = clampi(width, 64, 8192);
    canvasHeight_ = clampi(height, 64, 8192);
    layers_.clear();
    layerOrder_.clear();
    pendingStrokeDeltas_.clear();
    undoStack_.clear();
    redoStack_.clear();
    undoMemoryBytes_ = 0;
    nextLayerId_ = 1;
    totalDabsStamped_ = 0;
    stroke_ = StrokeState{};
    ++canvasGeneration_;
}

int32_t AtelierEngine::createLayer() {
    std::lock_guard<std::mutex> lock(mutex_);
    const int32_t id = nextLayerId_++;
    Layer layer;
    layer.id = id;
    layers_.emplace(id, std::move(layer));
    layerOrder_.push_back(id);
    return id;
}

bool AtelierEngine::destroyLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (layers_.size() <= 1) return false;
    if (stroke_.active && stroke_.layerId == layerId) {
        stroke_.active = false;
        pendingStrokeDeltas_.clear();
    }
    if (layers_.erase(layerId) == 0) return false;
    layerOrder_.erase(std::remove(layerOrder_.begin(), layerOrder_.end(), layerId), layerOrder_.end());
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::clearLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    if (layer->tiles.empty()) return true;

    UndoEntry entry;
    entry.deltas.reserve(layer->tiles.size());
    for (const auto& kv : layer->tiles) {
        TileDelta delta;
        delta.layerId = layerId;
        delta.key = kv.first;
        delta.hadBefore = true;
        delta.hadAfter = false;
        delta.beforePixels = kv.second.pixels;
        entry.byteSize += delta.beforePixels.size();
        entry.deltas.push_back(std::move(delta));
        layer->clearedTiles.insert(kv.first);
        layer->dirtyTiles.erase(kv.first);
    }
    layer->tiles.clear();
    commitUndoEntryLocked(std::move(entry));
    return true;
}

int32_t AtelierEngine::duplicateLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    const Layer* src = findLayerLocked(layerId);
    if (!src) return 0;
    const int32_t newId = nextLayerId_++;
    Layer copy;
    copy.id = newId;
    copy.visible = src->visible;
    copy.opacity = src->opacity;
    copy.blendMode = src->blendMode;
    copy.alphaLock = src->alphaLock;
    copy.clipped = src->clipped;
    copy.tiles = src->tiles;
    for (const auto& kv : copy.tiles) {
        copy.dirtyTiles.insert(kv.first);
    }
    layers_.emplace(newId, std::move(copy));
    auto it = std::find(layerOrder_.begin(), layerOrder_.end(), layerId);
    if (it != layerOrder_.end()) {
        layerOrder_.insert(it + 1, newId);
    } else {
        layerOrder_.push_back(newId);
    }
    return newId;
}

bool AtelierEngine::mergeLayerDown(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    auto it = std::find(layerOrder_.begin(), layerOrder_.end(), layerId);
    if (it == layerOrder_.end() || it == layerOrder_.begin()) return false;
    const int32_t lowerId = *(it - 1);
    Layer* upper = findLayerLocked(layerId);
    Layer* lower = findLayerLocked(lowerId);
    if (!upper || !lower) return false;

    if (upper->visible && upper->opacity > 0.001f) {
        for (const auto& kv : upper->tiles) {
            auto lowIt = lower->tiles.find(kv.first);
            if (lowIt == lower->tiles.end()) {
                lowIt = lower->tiles.emplace(kv.first, TileData{}).first;
            }
            const uint8_t* src = kv.second.pixels.data();
            uint8_t* dst = lowIt->second.pixels.data();
            for (int32_t i = 0; i < kTileSize * kTileSize; ++i) {
                compositePixel(upper->blendMode, upper->opacity, src + i * 4, dst + i * 4);
            }
            lower->dirtyTiles.insert(kv.first);
            lower->clearedTiles.erase(kv.first);
        }
    }

    layers_.erase(layerId);
    layerOrder_.erase(it);
    undoStack_.clear();
    redoStack_.clear();
    undoMemoryBytes_ = 0;
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::reorderLayer(int32_t fromIndex, int32_t toIndex) {
    std::lock_guard<std::mutex> lock(mutex_);
    const int32_t n = static_cast<int32_t>(layerOrder_.size());
    if (fromIndex < 0 || fromIndex >= n || toIndex < 0 || toIndex >= n || fromIndex == toIndex) {
        return false;
    }
    const int32_t id = layerOrder_[static_cast<std::size_t>(fromIndex)];
    layerOrder_.erase(layerOrder_.begin() + fromIndex);
    layerOrder_.insert(layerOrder_.begin() + toIndex, id);
    return true;
}

bool AtelierEngine::flipLayerHorizontal(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->tiles.empty()) return false;

    std::unordered_map<TileKey, TileData, TileKeyHash> next;
    for (const auto& kv : layer->tiles) {
        const int32_t ox = kv.first.tx * kTileSize;
        const int32_t oy = kv.first.ty * kTileSize;
        const uint8_t* src = kv.second.pixels.data();
        for (int32_t ly = 0; ly < kTileSize; ++ly) {
            const int32_t py = oy + ly;
            if (py < 0 || py >= canvasHeight_) continue;
            for (int32_t lx = 0; lx < kTileSize; ++lx) {
                const uint8_t* sp = src + (ly * kTileSize + lx) * 4;
                if (sp[3] == 0) continue;
                const int32_t px = (canvasWidth_ - 1) - (ox + lx);
                if (px < 0 || px >= canvasWidth_) continue;
                const TileKey dstKey{px / kTileSize, py / kTileSize};
                auto& dstTile = next[dstKey];
                const int32_t dIdx = ((py - dstKey.ty * kTileSize) * kTileSize + (px - dstKey.tx * kTileSize)) * 4;
                std::memcpy(dstTile.pixels.data() + dIdx, sp, 4);
            }
        }
    }
    for (const auto& kv : layer->tiles) layer->clearedTiles.insert(kv.first);
    layer->tiles = std::move(next);
    layer->dirtyTiles.clear();
    for (const auto& kv : layer->tiles) {
        layer->clearedTiles.erase(kv.first);
        layer->dirtyTiles.insert(kv.first);
    }
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::flipLayerVertical(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->tiles.empty()) return false;

    std::unordered_map<TileKey, TileData, TileKeyHash> next;
    for (const auto& kv : layer->tiles) {
        const int32_t ox = kv.first.tx * kTileSize;
        const int32_t oy = kv.first.ty * kTileSize;
        const uint8_t* src = kv.second.pixels.data();
        for (int32_t ly = 0; ly < kTileSize; ++ly) {
            const int32_t py = (canvasHeight_ - 1) - (oy + ly);
            if (py < 0 || py >= canvasHeight_) continue;
            for (int32_t lx = 0; lx < kTileSize; ++lx) {
                const uint8_t* sp = src + (ly * kTileSize + lx) * 4;
                if (sp[3] == 0) continue;
                const int32_t px = ox + lx;
                if (px < 0 || px >= canvasWidth_) continue;
                const TileKey dstKey{px / kTileSize, py / kTileSize};
                auto& dstTile = next[dstKey];
                const int32_t dIdx = ((py - dstKey.ty * kTileSize) * kTileSize + (px - dstKey.tx * kTileSize)) * 4;
                std::memcpy(dstTile.pixels.data() + dIdx, sp, 4);
            }
        }
    }
    for (const auto& kv : layer->tiles) layer->clearedTiles.insert(kv.first);
    layer->tiles = std::move(next);
    layer->dirtyTiles.clear();
    for (const auto& kv : layer->tiles) {
        layer->clearedTiles.erase(kv.first);
        layer->dirtyTiles.insert(kv.first);
    }
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::setLayerVisible(int32_t layerId, bool visible) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->visible = visible;
    return true;
}

bool AtelierEngine::setLayerOpacity(int32_t layerId, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->opacity = clampf(opacity, 0.0f, 1.0f);
    return true;
}

bool AtelierEngine::setLayerBlendMode(int32_t layerId, int32_t blendMode) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->blendMode = clampi(blendMode, 0, 9);
    return true;
}

bool AtelierEngine::setLayerAlphaLock(int32_t layerId, bool alphaLock) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->alphaLock = alphaLock;
    return true;
}

bool AtelierEngine::setLayerClipped(int32_t layerId, bool clipped) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->clipped = clipped;
    return true;
}

void AtelierEngine::setPaperPreset(int32_t preset) {
    std::lock_guard<std::mutex> lock(mutex_);
    paperPreset_ = clampi(preset, 0, 6);
}

void AtelierEngine::setPaperStrength(float strength) {
    std::lock_guard<std::mutex> lock(mutex_);
    paperStrength_ = clampf(strength, 0.0f, 1.2f);
}

void AtelierEngine::setBackground(uint32_t argb, bool transparent) {
    std::lock_guard<std::mutex> lock(mutex_);
    bgArgb_ = argb | 0xFF000000u;
    bgTransparent_ = transparent;
}

void AtelierEngine::setSymmetryMode(int32_t mode) {
    std::lock_guard<std::mutex> lock(mutex_);
    symmetryMode_ = clampi(mode, 0, 4);
}

void AtelierEngine::setStabilizer(float amount) {
    std::lock_guard<std::mutex> lock(mutex_);
    stabilizer_ = clampf(amount, 0.0f, 0.92f);
}

void AtelierEngine::setPressureGamma(float gamma) {
    std::lock_guard<std::mutex> lock(mutex_);
    pressureGamma_ = clampf(gamma, 0.35f, 2.4f);
}

int32_t AtelierEngine::getPaperPreset() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return paperPreset_;
}

Layer* AtelierEngine::findLayerLocked(int32_t layerId) {
    auto it = layers_.find(layerId);
    return it == layers_.end() ? nullptr : &it->second;
}

const Layer* AtelierEngine::findLayerLocked(int32_t layerId) const {
    auto it = layers_.find(layerId);
    return it == layers_.end() ? nullptr : &it->second;
}

void AtelierEngine::captureTileBeforeStrokeLocked(Layer& layer, const TileKey& key) {
    if (pendingStrokeDeltas_.find(key) != pendingStrokeDeltas_.end()) return;
    TileDelta delta;
    delta.layerId = layer.id;
    delta.key = key;
    auto it = layer.tiles.find(key);
    if (it != layer.tiles.end()) {
        delta.hadBefore = true;
        delta.beforePixels = it->second.pixels;
    }
    pendingStrokeDeltas_.emplace(key, std::move(delta));
}

void AtelierEngine::commitUndoEntryLocked(UndoEntry entry) {
    if (entry.deltas.empty()) return;
    redoStack_.clear();
    undoMemoryBytes_ += entry.byteSize;
    undoStack_.push_back(std::move(entry));
    while (undoStack_.size() > kMaxUndoEntries || (undoMemoryBytes_ > kMaxUndoBytes && undoStack_.size() > 1)) {
        undoMemoryBytes_ -= undoStack_.front().byteSize;
        undoStack_.pop_front();
    }
}

void AtelierEngine::finishPendingDeltasLocked(Layer& layer) {
    if (pendingStrokeDeltas_.empty()) return;
    UndoEntry entry;
    entry.deltas.reserve(pendingStrokeDeltas_.size());
    for (auto& kv : pendingStrokeDeltas_) {
        TileDelta delta = std::move(kv.second);
        auto it = layer.tiles.find(delta.key);
        if (it != layer.tiles.end()) {
            delta.hadAfter = true;
            delta.afterPixels = it->second.pixels;
        } else {
            delta.hadAfter = false;
        }
        entry.byteSize += delta.beforePixels.size() + delta.afterPixels.size();
        entry.deltas.push_back(std::move(delta));
    }
    commitUndoEntryLocked(std::move(entry));
    pendingStrokeDeltas_.clear();
}

void AtelierEngine::sampleRegionLocked(
    const Layer& layer,
    float cx,
    float cy,
    float radius,
    float& outR,
    float& outG,
    float& outB,
    float& outA
) const {
    const float sampleR = std::max(1.0f, radius * 0.65f);
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - sampleR)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - sampleR)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + sampleR)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + sampleR)), 0, canvasHeight_ - 1);
    const int32_t stride = std::max(1, static_cast<int32_t>(sampleR * 0.45f));

    float sumR = 0.0f, sumG = 0.0f, sumB = 0.0f, sumA = 0.0f;
    int32_t count = 0;

    for (int32_t py = y0; py <= y1; py += stride) {
        const int32_t ty = py / kTileSize;
        const int32_t ly = py - ty * kTileSize;
        for (int32_t px = x0; px <= x1; px += stride) {
            const int32_t tx = px / kTileSize;
            const int32_t lx = px - tx * kTileSize;
            auto it = layer.tiles.find(TileKey{tx, ty});
            if (it != layer.tiles.end()) {
                const uint8_t* p = it->second.pixels.data() + (ly * kTileSize + lx) * 4;
                sumR += srgbToLinear(static_cast<float>(p[0]) * (1.0f / 255.0f));
                sumG += srgbToLinear(static_cast<float>(p[1]) * (1.0f / 255.0f));
                sumB += srgbToLinear(static_cast<float>(p[2]) * (1.0f / 255.0f));
                sumA += static_cast<float>(p[3]) * (1.0f / 255.0f);
            }
            ++count;
        }
    }

    if (count > 0) {
        const float inv = 1.0f / static_cast<float>(count);
        outR = sumR * inv;
        outG = sumG * inv;
        outB = sumB * inv;
        outA = sumA * inv;
    } else {
        outR = outG = outB = outA = 0.0f;
    }
}

void AtelierEngine::stampWithSymmetryLocked(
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
) {
    stampDabLocked(layer, cx, cy, radius, alpha, hardness, srcR, srcG, srcB, dirAngle, tilt, mode);

    const float halfW = static_cast<float>(canvasWidth_) * 0.5f;
    const float halfH = static_cast<float>(canvasHeight_) * 0.5f;
    const float dx = cx - halfW;
    const float dy = cy - halfH;

    switch (static_cast<SymmetryMode>(symmetryMode_)) {
        case SymmetryMode::Off:
            break;
        case SymmetryMode::Vertical:
            stampDabLocked(layer, halfW - dx, cy, radius, alpha, hardness, srcR, srcG, srcB, kPi - dirAngle, tilt, mode);
            break;
        case SymmetryMode::Horizontal:
            stampDabLocked(layer, cx, halfH - dy, radius, alpha, hardness, srcR, srcG, srcB, -dirAngle, tilt, mode);
            break;
        case SymmetryMode::Quadrant:
            stampDabLocked(layer, halfW - dx, cy, radius, alpha, hardness, srcR, srcG, srcB, kPi - dirAngle, tilt, mode);
            stampDabLocked(layer, cx, halfH - dy, radius, alpha, hardness, srcR, srcG, srcB, -dirAngle, tilt, mode);
            stampDabLocked(layer, halfW - dx, halfH - dy, radius, alpha, hardness, srcR, srcG, srcB, dirAngle + kPi, tilt, mode);
            break;
        case SymmetryMode::Radial8: {
            for (int32_t k = 1; k < 8; ++k) {
                const float ang = static_cast<float>(k) * (kPi * 0.25f);
                const float c = std::cos(ang);
                const float s = std::sin(ang);
                const float rx = halfW + dx * c - dy * s;
                const float ry = halfH + dx * s + dy * c;
                stampDabLocked(layer, rx, ry, radius, alpha, hardness, srcR, srcG, srcB, dirAngle + ang, tilt, mode);
            }
            break;
        }
    }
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
    float dirAngle,
    float tilt,
    BrushMode mode
) {
    if (alpha <= 0.001f || radius <= 0.1f) return;

    // Scatter modes offset individual droplets/mist stamps slightly around the cursor
    if (mode == BrushMode::Splatter) {
        const float jitterR = radius * (0.4f + nextRandLocked() * 1.9f);
        const float jitterA = nextRandLocked() * (2.0f * kPi);
        cx += std::cos(jitterA) * jitterR;
        cy += std::sin(jitterA) * jitterR;
        radius = std::max(0.8f, radius * (0.18f + nextRandLocked() * 0.45f));
    }

    const bool isAnisotropic = (mode == BrushMode::Calligraphy || mode == BrushMode::Marker);
    const float nibAngle = (mode == BrushMode::Calligraphy) ? -0.61f : dirAngle;
    const float cosA = std::cos(-nibAngle);
    const float sinA = std::sin(-nibAngle);
    const float aspectY = (mode == BrushMode::Calligraphy) ? 0.34f : (mode == BrushMode::Marker ? 0.45f : 1.0f);

    const float pad = radius + 1.5f;
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - pad)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - pad)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + pad)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + pad)), 0, canvasHeight_ - 1);
    if (x1 < x0 || y1 < y0) return;

    const float invR = 1.0f / radius;
    const float radius2 = radius * radius;
    const float innerEdge = clampf(
        mode == BrushMode::Airbrush ? 0.0f : (mode == BrushMode::Rotring ? 0.92f : hardness),
        0.0f,
        0.99f
    );
    const bool useGrain = (
        mode == BrushMode::Pencil ||
        mode == BrushMode::Charcoal ||
        mode == BrushMode::Pastel ||
        mode == BrushMode::Watercolor ||
        mode == BrushMode::Acrylic
    );
    const bool useBristle = (mode == BrushMode::Oil || mode == BrushMode::Acrylic);
    const bool useKM = (mode == BrushMode::PigmentKM || mode == BrushMode::Oil || mode == BrushMode::Watercolor);

    const float srcRf = static_cast<float>(srcR) * (1.0f / 255.0f);
    const float srcGf = static_cast<float>(srcG) * (1.0f / 255.0f);
    const float srcBf = static_cast<float>(srcB) * (1.0f / 255.0f);

    const float srcRLin = srgbToLinear(srcRf);
    const float srcGLin = srgbToLinear(srcGf);
    const float srcBLin = srgbToLinear(srcBf);
    const float srcKSR = reflectanceToKS(srcRLin);
    const float srcKSG = reflectanceToKS(srcGLin);
    const float srcKSB = reflectanceToKS(srcBLin);

    float smudgeR = 0.0f, smudgeG = 0.0f, smudgeB = 0.0f, smudgeA = 0.0f;
    if (mode == BrushMode::Smudge) {
        sampleRegionLocked(layer, cx, cy, radius, smudgeR, smudgeG, smudgeB, smudgeA);
        if (!stroke_.carryInitialized) {
            stroke_.carryR = smudgeR;
            stroke_.carryG = smudgeG;
            stroke_.carryB = smudgeB;
            stroke_.carryA = smudgeA;
            stroke_.carryInitialized = true;
        } else {
            const float pickup = 0.28f;
            stroke_.carryR += (smudgeR - stroke_.carryR) * pickup;
            stroke_.carryG += (smudgeG - stroke_.carryG) * pickup;
            stroke_.carryB += (smudgeB - stroke_.carryB) * pickup;
            stroke_.carryA += (smudgeA - stroke_.carryA) * pickup;
        }
        smudgeR = linearToSrgb(stroke_.carryA > 0.002f ? stroke_.carryR / stroke_.carryA : 0.0f);
        smudgeG = linearToSrgb(stroke_.carryA > 0.002f ? stroke_.carryG / stroke_.carryA : 0.0f);
        smudgeB = linearToSrgb(stroke_.carryA > 0.002f ? stroke_.carryB / stroke_.carryA : 0.0f);
        smudgeA = clampf(stroke_.carryA, 0.0f, 1.0f);
        if (smudgeA <= 0.002f) {
            ++totalDabsStamped_;
            ++stroke_.dabCount;
            return;
        }
    }

    const int32_t startTx = x0 / kTileSize;
    const int32_t endTx = x1 / kTileSize;
    const int32_t startTy = y0 / kTileSize;
    const int32_t endTy = y1 / kTileSize;
    const float effAlpha = (mode == BrushMode::Airbrush)
        ? alpha * 0.22f
        : (mode == BrushMode::Marker ? alpha * 0.34f : (mode == BrushMode::Watercolor ? alpha * 0.28f : alpha));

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
                if (mode == BrushMode::Eraser || layer.alphaLock) continue;
                captureTileBeforeStrokeLocked(layer, key);
                it = layer.tiles.emplace(key, TileData{}).first;
                layer.clearedTiles.erase(key);
            } else {
                captureTileBeforeStrokeLocked(layer, key);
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
                    float dist2 = dx * dx + dy2;
                    float normDist = 0.0f;

                    if (isAnisotropic) {
                        const float rx = dx * cosA - dy * sinA;
                        const float ry = (dx * sinA + dy * cosA) / aspectY;
                        dist2 = rx * rx + ry * ry;
                        if (dist2 > radius2) continue;
                        normDist = std::sqrt(dist2) * invR;
                    } else {
                        if (dist2 > radius2) continue;
                        normDist = std::sqrt(dist2) * invR;
                    }

                    float falloff = 1.0f - smoothstep(innerEdge, 1.0f, normDist);

                    // Watercolor capillary edge pigment bloom
                    if (mode == BrushMode::Watercolor) {
                        const float edgeRing = 1.0f + 0.42f * smoothstep(0.62f, 0.90f, normDist) * (1.0f - smoothstep(0.90f, 1.0f, normDist));
                        falloff *= edgeRing;
                    }
                    // Directional bristle modulation for Oil & Acrylic
                    if (useBristle) {
                        const float br = dx * -std::sin(dirAngle) + dy * std::cos(dirAngle);
                        const float streak = 0.65f + 0.35f * std::sin(br * 1.45f);
                        falloff *= streak;
                    }
                    // Paper tooth interaction for Pencil, Charcoal, Pastel, Watercolor, Acrylic
                    if (useGrain) {
                        const float tooth = samplePaperTooth(paperPreset_, px, py);
                        const float threshold = (mode == BrushMode::Charcoal || mode == BrushMode::Pastel)
                            ? (0.28f + 0.42f * (1.0f - effAlpha))
                            : (mode == BrushMode::Pencil ? 0.16f + tilt * 0.25f : 0.0f);
                        const float gMask = mode == BrushMode::Watercolor
                            ? (0.72f + 0.38f * tooth)
                            : clampf((tooth - threshold) / std::max(0.08f, 1.0f - threshold), 0.12f, 1.0f);
                        falloff *= gMask;
                    }

                    const float a = clampf(effAlpha * falloff, 0.0f, 1.0f);
                    if (a <= 0.001f) continue;

                    uint8_t* p = rowPtr + ((px - tileOriginX) * 4);
                    const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
                    if (layer.alphaLock && dA <= 0.001f) continue;

                    const float invA = 1.0f - a;

                    if (mode == BrushMode::Eraser) {
                        if (layer.alphaLock) continue;
                        p[0] = floatToByte((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invA);
                        p[1] = floatToByte((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invA);
                        p[2] = floatToByte((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invA);
                        p[3] = floatToByte(dA * invA);
                    } else if (mode == BrushMode::Smudge) {
                        const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
                        const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
                        const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
                        const float blend = a * 0.65f;
                        const float invBlend = 1.0f - blend;
                        const float nextA = layer.alphaLock ? dA : (smudgeA * blend + dA * invBlend);
                        p[0] = floatToByte((smudgeR * smudgeA) * blend + dR * invBlend);
                        p[1] = floatToByte((smudgeG * smudgeA) * blend + dG * invBlend);
                        p[2] = floatToByte((smudgeB * smudgeA) * blend + dB * invBlend);
                        p[3] = floatToByte(nextA);
                    } else if (useKM) {
                        if (dA <= 0.005f) {
                            p[0] = floatToByte(srcRf * a);
                            p[1] = floatToByte(srcGf * a);
                            p[2] = floatToByte(srcBf * a);
                            p[3] = floatToByte(a);
                        } else {
                            const float invDA = 1.0f / dA;
                            const float dstRLin = srgbToLinear(clampf((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));
                            const float dstGLin = srgbToLinear(clampf((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));
                            const float dstBLin = srgbToLinear(clampf((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));

                            const float outA = layer.alphaLock ? dA : (a + dA * invA);
                            const float mixW = a / std::max(0.001f, a + dA * invA);
                            const float dstW = 1.0f - mixW;
                            const float mR = linearToSrgb(ksToReflectance(srcKSR * mixW + reflectanceToKS(dstRLin) * dstW));
                            const float mG = linearToSrgb(ksToReflectance(srcKSG * mixW + reflectanceToKS(dstGLin) * dstW));
                            const float mB = linearToSrgb(ksToReflectance(srcKSB * mixW + reflectanceToKS(dstBLin) * dstW));

                            p[0] = floatToByte(mR * outA);
                            p[1] = floatToByte(mG * outA);
                            p[2] = floatToByte(mB * outA);
                            p[3] = floatToByte(outA);
                        }
                    } else {
                        const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
                        const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
                        const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
                        const float outA = layer.alphaLock ? dA : (a + dA * invA);
                        if (layer.alphaLock) {
                            const float k = a;
                            const float invK = 1.0f - k;
                            p[0] = floatToByte(srcRf * outA * k + dR * invK);
                            p[1] = floatToByte(srcGf * outA * k + dG * invK);
                            p[2] = floatToByte(srcBf * outA * k + dB * invK);
                            p[3] = floatToByte(outA);
                        } else {
                            p[0] = floatToByte(srcRf * a + dR * invA);
                            p[1] = floatToByte(srcGf * a + dG * invA);
                            p[2] = floatToByte(srcBf * a + dB * invA);
                            p[3] = floatToByte(outA);
                        }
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

bool AtelierEngine::beginStrokeEx(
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
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible) return false;

    pendingStrokeDeltas_.clear();

    const float rawP = clampf(pressure > 0.0f ? pressure : 0.5f, 0.02f, 1.0f);
    const float p = std::pow(rawP, pressureGamma_);
    stroke_ = StrokeState{};
    stroke_.active = true;
    stroke_.layerId = layerId;
    stroke_.argb = argb;
    stroke_.baseSize = clampf(size, 0.5f, 1024.0f);
    stroke_.baseOpacity = clampf(opacity, 0.01f, 1.0f);
    stroke_.hardness = clampf(hardness, 0.0f, 1.0f);
    stroke_.spacing = clampf(spacing, 0.02f, 1.0f);
    stroke_.mode = mode;
    stroke_.lastX = x;
    stroke_.lastY = y;
    stroke_.smoothedX = x;
    stroke_.smoothedY = y;
    stroke_.lastPressure = p;
    stroke_.smoothedPressure = p;
    stroke_.lastTilt = clampf(tilt, 0.0f, 1.0f);
    stroke_.lastAzimuth = azimuth;
    stroke_.lastTimestampMs = timestampMs;
    stroke_.rngState = static_cast<uint32_t>(timestampMs * 100.0) ^ 0x9E3779B9u;

    const uint8_t srcR = static_cast<uint8_t>((argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(argb & 0xFFu);
    const float tiltBoost = (mode == BrushMode::Pencil || mode == BrushMode::Charcoal)
        ? (1.0f + stroke_.lastTilt * 1.15f)
        : (1.0f + stroke_.lastTilt * 0.35f);
    const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * p) * tiltBoost);
    stampWithSymmetryLocked(*layer, x, y, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, azimuth, stroke_.lastTilt, mode);
    return true;
}

int32_t AtelierEngine::moveStroke(
    float x,
    float y,
    float pressure,
    float tilt,
    double timestampMs,
    float azimuth
) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!stroke_.active) return 0;

    Layer* layer = findLayerLocked(stroke_.layerId);
    if (!layer) {
        stroke_.active = false;
        pendingStrokeDeltas_.clear();
        return 0;
    }

    // Apply stroke stabilizer (exponential moving average / lazy feel)
    const float posAlpha = 1.0f - clampf(stabilizer_, 0.0f, 0.90f);
    const float nextX = stroke_.smoothedX + (x - stroke_.smoothedX) * posAlpha;
    const float nextY = stroke_.smoothedY + (y - stroke_.smoothedY) * posAlpha;

    const float dx = nextX - stroke_.lastX;
    const float dy = nextY - stroke_.lastY;
    const float dist = std::hypot(dx, dy);
    if (dist < 0.1f) return 0;

    const float dirAngle = std::atan2(dy, dx);
    const float dt = clampf(static_cast<float>(timestampMs - stroke_.lastTimestampMs), 1.0f, 64.0f);
    const float rawP = clampf(pressure > 0.0f ? pressure : stroke_.smoothedPressure, 0.02f, 1.0f);
    const float pTarget = std::pow(rawP, pressureGamma_);
    const float pLerp = clampf(1.0f - std::exp(-dt / 10.0f), 0.15f, 0.92f);
    const float nextP = stroke_.smoothedPressure + (pTarget - stroke_.smoothedPressure) * pLerp;
    const float nextTilt = clampf(tilt, 0.0f, 1.0f);

    const float baseStep = std::max(0.5f, stroke_.baseSize * stroke_.spacing);
    const float maxContinuousGap = (stroke_.mode == BrushMode::Splatter)
        ? std::max(6.0f, stroke_.baseSize * 0.45f)
        : std::max(0.55f, stroke_.baseSize * 0.25f);
    const float stepDist = std::min(baseStep, maxContinuousGap);
    const int32_t steps = clampi(static_cast<int32_t>(std::ceil(dist / stepDist)), 1, 512);

    const uint8_t srcR = static_cast<uint8_t>((stroke_.argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((stroke_.argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(stroke_.argb & 0xFFu);

    const float startX = stroke_.lastX;
    const float startY = stroke_.lastY;
    const float startP = stroke_.smoothedPressure;
    const float startTilt = stroke_.lastTilt;

    for (int32_t i = 1; i <= steps; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(steps);
        const float px = startX + dx * t;
        const float py = startY + dy * t;
        const float pp = startP + (nextP - startP) * t;
        const float tt = startTilt + (nextTilt - startTilt) * t;
        const float tiltBoost = (stroke_.mode == BrushMode::Pencil || stroke_.mode == BrushMode::Charcoal)
            ? (1.0f + tt * 1.15f)
            : (1.0f + tt * 0.35f);
        const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * pp) * tiltBoost);
        stampWithSymmetryLocked(*layer, px, py, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, dirAngle, tt, stroke_.mode);
    }

    stroke_.lastX = nextX;
    stroke_.lastY = nextY;
    stroke_.smoothedX = nextX;
    stroke_.smoothedY = nextY;
    stroke_.lastPressure = pTarget;
    stroke_.smoothedPressure = nextP;
    stroke_.lastTilt = nextTilt;
    stroke_.lastAzimuth = azimuth;
    stroke_.lastTimestampMs = timestampMs;
    return steps;
}

void AtelierEngine::endStroke() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!stroke_.active && pendingStrokeDeltas_.empty()) return;
    if (Layer* layer = findLayerLocked(stroke_.layerId)) {
        finishPendingDeltasLocked(*layer);
    } else {
        pendingStrokeDeltas_.clear();
    }
    stroke_.active = false;
}

bool AtelierEngine::fillAt(
    int32_t layerId,
    int32_t seedX,
    int32_t seedY,
    uint32_t argb,
    float tolerance,
    float opacity
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible) return false;
    if (seedX < 0 || seedY < 0 || seedX >= canvasWidth_ || seedY >= canvasHeight_) return false;

    const auto readPixel = [&](int32_t x, int32_t y, uint8_t out[4]) {
        const TileKey key{x / kTileSize, y / kTileSize};
        auto it = layer->tiles.find(key);
        if (it == layer->tiles.end()) {
            out[0] = out[1] = out[2] = out[3] = 0;
            return;
        }
        const int32_t lx = x - key.tx * kTileSize;
        const int32_t ly = y - key.ty * kTileSize;
        std::memcpy(out, it->second.pixels.data() + (ly * kTileSize + lx) * 4, 4);
    };

    uint8_t target[4] = {0, 0, 0, 0};
    readPixel(seedX, seedY, target);
    const int32_t tol = clampi(static_cast<int32_t>(clampf(tolerance, 0.0f, 1.0f) * 255.0f), 1, 250);

    const float fillA = clampf(opacity, 0.02f, 1.0f);
    const uint8_t sR = floatToByte((static_cast<float>((argb >> 16) & 0xFFu) / 255.0f) * fillA);
    const uint8_t sG = floatToByte((static_cast<float>((argb >> 8) & 0xFFu) / 255.0f) * fillA);
    const uint8_t sB = floatToByte((static_cast<float>(argb & 0xFFu) / 255.0f) * fillA);
    const uint8_t sA = floatToByte(fillA);

    if (std::abs(target[0] - sR) <= 2 && std::abs(target[1] - sG) <= 2 &&
        std::abs(target[2] - sB) <= 2 && std::abs(target[3] - sA) <= 2) {
        return false;
    }

    const auto matches = [&](int32_t x, int32_t y) {
        uint8_t p[4];
        readPixel(x, y, p);
        return std::abs(p[0] - target[0]) <= tol &&
               std::abs(p[1] - target[1]) <= tol &&
               std::abs(p[2] - target[2]) <= tol &&
               std::abs(p[3] - target[3]) <= tol;
    };

    pendingStrokeDeltas_.clear();
    const int32_t w = canvasWidth_;
    const int32_t h = canvasHeight_;
    std::vector<uint8_t> visited(static_cast<std::size_t>(w) * static_cast<std::size_t>(h), 0);
    std::queue<int32_t> q;
    const auto pushSeed = [&](int32_t x, int32_t y) {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const std::size_t idx = static_cast<std::size_t>(y) * w + x;
        if (visited[idx]) return;
        if (!matches(x, y)) return;
        visited[idx] = 1;
        q.push((y << 16) | (x & 0xFFFF));
    };

    pushSeed(seedX, seedY);
    while (!q.empty()) {
        const int32_t packed = q.front();
        q.pop();
        const int32_t sy = packed >> 16;
        const int32_t sx = packed & 0xFFFF;

        int32_t lx = sx;
        while (lx > 0 && !visited[static_cast<std::size_t>(sy) * w + (lx - 1)] && matches(lx - 1, sy)) {
            --lx;
            visited[static_cast<std::size_t>(sy) * w + lx] = 1;
        }
        int32_t rx = sx;
        while (rx + 1 < w && !visited[static_cast<std::size_t>(sy) * w + (rx + 1)] && matches(rx + 1, sy)) {
            ++rx;
            visited[static_cast<std::size_t>(sy) * w + rx] = 1;
        }

        const int32_t ty = sy / kTileSize;
        const int32_t localY = sy - ty * kTileSize;
        for (int32_t x = lx; x <= rx; ++x) {
            const TileKey key{x / kTileSize, ty};
            auto it = layer->tiles.find(key);
            if (it == layer->tiles.end()) {
                if (layer->alphaLock) continue;
                captureTileBeforeStrokeLocked(*layer, key);
                it = layer->tiles.emplace(key, TileData{}).first;
                layer->clearedTiles.erase(key);
            } else {
                captureTileBeforeStrokeLocked(*layer, key);
            }
            const int32_t localX = x - key.tx * kTileSize;
            uint8_t* p = it->second.pixels.data() + (localY * kTileSize + localX) * 4;
            if (!layer->alphaLock || p[3] > 0) {
                p[0] = sR;
                p[1] = sG;
                p[2] = sB;
                p[3] = layer->alphaLock ? p[3] : sA;
                layer->dirtyTiles.insert(key);
            }
            if (sy > 0) pushSeed(x, sy - 1);
            if (sy + 1 < h) pushSeed(x, sy + 1);
        }
    }

    finishPendingDeltasLocked(*layer);
    return true;
}

bool AtelierEngine::drawShape(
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
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible) return false;

    pendingStrokeDeltas_.clear();
    const uint8_t srcR = static_cast<uint8_t>((argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(argb & 0xFFu);
    const float rad = std::max(0.5f, size * 0.5f);
    const float step = std::max(0.65f, rad * 0.25f);

    const auto drawLineSeg = [&](float ax, float ay, float bx, float by) {
        const float dist = std::hypot(bx - ax, by - ay);
        const int32_t n = std::max(1, static_cast<int32_t>(std::ceil(dist / step)));
        const float ang = std::atan2(by - ay, bx - ax);
        for (int32_t i = 0; i <= n; ++i) {
            const float t = static_cast<float>(i) / static_cast<float>(n);
            stampWithSymmetryLocked(*layer, ax + (bx - ax) * t, ay + (by - ay) * t, rad, opacity, hardness, srcR, srcG, srcB, ang, 0.0f, BrushMode::Paint);
        }
    };

    if (kind == ShapeKind::Line) {
        drawLineSeg(x0, y0, x1, y1);
    } else if (kind == ShapeKind::Rectangle) {
        drawLineSeg(x0, y0, x1, y0);
        drawLineSeg(x1, y0, x1, y1);
        drawLineSeg(x1, y1, x0, y1);
        drawLineSeg(x0, y1, x0, y0);
    } else {
        const float cx = (x0 + x1) * 0.5f;
        const float cy = (y0 + y1) * 0.5f;
        const float rx = std::max(1.0f, std::fabs(x1 - x0) * 0.5f);
        const float ry = std::max(1.0f, std::fabs(y1 - y0) * 0.5f);
        const float perim = kPi * (3.0f * (rx + ry) - std::sqrt((3.0f * rx + ry) * (rx + 3.0f * ry)));
        const int32_t n = clampi(static_cast<int32_t>(std::ceil(perim / step)), 24, 1600);
        for (int32_t i = 0; i <= n; ++i) {
            const float a = (static_cast<float>(i) / static_cast<float>(n)) * (2.0f * kPi);
            stampWithSymmetryLocked(*layer, cx + std::cos(a) * rx, cy + std::sin(a) * ry, rad, opacity, hardness, srcR, srcG, srcB, a, 0.0f, BrushMode::Paint);
        }
    }

    finishPendingDeltasLocked(*layer);
    return true;
}

uint32_t AtelierEngine::sampleCompositeColor(int32_t x, int32_t y) const {
    std::lock_guard<std::mutex> lock(mutex_);
    if (x < 0 || y < 0 || x >= canvasWidth_ || y >= canvasHeight_) return bgArgb_;
    uint8_t acc[4] = {
        static_cast<uint8_t>((bgArgb_ >> 16) & 0xFFu),
        static_cast<uint8_t>((bgArgb_ >> 8) & 0xFFu),
        static_cast<uint8_t>(bgArgb_ & 0xFFu),
        255
    };
    if (bgTransparent_) acc[3] = 0;

    const TileKey key{x / kTileSize, y / kTileSize};
    const int32_t lx = x - key.tx * kTileSize;
    const int32_t ly = y - key.ty * kTileSize;
    for (int32_t id : layerOrder_) {
        const Layer* layer = findLayerLocked(id);
        if (!layer || !layer->visible || layer->opacity <= 0.001f) continue;
        auto it = layer->tiles.find(key);
        if (it == layer->tiles.end()) continue;
        const uint8_t* sp = it->second.pixels.data() + (ly * kTileSize + lx) * 4;
        compositePixel(layer->blendMode, layer->opacity, sp, acc);
    }
    return (static_cast<uint32_t>(acc[3]) << 24) |
           (static_cast<uint32_t>(acc[0]) << 16) |
           (static_cast<uint32_t>(acc[1]) << 8) |
           static_cast<uint32_t>(acc[2]);
}

int32_t AtelierEngine::undoTiles() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (undoStack_.empty()) return 0;

    UndoEntry entry = std::move(undoStack_.back());
    undoStack_.pop_back();
    undoMemoryBytes_ -= entry.byteSize;

    int32_t touched = 0;
    for (const auto& delta : entry.deltas) {
        Layer* layer = findLayerLocked(delta.layerId);
        if (!layer) continue;
        if (delta.hadBefore) {
            layer->tiles[delta.key] = TileData(delta.beforePixels);
            layer->clearedTiles.erase(delta.key);
            layer->dirtyTiles.insert(delta.key);
        } else {
            layer->tiles.erase(delta.key);
            layer->dirtyTiles.erase(delta.key);
            layer->clearedTiles.insert(delta.key);
        }
        ++touched;
    }

    redoStack_.push_back(std::move(entry));
    return touched;
}

int32_t AtelierEngine::redoTiles() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (redoStack_.empty()) return 0;

    UndoEntry entry = std::move(redoStack_.back());
    redoStack_.pop_back();

    int32_t touched = 0;
    for (const auto& delta : entry.deltas) {
        Layer* layer = findLayerLocked(delta.layerId);
        if (!layer) continue;
        if (delta.hadAfter) {
            layer->tiles[delta.key] = TileData(delta.afterPixels);
            layer->clearedTiles.erase(delta.key);
            layer->dirtyTiles.insert(delta.key);
        } else {
            layer->tiles.erase(delta.key);
            layer->dirtyTiles.erase(delta.key);
            layer->clearedTiles.insert(delta.key);
        }
        ++touched;
    }

    undoMemoryBytes_ += entry.byteSize;
    undoStack_.push_back(std::move(entry));
    return touched;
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

bool AtelierEngine::readTileRgba(int32_t layerId, int32_t tx, int32_t ty, uint8_t* dst, std::size_t dstSize) const {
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
    layer->clearedTiles.clear();
}

std::vector<AtelierEngine::DirtyTileUpload> AtelierEngine::consumeDirtyTileUploads() {
    std::lock_guard<std::mutex> lock(mutex_);
    std::vector<DirtyTileUpload> uploads;

    for (int32_t layerId : layerOrder_) {
        Layer* layer = findLayerLocked(layerId);
        if (!layer) continue;

        for (const TileKey& key : layer->clearedTiles) {
            DirtyTileUpload u;
            u.layerId = layerId;
            u.tx = key.tx;
            u.ty = key.ty;
            u.exists = false;
            uploads.push_back(std::move(u));
        }
        layer->clearedTiles.clear();

        for (const TileKey& key : layer->dirtyTiles) {
            auto it = layer->tiles.find(key);
            DirtyTileUpload u;
            u.layerId = layerId;
            u.tx = key.tx;
            u.ty = key.ty;
            if (it != layer->tiles.end()) {
                u.exists = true;
                u.pixels = it->second.pixels;
            }
            uploads.push_back(std::move(u));
        }
        layer->dirtyTiles.clear();
    }
    return uploads;
}

std::vector<LayerSummary> AtelierEngine::getLayerSummaries() const {
    std::lock_guard<std::mutex> lock(mutex_);
    std::vector<LayerSummary> out;
    out.reserve(layerOrder_.size());
    for (int32_t id : layerOrder_) {
        const Layer* layer = findLayerLocked(id);
        if (!layer) continue;
        LayerSummary s;
        s.id = layer->id;
        s.visible = layer->visible;
        s.opacity = layer->opacity;
        s.blendMode = layer->blendMode;
        s.alphaLock = layer->alphaLock;
        s.clipped = layer->clipped;
        s.allocatedTiles = static_cast<int32_t>(layer->tiles.size());
        out.push_back(s);
    }
    return out;
}

EngineStats AtelierEngine::getStats() const {
    std::lock_guard<std::mutex> lock(mutex_);
    EngineStats stats;
    stats.canvasWidth = canvasWidth_;
    stats.canvasHeight = canvasHeight_;
    stats.layerCount = static_cast<int32_t>(layerOrder_.size());
    stats.totalDabsStamped = totalDabsStamped_;
    stats.undoCount = static_cast<int32_t>(undoStack_.size());
    stats.redoCount = static_cast<int32_t>(redoStack_.size());
    stats.paperPreset = paperPreset_;
    stats.paperStrength = paperStrength_;
    stats.bgArgb = bgArgb_;
    stats.bgTransparent = bgTransparent_;
    stats.symmetryMode = symmetryMode_;
    stats.stabilizer = stabilizer_;
    stats.pressureGamma = pressureGamma_;
    stats.canvasGeneration = canvasGeneration_;

    int32_t tiles = 0;
    int32_t dirty = 0;
    for (const auto& kv : layers_) {
        tiles += static_cast<int32_t>(kv.second.tiles.size());
        dirty += static_cast<int32_t>(kv.second.dirtyTiles.size() + kv.second.clearedTiles.size());
    }
    stats.allocatedTiles = tiles;
    stats.dirtyTileCount = dirty;
    stats.memoryBytes = static_cast<int64_t>(tiles) * static_cast<int64_t>(kTileBytes);
    return stats;
}

bool AtelierEngine::exportFlattenedRgba(std::vector<uint8_t>& outRgba, int32_t& outW, int32_t& outH) const {
    std::lock_guard<std::mutex> lock(mutex_);
    outW = canvasWidth_;
    outH = canvasHeight_;
    const std::size_t pixelCount = static_cast<std::size_t>(outW) * static_cast<std::size_t>(outH);
    outRgba.resize(pixelCount * 4);

    const uint8_t bgR = static_cast<uint8_t>((bgArgb_ >> 16) & 0xFFu);
    const uint8_t bgG = static_cast<uint8_t>((bgArgb_ >> 8) & 0xFFu);
    const uint8_t bgB = static_cast<uint8_t>(bgArgb_ & 0xFFu);
    const uint8_t bgA = bgTransparent_ ? 0 : 255;

    for (std::size_t i = 0; i < pixelCount; ++i) {
        outRgba[i * 4 + 0] = bgTransparent_ ? 0 : bgR;
        outRgba[i * 4 + 1] = bgTransparent_ ? 0 : bgG;
        outRgba[i * 4 + 2] = bgTransparent_ ? 0 : bgB;
        outRgba[i * 4 + 3] = bgA;
    }

    for (int32_t id : layerOrder_) {
        const Layer* layer = findLayerLocked(id);
        if (!layer || !layer->visible || layer->opacity <= 0.001f) continue;

        for (const auto& kv : layer->tiles) {
            const int32_t ox = kv.first.tx * kTileSize;
            const int32_t oy = kv.first.ty * kTileSize;
            const uint8_t* src = kv.second.pixels.data();
            const int32_t maxY = std::min(kTileSize, outH - oy);
            const int32_t maxX = std::min(kTileSize, outW - ox);

            for (int32_t ly = 0; ly < maxY; ++ly) {
                if (oy + ly < 0) continue;
                uint8_t* dstRow = outRgba.data() + (static_cast<std::size_t>(oy + ly) * outW + ox) * 4;
                const uint8_t* srcRow = src + static_cast<std::size_t>(ly) * kTileSize * 4;
                for (int32_t lx = 0; lx < maxX; ++lx) {
                    if (ox + lx < 0) continue;
                    compositePixel(layer->blendMode, layer->opacity, srcRow + lx * 4, dstRow + lx * 4);
                }
            }
        }
    }
    return true;
}

} // namespace atelier
