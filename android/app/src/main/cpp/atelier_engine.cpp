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

inline float hash21(int32_t x, int32_t y) noexcept {
    uint32_t h = static_cast<uint32_t>(x) * 374761393u + static_cast<uint32_t>(y) * 668265263u;
    h = (h ^ (h >> 13)) * 1274126177u;
    h = h ^ (h >> 16);
    return static_cast<float>(h) * (1.0f / 4294967295.0f);
}

// Smooth bilinear value noise (eliminates 2x2 / 4x4 / 8x8 blocky nearest-neighbor noise in paper tooth & stipple)
inline float paperValueNoise(float x, float y) noexcept {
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

// Smooth organic procedural paper tooth (0..1) in canvas coordinates for grain-aware brushes
inline float samplePaperTooth(int32_t preset, int32_t px, int32_t py) noexcept {
    const float fx = static_cast<float>(px);
    const float fy = static_cast<float>(py);
    switch (static_cast<PaperPreset>(preset)) {
        case PaperPreset::Smooth:
            return 0.94f + 0.06f * paperValueNoise(fx * 0.45f, fy * 0.45f);
        case PaperPreset::Sketch: {
            const float fine = paperValueNoise(fx * 0.34f, fy * 0.34f);
            const float micro = paperValueNoise(fx * 0.72f + 13.1f, fy * 0.72f - 7.3f);
            const float rib = 0.5f + 0.5f * std::sin(fy * 0.55f);
            return clampf(0.46f + 0.30f * fine + 0.14f * micro + 0.10f * rib, 0.0f, 1.0f);
        }
        case PaperPreset::HotPress: {
            const float n = paperValueNoise(fx * 0.28f, fy * 0.28f) * 0.62f +
                            paperValueNoise(fx * 0.64f + 5.7f, fy * 0.64f + 11.3f) * 0.38f;
            return clampf(0.50f + 0.50f * n, 0.0f, 1.0f);
        }
        case PaperPreset::ColdPress: {
            const float c = paperValueNoise(fx * 0.16f, fy * 0.16f) * 0.54f +
                            paperValueNoise(fx * 0.38f + 9.2f, fy * 0.38f - 4.1f) * 0.32f +
                            paperValueNoise(fx * 0.78f - 3.7f, fy * 0.78f + 8.5f) * 0.14f;
            return clampf(0.26f + 0.74f * c, 0.0f, 1.0f);
        }
        case PaperPreset::RoughTorchon: {
            const float c = paperValueNoise(fx * 0.11f, fy * 0.11f) * 0.52f +
                            paperValueNoise(fx * 0.28f + 17.3f, fy * 0.28f - 11.9f) * 0.34f +
                            paperValueNoise(fx * 0.62f - 5.1f, fy * 0.62f + 14.7f) * 0.14f;
            return clampf(c * c * (3.0f - 2.0f * c), 0.0f, 1.0f);
        }
        case PaperPreset::CanvasWeave: {
            const float wx = 0.5f + 0.5f * std::sin(fx * 0.785398f);
            const float wy = 0.5f + 0.5f * std::sin(fy * 0.785398f);
            const float chk = 0.5f + 0.5f * std::sin(fx * 0.392699f) * std::sin(fy * 0.392699f);
            const float t = wx * chk + wy * (1.0f - chk);
            const float fiber = 0.85f + 0.15f * paperValueNoise(fx * 0.42f, fy * 0.42f);
            return clampf((0.24f + 0.76f * t) * fiber, 0.0f, 1.0f);
        }
        case PaperPreset::LaidCharcoal: {
            const float rib = 0.5f + 0.5f * std::sin(fy * 0.75f);
            const float g = paperValueNoise(fx * 0.30f, fy * 0.30f) * 0.68f +
                            paperValueNoise(fx * 0.68f + 7.1f, fy * 0.68f) * 0.32f;
            return clampf(0.24f + 0.42f * rib + 0.34f * g, 0.0f, 1.0f);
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
        case BlendMode::HardLight: return s < 0.5f ? (2.0f * s * d) : (1.0f - 2.0f * (1.0f - s) * (1.0f - d));
        case BlendMode::Exclusion: return s + d - 2.0f * s * d;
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
    return mixKubelkaMunk7BandArgb(argbA, argbB, t);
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
    selection_ = SelectionState{};
    clipboardRgba_.clear();
    clipboardW_ = 0;
    clipboardH_ = 0;
    vectorStrokes_.clear();
    watercolorField_.init(canvasWidth_, canvasHeight_, 4);
    watercolorSim_.init(canvasWidth_, canvasHeight_, paperPreset_);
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
    layer->blendMode = clampi(blendMode, 0, 11);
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
    watercolorSim_.setPaperPreset(paperPreset_);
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

void AtelierEngine::setBrushExtraDynamics(int32_t eraserStyle, int32_t blendSubMode, float bristleSpread, bool sampleAllLayers) {
    std::lock_guard<std::mutex> lock(mutex_);
    brushParams_.eraserStyle = clampi(eraserStyle, 0, 3);
    brushParams_.blendSubMode = clampi(blendSubMode, 0, 4);
    brushParams_.bristleSpread = clampf(bristleSpread, 0.0f, 1.0f);
    brushParams_.sampleAllLayers = sampleAllLayers;
}

void AtelierEngine::setMultiColorBrush(bool enabled, int32_t mode, const uint32_t* colors, int32_t count) {
    std::lock_guard<std::mutex> lock(mutex_);
    multiColor_.enabled = enabled;
    multiColor_.mode = clampi(mode, 0, 2);
    if (colors && count > 0) {
        const int32_t n = clampi(count, 1, 8);
        multiColor_.count = n;
        for (int32_t i = 0; i < n; ++i) {
            multiColor_.colors[i] = colors[i] | 0xFF000000u;
        }
    }
}

void AtelierEngine::sampleMultiColorKmLocked(float u, uint8_t& outR, uint8_t& outG, uint8_t& outB) const noexcept {
    const int32_t n = clampi(multiColor_.count, 1, 8);
    if (n <= 1) {
        const uint32_t c = multiColor_.colors[0];
        outR = static_cast<uint8_t>((c >> 16) & 0xFFu);
        outG = static_cast<uint8_t>((c >> 8) & 0xFFu);
        outB = static_cast<uint8_t>(c & 0xFFu);
        return;
    }
    const float clamped = clampf(u, 0.0f, 1.0f);
    const float scaled = clamped * static_cast<float>(n - 1);
    const int32_t idx0 = clampi(static_cast<int32_t>(std::floor(scaled)), 0, n - 1);
    const int32_t idx1 = std::min(n - 1, idx0 + 1);
    const float frac = clampf(scaled - static_cast<float>(idx0), 0.0f, 1.0f);
    const uint32_t c0 = multiColor_.colors[idx0];
    const uint32_t c1 = multiColor_.colors[idx1];
    mixKubelkaMunk7BandRgb(
        static_cast<uint8_t>((c0 >> 16) & 0xFFu),
        static_cast<uint8_t>((c0 >> 8) & 0xFFu),
        static_cast<uint8_t>(c0 & 0xFFu),
        static_cast<uint8_t>((c1 >> 16) & 0xFFu),
        static_cast<uint8_t>((c1 >> 8) & 0xFFu),
        static_cast<uint8_t>(c1 & 0xFFu),
        frac,
        outR, outG, outB
    );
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
    const float sampleR = std::max(1.0f, radius * 0.68f);
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - sampleR)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - sampleR)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + sampleR)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + sampleR)), 0, canvasHeight_ - 1);
    const int32_t stride = std::max(1, static_cast<int32_t>(sampleR * 0.32f));
    const float invR2 = 1.0f / std::max(1.0f, sampleR * sampleR);

    float sumR = 0.0f, sumG = 0.0f, sumB = 0.0f, sumA = 0.0f;
    float weightSum = 0.0f;

    for (int32_t py = y0; py <= y1; py += stride) {
        const float dy = (static_cast<float>(py) + 0.5f) - cy;
        const float dy2 = dy * dy;
        const int32_t ty = py / kTileSize;
        const int32_t ly = py - ty * kTileSize;
        for (int32_t px = x0; px <= x1; px += stride) {
            const float dx = (static_cast<float>(px) + 0.5f) - cx;
            const float r2 = (dx * dx + dy2) * invR2;
            if (r2 > 1.0f) continue;
            const float w = 1.0f - r2 * 0.72f;
            const int32_t tx = px / kTileSize;
            const int32_t lx = px - tx * kTileSize;
            auto it = layer.tiles.find(TileKey{tx, ty});
            if (it != layer.tiles.end()) {
                const uint8_t* p = it->second.pixels.data() + (ly * kTileSize + lx) * 4;
                sumR += srgbToLinear(static_cast<float>(p[0]) * (1.0f / 255.0f)) * w;
                sumG += srgbToLinear(static_cast<float>(p[1]) * (1.0f / 255.0f)) * w;
                sumB += srgbToLinear(static_cast<float>(p[2]) * (1.0f / 255.0f)) * w;
                sumA += (static_cast<float>(p[3]) * (1.0f / 255.0f)) * w;
            }
            weightSum += w;
        }
    }

    if (weightSum > 0.0001f) {
        const float inv = 1.0f / weightSum;
        outR = sumR * inv;
        outG = sumG * inv;
        outB = sumB * inv;
        outA = sumA * inv;
    } else {
        outR = outG = outB = outA = 0.0f;
    }
}

void AtelierEngine::sampleCompositeRegionLocked(
    float cx,
    float cy,
    float radius,
    float& outR,
    float& outG,
    float& outB,
    float& outA
) const {
    const float sampleR = std::max(1.0f, radius * 0.68f);
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - sampleR)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - sampleR)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + sampleR)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + sampleR)), 0, canvasHeight_ - 1);
    const int32_t stride = std::max(1, static_cast<int32_t>(sampleR * 0.40f));
    const float invR2 = 1.0f / std::max(1.0f, sampleR * sampleR);

    float sumR = 0.0f, sumG = 0.0f, sumB = 0.0f, sumA = 0.0f;
    float weightSum = 0.0f;

    for (int32_t py = y0; py <= y1; py += stride) {
        const float dy = (static_cast<float>(py) + 0.5f) - cy;
        const float dy2 = dy * dy;
        const int32_t ty = py / kTileSize;
        const int32_t ly = py - ty * kTileSize;
        for (int32_t px = x0; px <= x1; px += stride) {
            const float dx = (static_cast<float>(px) + 0.5f) - cx;
            const float r2 = (dx * dx + dy2) * invR2;
            if (r2 > 1.0f) continue;
            const float w = 1.0f - r2 * 0.72f;
            const int32_t tx = px / kTileSize;
            const int32_t lx = px - tx * kTileSize;
            float compR = 0.0f, compG = 0.0f, compB = 0.0f, compA = 0.0f;
            for (int32_t lid : layerOrder_) {
                const Layer* lyr = findLayerLocked(lid);
                if (!lyr || !lyr->visible || lyr->kind != 0 || lyr->opacity <= 0.001f) continue;
                auto it = lyr->tiles.find(TileKey{tx, ty});
                if (it == lyr->tiles.end()) continue;
                const uint8_t* p = it->second.pixels.data() + (ly * kTileSize + lx) * 4;
                const float a = (static_cast<float>(p[3]) * (1.0f / 255.0f)) * lyr->opacity;
                if (a <= 0.001f) continue;
                const float r = srgbToLinear(static_cast<float>(p[0]) * (1.0f / 255.0f)) * lyr->opacity;
                const float g = srgbToLinear(static_cast<float>(p[1]) * (1.0f / 255.0f)) * lyr->opacity;
                const float b = srgbToLinear(static_cast<float>(p[2]) * (1.0f / 255.0f)) * lyr->opacity;
                const float invA = 1.0f - a;
                compR = r + compR * invA;
                compG = g + compG * invA;
                compB = b + compB * invA;
                compA = a + compA * invA;
            }
            sumR += compR * w;
            sumG += compG * w;
            sumB += compB * w;
            sumA += compA * w;
            weightSum += w;
        }
    }
    if (weightSum > 0.0001f) {
        const float inv = 1.0f / weightSum;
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

    // Dashed / Dotted / Dash-Dot precision drafting stroke cadence (ported from precisionTools.ts)
    if (brushParams_.dashStyle != 0 && mode != BrushMode::Eraser && mode != BrushMode::Smudge) {
        const float baseUnit = std::max(6.0f, stroke_.baseSize * 1.45f);
        if (brushParams_.dashStyle == 1) {
            // Dashed: 2.2x on, 1.4x off
            const float cycle = baseUnit * 3.6f;
            if (std::fmod(stroke_.strokeDist, cycle) > baseUnit * 2.2f) return;
        } else if (brushParams_.dashStyle == 2) {
            // Dotted: 0.45x on, 1.35x off
            const float cycle = baseUnit * 1.8f;
            if (std::fmod(stroke_.strokeDist, cycle) > baseUnit * 0.45f) return;
        } else if (brushParams_.dashStyle == 3) {
            // Dash-Dot
            const float cycle = baseUnit * 4.8f;
            const float phase = std::fmod(stroke_.strokeDist, cycle);
            const bool inDash = phase <= baseUnit * 2.0f;
            const bool inDot = phase >= baseUnit * 3.0f && phase <= baseUnit * 3.55f;
            if (!inDash && !inDot) return;
        }
    }

    // Per-dab Size & Opacity Jitter (ported from brushEngine.ts)
    if (brushParams_.sizeJitter > 0.005f) {
        const float j = 1.0f + (nextRandLocked() * 2.0f - 1.0f) * clampf(brushParams_.sizeJitter, 0.0f, 0.85f);
        radius = std::max(0.45f, radius * j);
    }
    if (brushParams_.opacityJitter > 0.005f) {
        const float j = 1.0f - nextRandLocked() * clampf(brushParams_.opacityJitter, 0.0f, 0.85f);
        alpha = clampf(alpha * j, 0.01f, 1.0f);
    }

    // HSV Hue / Color Randomness Jitter per dab
    if (brushParams_.hueJitter > 0.005f && mode != BrushMode::Eraser && mode != BrushMode::Smudge &&
        mode != BrushMode::ClearWater && mode != BrushMode::WaterLift) {
        const float r0 = static_cast<float>(srcR) * (1.0f / 255.0f);
        const float g0 = static_cast<float>(srcG) * (1.0f / 255.0f);
        const float b0 = static_cast<float>(srcB) * (1.0f / 255.0f);
        const float cMax = std::max(r0, std::max(g0, b0));
        const float cMin = std::min(r0, std::min(g0, b0));
        const float delta = cMax - cMin;
        if (delta > 0.004f) {
            float h = 0.0f;
            if (cMax == r0) h = std::fmod((g0 - b0) / delta + 6.0f, 6.0f);
            else if (cMax == g0) h = (b0 - r0) / delta + 2.0f;
            else h = (r0 - g0) / delta + 4.0f;
            const float s = cMax > 0.0001f ? (delta / cMax) : 0.0f;
            const float v = cMax;
            const float shift = (nextRandLocked() * 2.0f - 1.0f) * clampf(brushParams_.hueJitter, 0.0f, 1.0f) * 3.0f;
            h = std::fmod(h + shift + 12.0f, 6.0f);
            const float c = v * s;
            const float x = c * (1.0f - std::fabs(std::fmod(h, 2.0f) - 1.0f));
            const float m = v - c;
            float nr = 0.0f, ng = 0.0f, nb = 0.0f;
            if (h < 1.0f) { nr = c; ng = x; }
            else if (h < 2.0f) { nr = x; ng = c; }
            else if (h < 3.0f) { ng = c; nb = x; }
            else if (h < 4.0f) { ng = x; nb = c; }
            else if (h < 5.0f) { nr = x; nb = c; }
            else { nr = c; nb = x; }
            srcR = floatToByte(nr + m);
            srcG = floatToByte(ng + m);
            srcB = floatToByte(nb + m);
        }
    }

    // Scatter modes & custom Brush Studio scatter offset individual stamps around the cursor
    const float customScatter = (mode == BrushMode::Splatter) ? std::max(0.55f, brushParams_.scatter) : brushParams_.scatter;
    if (customScatter > 0.01f) {
        const float jitterR = radius * customScatter * (0.20f + nextRandLocked() * 1.45f);
        const float jitterA = nextRandLocked() * (2.0f * kPi);
        cx += std::cos(jitterA) * jitterR;
        cy += std::sin(jitterA) * jitterR;
        // Organic flick droplet variation only for SplatterDrops (do not crush SnowCrystal / SandSpeck sizes!)
        if (mode == BrushMode::Splatter && brushParams_.kernel == StampKernel::SplatterDrops) {
            radius = std::max(2.0f, radius * (0.48f + nextRandLocked() * 0.72f));
        }
    }

    // Sub-pixel hairline coverage compensation so 1-2px technical liners stay silky without dropping pixels
    if (radius < 0.90f) {
        alpha = clampf(alpha * clampf(radius / 0.90f, 0.28f, 1.0f), 0.01f, 1.0f);
        radius = 0.90f;
    }

    const bool hasCustomKernel = (brushParams_.kernel != StampKernel::Round && mode != BrushMode::Eraser && mode != BrushMode::Smudge);
    const float stampSeed = nextRandLocked();
    const bool isGraphiteMedium = (mode == BrushMode::Pencil || mode == BrushMode::Charcoal || mode == BrushMode::Pastel);
    const bool isWetOrBroadMedium = (mode == BrushMode::Watercolor || mode == BrushMode::Oil || mode == BrushMode::Acrylic);
    // Only lock to a fixed oblique nib angle when angleDeg is explicitly non-zero (e.g., Calligraphy Nib -36° or Chisel Marker -34°);
    // when the S Pen is tilted past the deadzone, gently respond to barrel azimuth so physical tilt shading feels authentic.
    const bool isFixedNib = (std::fabs(brushParams_.angleDeg) > 0.5f);
    const float baseRoundness = clampf(brushParams_.roundness, 0.14f, 1.0f);
    // Continuous C1 smoothstep tilt shading: flattens graphite/charcoal/pastel lead seamlessly with zero threshold cliff
    const float tiltSmooth = smoothstep(0.02f, 0.92f, tilt);
    float nibRoundness = baseRoundness;
    if (isGraphiteMedium) {
        nibRoundness = clampf(baseRoundness * (1.0f - tiltSmooth * 0.56f), 0.28f, 1.0f);
    } else if (isWetOrBroadMedium) {
        nibRoundness = clampf(baseRoundness * (1.0f - tiltSmooth * 0.22f), 0.42f, 1.0f);
    }
    const float angleOffsetRad = brushParams_.angleDeg * (kPi / 180.0f) +
        (!isFixedNib && brushParams_.angleJitter > 0.005f
            ? (nextRandLocked() * 2.0f - 1.0f) * kPi * brushParams_.angleJitter
            : 0.0f);
    const float nibAngle = isFixedNib
        ? (tilt > 0.15f ? (angleOffsetRad + (dirAngle - angleOffsetRad) * clampf((tilt - 0.15f) * 0.85f, 0.0f, 0.72f)) : angleOffsetRad)
        : (dirAngle + angleOffsetRad);
    const float cosA = std::cos(-nibAngle);
    const float sinA = std::sin(-nibAngle);
    const float aspectY = nibRoundness;
    const bool isAnisotropic = (aspectY < 0.985f);

    const float pad = radius + 1.5f;
    // Dec 28 Outside-Canvas Entry Guard: never stamp edge artifacts or empty undo deltas when outside document bounds
    if (cx + pad < 0.0f || cx - pad >= static_cast<float>(canvasWidth_) ||
        cy + pad < 0.0f || cy - pad >= static_cast<float>(canvasHeight_)) {
        return;
    }
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - pad)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - pad)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + pad)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + pad)), 0, canvasHeight_ - 1);
    if (x1 < x0 || y1 < y0) return;

    const float invR = 1.0f / radius;
    const float radius2 = radius * radius;
    float effectiveHardness = hardness;
    if (mode == BrushMode::Eraser) {
        if (brushParams_.eraserStyle == 0) effectiveHardness = std::max(0.86f, hardness);
        else if (brushParams_.eraserStyle == 1) effectiveHardness = 0.05f;
        else if (brushParams_.eraserStyle == 2) effectiveHardness = 0.25f;
        else if (brushParams_.eraserStyle == 3) effectiveHardness = 0.45f;
    }
    // Crisp ~1.05px AA rim for sharp Ink/Fineliner/Calligraphy pens; silky ~1.45px AA rim for soft/painterly brushes
    const bool isSharpInk = (mode == BrushMode::Rotring || mode == BrushMode::Calligraphy);
    const float aaPxWidth = isSharpInk ? 1.05f : 1.45f;
    const float maxAaInnerEdge = 1.0f - clampf(aaPxWidth / std::max(aaPxWidth, radius), 0.018f, 0.44f);
    const float rawInnerEdge = clampf(
        mode == BrushMode::Airbrush ? 0.0f
            : (mode == BrushMode::Rotring ? 0.96f
            : (mode == BrushMode::Calligraphy ? std::max(0.88f, effectiveHardness) : effectiveHardness)),
        0.0f,
        0.99f
    );
    const float innerEdge = std::min(rawInnerEdge, maxAaInnerEdge);
    const bool useGrain = brushParams_.usePaperAsGrain || (
        mode == BrushMode::Pencil ||
        mode == BrushMode::Charcoal ||
        mode == BrushMode::Pastel ||
        mode == BrushMode::Watercolor ||
        mode == BrushMode::Acrylic
    );
    const bool useBristle = (mode == BrushMode::Oil || mode == BrushMode::Acrylic || brushParams_.bristleSpread > 0.12f);
    const bool useBristleReservoir = useBristle && customTipAlpha_.empty() &&
        mode != BrushMode::Eraser && mode != BrushMode::Smudge;
    const bool useKM = brushParams_.kmMix || (mode == BrushMode::PigmentKM || mode == BrushMode::Oil || mode == BrushMode::Watercolor);

    // Initialize or update 10-filament Multi-Bristle Reservoir for Oil / Acrylic / Bristle brushes
    // Samples 3 perpendicular fan bands (left / center / right) so individual bristles drag distinct KM wet ribbons!
    const float perpDirX = -std::sin(dirAngle);
    const float perpDirY = std::cos(dirAngle);
    if (useBristleReservoir) {
        const float loadRate = clampf(brushParams_.paintLoad, 0.12f, 1.0f);
        if (!stroke_.bristlesInitialized) {
            for (int32_t b = 0; b < StrokeState::kBristleCount; ++b) {
                stroke_.bristleLoad[b] = clampf(loadRate * (0.86f + 0.24f * nextRandLocked()), 0.26f, 1.0f);
                stroke_.bristleCarryR[b] = static_cast<float>(srcR) * (1.0f / 255.0f);
                stroke_.bristleCarryG[b] = static_cast<float>(srcG) * (1.0f / 255.0f);
                stroke_.bristleCarryB[b] = static_cast<float>(srcB) * (1.0f / 255.0f);
                stroke_.bristleCarryA[b] = 1.0f;
            }
            stroke_.bristlesInitialized = true;
        } else {
            // Higher viscosity / paint load retention: thick oil body drags cleanly before gently depleting
            const float deplete = (mode == BrushMode::Oil)
                ? (0.0011f / std::max(0.24f, loadRate))
                : (0.0009f / std::max(0.24f, loadRate));
            const bool wetPickup = (mode == BrushMode::Oil && brushParams_.wetMix > 0.04f) ||
                                   (mode == BrushMode::Acrylic && brushParams_.wetMix > 0.14f);
            float bandR[3] = {0.0f, 0.0f, 0.0f};
            float bandG[3] = {0.0f, 0.0f, 0.0f};
            float bandB[3] = {0.0f, 0.0f, 0.0f};
            float bandA[3] = {0.0f, 0.0f, 0.0f};
            if (wetPickup) {
                const float bandOffset = radius * 0.56f;
                const float bandSampleR = std::max(1.8f, radius * 0.38f);
                sampleRegionLocked(layer, cx - perpDirX * bandOffset, cy - perpDirY * bandOffset, bandSampleR, bandR[0], bandG[0], bandB[0], bandA[0]);
                sampleRegionLocked(layer, cx, cy, bandSampleR, bandR[1], bandG[1], bandB[1], bandA[1]);
                sampleRegionLocked(layer, cx + perpDirX * bandOffset, cy + perpDirY * bandOffset, bandSampleR, bandR[2], bandG[2], bandB[2], bandA[2]);
            }
            for (int32_t b = 0; b < StrokeState::kBristleCount; ++b) {
                stroke_.bristleLoad[b] = std::max(0.24f, stroke_.bristleLoad[b] - deplete * (0.72f + 0.52f * ((b * 37) % 10) * 0.1f));
                if (wetPickup) {
                    const float uBand = static_cast<float>(b) / static_cast<float>(StrokeState::kBristleCount - 1) * 2.0f;
                    const int32_t b0 = (uBand < 1.0f) ? 0 : 1;
                    const float frac = clampf(uBand - static_cast<float>(b0), 0.0f, 1.0f);
                    const float underA = bandA[b0] * (1.0f - frac) + bandA[b0 + 1] * frac;
                    if (underA > 0.04f) {
                        const float underR = bandR[b0] * (1.0f - frac) + bandR[b0 + 1] * frac;
                        const float underG = bandG[b0] * (1.0f - frac) + bandG[b0 + 1] * frac;
                        const float underB = bandB[b0] * (1.0f - frac) + bandB[b0 + 1] * frac;
                        const float invU = 1.0f / underA;
                        const uint8_t uR = floatToByte(linearToSrgb(underR * invU));
                        const uint8_t uG = floatToByte(linearToSrgb(underG * invU));
                        const uint8_t uB = floatToByte(linearToSrgb(underB * invU));
                        const uint8_t cR = floatToByte(stroke_.bristleCarryR[b]);
                        const uint8_t cG = floatToByte(stroke_.bristleCarryG[b]);
                        const uint8_t cB = floatToByte(stroke_.bristleCarryB[b]);
                        uint8_t mR = cR, mG = cG, mB = cB;
                        // Viscous Kubelka-Munk pigment drag: stronger pickup as bristle load thins or wetMix rises
                        const float viscFactor = 0.65f + 0.55f * (1.0f - stroke_.bristleLoad[b] * 0.5f);
                        const float wetW = (mode == BrushMode::Oil)
                            ? clampf(brushParams_.wetMix * 0.22f * viscFactor, 0.03f, 0.34f)
                            : clampf(brushParams_.wetMix * 0.12f * viscFactor, 0.02f, 0.18f);
                        mixKubelkaMunk7BandRgb(cR, cG, cB, uR, uG, uB, wetW, mR, mG, mB);
                        stroke_.bristleCarryR[b] = static_cast<float>(mR) * (1.0f / 255.0f);
                        stroke_.bristleCarryG[b] = static_cast<float>(mG) * (1.0f / 255.0f);
                        stroke_.bristleCarryB[b] = static_cast<float>(mB) * (1.0f / 255.0f);
                    }
                }
            }
        }
    }

    // Multi-Color Brush (Dec 28 v0.6): Gradient along stroke distance or Order Step/Cycle per dab
    const bool multiActive = multiColor_.enabled && multiColor_.count >= 2 &&
        mode != BrushMode::Eraser && mode != BrushMode::Smudge &&
        mode != BrushMode::ClearWater && mode != BrushMode::WaterLift;
    const bool multiRibbon = multiActive && (multiColor_.mode == 1);
    if (multiActive && !multiRibbon) {
        if (multiColor_.mode == 0) {
            const float cycleLen = std::max(110.0f, stroke_.baseSize * 6.0f);
            const float phase = std::fmod(stroke_.strokeDist / cycleLen, 2.0f);
            const float pingPong = (phase <= 1.0f) ? phase : (2.0f - phase);
            sampleMultiColorKmLocked(pingPong, srcR, srcG, srcB);
        } else {
            const int32_t stopIdx = static_cast<int32_t>((stroke_.dabCount / 2) % multiColor_.count);
            const uint32_t c = multiColor_.colors[stopIdx];
            srcR = static_cast<uint8_t>((c >> 16) & 0xFFu);
            srcG = static_cast<uint8_t>((c >> 8) & 0xFFu);
            srcB = static_cast<uint8_t>(c & 0xFFu);
        }
    }

    // Real-time Watercolor Physics Hooks:
    // 1. Clear Water Brush: paints pure water puddles & reactivates settled/wet pigment without depositing color
    if (mode == BrushMode::ClearWater) {
        const float waterAmt = clampf(alpha * 0.58f, 0.14f, 0.85f);
        watercolorSim_.depositWaterDab(cx, cy, radius * 1.15f, waterAmt, 0.72f);
        watercolorSim_.reactivateWetPigmentDab(cx, cy, radius * 1.05f, clampf(alpha * 0.65f, 0.12f, 0.85f));
        watercolorField_.wetSpot(cx, cy, radius * 1.15f, clampf(alpha * 0.55f, 0.14f, 0.85f));
        ++totalDabsStamped_;
        ++stroke_.dabCount;
        return;
    }
    // 2. Thirsty Lift Sponge: lifts mobile/settled watercolor pigment preferentially off paper peaks
    if (mode == BrushMode::WaterLift) {
        watercolorSim_.liftPigmentDab(cx, cy, radius * 1.05f, clampf(alpha * 0.65f, 0.12f, 0.90f));
    }
    // 2b. Eraser over active watercolor cleanly erases water & wet pigment in the fluid sim too
    if (mode == BrushMode::Eraser) {
        watercolorSim_.eraseDab(cx, cy, radius * 1.02f, alpha);
    }
    // 3. Watercolor brush: inject live fluid pigment into WatercolorFluidSim for real-time pooling & capillary blooms
    if (mode == BrushMode::Watercolor) {
        const float localWater = watercolorSim_.sampleWaterAtDoc(cx, cy);
        if (localWater > 0.045f || brushParams_.wetMix >= 0.25f) {
            const float effWcSpacing = clampf(
                std::max(0.5f / std::max(0.5f, stroke_.baseSize), stroke_.spacing),
                0.02f,
                1.0f
            );
            // Spacing-compensated fluid injection keeps single strokes luminous & translucent while re-passes glaze richly
            const float wcSpacingFlow = clampf(std::sqrt(effWcSpacing) * 0.58f, 0.14f, 0.46f);
            const float flowClamped = clampf(brushParams_.flow, 0.15f, 1.0f);
            const float wetness = localWater > 0.045f
                ? clampf(std::max(brushParams_.wetMix, 0.78f), 0.45f, 1.0f)
                : clampf(0.28f + brushParams_.wetMix * 0.68f, 0.22f, 0.96f);
            const float targetLoad = clampf(alpha * flowClamped * 1.12f, 0.08f, 0.94f);
            const float granDensity = clampf(brushParams_.granulationDensity, 0.0f, 1.0f);
            const float bleedRadius = clampf(brushParams_.wetEdgeBleedRadius, 0.0f, 1.0f);
            watercolorSim_.injectPigmentDab(
                cx, cy, radius * 1.04f,
                srcR, srcG, srcB,
                alpha * flowClamped * wcSpacingFlow,
                wetness,
                targetLoad,
                granDensity,
                bleedRadius
            );
            ++totalDabsStamped_;
            ++stroke_.dabCount;
            return;
        }
    }

    const float srcRf = static_cast<float>(srcR) * (1.0f / 255.0f);
    const float srcGf = static_cast<float>(srcG) * (1.0f / 255.0f);
    const float srcBf = static_cast<float>(srcB) * (1.0f / 255.0f);

    float smudgeR = 0.0f, smudgeG = 0.0f, smudgeB = 0.0f, smudgeA = 0.0f;
    if (mode == BrushMode::Smudge) {
        const float sampleR = (brushParams_.blendSubMode == 1) ? std::max(2.0f, radius * 1.15f) : radius;
        if (brushParams_.sampleAllLayers) {
            sampleCompositeRegionLocked(cx, cy, sampleR, smudgeR, smudgeG, smudgeB, smudgeA);
        } else {
            sampleRegionLocked(layer, cx, cy, sampleR, smudgeR, smudgeG, smudgeB, smudgeA);
        }
        // Water Blend subtly hydrates paper under the blend stroke
        if (brushParams_.blendSubMode == 2) {
            watercolorSim_.depositWaterDab(cx, cy, radius * 0.9f, clampf(alpha * 0.28f, 0.06f, 0.44f), 0.58f);
        }
        // Longer pigment carry when wetMix is higher; instant clean pickup if entering paint from transparent canvas
        const float pullMod = 1.0f - clampf(brushParams_.wetMix, 0.0f, 1.0f) * 0.52f;
        const float pickup = (brushParams_.blendSubMode == 1) ? 0.86f
            : (brushParams_.blendSubMode == 2 ? (0.48f * pullMod) : clampf(0.32f * pullMod, 0.12f, 0.45f));
        if (!stroke_.carryInitialized) {
            if (smudgeA <= 0.01f) {
                ++totalDabsStamped_;
                ++stroke_.dabCount;
                return;
            }
            stroke_.carryR = smudgeR;
            stroke_.carryG = smudgeG;
            stroke_.carryB = smudgeB;
            stroke_.carryA = smudgeA;
            stroke_.carryInitialized = true;
        } else {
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

    // Spacing-compensated per-dab flow matching webapp brushEngine.ts (lines 958-989)
    const float effSpacing = clampf(
        std::max(0.5f / std::max(0.5f, stroke_.baseSize), stroke_.spacing),
        0.02f,
        1.0f
    );
    float spacingFlow = 1.0f;
    if (mode == BrushMode::Eraser) {
        if (brushParams_.eraserStyle == 2) spacingFlow = clampf(0.24f + effSpacing * 0.90f, 0.22f, 0.46f);
        else if (brushParams_.eraserStyle == 3) spacingFlow = clampf(0.42f + effSpacing * 1.40f, 0.38f, 0.68f);
        else if (brushParams_.eraserStyle == 1) spacingFlow = clampf(std::sqrt(effSpacing) * 0.82f, 0.28f, 0.65f);
    } else if (mode == BrushMode::Airbrush) {
        spacingFlow = clampf(std::sqrt(effSpacing) * 0.48f, 0.10f, 0.42f);
    } else if (mode == BrushMode::Watercolor) {
        spacingFlow = clampf(std::sqrt(effSpacing) * 0.74f, 0.20f, 0.64f);
    } else if (mode == BrushMode::Marker) {
        spacingFlow = clampf(std::sqrt(effSpacing) * 0.88f, 0.26f, 0.78f);
    } else if (isGraphiteMedium) {
        spacingFlow = clampf(0.32f + effSpacing * 1.85f, 0.26f, 0.72f);
    } else if (mode == BrushMode::Oil || mode == BrushMode::Acrylic) {
        spacingFlow = clampf(0.48f + effSpacing * 1.95f, 0.42f, 0.92f);
    } else if (mode == BrushMode::Paint) {
        spacingFlow = clampf(0.45f + effSpacing * 2.10f, 0.40f, 0.95f);
    }

    const float effAlpha = clampf(alpha * clampf(brushParams_.flow, 0.05f, 1.0f) * spacingFlow, 0.004f, 1.0f);
    // Velocity-aware dry-brush starvation (0..1) computed once per dab (zero hot-path allocations)
    const float velNorm = clampf(stroke_.smoothedVel * 0.045f, 0.0f, 1.0f);
    const bool isDryBreakMedium =
        (mode == BrushMode::Acrylic && brushParams_.wetMix < 0.16f && brushParams_.grainAmount > 0.35f) ||
        (mode == BrushMode::Charcoal) ||
        (mode == BrushMode::Rotring && brushParams_.grainAmount > 0.35f) ||
        (brushParams_.kernel == StampKernel::CalligraphyNib && brushParams_.grainAmount > 0.35f);
    const float dryVelShift = isDryBreakMedium ? (velNorm * 0.24f) : (isGraphiteMedium ? velNorm * 0.12f : 0.0f);
    const float wcBleed = clampf(brushParams_.wetEdgeBleedRadius, 0.0f, 1.0f);
    const float wcGran = clampf(brushParams_.granulationDensity, 0.0f, 1.0f);
    const bool useImpastoHighlight =
        (mode == BrushMode::Oil || brushParams_.kernel == StampKernel::PaletteKnife) && radius >= 4.0f;
    // Zero-allocation per-stroke opacity ceiling via pendingStrokeDeltas_ beforePixels!
    // Prevents overlapping dabs in a single stroke from self-darkening past the chosen Opacity slider.
    const bool capStrokeOpacity = !layer.alphaLock &&
        mode != BrushMode::Eraser && mode != BrushMode::WaterLift && mode != BrushMode::Smudge &&
        alpha < 0.992f;
    const float strokeOpacityCap = clampf(alpha, 0.01f, 1.0f);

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
                if (mode == BrushMode::Eraser || mode == BrushMode::WaterLift || layer.alphaLock) continue;
                captureTileBeforeStrokeLocked(layer, key);
                it = layer.tiles.emplace(key, TileData{}).first;
                layer.clearedTiles.erase(key);
            } else {
                captureTileBeforeStrokeLocked(layer, key);
            }

            const uint8_t* beforePixels = nullptr;
            if (capStrokeOpacity) {
                auto bit = pendingStrokeDeltas_.find(key);
                if (bit != pendingStrokeDeltas_.end() && bit->second.hadBefore &&
                    bit->second.beforePixels.size() >= kTileBytes) {
                    beforePixels = bit->second.beforePixels.data();
                }
            }

            uint8_t* pixels = it->second.pixels.data();
            bool modified = false;

            for (int32_t py = py0; py <= py1; ++py) {
                const float dy = (static_cast<float>(py) + 0.5f) - cy;
                const float dy2 = dy * dy;
                const int32_t lyTile = py - tileOriginY;
                uint8_t* rowPtr = pixels + (lyTile * kTileSize * 4);
                const uint8_t* beforeRowPtr = beforePixels ? (beforePixels + (lyTile * kTileSize * 4)) : nullptr;

                for (int32_t px = px0; px <= px1; ++px) {
                    if (selection_.mode != 0 && !isPixelSelectedLocked(px, py)) continue;
                    const float dx = (static_cast<float>(px) + 0.5f) - cx;
                    float dist2 = dx * dx + dy2;
                    float normDist = 0.0f;
                    float lxLocal = 0.0f;
                    float lyLocal = 0.0f;

                    if (isAnisotropic || hasCustomKernel || !customTipAlpha_.empty()) {
                        const float rx = dx * cosA - dy * sinA;
                        const float ry = (dx * sinA + dy * cosA) / aspectY;
                        dist2 = rx * rx + ry * ry;
                        if (dist2 > radius2) continue;
                        normDist = std::sqrt(dist2) * invR;
                        lxLocal = rx * invR;
                        lyLocal = ry * invR;
                    } else {
                        if (dist2 > radius2) continue;
                        normDist = std::sqrt(dist2) * invR;
                    }

                    float falloff = 0.0f;
                    if (customTipW_ > 0 && customTipH_ > 0 && !customTipAlpha_.empty()) {
                        const float u = (lxLocal * 0.5f + 0.5f) * static_cast<float>(customTipW_ - 1);
                        const float v = (lyLocal * 0.5f + 0.5f) * static_cast<float>(customTipH_ - 1);
                        if (u >= 0.0f && v >= 0.0f && u <= static_cast<float>(customTipW_ - 1) && v <= static_cast<float>(customTipH_ - 1)) {
                            const int32_t ix0 = clampi(static_cast<int32_t>(u), 0, customTipW_ - 1);
                            const int32_t iy0 = clampi(static_cast<int32_t>(v), 0, customTipH_ - 1);
                            const int32_t ix1 = std::min(ix0 + 1, customTipW_ - 1);
                            const int32_t iy1 = std::min(iy0 + 1, customTipH_ - 1);
                            const float fx = u - static_cast<float>(ix0);
                            const float fy = v - static_cast<float>(iy0);
                            const float a00 = static_cast<float>(customTipAlpha_[static_cast<std::size_t>(iy0) * customTipW_ + ix0]) * (1.0f / 255.0f);
                            const float a10 = static_cast<float>(customTipAlpha_[static_cast<std::size_t>(iy0) * customTipW_ + ix1]) * (1.0f / 255.0f);
                            const float a01 = static_cast<float>(customTipAlpha_[static_cast<std::size_t>(iy1) * customTipW_ + ix0]) * (1.0f / 255.0f);
                            const float a11 = static_cast<float>(customTipAlpha_[static_cast<std::size_t>(iy1) * customTipW_ + ix1]) * (1.0f / 255.0f);
                            falloff = (a00 * (1.0f - fx) + a10 * fx) * (1.0f - fy) + (a01 * (1.0f - fx) + a11 * fx) * fy;
                        }
                    } else if (hasCustomKernel) {
                        falloff = evalStampKernel(brushParams_.kernel, lxLocal, lyLocal, innerEdge, stampSeed, px, py, radius);
                    } else {
                        falloff = 1.0f - smoothstep(innerEdge, 1.0f, normDist);
                    }

                    // Watercolor capillary rim & feathered wet-edge halo honoring wetEdgeBleedRadius
                    if (mode == BrushMode::Watercolor) {
                        const float rimStart = clampf(0.54f - wcBleed * 0.15f, 0.34f, 0.70f);
                        const float rimPeak = clampf(0.82f + wcBleed * 0.08f, 0.76f, 0.92f);
                        const float edgeRing = 1.0f + (0.16f + wcBleed * 0.34f) *
                            smoothstep(rimStart, rimPeak, normDist) * (1.0f - smoothstep(rimPeak, 1.0f, normDist));
                        const float softBleedFade = wcBleed > 0.50f
                            ? (1.0f - smoothstep(clampf(0.86f - wcBleed * 0.28f, 0.40f, 0.86f), 1.0f, normDist) * (wcBleed - 0.50f) * 0.48f)
                            : 1.0f;
                        falloff *= edgeRing * softBleedFade;
                    }
                    // Multi-Bristle Reservoir modulation for Oil, Acrylic & Bristle Spread fan
                    int32_t bristleIdx = -1;
                    float bristlePerp = 0.0f;
                    float bristleLoadVal = 1.0f;
                    if (useBristle && customTipAlpha_.empty()) {
                        bristlePerp = dx * perpDirX + dy * perpDirY;
                        const float uPerp = clampf((bristlePerp * invR) * 0.5f + 0.5f, 0.0f, 0.999f);
                        bristleIdx = clampi(static_cast<int32_t>(uPerp * StrokeState::kBristleCount), 0, StrokeState::kBristleCount - 1);
                        bristleLoadVal = useBristleReservoir ? stroke_.bristleLoad[bristleIdx] : 1.0f;
                        if (!hasCustomKernel) {
                            const float spread = std::max(0.38f, brushParams_.bristleSpread);
                            const float freq = 1.35f + spread * 1.55f;
                            const float depth = 0.42f + spread * 0.44f;
                            const float wave = 0.5f + 0.5f * std::sin(bristlePerp * freq);
                            const float streak = (1.0f - depth) + depth * (wave * wave);
                            falloff *= streak * (0.28f + 0.72f * bristleLoadVal);
                        } else {
                            falloff *= (0.34f + 0.66f * bristleLoadVal);
                        }
                    }
                    // Custom Bitmap Grain or World-Space Paper Tooth interaction (dry-edge breakup at low pressure + smooth tilt)
                    if (customGrainW_ > 0 && customGrainH_ > 0 && !customGrainAlpha_.empty()) {
                        const int32_t gx = ((px % customGrainW_) + customGrainW_) % customGrainW_;
                        const int32_t gy = ((py % customGrainH_) + customGrainH_) % customGrainH_;
                        const float gVal = static_cast<float>(customGrainAlpha_[static_cast<std::size_t>(gy) * customGrainW_ + gx]) * (1.0f / 255.0f);
                        const float gMix = clampf(brushParams_.grainAmount > 0.05f ? brushParams_.grainAmount : 0.65f, 0.0f, 1.0f);
                        falloff *= (1.0f - gMix) + gVal * gMix;
                    } else if (useGrain || brushParams_.grainAmount > 0.05f) {
                        const float tooth = samplePaperTooth(paperPreset_, px, py);
                        const float pressLift = 1.0f - clampf(stroke_.smoothedPressure, 0.0f, 1.0f) * 0.62f;
                        // Smooth tilt lifts graphite/charcoal/pastel onto upper world-space paper tooth ridges
                        const float tiltToothShift = tiltSmooth * 0.28f;
                        // Radial dry-edge breakup: outer rim breaks up over tooth peaks at low pressure & side tilt
                        const float edgeBreak = isGraphiteMedium
                            ? (smoothstep(0.42f, 0.98f, normDist) * (0.12f + 0.34f * pressLift + tiltSmooth * 0.20f))
                            : 0.0f;
                        float gMask = 1.0f;
                        if (mode == BrushMode::Watercolor) {
                            // Sedimentary mineral pigment settles into concave cotton valleys (1 - tooth)
                            const float valley = 1.0f - tooth;
                            const float valleyPow = valley * (0.35f + 0.65f * valley);
                            const float granSettle = clampf(0.56f - wcGran * 0.42f + valleyPow * (0.48f + wcGran * 0.84f), 0.08f, 1.32f);
                            gMask = granSettle;
                        } else {
                            const float threshold = (mode == BrushMode::Charcoal || mode == BrushMode::Pastel)
                                ? clampf(0.24f + 0.38f * pressLift + tiltToothShift + edgeBreak + dryVelShift, 0.12f, 0.86f)
                                : (mode == BrushMode::Pencil
                                    ? clampf(0.18f + 0.36f * pressLift + tiltToothShift + edgeBreak + dryVelShift, 0.08f, 0.84f)
                                    : clampf(dryVelShift * 1.18f, 0.0f, 0.70f));
                            const float rawCarve = clampf((tooth - threshold) / std::max(0.08f, 1.0f - threshold), 0.0f, 1.0f);
                            gMask = rawCarve * (0.24f + 0.76f * rawCarve);
                        }
                        const float baseGrainMix = (mode == BrushMode::Watercolor)
                            ? std::max(brushParams_.grainAmount, wcGran * 0.90f)
                            : (brushParams_.grainAmount > 0.05f ? brushParams_.grainAmount : (useGrain ? 0.74f : 0.0f));
                        const float gMix = clampf(baseGrainMix + dryVelShift * 0.48f, 0.0f, 1.0f);
                        falloff *= (1.0f - gMix) + gMask * gMix;
                    }

                    float a = clampf(effAlpha * falloff, 0.0f, 1.0f);
                    if (a <= 0.001f) continue;

                    // Multi-Color Ribbon mode or Per-Bristle Oil Reservoir pigment carryover
                    uint8_t pixSrcR = srcR, pixSrcG = srcG, pixSrcB = srcB;
                    float pixSrcRf = srcRf, pixSrcGf = srcGf, pixSrcBf = srcBf;
                    if (multiRibbon) {
                        const float perp = dx * perpDirX + dy * perpDirY;
                        const float uRibbon = clampf((perp * invR) * 0.5f + 0.5f, 0.0f, 1.0f);
                        sampleMultiColorKmLocked(uRibbon, pixSrcR, pixSrcG, pixSrcB);
                        pixSrcRf = static_cast<float>(pixSrcR) * (1.0f / 255.0f);
                        pixSrcGf = static_cast<float>(pixSrcG) * (1.0f / 255.0f);
                        pixSrcBf = static_cast<float>(pixSrcB) * (1.0f / 255.0f);
                    } else if (useBristleReservoir && mode == BrushMode::Oil && bristleIdx >= 0) {
                        pixSrcRf = stroke_.bristleCarryR[bristleIdx];
                        pixSrcGf = stroke_.bristleCarryG[bristleIdx];
                        pixSrcBf = stroke_.bristleCarryB[bristleIdx];
                        pixSrcR = floatToByte(pixSrcRf);
                        pixSrcG = floatToByte(pixSrcGf);
                        pixSrcB = floatToByte(pixSrcBf);
                    }
                    // Bristle-fan directional normal & impasto paint-push edge ridges (luminance-adaptive so dark oils stay deep)
                    if (useImpastoHighlight) {
                        // Top-left gallery light direction (-0.707, -0.707) dotted with perpendicular bristle-ridge normal
                        const float perpLight = (perpDirX * -0.707f + perpDirY * -0.707f);
                        const float ridgeFreq = (brushParams_.kernel == StampKernel::PaletteKnife) ? (10.0f * invR) : (24.0f * invR);
                        const float bristleSlope = std::cos(bristlePerp * ridgeFreq) * perpLight * (1.0f - smoothstep(0.74f, 1.0f, normDist));
                        const float edgeLit = clampf((-dx - dy) * invR * 0.707f, -1.0f, 1.0f);
                        const float edgeRidge = smoothstep(0.58f, 0.90f, normDist) * (1.0f - smoothstep(0.90f, 1.0f, normDist));
                        const float bodyLoad = 0.48f + 0.52f * bristleLoadVal * clampf(brushParams_.paintLoad, 0.2f, 1.0f);
                        const float rawRelief = (bristleSlope * 0.055f + edgeLit * edgeRidge * 0.115f) * bodyLoad;
                        if (std::fabs(rawRelief) > 0.004f) {
                            const float lum = 0.299f * pixSrcRf + 0.587f * pixSrcGf + 0.114f * pixSrcBf;
                            // Adapt specular highlight by pigment luminance so blacks/deep oils never wash grey
                            const float relief = (rawRelief > 0.0f)
                                ? (rawRelief * (0.28f + 0.72f * lum))
                                : (rawRelief * (0.45f + 0.55f * (1.0f - lum * 0.5f)));
                            pixSrcRf = clampf(pixSrcRf + relief, 0.0f, 1.0f);
                            pixSrcGf = clampf(pixSrcGf + relief * 0.96f, 0.0f, 1.0f);
                            pixSrcBf = clampf(pixSrcBf + relief * 0.90f, 0.0f, 1.0f);
                            pixSrcR = floatToByte(pixSrcRf);
                            pixSrcG = floatToByte(pixSrcGf);
                            pixSrcB = floatToByte(pixSrcBf);
                        }
                    }

                    // Non-destructive Layer Mask Painting (when maskEditing is active on this layer)
                    if (layer.maskEnabled && layer.maskEditing) {
                        auto mit = layer.maskTiles.find(key);
                        if (mit == layer.maskTiles.end()) {
                            mit = layer.maskTiles.emplace(key, std::vector<uint8_t>(static_cast<std::size_t>(kTileSize) * kTileSize, 255)).first;
                        }
                        const std::size_t mIdx = static_cast<std::size_t>(lyTile) * kTileSize + static_cast<std::size_t>(px - tileOriginX);
                        const float curM = static_cast<float>(mit->second[mIdx]) * (1.0f / 255.0f);
                        const float lum = (0.299f * pixSrcR + 0.587f * pixSrcG + 0.114f * pixSrcB) * (1.0f / 255.0f);
                        const bool hideMask = (mode == BrushMode::Eraser) || (lum < 0.35f);
                        const float targetM = hideMask ? 0.0f : 1.0f;
                        mit->second[mIdx] = floatToByte(curM + (targetM - curM) * a);
                        modified = true;
                        continue;
                    }

                    const int32_t colOff = (px - tileOriginX) * 4;
                    uint8_t* p = rowPtr + colOff;
                    const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
                    if (layer.alphaLock && dA <= 0.001f) continue;

                    // Apply zero-allocation per-stroke opacity ceiling against beforePixels so overlapping dabs never over-darken
                    if (capStrokeOpacity) {
                        const float beforeA = beforeRowPtr ? (static_cast<float>(beforeRowPtr[colOff + 3]) * (1.0f / 255.0f)) : 0.0f;
                        const float maxStrokeA = beforeA + strokeOpacityCap * (1.0f - beforeA);
                        if (dA >= maxStrokeA - 0.0015f) continue;
                        const float uncappedOutA = a + dA * (1.0f - a);
                        if (uncappedOutA > maxStrokeA) {
                            a = clampf((maxStrokeA - dA) / std::max(0.001f, 1.0f - dA), 0.0f, a);
                            if (a <= 0.001f) continue;
                        }
                    }

                    const float invA = 1.0f - a;

                    if (mode == BrushMode::Eraser || mode == BrushMode::WaterLift) {
                        if (layer.alphaLock) continue;
                        float liftFactor = a;
                        if (mode == BrushMode::WaterLift) {
                            // Translucent peak-first watercolor lift-back: preserves soft valley glaze instead of hard alpha clipping
                            const float tooth = samplePaperTooth(paperPreset_, px, py);
                            const float softBell = 1.0f - smoothstep(0.0f, 1.0f, normDist);
                            const float peakLift = clampf(a * softBell * (0.20f + 0.48f * tooth), 0.0f, 0.56f);
                            const float minStainA = dA * (0.22f + (1.0f - tooth) * 0.24f);
                            const float nextA = std::max(minStainA, dA * (1.0f - peakLift));
                            const float keep = (dA > 0.001f) ? clampf(nextA / dA, 0.20f, 1.0f) : 1.0f;
                            p[0] = floatToByte((static_cast<float>(p[0]) * (1.0f / 255.0f)) * keep);
                            p[1] = floatToByte((static_cast<float>(p[1]) * (1.0f / 255.0f)) * keep);
                            p[2] = floatToByte((static_cast<float>(p[2]) * (1.0f / 255.0f)) * keep);
                            p[3] = floatToByte(nextA);
                            modified = true;
                            continue;
                        } else if (brushParams_.eraserStyle == 2) {
                            // Kneaded Rubber: gentle pressure-sensitive graphite lifting
                            liftFactor = clampf(a * (0.18f + 0.44f * stroke_.smoothedPressure), 0.0f, 0.68f);
                        } else if (brushParams_.eraserStyle == 3) {
                            // Textured Grain: erases along paper tooth ridges
                            const float tooth = samplePaperTooth(paperPreset_, px, py);
                            liftFactor = clampf(a * (0.30f + 0.70f * tooth), 0.0f, 1.0f);
                        }
                        const float keep = 1.0f - liftFactor;
                        p[0] = floatToByte((static_cast<float>(p[0]) * (1.0f / 255.0f)) * keep);
                        p[1] = floatToByte((static_cast<float>(p[1]) * (1.0f / 255.0f)) * keep);
                        p[2] = floatToByte((static_cast<float>(p[2]) * (1.0f / 255.0f)) * keep);
                        p[3] = floatToByte(dA * keep);
                    } else if (mode == BrushMode::Smudge) {
                        const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
                        const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
                        const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
                        float blend = a * 0.65f;
                        if (brushParams_.blendSubMode == 1) {
                            blend = a * 0.42f; // Soften / Blur
                        } else if (brushParams_.blendSubMode == 2) {
                            // Water Blend: preserve transparency cleanly without opaque smears
                            if (dA <= 0.005f) continue;
                            blend = a * 0.48f;
                        } else if (brushParams_.blendSubMode == 3) {
                            // Grain Rub: tooth-modulated pastel/charcoal smudge
                            blend = a * (0.28f + 0.56f * samplePaperTooth(paperPreset_, px, py));
                        } else if (brushParams_.blendSubMode == 4) {
                            // Stipple blend: smooth organic bilinear stipple texture (no harsh 1px pixel noise)
                            const float stip = paperValueNoise(static_cast<float>(px) * 0.42f, static_cast<float>(py) * 0.42f);
                            const float stipMask = smoothstep(0.32f, 0.72f, stip);
                            if (stipMask <= 0.02f) continue;
                            blend = a * 0.62f * stipMask;
                        }
                        const float invBlend = 1.0f - blend;
                        const bool keepAlpha = layer.alphaLock || (brushParams_.blendSubMode == 2);
                        const float nextA = keepAlpha ? dA : (smudgeA * blend + dA * invBlend);
                        const bool useKmSmudge = (brushParams_.kmMix || brushParams_.blendSubMode == 2) && dA > 0.02f && smudgeA > 0.02f;
                        if (useKmSmudge) {
                            const float invDA = 1.0f / dA;
                            const uint8_t dR8 = floatToByte(clampf(dR * invDA, 0.0f, 1.0f));
                            const uint8_t dG8 = floatToByte(clampf(dG * invDA, 0.0f, 1.0f));
                            const uint8_t dB8 = floatToByte(clampf(dB * invDA, 0.0f, 1.0f));
                            const uint8_t sR8 = floatToByte(clampf(smudgeR, 0.0f, 1.0f));
                            const uint8_t sG8 = floatToByte(clampf(smudgeG, 0.0f, 1.0f));
                            const uint8_t sB8 = floatToByte(clampf(smudgeB, 0.0f, 1.0f));
                            uint8_t mR8 = sR8, mG8 = sG8, mB8 = sB8;
                            mixKubelkaMunk7BandRgb(dR8, dG8, dB8, sR8, sG8, sB8, clampf(blend, 0.0f, 1.0f), mR8, mG8, mB8);
                            p[0] = floatToByte((static_cast<float>(mR8) * (1.0f / 255.0f)) * nextA);
                            p[1] = floatToByte((static_cast<float>(mG8) * (1.0f / 255.0f)) * nextA);
                            p[2] = floatToByte((static_cast<float>(mB8) * (1.0f / 255.0f)) * nextA);
                            p[3] = floatToByte(nextA);
                        } else {
                            const float targetA = keepAlpha ? dA : smudgeA;
                            p[0] = floatToByte((smudgeR * targetA) * blend + dR * invBlend);
                            p[1] = floatToByte((smudgeG * targetA) * blend + dG * invBlend);
                            p[2] = floatToByte((smudgeB * targetA) * blend + dB * invBlend);
                            p[3] = floatToByte(nextA);
                        }
                    } else if (mode == BrushMode::Marker && dA > 0.005f) {
                        // Authentic Copic alcohol-dye overprint: translucent multiplicative glazing on overlapping strokes
                        const float invDA = 1.0f / dA;
                        const float uR = clampf((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f);
                        const float uG = clampf((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f);
                        const float uB = clampf((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f);
                        const float outA = layer.alphaLock ? dA : (a + dA * invA);
                        // Blend 68% multiplicative dye filter + 32% translucent pigment overprint
                        const float mulR = uR * (1.0f - a * 0.72f + a * 0.72f * pixSrcRf);
                        const float mulG = uG * (1.0f - a * 0.72f + a * 0.72f * pixSrcGf);
                        const float mulB = uB * (1.0f - a * 0.72f + a * 0.72f * pixSrcBf);
                        const float overR = pixSrcRf * a + uR * invA;
                        const float overG = pixSrcGf * a + uG * invA;
                        const float overB = pixSrcBf * a + uB * invA;
                        const float resR = clampf(mulR * 0.68f + overR * 0.32f, 0.0f, 1.0f);
                        const float resG = clampf(mulG * 0.68f + overG * 0.32f, 0.0f, 1.0f);
                        const float resB = clampf(mulB * 0.68f + overB * 0.32f, 0.0f, 1.0f);
                        p[0] = floatToByte(resR * outA);
                        p[1] = floatToByte(resG * outA);
                        p[2] = floatToByte(resB * outA);
                        p[3] = floatToByte(outA);
                    } else if (useKM) {
                        if (dA <= 0.005f) {
                            p[0] = floatToByte(pixSrcRf * a);
                            p[1] = floatToByte(pixSrcGf * a);
                            p[2] = floatToByte(pixSrcBf * a);
                            p[3] = floatToByte(a);
                        } else {
                            const float invDA = 1.0f / dA;
                            const uint8_t dR8 = floatToByte(clampf((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));
                            const uint8_t dG8 = floatToByte(clampf((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));
                            const uint8_t dB8 = floatToByte(clampf((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invDA, 0.0f, 1.0f));

                            const float outA = layer.alphaLock ? dA : (a + dA * invA);
                            const float mixW = a / std::max(0.001f, a + dA * invA);
                            uint8_t mR8 = pixSrcR, mG8 = pixSrcG, mB8 = pixSrcB;
                            mixKubelkaMunk7BandRgb(dR8, dG8, dB8, pixSrcR, pixSrcG, pixSrcB, mixW, mR8, mG8, mB8);

                            p[0] = floatToByte((static_cast<float>(mR8) * (1.0f / 255.0f)) * outA);
                            p[1] = floatToByte((static_cast<float>(mG8) * (1.0f / 255.0f)) * outA);
                            p[2] = floatToByte((static_cast<float>(mB8) * (1.0f / 255.0f)) * outA);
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
                            p[0] = floatToByte(pixSrcRf * outA * k + dR * invK);
                            p[1] = floatToByte(pixSrcGf * outA * k + dG * invK);
                            p[2] = floatToByte(pixSrcBf * outA * k + dB * invK);
                            p[3] = floatToByte(outA);
                        } else {
                            p[0] = floatToByte(pixSrcRf * a + dR * invA);
                            p[1] = floatToByte(pixSrcGf * a + dG * invA);
                            p[2] = floatToByte(pixSrcBf * a + dB * invA);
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
    stroke_.ropeX = x;
    stroke_.ropeY = y;
    stroke_.lastPressure = p;
    stroke_.smoothedPressure = p;
    stroke_.lastTilt = clampf(tilt, 0.0f, 1.0f);
    stroke_.lastAzimuth = azimuth;
    stroke_.lastDirAngle = azimuth;
    stroke_.lastTimestampMs = timestampMs;
    stroke_.rngState = static_cast<uint32_t>(timestampMs * 100.0) ^ 0x9E3779B9u;
    for (int32_t i = 0; i < 4; ++i) {
        stroke_.histX[i] = x;
        stroke_.histY[i] = y;
        stroke_.histP[i] = p;
        stroke_.histT[i] = stroke_.lastTilt;
    }
    stroke_.histCount = 1;

    if (mode == BrushMode::Watercolor || mode == BrushMode::ClearWater) {
        watercolorSim_.beginStroke();
    }

    const uint8_t srcR = static_cast<uint8_t>((argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(argb & 0xFFu);

    // Per-brush pressure-to-size & pressure-to-opacity calibration matching webapp brushes.ts
    float sizeP = 0.30f + 0.70f * p;
    float opP = 0.65f + 0.35f * p;
    switch (mode) {
        case BrushMode::Rotring:     sizeP = 0.84f + 0.16f * p; opP = 0.94f + 0.06f * p; break;
        case BrushMode::Calligraphy: sizeP = 0.10f + 0.90f * std::pow(p, 0.92f); opP = 0.90f + 0.10f * p; break;
        case BrushMode::Marker:      sizeP = 0.86f + 0.14f * p; opP = 0.84f + 0.16f * p; break;
        case BrushMode::Pencil:
        case BrushMode::Charcoal:
        case BrushMode::Pastel:      sizeP = 0.34f + 0.66f * p; opP = 0.24f + 0.76f * std::pow(p, 0.88f); break;
        case BrushMode::Airbrush:    sizeP = 0.55f + 0.45f * p; opP = 0.18f + 0.82f * p; break;
        case BrushMode::Watercolor:  sizeP = 0.36f + 0.64f * p; opP = 0.26f + 0.74f * std::pow(p, 0.85f); break;
        case BrushMode::Oil:
        case BrushMode::Acrylic:     sizeP = 0.38f + 0.62f * p; opP = 0.54f + 0.46f * p; break;
        case BrushMode::Eraser:      sizeP = 0.40f + 0.60f * p; opP = 0.50f + 0.50f * p; break;
        default: break;
    }
    const bool isDryShading = (mode == BrushMode::Pencil || mode == BrushMode::Charcoal || mode == BrushMode::Pastel);
    const bool isWetShading = (mode == BrushMode::Watercolor || mode == BrushMode::Oil || mode == BrushMode::Acrylic);
    const float tiltEnv = smoothstep(0.02f, 0.92f, stroke_.lastTilt);
    const float tiltBoost = isDryShading
        ? (1.0f + tiltEnv * 1.50f)
        : (isWetShading ? (1.0f + tiltEnv * 0.45f) : (1.0f + tiltEnv * 0.32f));
    const float tiltOpScale = isDryShading
        ? (1.0f - tiltEnv * 0.38f)
        : (isWetShading ? (1.0f - tiltEnv * 0.14f) : 1.0f);
    const float startTaper = 1.0f - clampf(brushParams_.taper * 0.42f, 0.0f, 0.42f);
    const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * sizeP * tiltBoost * startTaper);
    const float dabOpacity = clampf(stroke_.baseOpacity * opP * tiltOpScale, 0.015f, 1.0f);
    stampWithSymmetryLocked(*layer, x, y, radius, dabOpacity, stroke_.hardness, srcR, srcG, srcB, azimuth, stroke_.lastTilt, mode);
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

    // 1. Optional Rope / Pulled-String Stabilizer (ported from brushEngine.ts)
    float targetX = x;
    float targetY = y;
    if (brushParams_.ropeRadiusPx > 1.0f) {
        const float rdx = x - stroke_.ropeX;
        const float rdy = y - stroke_.ropeY;
        const float rDist = std::hypot(rdx, rdy);
        if (rDist <= brushParams_.ropeRadiusPx) {
            return 0; // Pointer still inside slack rope radius
        }
        const float pull = (rDist - brushParams_.ropeRadiusPx) / rDist;
        stroke_.ropeX += rdx * pull;
        stroke_.ropeY += rdy * pull;
        targetX = stroke_.ropeX;
        targetY = stroke_.ropeY;
    }

    // 2. Exponential streamline stabilizer
    const float posAlpha = 1.0f - clampf(stabilizer_, 0.0f, 0.90f);
    const float nextX = stroke_.smoothedX + (targetX - stroke_.smoothedX) * posAlpha;
    const float nextY = stroke_.smoothedY + (targetY - stroke_.smoothedY) * posAlpha;

    const float dx = nextX - stroke_.lastX;
    const float dy = nextY - stroke_.lastY;
    const float dist = std::hypot(dx, dy);
    if (dist < 0.1f) return 0;

    const float dirAngle = std::atan2(dy, dx);
    const float dt = clampf(static_cast<float>(timestampMs - stroke_.lastTimestampMs), 1.0f, 64.0f);
    const float rawVel = dist / dt; // canvas px per ms
    stroke_.smoothedVel = stroke_.smoothedVel * 0.65f + rawVel * 0.35f;
    stroke_.lastVelX = dx / dt;
    stroke_.lastVelY = dy / dt;
    stroke_.lastDirAngle = dirAngle;

    const float rawP = clampf(pressure > 0.0f ? pressure : stroke_.smoothedPressure, 0.02f, 1.0f);
    const float pTarget = std::pow(rawP, pressureGamma_);
    // Fast asymmetric pressure attack/release for Ink & Calligraphy pens so thick-to-thin swells feel instantaneous
    const bool isFastInk = (stroke_.mode == BrushMode::Calligraphy || stroke_.mode == BrushMode::Rotring);
    const float pTau = isFastInk
        ? ((pTarget >= stroke_.smoothedPressure) ? 4.2f : 5.4f)
        : 10.0f;
    const float pLerp = clampf(1.0f - std::exp(-dt / pTau), isFastInk ? 0.32f : 0.15f, 0.96f);
    const float nextP = stroke_.smoothedPressure + (pTarget - stroke_.smoothedPressure) * pLerp;
    // Smooth S Pen tilt & azimuth via short exponential filter to eliminate 1-frame EMR sensor jitter
    const float rawTilt = clampf(tilt, 0.0f, 1.0f);
    const float tLerp = clampf(1.0f - std::exp(-dt / 14.0f), 0.18f, 0.90f);
    const float nextTilt = stroke_.lastTilt + (rawTilt - stroke_.lastTilt) * tLerp;
    const float azDiff = std::atan2(std::sin(azimuth - stroke_.lastAzimuth), std::cos(azimuth - stroke_.lastAzimuth));
    const float nextAzimuth = stroke_.lastAzimuth + azDiff * tLerp;

    // Push into 4-point Catmull-Rom control ring
    if (stroke_.histCount < 4) {
        const int32_t idx = stroke_.histCount++;
        stroke_.histX[idx] = nextX;
        stroke_.histY[idx] = nextY;
        stroke_.histP[idx] = nextP;
        stroke_.histT[idx] = nextTilt;
    } else {
        for (int32_t i = 0; i < 3; ++i) {
            stroke_.histX[i] = stroke_.histX[i + 1];
            stroke_.histY[i] = stroke_.histY[i + 1];
            stroke_.histP[i] = stroke_.histP[i + 1];
            stroke_.histT[i] = stroke_.histT[i + 1];
        }
        stroke_.histX[3] = nextX;
        stroke_.histY[3] = nextY;
        stroke_.histP[3] = nextP;
        stroke_.histT[3] = nextTilt;
    }

    // Honor configured spacing for discrete stamp/scatter brushes (spacing >= 0.26) so Flowers/Stars/Hearts/Chains/Scales
    // stamp crisply instead of smearing into overlapping blobs, while continuous drawing brushes compensate for anisotropic nibs!
    const bool isStampSpacing = (stroke_.spacing >= 0.26f) || (stroke_.mode == BrushMode::Splatter);
    const float aspectStepScale = (!isStampSpacing && brushParams_.roundness < 0.85f)
        ? clampf(brushParams_.roundness, 0.35f, 1.0f)
        : 1.0f;
    const float baseStep = std::max(0.38f, stroke_.baseSize * stroke_.spacing * aspectStepScale);
    const float maxContStep = isFastInk
        ? std::max(0.38f, stroke_.baseSize * 0.085f * aspectStepScale)
        : std::max(0.55f, stroke_.baseSize * 0.16f * aspectStepScale);
    const float stepDist = isStampSpacing
        ? std::max(2.0f, stroke_.baseSize * stroke_.spacing)
        : std::min(baseStep, maxContStep);

    // Exact physical distance-remainder accumulator: prevents 120Hz/240Hz slow S-Pen strokes from over-stamping!
    const float availDist = stroke_.spacingResidual + dist;
    const int32_t steps = clampi(static_cast<int32_t>(std::floor(availDist / stepDist)), 0, 512);

    const uint8_t srcR = static_cast<uint8_t>((stroke_.argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((stroke_.argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(stroke_.argb & 0xFFu);

    const float startX = stroke_.lastX;
    const float startY = stroke_.lastY;
    const float startP = stroke_.smoothedPressure;
    const float startTilt = stroke_.lastTilt;
    const float startAzimuth = stroke_.lastAzimuth;
    const float azSpan = std::atan2(std::sin(nextAzimuth - startAzimuth), std::cos(nextAzimuth - startAzimuth));

    // Velocity-driven taper: fast sweeps thin cleanly when velocityTaper > 0
    const float velNorm = clampf(stroke_.smoothedVel * 0.35f, 0.0f, 1.0f);
    const float velScale = 1.0f - clampf(brushParams_.velocityTaper, 0.0f, 0.85f) * 0.42f * velNorm;

    const auto evalCatmullRom = [](float p0, float p1, float p2, float p3, float t) -> float {
        const float t2 = t * t;
        const float t3 = t2 * t;
        return 0.5f * ((2.0f * p1) +
            (-p0 + p2) * t +
            (2.0f * p0 - 5.0f * p1 + 4.0f * p2 - p3) * t2 +
            (-p0 + 3.0f * p1 - 3.0f * p2 + p3) * t3);
    };

    const bool useCatmull = (stroke_.histCount >= 4);
    const bool useQuadFallback = (stroke_.histCount == 3);
    const int32_t hLast = stroke_.histCount - 1;
    const float p1x = useCatmull ? stroke_.histX[1] : stroke_.histX[0];
    const float p2x = useCatmull ? stroke_.histX[2] : stroke_.histX[std::max(0, hLast - 1)];
    const float p3x = stroke_.histX[std::max(0, hLast)];
    const float p1y = useCatmull ? stroke_.histY[1] : stroke_.histY[0];
    const float p2y = useCatmull ? stroke_.histY[2] : stroke_.histY[std::max(0, hLast - 1)];
    const float p3y = stroke_.histY[std::max(0, hLast)];
    // Corner-angle guard: silky C1/C2 curves (up to 0.94 spline weight, zero polygonal cornering) while keeping sharp zig-zags crisp
    float splineWeight = 0.0f;
    if (useCatmull || useQuadFallback) {
        const float prevDx = p2x - p1x;
        const float prevDy = p2y - p1y;
        const float curDx = p3x - p2x;
        const float curDy = p3y - p2y;
        const float prevLen = std::hypot(prevDx, prevDy);
        const float curLen = std::hypot(curDx, curDy);
        if (prevLen > 0.20f && curLen > 0.20f) {
            const float align = (prevDx * curDx + prevDy * curDy) / (prevLen * curLen);
            if (align > 0.12f) {
                const float smoothAlign = smoothstep(0.12f, 0.78f, align);
                splineWeight = smoothAlign * (isFastInk ? 0.94f : 0.86f);
            }
        }
    }

    // Smooth Hermite entry-taper ramp over initial stroke length so tapered inks/pencils start crisp, never stubby
    const float entryTaperLen = (brushParams_.taper > 0.06f &&
        stroke_.mode != BrushMode::Eraser && stroke_.mode != BrushMode::Smudge &&
        stroke_.mode != BrushMode::ClearWater && stroke_.mode != BrushMode::WaterLift)
        ? std::max(4.0f, stroke_.baseSize * 1.45f * brushParams_.taper)
        : 0.0f;
    const float minEntryScale = 1.0f - clampf(brushParams_.taper * 0.58f, 0.0f, 0.58f);

    const bool isDryShading = (stroke_.mode == BrushMode::Pencil || stroke_.mode == BrushMode::Charcoal || stroke_.mode == BrushMode::Pastel);
    const bool isWetShading = (stroke_.mode == BrushMode::Watercolor || stroke_.mode == BrushMode::Oil || stroke_.mode == BrushMode::Acrylic);

    const float invDist = 1.0f / std::max(0.0001f, dist);
    for (int32_t i = 1; i <= steps; ++i) {
        const float sampleAlong = static_cast<float>(i) * stepDist - stroke_.spacingResidual;
        const float t = clampf(sampleAlong * invDist, 0.0f, 1.0f);
        float px = startX + dx * t;
        float py = startY + dy * t;
        if (splineWeight > 0.01f) {
            // Blend Catmull-Rom / quadratic spline over smooth spans only (0 weight on sharp turns)
            const float ghostX = p3x + (p3x - p2x);
            const float ghostY = p3y + (p3y - p2y);
            const float crX = evalCatmullRom(p1x, p2x, p3x, ghostX, t);
            const float crY = evalCatmullRom(p1y, p2y, p3y, ghostY, t);
            px = px * (1.0f - splineWeight) + crX * splineWeight;
            py = py * (1.0f - splineWeight) + crY * splineWeight;
        }
        const float pp = startP + (nextP - startP) * t;
        const float tt = startTilt + (nextTilt - startTilt) * t;
        const float aa = startAzimuth + azSpan * t;
        float sizeP = 0.30f + 0.70f * pp;
        float opP = 0.65f + 0.35f * pp;
        switch (stroke_.mode) {
            case BrushMode::Rotring:     sizeP = 0.84f + 0.16f * pp; opP = 0.94f + 0.06f * pp; break;
            case BrushMode::Calligraphy: sizeP = 0.10f + 0.90f * std::pow(pp, 0.92f); opP = 0.90f + 0.10f * pp; break;
            case BrushMode::Marker:      sizeP = 0.86f + 0.14f * pp; opP = 0.84f + 0.16f * pp; break;
            case BrushMode::Pencil:
            case BrushMode::Charcoal:
            case BrushMode::Pastel:      sizeP = 0.34f + 0.66f * pp; opP = 0.24f + 0.76f * std::pow(pp, 0.88f); break;
            case BrushMode::Airbrush:    sizeP = 0.55f + 0.45f * pp; opP = 0.18f + 0.82f * pp; break;
            case BrushMode::Watercolor:  sizeP = 0.36f + 0.64f * pp; opP = 0.26f + 0.74f * std::pow(pp, 0.85f); break;
            case BrushMode::Oil:
            case BrushMode::Acrylic:     sizeP = 0.38f + 0.62f * pp; opP = 0.54f + 0.46f * pp; break;
            case BrushMode::Eraser:      sizeP = 0.40f + 0.60f * pp; opP = 0.50f + 0.50f * pp; break;
            default: break;
        }
        const float tiltEnv = smoothstep(0.02f, 0.92f, tt);
        const float tiltBoost = isDryShading
            ? (1.0f + tiltEnv * 1.50f)
            : (isWetShading ? (1.0f + tiltEnv * 0.45f) : (1.0f + tiltEnv * 0.32f));
        const float tiltOpScale = isDryShading
            ? (1.0f - tiltEnv * 0.38f)
            : (isWetShading ? (1.0f - tiltEnv * 0.14f) : 1.0f);
        // Align side-of-lead shading footprint & tilted nibs smoothly with physical S Pen barrel azimuth
        float dabAngle = dirAngle;
        if (tt > 0.03f && (isDryShading || isWetShading || stroke_.mode == BrushMode::Calligraphy || stroke_.mode == BrushMode::Marker)) {
            const float azWeight = isDryShading
                ? smoothstep(0.03f, 0.34f, tt)
                : smoothstep(0.10f, 0.52f, tt) * 0.88f;
            const float dAng = std::atan2(std::sin(aa - dirAngle), std::cos(aa - dirAngle));
            dabAngle = dirAngle + dAng * azWeight;
        }
        stroke_.strokeDist += stepDist;
        float entryScale = 1.0f;
        if (entryTaperLen > 0.0f && stroke_.strokeDist < entryTaperLen) {
            const float u = clampf(stroke_.strokeDist / entryTaperLen, 0.0f, 1.0f);
            const float smoothU = u * u * (3.0f - 2.0f * u);
            entryScale = minEntryScale + (1.0f - minEntryScale) * smoothU;
        }
        const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * sizeP * tiltBoost * velScale * entryScale);
        const float dabOpacity = clampf(stroke_.baseOpacity * opP * tiltOpScale, 0.015f, 1.0f);
        stampWithSymmetryLocked(*layer, px, py, radius, dabOpacity, stroke_.hardness, srcR, srcG, srcB, dabAngle, tt, stroke_.mode);
    }

    stroke_.spacingResidual = clampf(availDist - static_cast<float>(steps) * stepDist, 0.0f, stepDist);
    stroke_.lastX = nextX;
    stroke_.lastY = nextY;
    stroke_.smoothedX = nextX;
    stroke_.smoothedY = nextY;
    stroke_.lastPressure = pTarget;
    stroke_.smoothedPressure = nextP;
    stroke_.lastTilt = nextTilt;
    stroke_.lastAzimuth = nextAzimuth;
    stroke_.lastTimestampMs = timestampMs;
    return steps;
}

void AtelierEngine::endStroke() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!stroke_.active && pendingStrokeDeltas_.empty()) return;
    if (Layer* layer = findLayerLocked(stroke_.layerId)) {
        // Finish-stroke velocity-gated exit taper (triggers on intentional flicks, never shoots spikes on deliberate stops)
        const float speed = std::hypot(stroke_.lastVelX, stroke_.lastVelY);
        if (stroke_.active && stroke_.dabCount >= 2 && brushParams_.taper > 0.08f && speed > 0.42f &&
            stroke_.strokeDist > std::max(4.0f, stroke_.baseSize * 0.45f) &&
            stroke_.spacing < 0.26f &&
            stroke_.mode != BrushMode::Eraser && stroke_.mode != BrushMode::Smudge &&
            stroke_.mode != BrushMode::ClearWater && stroke_.mode != BrushMode::WaterLift &&
            stroke_.mode != BrushMode::Splatter) {
            const float nx = stroke_.lastVelX / speed;
            const float ny = stroke_.lastVelY / speed;
            const float flickNorm = clampf((speed - 0.42f) / 1.35f, 0.0f, 1.0f);
            const float maxTailCap = std::min(28.0f, std::min(stroke_.baseSize * 1.15f, stroke_.strokeDist * 0.30f));
            const float tailLen = clampf(flickNorm * stroke_.baseSize * 1.15f * brushParams_.taper, 1.5f, std::max(1.5f, maxTailCap));
            const int32_t tailSteps = clampi(static_cast<int32_t>(std::ceil(tailLen / std::max(0.85f, stroke_.baseSize * 0.16f))), 2, 10);
            const uint8_t srcR = static_cast<uint8_t>((stroke_.argb >> 16) & 0xFFu);
            const uint8_t srcG = static_cast<uint8_t>((stroke_.argb >> 8) & 0xFFu);
            const uint8_t srcB = static_cast<uint8_t>(stroke_.argb & 0xFFu);
            const float pp = stroke_.smoothedPressure;
            const float sizeP = (stroke_.mode == BrushMode::Rotring) ? (0.84f + 0.16f * pp)
                : (stroke_.mode == BrushMode::Calligraphy ? (0.10f + 0.90f * std::pow(pp, 0.92f))
                : (stroke_.mode == BrushMode::Marker ? (0.86f + 0.14f * pp) : (0.34f + 0.66f * pp)));
            const bool isDryTail = (stroke_.mode == BrushMode::Pencil || stroke_.mode == BrushMode::Charcoal || stroke_.mode == BrushMode::Pastel);
            const bool isWetTail = (stroke_.mode == BrushMode::Watercolor || stroke_.mode == BrushMode::Oil || stroke_.mode == BrushMode::Acrylic);
            const float tailTiltEnv = smoothstep(0.02f, 0.92f, stroke_.lastTilt);
            const float tailTiltBoost = isDryTail
                ? (1.0f + tailTiltEnv * 1.50f)
                : (isWetTail ? (1.0f + tailTiltEnv * 0.45f) : (1.0f + tailTiltEnv * 0.32f));
            const float tailTiltOp = isDryTail
                ? (1.0f - tailTiltEnv * 0.38f)
                : (isWetTail ? (1.0f - tailTiltEnv * 0.14f) : 1.0f);
            const float tailAngle = (isDryTail && stroke_.lastTilt > 0.12f) ? stroke_.lastAzimuth : stroke_.lastDirAngle;
            const float baseR = std::max(0.45f, stroke_.baseSize * 0.5f * sizeP * tailTiltBoost);
            for (int32_t i = 1; i <= tailSteps; ++i) {
                const float frac = static_cast<float>(i) / static_cast<float>(tailSteps);
                const float fade = (1.0f - frac) * (1.0f - frac);
                const float px = stroke_.lastX + nx * (tailLen * frac);
                const float py = stroke_.lastY + ny * (tailLen * frac);
                const float r = std::max(0.30f, baseR * (0.08f + 0.92f * fade));
                const float op = stroke_.baseOpacity * tailTiltOp * (0.12f + 0.88f * fade);
                stampWithSymmetryLocked(*layer, px, py, r, op, stroke_.hardness, srcR, srcG, srcB, tailAngle, stroke_.lastTilt, stroke_.mode);
            }
        }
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
    return fillAtEx(layerId, seedX, seedY, argb, tolerance, opacity, brushParams_.sampleAllLayers, 1);
}

bool AtelierEngine::fillAtEx(
    int32_t layerId,
    int32_t seedX,
    int32_t seedY,
    uint32_t argb,
    float tolerance,
    float opacity,
    bool sampleAllLayers,
    int32_t expandPx
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible) return false;
    if (seedX < 0 || seedY < 0 || seedX >= canvasWidth_ || seedY >= canvasHeight_) return false;

    const int32_t w = canvasWidth_;
    const int32_t h = canvasHeight_;

    // Optional Reference All Layers: sample flattened composite of all visible layers so coloring under lineart works seamlessly!
    std::vector<uint8_t> refComposite;
    if (sampleAllLayers) {
        refComposite.assign(static_cast<std::size_t>(w) * static_cast<std::size_t>(h) * 4u, 0u);
        for (int32_t id : layerOrder_) {
            const Layer* srcLayer = findLayerLocked(id);
            if (!srcLayer || !srcLayer->visible || srcLayer->kind != 0 || srcLayer->opacity <= 0.001f) continue;
            for (const auto& kv : srcLayer->tiles) {
                const int32_t ox = kv.first.tx * kTileSize;
                const int32_t oy = kv.first.ty * kTileSize;
                const int32_t rw = std::min(kTileSize, w - ox);
                const int32_t rh = std::min(kTileSize, h - oy);
                if (rw <= 0 || rh <= 0) continue;
                for (int32_t ly = 0; ly < rh; ++ly) {
                    const uint8_t* spRow = kv.second.pixels.data() + static_cast<std::size_t>(ly) * kTileSize * 4u;
                    uint8_t* dpRow = refComposite.data() + (static_cast<std::size_t>(oy + ly) * w + ox) * 4u;
                    for (int32_t lx = 0; lx < rw; ++lx) {
                        const uint8_t* sp = spRow + lx * 4;
                        if (sp[3] == 0) continue;
                        compositePixel(srcLayer->blendMode, srcLayer->opacity, sp, dpRow + lx * 4);
                    }
                }
            }
        }
    }

    const auto readPixel = [&](int32_t x, int32_t y, uint8_t out[4]) {
        if (sampleAllLayers) {
            std::memcpy(out, refComposite.data() + (static_cast<std::size_t>(y) * w + x) * 4u, 4);
            return;
        }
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

    if (!sampleAllLayers &&
        std::abs(target[0] - sR) <= 2 && std::abs(target[1] - sG) <= 2 &&
        std::abs(target[2] - sB) <= 2 && std::abs(target[3] - sA) <= 2) {
        return false;
    }

    const auto matches = [&](int32_t x, int32_t y) {
        if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) return false;
        uint8_t p[4];
        readPixel(x, y, p);
        return std::abs(p[0] - target[0]) <= tol &&
               std::abs(p[1] - target[1]) <= tol &&
               std::abs(p[2] - target[2]) <= tol &&
               std::abs(p[3] - target[3]) <= tol;
    };

    pendingStrokeDeltas_.clear();
    std::vector<uint8_t> visited(static_cast<std::size_t>(w) * static_cast<std::size_t>(h), 0);
    std::queue<int32_t> q;
    int32_t minFX = w, minFY = h, maxFX = -1, maxFY = -1;

    const auto pushSeed = [&](int32_t x, int32_t y) {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const std::size_t idx = static_cast<std::size_t>(y) * w + x;
        if (visited[idx]) return;
        if (!matches(x, y)) return;
        visited[idx] = 1;
        q.push((y << 16) | (x & 0xFFFF));
    };

    const auto writeFilledPixel = [&](int32_t x, int32_t y, float cov) {
        const TileKey key{x / kTileSize, y / kTileSize};
        auto it = layer->tiles.find(key);
        if (it == layer->tiles.end()) {
            if (layer->alphaLock) return;
            captureTileBeforeStrokeLocked(*layer, key);
            it = layer->tiles.emplace(key, TileData{}).first;
            layer->clearedTiles.erase(key);
        } else {
            captureTileBeforeStrokeLocked(*layer, key);
        }
        const int32_t localX = x - key.tx * kTileSize;
        const int32_t localY = y - key.ty * kTileSize;
        uint8_t* p = it->second.pixels.data() + (localY * kTileSize + localX) * 4;
        if (layer->alphaLock && p[3] == 0) return;

        if (cov >= 0.999f) {
            p[0] = sR;
            p[1] = sG;
            p[2] = sB;
            p[3] = layer->alphaLock ? p[3] : sA;
        } else {
            const float effA = fillA * cov;
            const float invA = 1.0f - effA;
            const float sr = (static_cast<float>((argb >> 16) & 0xFFu) / 255.0f) * effA;
            const float sg = (static_cast<float>((argb >> 8) & 0xFFu) / 255.0f) * effA;
            const float sb = (static_cast<float>(argb & 0xFFu) / 255.0f) * effA;
            const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
            const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
            const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
            const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
            p[0] = floatToByte(sr + dR * invA);
            p[1] = floatToByte(sg + dG * invA);
            p[2] = floatToByte(sb + dB * invA);
            p[3] = layer->alphaLock ? p[3] : floatToByte(effA + dA * invA);
        }
        layer->dirtyTiles.insert(key);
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

        if (lx < minFX) minFX = lx;
        if (rx > maxFX) maxFX = rx;
        if (sy < minFY) minFY = sy;
        if (sy > maxFY) maxFY = sy;

        for (int32_t x = lx; x <= rx; ++x) {
            writeFilledPixel(x, sy, 1.0f);
            if (sy > 0) pushSeed(x, sy - 1);
            if (sy + 1 < h) pushSeed(x, sy + 1);
        }
    }

    // 1px Anti-Aliased Edge Dilation (ported from blendAndFillEngine.ts: eliminates white lineart halo!)
    const int32_t dilateSteps = clampi(expandPx, 0, 2);
    if (dilateSteps > 0 && maxFX >= minFX) {
        const int32_t bx0 = std::max(0, minFX - dilateSteps);
        const int32_t bx1 = std::min(w - 1, maxFX + dilateSteps);
        const int32_t by0 = std::max(0, minFY - dilateSteps);
        const int32_t by1 = std::min(h - 1, maxFY + dilateSteps);
        for (int32_t y = by0; y <= by1; ++y) {
            for (int32_t x = bx0; x <= bx1; ++x) {
                const std::size_t idx = static_cast<std::size_t>(y) * w + x;
                if (visited[idx]) continue;
                if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) continue;
                int32_t nbrCount = 0;
                if (x > 0 && visited[idx - 1]) ++nbrCount;
                if (x + 1 < w && visited[idx + 1]) ++nbrCount;
                if (y > 0 && visited[idx - w]) ++nbrCount;
                if (y + 1 < h && visited[idx + w]) ++nbrCount;
                if (nbrCount > 0) {
                    writeFilledPixel(x, y, nbrCount >= 2 ? 0.92f : 0.68f);
                }
            }
        }
    }

    finishPendingDeltasLocked(*layer);
    return maxFX >= minFX;
}

void AtelierEngine::restoreColorDropTilesLocked(Layer& layer) {
    for (const auto& kv : pendingStrokeDeltas_) {
        const TileKey& key = kv.first;
        const TileDelta& delta = kv.second;
        if (delta.hadBefore) {
            auto& tile = layer.tiles[key];
            tile.pixels = delta.beforePixels;
            layer.clearedTiles.erase(key);
            layer.dirtyTiles.insert(key);
        } else {
            layer.tiles.erase(key);
            layer.dirtyTiles.erase(key);
            layer.clearedTiles.insert(key);
        }
    }
}

bool AtelierEngine::applyColorDropAtToleranceLocked(Layer& layer, float tolerance) {
    restoreColorDropTilesLocked(layer);

    const int32_t w = canvasWidth_;
    const int32_t h = canvasHeight_;
    const int32_t seedX = colorDrop_.seedX;
    const int32_t seedY = colorDrop_.seedY;
    if (seedX < 0 || seedY < 0 || seedX >= w || seedY >= h) {
        colorDrop_.lastFilledAny = false;
        return false;
    }

    const bool sampleAll = colorDrop_.sampleAllLayers &&
        colorDrop_.refComposite.size() >= static_cast<std::size_t>(w) * static_cast<std::size_t>(h) * 4u;

    const auto readPixel = [&](int32_t x, int32_t y, uint8_t out[4]) {
        if (sampleAll) {
            std::memcpy(out, colorDrop_.refComposite.data() + (static_cast<std::size_t>(y) * w + x) * 4u, 4);
            return;
        }
        const TileKey key{x / kTileSize, y / kTileSize};
        auto it = layer.tiles.find(key);
        if (it == layer.tiles.end()) {
            out[0] = out[1] = out[2] = out[3] = 0;
            return;
        }
        const int32_t lx = x - key.tx * kTileSize;
        const int32_t ly = y - key.ty * kTileSize;
        std::memcpy(out, it->second.pixels.data() + (ly * kTileSize + lx) * 4, 4);
    };

    uint8_t target[4] = {0, 0, 0, 0};
    readPixel(seedX, seedY, target);
    const int32_t tol = clampi(static_cast<int32_t>(clampf(tolerance, 0.0f, 1.0f) * 255.0f), 1, 252);

    const float fillA = clampf(colorDrop_.opacity, 0.02f, 1.0f);
    const uint32_t argb = colorDrop_.argb;
    const uint8_t sR = floatToByte((static_cast<float>((argb >> 16) & 0xFFu) / 255.0f) * fillA);
    const uint8_t sG = floatToByte((static_cast<float>((argb >> 8) & 0xFFu) / 255.0f) * fillA);
    const uint8_t sB = floatToByte((static_cast<float>(argb & 0xFFu) / 255.0f) * fillA);
    const uint8_t sA = floatToByte(fillA);

    if (!sampleAll &&
        std::abs(target[0] - sR) <= 2 && std::abs(target[1] - sG) <= 2 &&
        std::abs(target[2] - sB) <= 2 && std::abs(target[3] - sA) <= 2) {
        colorDrop_.lastFilledAny = false;
        return false;
    }

    const auto matches = [&](int32_t x, int32_t y) {
        if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) return false;
        uint8_t p[4];
        readPixel(x, y, p);
        return std::abs(p[0] - target[0]) <= tol &&
               std::abs(p[1] - target[1]) <= tol &&
               std::abs(p[2] - target[2]) <= tol &&
               std::abs(p[3] - target[3]) <= tol;
    };

    const std::size_t totalPx = static_cast<std::size_t>(w) * static_cast<std::size_t>(h);
    if (colorDrop_.visitedBuf.size() != totalPx) {
        colorDrop_.visitedBuf.assign(totalPx, 0u);
    } else {
        std::memset(colorDrop_.visitedBuf.data(), 0, totalPx);
    }
    auto& visited = colorDrop_.visitedBuf;
    auto& q = colorDrop_.queueBuf;
    q.clear();
    std::size_t qHead = 0;

    int32_t minFX = w, minFY = h, maxFX = -1, maxFY = -1;

    const auto pushSeed = [&](int32_t x, int32_t y) {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const std::size_t idx = static_cast<std::size_t>(y) * w + x;
        if (visited[idx]) return;
        if (!matches(x, y)) return;
        visited[idx] = 1;
        q.push_back((y << 16) | (x & 0xFFFF));
    };

    const auto writeFilledPixel = [&](int32_t x, int32_t y, float cov) {
        const TileKey key{x / kTileSize, y / kTileSize};
        auto it = layer.tiles.find(key);
        if (it == layer.tiles.end()) {
            if (layer.alphaLock) return;
            captureTileBeforeStrokeLocked(layer, key);
            it = layer.tiles.emplace(key, TileData{}).first;
            layer.clearedTiles.erase(key);
        } else {
            captureTileBeforeStrokeLocked(layer, key);
        }
        const int32_t localX = x - key.tx * kTileSize;
        const int32_t localY = y - key.ty * kTileSize;
        uint8_t* p = it->second.pixels.data() + (localY * kTileSize + localX) * 4;
        if (layer.alphaLock && p[3] == 0) return;

        if (cov >= 0.999f) {
            p[0] = sR;
            p[1] = sG;
            p[2] = sB;
            p[3] = layer.alphaLock ? p[3] : sA;
        } else {
            const float effA = fillA * cov;
            const float invA = 1.0f - effA;
            const float sr = (static_cast<float>((argb >> 16) & 0xFFu) / 255.0f) * effA;
            const float sg = (static_cast<float>((argb >> 8) & 0xFFu) / 255.0f) * effA;
            const float sb = (static_cast<float>(argb & 0xFFu) / 255.0f) * effA;
            const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
            const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
            const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
            const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
            p[0] = floatToByte(sr + dR * invA);
            p[1] = floatToByte(sg + dG * invA);
            p[2] = floatToByte(sb + dB * invA);
            p[3] = layer.alphaLock ? p[3] : floatToByte(effA + dA * invA);
        }
        layer.dirtyTiles.insert(key);
    };

    pushSeed(seedX, seedY);
    while (qHead < q.size()) {
        const int32_t packed = q[qHead++];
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

        if (lx < minFX) minFX = lx;
        if (rx > maxFX) maxFX = rx;
        if (sy < minFY) minFY = sy;
        if (sy > maxFY) maxFY = sy;

        for (int32_t x = lx; x <= rx; ++x) {
            writeFilledPixel(x, sy, 1.0f);
            if (sy > 0) pushSeed(x, sy - 1);
            if (sy + 1 < h) pushSeed(x, sy + 1);
        }
    }

    const int32_t dilateSteps = clampi(colorDrop_.expandPx, 0, 2);
    if (dilateSteps > 0 && maxFX >= minFX) {
        const int32_t bx0 = std::max(0, minFX - dilateSteps);
        const int32_t bx1 = std::min(w - 1, maxFX + dilateSteps);
        const int32_t by0 = std::max(0, minFY - dilateSteps);
        const int32_t by1 = std::min(h - 1, maxFY + dilateSteps);
        for (int32_t y = by0; y <= by1; ++y) {
            for (int32_t x = bx0; x <= bx1; ++x) {
                const std::size_t idx = static_cast<std::size_t>(y) * w + x;
                if (visited[idx]) continue;
                if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) continue;
                int32_t nbrCount = 0;
                if (x > 0 && visited[idx - 1]) ++nbrCount;
                if (x + 1 < w && visited[idx + 1]) ++nbrCount;
                if (y > 0 && visited[idx - w]) ++nbrCount;
                if (y + 1 < h && visited[idx + w]) ++nbrCount;
                if (nbrCount > 0) {
                    writeFilledPixel(x, y, nbrCount >= 2 ? 0.92f : 0.68f);
                }
            }
        }
    }

    colorDrop_.lastFilledAny = (maxFX >= minFX);
    return colorDrop_.lastFilledAny;
}

bool AtelierEngine::beginColorDropPreview(
    int32_t layerId,
    int32_t seedX,
    int32_t seedY,
    uint32_t argb,
    float tolerance,
    float opacity,
    bool sampleAllLayers,
    int32_t expandPx
) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (colorDrop_.active) {
        if (Layer* prevLayer = findLayerLocked(colorDrop_.layerId)) {
            restoreColorDropTilesLocked(*prevLayer);
        }
        pendingStrokeDeltas_.clear();
        colorDrop_ = ColorDropSession{};
    }

    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible) return false;
    if (seedX < 0 || seedY < 0 || seedX >= canvasWidth_ || seedY >= canvasHeight_) return false;

    pendingStrokeDeltas_.clear();
    colorDrop_.active = true;
    colorDrop_.layerId = layerId;
    colorDrop_.seedX = seedX;
    colorDrop_.seedY = seedY;
    colorDrop_.argb = argb;
    colorDrop_.opacity = opacity;
    colorDrop_.sampleAllLayers = sampleAllLayers;
    colorDrop_.expandPx = expandPx;
    colorDrop_.refComposite.clear();

    if (sampleAllLayers) {
        const int32_t w = canvasWidth_;
        const int32_t h = canvasHeight_;
        colorDrop_.refComposite.assign(static_cast<std::size_t>(w) * static_cast<std::size_t>(h) * 4u, 0u);
        for (int32_t id : layerOrder_) {
            const Layer* srcLayer = findLayerLocked(id);
            if (!srcLayer || !srcLayer->visible || srcLayer->kind != 0 || srcLayer->opacity <= 0.001f) continue;
            for (const auto& kv : srcLayer->tiles) {
                const int32_t ox = kv.first.tx * kTileSize;
                const int32_t oy = kv.first.ty * kTileSize;
                const int32_t rw = std::min(kTileSize, w - ox);
                const int32_t rh = std::min(kTileSize, h - oy);
                if (rw <= 0 || rh <= 0) continue;
                for (int32_t ly = 0; ly < rh; ++ly) {
                    const uint8_t* spRow = kv.second.pixels.data() + static_cast<std::size_t>(ly) * kTileSize * 4u;
                    uint8_t* dpRow = colorDrop_.refComposite.data() + (static_cast<std::size_t>(oy + ly) * w + ox) * 4u;
                    for (int32_t lx = 0; lx < rw; ++lx) {
                        const uint8_t* sp = spRow + lx * 4;
                        if (sp[3] == 0) continue;
                        compositePixel(srcLayer->blendMode, srcLayer->opacity, sp, dpRow + lx * 4);
                    }
                }
            }
        }
    }

    return applyColorDropAtToleranceLocked(*layer, tolerance);
}

bool AtelierEngine::updateColorDropThreshold(float tolerance) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!colorDrop_.active) return false;
    Layer* layer = findLayerLocked(colorDrop_.layerId);
    if (!layer || !layer->visible) return false;
    return applyColorDropAtToleranceLocked(*layer, tolerance);
}

bool AtelierEngine::commitColorDropPreview() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!colorDrop_.active) return false;
    Layer* layer = findLayerLocked(colorDrop_.layerId);
    const bool didFill = colorDrop_.lastFilledAny && (layer != nullptr);
    if (layer && colorDrop_.lastFilledAny) {
        finishPendingDeltasLocked(*layer);
    } else {
        if (layer) restoreColorDropTilesLocked(*layer);
        pendingStrokeDeltas_.clear();
    }
    colorDrop_ = ColorDropSession{};
    return didFill;
}

void AtelierEngine::cancelColorDropPreview() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!colorDrop_.active) return;
    if (Layer* layer = findLayerLocked(colorDrop_.layerId)) {
        restoreColorDropTilesLocked(*layer);
    }
    pendingStrokeDeltas_.clear();
    colorDrop_ = ColorDropSession{};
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
                if (layer->maskEnabled) {
                    auto mit = layer->maskTiles.find(key);
                    if (mit != layer->maskTiles.end() && mit->second.size() == static_cast<std::size_t>(kTileSize) * kTileSize) {
                        const uint8_t* m = mit->second.data();
                        uint8_t* px = u.pixels.data();
                        const std::size_t count = static_cast<std::size_t>(kTileSize) * kTileSize;
                        for (std::size_t i = 0; i < count; ++i) {
                            const uint8_t mv = m[i];
                            if (mv == 255) continue;
                            const std::size_t o = i * 4;
                            if (mv == 0) {
                                px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0;
                            } else {
                                const float mf = static_cast<float>(mv) * (1.0f / 255.0f);
                                px[o + 0] = static_cast<uint8_t>(px[o + 0] * mf + 0.5f);
                                px[o + 1] = static_cast<uint8_t>(px[o + 1] * mf + 0.5f);
                                px[o + 2] = static_cast<uint8_t>(px[o + 2] * mf + 0.5f);
                                px[o + 3] = static_cast<uint8_t>(px[o + 3] * mf + 0.5f);
                            }
                        }
                    }
                }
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
        s.kind = layer->kind;
        s.groupId = layer->groupId;
        s.groupExpanded = layer->groupExpanded;
        s.visible = layer->visible;
        s.opacity = layer->opacity;
        s.blendMode = layer->blendMode;
        s.alphaLock = layer->alphaLock;
        s.clipped = layer->clipped;
        s.maskEnabled = layer->maskEnabled;
        s.maskEditing = layer->maskEditing;
        s.adjustment = layer->adjustment;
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
    stats.selection = selection_;
    stats.perspective = perspective_;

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

    const Layer* clipBase = nullptr;
    for (int32_t id : layerOrder_) {
        const Layer* layer = findLayerLocked(id);
        if (!layer) continue;
        if (layer->kind == 2) continue; // Group folder header

        bool effVisible = layer->visible && layer->opacity > 0.001f;
        if (effVisible && layer->groupId > 0) {
            const Layer* parent = findLayerLocked(layer->groupId);
            if (parent && !parent->visible) effVisible = false;
        }

        if (layer->kind == 0 && !layer->clipped) {
            clipBase = effVisible ? layer : nullptr;
        }
        if (!effVisible) continue;
        if (layer->clipped && !clipBase) continue;

        if (layer->kind == 1 && layer->adjustment.kind != 0) {
            // Non-destructive Adjustment Layer applied across accumulated composite (or clipped to clipBase)
            const AdjustmentConfig& adj = layer->adjustment;
            const float layerOp = clampf(layer->opacity, 0.0f, 1.0f);
            const Layer* adjClip = layer->clipped ? clipBase : nullptr;
            for (int32_t py = 0; py < outH; ++py) {
                const float ny = (static_cast<float>(py) / static_cast<float>(std::max(1, outH))) - 0.5f;
                const int32_t bty = py / kTileSize;
                const int32_t bly = py % kTileSize;
                uint8_t* row = outRgba.data() + static_cast<std::size_t>(py) * outW * 4;
                for (int32_t px = 0; px < outW; ++px) {
                    float op = layerOp;
                    if (adjClip) {
                        const TileKey bkey{px / kTileSize, bty};
                        auto btit = adjClip->tiles.find(bkey);
                        if (btit == adjClip->tiles.end()) continue;
                        const int32_t blx = px % kTileSize;
                        float baseA = static_cast<float>(btit->second.pixels[(static_cast<std::size_t>(bly) * kTileSize + blx) * 4 + 3]) * (1.0f / 255.0f) * adjClip->opacity;
                        if (adjClip->maskEnabled) {
                            auto bmit = adjClip->maskTiles.find(bkey);
                            if (bmit != adjClip->maskTiles.end() && bmit->second.size() == static_cast<std::size_t>(kTileSize) * kTileSize) {
                                baseA *= static_cast<float>(bmit->second[static_cast<std::size_t>(bly) * kTileSize + blx]) * (1.0f / 255.0f);
                            }
                        }
                        if (baseA <= 0.001f) continue;
                        op *= baseA;
                    }
                    uint8_t* p = row + px * 4;
                    const float a = static_cast<float>(p[3]) * (1.0f / 255.0f);
                    if (a <= 0.001f) continue;
                    float r = clampf(static_cast<float>(p[0]) / std::max(1.0f, static_cast<float>(p[3])), 0.0f, 1.0f);
                    float g = clampf(static_cast<float>(p[1]) / std::max(1.0f, static_cast<float>(p[3])), 0.0f, 1.0f);
                    float b = clampf(static_cast<float>(p[2]) / std::max(1.0f, static_cast<float>(p[3])), 0.0f, 1.0f);
                    float or_ = r, og = g, ob = b;
                    if (adj.kind == 1) {
                        // HSL shift (p0=hue deg, p1=sat delta -1..1, p2=light delta -1..1)
                        const float maxC = std::max(r, std::max(g, b));
                        const float minC = std::min(r, std::min(g, b));
                        float h = 0.0f, s = 0.0f, l = (maxC + minC) * 0.5f;
                        const float d = maxC - minC;
                        if (d > 1e-5f) {
                            s = l > 0.5f ? d / (2.0f - maxC - minC) : d / (maxC + minC);
                            if (maxC == r) h = (g - b) / d + (g < b ? 6.0f : 0.0f);
                            else if (maxC == g) h = (b - r) / d + 2.0f;
                            else h = (r - g) / d + 4.0f;
                            h /= 6.0f;
                        }
                        h = std::fmod(h + adj.p0 / 360.0f + 10.0f, 1.0f);
                        s = clampf(s + adj.p1, 0.0f, 1.0f);
                        l = clampf(l + adj.p2, 0.0f, 1.0f);
                        const auto hue2rgb = [](float p_, float q_, float t_) -> float {
                            if (t_ < 0.0f) t_ += 1.0f;
                            if (t_ > 1.0f) t_ -= 1.0f;
                            if (t_ < 1.0f / 6.0f) return p_ + (q_ - p_) * 6.0f * t_;
                            if (t_ < 0.5f) return q_;
                            if (t_ < 2.0f / 3.0f) return p_ + (q_ - p_) * (2.0f / 3.0f - t_) * 6.0f;
                            return p_;
                        };
                        const float q = l < 0.5f ? l * (1.0f + s) : l + s - l * s;
                        const float pp = 2.0f * l - q;
                        or_ = hue2rgb(pp, q, h + 1.0f / 3.0f);
                        og = hue2rgb(pp, q, h);
                        ob = hue2rgb(pp, q, h - 1.0f / 3.0f);
                    } else if (adj.kind == 2) {
                        // Brightness / Contrast (p0=-0.5..0.5, p1=0.2..2.2)
                        const float ctr = clampf(1.0f + adj.p1, 0.2f, 2.5f);
                        or_ = clampf((r + adj.p0 - 0.5f) * ctr + 0.5f, 0.0f, 1.0f);
                        og = clampf((g + adj.p0 - 0.5f) * ctr + 0.5f, 0.0f, 1.0f);
                        ob = clampf((b + adj.p0 - 0.5f) * ctr + 0.5f, 0.0f, 1.0f);
                    } else if (adj.kind == 3) {
                        // Color Balance (p0=cyan-red, p1=magenta-green, p2=yellow-blue)
                        or_ = clampf(r + adj.p0 * 0.45f, 0.0f, 1.0f);
                        og = clampf(g + adj.p1 * 0.45f, 0.0f, 1.0f);
                        ob = clampf(b + adj.p2 * 0.45f, 0.0f, 1.0f);
                    } else if (adj.kind == 4) {
                        // Curves (p0=S-contrast -0.6..0.6, p1=gamma 0.4..2.2, p2=lift -0.25..0.25)
                        const float gam = clampf(1.0f / std::max(0.25f, 1.0f + adj.p1), 0.35f, 2.8f);
                        const auto curve = [&](float c) {
                            float v = std::pow(clampf(c + adj.p2, 0.0f, 1.0f), gam);
                            float sCurve = v * v * (3.0f - 2.0f * v);
                            return clampf(v + (sCurve - v) * adj.p0, 0.0f, 1.0f);
                        };
                        or_ = curve(r); og = curve(g); ob = curve(b);
                    } else if (adj.kind == 5) {
                        // Vignette (p0=strength 0..1, p1=radius 0.2..0.95)
                        const float nx = (static_cast<float>(px) / static_cast<float>(std::max(1, outW))) - 0.5f;
                        const float dist = std::hypot(nx, ny) * 1.414f;
                        const float vig = 1.0f - clampf(adj.p0, 0.0f, 1.0f) * smoothstep(clampf(adj.p1, 0.15f, 0.9f), 1.05f, dist);
                        or_ = r * vig; og = g * vig; ob = b * vig;
                    }
                    r = r + (or_ - r) * op;
                    g = g + (og - g) * op;
                    b = b + (ob - b) * op;
                    p[0] = floatToByte(r * a);
                    p[1] = floatToByte(g * a);
                    p[2] = floatToByte(b * a);
                }
            }
            continue;
        }

        const Layer* activeClipBase = layer->clipped ? clipBase : nullptr;
        for (const auto& kv : layer->tiles) {
            const uint8_t* baseTileData = nullptr;
            const uint8_t* baseMaskData = nullptr;
            if (activeClipBase) {
                auto bit = activeClipBase->tiles.find(kv.first);
                if (bit == activeClipBase->tiles.end()) continue;
                baseTileData = bit->second.pixels.data();
                if (activeClipBase->maskEnabled) {
                    auto bmit = activeClipBase->maskTiles.find(kv.first);
                    if (bmit != activeClipBase->maskTiles.end() && bmit->second.size() == static_cast<std::size_t>(kTileSize) * kTileSize) {
                        baseMaskData = bmit->second.data();
                    }
                }
            }

            const int32_t ox = kv.first.tx * kTileSize;
            const int32_t oy = kv.first.ty * kTileSize;
            const uint8_t* src = kv.second.pixels.data();
            const uint8_t* maskData = nullptr;
            if (layer->maskEnabled) {
                auto mit = layer->maskTiles.find(kv.first);
                if (mit != layer->maskTiles.end() && mit->second.size() == static_cast<std::size_t>(kTileSize) * kTileSize) {
                    maskData = mit->second.data();
                }
            }
            const int32_t maxY = std::min(kTileSize, outH - oy);
            const int32_t maxX = std::min(kTileSize, outW - ox);

            for (int32_t ly = 0; ly < maxY; ++ly) {
                if (oy + ly < 0) continue;
                uint8_t* dstRow = outRgba.data() + (static_cast<std::size_t>(oy + ly) * outW + ox) * 4;
                const uint8_t* srcRow = src + static_cast<std::size_t>(ly) * kTileSize * 4;
                const uint8_t* mRow = maskData ? (maskData + static_cast<std::size_t>(ly) * kTileSize) : nullptr;
                const uint8_t* bRow = baseTileData ? (baseTileData + static_cast<std::size_t>(ly) * kTileSize * 4) : nullptr;
                const uint8_t* bmRow = baseMaskData ? (baseMaskData + static_cast<std::size_t>(ly) * kTileSize) : nullptr;
                for (int32_t lx = 0; lx < maxX; ++lx) {
                    if (ox + lx < 0) continue;
                    float mOp = mRow ? (static_cast<float>(mRow[lx]) * (1.0f / 255.0f)) : 1.0f;
                    if (bRow) {
                        float baseA = static_cast<float>(bRow[lx * 4 + 3]) * (1.0f / 255.0f) * activeClipBase->opacity;
                        if (bmRow) baseA *= static_cast<float>(bmRow[lx]) * (1.0f / 255.0f);
                        mOp *= baseA;
                    }
                    if (mOp <= 0.001f) continue;
                    compositePixel(layer->blendMode, layer->opacity * mOp, srcRow + lx * 4, dstRow + lx * 4);
                }
            }
        }
    }
    return true;
}

void AtelierEngine::setBrushParams(const BrushParams& params) {
    std::lock_guard<std::mutex> lock(mutex_);
    brushParams_.kernel = params.kernel;
    brushParams_.scatter = params.scatter;
    brushParams_.taper = params.taper;
    brushParams_.flow = params.flow;
    brushParams_.grainAmount = params.grainAmount;
    brushParams_.wetMix = params.wetMix;
    brushParams_.kmMix = params.kmMix;
}

void AtelierEngine::setPerspectiveGuide(const PerspectiveState& state) {
    std::lock_guard<std::mutex> lock(mutex_);
    perspective_ = state;
    perspective_.mode = clampi(perspective_.mode, 0, 4);
}

bool AtelierEngine::isPixelSelectedLocked(int32_t x, int32_t y) const noexcept {
    if (selection_.mode == 0) return true;
    const float fx = static_cast<float>(x) + 0.5f;
    const float fy = static_cast<float>(y) + 0.5f;
    const float minX = std::min(selection_.x0, selection_.x1);
    const float maxX = std::max(selection_.x0, selection_.x1);
    const float minY = std::min(selection_.y0, selection_.y1);
    const float maxY = std::max(selection_.y0, selection_.y1);
    bool inside = false;
    if (selection_.mode == 1) {
        inside = (fx >= minX && fx <= maxX && fy >= minY && fy <= maxY);
    } else if (selection_.mode == 2) {
        const float rx = std::max(1.0f, (maxX - minX) * 0.5f);
        const float ry = std::max(1.0f, (maxY - minY) * 0.5f);
        const float cx = (minX + maxX) * 0.5f;
        const float cy = (minY + maxY) * 0.5f;
        const float nx = (fx - cx) / rx;
        const float ny = (fy - cy) / ry;
        inside = (nx * nx + ny * ny) <= 1.0f;
    } else if (selection_.mode == 3) {
        inside = pointInPolygon(selection_.polygon, fx, fy);
    } else if (selection_.mode == 4 && selection_.maskW == canvasWidth_ && selection_.maskH == canvasHeight_) {
        if (x >= 0 && y >= 0 && x < selection_.maskW && y < selection_.maskH) {
            inside = selection_.mask[static_cast<std::size_t>(y) * selection_.maskW + x] != 0;
        }
    }
    return selection_.inverted ? !inside : inside;
}

bool AtelierEngine::extractLayerBufferLocked(const Layer& layer, std::vector<uint8_t>& out) const {
    out.assign(static_cast<std::size_t>(canvasWidth_) * canvasHeight_ * 4, 0);
    for (const auto& kv : layer.tiles) {
        const int32_t ox = kv.first.tx * kTileSize;
        const int32_t oy = kv.first.ty * kTileSize;
        const int32_t maxY = std::min(kTileSize, canvasHeight_ - oy);
        const int32_t maxX = std::min(kTileSize, canvasWidth_ - ox);
        for (int32_t ly = 0; ly < maxY; ++ly) {
            if (oy + ly < 0) continue;
            uint8_t* dst = out.data() + (static_cast<std::size_t>(oy + ly) * canvasWidth_ + std::max(0, ox)) * 4;
            const int32_t sx = ox < 0 ? -ox : 0;
            const uint8_t* src = kv.second.pixels.data() + (static_cast<std::size_t>(ly) * kTileSize + sx) * 4;
            const int32_t count = maxX - sx;
            if (count > 0) std::memcpy(dst, src, static_cast<std::size_t>(count) * 4);
        }
    }
    return true;
}

void AtelierEngine::writeLayerBufferLocked(Layer& layer, const std::vector<uint8_t>& buf, bool recordUndo) {
    UndoEntry entry;
    const int32_t tilesX = (canvasWidth_ + kTileSize - 1) / kTileSize;
    const int32_t tilesY = (canvasHeight_ + kTileSize - 1) / kTileSize;
    for (int32_t ty = 0; ty < tilesY; ++ty) {
        for (int32_t tx = 0; tx < tilesX; ++tx) {
            const int32_t ox = tx * kTileSize;
            const int32_t oy = ty * kTileSize;
            const int32_t maxY = std::min(kTileSize, canvasHeight_ - oy);
            const int32_t maxX = std::min(kTileSize, canvasWidth_ - ox);
            std::vector<uint8_t> tilePx(static_cast<std::size_t>(kTileBytes), 0);
            bool anyAlpha = false;
            for (int32_t ly = 0; ly < maxY; ++ly) {
                const uint8_t* src = buf.data() + (static_cast<std::size_t>(oy + ly) * canvasWidth_ + ox) * 4;
                uint8_t* dst = tilePx.data() + static_cast<std::size_t>(ly) * kTileSize * 4;
                std::memcpy(dst, src, static_cast<std::size_t>(maxX) * 4);
                for (int32_t lx = 0; lx < maxX && !anyAlpha; ++lx) {
                    if (src[lx * 4 + 3] != 0) anyAlpha = true;
                }
            }
            const TileKey key{tx, ty};
            auto it = layer.tiles.find(key);
            if (!anyAlpha && it == layer.tiles.end()) continue;
            if (it != layer.tiles.end() && it->second.pixels == tilePx) continue;

            if (recordUndo) {
                TileDelta d;
                d.layerId = layer.id;
                d.key = key;
                d.hadBefore = (it != layer.tiles.end());
                if (d.hadBefore) {
                    d.beforePixels = it->second.pixels;
                    entry.byteSize += d.beforePixels.size();
                }
                d.hadAfter = anyAlpha;
                if (d.hadAfter) {
                    d.afterPixels = tilePx;
                    entry.byteSize += d.afterPixels.size();
                }
                entry.deltas.push_back(std::move(d));
            }
            if (anyAlpha) {
                if (it == layer.tiles.end()) layer.tiles.emplace(key, TileData(tilePx));
                else it->second.pixels = std::move(tilePx);
                layer.dirtyTiles.insert(key);
                layer.clearedTiles.erase(key);
            } else {
                layer.tiles.erase(it);
                layer.dirtyTiles.erase(key);
                layer.clearedTiles.insert(key);
            }
        }
    }
    if (recordUndo && !entry.deltas.empty()) commitUndoEntryLocked(std::move(entry));
}

bool AtelierEngine::applyEffectToLayer(
    int32_t layerId,
    EffectKind kind,
    float p0,
    float p1,
    float p2,
    float p3,
    int32_t presetId
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->tiles.empty()) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    applyEffectToRgbaBuffer(buf, canvasWidth_, canvasHeight_, kind, p0, p1, p2, p3, presetId);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::liquifyAt(
    int32_t layerId,
    LiquifyMode mode,
    float cx,
    float cy,
    float dx,
    float dy,
    float radius,
    float strength
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || radius < 2.0f) return false;

    const int32_t rInt = static_cast<int32_t>(std::ceil(radius)) + 2;
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx)) - rInt, 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy)) - rInt, 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx)) + rInt, 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy)) + rInt, 0, canvasHeight_ - 1);
    const int32_t bw = x1 - x0 + 1;
    const int32_t bh = y1 - y0 + 1;
    if (bw <= 1 || bh <= 1) return false;

    std::vector<uint8_t> src(static_cast<std::size_t>(bw) * bh * 4, 0);
    auto samplePx = [&](int32_t px, int32_t py, uint8_t out[4]) {
        const TileKey key{px / kTileSize, py / kTileSize};
        auto it = layer->tiles.find(key);
        if (it == layer->tiles.end()) { out[0] = out[1] = out[2] = out[3] = 0; return; }
        const std::size_t off = (static_cast<std::size_t>(py % kTileSize) * kTileSize + (px % kTileSize)) * 4;
        std::memcpy(out, it->second.pixels.data() + off, 4);
    };
    for (int32_t y = 0; y < bh; ++y) {
        for (int32_t x = 0; x < bw; ++x) {
            samplePx(x0 + x, y0 + y, src.data() + (static_cast<std::size_t>(y) * bw + x) * 4);
        }
    }

    const float str = clampf(strength, 0.05f, 1.0f);
    for (int32_t y = y0; y <= y1; ++y) {
        for (int32_t x = x0; x <= x1; ++x) {
            const float ox = static_cast<float>(x) - cx;
            const float oy = static_cast<float>(y) - cy;
            const float dist = std::hypot(ox, oy);
            if (dist >= radius) continue;
            const float t = 1.0f - (dist / radius);
            const float w = t * t * str;
            float sx = static_cast<float>(x);
            float sy = static_cast<float>(y);
            switch (mode) {
                case LiquifyMode::Push:
                    sx -= dx * w;
                    sy -= dy * w;
                    break;
                case LiquifyMode::Pinch:
                    sx += ox * w * 0.35f;
                    sy += oy * w * 0.35f;
                    break;
                case LiquifyMode::Bloat:
                    sx -= ox * w * 0.35f;
                    sy -= oy * w * 0.35f;
                    break;
                case LiquifyMode::TwirlCW:
                case LiquifyMode::TwirlCCW: {
                    const float ang = (mode == LiquifyMode::TwirlCW ? 1.0f : -1.0f) * w * 0.45f;
                    const float c = std::cos(ang), s = std::sin(ang);
                    sx = cx + (ox * c - oy * s);
                    sy = cy + (ox * s + oy * c);
                    break;
                }
            }
            const int32_t ix = clampi(static_cast<int32_t>(std::round(sx)) - x0, 0, bw - 1);
            const int32_t iy = clampi(static_cast<int32_t>(std::round(sy)) - y0, 0, bh - 1);
            const uint8_t* sp = src.data() + (static_cast<std::size_t>(iy) * bw + ix) * 4;
            const TileKey key{x / kTileSize, y / kTileSize};
            auto it = layer->tiles.find(key);
            if (it == layer->tiles.end()) {
                if (sp[3] == 0) continue;
                it = layer->tiles.emplace(key, TileData{}).first;
                layer->clearedTiles.erase(key);
            }
            const std::size_t off = (static_cast<std::size_t>(y % kTileSize) * kTileSize + (x % kTileSize)) * 4;
            std::memcpy(it->second.pixels.data() + off, sp, 4);
            layer->dirtyTiles.insert(key);
        }
    }
    return true;
}

bool AtelierEngine::transformLayer(
    int32_t layerId,
    float tx,
    float ty,
    float scaleX,
    float scaleY,
    float rotationRad
) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->tiles.empty()) return false;
    std::vector<uint8_t> src;
    extractLayerBufferLocked(*layer, src);
    std::vector<uint8_t> dst(src.size(), 0);

    const float cx = static_cast<float>(canvasWidth_) * 0.5f;
    const float cy = static_cast<float>(canvasHeight_) * 0.5f;
    const float invSX = 1.0f / std::max(0.05f, std::fabs(scaleX)) * (scaleX < 0 ? -1.0f : 1.0f);
    const float invSY = 1.0f / std::max(0.05f, std::fabs(scaleY)) * (scaleY < 0 ? -1.0f : 1.0f);
    const float c = std::cos(-rotationRad), s = std::sin(-rotationRad);

    for (int32_t y = 0; y < canvasHeight_; ++y) {
        const float dy = static_cast<float>(y) - cy - ty;
        for (int32_t x = 0; x < canvasWidth_; ++x) {
            const float dx = static_cast<float>(x) - cx - tx;
            const float sx = (dx * c - dy * s) * invSX + cx;
            const float sy = (dx * s + dy * c) * invSY + cy;
            const int32_t ix = static_cast<int32_t>(std::floor(sx));
            const int32_t iy = static_cast<int32_t>(std::floor(sy));
            if (ix < 0 || iy < 0 || ix >= canvasWidth_ || iy >= canvasHeight_) continue;
            const std::size_t so = (static_cast<std::size_t>(iy) * canvasWidth_ + ix) * 4;
            if (src[so + 3] == 0) continue;
            const std::size_t doff = (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4;
            std::memcpy(dst.data() + doff, src.data() + so, 4);
        }
    }
    writeLayerBufferLocked(*layer, dst, true);
    return true;
}

void AtelierEngine::setSelectionRect(float x0, float y0, float x1, float y1) {
    std::lock_guard<std::mutex> lock(mutex_);
    selection_ = SelectionState{};
    selection_.mode = 1;
    selection_.x0 = x0; selection_.y0 = y0;
    selection_.x1 = x1; selection_.y1 = y1;
}

void AtelierEngine::setSelectionEllipse(float x0, float y0, float x1, float y1) {
    std::lock_guard<std::mutex> lock(mutex_);
    selection_ = SelectionState{};
    selection_.mode = 2;
    selection_.x0 = x0; selection_.y0 = y0;
    selection_.x1 = x1; selection_.y1 = y1;
}

void AtelierEngine::invertSelection() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (selection_.mode != 0) selection_.inverted = !selection_.inverted;
}

void AtelierEngine::clearSelection() {
    std::lock_guard<std::mutex> lock(mutex_);
    selection_ = {};
}

bool AtelierEngine::deleteInsideSelection(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || selection_.mode == 0) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    for (int32_t y = 0; y < canvasHeight_; ++y) {
        for (int32_t x = 0; x < canvasWidth_; ++x) {
            if (!isPixelSelectedLocked(x, y)) continue;
            const std::size_t o = (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4;
            buf[o] = buf[o + 1] = buf[o + 2] = buf[o + 3] = 0;
        }
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::fillInsideSelection(int32_t layerId, uint32_t argb, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    const float a = clampf(opacity, 0.0f, 1.0f);
    const float sr = static_cast<float>((argb >> 16) & 0xFFu) / 255.0f;
    const float sg = static_cast<float>((argb >> 8) & 0xFFu) / 255.0f;
    const float sb = static_cast<float>(argb & 0xFFu) / 255.0f;
    for (int32_t y = 0; y < canvasHeight_; ++y) {
        for (int32_t x = 0; x < canvasWidth_; ++x) {
            if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) continue;
            const std::size_t o = (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4;
            const float inv = 1.0f - a;
            buf[o] = floatToByte(sr * a + (buf[o] / 255.0f) * inv);
            buf[o + 1] = floatToByte(sg * a + (buf[o + 1] / 255.0f) * inv);
            buf[o + 2] = floatToByte(sb * a + (buf[o + 2] / 255.0f) * inv);
            buf[o + 3] = floatToByte(a + (buf[o + 3] / 255.0f) * inv);
        }
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::drawPrecisionShape(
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
) {
    if (kind == PrecisionShapeKind::Line) {
        return drawShape(layerId, ShapeKind::Line, strokeArgb, strokeWidth, opacity, 0.92f, x0, y0, x1, y1);
    }
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);

    const float minX = std::min(x0, x1), maxX = std::max(x0, x1);
    const float minY = std::min(y0, y1), maxY = std::max(y0, y1);
    const float cx = (minX + maxX) * 0.5f, cy = (minY + maxY) * 0.5f;
    const float hw = std::max(1.0f, (maxX - minX) * 0.5f);
    const float hh = std::max(1.0f, (maxY - minY) * 0.5f);
    const float op = clampf(opacity, 0.0f, 1.0f);
    const float sR = static_cast<float>((strokeArgb >> 16) & 0xFFu) / 255.0f;
    const float sG = static_cast<float>((strokeArgb >> 8) & 0xFFu) / 255.0f;
    const float sB = static_cast<float>(strokeArgb & 0xFFu) / 255.0f;
    const float fR = static_cast<float>((fillArgb >> 16) & 0xFFu) / 255.0f;
    const float fG = static_cast<float>((fillArgb >> 8) & 0xFFu) / 255.0f;
    const float fB = static_cast<float>(fillArgb & 0xFFu) / 255.0f;
    const int32_t sides = clampi(polygonSides, 3, 12);

    const auto blend = [&](int32_t px, int32_t py, float rr, float gg, float bb, float aa) {
        if (px < 0 || py < 0 || px >= canvasWidth_ || py >= canvasHeight_ || aa <= 0.002f) return;
        if (selection_.mode != 0 && !isPixelSelectedLocked(px, py)) return;
        const std::size_t o = (static_cast<std::size_t>(py) * canvasWidth_ + px) * 4;
        const float inv = 1.0f - aa;
        buf[o] = floatToByte(rr * aa + (buf[o] / 255.0f) * inv);
        buf[o + 1] = floatToByte(gg * aa + (buf[o + 1] / 255.0f) * inv);
        buf[o + 2] = floatToByte(bb * aa + (buf[o + 2] / 255.0f) * inv);
        buf[o + 3] = floatToByte(aa + (buf[o + 3] / 255.0f) * inv);
    };

    if (kind == PrecisionShapeKind::LinearGradient || kind == PrecisionShapeKind::RadialGradient) {
        const float gdx = x1 - x0, gdy = y1 - y0;
        const float len2 = std::max(1.0f, gdx * gdx + gdy * gdy);
        const float rad = std::sqrt(len2);
        for (int32_t y = 0; y < canvasHeight_; ++y) {
            for (int32_t x = 0; x < canvasWidth_; ++x) {
                float t = 0.0f;
                if (kind == PrecisionShapeKind::LinearGradient) {
                    t = clampf(((x - x0) * gdx + (y - y0) * gdy) / len2, 0.0f, 1.0f);
                } else {
                    t = clampf(std::hypot(x - x0, y - y0) / rad, 0.0f, 1.0f);
                }
                const float rr = sR * (1.0f - t) + fR * t;
                const float gg = sG * (1.0f - t) + fG * t;
                const float bb = sB * (1.0f - t) + fB * t;
                blend(x, y, rr, gg, bb, op);
            }
        }
        writeLayerBufferLocked(*layer, buf, true);
        return true;
    }

    const int32_t pad = static_cast<int32_t>(std::ceil(strokeWidth)) + 2;
    const int32_t bx0 = clampi(static_cast<int32_t>(minX) - pad, 0, canvasWidth_ - 1);
    const int32_t by0 = clampi(static_cast<int32_t>(minY) - pad, 0, canvasHeight_ - 1);
    const int32_t bx1 = clampi(static_cast<int32_t>(maxX) + pad, 0, canvasWidth_ - 1);
    const int32_t by1 = clampi(static_cast<int32_t>(maxY) + pad, 0, canvasHeight_ - 1);
    const float cr = std::min(cornerRadius, std::min(hw, hh));
    const float halfS = std::max(0.5f, strokeWidth * 0.5f);

    for (int32_t y = by0; y <= by1; ++y) {
        for (int32_t x = bx0; x <= bx1; ++x) {
            const float px = static_cast<float>(x) - cx;
            const float py = static_cast<float>(y) - cy;
            float sdf = 1e6f;
            if (kind == PrecisionShapeKind::Rect) {
                const float qx = std::fabs(px) - (hw - cr);
                const float qy = std::fabs(py) - (hh - cr);
                sdf = std::hypot(std::max(qx, 0.0f), std::max(qy, 0.0f)) + std::min(std::max(qx, qy), 0.0f) - cr;
            } else if (kind == PrecisionShapeKind::Ellipse) {
                const float r = std::hypot(px / hw, py / hh);
                sdf = (r - 1.0f) * std::min(hw, hh);
            } else {
                const float rad = std::min(hw, hh);
                const float ang = std::atan2(py, px) + kPi * 0.5f;
                const float d = std::hypot(px, py);
                const float sector = (2.0f * kPi) / static_cast<float>(sides);
                const float modA = std::fmod(std::fmod(ang, sector) + sector, sector);
                const float tri = std::fabs(modA - sector * 0.5f) / (sector * 0.5f);
                const float edgeR = (kind == PrecisionShapeKind::Star)
                    ? rad * (0.45f + 0.55f * (1.0f - tri))
                    : rad * (std::cos(sector * 0.5f) / std::max(0.25f, std::cos(std::fabs(modA - sector * 0.5f))));
                sdf = d - edgeR;
            }
            if (fillEnabled && sdf <= 0.0f) blend(x, y, fR, fG, fB, op);
            if (strokeEnabled && std::fabs(sdf) <= halfS) {
                const float edge = clampf(1.0f - std::max(0.0f, std::fabs(sdf) - (halfS - 1.0f)), 0.0f, 1.0f);
                blend(x, y, sR, sG, sB, op * edge);
            }
        }
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::mergeVisibleLayers() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (layerOrder_.size() < 2) return false;
    std::vector<uint8_t> flat(static_cast<std::size_t>(canvasWidth_) * canvasHeight_ * 4, 0);
    int32_t keepId = -1;
    std::vector<int32_t> remaining;
    for (int32_t id : layerOrder_) {
        const Layer* l = findLayerLocked(id);
        if (!l) continue;
        if (!l->visible) { remaining.push_back(id); continue; }
        if (keepId < 0) keepId = id;
        for (const auto& kv : l->tiles) {
            const int32_t ox = kv.first.tx * kTileSize;
            const int32_t oy = kv.first.ty * kTileSize;
            const int32_t maxY = std::min(kTileSize, canvasHeight_ - oy);
            const int32_t maxX = std::min(kTileSize, canvasWidth_ - ox);
            for (int32_t ly = 0; ly < maxY; ++ly) {
                uint8_t* dstRow = flat.data() + (static_cast<std::size_t>(oy + ly) * canvasWidth_ + ox) * 4;
                const uint8_t* srcRow = kv.second.pixels.data() + static_cast<std::size_t>(ly) * kTileSize * 4;
                for (int32_t lx = 0; lx < maxX; ++lx) {
                    compositePixel(l->blendMode, l->opacity, srcRow + lx * 4, dstRow + lx * 4);
                }
            }
        }
    }
    if (keepId < 0) return false;
    for (int32_t id : layerOrder_) {
        if (id != keepId && layers_.count(id) && layers_[id].visible) layers_.erase(id);
    }
    remaining.insert(remaining.begin(), keepId);
    layerOrder_ = std::move(remaining);
    if (Layer* target = findLayerLocked(keepId)) {
        target->opacity = 1.0f;
        target->blendMode = 0;
        writeLayerBufferLocked(*target, flat, false);
    }
    undoStack_.clear();
    redoStack_.clear();
    undoMemoryBytes_ = 0;
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::flattenAllLayers() {
    std::lock_guard<std::mutex> lock(mutex_);
    std::vector<uint8_t> flat;
    int32_t w = 0, h = 0;
    {
        // Composite all visible layers + background directly into flat buffer
        w = canvasWidth_; h = canvasHeight_;
        const std::size_t pxCount = static_cast<std::size_t>(w) * h;
        flat.assign(pxCount * 4, 0);
        if (!bgTransparent_) {
            const uint8_t r = static_cast<uint8_t>((bgArgb_ >> 16) & 0xFFu);
            const uint8_t g = static_cast<uint8_t>((bgArgb_ >> 8) & 0xFFu);
            const uint8_t b = static_cast<uint8_t>(bgArgb_ & 0xFFu);
            for (std::size_t i = 0; i < pxCount; ++i) {
                flat[i * 4] = r; flat[i * 4 + 1] = g; flat[i * 4 + 2] = b; flat[i * 4 + 3] = 255;
            }
        }
        for (int32_t id : layerOrder_) {
            const Layer* l = findLayerLocked(id);
            if (!l || !l->visible || l->opacity <= 0.001f) continue;
            for (const auto& kv : l->tiles) {
                const int32_t ox = kv.first.tx * kTileSize;
                const int32_t oy = kv.first.ty * kTileSize;
                const int32_t maxY = std::min(kTileSize, h - oy);
                const int32_t maxX = std::min(kTileSize, w - ox);
                for (int32_t ly = 0; ly < maxY; ++ly) {
                    uint8_t* dstRow = flat.data() + (static_cast<std::size_t>(oy + ly) * w + ox) * 4;
                    const uint8_t* srcRow = kv.second.pixels.data() + static_cast<std::size_t>(ly) * kTileSize * 4;
                    for (int32_t lx = 0; lx < maxX; ++lx) {
                        compositePixel(l->blendMode, l->opacity, srcRow + lx * 4, dstRow + lx * 4);
                    }
                }
            }
        }
    }
    const int32_t newId = nextLayerId_++;
    layers_.clear();
    layerOrder_.clear();
    Layer merged;
    merged.id = newId;
    layers_.emplace(newId, std::move(merged));
    layerOrder_.push_back(newId);
    writeLayerBufferLocked(layers_[newId], flat, false);
    undoStack_.clear();
    redoStack_.clear();
    undoMemoryBytes_ = 0;
    ++canvasGeneration_;
    return true;
}

bool AtelierEngine::exportLayerRgba(int32_t layerId, std::vector<uint8_t>& outRgba, int32_t& outW, int32_t& outH) const {
    std::lock_guard<std::mutex> lock(mutex_);
    const Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    outW = canvasWidth_;
    outH = canvasHeight_;
    return extractLayerBufferLocked(*layer, outRgba);
}

bool AtelierEngine::importLayerRgba(int32_t layerId, const uint8_t* rgba, int32_t width, int32_t height) {
    if (!rgba || width <= 0 || height <= 0) return false;
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf(static_cast<std::size_t>(canvasWidth_) * canvasHeight_ * 4, 0);
    if (width == canvasWidth_ && height == canvasHeight_) {
        std::memcpy(buf.data(), rgba, buf.size());
    } else {
        for (int32_t y = 0; y < canvasHeight_; ++y) {
            const int32_t sy = clampi((y * height) / canvasHeight_, 0, height - 1);
            for (int32_t x = 0; x < canvasWidth_; ++x) {
                const int32_t sx = clampi((x * width) / canvasWidth_, 0, width - 1);
                std::memcpy(buf.data() + (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4,
                            rgba + (static_cast<std::size_t>(sy) * width + sx) * 4, 4);
            }
        }
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::setSelectionLasso(const std::vector<Point2D>& points) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (points.size() < 3) return false;
    selection_ = SelectionState{};
    selection_.mode = 3;
    selection_.polygon = points;
    float minX = points[0].x, maxX = points[0].x, minY = points[0].y, maxY = points[0].y;
    for (const auto& p : points) {
        minX = std::min(minX, p.x); maxX = std::max(maxX, p.x);
        minY = std::min(minY, p.y); maxY = std::max(maxY, p.y);
    }
    selection_.x0 = minX; selection_.y0 = minY;
    selection_.x1 = maxX; selection_.y1 = maxY;
    return true;
}

bool AtelierEngine::setSelectionMagicWand(int32_t layerId, int32_t seedX, int32_t seedY, float tolerance) {
    std::lock_guard<std::mutex> lock(mutex_);
    const Layer* layer = findLayerLocked(layerId);
    if (!layer || seedX < 0 || seedY < 0 || seedX >= canvasWidth_ || seedY >= canvasHeight_) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    const std::size_t si = (static_cast<std::size_t>(seedY) * canvasWidth_ + seedX) * 4;
    const int32_t sr = buf[si + 0], sg = buf[si + 1], sb = buf[si + 2], sa = buf[si + 3];
    const float maxDist = clampf(tolerance, 0.01f, 1.0f) * 442.0f;

    std::vector<uint8_t> mask(static_cast<std::size_t>(canvasWidth_) * canvasHeight_, 0);
    std::queue<std::pair<int32_t, int32_t>> q;
    q.emplace(seedX, seedY);
    mask[static_cast<std::size_t>(seedY) * canvasWidth_ + seedX] = 1;
    int32_t minX = seedX, maxX = seedX, minY = seedY, maxY = seedY;
    while (!q.empty()) {
        auto [x, y] = q.front();
        q.pop();
        const int32_t dx4[4] = {-1, 1, 0, 0};
        const int32_t dy4[4] = {0, 0, -1, 1};
        for (int k = 0; k < 4; ++k) {
            const int32_t nx = x + dx4[k], ny = y + dy4[k];
            if (nx < 0 || ny < 0 || nx >= canvasWidth_ || ny >= canvasHeight_) continue;
            const std::size_t mi = static_cast<std::size_t>(ny) * canvasWidth_ + nx;
            if (mask[mi]) continue;
            const std::size_t pi = mi * 4;
            const float dr = static_cast<float>(buf[pi + 0] - sr);
            const float dg = static_cast<float>(buf[pi + 1] - sg);
            const float db = static_cast<float>(buf[pi + 2] - sb);
            const float da = static_cast<float>(buf[pi + 3] - sa);
            if (std::sqrt(dr * dr + dg * dg + db * db + da * da) <= maxDist) {
                mask[mi] = 1;
                minX = std::min(minX, nx); maxX = std::max(maxX, nx);
                minY = std::min(minY, ny); maxY = std::max(maxY, ny);
                q.emplace(nx, ny);
            }
        }
    }
    selection_ = SelectionState{};
    selection_.mode = 4;
    selection_.x0 = static_cast<float>(minX); selection_.y0 = static_cast<float>(minY);
    selection_.x1 = static_cast<float>(maxX); selection_.y1 = static_cast<float>(maxY);
    selection_.mask = std::move(mask);
    selection_.maskW = canvasWidth_;
    selection_.maskH = canvasHeight_;
    return true;
}

bool AtelierEngine::copySelection(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    const Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    clipboardRgba_.assign(buf.size(), 0);
    clipboardW_ = canvasWidth_;
    clipboardH_ = canvasHeight_;
    for (int32_t y = 0; y < canvasHeight_; ++y) {
        for (int32_t x = 0; x < canvasWidth_; ++x) {
            if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) continue;
            const std::size_t o = (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4;
            std::memcpy(clipboardRgba_.data() + o, buf.data() + o, 4);
        }
    }
    return true;
}

bool AtelierEngine::cutSelection(int32_t layerId) {
    if (!copySelection(layerId)) return false;
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    for (int32_t y = 0; y < canvasHeight_; ++y) {
        for (int32_t x = 0; x < canvasWidth_; ++x) {
            if (selection_.mode != 0 && !isPixelSelectedLocked(x, y)) continue;
            const std::size_t o = (static_cast<std::size_t>(y) * canvasWidth_ + x) * 4;
            buf[o] = buf[o + 1] = buf[o + 2] = buf[o + 3] = 0;
        }
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::pasteClipboard(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || clipboardRgba_.empty() || clipboardW_ != canvasWidth_ || clipboardH_ != canvasHeight_) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    const std::size_t px = static_cast<std::size_t>(canvasWidth_) * canvasHeight_;
    for (std::size_t i = 0; i < px; ++i) {
        const std::size_t o = i * 4;
        const float sa = clipboardRgba_[o + 3] / 255.0f;
        if (sa <= 0.001f) continue;
        const float inv = 1.0f - sa;
        buf[o + 0] = floatToByte((clipboardRgba_[o + 0] / 255.0f) + (buf[o + 0] / 255.0f) * inv);
        buf[o + 1] = floatToByte((clipboardRgba_[o + 1] / 255.0f) + (buf[o + 1] / 255.0f) * inv);
        buf[o + 2] = floatToByte((clipboardRgba_[o + 2] / 255.0f) + (buf[o + 2] / 255.0f) * inv);
        buf[o + 3] = floatToByte(sa + (buf[o + 3] / 255.0f) * inv);
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::warpLayerHomography(int32_t layerId, const Point2D dstQuad[4]) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !dstQuad) return false;
    std::vector<uint8_t> src, dst;
    extractLayerBufferLocked(*layer, src);
    warpRgbaHomography(src, dst, canvasWidth_, canvasHeight_, dstQuad);
    writeLayerBufferLocked(*layer, dst, true);
    return true;
}

bool AtelierEngine::applyLevelsAdjust(int32_t layerId, float blackPt, float gamma, float whitePt, float outBlack, float outWhite, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    applyLevelsRgba(buf, canvasWidth_, canvasHeight_, blackPt, gamma, whitePt, outBlack, outWhite, opacity);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::applyHslAdjust(int32_t layerId, float hueDeg, float satDelta, float lightDelta, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    applyHslAdjustRgba(buf, canvasWidth_, canvasHeight_, hueDeg, satDelta, lightDelta, opacity);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::applyColorBalanceAdjust(int32_t layerId, float cyanRed, float magentaGreen, float yellowBlue, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    applyColorBalanceRgba(buf, canvasWidth_, canvasHeight_, cyanRed, magentaGreen, yellowBlue, opacity);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::applyCurvesPreset(int32_t layerId, int32_t presetId, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    std::vector<CurvePoint> pts;
    switch (presetId) {
        case 1: pts = {{0.0f, 0.0f}, {0.25f, 0.16f}, {0.5f, 0.50f}, {0.75f, 0.84f}, {1.0f, 1.0f}}; break; // S-Curve Contrast
        case 2: pts = {{0.0f, 0.0f}, {0.30f, 0.44f}, {0.70f, 0.82f}, {1.0f, 1.0f}}; break; // Lift Shadows
        case 3: pts = {{0.0f, 0.06f}, {0.25f, 0.24f}, {0.75f, 0.72f}, {1.0f, 0.90f}}; break; // Matte Film
        case 4: pts = {{0.0f, 0.0f}, {0.35f, 0.22f}, {0.75f, 0.65f}, {1.0f, 0.98f}}; break; // Deep Punch
        default: pts = {{0.0f, 0.0f}, {0.5f, 0.5f}, {1.0f, 1.0f}}; break;
    }
    uint8_t lut[256];
    buildMonotonicCurveLut(pts, lut);
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    applyCurvesLutRgba(buf, canvasWidth_, canvasHeight_, lut, lut, lut, opacity);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

void AtelierEngine::restoreAdjustmentTilesLocked(Layer& layer) {
    // Erase any tiles created during preview that did not exist before
    std::vector<TileKey> toErase;
    for (const auto& kv : layer.tiles) {
        if (adjust_.originalTiles.find(kv.first) == adjust_.originalTiles.end()) {
            toErase.push_back(kv.first);
        }
    }
    for (const TileKey& key : toErase) {
        layer.tiles.erase(key);
        layer.dirtyTiles.erase(key);
        layer.clearedTiles.insert(key);
    }
    // Restore original tiles that changed during preview
    for (const auto& kv : adjust_.originalTiles) {
        auto it = layer.tiles.find(kv.first);
        if (it == layer.tiles.end() || it->second.pixels != kv.second.pixels) {
            layer.tiles[kv.first] = kv.second;
            layer.clearedTiles.erase(kv.first);
            layer.dirtyTiles.insert(kv.first);
        }
    }
}

bool AtelierEngine::beginAdjustmentPreview(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (adjust_.active) {
        if (Layer* prev = findLayerLocked(adjust_.layerId)) {
            restoreAdjustmentTilesLocked(*prev);
        }
        adjust_ = AdjustmentPreviewSession{};
    }
    Layer* layer = findLayerLocked(layerId);
    if (!layer || !layer->visible || layer->kind != 0) return false;

    adjust_.active = true;
    adjust_.layerId = layerId;
    adjust_.hasPreviewApplied = false;
    adjust_.comparingOriginal = false;
    adjust_.originalTiles = layer->tiles;
    extractLayerBufferLocked(*layer, adjust_.originalBuf);
    adjust_.workBuf.resize(adjust_.originalBuf.size());
    adjust_.lastPreviewBuf = adjust_.originalBuf;
    return true;
}

bool AtelierEngine::previewHsb(float hueDeg, float satDelta, float lightDelta, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return false;
    Layer* layer = findLayerLocked(adjust_.layerId);
    if (!layer) return false;

    std::memcpy(adjust_.workBuf.data(), adjust_.originalBuf.data(), adjust_.originalBuf.size());
    applyHslAdjustRgba(adjust_.workBuf, canvasWidth_, canvasHeight_, hueDeg, satDelta, lightDelta, opacity);
    adjust_.lastPreviewBuf = adjust_.workBuf;
    adjust_.hasPreviewApplied = true;
    if (!adjust_.comparingOriginal) {
        writeLayerBufferLocked(*layer, adjust_.workBuf, false);
    }
    return true;
}

bool AtelierEngine::previewCurves(float shadowY, float midY, float highlightY, float opacity) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return false;
    Layer* layer = findLayerLocked(adjust_.layerId);
    if (!layer) return false;

    const std::vector<CurvePoint> pts = {
        {0.0f, 0.0f},
        {0.25f, clampf(shadowY, 0.0f, 1.0f)},
        {0.50f, clampf(midY, 0.0f, 1.0f)},
        {0.75f, clampf(highlightY, 0.0f, 1.0f)},
        {1.0f, 1.0f},
    };
    uint8_t lut[256];
    buildMonotonicCurveLut(pts, lut);
    std::memcpy(adjust_.workBuf.data(), adjust_.originalBuf.data(), adjust_.originalBuf.size());
    applyCurvesLutRgba(adjust_.workBuf, canvasWidth_, canvasHeight_, lut, lut, lut, opacity);
    adjust_.lastPreviewBuf = adjust_.workBuf;
    adjust_.hasPreviewApplied = true;
    if (!adjust_.comparingOriginal) {
        writeLayerBufferLocked(*layer, adjust_.workBuf, false);
    }
    return true;
}

bool AtelierEngine::previewEffect(
    EffectKind kind,
    float p0,
    float p1,
    float p2,
    float p3,
    int32_t presetId
) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return false;
    Layer* layer = findLayerLocked(adjust_.layerId);
    if (!layer) return false;

    std::memcpy(adjust_.workBuf.data(), adjust_.originalBuf.data(), adjust_.originalBuf.size());
    applyEffectToRgbaBuffer(adjust_.workBuf, canvasWidth_, canvasHeight_, kind, p0, p1, p2, p3, presetId);
    adjust_.lastPreviewBuf = adjust_.workBuf;
    adjust_.hasPreviewApplied = true;
    if (!adjust_.comparingOriginal) {
        writeLayerBufferLocked(*layer, adjust_.workBuf, false);
    }
    return true;
}

bool AtelierEngine::setAdjustmentCompareOriginal(bool showOriginal) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return false;
    Layer* layer = findLayerLocked(adjust_.layerId);
    if (!layer) return false;
    adjust_.comparingOriginal = showOriginal;
    if (showOriginal) {
        restoreAdjustmentTilesLocked(*layer);
    } else if (adjust_.hasPreviewApplied) {
        writeLayerBufferLocked(*layer, adjust_.lastPreviewBuf, false);
    }
    return true;
}

bool AtelierEngine::commitAdjustmentPreview() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return false;
    Layer* layer = findLayerLocked(adjust_.layerId);
    if (!layer || !adjust_.hasPreviewApplied) {
        if (layer) restoreAdjustmentTilesLocked(*layer);
        adjust_ = AdjustmentPreviewSession{};
        return false;
    }
    if (adjust_.comparingOriginal) {
        writeLayerBufferLocked(*layer, adjust_.lastPreviewBuf, false);
    }

    // Build a single atomic UndoEntry diffing untouched originalTiles against final previewed tiles
    UndoEntry entry;
    for (const auto& kv : adjust_.originalTiles) {
        const TileKey& key = kv.first;
        auto curIt = layer->tiles.find(key);
        if (curIt != layer->tiles.end() && curIt->second.pixels == kv.second.pixels) continue;
        TileDelta d;
        d.layerId = layer->id;
        d.key = key;
        d.hadBefore = true;
        d.beforePixels = kv.second.pixels;
        entry.byteSize += d.beforePixels.size();
        if (curIt != layer->tiles.end()) {
            d.hadAfter = true;
            d.afterPixels = curIt->second.pixels;
            entry.byteSize += d.afterPixels.size();
        }
        entry.deltas.push_back(std::move(d));
    }
    for (const auto& kv : layer->tiles) {
        if (adjust_.originalTiles.find(kv.first) != adjust_.originalTiles.end()) continue;
        TileDelta d;
        d.layerId = layer->id;
        d.key = kv.first;
        d.hadBefore = false;
        d.hadAfter = true;
        d.afterPixels = kv.second.pixels;
        entry.byteSize += d.afterPixels.size();
        entry.deltas.push_back(std::move(d));
    }

    const bool changed = !entry.deltas.empty();
    if (changed) {
        commitUndoEntryLocked(std::move(entry));
    }
    adjust_ = AdjustmentPreviewSession{};
    return changed;
}

void AtelierEngine::cancelAdjustmentPreview() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!adjust_.active) return;
    if (Layer* layer = findLayerLocked(adjust_.layerId)) {
        restoreAdjustmentTilesLocked(*layer);
    }
    adjust_ = AdjustmentPreviewSession{};
}

void AtelierEngine::wetPaperSpot(float x, float y, float radius, float amount) {
    std::lock_guard<std::mutex> lock(mutex_);
    watercolorField_.wetSpot(x, y, radius, amount);
    watercolorSim_.depositWaterDab(x, y, radius, amount, 0.75f);
}

void AtelierEngine::wetPaperAll(float amount) {
    std::lock_guard<std::mutex> lock(mutex_);
    watercolorField_.wetAll(amount);
    watercolorSim_.wetAll(amount);
}

void AtelierEngine::dryPaperAll() {
    std::lock_guard<std::mutex> lock(mutex_);
    watercolorField_.dryAll();
    watercolorSim_.clearAll();
}

bool AtelierEngine::applyWatercolorBloom(int32_t layerId, float wetness) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    if (!watercolorField_.hasWetness()) watercolorField_.wetAll(0.75f);
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    watercolorField_.applyBloomToLayerRgba(buf, canvasWidth_, canvasHeight_, wetness);
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

bool AtelierEngine::stepWatercolorSim(int32_t substeps) {
    std::lock_guard<std::mutex> lock(mutex_);
    return watercolorSim_.step(substeps);
}

void AtelierEngine::setWatercolorFlowPaused(bool paused) {
    std::lock_guard<std::mutex> lock(mutex_);
    watercolorSim_.setPaused(paused);
}

void AtelierEngine::setWatercolorPhysics(float granulationDensity, float wetEdgeBleedRadius) {
    std::lock_guard<std::mutex> lock(mutex_);
    brushParams_.granulationDensity = clampf(granulationDensity, 0.0f, 1.0f);
    brushParams_.wetEdgeBleedRadius = clampf(wetEdgeBleedRadius, 0.0f, 1.0f);
    watercolorSim_.setWatercolorPhysics(brushParams_.granulationDensity, brushParams_.wetEdgeBleedRadius);
}

bool AtelierEngine::isWatercolorFlowActive() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return watercolorSim_.isFlowActive();
}

bool AtelierEngine::hasWatercolorWater() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return watercolorSim_.hasWater() || watercolorSim_.hasPigment();
}

bool AtelierEngine::bakeAndDryWatercolor(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    watercolorField_.dryAll();
    if (!watercolorSim_.hasPigment()) {
        watercolorSim_.clearAll();
        return false;
    }
    Layer* layer = findLayerLocked(layerId);
    if (!layer) {
        watercolorSim_.clearAll();
        return false;
    }
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    const bool baked = watercolorSim_.bakeAndClearIntoLayerRgba(buf, canvasWidth_, canvasHeight_);
    if (baked) {
        writeLayerBufferLocked(*layer, buf, true);
    }
    return baked;
}

bool AtelierEngine::copyWatercolorOverlayIfDirty(
    uint64_t& lastVersion,
    int32_t& outW,
    int32_t& outH,
    std::vector<uint8_t>& outRgba,
    bool& outHasContent
) {
    std::lock_guard<std::mutex> lock(mutex_);
    outHasContent = watercolorSim_.hasWater() || watercolorSim_.hasPigment();
    const uint64_t ver = watercolorSim_.overlayVersion();
    if (ver == lastVersion && !watercolorSim_.isOverlayDirty()) {
        outW = watercolorSim_.gridWidth();
        outH = watercolorSim_.gridHeight();
        return false;
    }
    lastVersion = ver;
    outW = watercolorSim_.gridWidth();
    outH = watercolorSim_.gridHeight();
    if (outW <= 0 || outH <= 0) {
        outHasContent = false;
        return false;
    }
    const uint8_t* ptr = watercolorSim_.buildOverlayRgba();
    const std::size_t bytes = static_cast<std::size_t>(outW) * static_cast<std::size_t>(outH) * 4u;
    outRgba.assign(ptr, ptr + bytes);
    return true;
}

int32_t AtelierEngine::addVectorStroke(uint32_t argb, float size, float opacity, float taper, float streamline, const std::vector<VectorInkPoint>& pts) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (pts.empty()) return -1;
    VectorInkStroke st;
    st.id = nextVectorId_++;
    st.argb = argb;
    st.baseSize = size;
    st.opacity = opacity;
    st.taper = taper;
    st.streamline = streamline;
    st.points = simplifyVectorPoints(pts, 0.85f);
    vectorStrokes_.push_back(std::move(st));
    return nextVectorId_ - 1;
}

void AtelierEngine::clearVectorStrokes() {
    std::lock_guard<std::mutex> lock(mutex_);
    vectorStrokes_.clear();
}

int32_t AtelierEngine::getVectorStrokeCount() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return static_cast<int32_t>(vectorStrokes_.size());
}

std::string AtelierEngine::exportVectorSvg() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return exportVectorStrokesToSvg(vectorStrokes_, canvasWidth_, canvasHeight_);
}

bool AtelierEngine::rasterizeVectorStrokesToLayer(int32_t layerId) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || vectorStrokes_.empty()) return false;
    std::vector<uint8_t> buf;
    extractLayerBufferLocked(*layer, buf);
    for (const auto& st : vectorStrokes_) {
        rasterizeVectorStrokeRgba(buf, canvasWidth_, canvasHeight_, st);
    }
    writeLayerBufferLocked(*layer, buf, true);
    return true;
}

std::string AtelierEngine::recognizeAndDrawQuickShape(int32_t layerId, const std::vector<Point2D>& rawPts, uint32_t argb, float strokeWidth, float opacity, bool fillShape) {
    RecognizedShape shape = recognizeDrawnShape(rawPts);
    if (shape.kind == RecognizedShapeKind::None) return "";

    // Replace the just-finished rough hand-drawn stroke cleanly instead of drawing double lines on top of it
    undoTiles();

    const auto drawAtomicPolyline = [&](const std::vector<Point2D>& pts, bool closed) {
        if (pts.size() < 2) return;
        std::lock_guard<std::mutex> lock(mutex_);
        Layer* layer = findLayerLocked(layerId);
        if (!layer) return;
        pendingStrokeDeltas_.clear();
        const uint8_t r8 = static_cast<uint8_t>((argb >> 16) & 0xFFu);
        const uint8_t g8 = static_cast<uint8_t>((argb >> 8) & 0xFFu);
        const uint8_t b8 = static_cast<uint8_t>(argb & 0xFFu);
        const float rad = std::max(0.75f, strokeWidth * 0.5f);
        const float step = std::max(0.8f, rad * 0.35f);
        const std::size_t segCount = closed ? pts.size() : (pts.size() - 1);
        for (std::size_t s = 0; s < segCount; ++s) {
            const Point2D& a = pts[s];
            const Point2D& b = pts[(s + 1) % pts.size()];
            const float dx = b.x - a.x;
            const float dy = b.y - a.y;
            const float len = std::hypot(dx, dy);
            const float angle = std::atan2(dy, dx);
            const int32_t nSteps = clampi(static_cast<int32_t>(std::ceil(len / step)), 1, 2048);
            for (int32_t i = 0; i <= nSteps; ++i) {
                const float t = static_cast<float>(i) / static_cast<float>(nSteps);
                stampWithSymmetryLocked(*layer, a.x + dx * t, a.y + dy * t, rad, opacity, 0.92f, r8, g8, b8, angle, 0.0f, BrushMode::Paint);
            }
        }
        finishPendingDeltasLocked(*layer);
    };

    switch (shape.kind) {
        case RecognizedShapeKind::Line:
            drawPrecisionShape(layerId, PrecisionShapeKind::Line, argb, argb, true, false, strokeWidth, opacity, 0.0f, 4, shape.x0, shape.y0, shape.x1, shape.y1);
            break;
        case RecognizedShapeKind::Circle:
        case RecognizedShapeKind::Oval:
            drawPrecisionShape(layerId, PrecisionShapeKind::Ellipse, argb, argb, true, fillShape, strokeWidth, opacity, 0.0f, 4, shape.cx - shape.rx, shape.cy - shape.ry, shape.cx + shape.rx, shape.cy + shape.ry);
            break;
        case RecognizedShapeKind::Arc: {
            constexpr int kSegs = 28;
            std::vector<Point2D> arcPts;
            arcPts.reserve(kSegs + 1);
            for (int i = 0; i <= kSegs; ++i) {
                const float t = static_cast<float>(i) / static_cast<float>(kSegs);
                const float b0 = (1.0f - t) * (1.0f - t);
                const float b1 = 2.0f * (1.0f - t) * t;
                const float b2 = t * t;
                arcPts.push_back(Point2D{
                    b0 * shape.x0 + b1 * shape.cx + b2 * shape.x1,
                    b0 * shape.y0 + b1 * shape.cy + b2 * shape.y1
                });
            }
            drawAtomicPolyline(arcPts, false);
            break;
        }
        case RecognizedShapeKind::Triangle:
        case RecognizedShapeKind::Square:
        case RecognizedShapeKind::Rectangle:
        case RecognizedShapeKind::Polygon:
            drawAtomicPolyline(shape.vertices, true);
            break;
        default:
            return "";
    }
    return shape.label;
}

std::vector<uint8_t> AtelierEngine::exportPsdBytes() const {
    std::vector<PsdLayerBuffer> psdLayers;
    std::vector<uint8_t> comp;
    int32_t w = 0, h = 0;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        w = canvasWidth_;
        h = canvasHeight_;
        int idx = 1;
        for (int32_t lid : layerOrder_) {
            auto it = layers_.find(lid);
            if (it == layers_.end() || it->second.kind != 0) continue;
            PsdLayerBuffer lb;
            lb.name = "Layer " + std::to_string(idx++);
            lb.visible = it->second.visible;
            lb.opacity = it->second.opacity;
            lb.blendMode = it->second.blendMode;
            lb.clipped = it->second.clipped;
            extractLayerBufferLocked(it->second, lb.rgba);
            // Convert premultiplied RGBA -> straight RGBA for Photoshop compatibility
            const std::size_t px = static_cast<std::size_t>(w) * h;
            for (std::size_t p = 0; p < px; ++p) {
                const std::size_t o = p * 4;
                const uint8_t a = lb.rgba[o + 3];
                if (a > 0 && a < 255) {
                    const float inv = 255.0f / a;
                    lb.rgba[o + 0] = static_cast<uint8_t>(clampf(lb.rgba[o + 0] * inv, 0.0f, 255.0f));
                    lb.rgba[o + 1] = static_cast<uint8_t>(clampf(lb.rgba[o + 1] * inv, 0.0f, 255.0f));
                    lb.rgba[o + 2] = static_cast<uint8_t>(clampf(lb.rgba[o + 2] * inv, 0.0f, 255.0f));
                }
            }
            psdLayers.push_back(std::move(lb));
        }
    }
    exportFlattenedRgba(comp, w, h);
    return encodePsdDocumentBytes(w, h, psdLayers, comp);
}

int32_t AtelierEngine::importPsdBytes(const uint8_t* data, std::size_t size) {
    PsdDocument doc;
    if (!decodePsdDocumentBytes(data, size, doc)) return 0;
    initCanvas(doc.width, doc.height);
    int32_t firstLid = -1;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!layerOrder_.empty()) firstLid = layerOrder_.front();
    }
    int32_t imported = 0;
    for (auto& L : doc.layers) {
        const int32_t lid = (imported == 0 && firstLid > 0) ? firstLid : createLayer();
        setLayerVisible(lid, L.visible);
        setLayerOpacity(lid, L.opacity);
        setLayerBlendMode(lid, L.blendMode);
        setLayerClipped(lid, L.clipped);
        // Premultiply straight PSD RGBA -> engine premultiplied RGBA
        const std::size_t px = static_cast<std::size_t>(doc.width) * doc.height;
        for (std::size_t p = 0; p < px; ++p) {
            const std::size_t o = p * 4;
            const float fa = L.rgba[o + 3] / 255.0f;
            L.rgba[o + 0] = static_cast<uint8_t>(clampf(L.rgba[o + 0] * fa, 0.0f, 255.0f));
            L.rgba[o + 1] = static_cast<uint8_t>(clampf(L.rgba[o + 1] * fa, 0.0f, 255.0f));
            L.rgba[o + 2] = static_cast<uint8_t>(clampf(L.rgba[o + 2] * fa, 0.0f, 255.0f));
        }
        importLayerRgba(lid, L.rgba.data(), doc.width, doc.height);
        ++imported;
    }
    return imported;
}

int32_t AtelierEngine::createAdjustmentLayer(int32_t adjKind, float p0, float p1, float p2) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer layer;
    layer.id = nextLayerId_++;
    layer.kind = 1;
    layer.visible = true;
    layer.opacity = 1.0f;
    layer.adjustment.kind = clampi(adjKind, 1, 5);
    layer.adjustment.p0 = p0;
    layer.adjustment.p1 = p1;
    layer.adjustment.p2 = p2;
    const int32_t id = layer.id;
    layers_.emplace(id, std::move(layer));
    layerOrder_.push_back(id);
    return id;
}

bool AtelierEngine::setLayerAdjustment(int32_t layerId, int32_t adjKind, float p0, float p1, float p2) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    layer->kind = 1;
    layer->adjustment.kind = clampi(adjKind, 0, 5);
    layer->adjustment.p0 = p0;
    layer->adjustment.p1 = p1;
    layer->adjustment.p2 = p2;
    return true;
}

int32_t AtelierEngine::createLayerGroup() {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer layer;
    layer.id = nextLayerId_++;
    layer.kind = 2;
    layer.groupExpanded = true;
    layer.visible = true;
    layer.opacity = 1.0f;
    const int32_t id = layer.id;
    layers_.emplace(id, std::move(layer));
    layerOrder_.push_back(id);
    return id;
}

bool AtelierEngine::setLayerGroup(int32_t layerId, int32_t groupId, bool expanded) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer) return false;
    if (layer->kind == 2) {
        layer->groupExpanded = expanded;
    } else {
        layer->groupId = (groupId == layerId) ? -1 : groupId;
    }
    return true;
}

bool AtelierEngine::setLayerMaskMode(int32_t layerId, bool enabled, bool editing) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->kind != 0) return false;
    layer->maskEnabled = enabled;
    layer->maskEditing = enabled && editing;
    for (const auto& kv : layer->tiles) {
        layer->dirtyTiles.insert(kv.first);
    }
    return true;
}

bool AtelierEngine::clearOrInvertLayerMask(int32_t layerId, bool invert) {
    std::lock_guard<std::mutex> lock(mutex_);
    Layer* layer = findLayerLocked(layerId);
    if (!layer || layer->kind != 0) return false;
    if (!invert) {
        layer->maskTiles.clear();
    } else {
        for (const auto& kv : layer->tiles) {
            auto mit = layer->maskTiles.find(kv.first);
            if (mit == layer->maskTiles.end()) {
                layer->maskTiles.emplace(kv.first, std::vector<uint8_t>(static_cast<std::size_t>(kTileSize) * kTileSize, 0));
            } else {
                for (uint8_t& v : mit->second) v = static_cast<uint8_t>(255 - v);
            }
        }
    }
    for (const auto& kv : layer->tiles) {
        layer->dirtyTiles.insert(kv.first);
    }
    return true;
}

void AtelierEngine::setCustomTipAlpha(const uint8_t* alpha, int32_t w, int32_t h) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!alpha || w <= 0 || h <= 0 || w > 512 || h > 512) {
        customTipAlpha_.clear();
        customTipW_ = customTipH_ = 0;
        return;
    }
    customTipW_ = w;
    customTipH_ = h;
    customTipAlpha_.assign(alpha, alpha + static_cast<std::size_t>(w) * h);
}

void AtelierEngine::setCustomGrainAlpha(const uint8_t* alpha, int32_t w, int32_t h) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!alpha || w <= 0 || h <= 0 || w > 512 || h > 512) {
        customGrainAlpha_.clear();
        customGrainW_ = customGrainH_ = 0;
        return;
    }
    customGrainW_ = w;
    customGrainH_ = h;
    customGrainAlpha_.assign(alpha, alpha + static_cast<std::size_t>(w) * h);
}

void AtelierEngine::clearCustomTipGrain(bool clearTip, bool clearGrain) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (clearTip) {
        customTipAlpha_.clear();
        customTipW_ = customTipH_ = 0;
    }
    if (clearGrain) {
        customGrainAlpha_.clear();
        customGrainW_ = customGrainH_ = 0;
    }
}

void AtelierEngine::setBrushDynamicsEx(
    float roundness,
    float angleDeg,
    float angleJitter,
    float sizeJitter,
    float opacityJitter,
    float hueJitter,
    float velocityTaper,
    float ropeRadiusPx,
    float paintLoad,
    bool usePaperAsGrain,
    int32_t dashStyle
) {
    std::lock_guard<std::mutex> lock(mutex_);
    brushParams_.roundness = clampf(roundness, 0.12f, 1.0f);
    brushParams_.angleDeg = clampf(angleDeg, -180.0f, 180.0f);
    brushParams_.angleJitter = clampf(angleJitter, 0.0f, 1.0f);
    brushParams_.sizeJitter = clampf(sizeJitter, 0.0f, 1.0f);
    brushParams_.opacityJitter = clampf(opacityJitter, 0.0f, 1.0f);
    brushParams_.hueJitter = clampf(hueJitter, 0.0f, 1.0f);
    brushParams_.velocityTaper = clampf(velocityTaper, 0.0f, 1.0f);
    brushParams_.ropeRadiusPx = clampf(ropeRadiusPx, 0.0f, 64.0f);
    brushParams_.paintLoad = clampf(paintLoad, 0.08f, 1.0f);
    brushParams_.usePaperAsGrain = usePaperAsGrain;
    brushParams_.dashStyle = clampi(dashStyle, 0, 3);
}

} // namespace atelier
