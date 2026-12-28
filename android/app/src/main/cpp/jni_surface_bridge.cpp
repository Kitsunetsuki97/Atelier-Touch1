#include <jni.h>
#include <android/bitmap.h>
#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>

#ifndef EGL_OPENGL_ES3_BIT
#define EGL_OPENGL_ES3_BIT 0x00000040
#endif

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

#include "atelier_engine.h"
#include "native_platform.h"

#define LOG_TAG "AtelierSurface"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

constexpr int32_t kMotionSampleStrideBytes = 32;
constexpr int32_t kSnapshotBytes = 64;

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

#pragma pack(push, 1)
struct PackedMotionSample {
    float x;
    float y;
    float pressure;
    float tilt;
    float azimuth;
    float dtMs;
    int32_t toolType;
    int32_t action;
};
#pragma pack(pop)
static_assert(sizeof(PackedMotionSample) == kMotionSampleStrideBytes, "PackedMotionSample must be 32 bytes");

struct GpuTileKey {
    int32_t layerId = 0;
    int32_t tx = 0;
    int32_t ty = 0;

    bool operator==(const GpuTileKey& o) const noexcept {
        return layerId == o.layerId && tx == o.tx && ty == o.ty;
    }
};

struct GpuTileKeyHash {
    std::size_t operator()(const GpuTileKey& k) const noexcept {
        std::size_t h = std::hash<int32_t>{}(k.layerId);
        h ^= std::hash<int32_t>{}(k.tx) + 0x9e3779b9u + (h << 6) + (h >> 2);
        h ^= std::hash<int32_t>{}(k.ty) + 0x9e3779b9u + (h << 6) + (h >> 2);
        return h;
    }
};

constexpr const char* kQuadVertSrc = R"(#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform vec2 uViewport;
uniform vec2 uCanvasSize;
uniform vec2 uPan;
uniform float uZoom;
uniform float uRotation;
uniform vec4 uRect; // x, y, w, h in canvas space

out vec2 vUv;
out vec2 vCanvasPos;

void main() {
    vec2 canvasPos = uRect.xy + aPos * uRect.zw;
    vec2 centered = canvasPos - uCanvasSize * 0.5;
    float c = cos(uRotation);
    float s = sin(uRotation);
    vec2 rotated = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c);
    vec2 screenPos = rotated * uZoom + uViewport * 0.5 + uPan;
    vec2 ndc = (screenPos / uViewport) * 2.0 - 1.0;
    gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
    vUv = aUv;
    vCanvasPos = canvasPos;
}
)";

constexpr const char* kTileFragSrc = R"(#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTileTex;
uniform float uOpacity;
out vec4 fragColor;

void main() {
    vec4 texel = texture(uTileTex, vUv);
    fragColor = texel * uOpacity;
}
)";

constexpr const char* kPaperFragSrc = R"(#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vCanvasPos;
uniform int uPaperPreset;
out vec4 fragColor;

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
    vec3 baseCol = vec3(0.968, 0.953, 0.922);
    float grain = 0.0;

    if (uPaperPreset == 0) {
        // Smooth Bristol
        baseCol = vec3(0.988, 0.988, 0.980);
        grain = (valueNoise(vCanvasPos * 0.45) - 0.5) * 0.012;
    } else if (uPaperPreset == 1) {
        // Cold Press Watercolor
        baseCol = vec3(0.968, 0.953, 0.922);
        float n1 = valueNoise(vCanvasPos * 0.16);
        float n2 = valueNoise(vCanvasPos * 0.48);
        grain = ((n1 * 0.65 + n2 * 0.35) - 0.5) * 0.055;
    } else if (uPaperPreset == 2) {
        // Hot Press
        baseCol = vec3(0.980, 0.968, 0.941);
        float n1 = valueNoise(vCanvasPos * 0.32);
        grain = (n1 - 0.5) * 0.025;
    } else {
        // Charcoal laid tooth
        baseCol = vec3(0.925, 0.910, 0.878);
        float laid = sin(vCanvasPos.y * 0.85) * 0.015;
        float tooth = (valueNoise(vCanvasPos * 0.55) - 0.5) * 0.085;
        grain = laid + tooth;
    }

    fragColor = vec4(clamp(baseCol + grain, 0.0, 1.0), 1.0);
}
)";

GLuint compileShader(GLenum type, const char* src) {
    GLuint shader = glCreateShader(type);
    if (!shader) return 0;
    glShaderSource(shader, 1, &src, nullptr);
    glCompileShader(shader);
    GLint compiled = 0;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &compiled);
    if (!compiled) {
        char log[512];
        glGetShaderInfoLog(shader, sizeof(log), nullptr, log);
        LOGE("Shader compile failed: %s", log);
        glDeleteShader(shader);
        return 0;
    }
    return shader;
}

GLuint linkProgram(const char* vertSrc, const char* fragSrc) {
    GLuint vs = compileShader(GL_VERTEX_SHADER, vertSrc);
    GLuint fs = compileShader(GL_FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
        if (vs) glDeleteShader(vs);
        if (fs) glDeleteShader(fs);
        return 0;
    }
    GLuint prog = glCreateProgram();
    glAttachShader(prog, vs);
    glAttachShader(prog, fs);
    glLinkProgram(prog);
    glDeleteShader(vs);
    glDeleteShader(fs);

    GLint linked = 0;
    glGetProgramiv(prog, GL_LINK_STATUS, &linked);
    if (!linked) {
        char log[512];
        glGetProgramInfoLog(prog, sizeof(log), nullptr, log);
        LOGE("Program link failed: %s", log);
        glDeleteProgram(prog);
        return 0;
    }
    return prog;
}

class NativeSurfaceHost {
public:
    atelier::AtelierEngine engine;
    int32_t activeLayerId = 0;
    int64_t lastFrameTimeUs = 0;
    int32_t lastUploadedTiles = 0;

    NativeSurfaceHost() {
        engine.initCanvas(2480, 3508);
        activeLayerId = engine.createLayer();
    }

    ~NativeSurfaceHost() {
        releaseSurfaceAndContext();
    }

    bool attachSurface(ANativeWindow* win) {
        releaseSurfaceAndContext();
        if (!win) return false;
        window_ = win;

        display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
        if (display_ == EGL_NO_DISPLAY) {
            LOGE("eglGetDisplay failed");
            return false;
        }
        EGLint major = 0, minor = 0;
        if (!eglInitialize(display_, &major, &minor)) {
            LOGE("eglInitialize failed");
            return false;
        }

        const EGLint configAttribs[] = {
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RED_SIZE, 8,
            EGL_GREEN_SIZE, 8,
            EGL_BLUE_SIZE, 8,
            EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, 0,
            EGL_STENCIL_SIZE, 0,
            EGL_NONE
        };
        EGLint numConfigs = 0;
        if (!eglChooseConfig(display_, configAttribs, &config_, 1, &numConfigs) || numConfigs == 0) {
            LOGE("eglChooseConfig for ES3 failed");
            return false;
        }

        EGLint format = 0;
        eglGetConfigAttrib(display_, config_, EGL_NATIVE_VISUAL_ID, &format);
        ANativeWindow_setBuffersGeometry(window_, 0, 0, format);

        surface_ = eglCreateWindowSurface(display_, config_, window_, nullptr);
        if (surface_ == EGL_NO_SURFACE) {
            LOGE("eglCreateWindowSurface failed: 0x%x", eglGetError());
            return false;
        }

        const EGLint ctxAttribs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
        context_ = eglCreateContext(display_, config_, EGL_NO_CONTEXT, ctxAttribs);
        if (context_ == EGL_NO_CONTEXT) {
            LOGE("eglCreateContext (ES3) failed: 0x%x", eglGetError());
            return false;
        }

        if (!eglMakeCurrent(display_, surface_, surface_, context_)) {
            LOGE("eglMakeCurrent failed: 0x%x", eglGetError());
            return false;
        }
        eglSwapInterval(display_, 1);

        if (!initGlResources()) {
            LOGE("Failed initializing GLES 3.x tile renderer resources");
            return false;
        }

        surfaceWidth_ = ANativeWindow_getWidth(window_);
        surfaceHeight_ = ANativeWindow_getHeight(window_);
        knownGeneration_ = engine.getStats().canvasGeneration;
        LOGI("Attached EGL/GLES3 surface %dx%d (ABI=%s)", surfaceWidth_, surfaceHeight_, currentAbi());
        return true;
    }

    void resizeSurface(int32_t width, int32_t height) {
        if (width > 0 && height > 0) {
            surfaceWidth_ = width;
            surfaceHeight_ = height;
        }
    }

    void releaseSurfaceAndContext() {
        if (display_ != EGL_NO_DISPLAY && context_ != EGL_NO_CONTEXT && surface_ != EGL_NO_SURFACE) {
            eglMakeCurrent(display_, surface_, surface_, context_);
            clearTileTextures();
            if (tileProgram_) { glDeleteProgram(tileProgram_); tileProgram_ = 0; }
            if (paperProgram_) { glDeleteProgram(paperProgram_); paperProgram_ = 0; }
            if (quadVbo_) { glDeleteBuffers(1, &quadVbo_); quadVbo_ = 0; }
            if (quadVao_) { glDeleteVertexArrays(1, &quadVao_); quadVao_ = 0; }
            eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
        }
        if (surface_ != EGL_NO_SURFACE && display_ != EGL_NO_DISPLAY) {
            eglDestroySurface(display_, surface_);
        }
        if (context_ != EGL_NO_CONTEXT && display_ != EGL_NO_DISPLAY) {
            eglDestroyContext(display_, context_);
        }
        if (display_ != EGL_NO_DISPLAY) {
            eglTerminate(display_);
        }
        surface_ = EGL_NO_SURFACE;
        context_ = EGL_NO_CONTEXT;
        display_ = EGL_NO_DISPLAY;
        if (window_) {
            ANativeWindow_release(window_);
            window_ = nullptr;
        }
    }

    bool renderFrame(
        int32_t viewportWidth,
        int32_t viewportHeight,
        float panX,
        float panY,
        float zoom,
        float rotationRad
    ) {
        if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE || context_ == EGL_NO_CONTEXT) {
            return false;
        }
        const auto start = std::chrono::steady_clock::now();

        if (eglGetCurrentContext() != context_) {
            if (!eglMakeCurrent(display_, surface_, surface_, context_)) {
                return false;
            }
        }

        const int32_t vpW = viewportWidth > 0 ? viewportWidth : surfaceWidth_;
        const int32_t vpH = viewportHeight > 0 ? viewportHeight : surfaceHeight_;
        if (vpW <= 0 || vpH <= 0) return false;

        const atelier::EngineStats stats = engine.getStats();
        if (stats.canvasGeneration != knownGeneration_) {
            clearTileTextures();
            knownGeneration_ = stats.canvasGeneration;
        }

        // Upload ONLY dirty 256x256 tiles — no CPU readbacks on the stroke/frame hot path
        const auto dirtyUploads = engine.consumeDirtyTileUploads();
        int32_t uploadedCount = 0;
        for (const auto& u : dirtyUploads) {
            const GpuTileKey key{u.layerId, u.tx, u.ty};
            if (!u.exists) {
                auto it = tileTextures_.find(key);
                if (it != tileTextures_.end()) {
                    glDeleteTextures(1, &it->second);
                    tileTextures_.erase(it);
                }
                continue;
            }
            auto it = tileTextures_.find(key);
            if (it == tileTextures_.end()) {
                GLuint tex = 0;
                glGenTextures(1, &tex);
                glBindTexture(GL_TEXTURE_2D, tex);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
                glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
                glTexImage2D(
                    GL_TEXTURE_2D,
                    0,
                    GL_RGBA8,
                    atelier::kTileSize,
                    atelier::kTileSize,
                    0,
                    GL_RGBA,
                    GL_UNSIGNED_BYTE,
                    u.pixels.data()
                );
                tileTextures_.emplace(key, tex);
            } else {
                glBindTexture(GL_TEXTURE_2D, it->second);
                glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
                glTexSubImage2D(
                    GL_TEXTURE_2D,
                    0,
                    0,
                    0,
                    atelier::kTileSize,
                    atelier::kTileSize,
                    GL_RGBA,
                    GL_UNSIGNED_BYTE,
                    u.pixels.data()
                );
            }
            ++uploadedCount;
        }
        lastUploadedTiles = uploadedCount;

        glViewport(0, 0, vpW, vpH);
        glClearColor(0.071f, 0.071f, 0.082f, 1.0f); // #121215 studio desk
        glClear(GL_COLOR_BUFFER_BIT);

        glBindVertexArray(quadVao_);

        // 1. Paper sheet background
        glDisable(GL_BLEND);
        glUseProgram(paperProgram_);
        glUniform2f(paperLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
        glUniform2f(paperLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
        glUniform2f(paperLocPan_, panX, panY);
        glUniform1f(paperLocZoom_, std::max(0.05f, zoom));
        glUniform1f(paperLocRotation_, rotationRad);
        glUniform4f(paperLocRect_, 0.0f, 0.0f, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
        glUniform1i(paperLocPreset_, stats.paperPreset);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);

        // 2. Visible sparse 256x256 layer tiles (premultiplied alpha)
        glEnable(GL_BLEND);
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
        glUseProgram(tileProgram_);
        glUniform2f(tileLocViewport_, static_cast<float>(vpW), static_cast<float>(vpH));
        glUniform2f(tileLocCanvas_, static_cast<float>(stats.canvasWidth), static_cast<float>(stats.canvasHeight));
        glUniform2f(tileLocPan_, panX, panY);
        glUniform1f(tileLocZoom_, std::max(0.05f, zoom));
        glUniform1f(tileLocRotation_, rotationRad);
        glUniform1i(tileLocTex_, 0);
        glActiveTexture(GL_TEXTURE0);

        const auto summaries = engine.getLayerSummaries();
        for (const auto& layer : summaries) {
            if (!layer.visible || layer.opacity <= 0.001f) continue;
            glUniform1f(tileLocOpacity_, layer.opacity);
            for (const auto& kv : tileTextures_) {
                if (kv.first.layerId != layer.id) continue;
                const float ox = static_cast<float>(kv.first.tx * atelier::kTileSize);
                const float oy = static_cast<float>(kv.first.ty * atelier::kTileSize);
                glUniform4f(
                    tileLocRect_,
                    ox,
                    oy,
                    static_cast<float>(atelier::kTileSize),
                    static_cast<float>(atelier::kTileSize)
                );
                glBindTexture(GL_TEXTURE_2D, kv.second);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
            }
        }

        glBindVertexArray(0);
        const EGLBoolean swapped = eglSwapBuffers(display_, surface_);

        const auto end = std::chrono::steady_clock::now();
        lastFrameTimeUs = std::chrono::duration_cast<std::chrono::microseconds>(end - start).count();
        return swapped == EGL_TRUE;
    }

private:
    bool initGlResources() {
        paperProgram_ = linkProgram(kQuadVertSrc, kPaperFragSrc);
        tileProgram_ = linkProgram(kQuadVertSrc, kTileFragSrc);
        if (!paperProgram_ || !tileProgram_) return false;

        paperLocViewport_ = glGetUniformLocation(paperProgram_, "uViewport");
        paperLocCanvas_ = glGetUniformLocation(paperProgram_, "uCanvasSize");
        paperLocPan_ = glGetUniformLocation(paperProgram_, "uPan");
        paperLocZoom_ = glGetUniformLocation(paperProgram_, "uZoom");
        paperLocRotation_ = glGetUniformLocation(paperProgram_, "uRotation");
        paperLocRect_ = glGetUniformLocation(paperProgram_, "uRect");
        paperLocPreset_ = glGetUniformLocation(paperProgram_, "uPaperPreset");

        tileLocViewport_ = glGetUniformLocation(tileProgram_, "uViewport");
        tileLocCanvas_ = glGetUniformLocation(tileProgram_, "uCanvasSize");
        tileLocPan_ = glGetUniformLocation(tileProgram_, "uPan");
        tileLocZoom_ = glGetUniformLocation(tileProgram_, "uZoom");
        tileLocRotation_ = glGetUniformLocation(tileProgram_, "uRotation");
        tileLocRect_ = glGetUniformLocation(tileProgram_, "uRect");
        tileLocTex_ = glGetUniformLocation(tileProgram_, "uTileTex");
        tileLocOpacity_ = glGetUniformLocation(tileProgram_, "uOpacity");

        static constexpr float kQuadVerts[] = {
            // pos (x,y), uv (u,v)
            0.0f, 0.0f, 0.0f, 0.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 1.0f, 1.0f, 1.0f,
        };
        glGenVertexArrays(1, &quadVao_);
        glGenBuffers(1, &quadVbo_);
        glBindVertexArray(quadVao_);
        glBindBuffer(GL_ARRAY_BUFFER, quadVbo_);
        glBufferData(GL_ARRAY_BUFFER, sizeof(kQuadVerts), kQuadVerts, GL_STATIC_DRAW);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 4 * sizeof(float), reinterpret_cast<void*>(0));
        glEnableVertexAttribArray(1);
        glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 4 * sizeof(float), reinterpret_cast<void*>(2 * sizeof(float)));
        glBindVertexArray(0);
        return true;
    }

    void clearTileTextures() {
        for (const auto& kv : tileTextures_) {
            glDeleteTextures(1, &kv.second);
        }
        tileTextures_.clear();
    }

    ANativeWindow* window_ = nullptr;
    EGLDisplay display_ = EGL_NO_DISPLAY;
    EGLConfig config_ = nullptr;
    EGLContext context_ = EGL_NO_CONTEXT;
    EGLSurface surface_ = EGL_NO_SURFACE;
    int32_t surfaceWidth_ = 0;
    int32_t surfaceHeight_ = 0;
    uint64_t knownGeneration_ = 0;

    GLuint paperProgram_ = 0;
    GLuint tileProgram_ = 0;
    GLuint quadVao_ = 0;
    GLuint quadVbo_ = 0;

    GLint paperLocViewport_ = -1;
    GLint paperLocCanvas_ = -1;
    GLint paperLocPan_ = -1;
    GLint paperLocZoom_ = -1;
    GLint paperLocRotation_ = -1;
    GLint paperLocRect_ = -1;
    GLint paperLocPreset_ = -1;

    GLint tileLocViewport_ = -1;
    GLint tileLocCanvas_ = -1;
    GLint tileLocPan_ = -1;
    GLint tileLocZoom_ = -1;
    GLint tileLocRotation_ = -1;
    GLint tileLocRect_ = -1;
    GLint tileLocTex_ = -1;
    GLint tileLocOpacity_ = -1;

    std::unordered_map<GpuTileKey, GLuint, GpuTileKeyHash> tileTextures_;
};

NativeSurfaceHost* fromHandle(jlong handle) noexcept {
    return reinterpret_cast<NativeSurfaceHost*>(handle);
}

} // namespace

extern "C" {

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM*, void*) {
    LOGI("Loaded libatelier_native.so (C++20 GLES3 Surface Host, ABI=%s, tile=%d)", currentAbi(), atelier::kTileSize);
    return JNI_VERSION_1_6;
}

JNIEXPORT jlong JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreate(JNIEnv*, jclass) {
    auto* host = new NativeSurfaceHost();
    return reinterpret_cast<jlong>(host);
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeDestroy(JNIEnv*, jclass, jlong handle) {
    delete fromHandle(handle);
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceCreated(
    JNIEnv* env,
    jclass,
    jlong handle,
    jobject surface
) {
    auto* host = fromHandle(handle);
    if (!host || !surface) return JNI_FALSE;
    ANativeWindow* win = ANativeWindow_fromSurface(env, surface);
    if (!win) return JNI_FALSE;
    return host->attachSurface(win) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceChanged(
    JNIEnv*,
    jclass,
    jlong handle,
    jint width,
    jint height
) {
    if (auto* host = fromHandle(handle)) {
        host->resizeSurface(width, height);
    }
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSurfaceDestroyed(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) {
        host->releaseSurfaceAndContext();
    }
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeInitCanvas(
    JNIEnv*,
    jclass,
    jlong handle,
    jint width,
    jint height
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.initCanvas(width, height);
        host->activeLayerId = host->engine.createLayer();
    }
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeCreateLayer(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) {
        const int32_t id = host->engine.createLayer();
        host->activeLayerId = id;
        return id;
    }
    return 0;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeDestroyLayer(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const bool ok = host->engine.destroyLayer(layerId);
    if (ok && host->activeLayerId == layerId) {
        const auto layers = host->engine.getLayerSummaries();
        host->activeLayerId = layers.empty() ? 0 : layers.back().id;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeClearLayer(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.clearLayer(layerId)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetActiveLayer(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId
) {
    if (auto* host = fromHandle(handle)) {
        host->activeLayerId = layerId;
    }
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerVisible(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId,
    jboolean visible
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerVisible(layerId, visible == JNI_TRUE)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetLayerOpacity(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId,
    jfloat opacity
) {
    auto* host = fromHandle(handle);
    return (host && host->engine.setLayerOpacity(layerId, opacity)) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeSetPaperPreset(
    JNIEnv*,
    jclass,
    jlong handle,
    jint preset
) {
    if (auto* host = fromHandle(handle)) {
        host->engine.setPaperPreset(preset);
    }
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeBeginStroke(
    JNIEnv*,
    jclass,
    jlong handle,
    jint layerId,
    jint argb,
    jfloat size,
    jfloat opacity,
    jfloat hardness,
    jfloat spacing,
    jint brushMode,
    jfloat x,
    jfloat y,
    jfloat pressure,
    jfloat tilt,
    jfloat azimuth,
    jdouble timestampMs
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    const int32_t targetLayer = layerId > 0 ? layerId : host->activeLayerId;
    const auto mode = static_cast<atelier::BrushMode>(std::clamp(brushMode, 0, 3));
    return host->engine.beginStrokeEx(
               targetLayer,
               static_cast<uint32_t>(argb),
               size,
               opacity,
               hardness,
               spacing,
               mode,
               x,
               y,
               pressure,
               tilt,
               azimuth,
               timestampMs
           )
               ? JNI_TRUE
               : JNI_FALSE;
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativePushMotionBatch(
    JNIEnv* env,
    jclass,
    jlong handle,
    jobject directBuffer,
    jint sampleCount,
    jdouble baseTimestampMs
) {
    auto* host = fromHandle(handle);
    if (!host || !directBuffer || sampleCount <= 0) return 0;

    const void* rawPtr = env->GetDirectBufferAddress(directBuffer);
    const jlong capacity = env->GetDirectBufferCapacity(directBuffer);
    if (!rawPtr) return 0;

    const int32_t maxSamples = static_cast<int32_t>(capacity / kMotionSampleStrideBytes);
    const int32_t count = std::min(sampleCount, maxSamples);
    const auto* samples = static_cast<const PackedMotionSample*>(rawPtr);

    int32_t totalDabs = 0;
    for (int32_t i = 0; i < count; ++i) {
        const PackedMotionSample& s = samples[i];
        totalDabs += host->engine.moveStroke(
            s.x,
            s.y,
            s.pressure,
            s.tilt,
            baseTimestampMs + static_cast<double>(s.dtMs),
            s.azimuth
        );
    }
    return totalDabs;
}

JNIEXPORT void JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeEndStroke(JNIEnv*, jclass, jlong handle) {
    if (auto* host = fromHandle(handle)) {
        host->engine.endStroke();
    }
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeRenderFrame(
    JNIEnv*,
    jclass,
    jlong handle,
    jint viewportWidth,
    jint viewportHeight,
    jfloat panX,
    jfloat panY,
    jfloat zoom,
    jfloat rotationRad
) {
    auto* host = fromHandle(handle);
    if (!host) return JNI_FALSE;
    return host->renderFrame(viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)
               ? JNI_TRUE
               : JNI_FALSE;
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeUndoTiles(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    return host ? host->engine.undoTiles() : 0;
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeRedoTiles(JNIEnv*, jclass, jlong handle) {
    auto* host = fromHandle(handle);
    return host ? host->engine.redoTiles() : 0;
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeScanBrushFolder(
    JNIEnv* env,
    jclass,
    jstring dirPath
) {
    const std::string path = jstringToUtf8(env, dirPath);
    if (path.empty()) {
        return env->NewStringUTF("[]");
    }
    atelier::ensureDirectory(path);
    const std::string json = atelier::listDirectoryJson(path);
    return env->NewStringUTF(json.c_str());
}

JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeWriteSnapshot(
    JNIEnv* env,
    jclass,
    jlong handle,
    jobject directBuffer
) {
    auto* host = fromHandle(handle);
    if (!host || !directBuffer) return JNI_FALSE;
    void* ptr = env->GetDirectBufferAddress(directBuffer);
    const jlong capacity = env->GetDirectBufferCapacity(directBuffer);
    if (!ptr || capacity < kSnapshotBytes) return JNI_FALSE;

    const atelier::EngineStats s = host->engine.getStats();
    uint8_t* out = static_cast<uint8_t*>(ptr);
    std::memcpy(out + 0, &s.canvasWidth, sizeof(int32_t));
    std::memcpy(out + 4, &s.canvasHeight, sizeof(int32_t));
    std::memcpy(out + 8, &s.layerCount, sizeof(int32_t));
    std::memcpy(out + 12, &s.allocatedTiles, sizeof(int32_t));
    std::memcpy(out + 16, &s.memoryBytes, sizeof(int64_t));
    std::memcpy(out + 24, &s.totalDabsStamped, sizeof(int64_t));
    std::memcpy(out + 32, &s.dirtyTileCount, sizeof(int32_t));
    std::memcpy(out + 36, &s.undoCount, sizeof(int32_t));
    std::memcpy(out + 40, &s.redoCount, sizeof(int32_t));
    std::memcpy(out + 44, &s.paperPreset, sizeof(int32_t));
    std::memcpy(out + 48, &host->lastFrameTimeUs, sizeof(int64_t));
    std::memcpy(out + 56, &host->lastUploadedTiles, sizeof(int32_t));
    std::memcpy(out + 60, &host->activeLayerId, sizeof(int32_t));
    return JNI_TRUE;
}

JNIEXPORT jint JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeCopyLayerSummaries(
    JNIEnv* env,
    jclass,
    jlong handle,
    jintArray outIds,
    jintArray outVisible,
    jfloatArray outOpacity,
    jintArray outTiles
) {
    auto* host = fromHandle(handle);
    if (!host || !outIds || !outVisible || !outOpacity || !outTiles) return 0;

    const auto layers = host->engine.getLayerSummaries();
    const jsize maxLen = env->GetArrayLength(outIds);
    const int32_t count = std::min<int32_t>(static_cast<int32_t>(layers.size()), static_cast<int32_t>(maxLen));

    std::vector<jint> ids(count);
    std::vector<jint> vis(count);
    std::vector<jfloat> ops(count);
    std::vector<jint> tiles(count);
    for (int32_t i = 0; i < count; ++i) {
        ids[i] = layers[i].id;
        vis[i] = layers[i].visible ? 1 : 0;
        ops[i] = layers[i].opacity;
        tiles[i] = layers[i].allocatedTiles;
    }
    if (count > 0) {
        env->SetIntArrayRegion(outIds, 0, count, ids.data());
        env->SetIntArrayRegion(outVisible, 0, count, vis.data());
        env->SetFloatArrayRegion(outOpacity, 0, count, ops.data());
        env->SetIntArrayRegion(outTiles, 0, count, tiles.data());
    }
    return count;
}

/**
 * Explicit export path ONLY (Save / Share sheet) — never called on stroke hot path.
 */
JNIEXPORT jboolean JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeExportToBitmap(
    JNIEnv* env,
    jclass,
    jlong handle,
    jobject bitmap
) {
    auto* host = fromHandle(handle);
    if (!host || !bitmap) return JNI_FALSE;

    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) {
        return JNI_FALSE;
    }
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) {
        return JNI_FALSE;
    }

    std::vector<uint8_t> flat;
    int32_t w = 0, h = 0;
    if (!host->engine.exportFlattenedRgba(flat, w, h)) {
        return JNI_FALSE;
    }
    if (static_cast<int32_t>(info.width) != w || static_cast<int32_t>(info.height) != h) {
        return JNI_FALSE;
    }

    void* dst = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &dst) != ANDROID_BITMAP_RESULT_SUCCESS || !dst) {
        return JNI_FALSE;
    }
    const uint32_t rowBytes = static_cast<uint32_t>(w) * 4u;
    for (int32_t y = 0; y < h; ++y) {
        std::memcpy(
            static_cast<uint8_t*>(dst) + static_cast<std::size_t>(y) * info.stride,
            flat.data() + static_cast<std::size_t>(y) * rowBytes,
            rowBytes
        );
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    return JNI_TRUE;
}

JNIEXPORT jstring JNICALL
Java_com_ateliertouch_studio_NativeEngineBridge_nativeGetAbi(JNIEnv* env, jclass) {
    return env->NewStringUTF(currentAbi());
}

} // extern "C"
