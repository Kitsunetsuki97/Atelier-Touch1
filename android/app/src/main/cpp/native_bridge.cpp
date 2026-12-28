#include <jni.h>
#include <android/log.h>

#include <cstdint>
#include <string>
#include <vector>

#include "atelier_engine.h"
#include "native_platform.h"

#define LOG_TAG "AtelierNative"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

atelier::AtelierEngine* fromHandle(jlong handle) noexcept {
    return reinterpret_cast<atelier::AtelierEngine*>(handle);
}

const char* currentAbi() noexcept {
#if defined(__aarch64__)
    return "arm64-v8a";
#elif defined(__arm__)
    return "armeabi-v7a";
#elif defined(__x86_64__)
    return "x86_64";
#elif defined(__i386__)
    return "x86";
#else
    return "unknown";
#endif
}

std::string jstringToUtf8(JNIEnv* env, jstring str) {
    if (!str) return "";
    const char* chars = env->GetStringUTFChars(str, nullptr);
    if (!chars) return "";
    std::string out(chars);
    env->ReleaseStringUTFChars(str, chars);
    return out;
}

} // namespace

extern "C" {

JNIEXPORT jlong JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeCreateEngine(JNIEnv*, jclass) {
    auto* engine = new atelier::AtelierEngine();
    LOGI("Initialized AtelierEngine (C++20 NDK, ABI=%s, tile=%d)", currentAbi(), atelier::kTileSize);
    return reinterpret_cast<jlong>(engine);
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeDestroyEngine(JNIEnv*, jclass, jlong handle) {
    delete fromHandle(handle);
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeGetAbi(JNIEnv* env, jclass) {
    return env->NewStringUTF(currentAbi());
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeGetTileSize(JNIEnv*, jclass) {
    return atelier::kTileSize;
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeGetEngineInfoJson(JNIEnv* env, jclass) {
    const std::string json = atelier::buildEngineInfoJson(currentAbi(), atelier::kTileSize);
    return env->NewStringUTF(json.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeSanitizeFileName(
    JNIEnv* env,
    jclass,
    jstring rawName,
    jstring defaultExt
) {
    const std::string name = atelier::sanitizeExportFileName(
        jstringToUtf8(env, rawName),
        jstringToUtf8(env, defaultExt)
    );
    return env->NewStringUTF(name.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeSaveBase64File(
    JNIEnv* env,
    jclass,
    jstring dirPath,
    jstring rawFileName,
    jstring base64Data,
    jstring defaultExt
) {
    const std::string dir = jstringToUtf8(env, dirPath);
    const std::string safeName = atelier::sanitizeExportFileName(
        jstringToUtf8(env, rawFileName),
        jstringToUtf8(env, defaultExt)
    );
    const std::string b64 = jstringToUtf8(env, base64Data);

    std::vector<uint8_t> decoded;
    if (!atelier::decodeBase64(b64, decoded)) {
        LOGE("Invalid base64 payload for %s", safeName.c_str());
        return env->NewStringUTF("");
    }

    std::string fullPath = dir;
    if (!fullPath.empty() && fullPath.back() != '/') {
        fullPath.push_back('/');
    }
    fullPath += safeName;

    std::string err;
    if (!atelier::writeFileAtomic(fullPath, decoded, err)) {
        LOGE("Failed writing %s: %s", fullPath.c_str(), err.c_str());
        return env->NewStringUTF("");
    }
    return env->NewStringUTF(fullPath.c_str());
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeEnsureDirectory(
    JNIEnv* env,
    jclass,
    jstring dirPath
) {
    return atelier::ensureDirectory(jstringToUtf8(env, dirPath)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeListDirectoryJson(
    JNIEnv* env,
    jclass,
    jstring dirPath
) {
    const std::string json = atelier::listDirectoryJson(jstringToUtf8(env, dirPath));
    return env->NewStringUTF(json.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeReadFileBase64(
    JNIEnv* env,
    jclass,
    jstring fullPath,
    jlong maxBytes
) {
    std::string encoded;
    if (!atelier::readFileBase64(
            jstringToUtf8(env, fullPath),
            maxBytes > 0 ? static_cast<std::size_t>(maxBytes) : 40u * 1024u * 1024u,
            encoded
        )) {
        return env->NewStringUTF("");
    }
    return env->NewStringUTF(encoded.c_str());
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeInitCanvas(
    JNIEnv*,
    jclass,
    jlong handle,
    jint width,
    jint height
) {
    if (auto* engine = fromHandle(handle)) {
        engine->initCanvas(width, height);
    }
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeCreateLayer(JNIEnv*, jclass, jlong handle) {
    if (auto* engine = fromHandle(handle)) {
        return engine->createLayer();
    }
    return 0;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeDestroyLayer(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    if (auto* engine = fromHandle(handle)) {
        return engine->destroyLayer(layerId) ? JNI_TRUE : JNI_FALSE;
    }
    return JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeClearLayer(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    if (auto* engine = fromHandle(handle)) {
        return engine->clearLayer(layerId) ? JNI_TRUE : JNI_FALSE;
    }
    return JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeBeginStroke(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId,
    jint argb,
    jfloat size,
    jfloat opacity,
    jfloat hardness,
    jfloat spacing,
    jboolean isEraser,
    jfloat x,
    jfloat y,
    jfloat pressure,
    jfloat tilt,
    jdouble timestampMs
) {
    if (auto* engine = fromHandle(handle)) {
        return engine->beginStroke(
                   layerId,
                   static_cast<uint32_t>(argb),
                   size,
                   opacity,
                   hardness,
                   spacing,
                   isEraser == JNI_TRUE,
                   x,
                   y,
                   pressure,
                   tilt,
                   timestampMs
               )
                   ? JNI_TRUE
                   : JNI_FALSE;
    }
    return JNI_FALSE;
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeMoveStroke(
    JNIEnv*,
    jclass,
    jlong handle,
    jfloat x,
    jfloat y,
    jfloat pressure,
    jfloat tilt,
    jdouble timestampMs
) {
    if (auto* engine = fromHandle(handle)) {
        return engine->moveStroke(x, y, pressure, tilt, timestampMs);
    }
    return 0;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeEndStroke(JNIEnv*, jclass, jlong handle) {
    if (auto* engine = fromHandle(handle)) {
        engine->endStroke();
    }
}

JNIEXPORT jintArray JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeGetDirtyTileCoords(
    JNIEnv* env,
    jclass,
    jlong handle,
    jint layerId
) {
    auto* engine = fromHandle(handle);
    if (!engine) return env->NewIntArray(0);
    const auto coords = engine->getDirtyTileCoords(layerId);
    jintArray out = env->NewIntArray(static_cast<jsize>(coords.size()));
    if (out && !coords.empty()) {
        env->SetIntArrayRegion(out, 0, static_cast<jsize>(coords.size()), coords.data());
    }
    return out;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeReadTileIntoBuffer(
    JNIEnv* env,
    jclass,
    jlong handle,
    jint layerId,
    jint tx,
    jint ty,
    jobject directBuffer
) {
    auto* engine = fromHandle(handle);
    if (!engine || !directBuffer) return JNI_FALSE;
    void* ptr = env->GetDirectBufferAddress(directBuffer);
    const jlong capacity = env->GetDirectBufferCapacity(directBuffer);
    if (!ptr || capacity < atelier::kTileBytes) return JNI_FALSE;
    return engine->readTileRgba(
               layerId,
               tx,
               ty,
               static_cast<uint8_t*>(ptr),
               static_cast<std::size_t>(capacity)
           )
               ? JNI_TRUE
               : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeClearDirtyTiles(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    if (auto* engine = fromHandle(handle)) {
        engine->clearDirtyTiles(layerId);
    }
}

JNIEXPORT jlongArray JNICALL
Java_com_ateliertouch_studio_AtelierNativeBridge_nativeGetStats(JNIEnv* env, jclass, jlong handle) {
    jlong values[6] = {0, 0, 0, 0, 0, 0};
    if (auto* engine = fromHandle(handle)) {
        const atelier::EngineStats s = engine->getStats();
        values[0] = s.canvasWidth;
        values[1] = s.canvasHeight;
        values[2] = s.layerCount;
        values[3] = s.allocatedTiles;
        values[4] = s.memoryBytes;
        values[5] = s.totalDabsStamped;
    }
    jlongArray out = env->NewLongArray(6);
    if (out) {
        env->SetLongArrayRegion(out, 0, 6, values);
    }
    return out;
}

} // extern "C"
