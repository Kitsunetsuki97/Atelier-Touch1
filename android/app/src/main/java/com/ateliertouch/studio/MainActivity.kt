package com.ateliertouch.studio

import android.app.ActivityManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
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
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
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
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/**
 * Pure native Android canvas host (Kotlin + Jetpack Compose + C++20/NDK GLES 3.x).
 * Zero browser container, zero JS bridge, zero dist asset staging.
 */
class MainActivity : ComponentActivity(), SurfaceHolder.Callback {

    private lateinit var bridge: NativeEngineBridge
    private lateinit var surfaceView: SurfaceView
    private lateinit var prefs: SharedPreferences

    private val glThread = HandlerThread("AtelierGL").apply { start() }
    private lateinit var glHandler: Handler
    private val mainHandler = Handler(Looper.getMainLooper())
    private var choreographer: Choreographer? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private val uiState = MutableStateFlow(StudioUiState())

    // Surface & render state
    @Volatile private var surfaceReady = false
    @Volatile private var activityResumed = false
    @Volatile private var viewportWidth = 1
    @Volatile private var viewportHeight = 1
    @Volatile private var frameScheduled = false
    @Volatile private var needsFrame = true

    // Camera transform
    @Volatile private var panX = 0f
    @Volatile private var panY = 0f
    @Volatile private var zoom = 0.42f
    @Volatile private var rotationRad = 0f
    @Volatile private var viewFlipX = false
    private var fittedOnce = false

    // Active stroke / gesture state
    private var strokeActive = false
    private var strokePointerId = MotionEvent.INVALID_POINTER_ID
    private var strokeIsStylus = false
    private var sawStylusThisSession = false
    private var activeGestureToolMode = ToolMode.BRUSH
    private var shapeStartCanvasX = 0f
    private var shapeStartCanvasY = 0f
    private var lastLiquifyCanvasX = 0f
    private var lastLiquifyCanvasY = 0f
    private val lassoPts = ArrayList<Float>(128)
    private val strokeGeoPts = ArrayList<Float>(256)
    private val strokeXypPts = ArrayList<Float>(384)

    // 2-finger pinch/pan/rotate & 2/3-finger tap undo/redo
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

    private var lastSnapshotEmitMs = 0L
    private var lastTimelapseCaptureMs = 0L
    private var toastClearRunnable: Runnable? = null
    private var animTickRunnable: Runnable? = null
    private var poseTimerRunnable: Runnable? = null
    private var lastReportedRotationDeg = 0f

    private val pickAbrLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    contentResolver.openInputStream(uri)?.use { stream ->
                        val items = StudioPresets.parseAbrSummary(stream)
                        mainHandler.post {
                            uiState.update { it.copy(abrImportedCount = it.abrImportedCount + items.size) }
                            showToast("Parsed ${items.size} .ABR brush tip(s)")
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "ABR import failed", t)
                    mainHandler.post { showToast("Could not read brush pack") }
                }
            }
        }
    }

    private val pickPsdLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    if (bytes != null && bytes.isNotEmpty()) {
                        glHandler.post {
                            val count = bridge.importPsdBytes(bytes)
                            if (count > 0) {
                                fittedOnce = false
                                requestRender()
                                emitSnapshot()
                                mainHandler.post { showToast("Imported $count layer(s) from .PSD") }
                            } else {
                                mainHandler.post { showToast("Unsupported or corrupt .PSD") }
                            }
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "PSD import failed", t)
                    mainHandler.post { showToast("Could not import .PSD") }
                }
            }
        }
    }

    private val pickReferenceLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    contentResolver.openInputStream(uri)?.use { stream ->
                        val decoded = BitmapFactory.decodeStream(stream)
                        if (decoded != null) {
                            val maxDim = 1024
                            val scale = minOf(maxDim.toFloat() / decoded.width, maxDim.toFloat() / decoded.height, 1f)
                            val scaled = if (scale < 1f) {
                                Bitmap.createScaledBitmap(
                                    decoded,
                                    (decoded.width * scale).toInt().coerceAtLeast(1),
                                    (decoded.height * scale).toInt().coerceAtLeast(1),
                                    true,
                                )
                            } else decoded
                            mainHandler.post {
                                uiState.update {
                                    it.copy(reference = it.reference.copy(visible = true, bitmap = scaled))
                                }
                                showToast("Reference image loaded")
                            }
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "Reference load failed", t)
                    mainHandler.post { showToast("Could not load image") }
                }
            }
        }
    }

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
        val abi = bridge.getAbi()
        val (installedName, installedCode) = readInstalledAppVersion()
        uiState.update { it.copy(abi = abi, appVersionName = installedName, appVersionCode = installedCode) }
        Log.i(TAG, "Atelier Native v$installedName (#$installedCode) starting: ABI=$abi, GLES3=$gles3Ok")

        loadPreferencesIntoState()
        loadGalleryIndex()
        loadFeedbackHistory()
        checkForUpdates(force = false)

        val root = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(if (uiState.value.themeMode == StudioThemeMode.LIGHT) 0xFFECEEF2.toInt() else 0xFF121215.toInt())
        }

        surfaceView = SurfaceView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            holder.addCallback(this@MainActivity)
            setOnTouchListener { v, event -> handleCanvasTouch(v, event) }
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
                    onUndo = { performUndo(this) },
                    onRedo = { performRedo(this) },
                    onFitCanvas = { glHandler.post { fitCanvasToViewport() }; performSubtleHaptic(this) },
                    onToggleViewFlipX = {
                        performSubtleHaptic(this)
                        viewFlipX = !viewFlipX
                        uiState.update { it.copy(viewFlipX = viewFlipX) }
                        glHandler.post { bridge.setViewFlipX(viewFlipX); requestRender() }
                    },
                    onToggleTheme = {
                        performSubtleHaptic(this)
                        val next = if (uiState.value.themeMode == StudioThemeMode.LIGHT) StudioThemeMode.DARK else StudioThemeMode.LIGHT
                        val isDark = next == StudioThemeMode.DARK
                        uiState.update { it.copy(themeMode = next) }
                        root.setBackgroundColor(if (isDark) 0xFF121215.toInt() else 0xFFECEEF2.toInt())
                        glHandler.post { bridge.setBackdropDark(isDark); requestRender() }
                        applyImmersiveFullscreen()
                        savePreferences()
                    },
                    onToggleRulers = { uiState.update { it.copy(showRulers = !it.showRulers) } },
                    onToggleSliders = { uiState.update { it.copy(showSliders = !it.showSliders) } },
                    onToggleDockCollapsed = { uiState.update { it.copy(dockCollapsed = !it.dockCollapsed) } },
                    onToggleLockRotation = { uiState.update { it.copy(lockRotation = !it.lockRotation) } },
                    onToggleLockZoom = { uiState.update { it.copy(lockZoom = !it.lockZoom) } },
                    onToggleFingerBlends = { uiState.update { it.copy(fingerBlendsWithStylus = !it.fingerBlendsWithStylus) } },
                    onToggleValueCheckBW = {
                        val next = !uiState.value.valueCheckBW
                        uiState.update { it.copy(valueCheckBW = next) }
                        glHandler.post {
                            bridge.setValueCheckBW(next)
                            requestRender()
                        }
                    },
                    onSelectToolMode = { mode ->
                        performSubtleHaptic(this)
                        uiState.update {
                            it.copy(toolMode = mode, showColorPopover = false, loupeColorArgb = null)
                        }
                    },
                    onSelectDockSlot = { idx ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            val id = cur.dockSlots.getOrElse(idx) { "pencil" }
                            cur.copy(
                                activeDockSlot = idx,
                                toolMode = ToolMode.BRUSH,
                                activeBrush = brushDefaultsFor(id),
                                showColorPopover = false,
                            )
                        }
                        savePreferences()
                    },
                    onSelectBrushFromLibrary = { brushId ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            val slots = cur.dockSlots.toMutableList()
                            if (cur.activeDockSlot in slots.indices) slots[cur.activeDockSlot] = brushId
                            cur.copy(
                                dockSlots = slots,
                                toolMode = ToolMode.BRUSH,
                                activeBrush = brushDefaultsFor(brushId),
                            )
                        }
                        savePreferences()
                    },
                    onUpdateBrush = { updated -> uiState.update { it.copy(activeBrush = updated) } },
                    onResetBrushDefaults = {
                        val id = uiState.value.activeBrush.brushId
                        uiState.update { it.copy(activeBrush = brushDefaultsFor(id)) }
                        showToast("Reset to defaults")
                    },
                    onSetStabilizer = { amount ->
                        glHandler.post { bridge.setStabilizer(amount); emitSnapshot() }
                        prefs.edit().putFloat(KEY_STABILIZER, amount).apply()
                    },
                    onSetPressureGamma = { gamma ->
                        glHandler.post { bridge.setPressureGamma(gamma); emitSnapshot() }
                        prefs.edit().putFloat(KEY_PRESSURE_GAMMA, gamma).apply()
                    },
                    onImportAbr = { pickAbrLauncher.launch("*/*") },
                    onSelectColorTab = { tab -> uiState.update { it.copy(colorTab = tab) } },
                    onPickColor = { argb ->
                        uiState.update { cur ->
                            val prev = if (cur.colorArgb != argb) cur.colorArgb else cur.previousColorArgb
                            val recent = listOf(argb) + cur.recentColors.filter { (it and 0x00FFFFFF) != (argb and 0x00FFFFFF) }
                            cur.copy(colorArgb = argb, previousColorArgb = prev, recentColors = recent.take(8))
                        }
                        savePreferences()
                    },
                    onMixPigmentKM = { a, b, t -> bridge.mixColorsKM(a, b, t) },
                    onSavePalette = { pal ->
                        uiState.update { it.copy(savedPalettes = listOf(pal) + it.savedPalettes) }
                        showToast("Saved palette \"${pal.name}\"")
                    },
                    onUpdateDishColor = { argb -> uiState.update { it.copy(dishMixedArgb = argb) } },
                    onToggleColorPopover = { uiState.update { it.copy(showColorPopover = !it.showColorPopover) } },
                    onSetFillTolerance = { tol -> uiState.update { it.copy(fillTolerance = tol) } },
                    onUpdatePrecisionShape = { ps -> uiState.update { it.copy(precisionShape = ps) } },
                    onSetLiquify = { mode, radius, strength ->
                        uiState.update { it.copy(liquifyMode = mode, liquifyRadius = radius, liquifyStrength = strength) }
                    },
                    onInvertSelection = {
                        glHandler.post {
                            bridge.invertSelection()
                            requestRender()
                            uiState.update { it.copy(selectionInverted = !it.selectionInverted) }
                        }
                    },
                    onClearSelection = {
                        glHandler.post {
                            bridge.clearSelection()
                            requestRender()
                            uiState.update { it.copy(hasSelection = false, selectionInverted = false) }
                        }
                    },
                    onDeleteSelection = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.deleteInsideSelection(lid)) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        performSubtleHaptic(this)
                    },
                    onFillSelection = {
                        val s = uiState.value
                        glHandler.post {
                            if (bridge.fillInsideSelection(s.snapshot.activeLayerId, s.colorArgb, s.activeBrush.opacity)) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        performSubtleHaptic(this)
                    },
                    onApplyTransform = { tx, ty, sx, sy, rotDeg ->
                        val lid = uiState.value.snapshot.activeLayerId
                        val rad = (rotDeg * PI / 180.0).toFloat()
                        glHandler.post {
                            if (bridge.transformLayer(lid, tx, ty, sx, sy, rad)) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        performSubtleHaptic(this)
                    },
                    onUpdateTransformDraft = { d -> uiState.update { it.copy(transformDraft = d) } },
                    onToggleRightDrawer = {
                        performSubtleHaptic(this)
                        glHandler.post { emitSnapshot() }
                        uiState.update { it.copy(showRightDrawer = !it.showRightDrawer, showColorPopover = false) }
                    },
                    onSelectDrawerTab = { tab -> uiState.update { it.copy(drawerTab = tab) } },
                    onSetActiveLayer = { lid -> glHandler.post { bridge.setActiveLayer(lid); emitSnapshot() } },
                    onCreateLayer = {
                        glHandler.post {
                            bridge.createLayer()
                            requestRender()
                            emitSnapshot()
                        }
                        performSubtleHaptic(this)
                    },
                    onDuplicateLayer = { lid ->
                        glHandler.post { bridge.duplicateLayer(lid); requestRender(); emitSnapshot() }
                        performSubtleHaptic(this)
                    },
                    onDeleteLayer = { lid ->
                        glHandler.post { bridge.destroyLayer(lid); requestRender(); emitSnapshot() }
                    },
                    onClearLayer = { lid ->
                        glHandler.post { bridge.clearLayer(lid); requestRender(); emitSnapshot() }
                        showToast("Layer cleared")
                    },
                    onMergeLayerDown = { lid ->
                        glHandler.post { bridge.mergeLayerDown(lid); requestRender(); emitSnapshot() }
                        showToast("Merged down")
                    },
                    onMergeVisibleLayers = {
                        glHandler.post { bridge.mergeVisibleLayers(); requestRender(); emitSnapshot() }
                        showToast("Merged visible layers")
                    },
                    onFlattenAllLayers = {
                        glHandler.post { bridge.flattenAllLayers(); requestRender(); emitSnapshot() }
                        showToast("Flattened canvas")
                    },
                    onReorderLayer = { from, to ->
                        glHandler.post { bridge.reorderLayer(from, to); requestRender(); emitSnapshot() }
                    },
                    onSetLayerVisible = { lid, vis ->
                        glHandler.post { bridge.setLayerVisible(lid, vis); requestRender(); emitSnapshot() }
                    },
                    onSetLayerOpacity = { lid, op ->
                        glHandler.post { bridge.setLayerOpacity(lid, op); requestRender(); emitSnapshot() }
                    },
                    onSetLayerBlendMode = { lid, bm ->
                        glHandler.post { bridge.setLayerBlendMode(lid, bm); requestRender(); emitSnapshot() }
                    },
                    onSetLayerAlphaLock = { lid, locked ->
                        glHandler.post { bridge.setLayerAlphaLock(lid, locked); emitSnapshot() }
                    },
                    onSetLayerClipped = { lid, clipped ->
                        glHandler.post { bridge.setLayerClipped(lid, clipped); requestRender(); emitSnapshot() }
                    },
                    onFlipLayerHorizontal = { lid ->
                        glHandler.post { bridge.flipLayerHorizontal(lid); requestRender(); emitSnapshot() }
                    },
                    onFlipLayerVertical = { lid ->
                        glHandler.post { bridge.flipLayerVertical(lid); requestRender(); emitSnapshot() }
                    },
                    onSetPaperPreset = { preset ->
                        glHandler.post { bridge.setPaperPreset(preset); requestRender(); emitSnapshot() }
                        prefs.edit().putInt(KEY_PAPER_PRESET, preset).apply()
                    },
                    onSetPaperStrength = { strength ->
                        glHandler.post { bridge.setPaperStrength(strength); requestRender(); emitSnapshot() }
                        prefs.edit().putFloat(KEY_PAPER_STRENGTH, strength).apply()
                    },
                    onSetBackground = { argb, trans ->
                        glHandler.post { bridge.setBackground(argb, trans); requestRender(); emitSnapshot() }
                        prefs.edit().putInt(KEY_BG_ARGB, argb).putBoolean(KEY_BG_TRANSPARENT, trans).apply()
                    },
                    onSetSymmetryMode = { mode ->
                        glHandler.post { bridge.setSymmetryMode(mode); requestRender(); emitSnapshot() }
                        prefs.edit().putInt(KEY_SYMMETRY, mode).apply()
                    },
                    onSetPerspectiveGuide = { mode, horizonY ->
                        uiState.update { it.copy(perspectiveMode = mode, perspectiveHorizonY = horizonY) }
                        glHandler.post {
                            bridge.setPerspectiveGuide(mode, horizonY, 0.5f, horizonY, 0.12f, horizonY, 0.5f, 0.92f)
                            requestRender()
                        }
                        prefs.edit().putInt(KEY_PERSPECTIVE, mode).putFloat(KEY_HORIZON_Y, horizonY).apply()
                    },
                    onResizeCanvas = { w, h ->
                        glHandler.post {
                            bridge.initCanvas(w, h)
                            fittedOnce = false
                            fitCanvasToViewport()
                            emitSnapshot()
                        }
                        showToast("Canvas ${w}×${h}")
                    },
                    onUpscaleCanvas2x = {
                        val s = uiState.value.snapshot
                        val nw = (s.canvasWidth * 2).coerceAtMost(4096)
                        val nh = (s.canvasHeight * 2).coerceAtMost(4096)
                        glHandler.post {
                            val bmp = Bitmap.createBitmap(s.canvasWidth, s.canvasHeight, Bitmap.Config.ARGB_8888)
                            if (bridge.exportToBitmap(bmp)) {
                                bridge.initCanvas(nw, nh)
                                val active = bridge.readSnapshot().activeLayerId
                                val scaled = Bitmap.createScaledBitmap(bmp, nw, nh, true)
                                bridge.importBitmapToLayer(active, scaled)
                                scaled.recycle()
                                bmp.recycle()
                                fittedOnce = false
                                fitCanvasToViewport()
                                emitSnapshot()
                            }
                        }
                        showToast("Upscaled to ${nw}×${nh}")
                    },
                    onApplyEffect = { kind, p0, p1, p2, p3, presetId ->
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyEffect(lid, kind, p0, p1, p2, p3, presetId)) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        showToast("Applied ${StudioCatalog.EFFECTS.getOrNull(kind)?.label ?: "Effect"}")
                    },
                    onSetModal = { modal -> uiState.update { it.copy(activeModal = modal, showColorPopover = false) } },
                    onSetArtistMode = { mode ->
                        uiState.update { it.copy(artistMode = mode) }
                        savePreferences()
                        showToast("${mode.label} Mode")
                    },
                    onToggleCleanMode = {
                        uiState.update { it.copy(cleanMode = !it.cleanMode) }
                        savePreferences()
                    },
                    onSaveProject = { title -> saveCurrentProject(title) },
                    onOpenProject = { entry -> openProject(entry) },
                    onDeleteProject = { entry -> deleteProject(entry) },
                    onNewProject = { preset ->
                        uiState.update { it.copy(currentProjectTitle = "Untitled Sketch") }
                        glHandler.post {
                            bridge.initCanvas(preset.width, preset.height)
                            fittedOnce = false
                            fitCanvasToViewport()
                            emitSnapshot()
                        }
                        showToast("New ${preset.label}")
                    },
                    onToggleAnimAssist = { toggleAnimationAssist() },
                    onSelectAnimFrame = { idx -> selectAnimationFrame(idx) },
                    onAddAnimFrame = { addAnimationFrame() },
                    onDuplicateAnimFrame = { duplicateAnimationFrame() },
                    onDeleteAnimFrame = { deleteAnimationFrame() },
                    onToggleAnimPlay = { toggleAnimationPlayback() },
                    onSetAnimFps = { fps -> uiState.update { it.copy(animFps = fps) } },
                    onSetAnimOnionSkin = { onion ->
                        uiState.update { it.copy(animOnionSkin = onion) }
                        applyAnimationVisibility()
                    },
                    onPickReference = { pickReferenceLauncher.launch("image/*") },
                    onUpdateReference = { ref -> uiState.update { it.copy(reference = ref) } },
                    onExport = { fmt, share -> exportArtwork(fmt, share) },
                    onCopySelection = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.copySelection(lid)) {
                                uiState.update { it.copy(hasClipboard = true) }
                                mainHandler.post { showToast("Copied selection") }
                            }
                        }
                    },
                    onCutSelection = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.cutSelection(lid)) {
                                requestRender(); emitSnapshot()
                                uiState.update { it.copy(hasClipboard = true) }
                                mainHandler.post { showToast("Cut selection") }
                            }
                        }
                    },
                    onPasteClipboard = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.pasteClipboard(lid)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Pasted clipboard") }
                            }
                        }
                    },
                    onApplyLevels = { bp, gamma, wp, outB, outW ->
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyLevels(lid, bp, gamma, wp, outB, outW, 1f)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Applied Levels") }
                            }
                        }
                    },
                    onApplyHsl = { hue, sat, light ->
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyHsl(lid, hue, sat, light, 1f)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Applied HSL") }
                            }
                        }
                    },
                    onApplyColorBalance = { cr, mg, yb ->
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyColorBalance(lid, cr, mg, yb, 1f)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Applied Color Balance") }
                            }
                        }
                    },
                    onApplyCurvesPreset = { presetId ->
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyCurvesPreset(lid, presetId, 1f)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Applied Curves preset") }
                            }
                        }
                    },
                    onWetPaperAll = {
                        glHandler.post { bridge.wetPaperAll(0.85f) }
                        uiState.update { it.copy(paperWet = true) }
                        showToast("Paper dampened for Wet-on-Wet")
                    },
                    onDryPaperAll = {
                        glHandler.post { bridge.dryPaperAll() }
                        uiState.update { it.copy(paperWet = false) }
                        showToast("Paper dried")
                    },
                    onApplyWatercolorBloom = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.applyWatercolorBloom(lid, 0.78f)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Watercolor bloom applied") }
                            }
                        }
                    },
                    onApplyPerspectiveWarp = { topInset, bottomInset, leftTilt ->
                        val cur = uiState.value
                        val w = cur.snapshot.canvasWidth.toFloat()
                        val h = cur.snapshot.canvasHeight.toFloat()
                        val quad = floatArrayOf(
                            w * topInset + w * leftTilt, 0f,
                            w * (1f - topInset) + w * leftTilt, 0f,
                            w * (1f - bottomInset), h,
                            w * bottomInset, h,
                        )
                        val lid = cur.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.warpLayerHomography(lid, quad)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Perspective homography applied") }
                            }
                        }
                    },
                    onStampText = { text, sizePx, bold, italic, outline, newLayer, colorArgb ->
                        stampTextToCanvas(text, sizePx, bold, italic, outline, newLayer, colorArgb)
                    },
                    onToggleVectorInk = {
                        val next = !uiState.value.vectorInkEnabled
                        uiState.update { it.copy(vectorInkEnabled = next) }
                        showToast(if (next) "Vector Ink recording ON" else "Vector Ink recording OFF")
                    },
                    onToggleQuickShape = {
                        val next = !uiState.value.quickShapeEnabled
                        uiState.update { it.copy(quickShapeEnabled = next) }
                        showToast(if (next) "QuickShape snap ON" else "QuickShape snap OFF")
                    },
                    onRasterizeVectors = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            if (bridge.rasterizeVectorStrokes(lid)) {
                                requestRender(); emitSnapshot()
                                mainHandler.post { showToast("Rasterized vector ink layer") }
                            }
                        }
                    },
                    onClearVectors = {
                        glHandler.post { bridge.clearVectorStrokes() }
                        uiState.update { it.copy(vectorStrokeCount = 0) }
                        showToast("Cleared vector strokes")
                    },
                    onExportSvg = { exportVectorSvgFile() },
                    onImportPsd = { pickPsdLauncher.launch("*/*") },
                    onSplashFinished = { uiState.update { it.copy(showSplash = false) } },
                    onReplaySplash = { uiState.update { it.copy(showSplash = true) } },
                    onResetRotation = { resetCanvasRotation() },
                    onSetProportionGrid = { mode ->
                        uiState.update { it.copy(proportionGrid = mode) }
                        showToast(if (mode == ProportionGridMode.OFF) "Proportion grid off" else "Grid: ${mode.label}")
                    },
                    onToggleHaptics = {
                        val next = !uiState.value.hapticsEnabled
                        uiState.update { it.copy(hapticsEnabled = next) }
                        savePreferences()
                        if (next) performSubtleHaptic(surfaceView)
                        showToast(if (next) "Haptics ON" else "Haptics OFF")
                    },
                    onScanBrushFolder = {
                        scanWatchFolder(announce = true)
                    },
                    onUpdateSPenCurve = { p1x, p1y, p2x, p2y, presetName, gamma ->
                        uiState.update {
                            it.copy(
                                sPenCurveP1X = p1x,
                                sPenCurveP1Y = p1y,
                                sPenCurveP2X = p2x,
                                sPenCurveP2Y = p2y,
                                sPenCurvePreset = presetName,
                            )
                        }
                        prefs.edit().putFloat(KEY_PRESSURE_GAMMA, gamma).apply()
                        glHandler.post { bridge.setPressureGamma(gamma) }
                        savePreferences()
                    },
                    onTogglePoseTimer = {
                        if (uiState.value.poseTimerActive) stopPoseTimer() else startPoseTimer()
                    },
                    onPoseTimerTogglePause = { togglePoseTimerPause() },
                    onPoseTimerReset = { resetPoseTimer() },
                    onPoseTimerSetDuration = { sec -> setPoseTimerDuration(sec) },
                    onPoseTimerStop = { stopPoseTimer() },
                    onCheckUpdatesNow = { checkForUpdates(force = true) },
                    onSaveGithubRepo = { raw -> saveGithubRepoSetting(raw) },
                    onDownloadUpdate = { info -> downloadAndInstallUpdate(info) },
                    onOpenReleasePage = { url -> openExternalUrl(url) },
                    onDismissUpdateBanner = { dismissUpdateBanner() },
                    onCaptureCanvasForFeedback = { captureCanvasForFeedback() },
                    onSendFeedbackEmail = { entry -> saveAndEmailFeedback(entry) },
                    onSendFeedbackGithub = { entry -> saveAndOpenGithubFeedback(entry) },
                    onSaveFeedbackOnly = { entry ->
                        prependFeedbackHistory(entry)
                        showToast("Feedback saved locally")
                    },
                    onDeleteFeedbackEntry = { id -> deleteFeedbackHistoryItem(id) },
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
                    cur.showSplash -> uiState.update { it.copy(showSplash = false) }
                    cur.activeModal != ActiveModal.NONE -> uiState.update { it.copy(activeModal = ActiveModal.NONE) }
                    cur.showColorPopover -> uiState.update { it.copy(showColorPopover = false) }
                    cur.showRightDrawer -> uiState.update { it.copy(showRightDrawer = false) }
                    cur.toolMode != ToolMode.BRUSH -> uiState.update { it.copy(toolMode = ToolMode.BRUSH) }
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
            if (surfaceReady) requestRender()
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
                if (strokeActive) finishActiveStroke()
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
                if (cur.showColorPopover) {
                    uiState.update { it.copy(showColorPopover = false) }
                }
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false

                val pointerId = event.getPointerId(actionIndex)
                val toolType = event.getToolType(actionIndex)
                val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER
                strokePointerId = pointerId
                strokeIsStylus = isStylus

                val sx = event.getX(actionIndex)
                val sy = event.getY(actionIndex)
                val cx = screenToCanvasX(sx, sy)
                val cy = screenToCanvasY(sx, sy)
                activeGestureToolMode = if (toolType == MotionEvent.TOOL_TYPE_ERASER) ToolMode.BRUSH else cur.toolMode

                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        sampleColorAndPreview(sx, sy, cx.toInt(), cy.toInt())
                        return true
                    }
                    ToolMode.FILL, ToolMode.SHAPE, ToolMode.SELECT_RECT, ToolMode.SELECT_ELLIPSE, ToolMode.SELECT_WAND -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.SELECT_LASSO -> {
                        lassoPts.clear()
                        lassoPts.add(cx)
                        lassoPts.add(cy)
                        return true
                    }
                    ToolMode.LIQUIFY -> {
                        lastLiquifyCanvasX = cx
                        lastLiquifyCanvasY = cy
                        return true
                    }
                    ToolMode.TRANSFORM -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.BRUSH -> {
                        strokeActive = true
                        strokeGeoPts.clear()
                        strokeXypPts.clear()
                        strokeGeoPts.add(cx); strokeGeoPts.add(cy)
                        val pressure = normalizePressure(event.getPressure(actionIndex), isStylus)
                        val tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, actionIndex))
                        val azimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION, actionIndex)
                        val ts = event.eventTime.toDouble()

                        val brushState = cur.activeBrush
                        val meta = StudioCatalog.getBrush(brushState.brushId)
                        if (isStylus) sawStylusThisSession = true
                        val fingerBlendOverride = !isStylus && sawStylusThisSession && cur.fingerBlendsWithStylus
                        val brushMode = when {
                            toolType == MotionEvent.TOOL_TYPE_ERASER -> NativeEngineBridge.BRUSH_ERASER
                            fingerBlendOverride -> NativeEngineBridge.BRUSH_SMUDGE
                            else -> meta.engineMode
                        }
                        val kernelId = when {
                            toolType == MotionEvent.TOOL_TYPE_ERASER || fingerBlendOverride -> NativeEngineBridge.KERNEL_ROUND
                            else -> meta.kernelId
                        }
                        val layerId = cur.snapshot.activeLayerId
                        val argb = cur.colorArgb
                        strokeXypPts.add(cx); strokeXypPts.add(cy); strokeXypPts.add(pressure)

                        glHandler.post {
                            bridge.setBrushParams(
                                kernelId = kernelId,
                                scatter = brushState.scatter,
                                taper = brushState.taper,
                                flow = brushState.flow,
                                grainAmount = brushState.grainAmount,
                                wetMix = brushState.wetMix,
                                kmMix = brushState.kmMix,
                            )
                            bridge.beginStroke(
                                layerId = layerId,
                                argb = argb,
                                size = brushState.size,
                                opacity = brushState.opacity,
                                hardness = brushState.hardness,
                                spacing = brushState.spacing,
                                brushMode = brushMode,
                                x = cx, y = cy,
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
                val sx = event.getX(pIndex)
                val sy = event.getY(pIndex)
                val cx = screenToCanvasX(sx, sy)
                val cy = screenToCanvasY(sx, sy)

                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        sampleColorAndPreview(sx, sy, cx.toInt(), cy.toInt())
                        return true
                    }
                    ToolMode.LIQUIFY -> {
                        val dx = cx - lastLiquifyCanvasX
                        val dy = cy - lastLiquifyCanvasY
                        if (hypot(dx, dy) > 1.5f) {
                            val s = uiState.value
                            val lid = s.snapshot.activeLayerId
                            val mode = s.liquifyMode
                            val r = s.liquifyRadius
                            val str = s.liquifyStrength
                            glHandler.post {
                                bridge.liquifyAt(lid, mode, lastLiquifyCanvasX, lastLiquifyCanvasY, dx, dy, r, str)
                                requestRender()
                            }
                            lastLiquifyCanvasX = cx
                            lastLiquifyCanvasY = cy
                        }
                        return true
                    }
                    ToolMode.SELECT_RECT -> {
                        val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                        glHandler.post {
                            bridge.setSelectionRect(x0, y0, cx, cy)
                            requestRender()
                        }
                        return true
                    }
                    ToolMode.SELECT_ELLIPSE -> {
                        val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                        glHandler.post {
                            bridge.setSelectionEllipse(x0, y0, cx, cy)
                            requestRender()
                        }
                        return true
                    }
                    ToolMode.SELECT_LASSO -> {
                        if (lassoPts.size < 2048) {
                            lassoPts.add(cx)
                            lassoPts.add(cy)
                        }
                        return true
                    }
                    ToolMode.FILL, ToolMode.SHAPE, ToolMode.TRANSFORM, ToolMode.SELECT_WAND -> return true
                    ToolMode.BRUSH -> {
                        if (!strokeActive) return false
                        val baseTs = event.eventTime.toDouble()
                        val toolType = event.getToolType(pIndex)
                        val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER
                        val historyCount = event.historySize
                        var writeCount = 0

                        for (h in 0 until historyCount) {
                            if (writeCount >= NativeEngineBridge.MOTION_BATCH_CAPACITY) break
                            val hx = event.getHistoricalX(pIndex, h)
                            val hy = event.getHistoricalY(pIndex, h)
                            bridge.writeMotionSample(
                                index = writeCount,
                                x = screenToCanvasX(hx, hy),
                                y = screenToCanvasY(hx, hy),
                                pressure = normalizePressure(event.getHistoricalPressure(pIndex, h), isStylus),
                                tilt = normalizeTilt(event.getHistoricalAxisValue(MotionEvent.AXIS_TILT, pIndex, h)),
                                azimuth = event.getHistoricalAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex, h),
                                dtMs = (event.getHistoricalEventTime(h).toDouble() - baseTs).toFloat(),
                                toolType = toolType,
                                action = MotionEvent.ACTION_MOVE,
                            )
                            writeCount++
                        }

                        if (writeCount < NativeEngineBridge.MOTION_BATCH_CAPACITY) {
                            bridge.writeMotionSample(
                                index = writeCount,
                                x = cx, y = cy,
                                pressure = normalizePressure(event.getPressure(pIndex), isStylus),
                                tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, pIndex)),
                                azimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex),
                                dtMs = 0f,
                                toolType = toolType,
                                action = MotionEvent.ACTION_MOVE,
                            )
                            writeCount++
                        }

                        if (strokeGeoPts.size < 2048) {
                            strokeGeoPts.add(cx); strokeGeoPts.add(cy)
                        }
                        if (strokeXypPts.size < 3072) {
                            strokeXypPts.add(cx); strokeXypPts.add(cy)
                            strokeXypPts.add(normalizePressure(event.getPressure(pIndex), isStylus))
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
                    val cx = screenToCanvasX(event.getX(pIndex), event.getY(pIndex))
                    val cy = screenToCanvasY(event.getX(pIndex), event.getY(pIndex))
                    val cur = uiState.value

                    when (activeGestureToolMode) {
                        ToolMode.EYEDROPPER -> {
                            val sampled = cur.loupeColorArgb ?: cur.colorArgb
                            uiState.update { st ->
                                val next = listOf(sampled) + st.recentColors.filter { (it and 0x00FFFFFF) != (sampled and 0x00FFFFFF) }
                                st.copy(colorArgb = sampled, recentColors = next.take(8), toolMode = ToolMode.BRUSH, loupeColorArgb = null)
                            }
                            savePreferences()
                            performSubtleHaptic(view)
                        }
                        ToolMode.FILL -> {
                            glHandler.post {
                                if (bridge.fillAt(cur.snapshot.activeLayerId, cx.toInt(), cy.toInt(), cur.colorArgb, cur.fillTolerance, cur.activeBrush.opacity)) {
                                    requestRender()
                                    emitSnapshot()
                                    maybeCaptureTimelapse()
                                }
                            }
                            performSubtleHaptic(view)
                        }
                        ToolMode.SHAPE -> {
                            val ps = cur.precisionShape
                            val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                            glHandler.post {
                                if (bridge.drawPrecisionShape(
                                        layerId = cur.snapshot.activeLayerId,
                                        shapeKind = ps.kind,
                                        strokeArgb = cur.colorArgb,
                                        fillArgb = if (ps.fillEnabled) cur.colorArgb else ps.fillArgb,
                                        strokeEnabled = ps.strokeEnabled,
                                        fillEnabled = ps.fillEnabled,
                                        strokeWidth = cur.activeBrush.size,
                                        opacity = cur.activeBrush.opacity,
                                        cornerRadius = ps.cornerRadius,
                                        polygonSides = ps.polygonSides,
                                        x0 = x0, y0 = y0, x1 = cx, y1 = cy,
                                    )
                                ) {
                                    requestRender()
                                    emitSnapshot()
                                    maybeCaptureTimelapse()
                                }
                            }
                            performSubtleHaptic(view)
                        }
                        ToolMode.SELECT_RECT -> {
                            val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                            glHandler.post { bridge.setSelectionRect(x0, y0, cx, cy); requestRender() }
                            uiState.update { it.copy(hasSelection = true, selectionInverted = false) }
                        }
                        ToolMode.SELECT_ELLIPSE -> {
                            val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                            glHandler.post { bridge.setSelectionEllipse(x0, y0, cx, cy); requestRender() }
                            uiState.update { it.copy(hasSelection = true, selectionInverted = false) }
                        }
                        ToolMode.SELECT_LASSO -> {
                            if (lassoPts.size >= 6) {
                                val arr = lassoPts.toFloatArray()
                                glHandler.post {
                                    if (bridge.setSelectionLasso(arr)) {
                                        requestRender()
                                        uiState.update { it.copy(hasSelection = true, selectionInverted = false) }
                                    }
                                }
                            }
                            lassoPts.clear()
                        }
                        ToolMode.SELECT_WAND -> {
                            val lid = cur.snapshot.activeLayerId
                            val tol = cur.fillTolerance
                            glHandler.post {
                                if (bridge.setSelectionMagicWand(lid, cx.toInt(), cy.toInt(), tol)) {
                                    requestRender()
                                    uiState.update { it.copy(hasSelection = true, selectionInverted = false) }
                                    mainHandler.post { showToast("Magic Wand selection") }
                                }
                            }
                        }
                        ToolMode.TRANSFORM -> {
                            val dx = cx - shapeStartCanvasX
                            val dy = cy - shapeStartCanvasY
                            if (hypot(dx, dy) > 2f) {
                                glHandler.post {
                                    if (bridge.transformLayer(cur.snapshot.activeLayerId, dx, dy, 1f, 1f, 0f)) {
                                        requestRender()
                                        emitSnapshot()
                                    }
                                }
                            }
                        }
                        ToolMode.LIQUIFY -> {
                            glHandler.post { emitSnapshot(); maybeCaptureTimelapse() }
                        }
                        ToolMode.BRUSH -> if (strokeActive) finishActiveStroke()
                    }
                } else {
                    if (strokeActive) finishActiveStroke()
                    uiState.update { it.copy(loupeColorArgb = null) }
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
                if (upId == strokePointerId && strokeActive) finishActiveStroke()
                if (event.pointerCount <= 2) twoFingerActive = false
                return true
            }
        }
        return false
    }

    private fun sampleColorAndPreview(sx: Float, sy: Float, cx: Int, cy: Int) {
        glHandler.post {
            val sampled = bridge.sampleColorAt(cx, cy)
            uiState.update { it.copy(loupeColorArgb = sampled, loupeScreenX = sx, loupeScreenY = sy) }
        }
    }

    private fun handleTwoFingerTransform(event: MotionEvent) {
        val x0 = event.getX(0); val y0 = event.getY(0)
        val x1 = event.getX(1); val y1 = event.getY(1)
        val midX = (x0 + x1) * 0.5f; val midY = (y0 + y1) * 0.5f
        val span = hypot(x1 - x0, y1 - y0).coerceAtLeast(1f)
        val angle = atan2(y1 - y0, x1 - x0)

        if (!twoFingerActive) {
            twoFingerActive = true
            lastMidX = midX; lastMidY = midY; lastSpan = span; lastAngle = angle
            return
        }

        val cur = uiState.value
        val scaleFactor = if (cur.lockZoom) 1f else (span / lastSpan)
        val newZoom = (zoom * scaleFactor).coerceIn(0.08f, 12f)
        val actualScale = newZoom / zoom
        panX += (midX - lastMidX)
        panY += (midY - lastMidY)
        val dx = midX - (viewportWidth * 0.5f + panX)
        val dy = midY - (viewportHeight * 0.5f + panY)
        panX -= dx * (actualScale - 1f)
        panY -= dy * (actualScale - 1f)
        zoom = newZoom
        if (!cur.lockRotation) {
            rotationRad += (angle - lastAngle)
            val rawDeg = Math.toDegrees(rotationRad.toDouble()) % 360.0
            val normDeg = (if (rawDeg > 180.0) rawDeg - 360.0 else if (rawDeg < -180.0) rawDeg + 360.0 else rawDeg).toFloat()
            if (kotlin.math.abs(normDeg - lastReportedRotationDeg) >= 0.5f) {
                lastReportedRotationDeg = normDeg
                uiState.update { it.copy(canvasRotationDeg = normDeg) }
            }
        }
        lastMidX = midX; lastMidY = midY; lastSpan = span; lastAngle = angle
        requestRender()
    }

    private fun finishActiveStroke() {
        strokeActive = false
        strokeIsStylus = false
        strokePointerId = MotionEvent.INVALID_POINTER_ID
        val cur = uiState.value
        val qsArr = if (cur.quickShapeEnabled && strokeGeoPts.size >= 12) strokeGeoPts.toFloatArray() else null
        val vecArr = if (cur.vectorInkEnabled && strokeXypPts.size >= 6) strokeXypPts.toFloatArray() else null
        val lid = cur.snapshot.activeLayerId
        val argb = cur.colorArgb
        val bSize = cur.activeBrush.size
        val bOp = cur.activeBrush.opacity
        val bTaper = cur.activeBrush.taper
        strokeGeoPts.clear()
        strokeXypPts.clear()
        glHandler.post {
            bridge.endStroke()
            if (vecArr != null) {
                val id = bridge.addVectorStroke(argb, bSize, bOp, bTaper, cur.snapshot.stabilizer, vecArr)
                if (id > 0) {
                    val cnt = bridge.getVectorStrokeCount()
                    uiState.update { it.copy(vectorStrokeCount = cnt) }
                }
            }
            if (qsArr != null) {
                val label = bridge.recognizeAndDrawQuickShape(lid, qsArr, argb, bSize.coerceAtLeast(3f), bOp, false)
                if (label.isNotEmpty()) {
                    mainHandler.post { showToast("QuickShape: $label") }
                }
            }
            requestRender()
            emitSnapshot()
            maybeCaptureTimelapse()
        }
    }

    private fun stampTextToCanvas(
        text: String,
        sizePx: Float,
        bold: Boolean,
        italic: Boolean,
        outline: Boolean,
        newLayer: Boolean,
        colorArgb: Int,
    ) {
        glHandler.post {
            val snap = bridge.readSnapshot()
            val w = snap.canvasWidth
            val h = snap.canvasHeight
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = android.graphics.Canvas(bmp)
            val style = when {
                bold && italic -> android.graphics.Typeface.BOLD_ITALIC
                bold -> android.graphics.Typeface.BOLD
                italic -> android.graphics.Typeface.ITALIC
                else -> android.graphics.Typeface.NORMAL
            }
            val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                typeface = android.graphics.Typeface.create(android.graphics.Typeface.SANS_SERIF, style)
                textSize = sizePx
                textAlign = android.graphics.Paint.Align.CENTER
                color = colorArgb
            }
            val x = w * 0.5f
            val y = h * 0.5f + sizePx * 0.32f
            if (outline) {
                paint.style = android.graphics.Paint.Style.STROKE
                paint.strokeWidth = (sizePx * 0.08f).coerceAtLeast(4f)
                paint.color = android.graphics.Color.WHITE
                canvas.drawText(text, x, y, paint)
                paint.style = android.graphics.Paint.Style.FILL
                paint.color = colorArgb
            }
            canvas.drawText(text, x, y, paint)
            val targetId = if (newLayer) bridge.createLayer() else snap.activeLayerId
            if (newLayer && targetId > 0) bridge.setActiveLayer(targetId)
            val ok = targetId > 0 && bridge.importBitmapToLayer(targetId, bmp)
            bmp.recycle()
            if (ok) {
                requestRender()
                emitSnapshot()
                mainHandler.post { showToast("Stamped text") }
            }
        }
    }

    private fun exportVectorSvgFile() {
        glHandler.post {
            val svg = bridge.exportVectorSvg()
            if (svg.isBlank()) {
                mainHandler.post { showToast("No vector strokes to export") }
                return@post
            }
            ioExecutor.execute {
                try {
                    val dir = File(cacheDir, "shared_art").apply { mkdirs() }
                    val file = File(dir, "atelier_vector_${System.currentTimeMillis()}.svg")
                    file.writeText(svg)
                    val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
                    mainHandler.post {
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "image/svg+xml"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivity(Intent.createChooser(intent, "Share Vector SVG"))
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "SVG export failed", t)
                    mainHandler.post { showToast("SVG export failed") }
                }
            }
        }
    }

    private fun maybeCaptureTimelapse() {
        val now = System.currentTimeMillis()
        if (now - lastTimelapseCaptureMs < 750L) return
        lastTimelapseCaptureMs = now
        val snap = bridge.readSnapshot()
        val w = 240
        val h = ((snap.canvasHeight.toFloat() / snap.canvasWidth.coerceAtLeast(1)) * w).toInt().coerceIn(120, 360)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        if (bridge.exportCompositePreview(bmp)) {
            mainHandler.post {
                uiState.update { cur ->
                    val next = (cur.timelapseFrames + bmp).takeLast(40)
                    cur.copy(timelapseFrames = next)
                }
            }
        } else {
            bmp.recycle()
        }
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

    // ---------- Animation Assist ----------
    private fun toggleAnimationAssist() {
        val enable = !uiState.value.animEnabled
        if (enable) {
            glHandler.post {
                val layers = bridge.readLayers()
                val frames = layers.mapIndexed { idx, l -> AnimFrameInfo(idx, l.id, "Frame ${idx + 1}") }
                mainHandler.post {
                    uiState.update { it.copy(animEnabled = true, animFrames = frames, animActiveFrame = (frames.size - 1).coerceAtLeast(0)) }
                    applyAnimationVisibility()
                }
            }
        } else {
            stopAnimationPlayback()
            uiState.update { it.copy(animEnabled = false, animPlaying = false) }
        }
    }

    private fun selectAnimationFrame(idx: Int) {
        uiState.update { it.copy(animActiveFrame = idx.coerceIn(0, (it.animFrames.size - 1).coerceAtLeast(0))) }
        applyAnimationVisibility()
    }

    private fun addAnimationFrame() {
        glHandler.post {
            bridge.createLayer()
            val layers = bridge.readLayers()
            val frames = layers.mapIndexed { idx, l -> AnimFrameInfo(idx, l.id, "Frame ${idx + 1}") }
            mainHandler.post {
                uiState.update { it.copy(animFrames = frames, animActiveFrame = frames.lastIndex.coerceAtLeast(0)) }
                applyAnimationVisibility()
            }
        }
    }

    private fun duplicateAnimationFrame() {
        val cur = uiState.value
        val activeLayerId = cur.animFrames.getOrNull(cur.animActiveFrame)?.layerId ?: return
        glHandler.post {
            bridge.duplicateLayer(activeLayerId)
            val layers = bridge.readLayers()
            val frames = layers.mapIndexed { idx, l -> AnimFrameInfo(idx, l.id, "Frame ${idx + 1}") }
            mainHandler.post {
                uiState.update { it.copy(animFrames = frames, animActiveFrame = frames.lastIndex.coerceAtLeast(0)) }
                applyAnimationVisibility()
            }
        }
    }

    private fun deleteAnimationFrame() {
        val cur = uiState.value
        if (cur.animFrames.size <= 1) return
        val activeLayerId = cur.animFrames.getOrNull(cur.animActiveFrame)?.layerId ?: return
        glHandler.post {
            bridge.destroyLayer(activeLayerId)
            val layers = bridge.readLayers()
            val frames = layers.mapIndexed { idx, l -> AnimFrameInfo(idx, l.id, "Frame ${idx + 1}") }
            mainHandler.post {
                uiState.update { it.copy(animFrames = frames, animActiveFrame = cur.animActiveFrame.coerceIn(0, frames.lastIndex.coerceAtLeast(0))) }
                applyAnimationVisibility()
            }
        }
    }

    private fun applyAnimationVisibility() {
        val s = uiState.value
        if (!s.animEnabled) return
        val activeIdx = s.animActiveFrame
        val onion = s.animOnionSkin
        glHandler.post {
            s.animFrames.forEachIndexed { idx, frame ->
                when (idx) {
                    activeIdx -> {
                        bridge.setLayerVisible(frame.layerId, true)
                        bridge.setLayerOpacity(frame.layerId, 1.0f)
                        bridge.setActiveLayer(frame.layerId)
                    }
                    activeIdx - 1 -> {
                        bridge.setLayerVisible(frame.layerId, onion > 0.01f)
                        bridge.setLayerOpacity(frame.layerId, onion)
                    }
                    else -> bridge.setLayerVisible(frame.layerId, false)
                }
            }
            requestRender()
            emitSnapshot()
        }
    }

    private fun toggleAnimationPlayback() {
        if (uiState.value.animPlaying) {
            stopAnimationPlayback()
            uiState.update { it.copy(animPlaying = false) }
        } else {
            uiState.update { it.copy(animPlaying = true) }
            val r = object : Runnable {
                override fun run() {
                    val s = uiState.value
                    if (!s.animEnabled || !s.animPlaying || s.animFrames.isEmpty()) return
                    val next = (s.animActiveFrame + 1) % s.animFrames.size
                    uiState.update { it.copy(animActiveFrame = next) }
                    applyAnimationVisibility()
                    mainHandler.postDelayed(this, (1000L / s.animFps.coerceIn(1, 30)))
                }
            }
            animTickRunnable = r
            mainHandler.post(r)
        }
    }

    private fun stopAnimationPlayback() {
        animTickRunnable?.let { mainHandler.removeCallbacks(it) }
        animTickRunnable = null
    }

    // ---------- Local Project Gallery ----------
    private fun projectsDir(): File = File(filesDir, "projects").apply { mkdirs() }
    private fun galleryIndexFile(): File = File(projectsDir(), "index.json")

    private fun loadGalleryIndex() {
        ioExecutor.execute {
            val f = galleryIndexFile()
            if (!f.exists()) return@execute
            try {
                val arr = JSONArray(f.readText())
                val list = ArrayList<ProjectEntry>()
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val id = o.getString("id")
                    list.add(
                        ProjectEntry(
                            id = id,
                            title = o.optString("title", "Sketch"),
                            width = o.optInt("width", 2400),
                            height = o.optInt("height", 3200),
                            updatedAtMs = o.optLong("updatedAtMs", 0L),
                            thumbPath = File(projectsDir(), "${id}_thumb.png").absolutePath,
                        )
                    )
                }
                mainHandler.post { uiState.update { it.copy(projects = list) } }
            } catch (_: Throwable) { }
        }
    }

    private fun persistGalleryIndex(list: List<ProjectEntry>) {
        val arr = JSONArray()
        list.forEach { p ->
            arr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("title", p.title)
                    .put("width", p.width)
                    .put("height", p.height)
                    .put("updatedAtMs", p.updatedAtMs)
            )
        }
        galleryIndexFile().writeText(arr.toString())
    }

    private fun saveCurrentProject(title: String) {
        glHandler.post {
            val snap = bridge.readSnapshot()
            val fullBmp = Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888)
            val thumbBmp = Bitmap.createBitmap(320, ((snap.canvasHeight.toFloat() / snap.canvasWidth.coerceAtLeast(1)) * 320).toInt().coerceIn(160, 480), Bitmap.Config.ARGB_8888)
            val okFull = bridge.exportToBitmap(fullBmp)
            bridge.exportCompositePreview(thumbBmp)
            if (okFull) {
                ioExecutor.execute {
                    val id = UUID.randomUUID().toString()
                    val fullFile = File(projectsDir(), "${id}.png")
                    val thumbFile = File(projectsDir(), "${id}_thumb.png")
                    FileOutputStream(fullFile).use { fullBmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
                    FileOutputStream(thumbFile).use { thumbBmp.compress(Bitmap.CompressFormat.PNG, 90, it) }
                    fullBmp.recycle()
                    thumbBmp.recycle()
                    val entry = ProjectEntry(id, title, snap.canvasWidth, snap.canvasHeight, System.currentTimeMillis(), thumbFile.absolutePath)
                    mainHandler.post {
                        val next = listOf(entry) + uiState.value.projects
                        uiState.update { it.copy(projects = next, currentProjectTitle = title) }
                        ioExecutor.execute { persistGalleryIndex(next) }
                        showToast("Saved \"$title\"")
                    }
                }
            } else {
                fullBmp.recycle(); thumbBmp.recycle()
                mainHandler.post { showToast("Save failed") }
            }
        }
    }

    private fun openProject(entry: ProjectEntry) {
        ioExecutor.execute {
            val fullFile = File(projectsDir(), "${entry.id}.png")
            if (!fullFile.exists()) return@execute
            val bmp = BitmapFactory.decodeFile(fullFile.absolutePath) ?: return@execute
            glHandler.post {
                bridge.initCanvas(bmp.width, bmp.height)
                val layerId = bridge.readSnapshot().activeLayerId
                bridge.importBitmapToLayer(layerId, bmp)
                bmp.recycle()
                fittedOnce = false
                fitCanvasToViewport()
                emitSnapshot()
                mainHandler.post {
                    uiState.update { it.copy(currentProjectTitle = entry.title) }
                    showToast("Opened \"${entry.title}\"")
                }
            }
        }
    }

    private fun deleteProject(entry: ProjectEntry) {
        val next = uiState.value.projects.filterNot { it.id == entry.id }
        uiState.update { it.copy(projects = next) }
        ioExecutor.execute {
            File(projectsDir(), "${entry.id}.png").delete()
            File(projectsDir(), "${entry.id}_thumb.png").delete()
            persistGalleryIndex(next)
        }
    }

    // ---------- Export (PNG / JPEG / WebP) ----------
    private fun exportArtwork(format: ExportFormat, share: Boolean) {
        glHandler.post {
            val snap = bridge.readSnapshot()
            val psdBytes = if (format == ExportFormat.PSD) bridge.exportPsdBytes() else null
            val bmp = if (format == ExportFormat.PSD) null else {
                Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888).also {
                    if (!bridge.exportToBitmap(it)) {
                        it.recycle()
                        mainHandler.post { showToast("Export failed") }
                        return@post
                    }
                }
            }
            if (format == ExportFormat.PSD && (psdBytes == null || psdBytes.isEmpty())) {
                mainHandler.post { showToast("PSD export failed") }
                return@post
            }
            ioExecutor.execute {
                val fileName = "atelier_${System.currentTimeMillis()}.${format.ext}"
                val writePayload: (java.io.OutputStream) -> Unit = { os ->
                    if (format == ExportFormat.PSD && psdBytes != null) {
                        os.write(psdBytes)
                    } else if (bmp != null) {
                        val compressFmt = when (format) {
                            ExportFormat.PNG -> Bitmap.CompressFormat.PNG
                            ExportFormat.JPEG -> Bitmap.CompressFormat.JPEG
                            ExportFormat.WEBP -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                Bitmap.CompressFormat.WEBP_LOSSY
                            } else {
                                @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
                            }
                            ExportFormat.PSD -> Bitmap.CompressFormat.PNG
                        }
                        bmp.compress(compressFmt, 95, os)
                    }
                }
                try {
                    if (share) {
                        val cacheDir = File(cacheDir, "shared_art").apply { mkdirs() }
                        val outFile = File(cacheDir, fileName)
                        FileOutputStream(outFile).use(writePayload)
                        val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", outFile)
                        mainHandler.post {
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                type = format.mime
                                putExtra(Intent.EXTRA_STREAM, uri)
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            startActivity(Intent.createChooser(intent, "Share Artwork"))
                        }
                    } else {
                        val values = ContentValues().apply {
                            put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                            put(MediaStore.Images.Media.MIME_TYPE, format.mime)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/AtelierTouch")
                            }
                        }
                        val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                        if (uri != null) {
                            contentResolver.openOutputStream(uri)?.use(writePayload)
                            mainHandler.post { showToast("Saved ${format.label} to Pictures") }
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "Export error", t)
                    mainHandler.post { showToast("Export failed") }
                } finally {
                    bmp?.recycle()
                }
            }
        }
    }

    private fun brushDefaultsFor(id: String): BrushTuningState {
        val m = StudioCatalog.getBrush(id)
        return BrushTuningState(
            brushId = m.id,
            size = m.defaultSize,
            opacity = m.defaultOpacity,
            flow = m.defaultFlow,
            hardness = m.defaultHardness,
            spacing = m.defaultSpacing,
            scatter = m.defaultScatter,
            taper = m.defaultTaper,
            grainAmount = m.defaultGrain,
            wetMix = m.defaultWetMix,
            kmMix = m.defaultKmMix,
        )
    }

    private fun screenToCanvasX(sx: Float, sy: Float): Float {
        val snap = uiState.value.snapshot
        val relX = (sx - viewportWidth * 0.5f - panX) / zoom
        val relY = (sy - viewportHeight * 0.5f - panY) / zoom
        val c = cos(-rotationRad); val s = sin(-rotationRad)
        val unrotX = relX * c - relY * s
        return (if (viewFlipX) -unrotX else unrotX) + snap.canvasWidth * 0.5f
    }

    private fun screenToCanvasY(sx: Float, sy: Float): Float {
        val snap = uiState.value.snapshot
        val relX = (sx - viewportWidth * 0.5f - panX) / zoom
        val relY = (sy - viewportHeight * 0.5f - panY) / zoom
        val c = cos(-rotationRad); val s = sin(-rotationRad)
        return (relX * s + relY * c) + snap.canvasHeight * 0.5f
    }

    private fun normalizePressure(raw: Float, isStylus: Boolean): Float =
        if (isStylus) raw.coerceIn(0.02f, 1.0f) else raw.coerceIn(0.25f, 1.0f)

    private fun normalizeTilt(rawRad: Float): Float =
        (rawRad / (PI.toFloat() * 0.5f)).coerceIn(0f, 1f)

    private fun fitCanvasToViewport() {
        val snap = bridge.readSnapshot()
        val padX = 0.78f
        val padY = 0.80f
        val fitX = (viewportWidth * padX) / snap.canvasWidth.coerceAtLeast(1)
        val fitY = (viewportHeight * padY) / snap.canvasHeight.coerceAtLeast(1)
        zoom = minOf(fitX, fitY).coerceIn(0.08f, 4f)
        panX = 0f; panY = 0f; rotationRad = 0f
        lastReportedRotationDeg = 0f
        mainHandler.post { uiState.update { it.copy(canvasRotationDeg = 0f) } }
        requestRender()
    }

    private fun resetCanvasRotation() {
        rotationRad = 0f
        lastReportedRotationDeg = 0f
        uiState.update { it.copy(canvasRotationDeg = 0f) }
        performSubtleHaptic(surfaceView)
        glHandler.post { requestRender() }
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

    private fun showToast(message: String) {
        toastClearRunnable?.let { mainHandler.removeCallbacks(it) }
        uiState.update { it.copy(toastMessage = message) }
        val r = Runnable { uiState.update { it.copy(toastMessage = null) } }
        toastClearRunnable = r
        mainHandler.postDelayed(r, 1800L)
    }

    private fun scanWatchFolder(announce: Boolean = false) {
        ioExecutor.execute {
            val dir = File(getExternalFilesDir(null) ?: filesDir, "brushes").apply { mkdirs() }
            val json = bridge.scanBrushFolder(dir.absolutePath)
            val count = try { JSONArray(json).length() } catch (_: Throwable) { 0 }
            mainHandler.post {
                uiState.update { it.copy(brushFolderCount = count) }
                if (announce) showToast("Found $count brush file(s) in watch folder")
            }
        }
    }

    private fun startPoseTimer() {
        val total = uiState.value.poseTimerTotalSec.coerceAtLeast(10)
        uiState.update {
            it.copy(
                poseTimerActive = true,
                poseTimerPaused = false,
                poseTimerTotalSec = total,
                poseTimerRemainingSec = total,
            )
        }
        schedulePoseTimerTick()
    }

    private fun schedulePoseTimerTick() {
        poseTimerRunnable?.let { mainHandler.removeCallbacks(it) }
        val r = object : Runnable {
            override fun run() {
                val cur = uiState.value
                if (!cur.poseTimerActive || cur.poseTimerPaused) return
                val next = cur.poseTimerRemainingSec - 1
                if (next <= 0) {
                    performSubtleHaptic(surfaceView)
                    showToast("Pose complete — reset!")
                    uiState.update { it.copy(poseTimerRemainingSec = cur.poseTimerTotalSec) }
                } else {
                    uiState.update { it.copy(poseTimerRemainingSec = next) }
                }
                mainHandler.postDelayed(this, 1000L)
            }
        }
        poseTimerRunnable = r
        mainHandler.postDelayed(r, 1000L)
    }

    private fun togglePoseTimerPause() {
        val cur = uiState.value
        val nextPaused = !cur.poseTimerPaused
        uiState.update { it.copy(poseTimerPaused = nextPaused) }
        if (nextPaused) {
            poseTimerRunnable?.let { mainHandler.removeCallbacks(it) }
        } else {
            schedulePoseTimerTick()
        }
    }

    private fun resetPoseTimer() {
        val total = uiState.value.poseTimerTotalSec
        uiState.update { it.copy(poseTimerRemainingSec = total) }
    }

    private fun setPoseTimerDuration(sec: Int) {
        val clamped = sec.coerceIn(10, 3600)
        uiState.update { it.copy(poseTimerTotalSec = clamped, poseTimerRemainingSec = clamped) }
    }

    private fun stopPoseTimer() {
        poseTimerRunnable?.let { mainHandler.removeCallbacks(it) }
        poseTimerRunnable = null
        uiState.update { it.copy(poseTimerActive = false, poseTimerPaused = false) }
    }

    private fun loadPreferencesIntoState() {
        val savedSlotsRaw = prefs.getString(KEY_DOCK_SLOTS, null)
        val slots = if (savedSlotsRaw.isNullOrBlank()) {
            StudioCatalog.DEFAULT_DOCK_SLOTS
        } else {
            val parsed = savedSlotsRaw.split(",").map { it.trim() }.filter { StudioCatalog.BRUSH_BY_ID.containsKey(it) }
            if (parsed.size == 5) parsed else StudioCatalog.DEFAULT_DOCK_SLOTS
        }
        val activeSlot = prefs.getInt(KEY_ACTIVE_DOCK_IDX, 0).coerceIn(0, 4)
        val themeName = prefs.getString(KEY_THEME, StudioThemeMode.LIGHT.name)
        val themeMode = try { StudioThemeMode.valueOf(themeName ?: "LIGHT") } catch (_: Throwable) { StudioThemeMode.LIGHT }
        val artistName = prefs.getString(KEY_ARTIST_MODE, ArtistMode.ADVANCED.name)
        val artistMode = try { ArtistMode.valueOf(artistName ?: "ADVANCED") } catch (_: Throwable) { ArtistMode.ADVANCED }
        val cleanMode = prefs.getBoolean(KEY_CLEAN_MODE, false)
        val activeColor = prefs.getInt(KEY_ACTIVE_COLOR, 0xFF1E1E24.toInt())
        val mixB = prefs.getInt(KEY_DISH_COLOR_B, 0xFFE05D44.toInt())
        val perspMode = prefs.getInt(KEY_PERSPECTIVE, NativeEngineBridge.PERSPECTIVE_OFF)
        val horizonY = prefs.getFloat(KEY_HORIZON_Y, 0.45f)
        val recentRaw = prefs.getString(KEY_RECENT_COLORS, null)
        val recent = if (recentRaw.isNullOrBlank()) {
            uiState.value.recentColors
        } else {
            recentRaw.split(",").mapNotNull { it.toIntOrNull() }.take(8).ifEmpty { uiState.value.recentColors }
        }
        val haptics = prefs.getBoolean(KEY_HAPTICS, true)
        val p1x = prefs.getFloat(KEY_CURVE_P1X, 0.25f)
        val p1y = prefs.getFloat(KEY_CURVE_P1Y, 0.25f)
        val p2x = prefs.getFloat(KEY_CURVE_P2X, 0.75f)
        val p2y = prefs.getFloat(KEY_CURVE_P2Y, 0.75f)
        val preset = prefs.getString(KEY_CURVE_PRESET, "Linear") ?: "Linear"
        uiState.update {
            it.copy(
                dockSlots = slots,
                activeDockSlot = activeSlot,
                activeBrush = brushDefaultsFor(slots[activeSlot]),
                themeMode = themeMode,
                artistMode = artistMode,
                cleanMode = cleanMode,
                colorArgb = activeColor,
                mixSecondArgb = mixB,
                recentColors = recent,
                perspectiveMode = perspMode,
                perspectiveHorizonY = horizonY,
                hapticsEnabled = haptics,
                sPenCurveP1X = p1x,
                sPenCurveP1Y = p1y,
                sPenCurveP2X = p2x,
                sPenCurveP2Y = p2y,
                sPenCurvePreset = preset,
            )
        }
    }

    private fun applySavedEngineSettings() {
        bridge.setBackdropDark(uiState.value.themeMode == StudioThemeMode.DARK)
        bridge.setPaperPreset(prefs.getInt(KEY_PAPER_PRESET, NativeEngineBridge.PAPER_SMOOTH))
        bridge.setPaperStrength(prefs.getFloat(KEY_PAPER_STRENGTH, 0.25f))
        bridge.setBackground(prefs.getInt(KEY_BG_ARGB, 0xFFFFFFFF.toInt()), prefs.getBoolean(KEY_BG_TRANSPARENT, false))
        bridge.setSymmetryMode(prefs.getInt(KEY_SYMMETRY, NativeEngineBridge.SYMMETRY_OFF))
        bridge.setStabilizer(prefs.getFloat(KEY_STABILIZER, 0.25f))
        bridge.setPressureGamma(prefs.getFloat(KEY_PRESSURE_GAMMA, 1.0f))
        val pm = prefs.getInt(KEY_PERSPECTIVE, NativeEngineBridge.PERSPECTIVE_OFF)
        val hy = prefs.getFloat(KEY_HORIZON_Y, 0.45f)
        bridge.setPerspectiveGuide(pm, hy, 0.5f, hy, 0.12f, hy, 0.5f, 0.92f)
    }

    private fun savePreferences() {
        val s = uiState.value
        prefs.edit()
            .putString(KEY_DOCK_SLOTS, s.dockSlots.joinToString(","))
            .putInt(KEY_ACTIVE_DOCK_IDX, s.activeDockSlot)
            .putString(KEY_THEME, s.themeMode.name)
            .putString(KEY_ARTIST_MODE, s.artistMode.name)
            .putBoolean(KEY_CLEAN_MODE, s.cleanMode)
            .putInt(KEY_ACTIVE_COLOR, s.colorArgb)
            .putInt(KEY_DISH_COLOR_B, s.mixSecondArgb)
            .putString(KEY_RECENT_COLORS, s.recentColors.joinToString(","))
            .putBoolean(KEY_HAPTICS, s.hapticsEnabled)
            .putFloat(KEY_CURVE_P1X, s.sPenCurveP1X)
            .putFloat(KEY_CURVE_P1Y, s.sPenCurveP1Y)
            .putFloat(KEY_CURVE_P2X, s.sPenCurveP2X)
            .putFloat(KEY_CURVE_P2Y, s.sPenCurveP2Y)
            .putString(KEY_CURVE_PRESET, s.sPenCurvePreset)
            .apply()
    }

    private fun applyImmersiveFullscreen() {
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        val isLight = uiState.value.themeMode == StudioThemeMode.LIGHT
        controller.isAppearanceLightStatusBars = isLight
        controller.isAppearanceLightNavigationBars = isLight
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    private fun verifyOpenGlEs3Support(): Boolean {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return am.deviceConfigurationInfo.reqGlEsVersion >= 0x00030000
    }

    private fun performSubtleHaptic(view: View) {
        if (!uiState.value.hapticsEnabled) return
        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val vib = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            vib?.vibrate(VibrationEffect.createOneShot(8L, VibrationEffect.DEFAULT_AMPLITUDE))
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
        stopAnimationPlayback()
        glHandler.post {
            choreographer?.removeFrameCallback(frameCallback)
            frameScheduled = false
        }
        savePreferences()
        super.onPause()
    }

    override fun onDestroy() {
        stopAnimationPlayback()
        stopPoseTimer()
        toastClearRunnable?.let { mainHandler.removeCallbacks(it) }
        glHandler.post { bridge.destroy() }
        glThread.quitSafely()
        ioExecutor.shutdown()
        super.onDestroy()
    }

    // ---------- Native GitHub Releases Updater & Feedback Helpers ----------

    private fun readInstalledAppVersion(): Pair<String, Int> {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0)
            }
            val name = info.versionName?.ifBlank { "2.0" } ?: "2.0"
            val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else {
                @Suppress("DEPRECATION")
                info.versionCode
            }
            name to code
        } catch (_: Throwable) {
            "2.0" to 1
        }
    }

    private fun saveGithubRepoSetting(raw: String) {
        val normalized = normalizeGithubRepo(raw)
        if (normalized.isEmpty()) {
            showToast("Use owner/repo format")
            return
        }
        prefs.edit()
            .putString(KEY_GITHUB_REPO, normalized)
            .putLong(KEY_UPDATE_LAST_CHECK_MS, 0L)
            .apply()
        uiState.update { it.copy(githubRepo = normalized) }
        showToast("Saved repo: $normalized")
    }

    private fun checkForUpdates(force: Boolean) {
        val savedRepo = prefs.getString(KEY_GITHUB_REPO, DEFAULT_GITHUB_REPO) ?: DEFAULT_GITHUB_REPO
        val cur = uiState.value
        val repo = normalizeGithubRepo(cur.githubRepo.ifBlank { savedRepo }).ifEmpty { DEFAULT_GITHUB_REPO }
        if (!force) {
            val lastMs = prefs.getLong(KEY_UPDATE_LAST_CHECK_MS, 0L)
            if (System.currentTimeMillis() - lastMs < UPDATE_AUTO_CHECK_COOLDOWN_MS) return
        }
        uiState.update {
            it.copy(
                githubRepo = repo,
                updateChecking = true,
                updateStatus = UpdateCheckStatus.CHECKING,
                updateMessage = if (force) "Checking $repo…" else it.updateMessage,
            )
        }
        val verCode = cur.appVersionCode
        val verName = cur.appVersionName
        ioExecutor.execute {
            val res = checkForNativeAppUpdate(repo, verCode, verName)
            val now = System.currentTimeMillis()
            if (res.status == UpdateCheckStatus.UPDATE_AVAILABLE || res.status == UpdateCheckStatus.UP_TO_DATE) {
                prefs.edit().putLong(KEY_UPDATE_LAST_CHECK_MS, now).apply()
            }
            val dismissedKey = prefs.getString(KEY_UPDATE_DISMISSED_KEY, "") ?: ""
            mainHandler.post {
                val hideBanner = !force && res.update != null && res.update.updateKey == dismissedKey
                uiState.update {
                    it.copy(
                        updateChecking = false,
                        updateStatus = res.status,
                        updateMessage = res.message,
                        availableUpdate = res.update,
                        updateBannerDismissed = hideBanner,
                    )
                }
                if (force) showToast(res.message)
            }
        }
    }

    private fun dismissUpdateBanner() {
        val key = uiState.value.availableUpdate?.updateKey ?: ""
        if (key.isNotEmpty()) {
            prefs.edit().putString(KEY_UPDATE_DISMISSED_KEY, key).apply()
        }
        uiState.update { it.copy(updateBannerDismissed = true) }
    }

    private fun downloadAndInstallUpdate(info: AppUpdateInfo) {
        if (uiState.value.updateDownloading) return
        uiState.update { it.copy(updateDownloading = true, updateDownloadProgress = 0.02f) }
        showToast("Downloading v${info.versionName}…")
        ioExecutor.execute {
            val shareDir = File(cacheDir, "AtelierShare").apply { mkdirs() }
            val apkFile = File(shareDir, "atelier-touch-update-${info.versionName}.apk")
            val ok = downloadApkToFile(info.apkUrl, apkFile) { prog ->
                mainHandler.post { uiState.update { it.copy(updateDownloadProgress = prog) } }
            }
            mainHandler.post {
                uiState.update { it.copy(updateDownloading = false, updateDownloadProgress = 0f) }
                if (ok) {
                    try {
                        val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", apkFile)
                        val intent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(intent)
                        uiState.update { it.copy(updateBannerDismissed = true) }
                    } catch (t: Throwable) {
                        Log.w(TAG, "Installer launch failed, opening browser", t)
                        openExternalUrl(info.apkUrl)
                    }
                } else {
                    showToast("Direct download failed — opening release page")
                    openExternalUrl(info.releaseUrl)
                }
            }
        }
    }

    private fun openExternalUrl(url: String) {
        if (!url.startsWith("https://") && !url.startsWith("http://")) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: Throwable) {
            showToast("No browser available to open link")
        }
    }

    private fun captureCanvasForFeedback() {
        glHandler.post {
            val snap = bridge.readSnapshot()
            val maxDim = 960f
            val scale = minOf(1f, maxDim / maxOf(snap.canvasWidth, snap.canvasHeight).coerceAtLeast(1))
            val w = (snap.canvasWidth * scale).toInt().coerceAtLeast(64)
            val h = (snap.canvasHeight * scale).toInt().coerceAtLeast(64)
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val ok = bridge.exportCompositePreview(bmp)
            mainHandler.post {
                if (ok) {
                    uiState.update { it.copy(feedbackCaptureBitmap = bmp) }
                    showToast("Canvas snapshot attached")
                } else {
                    bmp.recycle()
                    showToast("Could not capture canvas")
                }
            }
        }
    }

    private fun loadFeedbackHistory() {
        val savedRepo = prefs.getString(KEY_GITHUB_REPO, DEFAULT_GITHUB_REPO) ?: DEFAULT_GITHUB_REPO
        val raw = prefs.getString(KEY_FEEDBACK_HISTORY, "[]") ?: "[]"
        val list = try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { add(LocalFeedbackEntry.fromJson(it)) }
                }
            }
        } catch (_: Throwable) {
            emptyList()
        }
        uiState.update { it.copy(githubRepo = savedRepo, feedbackHistory = list) }
    }

    private fun prependFeedbackHistory(entry: LocalFeedbackEntry) {
        val next = (listOf(entry) + uiState.value.feedbackHistory).take(30)
        val arr = JSONArray()
        next.forEach { arr.put(it.toJson()) }
        prefs.edit().putString(KEY_FEEDBACK_HISTORY, arr.toString()).apply()
        uiState.update { it.copy(feedbackHistory = next) }
    }

    private fun deleteFeedbackHistoryItem(id: String) {
        val next = uiState.value.feedbackHistory.filterNot { it.id == id }
        val arr = JSONArray()
        next.forEach { arr.put(it.toJson()) }
        prefs.edit().putString(KEY_FEEDBACK_HISTORY, arr.toString()).apply()
        uiState.update { it.copy(feedbackHistory = next) }
        showToast("Feedback removed")
    }

    private fun saveAndEmailFeedback(entry: LocalFeedbackEntry) {
        prependFeedbackHistory(entry)
        val bmp = uiState.value.feedbackCaptureBitmap
        val subject = "Atelier Touch Native Feedback (${entry.rating}/5)"
        val body = buildFeedbackBodyText(entry)
        ioExecutor.execute {
            var attachUri: Uri? = null
            if (bmp != null && !bmp.isRecycled) {
                try {
                    val shareDir = File(cacheDir, "AtelierShare").apply { mkdirs() }
                    val file = File(shareDir, "feedback_snapshot.png")
                    FileOutputStream(file).use { out -> bmp.compress(Bitmap.CompressFormat.PNG, 92, out) }
                    attachUri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
                } catch (t: Throwable) {
                    Log.w(TAG, "Feedback snapshot save failed", t)
                }
            }
            mainHandler.post {
                try {
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = if (attachUri != null) "image/png" else "text/plain"
                        putExtra(Intent.EXTRA_EMAIL, arrayOf(FEEDBACK_EMAIL_ADDRESS))
                        putExtra(Intent.EXTRA_SUBJECT, subject)
                        putExtra(Intent.EXTRA_TEXT, body)
                        if (attachUri != null) {
                            putExtra(Intent.EXTRA_STREAM, attachUri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    }
                    startActivity(Intent.createChooser(intent, "Send Feedback"))
                    uiState.update { it.copy(feedbackCaptureBitmap = null) }
                } catch (_: Throwable) {
                    showToast("No email app found — saved to history")
                }
            }
        }
    }

    private fun saveAndOpenGithubFeedback(entry: LocalFeedbackEntry) {
        prependFeedbackHistory(entry)
        val url = buildFeedbackGithubIssueUrl(uiState.value.githubRepo, entry)
        openExternalUrl(url)
        uiState.update { it.copy(feedbackCaptureBitmap = null) }
    }

    companion object {
        private const val TAG = "AtelierNative"
        private const val PREFS_NAME = "atelier_native_prefs_v2"
        private const val KEY_DOCK_SLOTS = "dock_slots"
        private const val KEY_ACTIVE_DOCK_IDX = "active_dock_idx"
        private const val KEY_THEME = "theme_mode"
        private const val KEY_ARTIST_MODE = "artist_mode"
        private const val KEY_CLEAN_MODE = "clean_mode"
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
        private const val KEY_PERSPECTIVE = "perspective_mode"
        private const val KEY_HORIZON_Y = "perspective_horizon_y"
        private const val KEY_HAPTICS = "haptics_enabled"
        private const val KEY_CURVE_P1X = "spen_curve_p1x"
        private const val KEY_CURVE_P1Y = "spen_curve_p1y"
        private const val KEY_CURVE_P2X = "spen_curve_p2x"
        private const val KEY_CURVE_P2Y = "spen_curve_p2y"
        private const val KEY_CURVE_PRESET = "spen_curve_preset"
        private const val KEY_GITHUB_REPO = "github_repo"
        private const val KEY_UPDATE_LAST_CHECK_MS = "update_last_check_ms"
        private const val KEY_UPDATE_DISMISSED_KEY = "update_dismissed_key"
        private const val KEY_FEEDBACK_HISTORY = "feedback_history_json"
    }
}
