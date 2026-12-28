#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace atelier {

/**
 * Sanitizes an export file name by stripping directories, traversal tokens,
 * and unsafe filesystem characters while preserving or appending an extension.
 */
std::string sanitizeExportFileName(const std::string& rawName, const std::string& defaultExt = ".png");

/**
 * Decodes a raw or data-URL-prefixed base64 string directly in C++ (zero JVM churn).
 */
bool decodeBase64(const std::string& input, std::vector<uint8_t>& outBytes);

/**
 * Encodes binary bytes into standard base64 directly in C++.
 */
std::string encodeBase64(const std::vector<uint8_t>& bytes);

/**
 * Atomically creates parent directories and writes bytes to disk using POSIX
 * open/write/fsync/close/rename so exported artwork is never partially written.
 */
bool writeFileAtomic(const std::string& fullPath, const std::vector<uint8_t>& bytes, std::string& outError);

/**
 * Creates a directory path recursively (equivalent to mkdir -p).
 */
bool ensureDirectory(const std::string& dirPath);

/**
 * Lists regular files inside `dirPath` as a JSON array of { name, size, mtime }.
 */
std::string listDirectoryJson(const std::string& dirPath);

/**
 * Reads a file (capped at maxBytes) and returns its contents encoded as base64.
 */
bool readFileBase64(const std::string& fullPath, std::size_t maxBytes, std::string& outBase64);

/**
 * Returns the platform/engine capability JSON consumed by the TypeScript bridge.
 */
std::string buildEngineInfoJson(const char* abi, int32_t tileSize);

} // namespace atelier
