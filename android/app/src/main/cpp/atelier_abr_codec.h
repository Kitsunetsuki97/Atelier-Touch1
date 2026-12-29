#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace atelier {

struct DecodedAbrTip {
    std::string name;
    int32_t width = 0;
    int32_t height = 0;
    float diameter = 44.0f;
    float spacing = 0.16f;
    float hardness = 0.90f;
    float angleDeg = 0.0f;
    float roundness = 1.0f;
    std::vector<uint8_t> alpha; // width * height, 8-bit alpha mask (max 256x256)
};

struct DecodedAbrPack {
    int32_t version = 0;
    int32_t subversion = 0;
    std::vector<DecodedAbrTip> brushes;
};

/**
 * Hardened binary Adobe Photoshop `.abr` decoder (ported from src/utils/abrCodec.ts).
 * Supports v1, v2, and modern v6.1 / v6.2 / v10 (`8BIMsamp` + `8BIMdesc`) with
 * raw and PackBits RLE 8-bit & 16-bit sampled tip planes.
 */
bool decodeAbrBytes(
    const uint8_t* data,
    std::size_t size,
    const std::string& fallbackPackName,
    DecodedAbrPack& outPack
);

/**
 * Encode one or more 8-bit alpha brush tips into a standard Photoshop `.abr` v6.2 binary pack.
 */
std::vector<uint8_t> encodeAbrV62Bytes(const std::vector<DecodedAbrTip>& tips);

} // namespace atelier
