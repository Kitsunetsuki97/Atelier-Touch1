package com.ateliertouch.studio

import android.app.ActivityManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.opengl.EGL14
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.HandlerThread
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.MediaStore
import android.util.Log
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.ComposeView
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/**
 * Pure native Android canvas host (standalone Kotlin + C++20/NDK runtime).
 * Drives a hardware-accelerated SurfaceView / EGL14 OpenGL ES 3.x dirty-tile renderer
 * via Choreographer on a dedicated render thread with zero-allocation JNI MotionEvent batching.
 */
class MainActivity : ComponentActivity(), SurfaceHolder.Callback {

    private lateinit var bridge: NativeEngineBridge
    private lateinit var surfaceView: SurfaceView

    private val glThread = HandlerThread("AtelierGL").apply { start() }
    private lateinit var glHandler: Handler
    private var choreographer: Choreographer? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private val uiState = MutableStateFlow(StudioUiState())

    // Surface & render state (accessed primarily on GL thread)
    @Volatile private var surfaceReady = false
    @Volatile private var activityResumed = false
    @Volatile private var viewportWidth = 1
    @Volatile private var viewportHeight = 1
    @Volatile private var frameScheduled = false
    @Volatile private var needsFrame = true

    // GPU camera transform (screen pixels, zoom relative to 1:1 canvas pixels)
    @Volatile private var panX = 0f
    @Volatile private var panY = 0f
    @Volatile private var zoom = 0.42f
    @Volatile private var rotationRad = 0f
    private var fittedOnce = false

    // Active stroke & multi-touch gesture tracking (UI thread)
    private var strokeActive = false
    private var strokePointerId = MotionEvent.INVALID_POINTER_ID
    private var strokeIsStylus = false
    private var twoFingerActive = false
    private var lastMidX = 0f
    private var lastMidY = 0f
    private var lastSpan = 0f
    private var lastAngle = 0f

    // Snapshot throttling to keep Compose recompositions lightweight
    private var lastSnapshotEmitMs = 0L

    private val frameCallback = Choreographer.FrameCallback {
        frameScheduled = false
        if (!activityResumed || !surfaceReady) return@FrameCallback
        if (needsFrame) {
            needsFrame = false
            bridge.renderFrame(viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)
            val nowMs = System.currentTimeMillis()
            if (nowMs - lastSnapshotEmitMs >= 120L) {
                lastSnapshotEmitMs = nowMs
                emitSnapshot()
            }
        }
        if (strokeActive || twoFingerActive) {
            scheduleFrame()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        glHandler = Handler(glThread.looper)
        bridge = NativeEngineBridge()

        val gles3Ok = verifyOpenGlEs3Support()
        Log.i(TAG, "Atelier Native starting: ABI=${bridge.getAbi()}, GLES3=$gles3Ok")

        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(0xFF121215.toInt())
        }

        surfaceView = SurfaceView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            holder.addCallback(this@MainActivity)
            setOnTouchListener { v, event ->
                handleCanvasTouch(v, event)
            }
        }

        val composeOverlay = ComposeView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            setContent {
                val state by uiState.collectAsState()
                StudioOverlay(
                    state = state,
                    onSelectSlot = { slot ->
                        performSubtleHaptic(this)
                        uiState.update {
                            it.copy(
                                activeSlot = slot,
                                brushSize = slot.defaultSize,
                                brushOpacity = slot.defaultOpacity,
                                showBrushTuning = false,
                                showColorPicker = false,
                            )
                        }
                    },
                    onColorChanged = { argb ->
                        uiState.update { it.copy(activeColorArgb = argb) }
                    },
                    onSizeChanged = { size ->
                        uiState.update { it.copy(brushSize = size) }
                    },
                    onOpacityChanged = { opacity ->
                        uiState.update { it.copy(brushOpacity = opacity) }
                    },
                    onToggleBrushTuning = {
                        uiState.update { it.copy(showBrushTuning = !it.showBrushTuning, showColorPicker = false) }
                    },
                    onToggleColorPicker = {
                        uiState.update { it.copy(showColorPicker = !it.showColorPicker, showBrushTuning = false) }
                    },
                    onToggleLayersDrawer = {
                        performSubtleHaptic(this)
                        emitSnapshot()
                        uiState.update { it.copy(showLayersDrawer = !it.showLayersDrawer, showColorPicker = false) }
                    },
                    onUndo = {
                        glHandler.post {
                            if (bridge.undoTiles() > 0) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        performSubtleHaptic(this)
                    },
                    onRedo = {
                        glHandler.post {
                            if (bridge.redoTiles() > 0) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        performSubtleHaptic(this)
                    },
                    onResetView = {
                        fitCanvasToViewport()
                        performSubtleHaptic(this)
                    },
                    onSelectLayer = { layerId ->
                        glHandler.post {
                            bridge.setActiveLayer(layerId)
                            emitSnapshot()
                        }
                    },
                    onAddLayer = {
                        glHandler.post {
                            bridge.createLayer()
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onToggleLayerVisible = { layerId, visible ->
                        glHandler.post {
                            bridge.setLayerVisible(layerId, visible)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onLayerOpacityChanged = { layerId, opacity ->
                        glHandler.post {
                            bridge.setLayerOpacity(layerId, opacity)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onClearLayer = { layerId ->
                        glHandler.post {
                            bridge.clearLayer(layerId)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onDeleteLayer = { layerId ->
                        glHandler.post {
                            bridge.destroyLayer(layerId)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onSelectPaper = { preset ->
                        glHandler.post {
                            bridge.setPaperPreset(preset)
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onSelectCanvasSize = { w, h ->
                        glHandler.post {
                            bridge.initCanvas(w, h)
                            fittedOnce = false
                            fitCanvasToViewport()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onRescanBrushes = { scanWatchFolder() },
                    onSaveToGallery = { exportArtwork(share = false) },
                    onShareArtwork = { exportArtwork(share = true) },
                )
            }
        }

        root.addView(surfaceView)
        root.addView(composeOverlay)
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val cur = uiState.value
                when {
                    cur.showColorPicker -> uiState.update { it.copy(showColorPicker = false) }
                    cur.showBrushTuning -> uiState.update { it.copy(showBrushTuning = false) }
                    cur.showLayersDrawer -> uiState.update { it.copy(showLayersDrawer = false) }
                    else -> moveTaskToBack(true)
                }
            }
        })

        applyImmersiveFullscreen()
        glHandler.post {
            choreographer = Choreographer.getInstance()
            emitSnapshot()
        }
        scanWatchFolder()
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val surface = holder.surface
        glHandler.post {
            surfaceReady = bridge.onSurfaceCreated(surface)
            if (surfaceReady) {
                requestRender()
            }
        }
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        viewportWidth = width.coerceAtLeast(1)
        viewportHeight = height.coerceAtLeast(1)
        glHandler.post {
            bridge.onSurfaceChanged(viewportWidth, viewportHeight)
            if (!fittedOnce) {
                fitCanvasToViewport()
                fittedOnce = true
            } else {
                requestRender()
            }
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        surfaceReady = false
        glHandler.post {
            choreographer?.removeFrameCallback(frameCallback)
            frameScheduled = false
            bridge.onSurfaceDestroyed()
        }
    }

    private fun handleCanvasTouch(view: View, event: MotionEvent): Boolean {
        val actionMasked = event.actionMasked
        val actionIndex = event.actionIndex

        // Two-finger pan / pinch-zoom / rotate (with stylus palm rejection)
        if (!strokeIsStylus && event.pointerCount >= 2) {
            if (strokeActive) {
                cancelActiveStroke()
            }
            handleTwoFingerTransform(event)
            return true
        }

        when (actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (uiState.value.showColorPicker || uiState.value.showBrushTuning) {
                    uiState.update { it.copy(showColorPicker = false, showBrushTuning = false) }
                }
                val pointerId = event.getPointerId(actionIndex)
                val toolType = event.getToolType(actionIndex)
                val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS ||
                    toolType == MotionEvent.TOOL_TYPE_ERASER
                strokePointerId = pointerId
                strokeIsStylus = isStylus
                strokeActive = true
                twoFingerActive = false

                val sx = event.getX(actionIndex)
                val sy = event.getY(actionIndex)
                val cx = screenToCanvasX(sx, sy)
                val cy = screenToCanvasY(sx, sy)
                val pressure = normalizePressure(event.getPressure(actionIndex), isStylus)
                val tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, actionIndex))
                val azimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION, actionIndex)
                val ts = event.eventTime.toDouble()

                val cur = uiState.value
                val slot = cur.activeSlot
                val brushMode = if (toolType == MotionEvent.TOOL_TYPE_ERASER) {
                    NativeEngineBridge.BRUSH_ERASER
                } else {
                    slot.brushMode
                }

                // Capture immutable primitives onto the GL thread with zero MotionEvent retention
                val colorArgb = cur.activeColorArgb
                val size = cur.brushSize
                val opacity = cur.brushOpacity
                val hardness = slot.defaultHardness
                val spacing = slot.defaultSpacing
                val layerId = cur.snapshot.activeLayerId
                glHandler.post {
                    bridge.beginStroke(
                        layerId = layerId,
                        argb = colorArgb,
                        size = size,
                        opacity = opacity,
                        hardness = hardness,
                        spacing = spacing,
                        brushMode = brushMode,
                        x = cx,
                        y = cy,
                        pressure = pressure,
                        tilt = tilt,
                        azimuth = azimuth,
                        timestampMs = ts,
                    )
                    requestRender()
                }
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                if (!strokeActive) return false
                val pIndex = event.findPointerIndex(strokePointerId)
                if (pIndex < 0) return false

                // Drain historical samples + current sample into pre-allocated direct ByteBuffer
                val baseTs = event.eventTime.toDouble()
                val toolType = event.getToolType(pIndex)
                val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS ||
                    toolType == MotionEvent.TOOL_TYPE_ERASER
                val historyCount = event.historySize
                var writeCount = 0

                for (h in 0 until historyCount) {
                    if (writeCount >= NativeEngineBridge.MOTION_BATCH_CAPACITY) break
                    val hx = event.getHistoricalX(pIndex, h)
                    val hy = event.getHistoricalY(pIndex, h)
                    val hp = normalizePressure(event.getHistoricalPressure(pIndex, h), isStylus)
                    val ht = normalizeTilt(event.getHistoricalAxisValue(MotionEvent.AXIS_TILT, pIndex, h))
                    val ha = event.getHistoricalAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex, h)
                    val hDt = (event.getHistoricalEventTime(h).toDouble() - baseTs).toFloat()
                    bridge.writeMotionSample(
                        index = writeCount,
                        x = screenToCanvasX(hx, hy),
                        y = screenToCanvasY(hx, hy),
                        pressure = hp,
                        tilt = ht,
                        azimuth = ha,
                        dtMs = hDt,
                        toolType = toolType,
                        action = MotionEvent.ACTION_MOVE,
                    )
                    writeCount++
                }

                if (writeCount < NativeEngineBridge.MOTION_BATCH_CAPACITY) {
                    val sx = event.getX(pIndex)
                    val sy = event.getY(pIndex)
                    bridge.writeMotionSample(
                        index = writeCount,
                        x = screenToCanvasX(sx, sy),
                        y = screenToCanvasY(sx, sy),
                        pressure = normalizePressure(event.getPressure(pIndex), isStylus),
                        tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, pIndex)),
                        azimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex),
                        dtMs = 0f,
                        toolType = toolType,
                        action = MotionEvent.ACTION_MOVE,
                    )
                    writeCount++
                }

                val count = writeCount
                glHandler.post {
                    bridge.pushMotionBatch(count, baseTs)
                    requestRender()
                }
                return true
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (strokeActive) {
                    finishActiveStroke()
                }
                twoFingerActive = false
                view.performClick()
                return true
            }

            MotionEvent.ACTION_POINTER_UP -> {
                val upId = event.getPointerId(actionIndex)
                if (upId == strokePointerId && strokeActive) {
                    finishActiveStroke()
                }
                if (event.pointerCount <= 2) {
                    twoFingerActive = false
                }
                return true
            }
        }
        return false
    }

    private fun handleTwoFingerTransform(event: MotionEvent) {
        val x0 = event.getX(0)
        val y0 = event.getY(0)
        val x1 = event.getX(1)
        val y1 = event.getY(1)
        val midX = (x0 + x1) * 0.5f
        val midY = (y0 + y1) * 0.5f
        val span = hypot(x1 - x0, y1 - y0).coerceAtLeast(1f)
        val angle = atan2(y1 - y0, x1 - x0)

        if (!twoFingerActive) {
            twoFingerActive = true
            lastMidX = midX
            lastMidY = midY
            lastSpan = span
            lastAngle = angle
            return
        }

        val scaleFactor = span / lastSpan
        val newZoom = (zoom * scaleFactor).coerceIn(0.08f, 12f)
        val actualScale = newZoom / zoom
        val dAngle = angle - lastAngle

        panX += (midX - lastMidX)
        panY += (midY - lastMidY)
        // Zoom around pinch midpoint
        val dx = midX - (viewportWidth * 0.5f + panX)
        val dy = midY - (viewportHeight * 0.5f + panY)
        panX -= dx * (actualScale - 1f)
        panY -= dy * (actualScale - 1f)
        zoom = newZoom
        rotationRad += dAngle

        lastMidX = midX
        lastMidY = midY
        lastSpan = span
        lastAngle = angle
        requestRender()
    }

    private fun finishActiveStroke() {
        strokeActive = false
        strokeIsStylus = false
        strokePointerId = MotionEvent.INVALID_POINTER_ID
        glHandler.post {
            bridge.endStroke()
            requestRender()
            emitSnapshot()
        }
    }

    private fun cancelActiveStroke() {
        finishActiveStroke()
    }

    private fun screenToCanvasX(sx: Float, sy: Float): Float {
        val snap = uiState.value.snapshot
        val relX = (sx - viewportWidth * 0.5f - panX) / zoom
        val relY = (sy - viewportHeight * 0.5f - panY) / zoom
        val c = cos(-rotationRad)
        val s = sin(-rotationRad)
        return (relX * c - relY * s) + snap.canvasWidth * 0.5f
    }

    private fun screenToCanvasY(sx: Float, sy: Float): Float {
        val snap = uiState.value.snapshot
        val relX = (sx - viewportWidth * 0.5f - panX) / zoom
        val relY = (sy - viewportHeight * 0.5f - panY) / zoom
        val c = cos(-rotationRad)
        val s = sin(-rotationRad)
        return (relX * s + relY * c) + snap.canvasHeight * 0.5f
    }

    private fun normalizePressure(raw: Float, isStylus: Boolean): Float {
        return if (isStylus) raw.coerceIn(0.02f, 1.0f) else raw.coerceIn(0.25f, 1.0f)
    }

    private fun normalizeTilt(rawRad: Float): Float {
        return (rawRad / (PI.toFloat() * 0.5f)).coerceIn(0f, 1f)
    }

    private fun fitCanvasToViewport() {
        val snap = bridge.readSnapshot()
        val pad = 0.90f
        val fitX = (viewportWidth * pad) / snap.canvasWidth.coerceAtLeast(1)
        val fitY = (viewportHeight * pad) / snap.canvasHeight.coerceAtLeast(1)
        zoom = minOf(fitX, fitY).coerceIn(0.08f, 4f)
        panX = 0f
        panY = 0f
        rotationRad = 0f
        requestRender()
    }

    private fun requestRender() {
        needsFrame = true
        scheduleFrame()
    }

    private fun scheduleFrame() {
        if (frameScheduled || !activityResumed || !surfaceReady) return
        val ch = choreographer ?: return
        frameScheduled = true
        ch.postFrameCallback(frameCallback)
    }

    private fun emitSnapshot() {
        val snap = bridge.readSnapshot()
        val layers = bridge.readLayers()
        uiState.update { it.copy(snapshot = snap, layers = layers) }
    }

    private fun scanWatchFolder() {
        ioExecutor.execute {
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                "AtelierTouch/Brushes",
            )
            val json = bridge.scanBrushFolder(dir.absolutePath)
            val count = try {
                JSONArray(json).length()
            } catch (_: Throwable) {
                0
            }
            uiState.update { it.copy(brushFileCount = count) }
        }
    }

    private fun exportArtwork(share: Boolean) {
        uiState.update { it.copy(exportStatus = "Exporting…") }
        ioExecutor.execute {
            try {
                val snap = bridge.readSnapshot()
                val bmp = Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888)
                val ok = bridge.exportToBitmap(bmp)
                if (!ok) {
                    bmp.recycle()
                    uiState.update { it.copy(exportStatus = "Export failed") }
                    return@execute
                }
                val fileName = "atelier_${System.currentTimeMillis()}.png"
                if (share) {
                    val shareDir = File(cacheDir, "AtelierShare").apply { mkdirs() }
                    val outFile = File(shareDir, fileName)
                    FileOutputStream(outFile).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    bmp.recycle()
                    val uri: Uri = FileProvider.getUriForFile(
                        this,
                        "$packageName.fileprovider",
                        outFile,
                    )
                    runOnUiThread {
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "image/png"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivity(Intent.createChooser(intent, "Share Atelier Touch artwork"))
                        uiState.update { it.copy(exportStatus = "") }
                    }
                } else {
                    val values = ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/AtelierTouch")
                            put(MediaStore.Images.Media.IS_PENDING, 1)
                        }
                    }
                    val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                    if (uri != null) {
                        contentResolver.openOutputStream(uri)?.use {
                            bmp.compress(Bitmap.CompressFormat.PNG, 100, it)
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            values.clear()
                            values.put(MediaStore.Images.Media.IS_PENDING, 0)
                            contentResolver.update(uri, values, null, null)
                        }
                        uiState.update { it.copy(exportStatus = "Saved to Pictures/AtelierTouch") }
                    } else {
                        uiState.update { it.copy(exportStatus = "MediaStore unavailable") }
                    }
                    bmp.recycle()
                }
            } catch (t: Throwable) {
                Log.e(TAG, "Export failed", t)
                uiState.update { it.copy(exportStatus = "Export error") }
            }
        }
    }

    private fun verifyOpenGlEs3Support(): Boolean {
        return try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val reqOk = (am?.deviceConfigurationInfo?.reqGlEsVersion ?: 0) >= 0x30000
            val dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
            val version = IntArray(2)
            val eglOk = dpy != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(dpy, version, 0, version, 1)
            reqOk && eglOk
        } catch (_: Throwable) {
            false
        }
    }

    private fun performSubtleHaptic(view: View) {
        try {
            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                vibrator?.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK))
            }
        } catch (_: Throwable) {
            // Optional haptic hardware
        }
    }

    override fun onResume() {
        super.onResume()
        activityResumed = true
        applyImmersiveFullscreen()
        glHandler.post { requestRender() }
    }

    override fun onPause() {
        activityResumed = false
        glHandler.post {
            choreographer?.removeFrameCallback(frameCallback)
            frameScheduled = false
        }
        super.onPause()
    }

    override fun onDestroy() {
        activityResumed = false
        surfaceReady = false
        ioExecutor.shutdown()
        glHandler.post {
            choreographer?.removeFrameCallback(frameCallback)
            bridge.onSurfaceDestroyed()
            bridge.destroy()
            glThread.quitSafely()
        }
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveFullscreen()
    }

    private fun applyImmersiveFullscreen() {
        try {
            WindowCompat.setDecorFitsSystemWindows(window, false)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                window.attributes = window.attributes.apply {
                    layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
            WindowCompat.getInsetsController(window, window.decorView)?.apply {
                isAppearanceLightStatusBars = false
                isAppearanceLightNavigationBars = false
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
        } catch (t: Throwable) {
            Log.w(TAG, "applyImmersiveFullscreen skipped", t)
        }
    }

    companion object {
        private const val TAG = "AtelierMain"
    }
}
