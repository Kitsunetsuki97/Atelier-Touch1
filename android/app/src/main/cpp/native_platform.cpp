#include "native_platform.h"

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <cstring>
#include <dirent.h>
#include <fcntl.h>
#include <sstream>
#include <sys/stat.h>
#include <unistd.h>

namespace atelier {

namespace {

inline int base64Value(unsigned char c) noexcept {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return (c - 'a') + 26;
    if (c >= '0' && c <= '9') return (c - '0') + 52;
    if (c == '+' || c == '-') return 62;
    if (c == '/' || c == '_') return 63;
    return -1;
}

bool ensureDirectories(const std::string& dirPath) {
    if (dirPath.empty()) return false;
    std::string current;
    current.reserve(dirPath.size());

    for (std::size_t i = 0; i < dirPath.size(); ++i) {
        const char ch = dirPath[i];
        current.push_back(ch);
        if (ch == '/' || i + 1 == dirPath.size()) {
            if (current.size() == 1 && current[0] == '/') continue;
            struct stat st{};
            if (::stat(current.c_str(), &st) != 0) {
                if (::mkdir(current.c_str(), 0755) != 0 && errno != EEXIST) {
                    return false;
                }
            } else if (!S_ISDIR(st.st_mode)) {
                return false;
            }
        }
    }
    return true;
}

std::string parentDirectory(const std::string& fullPath) {
    const std::size_t pos = fullPath.find_last_of('/');
    if (pos == std::string::npos || pos == 0) return "";
    return fullPath.substr(0, pos);
}

bool endsWithIgnoreCase(const std::string& value, const std::string& suffix) {
    if (suffix.size() > value.size()) return false;
    const std::size_t offset = value.size() - suffix.size();
    for (std::size_t i = 0; i < suffix.size(); ++i) {
        const unsigned char a = static_cast<unsigned char>(value[offset + i]);
        const unsigned char b = static_cast<unsigned char>(suffix[i]);
        if (std::tolower(a) != std::tolower(b)) return false;
    }
    return true;
}

} // namespace

std::string sanitizeExportFileName(const std::string& rawName, const std::string& defaultExt) {
    std::string normalized = rawName;
    std::replace(normalized.begin(), normalized.end(), '\\', '/');
    const std::size_t slash = normalized.find_last_of('/');
    std::string leaf = slash == std::string::npos ? normalized : normalized.substr(slash + 1);

    // Strip any path traversal tokens
    std::size_t pos = 0;
    while ((pos = leaf.find("..", pos)) != std::string::npos) {
        leaf.erase(pos, 2);
    }

    std::string cleaned;
    cleaned.reserve(std::min<std::size_t>(120, leaf.size()));
    for (unsigned char c : leaf) {
        if (cleaned.size() >= 120) break;
        const bool safe =
            (c >= 'a' && c <= 'z') ||
            (c >= 'A' && c <= 'Z') ||
            (c >= '0' && c <= '9') ||
            c == '.' || c == '_' || c == '-';
        cleaned.push_back(safe ? static_cast<char>(c) : '_');
    }

    while (!cleaned.empty() && cleaned.front() == '.') {
        cleaned.erase(cleaned.begin());
    }
    if (cleaned.empty()) {
        cleaned = "artwork";
    }
    if (!defaultExt.empty() && !endsWithIgnoreCase(cleaned, defaultExt)) {
        cleaned += defaultExt;
    }
    return cleaned;
}

bool decodeBase64(const std::string& input, std::vector<uint8_t>& outBytes) {
    outBytes.clear();
    std::size_t start = 0;
    const std::size_t comma = input.find(',');
    if (comma != std::string::npos && comma < 128) {
        start = comma + 1;
    }

    const std::size_t len = input.size() - start;
    outBytes.reserve((len * 3) / 4 + 4);

    uint32_t acc = 0;
    int bits = -8;
    for (std::size_t i = start; i < input.size(); ++i) {
        const unsigned char c = static_cast<unsigned char>(input[i]);
        if (c == '=') break;
        if (std::isspace(c)) continue;
        const int val = base64Value(c);
        if (val < 0) {
            outBytes.clear();
            return false;
        }
        acc = (acc << 6) | static_cast<uint32_t>(val);
        bits += 6;
        if (bits >= 0) {
            outBytes.push_back(static_cast<uint8_t>((acc >> bits) & 0xFFu));
            bits -= 8;
        }
    }
    return true;
}

bool writeFileAtomic(const std::string& fullPath, const std::vector<uint8_t>& bytes, std::string& outError) {
    outError.clear();
    if (fullPath.empty()) {
        outError = "Empty output path";
        return false;
    }
    const std::string dir = parentDirectory(fullPath);
    if (!dir.empty() && !ensureDirectories(dir)) {
        outError = "Failed to create directory: " + dir;
        return false;
    }

    const std::string tmpPath = fullPath + ".tmp";
    const int fd = ::open(tmpPath.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) {
        outError = std::strerror(errno);
        return false;
    }

    std::size_t written = 0;
    while (written < bytes.size()) {
        const ssize_t n = ::write(fd, bytes.data() + written, bytes.size() - written);
        if (n < 0) {
            if (errno == EINTR) continue;
            outError = std::strerror(errno);
            ::close(fd);
            ::unlink(tmpPath.c_str());
            return false;
        }
        written += static_cast<std::size_t>(n);
    }

    if (::fsync(fd) != 0) {
        outError = std::strerror(errno);
        ::close(fd);
        ::unlink(tmpPath.c_str());
        return false;
    }
    if (::close(fd) != 0) {
        outError = std::strerror(errno);
        ::unlink(tmpPath.c_str());
        return false;
    }
    if (::rename(tmpPath.c_str(), fullPath.c_str()) != 0) {
        outError = std::strerror(errno);
        ::unlink(tmpPath.c_str());
        return false;
    }
    return true;
}

std::string jsonEscape(const std::string& input) {
    std::string out;
    out.reserve(input.size() + 8);
    for (unsigned char c : input) {
        switch (c) {
            case '\"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[7];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    return out;
}

std::string encodeBase64(const std::vector<uint8_t>& bytes) {
    static constexpr char kTable[] =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    out.reserve(((bytes.size() + 2) / 3) * 4);

    std::size_t i = 0;
    while (i + 2 < bytes.size()) {
        const uint32_t triple =
            (static_cast<uint32_t>(bytes[i]) << 16) |
            (static_cast<uint32_t>(bytes[i + 1]) << 8) |
            static_cast<uint32_t>(bytes[i + 2]);
        out.push_back(kTable[(triple >> 18) & 0x3Fu]);
        out.push_back(kTable[(triple >> 12) & 0x3Fu]);
        out.push_back(kTable[(triple >> 6) & 0x3Fu]);
        out.push_back(kTable[triple & 0x3Fu]);
        i += 3;
    }

    const std::size_t rem = bytes.size() - i;
    if (rem == 1) {
        const uint32_t triple = static_cast<uint32_t>(bytes[i]) << 16;
        out.push_back(kTable[(triple >> 18) & 0x3Fu]);
        out.push_back(kTable[(triple >> 12) & 0x3Fu]);
        out.push_back('=');
        out.push_back('=');
    } else if (rem == 2) {
        const uint32_t triple =
            (static_cast<uint32_t>(bytes[i]) << 16) |
            (static_cast<uint32_t>(bytes[i + 1]) << 8);
        out.push_back(kTable[(triple >> 18) & 0x3Fu]);
        out.push_back(kTable[(triple >> 12) & 0x3Fu]);
        out.push_back(kTable[(triple >> 6) & 0x3Fu]);
        out.push_back('=');
    }
    return out;
}

bool ensureDirectory(const std::string& dirPath) {
    return ensureDirectories(dirPath);
}

std::string listDirectoryJson(const std::string& dirPath) {
    DIR* dir = ::opendir(dirPath.c_str());
    if (!dir) return "[]";

    std::ostringstream oss;
    oss << "[";
    bool first = true;
    while (struct dirent* entry = ::readdir(dir)) {
        const char* name = entry->d_name;
        if (!name || name[0] == '\0' || std::strcmp(name, ".") == 0 || std::strcmp(name, "..") == 0) {
            continue;
        }
        std::string fullPath = dirPath;
        if (!fullPath.empty() && fullPath.back() != '/') fullPath.push_back('/');
        fullPath += name;

        struct stat st{};
        if (::stat(fullPath.c_str(), &st) != 0 || !S_ISREG(st.st_mode)) {
            continue;
        }
        if (!first) oss << ",";
        first = false;
        const int64_t mtimeMs = static_cast<int64_t>(st.st_mtime) * 1000LL;
        oss << "{\"name\":\"" << jsonEscape(name) << "\""
            << ",\"size\":" << static_cast<int64_t>(st.st_size)
            << ",\"mtime\":" << mtimeMs << "}";
    }
    ::closedir(dir);
    oss << "]";
    return oss.str();
}

bool readFileBase64(const std::string& fullPath, std::size_t maxBytes, std::string& outBase64) {
    outBase64.clear();
    struct stat st{};
    if (::stat(fullPath.c_str(), &st) != 0 || !S_ISREG(st.st_mode)) {
        return false;
    }
    if (st.st_size < 0 || static_cast<std::size_t>(st.st_size) > maxBytes) {
        return false;
    }

    const int fd = ::open(fullPath.c_str(), O_RDONLY);
    if (fd < 0) return false;

    const std::size_t total = static_cast<std::size_t>(st.st_size);
    std::vector<uint8_t> buf(total);
    std::size_t offset = 0;
    while (offset < total) {
        const ssize_t n = ::read(fd, buf.data() + offset, total - offset);
        if (n < 0) {
            if (errno == EINTR) continue;
            ::close(fd);
            return false;
        }
        if (n == 0) break;
        offset += static_cast<std::size_t>(n);
    }
    ::close(fd);
    buf.resize(offset);
    outBase64 = encodeBase64(buf);
    return true;
}

std::string buildEngineInfoJson(const char* abi, int32_t tileSize) {
    std::ostringstream oss;
    oss << "{\"available\":true"
        << ",\"runtime\":\"cpp-ndk\""
        << ",\"engine\":\"atelier_native\""
        << ",\"cppStandard\":\"C++20\""
        << ",\"abi\":\"" << (abi ? abi : "unknown") << "\""
        << ",\"tileSize\":" << tileSize
        << "}";
    return oss.str();
}

} // namespace atelier
