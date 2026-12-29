#include "atelier_abr_codec.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <unordered_map>

namespace atelier {
namespace {

constexpr int32_t kMaxTipDim = 4096;
constexpr int32_t kMaxImportBrushes = 64;
constexpr int32_t kNormalizedMaxDim = 256;

inline float clampUnit(float v, float lo = 0.0f, float hi = 1.0f) noexcept {
    if (!std::isfinite(v)) return lo;
    return std::max(lo, std::min(hi, v));
}

inline uint16_t readU16BE(const uint8_t* p) noexcept {
    return static_cast<uint16_t>((static_cast<uint16_t>(p[0]) << 8) | static_cast<uint16_t>(p[1]));
}

inline uint32_t readU32BE(const uint8_t* p) noexcept {
    return (static_cast<uint32_t>(p[0]) << 24) |
           (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8) |
           static_cast<uint32_t>(p[3]);
}

inline int32_t readI32BE(const uint8_t* p) noexcept {
    return static_cast<int32_t>(readU32BE(p));
}

inline void writeU16BE(std::vector<uint8_t>& out, uint16_t v) {
    out.push_back(static_cast<uint8_t>((v >> 8) & 0xFFu));
    out.push_back(static_cast<uint8_t>(v & 0xFFu));
}

inline void writeU32BE(std::vector<uint8_t>& out, uint32_t v) {
    out.push_back(static_cast<uint8_t>((v >> 24) & 0xFFu));
    out.push_back(static_cast<uint8_t>((v >> 16) & 0xFFu));
    out.push_back(static_cast<uint8_t>((v >> 8) & 0xFFu));
    out.push_back(static_cast<uint8_t>(v & 0xFFu));
}

inline void writeI32BE(std::vector<uint8_t>& out, int32_t v) {
    writeU32BE(out, static_cast<uint32_t>(v));
}

std::string readAscii(const uint8_t* data, std::size_t size, std::size_t offset, std::size_t len) {
    if (offset >= size) return {};
    const std::size_t avail = std::min(len, size - offset);
    std::string s;
    s.reserve(avail);
    for (std::size_t i = 0; i < avail; ++i) {
        s.push_back(static_cast<char>(data[offset + i]));
    }
    return s;
}

std::string cleanBrushTitle(const std::string& raw, const std::string& fallback) {
    std::string out;
    out.reserve(raw.size());
    for (char ch : raw) {
        if (ch == '-' || ch == '_') {
            if (!out.empty() && out.back() != ' ') out.push_back(' ');
        } else if (static_cast<unsigned char>(ch) >= 32 && static_cast<unsigned char>(ch) <= 126) {
            out.push_back(ch);
        }
    }
    // Trim leading/trailing spaces
    while (!out.empty() && out.front() == ' ') out.erase(out.begin());
    while (!out.empty() && out.back() == ' ') out.pop_back();
    if (out.empty()) return fallback;
    // Reject pure hex UUIDs
    bool allHex = out.size() >= 8;
    for (char ch : out) {
        const bool isHex = (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F') || ch == ' ';
        if (!isHex) { allHex = false; break; }
    }
    if (allHex) return fallback;
    if (out.size() > 32) out.resize(32);
    return out;
}

/**
 * Safely decode a single PackBits RLE row into dest[destOffset .. destOffset + expectedLen).
 * Matches src/utils/abrCodec.ts: clips overruns and zero-pads shortfalls without throwing.
 */
void decodePackBitsRow(
    const uint8_t* src,
    std::size_t srcSize,
    std::size_t startOffset,
    std::size_t byteCount,
    std::vector<uint8_t>& dest,
    std::size_t destOffset,
    std::size_t expectedLen
) {
    if (expectedLen == 0 || destOffset >= dest.size()) return;
    const std::size_t outEnd = std::min(dest.size(), destOffset + expectedLen);
    std::size_t outPos = destOffset;
    std::size_t pos = startOffset;
    const std::size_t end = std::min(srcSize, startOffset + byteCount);

    while (pos < end && outPos < outEnd) {
        const int8_t header = static_cast<int8_t>(src[pos++]);
        if (header >= 0) {
            const std::size_t literalCount = static_cast<std::size_t>(header) + 1u;
            const std::size_t availSrc = end - pos;
            const std::size_t availDest = outEnd - outPos;
            const std::size_t copyCount = std::min(literalCount, std::min(availSrc, availDest));
            if (copyCount > 0) {
                std::memcpy(dest.data() + outPos, src + pos, copyCount);
                outPos += copyCount;
                pos += copyCount;
            }
            if (literalCount > availDest) break;
        } else if (header != -128) {
            const std::size_t repeatCount = static_cast<std::size_t>(1 - static_cast<int32_t>(header));
            if (pos >= end) break;
            const uint8_t value = src[pos++];
            const std::size_t writeCount = std::min(repeatCount, outEnd - outPos);
            if (writeCount > 0) {
                std::memset(dest.data() + outPos, value, writeCount);
                outPos += writeCount;
            }
        }
    }

    if (outPos < outEnd) {
        std::memset(dest.data() + outPos, 0, outEnd - outPos);
    }
}

void encodePackBitsRow(const uint8_t* row, std::size_t len, std::vector<uint8_t>& out) {
    std::size_t i = 0;
    while (i < len) {
        std::size_t runLen = 1;
        while (i + runLen < len && runLen < 128 && row[i + runLen] == row[i]) {
            ++runLen;
        }
        if (runLen >= 3) {
            out.push_back(static_cast<uint8_t>((257u - runLen) & 0xFFu));
            out.push_back(row[i]);
            i += runLen;
        } else {
            const std::size_t litStart = i;
            std::size_t litLen = 0;
            while (i < len && litLen < 128) {
                if (i + 2 < len && row[i] == row[i + 1] && row[i] == row[i + 2]) break;
                ++i;
                ++litLen;
            }
            if (litLen > 0) {
                out.push_back(static_cast<uint8_t>((litLen - 1u) & 0xFFu));
                out.insert(out.end(), row + litStart, row + litStart + litLen);
            }
        }
    }
}

struct SampledBitmap {
    int32_t width = 0;
    int32_t height = 0;
    std::vector<uint8_t> alpha;
};

bool decodeSampledBitmapAt(
    const uint8_t* data,
    std::size_t size,
    std::size_t headerOffset,
    std::size_t blockEnd,
    SampledBitmap& outBmp
) {
    if (headerOffset + 19 > blockEnd || headerOffset + 19 > size) return false;
    const int32_t top = readI32BE(data + headerOffset);
    const int32_t left = readI32BE(data + headerOffset + 4);
    const int32_t bottom = readI32BE(data + headerOffset + 8);
    const int32_t right = readI32BE(data + headerOffset + 12);
    const uint16_t depth = readU16BE(data + headerOffset + 16);
    const uint8_t compression = data[headerOffset + 18];

    const int32_t width = right - left;
    const int32_t height = bottom - top;
    if (width <= 0 || height <= 0 || width > kMaxTipDim || height > kMaxTipDim) return false;
    if (depth != 8 && depth != 16) return false;
    if (compression != 0 && compression != 1) return false;

    const std::size_t bytesPerPixel = (depth == 16) ? 2u : 1u;
    const std::size_t rowBytes = static_cast<std::size_t>(width) * bytesPerPixel;
    const std::size_t totalRawBytes = rowBytes * static_cast<std::size_t>(height);
    if (totalRawBytes > 64u * 1024u * 1024u) return false;

    std::size_t pos = headerOffset + 19;
    const std::size_t safeEnd = std::min(size, blockEnd);
    std::vector<uint8_t> rawRows(totalRawBytes, 0);

    if (compression == 0) {
        if (pos >= safeEnd || (safeEnd - pos) < rowBytes) return false;
        const std::size_t copyLen = std::min(totalRawBytes, safeEnd - pos);
        std::memcpy(rawRows.data(), data + pos, copyLen);
    } else {
        const std::size_t countTableBytes = static_cast<std::size_t>(height) * 2u;
        if (pos + countTableBytes > safeEnd) return false;
        std::vector<uint16_t> rowCounts(static_cast<std::size_t>(height), 0);
        for (int32_t y = 0; y < height; ++y) {
            rowCounts[static_cast<std::size_t>(y)] = readU16BE(data + pos);
            pos += 2;
        }
        for (int32_t y = 0; y < height; ++y) {
            const std::size_t declared = rowCounts[static_cast<std::size_t>(y)];
            if (pos >= safeEnd) break;
            const std::size_t clamped = std::min(declared, safeEnd - pos);
            decodePackBitsRow(
                data, size, pos, clamped, rawRows,
                static_cast<std::size_t>(y) * rowBytes, rowBytes
            );
            pos += declared;
        }
    }

    const std::size_t pixelCount = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
    std::vector<uint8_t> alpha(pixelCount, 0);
    uint8_t maxAlpha = 0;
    if (depth == 8) {
        std::memcpy(alpha.data(), rawRows.data(), pixelCount);
        for (uint8_t a : alpha) {
            if (a > maxAlpha) maxAlpha = a;
        }
    } else {
        for (std::size_t i = 0; i < pixelCount; ++i) {
            const uint8_t a = rawRows[i * 2u];
            alpha[i] = a;
            if (a > maxAlpha) maxAlpha = a;
        }
    }
    if (maxAlpha < 4) return false;

    // Normalize oversized tips to max 256x256 with bilinear resampling for fast real-time stamping
    if (width <= kNormalizedMaxDim && height <= kNormalizedMaxDim) {
        outBmp.width = width;
        outBmp.height = height;
        outBmp.alpha = std::move(alpha);
        return true;
    }

    const float scale = std::min(
        static_cast<float>(kNormalizedMaxDim) / static_cast<float>(width),
        static_cast<float>(kNormalizedMaxDim) / static_cast<float>(height)
    );
    const int32_t outW = std::max(8, static_cast<int32_t>(std::lround(width * scale)));
    const int32_t outH = std::max(8, static_cast<int32_t>(std::lround(height * scale)));
    std::vector<uint8_t> resized(static_cast<std::size_t>(outW) * static_cast<std::size_t>(outH), 0);

    for (int32_t y = 0; y < outH; ++y) {
        const float sy = (static_cast<float>(y) + 0.5f) / scale - 0.5f;
        const int32_t y0 = std::max(0, std::min(height - 1, static_cast<int32_t>(std::floor(sy))));
        const int32_t y1 = std::min(height - 1, y0 + 1);
        const float fy = clampUnit(sy - static_cast<float>(y0));
        for (int32_t x = 0; x < outW; ++x) {
            const float sx = (static_cast<float>(x) + 0.5f) / scale - 0.5f;
            const int32_t x0 = std::max(0, std::min(width - 1, static_cast<int32_t>(std::floor(sx))));
            const int32_t x1 = std::min(width - 1, x0 + 1);
            const float fx = clampUnit(sx - static_cast<float>(x0));
            const float a00 = static_cast<float>(alpha[static_cast<std::size_t>(y0) * width + x0]);
            const float a10 = static_cast<float>(alpha[static_cast<std::size_t>(y0) * width + x1]);
            const float a01 = static_cast<float>(alpha[static_cast<std::size_t>(y1) * width + x0]);
            const float a11 = static_cast<float>(alpha[static_cast<std::size_t>(y1) * width + x1]);
            const float v = (a00 * (1.0f - fx) + a10 * fx) * (1.0f - fy) +
                            (a01 * (1.0f - fx) + a11 * fx) * fy;
            resized[static_cast<std::size_t>(y) * outW + x] =
                static_cast<uint8_t>(std::max(0, std::min(255, static_cast<int32_t>(std::lround(v)))));
        }
    }

    outBmp.width = outW;
    outBmp.height = outH;
    outBmp.alpha = std::move(resized);
    return true;
}

std::vector<std::string> scanDescriptorBrushNames(
    const uint8_t* data,
    std::size_t size,
    std::size_t secStart,
    std::size_t secEnd
) {
    std::vector<std::string> names;
    const std::size_t safeEnd = std::min(size, secEnd);
    for (std::size_t k = secStart; k + 12 < safeEnd; ++k) {
        if (data[k] == 'N' && data[k + 1] == 'm' && data[k + 2] == ' ' && data[k + 3] == ' ' &&
            data[k + 4] == 'T' && data[k + 5] == 'E' && data[k + 6] == 'X' && data[k + 7] == 'T') {
            const uint32_t strLen = readU32BE(data + k + 8);
            if (strLen > 0 && strLen < 80 && k + 12 + static_cast<std::size_t>(strLen) * 2u <= safeEnd) {
                std::string nm;
                nm.reserve(strLen);
                for (uint32_t c = 0; c < strLen; ++c) {
                    const uint16_t code = readU16BE(data + k + 12 + static_cast<std::size_t>(c) * 2u);
                    if (code >= 32 && code < 127) nm.push_back(static_cast<char>(code));
                }
                while (!nm.empty() && nm.front() == ' ') nm.erase(nm.begin());
                while (!nm.empty() && nm.back() == ' ') nm.pop_back();
                if (!nm.empty()) {
                    if (nm.size() > 32) nm.resize(32);
                    names.push_back(nm);
                }
            }
        }
    }
    return names;
}

} // namespace

bool decodeAbrBytes(
    const uint8_t* data,
    std::size_t size,
    const std::string& fallbackPackName,
    DecodedAbrPack& outPack
) {
    outPack = DecodedAbrPack{};
    if (!data || size < 8) return false;

    const uint16_t version = readU16BE(data);
    const uint16_t subOrCount = readU16BE(data + 2);
    outPack.version = static_cast<int32_t>(version);
    outPack.subversion = static_cast<int32_t>(subOrCount);

    const std::string packName = fallbackPackName.empty() ? "ABR Brush" : fallbackPackName;

    if (version == 1 || version == 2) {
        std::size_t pos = 4;
        const uint16_t count = subOrCount;
        for (uint16_t i = 0; i < count && pos + 6 <= size; ++i) {
            const uint16_t brushType = readU16BE(data + pos);
            pos += 2;
            const uint32_t brushSize = readU32BE(data + pos);
            pos += 4;
            if (brushSize == 0 || pos + brushSize > size) break;
            const std::size_t nextPos = pos + brushSize;

            if (brushType == 2 && brushSize > 32) {
                std::size_t p = pos + 4; // skip misc
                const uint16_t spacingPct = (p + 2 <= nextPos) ? readU16BE(data + p) : 16u;
                p += 2;

                std::string name = packName + " " + std::to_string(outPack.brushes.size() + 1);
                if (version == 2 && p + 4 <= nextPos) {
                    const uint32_t nameLen = readU32BE(data + p);
                    p += 4;
                    std::string decodedName;
                    for (uint32_t c = 0; c < nameLen && p + 2 <= nextPos; ++c) {
                        const uint16_t code = readU16BE(data + p);
                        p += 2;
                        if (code >= 32 && code < 127) decodedName.push_back(static_cast<char>(code));
                    }
                    if (!decodedName.empty()) name = cleanBrushTitle(decodedName, name);
                }
                p += 1; // antialias
                p += 8; // 16-bit bounds (top, left, bottom, right)

                SampledBitmap bmp;
                if (decodeSampledBitmapAt(data, size, p, nextPos, bmp)) {
                    DecodedAbrTip tip;
                    tip.name = name;
                    tip.width = bmp.width;
                    tip.height = bmp.height;
                    tip.spacing = (spacingPct > 0 && spacingPct <= 500)
                        ? clampUnit(static_cast<float>(spacingPct) * 0.01f, 0.06f, 1.0f)
                        : 0.16f;
                    tip.alpha = std::move(bmp.alpha);
                    outPack.brushes.push_back(std::move(tip));
                }
            }
            pos = nextPos;
            if (static_cast<int32_t>(outPack.brushes.size()) >= kMaxImportBrushes) break;
        }
    } else if (version >= 6) {
        const uint16_t subversion = subOrCount;
        std::vector<std::string> descNames;

        // First pass: scan `8BIMdesc` sections for brush titles
        std::size_t scanPos = 4;
        while (scanPos + 12 <= size) {
            if (data[scanPos] != '8' || data[scanPos + 1] != 'B' ||
                data[scanPos + 2] != 'I' || data[scanPos + 3] != 'M') {
                ++scanPos;
                continue;
            }
            const std::string tag = readAscii(data, size, scanPos + 4, 4);
            const uint32_t secLen = readU32BE(data + scanPos + 8);
            const std::size_t secStart = scanPos + 12;
            const std::size_t secEnd = std::min(size, secStart + static_cast<std::size_t>(secLen));
            if (tag == "desc") {
                auto found = scanDescriptorBrushNames(data, size, secStart, secEnd);
                descNames.insert(descNames.end(), found.begin(), found.end());
            }
            const std::size_t pad = (secLen % 4 == 0) ? 0u : (4u - (secLen % 4u));
            scanPos = secEnd + pad;
        }

        // Second pass: decode `8BIMsamp` sampled brush tip bitmaps
        std::size_t pos = 4;
        while (pos + 12 <= size && static_cast<int32_t>(outPack.brushes.size()) < kMaxImportBrushes) {
            if (data[pos] != '8' || data[pos + 1] != 'B' ||
                data[pos + 2] != 'I' || data[pos + 3] != 'M') {
                ++pos;
                continue;
            }
            const std::string tag = readAscii(data, size, pos + 4, 4);
            const uint32_t secLen = readU32BE(data + pos + 8);
            const std::size_t secStart = pos + 12;
            const std::size_t secEnd = std::min(size, secStart + static_cast<std::size_t>(secLen));

            if (tag == "samp") {
                std::size_t entryPos = secStart;
                while (entryPos + 8 < secEnd && static_cast<int32_t>(outPack.brushes.size()) < kMaxImportBrushes) {
                    const uint32_t entryLen = readU32BE(data + entryPos);
                    entryPos += 4;
                    if (entryLen <= 4 || entryPos + entryLen > secEnd + 4) break;
                    const std::size_t entryEnd = std::min(secEnd, entryPos + static_cast<std::size_t>(entryLen));

                    const uint8_t idLen = data[entryPos];
                    const std::string idStr = readAscii(data, size, entryPos + 1, idLen);
                    const std::size_t afterId = entryPos + 1u + static_cast<std::size_t>(idLen);

                    const std::size_t offsetsV61[3] = {afterId + 10, afterId + 264, afterId + 47};
                    const std::size_t offsetsV62[5] = {afterId + 264, afterId + 10, afterId + 263, afterId + 265, afterId + 47};
                    const std::size_t* candPtr = (subversion == 1) ? offsetsV61 : offsetsV62;
                    const std::size_t candCount = (subversion == 1) ? 3u : 5u;

                    SampledBitmap bmp;
                    bool ok = false;
                    for (std::size_t c = 0; c < candCount; ++c) {
                        if (decodeSampledBitmapAt(data, size, candPtr[c], entryEnd, bmp)) {
                            ok = true;
                            break;
                        }
                    }

                    if (ok) {
                        const std::size_t idx = outPack.brushes.size();
                        const std::string fallback = packName + " " + std::to_string(idx + 1);
                        const std::string title = (idx < descNames.size() && !descNames[idx].empty())
                            ? descNames[idx]
                            : cleanBrushTitle(idStr, fallback);
                        DecodedAbrTip tip;
                        tip.name = title;
                        tip.width = bmp.width;
                        tip.height = bmp.height;
                        tip.alpha = std::move(bmp.alpha);
                        outPack.brushes.push_back(std::move(tip));
                    }

                    const std::size_t pad = (entryLen % 4 == 0) ? 0u : (4u - (entryLen % 4u));
                    entryPos += static_cast<std::size_t>(entryLen) + pad;
                }
            }

            const std::size_t pad = (secLen % 4 == 0) ? 0u : (4u - (secLen % 4u));
            pos = secEnd + pad;
        }
    } else {
        return false;
    }

    return !outPack.brushes.empty();
}

std::vector<uint8_t> encodeAbrV62Bytes(const std::vector<DecodedAbrTip>& tips) {
    std::vector<uint8_t> sampBody;
    for (std::size_t i = 0; i < tips.size(); ++i) {
        const auto& tip = tips[i];
        if (tip.width <= 0 || tip.height <= 0) continue;
        if (tip.alpha.size() < static_cast<std::size_t>(tip.width) * static_cast<std::size_t>(tip.height)) continue;

        std::vector<uint8_t> entry;
        std::string id = "atelier-" + std::to_string(i + 1) + "-" + tip.name;
        if (id.size() > 60) id.resize(60);
        entry.push_back(static_cast<uint8_t>(id.size()));
        entry.insert(entry.end(), id.begin(), id.end());
        // v6.2 264-byte reserved header padding before sampled bitmap
        entry.insert(entry.end(), 264, 0u);
        writeI32BE(entry, 0);
        writeI32BE(entry, 0);
        writeI32BE(entry, tip.height);
        writeI32BE(entry, tip.width);
        writeU16BE(entry, 8); // 8-bit alpha depth
        entry.push_back(1);   // PackBits RLE compression

        std::vector<std::vector<uint8_t>> rows(static_cast<std::size_t>(tip.height));
        for (int32_t y = 0; y < tip.height; ++y) {
            encodePackBitsRow(
                tip.alpha.data() + static_cast<std::size_t>(y) * tip.width,
                static_cast<std::size_t>(tip.width),
                rows[static_cast<std::size_t>(y)]
            );
            writeU16BE(entry, static_cast<uint16_t>(rows[static_cast<std::size_t>(y)].size()));
        }
        for (const auto& r : rows) {
            entry.insert(entry.end(), r.begin(), r.end());
        }

        writeU32BE(sampBody, static_cast<uint32_t>(entry.size()));
        sampBody.insert(sampBody.end(), entry.begin(), entry.end());
        while (entry.size() % 4 != 0) {
            sampBody.push_back(0u);
            entry.push_back(0u);
        }
    }

    std::vector<uint8_t> out;
    out.reserve(16 + sampBody.size());
    writeU16BE(out, 6); // ABR v6.2
    writeU16BE(out, 2);
    out.insert(out.end(), {'8', 'B', 'I', 'M', 's', 'a', 'm', 'p'});
    writeU32BE(out, static_cast<uint32_t>(sampBody.size()));
    out.insert(out.end(), sampBody.begin(), sampBody.end());
    while (out.size() % 4 != 0) out.push_back(0u);
    return out;
}

} // namespace atelier
