package com.ateliertouch.studio;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.io.File;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Direct JNI + @JavascriptInterface bridge replacing all Capacitor plugins
 * (App, StatusBar, Haptics, Filesystem, Share) with the C++20 NDK core.
 */
public class AtelierNativeBridge {
    private static final String TAG = "AtelierNative";
    private static final boolean LIBRARY_LOADED;
    private static final String LOAD_ERROR;

    static {
        boolean loaded = false;
        String err = null;
        try {
            System.loadLibrary("atelier_native");
            loaded = true;
        } catch (Throwable t) {
            err = t.getMessage();
            Log.e(TAG, "Failed to load libatelier_native.so", t);
        }
        LIBRARY_LOADED = loaded;
        LOAD_ERROR = err;
    }

    private final Activity activity;
    private long engineHandle = 0L;

    public AtelierNativeBridge(Activity activity) {
        this.activity = activity;
        if (LIBRARY_LOADED) {
            try {
                this.engineHandle = nativeCreateEngine();
            } catch (Throwable t) {
                Log.e(TAG, "Failed to create native AtelierEngine", t);
            }
        }
    }

    public void destroy() {
        if (LIBRARY_LOADED && engineHandle != 0L) {
            nativeDestroyEngine(engineHandle);
            engineHandle = 0L;
        }
    }

    private static native long nativeCreateEngine();
    private static native void nativeDestroyEngine(long handle);
    private static native String nativeGetAbi();
    private static native int nativeGetTileSize();
    private static native String nativeGetEngineInfoJson();
    private static native String nativeSanitizeFileName(String rawName, String defaultExt);
    private static native String nativeSaveBase64File(
        String dirPath,
        String rawFileName,
        String base64Data,
        String defaultExt
    );
    private static native boolean nativeEnsureDirectory(String dirPath);
    private static native String nativeListDirectoryJson(String dirPath);
    private static native String nativeReadFileBase64(String fullPath, long maxBytes);
    private static native void nativeInitCanvas(long handle, int width, int height);
    private static native int nativeCreateLayer(long handle);
    private static native boolean nativeDestroyLayer(long handle, int layerId);
    private static native boolean nativeClearLayer(long handle, int layerId);
    private static native boolean nativeBeginStroke(
        long handle,
        int layerId,
        int argb,
        float size,
        float opacity,
        float hardness,
        float spacing,
        boolean isEraser,
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs
    );
    private static native int nativeMoveStroke(
        long handle,
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs
    );
    private static native void nativeEndStroke(long handle);
    private static native long[] nativeGetStats(long handle);

    private boolean ensureEngine() {
        if (!LIBRARY_LOADED) return false;
        if (engineHandle == 0L) {
            engineHandle = nativeCreateEngine();
        }
        return engineHandle != 0L;
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return LIBRARY_LOADED;
    }

    @JavascriptInterface
    public String getEngineInfo() {
        if (LIBRARY_LOADED) {
            return nativeGetEngineInfoJson();
        }
        try {
            JSONObject obj = new JSONObject();
            obj.put("available", false);
            obj.put("runtime", "cpp-ndk");
            obj.put("engine", "atelier_native");
            obj.put("cppStandard", "C++20");
            if (LOAD_ERROR != null) obj.put("error", LOAD_ERROR);
            return obj.toString();
        } catch (JSONException e) {
            return "{\"available\":false,\"runtime\":\"cpp-ndk\"}";
        }
    }

    @JavascriptInterface
    public void setSystemBarStyle(final String theme) {
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (window == null) return;
                boolean isDark = !"light".equals(theme);
                int color = Color.parseColor(isDark ? "#121215" : "#ECEEF2");
                window.setStatusBarColor(color);
                window.setNavigationBarColor(color);
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, window.getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
            } catch (Throwable t) {
                Log.w(TAG, "setSystemBarStyle skipped", t);
            }
        });
    }

    @JavascriptInterface
    public void minimizeApp() {
        activity.runOnUiThread(() -> activity.moveTaskToBack(true));
    }

    @JavascriptInterface
    public boolean triggerHaptic(String style) {
        try {
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm =
                    (VibratorManager) activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                @SuppressWarnings("deprecation")
                Vibrator legacy = (Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
                vibrator = legacy;
            }
            if (vibrator == null || !vibrator.hasVibrator()) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int effectId = "medium".equals(style)
                    ? VibrationEffect.EFFECT_CLICK
                    : VibrationEffect.EFFECT_TICK;
                vibrator.vibrate(VibrationEffect.createPredefined(effectId));
            } else {
                long ms = "medium".equals(style) ? 18L : 10L;
                vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Haptic failed", t);
            return false;
        }
    }

    /**
     * Decodes base64 and writes atomically in C++ NDK, then optionally opens the Android share sheet.
     * Returns JSON: { ok, shared, path?, error? }.
     */
    @JavascriptInterface
    public String saveBase64File(String base64Data, String fileName, boolean openShareSheet) {
        JSONObject result = new JSONObject();
        try {
            if (!LIBRARY_LOADED) {
                result.put("ok", false);
                result.put("shared", openShareSheet);
                result.put("error", "libatelier_native.so not loaded");
                return result.toString();
            }

            if (openShareSheet) {
                File shareDir = new File(activity.getCacheDir(), "AtelierShare");
                String writtenPath = nativeSaveBase64File(
                    shareDir.getAbsolutePath(),
                    fileName != null ? fileName : "artwork",
                    base64Data != null ? base64Data : "",
                    ".png"
                );
                if (writtenPath == null || writtenPath.isEmpty()) {
                    result.put("ok", false);
                    result.put("shared", true);
                    return result.toString();
                }
                launchShareSheet(new File(writtenPath), "Share Artwork");
                result.put("ok", true);
                result.put("shared", true);
                result.put("path", writtenPath);
                return result.toString();
            }

            // Try public Documents/AtelierTouch first; fall back to Cache + Share sheet if restricted
            File docsRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
            File targetDir = new File(docsRoot, "AtelierTouch");
            String savedPath = nativeSaveBase64File(
                targetDir.getAbsolutePath(),
                fileName != null ? fileName : "artwork",
                base64Data != null ? base64Data : "",
                ".png"
            );
            if (savedPath != null && !savedPath.isEmpty()) {
                result.put("ok", true);
                result.put("shared", false);
                result.put("path", savedPath);
                return result.toString();
            }

            File shareDir = new File(activity.getCacheDir(), "AtelierShare");
            String fallbackPath = nativeSaveBase64File(
                shareDir.getAbsolutePath(),
                fileName != null ? fileName : "artwork",
                base64Data != null ? base64Data : "",
                ".png"
            );
            if (fallbackPath != null && !fallbackPath.isEmpty()) {
                launchShareSheet(new File(fallbackPath), "Save or Share Artwork");
                result.put("ok", true);
                result.put("shared", true);
                result.put("path", fallbackPath);
                return result.toString();
            }

            result.put("ok", false);
            result.put("shared", false);
            return result.toString();
        } catch (Throwable t) {
            Log.e(TAG, "saveBase64File failed", t);
            try {
                result.put("ok", false);
                result.put("shared", openShareSheet);
                result.put("error", t.getMessage());
            } catch (JSONException ignored) {}
            return result.toString();
        }
    }

    private File resolveSafeDocumentsPath(String relPath) {
        if (relPath == null || relPath.isEmpty()) return null;
        String normalized = relPath.replace('\\', '/');
        if (normalized.startsWith("/") || normalized.contains("..")) return null;
        File docsRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
        try {
            File target = new File(docsRoot, normalized).getCanonicalFile();
            File rootCanonical = docsRoot.getCanonicalFile();
            if (!target.getPath().startsWith(rootCanonical.getPath())) {
                return null;
            }
            return target;
        } catch (Throwable t) {
            return null;
        }
    }

    @JavascriptInterface
    public boolean ensureDocumentsDir(String relPath) {
        if (!LIBRARY_LOADED) return false;
        File target = resolveSafeDocumentsPath(relPath);
        return target != null && nativeEnsureDirectory(target.getAbsolutePath());
    }

    @JavascriptInterface
    public String listDocumentsDir(String relPath) {
        if (!LIBRARY_LOADED) return "[]";
        File target = resolveSafeDocumentsPath(relPath);
        if (target == null) return "[]";
        return nativeListDirectoryJson(target.getAbsolutePath());
    }

    @JavascriptInterface
    public String readDocumentsFileBase64(String relPath, long maxBytes) {
        if (!LIBRARY_LOADED) return "";
        File target = resolveSafeDocumentsPath(relPath);
        if (target == null) return "";
        return nativeReadFileBase64(target.getAbsolutePath(), maxBytes);
    }

    private void launchShareSheet(File file, String dialogTitle) {
        String authority = activity.getPackageName() + ".fileprovider";
        Uri contentUri = FileProvider.getUriForFile(activity, authority, file);
        Intent sendIntent = new Intent(Intent.ACTION_SEND);
        sendIntent.setType("image/png");
        sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
        sendIntent.putExtra(Intent.EXTRA_TITLE, file.getName());
        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(sendIntent, dialogTitle);
        activity.runOnUiThread(() -> activity.startActivity(chooser));
    }

    @JavascriptInterface
    public void initCanvas(int width, int height) {
        if (!ensureEngine()) return;
        nativeInitCanvas(engineHandle, width, height);
    }

    @JavascriptInterface
    public int createLayer() {
        if (!ensureEngine()) return 0;
        return nativeCreateLayer(engineHandle);
    }

    @JavascriptInterface
    public boolean destroyLayer(int layerId) {
        return ensureEngine() && nativeDestroyLayer(engineHandle, layerId);
    }

    @JavascriptInterface
    public boolean clearLayer(int layerId) {
        return ensureEngine() && nativeClearLayer(engineHandle, layerId);
    }

    @JavascriptInterface
    public boolean beginStroke(
        int layerId,
        int argb,
        float size,
        float opacity,
        float hardness,
        float spacing,
        boolean isEraser,
        float x,
        float y,
        float pressure,
        float tilt,
        double timestampMs
    ) {
        if (!ensureEngine()) return false;
        return nativeBeginStroke(
            engineHandle, layerId, argb, size, opacity, hardness, spacing, isEraser,
            x, y, pressure, tilt, timestampMs
        );
    }

    @JavascriptInterface
    public int moveStroke(float x, float y, float pressure, float tilt, double timestampMs) {
        if (!ensureEngine()) return 0;
        return nativeMoveStroke(engineHandle, x, y, pressure, tilt, timestampMs);
    }

    @JavascriptInterface
    public void endStroke() {
        if (!ensureEngine()) return;
        nativeEndStroke(engineHandle);
    }

    @JavascriptInterface
    public String getStatsJson() {
        long[] stats = ensureEngine() ? nativeGetStats(engineHandle) : new long[6];
        try {
            JSONObject obj = new JSONObject();
            obj.put("canvasWidth", stats[0]);
            obj.put("canvasHeight", stats[1]);
            obj.put("layerCount", stats[2]);
            obj.put("allocatedTiles", stats[3]);
            obj.put("memoryBytes", stats[4]);
            obj.put("totalDabsStamped", stats[5]);
            return obj.toString();
        } catch (JSONException e) {
            return "{}";
        }
    }
}
