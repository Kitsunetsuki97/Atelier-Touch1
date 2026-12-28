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

inline float srgbToLinear(float c) noexcept {
    return c <= 0.04045f ? c / 12.92f : std::pow((c + 0.055f) / 1.055f, 2.4f);
}

inline float linearToSrgb(float c) noexcept {
    c = clampf(c, 0.0f, 1.0f);
    return c <= 0.0031308f ? c * 12.92f : 1.055f * std::pow(c, 1.0f / 2.4f) - 0.055f;
}

// Two-constant Kubelka-Munk K/S reflectance ratio approximation for realistic pigment mixing
inline float reflectanceToKS(float r) noexcept {
    const float rc = clampf(r, 0.001f, 0.999f);
    const float om = 1.0f - rc;
    return (om * om) / (2.0f * rc);
}

inline float ksToReflectance(float ks) noexcept {
    const float k = std::max(0.0f, ks);
    return clampf(1.0f + k - std::sqrt(k * k + 2.0f * k), 0.0f, 1.0f);
}

inline void paperBaseRgb(int32_t preset, uint8_t& r, uint8_t& g, uint8_t& b) noexcept {
    switch (static_cast<PaperPreset>(preset)) {
        case PaperPreset::Smooth:
            r = 252; g = 252; b = 250;
            break;
        case PaperPreset::ColdPress:
            r = 247; g = 243; b = 235;
            break;
        case PaperPreset::HotPress:
            r = 250; g = 247; b = 240;
            break;
        case PaperPreset::Charcoal:
            r = 236; g = 232; b = 224;
            break;
    }
}

} // namespace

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
    auto erased = layers_.erase(layerId);
    if (erased == 0) return false;
    layerOrder_.erase(
        std::remove(layerOrder_.begin(), layerOrder_.end(), layerId),
        layerOrder_.end()
    );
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

void AtelierEngine::setPaperPreset(int32_t preset) {
    std::lock_guard<std::mutex> lock(mutex_);
    paperPreset_ = clampi(preset, 0, 3);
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
    if (pendingStrokeDeltas_.find(key) != pendingStrokeDeltas_.end()) {
        return;
    }
    TileDelta delta;
    delta.layerId = layer.id;
    delta.key = key;
    auto it = layer.tiles.find(key);
    if (it != layer.tiles.end()) {
        delta.hadBefore = true;
        delta.beforePixels = it->second.pixels;
    } else {
        delta.hadBefore = false;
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
    BrushMode mode
) {
    if (alpha <= 0.001f || radius <= 0.1f) return;

    const float pad = radius + 1.0f;
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(cx - pad)), 0, canvasWidth_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(cy - pad)), 0, canvasHeight_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(cx + pad)), 0, canvasWidth_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(cy + pad)), 0, canvasHeight_ - 1);
    if (x1 < x0 || y1 < y0) return;

    const float invR = 1.0f / radius;
    const float radius2 = radius * radius;
    const float innerEdge = clampf(hardness, 0.0f, 0.99f);

    const float srcRf = static_cast<float>(srcR) * (1.0f / 255.0f);
    const float srcGf = static_cast<float>(srcG) * (1.0f / 255.0f);
    const float srcBf = static_cast<float>(srcB) * (1.0f / 255.0f);

    // Precompute linear/KS constants for Kubelka-Munk pigment mixing
    const float srcRLin = srgbToLinear(srcRf);
    const float srcGLin = srgbToLinear(srcGf);
    const float srcBLin = srgbToLinear(srcBf);
    const float srcKSR = reflectanceToKS(srcRLin);
    const float srcKSG = reflectanceToKS(srcGLin);
    const float srcKSB = reflectanceToKS(srcBLin);

    // Update Smudge pickup carryover once per dab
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
                if (mode == BrushMode::Eraser) continue;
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
                    const float dist2 = dx * dx + dy2;
                    if (dist2 > radius2) continue;

                    const float normDist = std::sqrt(dist2) * invR;
                    const float falloff = 1.0f - smoothstep(innerEdge, 1.0f, normDist);
                    const float a = alpha * falloff;
                    if (a <= 0.001f) continue;

                    uint8_t* p = rowPtr + ((px - tileOriginX) * 4);
                    const float invA = 1.0f - a;

                    if (mode == BrushMode::Eraser) {
                        p[0] = floatToByte((static_cast<float>(p[0]) * (1.0f / 255.0f)) * invA);
                        p[1] = floatToByte((static_cast<float>(p[1]) * (1.0f / 255.0f)) * invA);
                        p[2] = floatToByte((static_cast<float>(p[2]) * (1.0f / 255.0f)) * invA);
                        p[3] = floatToByte((static_cast<float>(p[3]) * (1.0f / 255.0f)) * invA);
                    } else if (mode == BrushMode::Smudge) {
                        const float dR = static_cast<float>(p[0]) * (1.0f / 255.0f);
                        const float dG = static_cast<float>(p[1]) * (1.0f / 255.0f);
                        const float dB = static_cast<float>(p[2]) * (1.0f / 255.0f);
                        const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
                        const float blend = a * 0.65f;
                        const float invBlend = 1.0f - blend;
                        p[0] = floatToByte((smudgeR * smudgeA) * blend + dR * invBlend);
                        p[1] = floatToByte((smudgeG * smudgeA) * blend + dG * invBlend);
                        p[2] = floatToByte((smudgeB * smudgeA) * blend + dB * invBlend);
                        p[3] = floatToByte(smudgeA * blend + dA * invBlend);
                    } else if (mode == BrushMode::PigmentKM) {
                        const float dA = static_cast<float>(p[3]) * (1.0f / 255.0f);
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

                            const float mixW = a / (a + dA * invA);
                            const float dstW = 1.0f - mixW;
                            const float mR = linearToSrgb(ksToReflectance(srcKSR * mixW + reflectanceToKS(dstRLin) * dstW));
                            const float mG = linearToSrgb(ksToReflectance(srcKSG * mixW + reflectanceToKS(dstGLin) * dstW));
                            const float mB = linearToSrgb(ksToReflectance(srcKSB * mixW + reflectanceToKS(dstBLin) * dstW));
                            const float outA = a + dA * invA;

                            p[0] = floatToByte(mR * outA);
                            p[1] = floatToByte(mG * outA);
                            p[2] = floatToByte(mB * outA);
                            p[3] = floatToByte(outA);
                        }
                    } else {
                        // Fast source-over on premultiplied RGBA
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
    return beginStrokeEx(
        layerId,
        argb,
        size,
        opacity,
        hardness,
        spacing,
        isEraser ? BrushMode::Eraser : BrushMode::Paint,
        x,
        y,
        pressure,
        tilt,
        0.0f,
        timestampMs
    );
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

    // Close any dangling stroke before starting a new one
    pendingStrokeDeltas_.clear();

    const float p = clampf(pressure > 0.0f ? pressure : 0.5f, 0.02f, 1.0f);
    stroke_ = StrokeState{};
    stroke_.active = true;
    stroke_.layerId = layerId;
    stroke_.argb = argb;
    stroke_.baseSize = clampf(size, 0.5f, 1024.0f);
    stroke_.baseOpacity = clampf(opacity, 0.01f, 1.0f);
    stroke_.hardness = clampf(hardness, 0.0f, 1.0f);
    stroke_.spacing = clampf(spacing, 0.02f, 1.0f);
    stroke_.mode = mode;
    stroke_.isEraser = (mode == BrushMode::Eraser);
    stroke_.lastX = x;
    stroke_.lastY = y;
    stroke_.lastPressure = p;
    stroke_.smoothedPressure = p;
    stroke_.lastTilt = clampf(tilt, 0.0f, 1.0f);
    stroke_.lastAzimuth = azimuth;
    stroke_.lastTimestampMs = timestampMs;

    const uint8_t srcR = static_cast<uint8_t>((argb >> 16) & 0xFFu);
    const uint8_t srcG = static_cast<uint8_t>((argb >> 8) & 0xFFu);
    const uint8_t srcB = static_cast<uint8_t>(argb & 0xFFu);
    const float tiltBoost = 1.0f + stroke_.lastTilt * 0.65f;
    const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * p) * tiltBoost);
    stampDabLocked(*layer, x, y, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, mode);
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

    const float dx = x - stroke_.lastX;
    const float dy = y - stroke_.lastY;
    const float dist = std::hypot(dx, dy);
    if (dist < 0.1f) return 0;

    const float dt = clampf(static_cast<float>(timestampMs - stroke_.lastTimestampMs), 1.0f, 64.0f);
    const float pTarget = clampf(pressure > 0.0f ? pressure : stroke_.smoothedPressure, 0.02f, 1.0f);
    const float pLerp = clampf(1.0f - std::exp(-dt / 10.0f), 0.15f, 0.92f);
    const float nextP = stroke_.smoothedPressure + (pTarget - stroke_.smoothedPressure) * pLerp;
    const float nextTilt = clampf(tilt, 0.0f, 1.0f);

    // Guarantee solid continuous overlap even on rapid S Pen flicks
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
    const float startTilt = stroke_.lastTilt;

    for (int32_t i = 1; i <= steps; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(steps);
        const float px = startX + dx * t;
        const float py = startY + dy * t;
        const float pp = startP + (nextP - startP) * t;
        const float tt = startTilt + (nextTilt - startTilt) * t;
        const float tiltBoost = 1.0f + tt * 0.65f;
        const float radius = std::max(0.35f, stroke_.baseSize * 0.5f * (0.25f + 0.75f * pp) * tiltBoost);
        stampDabLocked(*layer, px, py, radius, stroke_.baseOpacity, stroke_.hardness, srcR, srcG, srcB, stroke_.mode);
    }

    stroke_.lastX = x;
    stroke_.lastY = y;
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

    Layer* layer = findLayerLocked(stroke_.layerId);
    if (layer && !pendingStrokeDeltas_.empty()) {
        UndoEntry entry;
        entry.deltas.reserve(pendingStrokeDeltas_.size());
        for (auto& kv : pendingStrokeDeltas_) {
            TileDelta delta = std::move(kv.second);
            auto it = layer->tiles.find(delta.key);
            if (it != layer->tiles.end()) {
                delta.hadAfter = true;
                delta.afterPixels = it->second.pixels;
            } else {
                delta.hadAfter = false;
            }
            entry.byteSize += delta.beforePixels.size() + delta.afterPixels.size();
            entry.deltas.push_back(std::move(delta));
        }
        commitUndoEntryLocked(std::move(entry));
    }

    pendingStrokeDeltas_.clear();
    stroke_.active = false;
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
            } else {
                u.exists = false;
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

    uint8_t bgR = 247, bgG = 243, bgB = 235;
    paperBaseRgb(paperPreset_, bgR, bgG, bgB);
    for (std::size_t i = 0; i < pixelCount; ++i) {
        outRgba[i * 4 + 0] = bgR;
        outRgba[i * 4 + 1] = bgG;
        outRgba[i * 4 + 2] = bgB;
        outRgba[i * 4 + 3] = 255;
    }

    for (int32_t id : layerOrder_) {
        const Layer* layer = findLayerLocked(id);
        if (!layer || !layer->visible || layer->opacity <= 0.001f) continue;
        const float lOp = layer->opacity;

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
                    const float sA = (static_cast<float>(srcRow[lx * 4 + 3]) * (1.0f / 255.0f)) * lOp;
                    if (sA <= 0.001f) continue;
                    const float invA = 1.0f - sA;
                    const float sR = (static_cast<float>(srcRow[lx * 4 + 0]) * (1.0f / 255.0f)) * lOp;
                    const float sG = (static_cast<float>(srcRow[lx * 4 + 1]) * (1.0f / 255.0f)) * lOp;
                    const float sB = (static_cast<float>(srcRow[lx * 4 + 2]) * (1.0f / 255.0f)) * lOp;
                    dstRow[lx * 4 + 0] = floatToByte(sR + (static_cast<float>(dstRow[lx * 4 + 0]) * (1.0f / 255.0f)) * invA);
                    dstRow[lx * 4 + 1] = floatToByte(sG + (static_cast<float>(dstRow[lx * 4 + 1]) * (1.0f / 255.0f)) * invA);
                    dstRow[lx * 4 + 2] = floatToByte(sB + (static_cast<float>(dstRow[lx * 4 + 2]) * (1.0f / 255.0f)) * invA);
                    dstRow[lx * 4 + 3] = 255;
                }
            }
        }
    }
    return true;
}

} // namespace atelier
