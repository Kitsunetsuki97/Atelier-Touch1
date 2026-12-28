package com.ateliertouch.studio

import android.app.ActivityManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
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
 * Pure native Android canvas host (standalone Kotlin + Jetpack Compose + C++20/NDK runtime).
 * Drives a hardware-accelerated SurfaceView / EGL14 OpenGL ES 3.x dirty-tile renderer
 * via Choreographer on a dedicated render thread with zero-allocation JNI MotionEvent batching.
 */
class MainActivity : ComponentActivity(), SurfaceHolder.Callback {

    private lateinit var bridge: NativeEngineBridge
    private lateinit var surfaceView: SurfaceView
    private lateinit var prefs: SharedPreferences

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

    // GPU camera transform
    @Volatile private var panX = 0f
    @Volatile private var panY = 0f
    @Volatile private var zoom = 0.42f
    @Volatile private var rotationRad = 0f
    @Volatile private var viewFlipX = false
    private var fittedOnce = false

    // Active stroke, tool, & multi-touch gesture tracking (UI thread)
    private var strokeActive = false
    private var strokePointerId = MotionEvent.INVALID_POINTER_ID
    private var strokeIsStylus = false
    private var activeGestureToolMode = ToolMode.BRUSH
    private var shapeStartCanvasX = 0f
    private var shapeStartCanvasY = 0f

    // 2-finger pinch/pan/rotate & 2/3-finger tap undo/redo tracking
    private var twoFingerActive = false
    private var lastMidX = 0f
    private var lastMidY = 0f
    private var lastSpan = 0f
    private var lastAngle = 0f
    private var multiTapStartMs = 0L
    private var multiTapMaxPointers = 0
    private var multiTapMoved = false
    private var multiTapStartX0 = 0f
    private var multiTapStartY0 = 0f
    private var multiTapSlopPx = 36f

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
        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        multiTapSlopPx = 22f * resources.displayMetrics.density
        glHandler = Handler(glThread.looper)
        bridge = NativeEngineBridge()

        val gles3Ok = verifyOpenGlEs3Support()
        Log.i(TAG, "Atelier Native starting: ABI=${bridge.getAbi()}, GLES3=$gles3Ok")

        loadPreferencesIntoState()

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
                    onSelectDockIndex = { idx ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            val preset = cur.dockSlots.getOrElse(idx) { cur.dockSlots.first() }
                            cur.copy(
                                activeDockIndex = idx,
                                activeToolMode = ToolMode.BRUSH,
                                brushSize = preset.defaultSize,
                                brushOpacity = preset.defaultOpacity,
                                brushHardness = preset.defaultHardness,
                                brushSpacing = preset.defaultSpacing,
                                showBrushTuning = false,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                            )
                        }
                        savePreferences()
                    },
                    onAssignBrushToActiveSlot = { preset ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            val nextSlots = cur.dockSlots.toMutableList()
                            if (cur.activeDockIndex in nextSlots.indices) {
                                nextSlots[cur.activeDockIndex] = preset
                            }
                            cur.copy(
                                dockSlots = nextSlots,
                                activeToolMode = ToolMode.BRUSH,
                                brushSize = preset.defaultSize,
                                brushOpacity = preset.defaultOpacity,
                                brushHardness = preset.defaultHardness,
                                brushSpacing = preset.defaultSpacing,
                                showBrushLibrary = false,
                            )
                        }
                        savePreferences()
                    },
                    onSelectToolMode = { mode ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            cur.copy(
                                activeToolMode = mode,
                                showBrushTuning = if (mode == ToolMode.FILL) true else false,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                                eyedropperPreview = null,
                            )
                        }
                    },
                    onSelectShapeKind = { kind ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            if (kind == null) {
                                cur.copy(activeToolMode = ToolMode.BRUSH, showShapesPopover = false)
                            } else {
                                cur.copy(
                                    activeToolMode = ToolMode.SHAPE,
                                    activeShapeKind = kind,
                                    showShapesPopover = false,
                                )
                            }
                        }
                    },
                    onColorChanged = { argb ->
                        uiState.update { it.copy(activeColorArgb = argb) }
                    },
                    onCommitRecentColor = { argb ->
                        uiState.update { cur ->
                            val next = listOf(argb) + cur.recentColors.filter { (it and 0x00FFFFFF) != (argb and 0x00FFFFFF) }
                            cur.copy(recentColors = next.take(8))
                        }
                        savePreferences()
                    },
                    onDishColorBChanged = { argb ->
                        uiState.update { it.copy(dishColorB = argb) }
                        savePreferences()
                    },
                    onMixColorsKM = { a, b, t ->
                        bridge.mixColorsKM(a, b, t)
                    },
                    onSizeChanged = { size -> uiState.update { it.copy(brushSize = size) } },
                    onOpacityChanged = { op -> uiState.update { it.copy(brushOpacity = op) } },
                    onHardnessChanged = { h -> uiState.update { it.copy(brushHardness = h) } },
                    onSpacingChanged = { sp -> uiState.update { it.copy(brushSpacing = sp) } },
                    onFillToleranceChanged = { tol -> uiState.update { it.copy(fillTolerance = tol) } },
                    onToggleBrushTuning = {
                        uiState.update {
                            it.copy(
                                showBrushTuning = !it.showBrushTuning,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                            )
                        }
                    },
                    onToggleBrushLibrary = {
                        performSubtleHaptic(this)
                        uiState.update {
                            it.copy(
                                showBrushLibrary = !it.showBrushLibrary,
                                showColorPicker = false,
                                showBrushTuning = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                            )
                        }
                    },
                    onToggleColorPicker = {
                        uiState.update {
                            it.copy(
                                showColorPicker = !it.showColorPicker,
                                showBrushTuning = false,
                                showBrushLibrary = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                            )
                        }
                    },
                    onToggleLayersDrawer = {
                        performSubtleHaptic(this)
                        glHandler.post { emitSnapshot() }
                        uiState.update {
                            it.copy(
                                showLayersDrawer = !it.showLayersDrawer,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                            )
                        }
                    },
                    onSelectDrawerTab = { tab ->
                        uiState.update { it.copy(drawerTab = tab) }
                    },
                    onToggleGuidesPopover = {
                        uiState.update {
                            it.copy(
                                showGuidesPopover = !it.showGuidesPopover,
                                showShapesPopover = false,
                                showStabilizerPopover = false,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showBrushTuning = false,
                            )
                        }
                    },
                    onToggleShapesPopover = {
                        uiState.update {
                            it.copy(
                                showShapesPopover = !it.showShapesPopover,
                                showGuidesPopover = false,
                                showStabilizerPopover = false,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showBrushTuning = false,
                            )
                        }
                    },
                    onToggleStabilizerPopover = {
                        uiState.update {
                            it.copy(
                                showStabilizerPopover = !it.showStabilizerPopover,
                                showGuidesPopover = false,
                                showShapesPopover = false,
                                showColorPicker = false,
                                showBrushLibrary = false,
                                showBrushTuning = false,
                            )
                        }
                    },
                    onSelectSymmetry = { mode ->
                        performSubtleHaptic(this)
                        glHandler.post {
                            bridge.setSymmetryMode(mode)
                            requestRender()
                            emitSnapshot()
                        }
                        prefs.edit().putInt(KEY_SYMMETRY, mode).apply()
                    },
                    onStabilizerChanged = { amount ->
                        glHandler.post {
                            bridge.setStabilizer(amount)
                            emitSnapshot()
                        }
                        prefs.edit().putFloat(KEY_STABILIZER, amount).apply()
                    },
                    onPressureGammaChanged = { gamma ->
                        performSubtleHaptic(this)
                        glHandler.post {
                            bridge.setPressureGamma(gamma)
                            emitSnapshot()
                        }
                        prefs.edit().putFloat(KEY_PRESSURE_GAMMA, gamma).apply()
                    },
                    onFlipViewX = {
                        performSubtleHaptic(this)
                        val next = !viewFlipX
                        viewFlipX = next
                        uiState.update { it.copy(flippedViewX = next) }
                        glHandler.post {
                            bridge.setViewFlipX(next)
                            requestRender()
                        }
                    },
                    onUndo = { performUndo(this) },
                    onRedo = { performRedo(this) },
                    onResetView = {
                        glHandler.post { fitCanvasToViewport() }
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
                    onDuplicateLayer = { layerId ->
                        glHandler.post {
                            bridge.duplicateLayer(layerId)
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onMergeLayerDown = { layerId ->
                        glHandler.post {
                            bridge.mergeLayerDown(layerId)
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onReorderLayer = { fromIdx, toIdx ->
                        glHandler.post {
                            bridge.reorderLayer(fromIdx, toIdx)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onFlipLayerHorizontal = { layerId ->
                        glHandler.post {
                            bridge.flipLayerHorizontal(layerId)
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onFlipLayerVertical = { layerId ->
                        glHandler.post {
                            bridge.flipLayerVertical(layerId)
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
                    onLayerBlendModeChanged = { layerId, blendMode ->
                        glHandler.post {
                            bridge.setLayerBlendMode(layerId, blendMode)
                            requestRender()
                            emitSnapshot()
                        }
                    },
                    onLayerAlphaLockChanged = { layerId, locked ->
                        glHandler.post {
                            bridge.setLayerAlphaLock(layerId, locked)
                            emitSnapshot()
                        }
                    },
                    onLayerClippedChanged = { layerId, clipped ->
                        glHandler.post {
                            bridge.setLayerClipped(layerId, clipped)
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
                        prefs.edit().putInt(KEY_PAPER_PRESET, preset).apply()
                        performSubtleHaptic(this)
                    },
                    onPaperStrengthChanged = { strength ->
                        glHandler.post {
                            bridge.setPaperStrength(strength)
                            requestRender()
                            emitSnapshot()
                        }
                        prefs.edit().putFloat(KEY_PAPER_STRENGTH, strength).apply()
                    },
                    onSelectBackground = { argb, transparent ->
                        glHandler.post {
                            bridge.setBackground(argb, transparent)
                            requestRender()
                            emitSnapshot()
                        }
                        prefs.edit()
                            .putInt(KEY_BG_ARGB, argb)
                            .putBoolean(KEY_BG_TRANSPARENT, transparent)
                            .apply()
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
                    cur.showBrushLibrary -> uiState.update { it.copy(showBrushLibrary = false) }
                    cur.showBrushTuning -> uiState.update { it.copy(showBrushTuning = false) }
                    cur.showGuidesPopover -> uiState.update { it.copy(showGuidesPopover = false) }
                    cur.showShapesPopover -> uiState.update { it.copy(showShapesPopover = false) }
                    cur.showStabilizerPopover -> uiState.update { it.copy(showStabilizerPopover = false) }
                    cur.showLayersDrawer -> uiState.update { it.copy(showLayersDrawer = false) }
                    cur.activeToolMode != ToolMode.BRUSH -> uiState.update { it.copy(activeToolMode = ToolMode.BRUSH) }
                    else -> moveTaskToBack(true)
                }
            }
        })

        applyImmersiveFullscreen()
        glHandler.post {
            choreographer = Choreographer.getInstance()
            applySavedEngineSettings()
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

        // Track 2-finger / 3-finger quick tap (Undo / Redo) alongside transform gestures
        if (!strokeIsStylus) {
            if (actionMasked == MotionEvent.ACTION_POINTER_DOWN) {
                if (multiTapMaxPointers == 0) {
                    multiTapStartMs = event.eventTime
                    multiTapMoved = false
                    multiTapStartX0 = event.getX(0)
                    multiTapStartY0 = event.getY(0)
                }
                multiTapMaxPointers = maxOf(multiTapMaxPointers, event.pointerCount)
            }
            if (event.pointerCount >= 2) {
                if (strokeActive) {
                    cancelActiveStroke()
                }
                if (hypot(event.getX(0) - multiTapStartX0, event.getY(0) - multiTapStartY0) > multiTapSlopPx) {
                    multiTapMoved = true
                }
                handleTwoFingerTransform(event)
                return true
            }
        }

        when (actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val cur = uiState.value
                if (cur.showColorPicker || cur.showBrushTuning || cur.showBrushLibrary ||
                    cur.showGuidesPopover || cur.showShapesPopover || cur.showStabilizerPopover
                ) {
                    uiState.update {
                        it.copy(
                            showColorPicker = false,
                            showBrushTuning = false,
                            showBrushLibrary = false,
                            showGuidesPopover = false,
                            showShapesPopover = false,
                            showStabilizerPopover = false,
                        )
                    }
                }
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false

                val pointerId = event.getPointerId(actionIndex)
                val toolType = event.getToolType(actionIndex)
                val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS ||
                    toolType == MotionEvent.TOOL_TYPE_ERASER
                strokePointerId = pointerId
                strokeIsStylus = isStylus

                val sx = event.getX(actionIndex)
                val sy = event.getY(actionIndex)
                val cx = screenToCanvasX(sx, sy)
                val cy = screenToCanvasY(sx, sy)
                activeGestureToolMode = if (toolType == MotionEvent.TOOL_TYPE_ERASER) {
                    ToolMode.BRUSH
                } else {
                    cur.activeToolMode
                }

                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        sampleColorAndPreview(sx, sy, cx.toInt(), cy.toInt())
                        return true
                    }
                    ToolMode.FILL -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.SHAPE -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.BRUSH -> {
                        strokeActive = true
                        val pressure = normalizePressure(event.getPressure(actionIndex), isStylus)
                        val tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, actionIndex))
                        val azimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION, actionIndex)
                        val ts = event.eventTime.toDouble()

                        val preset = cur.activePreset
                        val brushMode = if (toolType == MotionEvent.TOOL_TYPE_ERASER) {
                            NativeEngineBridge.BRUSH_ERASER
                        } else {
                            preset.brushMode
                        }

                        val colorArgb = cur.activeColorArgb
                        val size = cur.brushSize
                        val opacity = cur.brushOpacity
                        val hardness = cur.brushHardness
                        val spacing = cur.brushSpacing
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
                }
            }

            MotionEvent.ACTION_MOVE -> {
                val pIndex = event.findPointerIndex(strokePointerId)
                if (pIndex < 0) return false
                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        val sx = event.getX(pIndex)
                        val sy = event.getY(pIndex)
                        sampleColorAndPreview(sx, sy, screenToCanvasX(sx, sy).toInt(), screenToCanvasY(sx, sy).toInt())
                        return true
                    }
                    ToolMode.FILL, ToolMode.SHAPE -> return true
                    ToolMode.BRUSH -> {
                        if (!strokeActive) return false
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
                }
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (actionMasked == MotionEvent.ACTION_UP && multiTapMaxPointers >= 2 && !multiTapMoved) {
                    val elapsed = event.eventTime - multiTapStartMs
                    if (elapsed in 1..280) {
                        if (multiTapMaxPointers == 2) performUndo(view)
                        else if (multiTapMaxPointers >= 3) performRedo(view)
                    }
                } else if (actionMasked == MotionEvent.ACTION_UP) {
                    val pIndex = event.findPointerIndex(strokePointerId).coerceAtLeast(0)
                    val sx = event.getX(pIndex)
                    val sy = event.getY(pIndex)
                    val cx = screenToCanvasX(sx, sy)
                    val cy = screenToCanvasY(sx, sy)
                    val cur = uiState.value

                    when (activeGestureToolMode) {
                        ToolMode.EYEDROPPER -> {
                            val sampled = cur.eyedropperColor
                            uiState.update { state ->
                                val nextRecent = listOf(sampled) + state.recentColors.filter {
                                    (it and 0x00FFFFFF) != (sampled and 0x00FFFFFF)
                                }
                                state.copy(
                                    activeColorArgb = sampled,
                                    recentColors = nextRecent.take(8),
                                    activeToolMode = ToolMode.BRUSH,
                                    eyedropperPreview = null,
                                )
                            }
                            savePreferences()
                            performSubtleHaptic(view)
                        }
                        ToolMode.FILL -> {
                            val layerId = cur.snapshot.activeLayerId
                            val argb = cur.activeColorArgb
                            val tol = cur.fillTolerance
                            val opacity = cur.brushOpacity
                            glHandler.post {
                                if (bridge.fillAt(layerId, cx.toInt(), cy.toInt(), argb, tol, opacity)) {
                                    requestRender()
                                    emitSnapshot()
                                }
                            }
                            performSubtleHaptic(view)
                        }
                        ToolMode.SHAPE -> {
                            val layerId = cur.snapshot.activeLayerId
                            val kind = cur.activeShapeKind
                            val argb = cur.activeColorArgb
                            val size = cur.brushSize
                            val opacity = cur.brushOpacity
                            val hardness = cur.brushHardness
                            val x0 = shapeStartCanvasX
                            val y0 = shapeStartCanvasY
                            glHandler.post {
                                if (bridge.drawShape(layerId, kind, argb, size, opacity, hardness, x0, y0, cx, cy)) {
                                    requestRender()
                                    emitSnapshot()
                                }
                            }
                            performSubtleHaptic(view)
                        }
                        ToolMode.BRUSH -> {
                            if (strokeActive) finishActiveStroke()
                        }
                    }
                } else {
                    if (strokeActive) finishActiveStroke()
                    uiState.update { it.copy(eyedropperPreview = null) }
                }
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false
                strokeIsStylus = false
                strokePointerId = MotionEvent.INVALID_POINTER_ID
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

    private fun sampleColorAndPreview(sx: Float, sy: Float, cx: Int, cy: Int) {
        glHandler.post {
            val sampled = bridge.sampleColorAt(cx, cy)
            uiState.update { it.copy(eyedropperPreview = Pair(sx, sy), eyedropperColor = sampled) }
        }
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

    private fun performUndo(view: View) {
        glHandler.post {
            if (bridge.undoTiles() > 0) {
                requestRender()
                emitSnapshot()
            }
        }
        performSubtleHaptic(view)
    }

    private fun performRedo(view: View) {
        glHandler.post {
            if (bridge.redoTiles() > 0) {
                requestRender()
                emitSnapshot()
            }
        }
        performSubtleHaptic(view)
    }

    private fun screenToCanvasX(sx: Float, sy: Float): Float {
        val snap = uiState.value.snapshot
        val relX = (sx - viewportWidth * 0.5f - panX) / zoom
        val relY = (sy - viewportHeight * 0.5f - panY) / zoom
        val c = cos(-rotationRad)
        val s = sin(-rotationRad)
        val unrotX = relX * c - relY * s
        return (if (viewFlipX) -unrotX else unrotX) + snap.canvasWidth * 0.5f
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
        val pad = 0.88f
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

    private fun loadPreferencesIntoState() {
        val savedSlotsRaw = prefs.getString(KEY_DOCK_SLOTS, null)
        val dockSlots = if (savedSlotsRaw.isNullOrBlank()) {
            BrushCatalog.DEFAULT_DOCK
        } else {
            val ids = savedSlotsRaw.split(",").mapNotNull { BrushCatalog.byId(it.trim()) }
            if (ids.size == 5) ids else BrushCatalog.DEFAULT_DOCK
        }
        val activeIdx = prefs.getInt(KEY_ACTIVE_DOCK_IDX, 0).coerceIn(0, 4)
        val activePreset = dockSlots[activeIdx]
        val activeColor = prefs.getInt(KEY_ACTIVE_COLOR, 0xFF1A1A1E.toInt())
        val dishB = prefs.getInt(KEY_DISH_COLOR_B, 0xFF2E5C8A.toInt())
        val recentRaw = prefs.getString(KEY_RECENT_COLORS, null)
        val recent = if (recentRaw.isNullOrBlank()) {
            uiState.value.recentColors
        } else {
            recentRaw.split(",").mapNotNull { it.toIntOrNull() }.take(8).ifEmpty { uiState.value.recentColors }
        }
        uiState.update {
            it.copy(
                dockSlots = dockSlots,
                activeDockIndex = activeIdx,
                activeColorArgb = activeColor,
                dishColorB = dishB,
                recentColors = recent,
                brushSize = activePreset.defaultSize,
                brushOpacity = activePreset.defaultOpacity,
                brushHardness = activePreset.defaultHardness,
                brushSpacing = activePreset.defaultSpacing,
            )
        }
    }

    private fun applySavedEngineSettings() {
        bridge.setPaperPreset(prefs.getInt(KEY_PAPER_PRESET, NativeEngineBridge.PAPER_COLD_PRESS))
        bridge.setPaperStrength(prefs.getFloat(KEY_PAPER_STRENGTH, 0.72f))
        bridge.setBackground(
            prefs.getInt(KEY_BG_ARGB, 0xFFF7F3EA.toInt()),
            prefs.getBoolean(KEY_BG_TRANSPARENT, false),
        )
        bridge.setSymmetryMode(prefs.getInt(KEY_SYMMETRY, NativeEngineBridge.SYMMETRY_OFF))
        bridge.setStabilizer(prefs.getFloat(KEY_STABILIZER, 0.25f))
        bridge.setPressureGamma(prefs.getFloat(KEY_PRESSURE_GAMMA, 1.0f))
    }

    private fun savePreferences() {
        val s = uiState.value
        prefs.edit()
            .putString(KEY_DOCK_SLOTS, s.dockSlots.joinToString(",") { it.id })
            .putInt(KEY_ACTIVE_DOCK_IDX, s.activeDockIndex)
            .putInt(KEY_ACTIVE_COLOR, s.activeColorArgb)
            .putInt(KEY_DISH_COLOR_B, s.dishColorB)
            .putString(KEY_RECENT_COLORS, s.recentColors.joinToString(","))
            .apply()
    }

    private fun scanWatchFolder() {
        ioExecutor.execute {
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                "AtelierTouch/Brushes",
            )
            val json = bridge.scanBrushFolder(dir.absolutePath)
            val names = mutableListOf<String>()
            try {
                val arr = JSONArray(json)
                for (i in 0 until arr.length()) {
                    val item = arr.opt(i)
                    when (item) {
                        is String -> if (item.isNotBlank()) names.add(item)
                        is org.json.JSONObject -> {
                            val name = item.optString("name").ifBlank { item.optString("path") }
                            if (name.isNotBlank()) names.add(name)
                        }
                    }
                }
            } catch (_: Throwable) {
                // Keep empty list when folder is unreadable
            }
            uiState.update { it.copy(brushFileCount = names.size, brushFileNames = names) }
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
        private const val PREFS_NAME = "atelier_studio_prefs"
        private const val KEY_DOCK_SLOTS = "dock_slots"
        private const val KEY_ACTIVE_DOCK_IDX = "active_dock_idx"
        private const val KEY_ACTIVE_COLOR = "active_color"
        private const val KEY_DISH_COLOR_B = "dish_color_b"
        private const val KEY_RECENT_COLORS = "recent_colors"
        private const val KEY_PAPER_PRESET = "paper_preset"
        private const val KEY_PAPER_STRENGTH = "paper_strength"
        private const val KEY_BG_ARGB = "bg_argb"
        private const val KEY_BG_TRANSPARENT = "bg_transparent"
        private const val KEY_SYMMETRY = "symmetry_mode"
        private const val KEY_STABILIZER = "stabilizer"
        private const val KEY_PRESSURE_GAMMA = "pressure_gamma"
    }
}
