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
import android.provider.OpenableColumns
import android.util.Log
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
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
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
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
    @Volatile private var stylusHoverActive = false
    @Volatile private var lastStylusEventMs = 0L
    private var strokeStartMs = 0L
    private var strokeStartScreenX = 0f
    private var strokeStartScreenY = 0f
    private var strokeMovedBeyondSlop = false
    private var activeGestureToolMode = ToolMode.BRUSH
    private var shapeStartCanvasX = 0f
    private var shapeStartCanvasY = 0f
    private var lastLiquifyCanvasX = 0f
    private var lastLiquifyCanvasY = 0f
    private var lastLiquifyCursorUiMs = 0L
    private val lassoPts = ArrayList<Float>(128)
    private val strokeGeoPts = ArrayList<Float>(256)
    private val strokeXypPts = ArrayList<Float>(384)
    private var singlePanActive = false
    private var lastSinglePanX = 0f
    private var lastSinglePanY = 0f
    private var swallowTouchUntilUp = false
    @Volatile private var sessionDirty = false
    @Volatile private var autosaveInFlight = false
    private var periodicAutosaveRunnable: Runnable? = null
    @Volatile private var latestColorDropTolerance = 0.18f
    private val colorDropUpdatePending = AtomicBoolean(false)
    @Volatile private var pendingAdjustmentPreviewTask: (() -> Unit)? = null
    private val adjustmentPreviewUpdatePending = AtomicBoolean(false)

    // Zero-allocation thread-safe motion sample staging (UI -> GL) to prevent 120Hz/240Hz S Pen buffer races
    private val motionStageLock = Any()
    private val motionStageDrainPosted = AtomicBoolean(false)
    private var motionStageCount = 0
    private var motionStageBaseTs = 0.0
    private val stageX = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageY = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageP = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageTilt = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageAzimuth = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageDtMs = FloatArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageToolType = IntArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)
    private val stageAction = IntArray(NativeEngineBridge.MOTION_BATCH_CAPACITY)


    // 2-finger pinch/pan/rotate & 2/3/4-finger tap undo/redo/fullscreen
    private var twoFingerActive = false
    private var lastMidX = 0f
    private var lastMidY = 0f
    private var lastSpan = 0f
    private var lastAngle = 0f
    private var pinchStartMs = 0L
    private var pinchStartSpan = 0f
    private var pinchStartAngle = 0f
    private var pinchStartMidX = 0f
    private var pinchStartMidY = 0f
    private var pinchScaleUnlocked = false
    private var pinchRotationUnlocked = false
    private var pinchSnappedFit = false
    private var hasPreQuickPinchView = false
    private var prePinchZoom = 1f
    private var prePinchPanX = 0f
    private var prePinchPanY = 0f
    private var prePinchRotRad = 0f
    private var rawRotationRad = 0f
    private var snappedCardinalDeg = Int.MIN_VALUE
    private var multiTapStartMs = 0L
    private var multiTapMaxPointers = 0
    private var multiTapMoved = false
    private var multiTapStartX0 = 0f
    private var multiTapStartY0 = 0f
    private var multiTapStartX1 = 0f
    private var multiTapStartY1 = 0f
    private var multiTapHasP1 = false
    private var multiTapSlopPx = 28f
    private var twoFingerGestureCommitted = false
    private var lastMultiTapActionMs = 0L

    // 1-finger touch-and-hold eyedropper + hold-at-end QuickShape + dock double-tap alternate brush size memory
    private var touchHoldEyedropperRunnable: Runnable? = null
    private var touchHoldStartX = 0f
    private var touchHoldStartY = 0f
    private var holdEyedropperActive = false
    private var quickShapeHoldRunnable: Runnable? = null
    private var quickShapeBadgeClearRunnable: Runnable? = null
    private var quickShapeAnchorScreenX = 0f
    private var quickShapeAnchorScreenY = 0f
    private var quickShapeSnappedThisStroke = false
    private var lastSelectionUiMs = 0L
    private var lastViewportSyncUiMs = 0L
    private val prevAltBrushSizes = HashMap<String, Float>()

    private var lastSnapshotEmitMs = 0L
    private var lastTimelapseCaptureMs = 0L
    private var toastClearRunnable: Runnable? = null
    private var animTickRunnable: Runnable? = null
    private var poseTimerRunnable: Runnable? = null
    private var lastReportedRotationDeg = 0f

    private fun resolveDisplayName(uri: Uri, fallback: String): String {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = cursor.getString(idx)
                        if (!name.isNullOrBlank()) return name
                    }
                }
            }
        } catch (_: Throwable) {}
        return uri.lastPathSegment?.substringAfterLast('/')?.ifBlank { fallback } ?: fallback
    }

    private val pickAbrLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    val fileName = resolveDisplayName(uri, "BrushPack.abr")
                    val rawName = fileName.substringBeforeLast('.').ifBlank { "Brush_Pack" }
                    if (bytes != null && bytes.size >= 8) {
                        importBrushFileBytes(fileName, rawName, bytes, activateFirst = true, announce = true)
                    } else {
                        mainHandler.post { showToast("Empty or unreadable brush pack") }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "Brush pack import failed", t)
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
                    val fileName = resolveDisplayName(uri, "Artwork.psd")
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    if (bytes != null && bytes.size >= 26) {
                        glHandler.post {
                            val count = bridge.importPsdBytes(bytes)
                            if (count > 0) {
                                applySavedEngineSettings()
                                fittedOnce = false
                                fitCanvasToViewport()
                                emitSnapshot()
                                sessionDirty = true
                                mainHandler.post {
                                    uiState.update { it.copy(currentProjectTitle = fileName.substringBeforeLast('.').ifBlank { it.currentProjectTitle }) }
                                    showToast("Imported $count layer(s) from $fileName")
                                }
                            } else {
                                mainHandler.post { showToast("Unsupported or corrupt .PSD") }
                            }
                        }
                    } else {
                        mainHandler.post { showToast("Invalid or empty .PSD file") }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "PSD import failed", t)
                    mainHandler.post { showToast("Could not import .PSD") }
                }
            }
        }
    }

    private var roomCodeRepo: RoomCodeRepository? = null
    private var lastCollabStrokeX = 0f
    private var lastCollabStrokeY = 0f
    private var lastCollabCursorMs = 0L
    private val collabBatchPts = FloatArray(COLLAB_BATCH_MAX_PTS * 3)
    private var collabBatchCount = 0
    private var collabBatchSeq = 0L
    private var collabBatchLastFlushMs = 0L
    private var collabDirtyMinTx = Int.MAX_VALUE
    private var collabDirtyMinTy = Int.MAX_VALUE
    private var collabDirtyMaxTx = Int.MIN_VALUE
    private var collabDirtyMaxTy = Int.MIN_VALUE

    private val pickAtelierLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    if (bytes == null || bytes.size < 32) {
                        mainHandler.post { showToast("Invalid .atelier package") }
                        return@execute
                    }
                    glHandler.post {
                        val result = ByteArrayInputStream(bytes).use { stream ->
                            AtelierPackageCodec.importProject(stream, bridge)
                        }
                        if (result != null) {
                            applySavedEngineSettings()
                            fittedOnce = false
                            fitCanvasToViewport()
                            emitSnapshot()
                            sessionDirty = true
                            mainHandler.post {
                                uiState.update { it.copy(currentProjectTitle = result.first) }
                                showToast("Opened \"${result.first}\" (${result.second} layers)")
                                StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                            }
                        } else {
                            mainHandler.post { showToast("Invalid .atelier package") }
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, ".atelier import failed", t)
                    mainHandler.post { showToast("Could not open .atelier file") }
                }
            }
        }
    }

    private val pickTipPngLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    contentResolver.openInputStream(uri)?.use { stream ->
                        val bmp = BitmapFactory.decodeStream(stream)
                        if (bmp != null) {
                            val alpha = ProceduralTipGrainFactory.extractAlphaFromBitmap(bmp, 96)
                            bmp.recycle()
                            glHandler.post { bridge.setCustomTipAlpha(alpha, 96, 96) }
                            mainHandler.post {
                                uiState.update { it.copy(customTipActive = true, customTipName = "Custom PNG") }
                                showToast("Applied custom PNG brush tip")
                            }
                        }
                    }
                } catch (_: Throwable) {
                    mainHandler.post { showToast("Could not read PNG tip") }
                }
            }
        }
    }

    private val pickGrainPngLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            ioExecutor.execute {
                try {
                    contentResolver.openInputStream(uri)?.use { stream ->
                        val bmp = BitmapFactory.decodeStream(stream)
                        if (bmp != null) {
                            val alpha = ProceduralTipGrainFactory.extractAlphaFromBitmap(bmp, 96)
                            bmp.recycle()
                            glHandler.post { bridge.setCustomGrainAlpha(alpha, 96, 96) }
                            mainHandler.post {
                                uiState.update { it.copy(customGrainActive = true, customGrainName = "Custom PNG") }
                                showToast("Applied custom PNG paper grain")
                            }
                        }
                    }
                } catch (_: Throwable) {
                    mainHandler.post { showToast("Could not read PNG grain") }
                }
            }
        }
    }

    private val pickLocalVideoLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) {
            uiState.update {
                it.copy(
                    videoInspiration = it.videoInspiration.copy(
                        visible = true,
                        minimized = false,
                        uriString = uri.toString(),
                        title = "Local Study Clip",
                    ),
                )
            }
            showToast("Loaded study video")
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
        val wcStepped = bridge.stepWatercolorSim(2)
        val wcFlowStillActive = if (wcStepped) bridge.isWatercolorFlowActive() else false
        if (wcStepped) {
            needsFrame = true
        }
        if (needsFrame) {
            needsFrame = false
            bridge.renderFrame(viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)
            val nowMs = System.currentTimeMillis()
            val flowSettledNow = wcStepped && !wcFlowStillActive
            if (flowSettledNow || nowMs - lastSnapshotEmitMs >= 120L) {
                lastSnapshotEmitMs = nowMs
                emitSnapshot()
                val cur = uiState.value
                val hasWater = bridge.hasWatercolorWater()
                if (cur.watercolorFlowActive != wcFlowStillActive || cur.paperWet != hasWater) {
                    uiState.update { it.copy(watercolorFlowActive = wcFlowStillActive, paperWet = hasWater) }
                }
            }
        }
        if (strokeActive || twoFingerActive || wcFlowStillActive) {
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
            setOnHoverListener { _, event -> handleCanvasHover(event) }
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
                            it.copy(
                                toolMode = mode,
                                showColorPopover = false,
                                loupeColorArgb = null,
                                transformDraft = if (mode == ToolMode.TRANSFORM) {
                                    TransformDraftState(active = true)
                                } else if (it.transformDraft.active) {
                                    TransformDraftState()
                                } else {
                                    it.transformDraft
                                },
                            )
                        }
                    },
                    onSelectDockSlot = { idx ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            val id = cur.dockSlots.getOrElse(idx) { "pencil" }
                            switchActiveBrush(cur, id, dockSlotIdx = idx, updateDockSlot = false).copy(
                                showColorPopover = false,
                                showQuickColors = false,
                                showValueRamp = false,
                                showToolDynamicsPopover = false,
                            )
                        }
                        savePreferences()
                    },
                    onSelectBrushFromLibrary = { brushId ->
                        performSubtleHaptic(this)
                        uiState.update { cur ->
                            switchActiveBrush(cur, brushId, dockSlotIdx = null, updateDockSlot = true)
                        }
                        savePreferences()
                    },

                    onUpdateBrush = { updated ->
                        uiState.update { cur ->
                            cur.copy(
                                activeBrush = updated,
                                activeVariantId = null,
                                perBrushTuning = cur.perBrushTuning + (updated.brushId to updated),
                            )
                        }
                        glHandler.post {
                            bridge.setWatercolorPhysics(updated.granulationDensity, updated.wetEdgeBleedRadius)
                            requestRender()
                        }
                        savePreferences()
                    },
                    onResetBrushDefaults = {
                        val id = uiState.value.activeBrush.brushId
                        val defaults = brushDefaultsFor(id)
                        uiState.update { cur ->
                            cur.copy(
                                activeBrush = defaults,
                                activeVariantId = null,
                                perBrushTuning = cur.perBrushTuning - id,
                            )
                        }
                        glHandler.post {
                            bridge.setWatercolorPhysics(defaults.granulationDensity, defaults.wetEdgeBleedRadius)
                            requestRender()
                        }
                        savePreferences()
                        showToast("Reset to defaults")
                    },
                    onSetStabilizer = { amount ->
                        glHandler.post { bridge.setStabilizer(amount); emitSnapshot() }
                        prefs.edit().putFloat(KEY_STABILIZER, amount).apply()
                    },
                    onSetPressureGamma = { gamma ->
                        // Keep linear Bezier when adjusting gamma directly so pressure curve is never double-applied
                        uiState.update {
                            it.copy(
                                sPenCurveP1X = 0.25f,
                                sPenCurveP1Y = 0.25f,
                                sPenCurveP2X = 0.75f,
                                sPenCurveP2Y = 0.75f,
                                sPenCurvePreset = "Gamma",
                            )
                        }
                        glHandler.post { bridge.setPressureGamma(gamma); emitSnapshot() }
                        prefs.edit().putFloat(KEY_PRESSURE_GAMMA, gamma).apply()
                        savePreferences()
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
                        uiState.update { cur ->
                            val filtered = cur.savedPalettes.filterNot { it.id == pal.id }
                            cur.copy(savedPalettes = listOf(pal) + filtered)
                        }
                        showToast("Saved palette \"${pal.name}\"")
                    },
                    onUpdateDishColor = { argb -> uiState.update { it.copy(dishMixedArgb = argb) } },
                    onToggleColorPopover = {
                        uiState.update {
                            val next = !it.showColorPopover
                            it.copy(
                                showColorPopover = next,
                                showToolDynamicsPopover = if (next) false else it.showToolDynamicsPopover,
                                showRightDrawer = if (next) false else it.showRightDrawer,
                                showQuickColors = if (next) false else it.showQuickColors,
                                showValueRamp = if (next) false else it.showValueRamp,
                                showTopMenuDrop = if (next) false else it.showTopMenuDrop,
                            )
                        }
                    },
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
                            uiState.update {
                                it.copy(
                                    hasSelection = false,
                                    selectionInverted = false,
                                    selectionOutlineKind = 0,
                                    selectionOutlineCanvasPts = emptyList(),
                                    selectionDragging = false,
                                )
                            }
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
                        uiState.update {
                            val next = !it.showRightDrawer
                            it.copy(
                                showRightDrawer = next,
                                showColorPopover = if (next) false else it.showColorPopover,
                                showToolDynamicsPopover = if (next) false else it.showToolDynamicsPopover,
                                showQuickColors = if (next) false else it.showQuickColors,
                                showValueRamp = if (next) false else it.showValueRamp,
                                showTopMenuDrop = if (next) false else it.showTopMenuDrop,
                            )
                        }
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
                        sessionDirty = true
                        glHandler.post {
                            bridge.initCanvas(w, h)
                            applySavedEngineSettings()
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
                        sessionDirty = true
                        glHandler.post {
                            val bmp = Bitmap.createBitmap(s.canvasWidth, s.canvasHeight, Bitmap.Config.ARGB_8888)
                            if (bridge.exportToBitmap(bmp)) {
                                bridge.initCanvas(nw, nh)
                                applySavedEngineSettings()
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
                        sessionDirty = true
                        glHandler.post {
                            if (bridge.applyEffect(lid, kind, p0, p1, p2, p3, presetId)) {
                                requestRender()
                                emitSnapshot()
                            }
                        }
                        showToast("Applied ${StudioCatalog.EFFECTS.getOrNull(kind)?.label ?: "Effect"}")
                    },
                    onSetModal = { modal ->
                        uiState.update {
                            it.copy(
                                activeModal = modal,
                                showColorPopover = false,
                                collabRoom = if (modal == ActiveModal.COLLAB_ROOM && it.collabRoom.unreadCount > 0) {
                                    it.collabRoom.copy(unreadCount = 0)
                                } else {
                                    it.collabRoom
                                },
                            )
                        }
                    },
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
                        sessionDirty = true
                        glHandler.post {
                            bridge.initCanvas(preset.width, preset.height)
                            applySavedEngineSettings()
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
                        glHandler.post {
                            bridge.wetPaperAll(0.85f)
                            requestRender()
                        }
                        uiState.update { it.copy(paperWet = true, watercolorFlowActive = !it.watercolorFlowPaused) }
                        showToast("Paper dampened for Wet-on-Wet")
                    },
                    onDryPaperAll = {
                        val lid = uiState.value.snapshot.activeLayerId
                        glHandler.post {
                            val baked = bridge.bakeAndDryWatercolor(lid)
                            requestRender()
                            emitSnapshot()
                            mainHandler.post {
                                uiState.update { it.copy(paperWet = false, watercolorFlowActive = false) }
                                showToast(if (baked) "Watercolor wash baked & dried" else "Paper dried")
                            }
                        }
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
                        showToast(if (next) "QuickShape ON · hold at stroke end to snap" else "QuickShape OFF")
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
                    onUpdateSPenCurve = { p1x, p1y, p2x, p2y, presetName, _ ->
                        uiState.update {
                            it.copy(
                                sPenCurveP1X = p1x,
                                sPenCurveP1Y = p1y,
                                sPenCurveP2X = p2x,
                                sPenCurveP2Y = p2y,
                                sPenCurvePreset = presetName,
                            )
                        }
                        // Exact Bezier curve is evaluated directly in normalizePressure(); keep engine gamma at 1.0f to avoid double-warping!
                        prefs.edit().putFloat(KEY_PRESSURE_GAMMA, 1.0f).apply()
                        glHandler.post { bridge.setPressureGamma(1.0f); emitSnapshot() }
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
                    ext = buildExtendedCallbacks(),
                )
            }
        }

        root.addView(surfaceView)
        root.addView(composeOverlay)
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (dismissTopOverlay()) return
                val cur = uiState.value
                when {
                    cur.layoutConfig.showPencilCase -> uiState.update {
                        it.copy(layoutConfig = it.layoutConfig.copy(showPencilCase = false))
                    }
                    cur.precisionDrafting.mode != PrecisionDraftingMode.OFF -> uiState.update {
                        it.copy(precisionDrafting = it.precisionDrafting.copy(mode = PrecisionDraftingMode.OFF))
                    }
                    cur.reference.visible -> uiState.update { it.copy(reference = it.reference.copy(visible = false)) }
                    cur.videoInspiration.visible -> uiState.update {
                        it.copy(videoInspiration = it.videoInspiration.copy(visible = false))
                    }
                    cur.hasSelection -> {
                        glHandler.post { bridge.clearSelection(); requestRender() }
                        uiState.update {
                            it.copy(
                                hasSelection = false,
                                selectionInverted = false,
                                selectionOutlineKind = 0,
                                selectionOutlineCanvasPts = emptyList(),
                                selectionDragging = false,
                            )
                        }
                    }
                    cur.singleTouchPanMode -> uiState.update { it.copy(singleTouchPanMode = false) }
                    cur.toolMode != ToolMode.BRUSH -> uiState.update { it.copy(toolMode = ToolMode.BRUSH) }
                    else -> moveTaskToBack(true)
                }
            }
        })


        applyImmersiveFullscreen()
        glHandler.post {
            choreographer = Choreographer.getInstance()
            val autosaveFile = autosaveSessionFile()
            var restoredTitle: String? = null
            if (autosaveFile.exists() && autosaveFile.length() > 64L) {
                try {
                    autosaveFile.inputStream().use { stream ->
                        val res = AtelierPackageCodec.importProject(stream, bridge)
                        if (res != null) {
                            restoredTitle = res.first
                            fittedOnce = false
                        }
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "Autosave restore skipped", t)
                }
            }
            applySavedEngineSettings()
            emitSnapshot()
            if (restoredTitle != null) {
                mainHandler.post {
                    uiState.update { it.copy(currentProjectTitle = restoredTitle!!, recoveredSessionBanner = true) }
                    showToast("Restored previous session")
                }
            }
        }
        scanWatchFolder()
        handleIncomingDeepLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingDeepLink(intent)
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
        uiState.update { it.copy(viewportW = viewportWidth, viewportH = viewportHeight, viewZoom = zoom) }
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

    private fun hasBlockingOverlay(cur: StudioUiState): Boolean =
        cur.showSplash ||
            (cur.availableUpdate != null && !cur.updateBannerDismissed) ||
            (cur.pendingWatchFiles.isNotEmpty() && !cur.watchPromptDismissed) ||
            cur.showTopMenuDrop ||
            cur.showQuickColors ||
            cur.showValueRamp ||
            cur.activeModal != ActiveModal.NONE ||
            cur.showToolDynamicsPopover ||
            cur.showColorPopover ||
            cur.showRightDrawer ||
            cur.textDraft.active ||
            cur.transformDraft.active ||
            cur.layoutConfig.showQuickBrushStrip

    /**
     * Unified Priority #1 overlay dismissal (shared by outside-canvas taps, Android Back, and Escape).
     * Returns true if a top overlay/popover/sheet was dismissed.
     */
    private fun dismissTopOverlay(): Boolean {
        val cur = uiState.value
        return when {
            cur.showSplash -> { uiState.update { it.copy(showSplash = false) }; true }
            cur.availableUpdate != null && !cur.updateBannerDismissed -> { dismissUpdateBanner(); true }
            cur.pendingWatchFiles.isNotEmpty() && !cur.watchPromptDismissed -> {
                uiState.update { it.copy(watchPromptDismissed = true) }; true
            }
            cur.showTopMenuDrop -> { uiState.update { it.copy(showTopMenuDrop = false) }; true }
            cur.showQuickColors || cur.showValueRamp -> {
                uiState.update { it.copy(showQuickColors = false, showValueRamp = false) }; true
            }
            cur.activeModal != ActiveModal.NONE -> {
                uiState.update { it.copy(activeModal = ActiveModal.NONE) }; true
            }
            cur.showToolDynamicsPopover -> {
                uiState.update { it.copy(showToolDynamicsPopover = false) }; true
            }
            cur.showColorPopover -> { uiState.update { it.copy(showColorPopover = false) }; true }
            cur.showRightDrawer -> { uiState.update { it.copy(showRightDrawer = false) }; true }
            cur.textDraft.active -> {
                uiState.update { it.copy(textDraft = it.textDraft.copy(active = false)) }; true
            }
            cur.transformDraft.active -> {
                uiState.update { it.copy(toolMode = ToolMode.BRUSH, transformDraft = TransformDraftState()) }; true
            }
            cur.layoutConfig.showQuickBrushStrip -> {
                uiState.update { it.copy(layoutConfig = it.layoutConfig.copy(showQuickBrushStrip = false)) }; true
            }
            else -> false
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (dismissTopOverlay()) return true
        }
        // Disable canvas shortcuts whenever any overlay, popover, or modal is open
        if (hasBlockingOverlay(uiState.value)) {
            return super.onKeyDown(keyCode, event)
        }
        if (event.isCtrlPressed || event.isMetaPressed) {
            when (keyCode) {
                KeyEvent.KEYCODE_Z -> {
                    if (event.isShiftPressed) performRedo(surfaceView) else performUndo(surfaceView)
                    return true
                }
                KeyEvent.KEYCODE_Y -> {
                    performRedo(surfaceView)
                    return true
                }
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun handleCanvasTouch(view: View, event: MotionEvent): Boolean {
        val actionMasked = event.actionMasked
        val actionIndex = event.actionIndex

        // GestureArbitrator Priority #1: swallowed sequences (dismissed overlay / palm / post-pinch tail)
        // never leak into multi-touch Undo, pinch-zoom, or stray canvas dots.
        if (swallowTouchUntilUp && actionMasked != MotionEvent.ACTION_DOWN) {
            if (actionMasked == MotionEvent.ACTION_UP || actionMasked == MotionEvent.ACTION_CANCEL) {
                swallowTouchUntilUp = false
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false
                twoFingerGestureCommitted = false
                strokeIsStylus = false
                strokePointerId = MotionEvent.INVALID_POINTER_ID
            }
            return true
        }

        // GestureArbitrator Priority #2 vs #3: active stylus wins over touch; otherwise arbitrate multi-touch
        if (!strokeIsStylus) {
            if (actionMasked == MotionEvent.ACTION_POINTER_DOWN) {
                if (hasBlockingOverlay(uiState.value)) {
                    dismissTopOverlay()
                    swallowTouchUntilUp = true
                    return true
                }
                cancelTouchHoldEyedropper()
                cancelQuickShapeHold()
                if (multiTapMaxPointers == 0) {
                    multiTapStartMs = event.eventTime
                    multiTapMoved = false
                    twoFingerGestureCommitted = false
                    multiTapStartX0 = event.getX(0)
                    multiTapStartY0 = event.getY(0)
                    if (event.pointerCount >= 2) {
                        multiTapStartX1 = event.getX(1)
                        multiTapStartY1 = event.getY(1)
                        multiTapHasP1 = true
                    } else {
                        multiTapHasP1 = false
                    }
                }
                multiTapMaxPointers = maxOf(multiTapMaxPointers, event.pointerCount)
            }
            if (event.pointerCount >= 2) {
                cancelTouchHoldEyedropper()
                cancelQuickShapeHold()
                if (strokeActive) {
                    val elapsedStroke = event.eventTime - strokeStartMs
                    if (!strokeMovedBeyondSlop && elapsedStroke in 0..160L) {
                        cancelStrayFingerStroke()
                    } else {
                        finishActiveStroke()
                    }
                }
                val tapSlop = (13f * resources.displayMetrics.density).coerceAtLeast(18f)
                if (hypot(event.getX(0) - multiTapStartX0, event.getY(0) - multiTapStartY0) > tapSlop) {
                    multiTapMoved = true
                    twoFingerGestureCommitted = true
                }
                if (multiTapHasP1 && hypot(event.getX(1) - multiTapStartX1, event.getY(1) - multiTapStartY1) > tapSlop) {
                    multiTapMoved = true
                    twoFingerGestureCommitted = true
                }
                if (event.pointerCount == 2) {
                    handleTwoFingerTransform(event)
                }
                return true
            }
        }

        when (actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val cur = uiState.value
                if (hasBlockingOverlay(cur)) {
                    dismissTopOverlay()
                    swallowTouchUntilUp = true
                    return true
                }
                swallowTouchUntilUp = false
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false
                twoFingerGestureCommitted = false

                // 1-Finger Pan Mode (Single-Touch Companion Move toggle)
                if (cur.singleTouchPanMode) {
                    singlePanActive = true
                    strokePointerId = event.getPointerId(actionIndex)
                    lastSinglePanX = event.getX(actionIndex)
                    lastSinglePanY = event.getY(actionIndex)
                    return true
                }
                singlePanActive = false

                val pointerId = event.getPointerId(actionIndex)
                val toolType = event.getToolType(actionIndex)
                val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER
                if (isStylus) {
                    sawStylusThisSession = true
                    lastStylusEventMs = event.eventTime
                    // Request raw unbuffered S Pen motion delivery to minimize ink-to-glass latency
                    view.requestUnbufferedDispatch(event)
                } else {
                    // Smart S Pen palm rejection: ignore broad palm rests & accidental finger touches during stylus hover or right after lift
                    val density = resources.displayMetrics.density
                    val isBroadPalm = event.getTouchMajor(actionIndex) > 42f * density &&
                        event.getTouchMinor(actionIndex) > 26f * density
                    val stylusGuardActive = stylusHoverActive ||
                        (lastStylusEventMs > 0L && (event.eventTime - lastStylusEventMs) in 0L..320L)
                    if (isBroadPalm || stylusGuardActive) {
                        swallowTouchUntilUp = true
                        return true
                    }
                }
                val barrelPressed = isStylus && ((event.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY) != 0)
                if (barrelPressed && cur.sPenBarrelAction == SPenBarrelAction.UNDO) {
                    performUndo(view)
                    return true
                }
                if (barrelPressed && cur.sPenBarrelAction == SPenBarrelAction.QUICK_MENU) {
                    uiState.update { it.copy(activeModal = ActiveModal.QUICK_MENU) }
                    return true
                }

                strokePointerId = pointerId
                strokeIsStylus = isStylus
                strokeStartMs = event.eventTime
                strokeStartScreenX = event.getX(actionIndex)
                strokeStartScreenY = event.getY(actionIndex)
                strokeMovedBeyondSlop = false

                val rawSx = event.getX(actionIndex)
                val rawSy = event.getY(actionIndex)
                val (sx, sy) = applyFingerOffsetScreen(rawSx, rawSy, isStylus, cur.fingerOffset)
                if (!isStylus && cur.fingerOffset.offsetDp > 0) {
                    uiState.update { it.copy(fingerTouchActive = true, fingerTouchX = rawSx, fingerTouchY = rawSy) }
                }

                val rawCx = screenToCanvasX(sx, sy)
                val rawCy = screenToCanvasY(sx, sy)
                val (cx, cy) = snapPointToPrecisionTool(
                    rawCx, rawCy, cur.snapshot.canvasWidth, cur.snapshot.canvasHeight, cur.precisionDrafting,
                )
                activeGestureToolMode = when {
                    toolType == MotionEvent.TOOL_TYPE_ERASER -> ToolMode.BRUSH
                    barrelPressed && cur.sPenBarrelAction == SPenBarrelAction.EYEDROPPER -> ToolMode.EYEDROPPER
                    else -> cur.toolMode
                }

                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        sampleColorAndPreview(sx, sy, cx.toInt(), cy.toInt())
                        return true
                    }
                    ToolMode.FILL, ToolMode.SHAPE, ToolMode.SELECT_WAND -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.SELECT_RECT -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        uiState.update {
                            it.copy(
                                selectionOutlineKind = 1,
                                selectionOutlineCanvasPts = listOf(cx, cy, cx, cy),
                                selectionDragging = true,
                                viewZoom = zoom,
                                viewPanX = panX,
                                viewPanY = panY,
                            )
                        }
                        return true
                    }
                    ToolMode.SELECT_ELLIPSE -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        uiState.update {
                            it.copy(
                                selectionOutlineKind = 2,
                                selectionOutlineCanvasPts = listOf(cx, cy, cx, cy),
                                selectionDragging = true,
                                viewZoom = zoom,
                                viewPanX = panX,
                                viewPanY = panY,
                            )
                        }
                        return true
                    }
                    ToolMode.SELECT_LASSO -> {
                        lassoPts.clear()
                        lassoPts.add(cx)
                        lassoPts.add(cy)
                        lastSelectionUiMs = event.eventTime
                        uiState.update {
                            it.copy(
                                selectionOutlineKind = 3,
                                selectionOutlineCanvasPts = listOf(cx, cy),
                                selectionDragging = true,
                                viewZoom = zoom,
                                viewPanX = panX,
                                viewPanY = panY,
                            )
                        }
                        return true
                    }
                    ToolMode.LIQUIFY -> {
                        lastLiquifyCanvasX = cx
                        lastLiquifyCanvasY = cy
                        uiState.update { it.copy(liquifyCursorActive = true, liquifyCursorX = sx, liquifyCursorY = sy, viewZoom = zoom) }
                        return true
                    }
                    ToolMode.TRANSFORM -> {
                        shapeStartCanvasX = cx
                        shapeStartCanvasY = cy
                        return true
                    }
                    ToolMode.BRUSH -> {
                        clearMotionStage()
                        strokeActive = true
                        strokeGeoPts.clear()
                        strokeXypPts.clear()
                        strokeGeoPts.add(cx); strokeGeoPts.add(cy)
                        lastCollabStrokeX = cx; lastCollabStrokeY = cy
                        val pressure = normalizePressure(event.getPressure(actionIndex), isStylus)
                        val tilt = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, actionIndex))
                        val azimuth = normalizeAzimuth(event.getAxisValue(MotionEvent.AXIS_ORIENTATION, actionIndex))
                        val ts = event.eventTime.toDouble()

                        val brushState = cur.activeBrush
                        val meta = StudioCatalog.getBrush(brushState.brushId)
                        if (isStylus) sawStylusThisSession = true
                        val barrelErase = barrelPressed && cur.sPenBarrelAction == SPenBarrelAction.ERASE
                        val fingerBlendOverride = !isStylus && sawStylusThisSession && cur.fingerBlendsWithStylus
                        val brushMode = when {
                            toolType == MotionEvent.TOOL_TYPE_ERASER || barrelErase -> NativeEngineBridge.BRUSH_ERASER
                            fingerBlendOverride -> NativeEngineBridge.BRUSH_SMUDGE
                            else -> meta.engineMode
                        }
                        val kernelId = when {
                            toolType == MotionEvent.TOOL_TYPE_ERASER || barrelErase || fingerBlendOverride -> NativeEngineBridge.KERNEL_ROUND
                            else -> meta.kernelId
                        }
                        val layerId = cur.snapshot.activeLayerId
                        val argb = cur.colorArgb
                        strokeXypPts.add(cx); strokeXypPts.add(cy); strokeXypPts.add(pressure)

                        val eraserStyle = cur.eraserStyle
                        val blendSubMode = cur.blendSubMode
                        val bristleSpread = cur.bristleSpread
                        val sampleAllLayers = cur.sampleAllLayers
                        val multiEnabled = cur.multiColorEnabled
                        val multiMode = cur.multiColorMode
                        val multiColors = cur.multiColorStops.toIntArray()
                        val stab = cur.snapshot.stabilizer
                        val ropePx = if (stab >= 0.55f) (stab - 0.50f) * 32f else 0f
                        val velocityTaper = when {
                            brushState.spacing >= 0.26f -> 0f
                            brushMode == NativeEngineBridge.BRUSH_CALLIGRAPHY -> (brushState.taper * 0.65f).coerceIn(0f, 0.54f)
                            brushMode == NativeEngineBridge.BRUSH_ROTRING -> (brushState.taper * 0.45f).coerceIn(0f, 0.32f)
                            brushMode == NativeEngineBridge.BRUSH_PENCIL || brushMode == NativeEngineBridge.BRUSH_CHARCOAL -> 0.28f
                            else -> brushState.taper * 0.42f
                        }
                        val paintLoad = if (brushMode == NativeEngineBridge.BRUSH_OIL || brushMode == NativeEngineBridge.BRUSH_ACRYLIC) {
                            (brushState.paintLoad * (0.55f + brushState.flow * 0.45f)).coerceIn(0.15f, 1.0f)
                        } else {
                            brushState.paintLoad.coerceIn(0.15f, 1.0f)
                        }
                        val roundness = brushState.roundness.coerceIn(0.12f, 1.0f)

                        strokeActive = true
                        holdEyedropperActive = false
                        quickShapeSnappedThisStroke = false
                        quickShapeAnchorScreenX = rawSx
                        quickShapeAnchorScreenY = rawSy
                        cancelQuickShapeHold()
                        beginCollabStrokeBatch(cx, cy, pressure, brushState.size, event.eventTime)
                        if (cur.fadeWhileDrawing && !cur.isActivelyDrawing) {
                            uiState.update { it.copy(isActivelyDrawing = true) }
                        }
                        // Arm Procreate/Webapp Touch-and-Hold Eyedropper (400ms stationary hold -> instant loupe!)
                        cancelTouchHoldEyedropper()
                        if (!barrelPressed && toolType != MotionEvent.TOOL_TYPE_ERASER) {
                            touchHoldStartX = rawSx
                            touchHoldStartY = rawSy
                            val armedPointerId = pointerId
                            val holdSx = sx
                            val holdSy = sy
                            val holdCx = cx.toInt()
                            val holdCy = cy.toInt()
                            val holdTask = Runnable {
                                if (strokeActive && strokePointerId == armedPointerId && !twoFingerActive) {
                                    // Cancel the single stationary dot cleanly and enter live loupe sampling
                                    clearMotionStage()
                                    strokeActive = false
                                    holdEyedropperActive = true
                                    activeGestureToolMode = ToolMode.EYEDROPPER
                                    strokeGeoPts.clear()
                                    strokeXypPts.clear()
                                    resetCollabStrokeStaging()
                                    uiState.update { it.copy(isActivelyDrawing = false) }
                                    glHandler.post {
                                        bridge.endStroke()
                                        bridge.undoTiles()
                                        requestRender()
                                        emitSnapshot()
                                    }
                                    sampleColorAndPreview(holdSx, holdSy, holdCx, holdCy)
                                    performSubtleHaptic(view)
                                }
                            }
                            touchHoldEyedropperRunnable = holdTask
                            mainHandler.postDelayed(holdTask, 400L)
                        }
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
                            bridge.setBrushExtraDynamics(eraserStyle, blendSubMode, bristleSpread, sampleAllLayers)
                            bridge.setBrushDynamicsEx(
                                roundness = roundness,
                                angleDeg = brushState.angleDeg,
                                angleJitter = brushState.angleJitter,
                                sizeJitter = brushState.sizeJitter,
                                opacityJitter = brushState.opacityJitter,
                                hueJitter = brushState.hueJitter,
                                velocityTaper = velocityTaper,
                                ropeRadiusPx = ropePx,
                                paintLoad = paintLoad,
                                usePaperAsGrain = brushState.grainAmount > 0.25f,
                                dashStyle = brushState.dashStyle,
                            )
                            bridge.setWatercolorPhysics(brushState.granulationDensity, brushState.wetEdgeBleedRadius)
                            bridge.setMultiColorBrush(multiEnabled, multiMode, multiColors)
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
                if (swallowTouchUntilUp) return true
                val pIndex = event.findPointerIndex(strokePointerId)
                if (pIndex < 0) return false
                if (singlePanActive) {
                    val nx = event.getX(pIndex)
                    val ny = event.getY(pIndex)
                    panX += (nx - lastSinglePanX)
                    panY += (ny - lastSinglePanY)
                    lastSinglePanX = nx
                    lastSinglePanY = ny
                    val nowPan = event.eventTime
                    if (nowPan - lastViewportSyncUiMs >= 16L) {
                        lastViewportSyncUiMs = nowPan
                        uiState.update { it.copy(viewPanX = panX, viewPanY = panY, viewZoom = zoom) }
                    }
                    glHandler.post { requestRender() }
                    return true
                }
                val curMove = uiState.value
                val rawSx = event.getX(pIndex)
                val rawSy = event.getY(pIndex)
                val toolTypeMove = event.getToolType(pIndex)
                val isStylusMove = toolTypeMove == MotionEvent.TOOL_TYPE_STYLUS || toolTypeMove == MotionEvent.TOOL_TYPE_ERASER
                val (sx, sy) = applyFingerOffsetScreen(rawSx, rawSy, isStylusMove, curMove.fingerOffset)
                if (!isStylusMove && curMove.fingerOffset.offsetDp > 0) {
                    uiState.update { it.copy(fingerTouchActive = true, fingerTouchX = rawSx, fingerTouchY = rawSy) }
                }

                val rawCx = screenToCanvasX(sx, sy)
                val rawCy = screenToCanvasY(sx, sy)
                val (cx, cy) = snapPointToPrecisionTool(
                    rawCx, rawCy, curMove.snapshot.canvasWidth, curMove.snapshot.canvasHeight, curMove.precisionDrafting,
                )

                when (activeGestureToolMode) {
                    ToolMode.EYEDROPPER -> {
                        sampleColorAndPreview(sx, sy, cx.toInt(), cy.toInt())
                        return true
                    }
                    ToolMode.LIQUIFY -> {
                        val nowUi = event.eventTime
                        if (nowUi - lastLiquifyCursorUiMs >= 16L) {
                            lastLiquifyCursorUiMs = nowUi
                            uiState.update { it.copy(liquifyCursorActive = true, liquifyCursorX = sx, liquifyCursorY = sy, viewZoom = zoom) }
                        }
                        val startLx = lastLiquifyCanvasX
                        val startLy = lastLiquifyCanvasY
                        val dx = cx - startLx
                        val dy = cy - startLy
                        if (hypot(dx, dy) > 1.5f) {
                            val s = uiState.value
                            val lid = s.snapshot.activeLayerId
                            val mode = s.liquifyMode
                            val r = s.liquifyRadius
                            val str = s.liquifyStrength
                            glHandler.post {
                                bridge.liquifyAt(lid, mode, startLx, startLy, dx, dy, r, str)
                                requestRender()
                            }
                            lastLiquifyCanvasX = cx
                            lastLiquifyCanvasY = cy
                        }
                        return true
                    }
                    ToolMode.SELECT_RECT -> {
                        val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                        val nowSel = event.eventTime
                        if (nowSel - lastSelectionUiMs >= 16L) {
                            lastSelectionUiMs = nowSel
                            uiState.update {
                                it.copy(
                                    selectionOutlineKind = 1,
                                    selectionOutlineCanvasPts = listOf(x0, y0, cx, cy),
                                    selectionDragging = true,
                                )
                            }
                        }
                        glHandler.post {
                            bridge.setSelectionRect(x0, y0, cx, cy)
                            requestRender()
                        }
                        return true
                    }
                    ToolMode.SELECT_ELLIPSE -> {
                        val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                        val nowSel = event.eventTime
                        if (nowSel - lastSelectionUiMs >= 16L) {
                            lastSelectionUiMs = nowSel
                            uiState.update {
                                it.copy(
                                    selectionOutlineKind = 2,
                                    selectionOutlineCanvasPts = listOf(x0, y0, cx, cy),
                                    selectionDragging = true,
                                )
                            }
                        }
                        glHandler.post {
                            bridge.setSelectionEllipse(x0, y0, cx, cy)
                            requestRender()
                        }
                        return true
                    }
                    ToolMode.SELECT_LASSO -> {
                        if (lassoPts.size < 2048) {
                            val lastIdx = lassoPts.size - 2
                            val shouldAdd = lastIdx < 0 || hypot(cx - lassoPts[lastIdx], cy - lassoPts[lastIdx + 1]) >= 4.5f
                            if (shouldAdd) {
                                lassoPts.add(cx)
                                lassoPts.add(cy)
                            }
                        }
                        val nowSel = event.eventTime
                        if (nowSel - lastSelectionUiMs >= 16L) {
                            lastSelectionUiMs = nowSel
                            val copyPts = lassoPts.toList()
                            uiState.update {
                                it.copy(
                                    selectionOutlineKind = 3,
                                    selectionOutlineCanvasPts = copyPts,
                                    selectionDragging = true,
                                )
                            }
                        }
                        return true
                    }
                    ToolMode.FILL, ToolMode.SHAPE, ToolMode.TRANSFORM, ToolMode.SELECT_WAND -> return true
                    ToolMode.BRUSH -> {
                        if (!strokeActive) return false
                        val moveSlop = resources.displayMetrics.density * 14f
                        if (!strokeMovedBeyondSlop && hypot(rawSx - strokeStartScreenX, rawSy - strokeStartScreenY) > moveSlop) {
                            strokeMovedBeyondSlop = true
                        }
                        if (touchHoldEyedropperRunnable != null) {
                            val holdSlop = resources.displayMetrics.density * 12f
                            if (hypot(rawSx - touchHoldStartX, rawSy - touchHoldStartY) > holdSlop) {
                                cancelTouchHoldEyedropper()
                            }
                        }
                        // Procreate-style Hold-at-End QuickShape: arm 360ms stationary pause timer once stroke has traveled >22dp
                        if (curMove.quickShapeEnabled && !quickShapeSnappedThisStroke && strokeGeoPts.size >= 12) {
                            val qsMoveSlop = resources.displayMetrics.density * 10f
                            val minTravel = resources.displayMetrics.density * 22f
                            val totalTravel = hypot(rawSx - strokeStartScreenX, rawSy - strokeStartScreenY)
                            val anchorDrift = hypot(rawSx - quickShapeAnchorScreenX, rawSy - quickShapeAnchorScreenY)
                            if (totalTravel >= minTravel || strokeGeoPts.size >= 24) {
                                if (quickShapeHoldRunnable == null || anchorDrift > qsMoveSlop) {
                                    quickShapeAnchorScreenX = rawSx
                                    quickShapeAnchorScreenY = rawSy
                                    armQuickShapeHold(view, strokePointerId)
                                }
                            }
                        }
                        val baseTs = event.eventTime.toDouble()
                        val toolType = event.getToolType(pIndex)
                        val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER
                        if (isStylus) lastStylusEventMs = event.eventTime
                        val historyCount = event.historySize

                        synchronized(motionStageLock) {
                            motionStageBaseTs = baseTs
                            for (h in 0 until historyCount) {
                                if (motionStageCount >= NativeEngineBridge.MOTION_BATCH_CAPACITY) break
                                val (hxOff, hyOff) = applyFingerOffsetScreen(
                                    event.getHistoricalX(pIndex, h),
                                    event.getHistoricalY(pIndex, h),
                                    isStylus,
                                    curMove.fingerOffset,
                                )
                                val (hcx, hcy) = snapPointToPrecisionTool(
                                    screenToCanvasX(hxOff, hyOff),
                                    screenToCanvasY(hxOff, hyOff),
                                    curMove.snapshot.canvasWidth,
                                    curMove.snapshot.canvasHeight,
                                    curMove.precisionDrafting,
                                )
                                val idx = motionStageCount++
                                stageX[idx] = hcx
                                stageY[idx] = hcy
                                stageP[idx] = normalizePressure(event.getHistoricalPressure(pIndex, h), isStylus)
                                stageTilt[idx] = normalizeTilt(event.getHistoricalAxisValue(MotionEvent.AXIS_TILT, pIndex, h))
                                stageAzimuth[idx] = normalizeAzimuth(event.getHistoricalAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex, h))
                                stageDtMs[idx] = (event.getHistoricalEventTime(h).toDouble() - baseTs).toFloat()
                                stageToolType[idx] = toolType
                                stageAction[idx] = MotionEvent.ACTION_MOVE
                            }
                            if (motionStageCount < NativeEngineBridge.MOTION_BATCH_CAPACITY) {
                                val idx = motionStageCount++
                                stageX[idx] = cx
                                stageY[idx] = cy
                                stageP[idx] = normalizePressure(event.getPressure(pIndex), isStylus)
                                stageTilt[idx] = normalizeTilt(event.getAxisValue(MotionEvent.AXIS_TILT, pIndex))
                                stageAzimuth[idx] = normalizeAzimuth(event.getAxisValue(MotionEvent.AXIS_ORIENTATION, pIndex))
                                stageDtMs[idx] = 0f
                                stageToolType[idx] = toolType
                                stageAction[idx] = MotionEvent.ACTION_MOVE
                            }
                        }

                        if (strokeGeoPts.size < 2048) {
                            strokeGeoPts.add(cx); strokeGeoPts.add(cy)
                        }
                        if (strokeXypPts.size < 3072) {
                            strokeXypPts.add(cx); strokeXypPts.add(cy)
                            strokeXypPts.add(normalizePressure(event.getPressure(pIndex), isStylus))
                        }
                        appendCollabStrokePoint(
                            curMove = curMove,
                            cx = cx,
                            cy = cy,
                            pressure = normalizePressure(event.getPressure(pIndex), isStylus),
                            eventTimeMs = event.eventTime,
                        )
                        lastCollabStrokeX = cx
                        lastCollabStrokeY = cy
                        if (motionStageDrainPosted.compareAndSet(false, true)) {
                            glHandler.post {
                                drainMotionStageOnGl()
                                requestRender()
                            }
                        }
                        return true
                    }
                }
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                cancelTouchHoldEyedropper()
                cancelQuickShapeHold()
                if (actionMasked == MotionEvent.ACTION_CANCEL) {
                    resetCollabStrokeStaging()
                }
                if (swallowTouchUntilUp) {
                    swallowTouchUntilUp = false
                    strokePointerId = MotionEvent.INVALID_POINTER_ID
                    return true
                }
                if (singlePanActive) {
                    singlePanActive = false
                    strokePointerId = MotionEvent.INVALID_POINTER_ID
                    uiState.update { it.copy(viewPanX = panX, viewPanY = panY, viewZoom = zoom) }
                    return true
                }

                if (uiState.value.liquifyCursorActive || uiState.value.fingerTouchActive || uiState.value.isActivelyDrawing || uiState.value.selectionDragging) {
                    uiState.update {
                        it.copy(
                            liquifyCursorActive = false,
                            fingerTouchActive = false,
                            isActivelyDrawing = false,
                            selectionDragging = false,
                        )
                    }
                }
                if (
                    actionMasked == MotionEvent.ACTION_UP &&
                    multiTapMaxPointers >= 2 &&
                    !multiTapMoved &&
                    !twoFingerGestureCommitted &&
                    !hasBlockingOverlay(uiState.value)
                ) {
                    val elapsed = event.eventTime - multiTapStartMs
                    val sinceLastTapAction = event.eventTime - lastMultiTapActionMs
                    if (elapsed in 1..235 && sinceLastTapAction >= 260L) {
                        lastMultiTapActionMs = event.eventTime
                        when {
                            multiTapMaxPointers == 2 -> performUndo(view)
                            multiTapMaxPointers == 3 -> performRedo(view)
                            multiTapMaxPointers >= 4 -> toggleFullscreenUi()
                        }
                    }
                } else if (actionMasked == MotionEvent.ACTION_UP && multiTapMaxPointers < 2 && !twoFingerGestureCommitted) {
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
                            val sampleAll = cur.sampleAllLayers
                            glHandler.post {
                                if (bridge.fillAtEx(cur.snapshot.activeLayerId, cx.toInt(), cy.toInt(), cur.colorArgb, cur.fillTolerance, cur.activeBrush.opacity, sampleAll, 1)) {
                                    sessionDirty = true
                                    requestRender()
                                    emitSnapshot()
                                    maybeCaptureTimelapse()
                                }
                            }
                            scheduleDebouncedAutosave()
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
                            uiState.update {
                                it.copy(
                                    hasSelection = true,
                                    selectionInverted = false,
                                    selectionOutlineKind = 1,
                                    selectionOutlineCanvasPts = listOf(x0, y0, cx, cy),
                                    selectionDragging = false,
                                    viewZoom = zoom,
                                    viewPanX = panX,
                                    viewPanY = panY,
                                )
                            }
                        }
                        ToolMode.SELECT_ELLIPSE -> {
                            val x0 = shapeStartCanvasX; val y0 = shapeStartCanvasY
                            glHandler.post { bridge.setSelectionEllipse(x0, y0, cx, cy); requestRender() }
                            uiState.update {
                                it.copy(
                                    hasSelection = true,
                                    selectionInverted = false,
                                    selectionOutlineKind = 2,
                                    selectionOutlineCanvasPts = listOf(x0, y0, cx, cy),
                                    selectionDragging = false,
                                    viewZoom = zoom,
                                    viewPanX = panX,
                                    viewPanY = panY,
                                )
                            }
                        }
                        ToolMode.SELECT_LASSO -> {
                            if (lassoPts.size >= 6) {
                                val arr = lassoPts.toFloatArray()
                                val outlineCopy = lassoPts.toList()
                                glHandler.post {
                                    if (bridge.setSelectionLasso(arr)) {
                                        requestRender()
                                        uiState.update {
                                            it.copy(
                                                hasSelection = true,
                                                selectionInverted = false,
                                                selectionOutlineKind = 3,
                                                selectionOutlineCanvasPts = outlineCopy,
                                                selectionDragging = false,
                                                viewZoom = zoom,
                                                viewPanX = panX,
                                                viewPanY = panY,
                                            )
                                        }
                                    }
                                }
                            } else {
                                uiState.update {
                                    it.copy(
                                        selectionOutlineKind = 0,
                                        selectionOutlineCanvasPts = emptyList(),
                                        selectionDragging = false,
                                    )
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
                                    uiState.update {
                                        it.copy(
                                            hasSelection = true,
                                            selectionInverted = false,
                                            selectionOutlineKind = 0,
                                            selectionOutlineCanvasPts = emptyList(),
                                            selectionDragging = false,
                                        )
                                    }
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

                if (strokeIsStylus) lastStylusEventMs = event.eventTime
                multiTapMaxPointers = 0
                multiTapMoved = false
                twoFingerActive = false
                twoFingerGestureCommitted = false
                strokeIsStylus = false
                strokePointerId = MotionEvent.INVALID_POINTER_ID
                view.performClick()
                return true
            }

            MotionEvent.ACTION_POINTER_UP -> {
                val upId = event.getPointerId(actionIndex)
                if (upId == strokePointerId && strokeActive) finishActiveStroke()
                if (event.pointerCount <= 2) {
                    twoFingerActive = false
                    // Once a 2-finger pan/zoom/rotate committed, swallow the remaining finger until lift
                    // so releasing it never fires a stray fill, dot, or eyedropper pick.
                    if (twoFingerGestureCommitted) {
                        swallowTouchUntilUp = true
                    }
                }
                return true
            }
        }
        return false
    }

    private fun cancelTouchHoldEyedropper() {
        touchHoldEyedropperRunnable?.let { mainHandler.removeCallbacks(it) }
        touchHoldEyedropperRunnable = null
    }

    private fun cancelQuickShapeHold() {
        quickShapeHoldRunnable?.let { mainHandler.removeCallbacks(it) }
        quickShapeHoldRunnable = null
    }

    private fun showQuickShapeSnappedBadge(label: String) {
        quickShapeBadgeClearRunnable?.let { mainHandler.removeCallbacks(it) }
        uiState.update { it.copy(quickShapeSnappedBadge = "QuickShape · $label") }
        val clearTask = Runnable {
            uiState.update { it.copy(quickShapeSnappedBadge = null) }
        }
        quickShapeBadgeClearRunnable = clearTask
        mainHandler.postDelayed(clearTask, 1650L)
    }

    private fun armQuickShapeHold(view: View, armedPointerId: Int) {
        cancelQuickShapeHold()
        val task = Runnable {
            if (!strokeActive || strokePointerId != armedPointerId || twoFingerActive || quickShapeSnappedThisStroke) {
                return@Runnable
            }
            val cur = uiState.value
            if (!cur.quickShapeEnabled || strokeGeoPts.size < 12) return@Runnable
            val qsArr = strokeGeoPts.toFloatArray()
            val lid = cur.snapshot.activeLayerId
            val argb = cur.colorArgb
            val bSize = cur.activeBrush.size
            val bOp = cur.activeBrush.opacity

            quickShapeSnappedThisStroke = true
            swallowTouchUntilUp = true
            strokeActive = false
            sessionDirty = true
            strokeGeoPts.clear()
            strokeXypPts.clear()
            if (cur.isActivelyDrawing) {
                uiState.update { it.copy(isActivelyDrawing = false) }
            }
            glHandler.post {
                drainMotionStageOnGl()
                bridge.endStroke()
                val label = bridge.recognizeAndDrawQuickShape(lid, qsArr, argb, bSize.coerceAtLeast(3f), bOp, false)
                requestRender()
                emitSnapshot()
                maybeCaptureTimelapse()
                if (label.isNotEmpty()) {
                    mainHandler.post {
                        performSubtleHaptic(view)
                        StudioAudioEngine.play(StudioAudioEngine.Cue.SNAP, uiState.value.audioFeedbackEnabled)
                        showQuickShapeSnappedBadge(label)
                    }
                }
            }
            scheduleDebouncedAutosave()
        }
        quickShapeHoldRunnable = task
        mainHandler.postDelayed(task, 360L)
    }

    private fun toggleFullscreenUi() {
        var nextHidden = false
        uiState.update { cur ->
            nextHidden = !cur.fullscreenUiHidden
            cur.copy(
                fullscreenUiHidden = nextHidden,
                showTopMenuDrop = false,
                showColorPopover = false,
                showQuickColors = false,
                showValueRamp = false,
                showToolDynamicsPopover = false,
                showRightDrawer = false,
                activeModal = ActiveModal.NONE,
                layoutConfig = cur.layoutConfig.copy(showQuickBrushStrip = false),
            )
        }
        performSubtleHaptic(surfaceView)
        showToast(if (nextHidden) "Fullscreen · 4-finger tap or pill to restore" else "Studio UI restored")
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
            pinchStartMs = event.eventTime
            pinchStartSpan = span
            pinchStartAngle = angle
            pinchStartMidX = midX
            pinchStartMidY = midY
            pinchScaleUnlocked = false
            pinchRotationUnlocked = false
            pinchSnappedFit = false
            rawRotationRad = rotationRad
            snappedCardinalDeg = Int.MIN_VALUE
            return
        }

        if (pinchSnappedFit) return

        val cur = uiState.value
        val elapsedPinch = event.eventTime - pinchStartMs
        val density = resources.displayMetrics.density
        val totalPanDist = hypot(midX - pinchStartMidX, midY - pinchStartMidY)
        val totalSpanDrift = kotlin.math.abs(span - pinchStartSpan) / pinchStartSpan.coerceAtLeast(1f)
        val totalSpanPx = kotlin.math.abs(span - pinchStartSpan)
        var totalTwistRad = angle - pinchStartAngle
        while (totalTwistRad > PI.toFloat()) totalTwistRad -= (2.0 * PI).toFloat()
        while (totalTwistRad < -PI.toFloat()) totalTwistRad += (2.0 * PI).toFloat()
        val absTotalTwistDeg = kotlin.math.abs(Math.toDegrees(totalTwistRad.toDouble())).toFloat()

        // Immediately suppress 2-finger Undo/Redo once any intentional pan, zoom, or twist begins
        if (totalPanDist > 10f * density || totalSpanDrift > 0.035f || totalSpanPx > 10f * density || absTotalTwistDeg > 5.0f) {
            multiTapMoved = true
            twoFingerGestureCommitted = true
        }

        // Webapp/Procreate Quick-Pinch In -> Snap cleanly to Fit Screen (and remember prior view!)
        if (!cur.lockZoom && elapsedPinch in 1..270 && pinchStartSpan > 90f && span < pinchStartSpan * 0.62f) {
            pinchSnappedFit = true
            multiTapMoved = true
            twoFingerGestureCommitted = true
            prePinchZoom = zoom
            prePinchPanX = panX
            prePinchPanY = panY
            prePinchRotRad = rotationRad
            hasPreQuickPinchView = true
            glHandler.post { fitCanvasToViewport() }
            performSubtleHaptic(surfaceView)
            showToast("Fit to Screen")
            return
        }

        // Reverse Quick-Pinch Out -> Return to Exact Previous Zoom/Pan/Rotation View!
        if (!cur.lockZoom && hasPreQuickPinchView && elapsedPinch in 1..280 && pinchStartSpan < 260f && span > pinchStartSpan * 1.48f) {
            pinchSnappedFit = true
            multiTapMoved = true
            twoFingerGestureCommitted = true
            zoom = prePinchZoom
            panX = prePinchPanX
            panY = prePinchPanY
            rotationRad = prePinchRotRad
            rawRotationRad = prePinchRotRad
            hasPreQuickPinchView = false
            val deg = (Math.toDegrees(rotationRad.toDouble()) % 360.0).toFloat()
            lastReportedRotationDeg = deg
            uiState.update { it.copy(canvasRotationDeg = deg, viewZoom = zoom) }
            glHandler.post { requestRender() }
            performSubtleHaptic(surfaceView)
            showToast("Restored Previous View")
            return
        }

        // Independent deadzones prevent accidental canvas tilt during zoom and accidental zoom during twist
        val scaleDeadzoneRatio = if (pinchRotationUnlocked) 0.11f else 0.045f
        val scaleDeadzonePx = (if (pinchRotationUnlocked) 18f else 9f) * density
        if (!cur.lockZoom && !pinchScaleUnlocked && (totalSpanDrift > scaleDeadzoneRatio || totalSpanPx > scaleDeadzonePx)) {
            pinchScaleUnlocked = true
            multiTapMoved = true
            twoFingerGestureCommitted = true
        }
        val rotDeadzoneDeg = if (pinchScaleUnlocked) 18.0f else 13.5f
        var justUnlockedRot = false
        if (!cur.lockRotation && !pinchRotationUnlocked && absTotalTwistDeg > rotDeadzoneDeg) {
            pinchRotationUnlocked = true
            justUnlockedRot = true
            multiTapMoved = true
            twoFingerGestureCommitted = true
        }

        val scaleFactor = if (cur.lockZoom || !pinchScaleUnlocked) 1f else (span / lastSpan)
        val newZoom = (zoom * scaleFactor).coerceIn(0.08f, 12f)
        val actualScale = newZoom / zoom
        panX += (midX - lastMidX)
        panY += (midY - lastMidY)
        val dx = midX - (viewportWidth * 0.5f + panX)
        val dy = midY - (viewportHeight * 0.5f + panY)
        panX -= dx * (actualScale - 1f)
        panY -= dy * (actualScale - 1f)
        zoom = newZoom
        if (!cur.lockRotation && pinchRotationUnlocked) {
            var deltaAngle = if (justUnlockedRot) 0f else (angle - lastAngle)
            if (deltaAngle > PI.toFloat()) deltaAngle -= (2.0 * PI).toFloat()
            if (deltaAngle < -PI.toFloat()) deltaAngle += (2.0 * PI).toFloat()
            rawRotationRad += deltaAngle

            val rawDegWrap = Math.toDegrees(rawRotationRad.toDouble()) % 360.0
            val normRawDeg = (if (rawDegWrap > 180.0) rawDegWrap - 360.0 else if (rawDegWrap < -180.0) rawDegWrap + 360.0 else rawDegWrap).toFloat()

            // Magnetic snap to cardinal angles (0°, ±90°, ±180°) within ±4.5° with subtle haptic click
            val cardinals = intArrayOf(0, 90, -90, 180, -180)
            var matchedCardinal = Int.MIN_VALUE
            for (c in cardinals) {
                if (kotlin.math.abs(normRawDeg - c) <= 4.5f) {
                    matchedCardinal = c
                    break
                }
            }
            val effectiveDeg = if (matchedCardinal != Int.MIN_VALUE) {
                if (snappedCardinalDeg != matchedCardinal) {
                    snappedCardinalDeg = matchedCardinal
                    performSubtleHaptic(surfaceView)
                }
                if (matchedCardinal == -180) 180f else matchedCardinal.toFloat()
            } else {
                snappedCardinalDeg = Int.MIN_VALUE
                normRawDeg
            }
            rotationRad = (effectiveDeg * PI / 180.0).toFloat()
            if (kotlin.math.abs(effectiveDeg - lastReportedRotationDeg) >= 0.4f) {
                lastReportedRotationDeg = effectiveDeg
                uiState.update { it.copy(canvasRotationDeg = effectiveDeg) }
            }
        }
        lastMidX = midX; lastMidY = midY; lastSpan = span; lastAngle = angle
        val nowVp = event.eventTime
        if (nowVp - lastViewportSyncUiMs >= 16L) {
            lastViewportSyncUiMs = nowVp
            uiState.update { it.copy(viewZoom = zoom, viewPanX = panX, viewPanY = panY) }
        }
        requestRender()
    }

    private fun drainMotionStageOnGl() {
        motionStageDrainPosted.set(false)
        var count = 0
        var baseTs = 0.0
        synchronized(motionStageLock) {
            count = motionStageCount
            if (count > 0) {
                baseTs = motionStageBaseTs
                for (i in 0 until count) {
                    bridge.writeMotionSample(
                        index = i,
                        x = stageX[i],
                        y = stageY[i],
                        pressure = stageP[i],
                        tilt = stageTilt[i],
                        azimuth = stageAzimuth[i],
                        dtMs = stageDtMs[i],
                        toolType = stageToolType[i],
                        action = stageAction[i],
                    )
                }
                motionStageCount = 0
            }
        }
        if (count > 0) {
            bridge.pushMotionBatch(count, baseTs)
        }
    }

    private fun clearMotionStage() {
        synchronized(motionStageLock) {
            motionStageCount = 0
        }
        motionStageDrainPosted.set(false)
    }

    private fun cancelStrayFingerStroke() {
        cancelTouchHoldEyedropper()
        cancelQuickShapeHold()
        clearMotionStage()
        strokeActive = false
        strokeIsStylus = false
        strokePointerId = MotionEvent.INVALID_POINTER_ID
        strokeGeoPts.clear()
        strokeXypPts.clear()
        if (uiState.value.isActivelyDrawing) {
            uiState.update { it.copy(isActivelyDrawing = false) }
        }
        glHandler.post {
            val beforeUndoCount = bridge.readSnapshot().undoCount
            bridge.endStroke()
            val afterUndoCount = bridge.readSnapshot().undoCount
            // Roll back ONLY if this stray finger touch actually pushed a new undo step;
            // never undo a real prior stroke when the stray touch landed out-of-bounds or on a hidden layer.
            if (afterUndoCount > beforeUndoCount) {
                bridge.undoTiles()
            }
            requestRender()
            emitSnapshot()
        }
    }

    private fun scheduleDebouncedAutosave() {
        periodicAutosaveRunnable?.let { mainHandler.removeCallbacks(it) }
        val r = Runnable {
            if (!strokeActive && sessionDirty && !autosaveInFlight) {
                saveAutosaveSessionAsync()
            }
        }
        periodicAutosaveRunnable = r
        mainHandler.postDelayed(r, 12_000L)
    }

    private fun finishActiveStroke() {
        cancelTouchHoldEyedropper()
        cancelQuickShapeHold()
        strokeActive = false
        strokeIsStylus = false
        strokePointerId = MotionEvent.INVALID_POINTER_ID
        sessionDirty = true
        if (uiState.value.isActivelyDrawing) {
            uiState.update { it.copy(isActivelyDrawing = false) }
        }
        val cur = uiState.value
        flushCollabStrokeBatch(cur, finalFlush = true)
        // QuickShape now snaps on hold-at-end (armQuickShapeHold) so natural freehand strokes remain untouched on lift!
        val vecArr = if (cur.vectorInkEnabled && strokeXypPts.size >= 6) strokeXypPts.toFloatArray() else null
        val argb = cur.colorArgb
        val bSize = cur.activeBrush.size
        val bOp = cur.activeBrush.opacity
        val bTaper = cur.activeBrush.taper
        strokeGeoPts.clear()
        strokeXypPts.clear()
        glHandler.post {
            drainMotionStageOnGl()
            bridge.endStroke()
            if (vecArr != null) {
                val id = bridge.addVectorStroke(argb, bSize, bOp, bTaper, cur.snapshot.stabilizer, vecArr)
                if (id > 0) {
                    val cnt = bridge.getVectorStrokeCount()
                    uiState.update { it.copy(vectorStrokeCount = cnt) }
                }
            }
            val wcHasWater = bridge.hasWatercolorWater()
            val wcActive = bridge.isWatercolorFlowActive()
            if (wcHasWater || wcActive) {
                uiState.update { it.copy(paperWet = wcHasWater, watercolorFlowActive = wcActive) }
            }
            requestRender()
            emitSnapshot()
            maybeCaptureTimelapse()
        }
        scheduleDebouncedAutosave()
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
        StudioAudioEngine.play(StudioAudioEngine.Cue.UNDO, uiState.value.audioFeedbackEnabled)
    }

    private fun performRedo(view: View) {
        glHandler.post {
            if (bridge.redoTiles() > 0) {
                requestRender()
                emitSnapshot()
            }
        }
        performSubtleHaptic(view)
        StudioAudioEngine.play(StudioAudioEngine.Cue.REDO, uiState.value.audioFeedbackEnabled)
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
            val layers = bridge.readLayers()
            val id = UUID.randomUUID().toString()
            val atelierFile = File(projectsDir(), "${id}.atelier")
            val atelierTmp = File(projectsDir(), "${id}.atelier.tmp")
            val savedPkg = AtelierPackageCodec.exportProjectToFile(
                outFile = atelierTmp,
                title = title,
                bridge = bridge,
                layers = layers,
                canvasW = snap.canvasWidth,
                canvasH = snap.canvasHeight,
            )
            if (savedPkg) {
                if (atelierFile.exists()) atelierFile.delete()
                atelierTmp.renameTo(atelierFile)
            } else {
                atelierTmp.delete()
            }
            val fullBmp = Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888)
            val thumbBmp = Bitmap.createBitmap(320, ((snap.canvasHeight.toFloat() / snap.canvasWidth.coerceAtLeast(1)) * 320).toInt().coerceIn(160, 480), Bitmap.Config.ARGB_8888)
            val okFull = bridge.exportToBitmap(fullBmp)
            bridge.exportCompositePreview(thumbBmp)
            if (okFull) {
                ioExecutor.execute {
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
                        showToast("Saved \"$title\" (${layers.size} layer(s))")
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
            val atelierFile = File(projectsDir(), "${entry.id}.atelier")
            val fullFile = File(projectsDir(), "${entry.id}.png")
            if (atelierFile.exists() && atelierFile.length() > 64L) {
                glHandler.post {
                    val restored = try {
                        atelierFile.inputStream().use { stream ->
                            AtelierPackageCodec.importProject(stream, bridge)
                        }
                    } catch (_: Throwable) {
                        null
                    }
                    if (restored != null) {
                        applySavedEngineSettings()
                        fittedOnce = false
                        fitCanvasToViewport()
                        emitSnapshot()
                        mainHandler.post {
                            uiState.update { it.copy(currentProjectTitle = entry.title) }
                            showToast("Opened \"${entry.title}\" (${restored.second} layer(s))")
                        }
                    } else if (fullFile.exists()) {
                        ioExecutor.execute {
                            val bmp = BitmapFactory.decodeFile(fullFile.absolutePath) ?: return@execute
                            glHandler.post {
                                bridge.initCanvas(bmp.width, bmp.height)
                                val layerId = bridge.readSnapshot().activeLayerId
                                bridge.importBitmapToLayer(layerId, bmp)
                                bmp.recycle()
                                applySavedEngineSettings()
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
                }
                return@execute
            }
            if (!fullFile.exists()) return@execute
            val bmp = BitmapFactory.decodeFile(fullFile.absolutePath) ?: return@execute
            glHandler.post {
                bridge.initCanvas(bmp.width, bmp.height)
                val layerId = bridge.readSnapshot().activeLayerId
                bridge.importBitmapToLayer(layerId, bmp)
                bmp.recycle()
                applySavedEngineSettings()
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
            File(projectsDir(), "${entry.id}.atelier").delete()
            File(projectsDir(), "${entry.id}.png").delete()
            File(projectsDir(), "${entry.id}_thumb.png").delete()
            persistGalleryIndex(next)
        }
    }

    // ---------- Export (PNG / Transparent PNG / JPEG / WebP / PSD) ----------
    private fun exportArtwork(format: ExportFormat, share: Boolean, transparentOverride: Boolean = false) {
        glHandler.post {
            val snap = bridge.readSnapshot()
            val prevBgArgb = prefs.getInt(KEY_BG_ARGB, 0xFFFFFFFF.toInt())
            val prevBgTrans = prefs.getBoolean(KEY_BG_TRANSPARENT, false)
            if (transparentOverride && format == ExportFormat.PNG && !prevBgTrans) {
                bridge.setBackground(prevBgArgb, true)
            }
            val psdBytes = if (format == ExportFormat.PSD) bridge.exportPsdBytes() else null
            val bmp = if (format == ExportFormat.PSD) null else {
                Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888).also {
                    if (!bridge.exportToBitmap(it)) {
                        it.recycle()
                        if (transparentOverride && format == ExportFormat.PNG && !prevBgTrans) {
                            bridge.setBackground(prevBgArgb, false)
                        }
                        mainHandler.post { showToast("Export failed") }
                        return@post
                    }
                }
            }
            if (transparentOverride && format == ExportFormat.PNG && !prevBgTrans) {
                bridge.setBackground(prevBgArgb, false)
                requestRender()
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
            roundness = m.defaultRoundness,
            angleDeg = m.defaultAngleDeg,
            angleJitter = m.defaultAngleJitter,
            sizeJitter = m.defaultSizeJitter,
            opacityJitter = m.defaultOpacityJitter,
            paintLoad = m.defaultPaintLoad,
            granulationDensity = m.defaultGranulationDensity,
            wetEdgeBleedRadius = m.defaultWetEdgeBleedRadius,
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

    private fun normalizePressure(raw: Float, isStylus: Boolean): Float {
        if (!isStylus) {
            // Webapp parity: steady natural finger baseline so strokes taper cleanly by velocity instead of capacitive contact-area jumps
            return 0.85f
        }
        // Webapp sPenUtils.ts parity: Samsung Galaxy Wacom EMR S Pens reach ~0.70-0.75 under comfortable firm pressure.
        // Normalize raw hardware pressure against 0.70 ceiling so artists never have to mash the nib on glass.
        val x = (raw / 0.70f).coerceIn(0.01f, 1.0f)
        val cur = uiState.value
        val p1x = cur.sPenCurveP1X.coerceIn(0.05f, 0.95f)
        val p1y = cur.sPenCurveP1Y.coerceIn(0.0f, 1.0f)
        val p2x = cur.sPenCurveP2X.coerceIn(0.05f, 0.95f)
        val p2y = cur.sPenCurveP2Y.coerceIn(0.0f, 1.0f)
        // Solve cubic Bezier X(t) = x via 10 binary search iterations, then evaluate Y(t)
        var lo = 0f
        var hi = 1f
        var t = x
        repeat(10) {
            val u = 1f - t
            val bx = 3f * u * u * t * p1x + 3f * u * t * t * p2x + t * t * t
            if (bx < x) lo = t else hi = t
            t = (lo + hi) * 0.5f
        }
        val u = 1f - t
        val by = 3f * u * u * t * p1y + 3f * u * t * t * p2y + t * t * t
        return by.coerceIn(0.01f, 1.0f)
    }

    private fun normalizeTilt(rawRad: Float): Float {
        // Webapp computeSPenTiltMetrics parity: upright writing grip (0°..28°) stays crisp at 0.0,
        // then smoothly ramps side-of-lead tilt shading across 28°..72°.
        val tiltDeg = rawRad * (180f / PI.toFloat())
        return ((tiltDeg - 28f) / 44f).coerceIn(0f, 1f)
    }

    private fun normalizeAzimuth(rawOrientationRad: Float): Float {
        // Android MotionEvent.AXIS_ORIENTATION has 0 pointing straight UP (-Y screen axis).
        // Convert to standard canvas-space atan2 radians and compensate for canvas rotation / horizontal flip.
        val screenAngle = rawOrientationRad - PI.toFloat() * 0.5f
        val canvasAngle = screenAngle - rotationRad
        return if (viewFlipX) PI.toFloat() - canvasAngle else canvasAngle
    }

    private fun fitCanvasToViewport() {
        val snap = bridge.readSnapshot()
        val padX = 0.78f
        val padY = 0.80f
        val fitX = (viewportWidth * padX) / snap.canvasWidth.coerceAtLeast(1)
        val fitY = (viewportHeight * padY) / snap.canvasHeight.coerceAtLeast(1)
        zoom = minOf(fitX, fitY).coerceIn(0.08f, 4f)
        panX = 0f; panY = 0f; rotationRad = 0f
        lastReportedRotationDeg = 0f
        mainHandler.post {
            uiState.update { it.copy(canvasRotationDeg = 0f, viewZoom = zoom, viewPanX = 0f, viewPanY = 0f) }
        }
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

    private fun switchActiveBrush(
        cur: StudioUiState,
        targetBrushId: String,
        dockSlotIdx: Int? = null,
        updateDockSlot: Boolean = false,
    ): StudioUiState {
        val currentId = cur.activeBrush.brushId
        val nextPerBrush = cur.perBrushTuning + (currentId to cur.activeBrush)
        val restoredTuning = nextPerBrush[targetBrushId] ?: brushDefaultsFor(targetBrushId)
        val nextPerSize = cur.perBrushSizeNotches + (currentId to cur.savedSizeNotches)
        val nextPerOp = cur.perBrushOpacityNotches + (currentId to cur.savedOpacityNotches)
        val restoredSizeNotches = nextPerSize[targetBrushId] ?: cur.savedSizeNotches
        val restoredOpNotches = nextPerOp[targetBrushId] ?: cur.savedOpacityNotches
        val prevId = if (currentId != targetBrushId) currentId else cur.pencilCasePrevBrushId
        val recents = (listOf(targetBrushId) + cur.recentBrushIds.filter { it != targetBrushId }).take(10)
        val slots = if (updateDockSlot) {
            cur.dockSlots.toMutableList().apply {
                if (cur.activeDockSlot in indices) this[cur.activeDockSlot] = targetBrushId
            }
        } else {
            cur.dockSlots
        }
        val isWetSlot = targetBrushId == "water" ||
            targetBrushId == "clear_water" ||
            targetBrushId == "water_lift" ||
            restoredTuning.wetMix > 0.35f
        return cur.copy(
            dockSlots = slots,
            activeDockSlot = dockSlotIdx ?: cur.activeDockSlot,
            toolMode = ToolMode.BRUSH,
            activeBrush = restoredTuning,
            activeVariantId = null,
            activeImportedAbrId = null,
            perBrushTuning = nextPerBrush,
            perBrushSizeNotches = nextPerSize,
            perBrushOpacityNotches = nextPerOp,
            savedSizeNotches = restoredSizeNotches,
            savedOpacityNotches = restoredOpNotches,
            recentBrushIds = recents,
            pencilCasePrevBrushId = prevId,
            wetStripCollapsed = if (isWetSlot) false else true,
        )
    }

    private fun importedAbrDir(): File = File(filesDir, "imported_abr").apply { mkdirs() }

    private fun autosaveSessionFile(): File = File(filesDir, "autosave_session.atelier")

    private fun saveAutosaveSessionAsync() {
        if (!sessionDirty || autosaveInFlight) return
        val cur = uiState.value
        val title = cur.currentProjectTitle
        val w = cur.snapshot.canvasWidth
        val h = cur.snapshot.canvasHeight
        autosaveInFlight = true
        glHandler.post {
            try {
                val layersNow = bridge.readLayers()
                val tmpFile = File(filesDir, "autosave_session.atelier.tmp")
                val ok = AtelierPackageCodec.exportProjectToFile(tmpFile, title, bridge, layersNow, w, h)
                if (ok) {
                    val dst = autosaveSessionFile()
                    if (dst.exists()) dst.delete()
                    tmpFile.renameTo(dst)
                    sessionDirty = false
                }
            } catch (t: Throwable) {
                Log.w(TAG, "Autosave failed", t)
            } finally {
                autosaveInFlight = false
            }
        }
    }

    private fun importAbrBytes(
        rawPackName: String,
        bytes: ByteArray,
        activateFirst: Boolean,
        announce: Boolean,
    ) {
        val cleanPack = rawPackName.replace(Regex("[^A-Za-z0-9_\\- ]"), "_").trim().ifBlank { "ABR_Pack" }
        val fileKey = "${cleanPack}_${bytes.size}.abr"
        val storedFile = File(importedAbrDir(), fileKey)
        try {
            storedFile.writeBytes(bytes)
        } catch (t: Throwable) {
            Log.w(TAG, "Could not persist ABR file", t)
        }
        glHandler.post {
            val decoded = bridge.decodeAbrAndApplyTip(bytes, 0)
            if (decoded.isNotEmpty()) {
                val parts = decoded.split("|")
                val count = (parts.getOrNull(0)?.toIntOrNull() ?: 1).coerceAtLeast(1)
                val firstTipName = parts.getOrNull(2)?.ifBlank { "$cleanPack #1" } ?: "$cleanPack #1"
                val dim = parts.getOrNull(3) ?: ""
                val maxTips = count.coerceAtMost(24)
                val newEntries = ArrayList<ImportedAbrBrush>(maxTips)
                for (i in 0 until maxTips) {
                    val tipLabel = if (i == 0) {
                        firstTipName
                    } else {
                        val tipInfo = bridge.decodeAbrAndApplyTip(bytes, i)
                        tipInfo.split("|").getOrNull(2)?.ifBlank { "$cleanPack #${i + 1}" } ?: "$cleanPack #${i + 1}"
                    }
                    newEntries.add(
                        ImportedAbrBrush(
                            id = "${fileKey}_$i",
                            packName = cleanPack,
                            tipIndex = i,
                            label = tipLabel,
                            filePath = storedFile.absolutePath,
                        ),
                    )
                }
                if (activateFirst) {
                    bridge.decodeAbrAndApplyTip(bytes, 0)
                    requestRender()
                }
                mainHandler.post {
                    uiState.update { cur ->
                        val existingById = cur.importedAbrBrushes.associateBy { it.id }.toMutableMap()
                        newEntries.forEach { existingById[it.id] = it }
                        cur.copy(
                            abrImportedCount = existingById.size,
                            importedAbrBrushes = existingById.values.toList(),
                            activeImportedAbrId = if (activateFirst) newEntries.firstOrNull()?.id else cur.activeImportedAbrId,
                            customTipActive = if (activateFirst) true else cur.customTipActive,
                            customTipName = if (activateFirst) firstTipName else cur.customTipName,
                        )
                    }
                    savePreferences()
                    if (announce) {
                        showToast("Loaded $maxTips .ABR tip(s) · Active: $firstTipName ($dim)")
                    }
                }
            } else {
                val items = StudioPresets.parseAbrSummary(bytes.inputStream())
                mainHandler.post {
                    uiState.update { it.copy(abrImportedCount = it.abrImportedCount + items.size) }
                    if (announce) showToast("Parsed ${items.size} .ABR brush definition(s)")
                }
            }
        }
    }

    private fun selectImportedAbrBrush(abr: ImportedAbrBrush) {
        ioExecutor.execute {
            val file = File(abr.filePath)
            if (!file.exists()) {
                mainHandler.post { showToast("ABR file missing on disk") }
                return@execute
            }
            val bytes = try { file.readBytes() } catch (_: Throwable) { null } ?: return@execute
            glHandler.post {
                val res = bridge.decodeAbrAndApplyTip(bytes, abr.tipIndex)
                if (res.isNotEmpty()) {
                    requestRender()
                    mainHandler.post {
                        uiState.update {
                            it.copy(
                                toolMode = ToolMode.BRUSH,
                                activeImportedAbrId = abr.id,
                                customTipActive = true,
                                customTipName = abr.label,
                            )
                        }
                        performSubtleHaptic(surfaceView)
                        showToast("Active .ABR tip: ${abr.label}")
                    }
                } else {
                    mainHandler.post { showToast("Could not activate .ABR tip") }
                }
            }
        }
    }

    private fun importBrushFileBytes(
        fileName: String,
        rawPackName: String,
        bytes: ByteArray,
        activateFirst: Boolean,
        announce: Boolean,
    ) {
        val lower = fileName.lowercase()
        // 1. Atelier JSON brush pack
        val trimmedHead = bytes.take(32).toByteArray().toString(Charsets.UTF_8).trimStart()
        if (lower.endsWith(".json") || trimmedHead.startsWith("{")) {
            val parsed = StudioPresets.parseJsonBrushPack(bytes.toString(Charsets.UTF_8))
            if (parsed.isNotEmpty()) {
                mainHandler.post {
                    uiState.update { cur ->
                        val merged = (cur.customBrushPresets + parsed).distinctBy { it.first }.takeLast(32)
                        cur.copy(customBrushPresets = merged)
                    }
                    savePreferences()
                    if (activateFirst) {
                        val first = parsed.first().second
                        uiState.update { it.copy(activeBrush = first, toolMode = ToolMode.BRUSH) }
                    }
                    if (announce) showToast("Imported ${parsed.size} JSON brush preset(s)")
                }
                return
            }
        }
        // 2. GIMP .GBR binary brush tip
        val gbr = StudioPresets.decodeGbrBrush(bytes)
        if (lower.endsWith(".gbr") || gbr != null) {
            if (gbr != null) {
                glHandler.post {
                    bridge.setCustomTipAlpha(gbr.alpha, gbr.width, gbr.height)
                    requestRender()
                    mainHandler.post {
                        uiState.update {
                            it.copy(
                                toolMode = ToolMode.BRUSH,
                                customTipActive = true,
                                customTipName = gbr.name,
                                abrImportedCount = it.abrImportedCount + 1,
                            )
                        }
                        if (announce) showToast("Loaded .GBR tip: ${gbr.name}")
                    }
                }
                return
            }
        }
        // 3. Adobe Photoshop .ABR brush pack
        importAbrBytes(rawPackName, bytes, activateFirst = activateFirst, announce = announce)
    }

    private fun scanWatchFolder(announce: Boolean = false) {
        ioExecutor.execute {
            val appDir = File(getExternalFilesDir(null) ?: filesDir, "brushes").apply { mkdirs() }
            val dirs = mutableListOf(appDir)
            try {
                val pubDocs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
                if (pubDocs != null) {
                    val pubBrushes = File(pubDocs, "AtelierTouch/Brushes")
                    if (pubBrushes.exists() && pubBrushes.isDirectory) dirs.add(pubBrushes)
                }
            } catch (_: Throwable) {}

            val supportedExts = listOf(".abr", ".gbr", ".json")
            val foundPaths = linkedSetOf<String>()
            var nativeCount = 0
            dirs.forEach { d ->
                val json = bridge.scanBrushFolder(d.absolutePath)
                try {
                    val arr = JSONArray(json)
                    nativeCount += arr.length()
                    for (i in 0 until arr.length()) {
                        val name = arr.optString(i, "")
                        if (supportedExts.any { name.endsWith(it, ignoreCase = true) }) {
                            val f = File(d, name)
                            if (f.exists() && f.isFile) foundPaths.add(f.absolutePath)
                        }
                    }
                } catch (_: Throwable) {}
                d.listFiles()?.forEach { f ->
                    if (f.isFile && supportedExts.any { f.name.endsWith(it, ignoreCase = true) }) {
                        foundPaths.add(f.absolutePath)
                    }
                }
            }

            val importedSet = prefs.getStringSet(KEY_WATCH_IMPORTED_FILES, emptySet()) ?: emptySet()
            val pending = foundPaths.filterNot { importedSet.contains(it) }
            val totalCount = maxOf(nativeCount, foundPaths.size)
            mainHandler.post {
                uiState.update { cur ->
                    val hasNew = pending.isNotEmpty() && pending != cur.pendingWatchFiles
                    cur.copy(
                        brushFolderCount = totalCount,
                        pendingWatchFiles = pending,
                        watchPromptDismissed = if (hasNew) false else cur.watchPromptDismissed,
                    )
                }
                if (announce) {
                    if (pending.isNotEmpty()) {
                        showToast("Found ${pending.size} new brush file(s) ready to import")
                    } else {
                        showToast("Watch folder scanned ($totalCount brush file(s))")
                    }
                }
            }
        }
    }

    private fun importPendingWatchFiles() {
        val pending = uiState.value.pendingWatchFiles
        if (pending.isEmpty()) return
        ioExecutor.execute {
            val importedSet = (prefs.getStringSet(KEY_WATCH_IMPORTED_FILES, emptySet()) ?: emptySet()).toMutableSet()
            var importedFiles = 0
            pending.forEachIndexed { idx, path ->
                val f = File(path)
                if (f.exists() && f.isFile) {
                    try {
                        val bytes = f.readBytes()
                        if (bytes.size >= 8) {
                            importBrushFileBytes(
                                fileName = f.name,
                                rawPackName = f.nameWithoutExtension,
                                bytes = bytes,
                                activateFirst = idx == 0,
                                announce = false,
                            )
                            importedSet.add(path)
                            importedFiles++
                        }
                    } catch (t: Throwable) {
                        Log.w(TAG, "Watch folder import failed for $path", t)
                    }
                }
            }
            prefs.edit().putStringSet(KEY_WATCH_IMPORTED_FILES, importedSet).apply()
            mainHandler.post {
                uiState.update { it.copy(pendingWatchFiles = emptyList(), watchPromptDismissed = true) }
                if (importedFiles > 0) {
                    showToast("Imported $importedFiles brush file(s) from watch folder")
                }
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
            val parsed = savedSlotsRaw.split(",").map { StudioCatalog.normalizeBrushId(it) }.filter { StudioCatalog.BRUSH_BY_ID.containsKey(it) }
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
        val p1x = prefs.getFloat(KEY_CURVE_P1X, 0.36f)
        val p1y = prefs.getFloat(KEY_CURVE_P1Y, 0.18f)
        val p2x = prefs.getFloat(KEY_CURVE_P2X, 0.64f)
        val p2y = prefs.getFloat(KEY_CURVE_P2Y, 0.82f)
        val preset = prefs.getString(KEY_CURVE_PRESET, "Natural") ?: "Natural"
        val sizeNotchesRaw = prefs.getString(KEY_SIZE_NOTCHES, null)
        val sizeNotches = sizeNotchesRaw?.split(",")?.mapNotNull { it.toFloatOrNull() }?.take(4)?.ifEmpty { null }
            ?: listOf(8f, 24f, 64f)
        val opNotchesRaw = prefs.getString(KEY_OPACITY_NOTCHES, null)
        val opNotches = opNotchesRaw?.split(",")?.mapNotNull { it.toFloatOrNull() }?.take(4)?.ifEmpty { null }
            ?: listOf(0.25f, 0.50f, 0.85f)
        val favsRaw = prefs.getString(KEY_FAV_BRUSHES, null)
        val favs = favsRaw?.split(",")?.map { StudioCatalog.normalizeBrushId(it) }?.filter { StudioCatalog.BRUSH_BY_ID.containsKey(it) }?.distinct()?.ifEmpty { null }
            ?: listOf("pencil", "pen", "marker", "water", "oil", "eraser")
        val pcRaw = prefs.getString(KEY_PENCIL_CASE_SLOTS, null)
        val pcSlots = pcRaw?.split(",")?.map { StudioCatalog.normalizeBrushId(it) }?.filter { StudioCatalog.BRUSH_BY_ID.containsKey(it) }?.distinct()?.take(6)?.takeIf { it.size == 6 }
            ?: listOf("pencil", "pen", "marker", "ink", "water", "eraser")
        val railOffsetY = prefs.getFloat(KEY_RAIL_OFFSET_Y, 0f).coerceIn(-130f, 110f)
        val uiScaleModeName = prefs.getString(KEY_UI_SCALE_MODE, UiScaleMode.AUTO.name)
        val uiScaleMode = try { UiScaleMode.valueOf(uiScaleModeName ?: "AUTO") } catch (_: Throwable) { UiScaleMode.AUTO }
        val uiScaleFactor = prefs.getFloat(KEY_UI_SCALE_FACTOR, 1.0f).coerceIn(0.80f, 1.25f)
        val savedSwatchesRaw = prefs.getString(KEY_SAVED_SWATCHES, null)
        val savedSwatches = savedSwatchesRaw?.split(",")?.mapNotNull { it.toIntOrNull() }?.ifEmpty { null }
            ?: uiState.value.savedSwatches
        val eraserStyle = prefs.getInt(KEY_ERASER_STYLE, NativeEngineBridge.ERASER_HARD_CLEAN).coerceIn(0, 3)
        val blendSubMode = prefs.getInt(KEY_BLEND_SUB_MODE, NativeEngineBridge.BLEND_SUB_SMUDGE).coerceIn(0, 4)
        val bristleSpread = prefs.getFloat(KEY_BRISTLE_SPREAD, 0.0f).coerceIn(0f, 1f)
        val sampleAllLayers = prefs.getBoolean(KEY_SAMPLE_ALL_LAYERS, false)
        val harmonyKind = prefs.getString(KEY_HARMONY_KIND, "COMPLEMENTARY") ?: "COMPLEMENTARY"
        val perBrushTuning = deserializePerBrushTuning(prefs.getString(KEY_PER_BRUSH_TUNING, null))
        val perBrushSizeNotches = deserializeFloatListMap(prefs.getString(KEY_PER_BRUSH_SIZE_NOTCHES, null))
        val perBrushOpacityNotches = deserializeFloatListMap(prefs.getString(KEY_PER_BRUSH_OPACITY_NOTCHES, null))
        val importedAbrList = deserializeImportedAbrList(prefs.getString(KEY_IMPORTED_ABR_JSON, null))
        val customPresets = deserializeCustomPresets(prefs.getString(KEY_CUSTOM_PRESETS_JSON, null))
        val initialBrushId = slots[activeSlot]
        val initialBrush = perBrushTuning[initialBrushId] ?: brushDefaultsFor(initialBrushId)
        val initialSizeNotches = perBrushSizeNotches[initialBrushId] ?: sizeNotches
        val initialOpNotches = perBrushOpacityNotches[initialBrushId] ?: opNotches
        uiState.update {
            it.copy(
                dockSlots = slots,
                activeDockSlot = activeSlot,
                activeBrush = initialBrush,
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
                savedSizeNotches = initialSizeNotches,
                savedOpacityNotches = initialOpNotches,
                favoriteBrushIds = favs,
                pencilCaseSlots = pcSlots,
                sliderRailOffsetYDp = railOffsetY,
                uiScaleMode = uiScaleMode,
                uiScaleFactor = uiScaleFactor,
                savedSwatches = savedSwatches,
                eraserStyle = eraserStyle,
                blendSubMode = blendSubMode,
                bristleSpread = bristleSpread,
                sampleAllLayers = sampleAllLayers,
                persistedHarmonyKind = harmonyKind,
                perBrushTuning = perBrushTuning,
                perBrushSizeNotches = perBrushSizeNotches,
                perBrushOpacityNotches = perBrushOpacityNotches,
                importedAbrBrushes = importedAbrList,
                abrImportedCount = importedAbrList.size,
                customBrushPresets = customPresets,
            )
        }
    }

    private fun serializeBrushTuning(t: BrushTuningState): JSONObject = JSONObject().apply {
        put("brushId", t.brushId)
        put("size", t.size.toDouble())
        put("opacity", t.opacity.toDouble())
        put("flow", t.flow.toDouble())
        put("hardness", t.hardness.toDouble())
        put("spacing", t.spacing.toDouble())
        put("scatter", t.scatter.toDouble())
        put("taper", t.taper.toDouble())
        put("grainAmount", t.grainAmount.toDouble())
        put("wetMix", t.wetMix.toDouble())
        put("kmMix", t.kmMix)
        put("granulationDensity", t.granulationDensity.toDouble())
        put("wetEdgeBleedRadius", t.wetEdgeBleedRadius.toDouble())
    }

    private fun deserializeBrushTuning(o: JSONObject): BrushTuningState? {
        val bid = o.optString("brushId", "").ifBlank { return null }
        val def = brushDefaultsFor(bid)
        return BrushTuningState(
            brushId = bid,
            size = o.optDouble("size", def.size.toDouble()).toFloat().coerceIn(2f, 500f),
            opacity = o.optDouble("opacity", def.opacity.toDouble()).toFloat().coerceIn(0.05f, 1f),
            flow = o.optDouble("flow", def.flow.toDouble()).toFloat().coerceIn(0.05f, 1f),
            hardness = o.optDouble("hardness", def.hardness.toDouble()).toFloat().coerceIn(0f, 1f),
            spacing = o.optDouble("spacing", def.spacing.toDouble()).toFloat().coerceIn(0.02f, 2f),
            scatter = o.optDouble("scatter", def.scatter.toDouble()).toFloat().coerceIn(0f, 1f),
            taper = o.optDouble("taper", def.taper.toDouble()).toFloat().coerceIn(0f, 1f),
            grainAmount = o.optDouble("grainAmount", def.grainAmount.toDouble()).toFloat().coerceIn(0f, 1f),
            wetMix = o.optDouble("wetMix", def.wetMix.toDouble()).toFloat().coerceIn(0f, 1f),
            kmMix = o.optBoolean("kmMix", def.kmMix),
            granulationDensity = o.optDouble("granulationDensity", def.granulationDensity.toDouble()).toFloat().coerceIn(0f, 1f),
            wetEdgeBleedRadius = o.optDouble("wetEdgeBleedRadius", def.wetEdgeBleedRadius.toDouble()).toFloat().coerceIn(0f, 1f),
        )
    }

    private fun serializePerBrushTuning(map: Map<String, BrushTuningState>): String {
        val root = JSONObject()
        map.forEach { (k, v) -> root.put(k, serializeBrushTuning(v)) }
        return root.toString()
    }

    private fun deserializePerBrushTuning(raw: String?): Map<String, BrushTuningState> {
        if (raw.isNullOrBlank()) return emptyMap()
        return try {
            val root = JSONObject(raw)
            val out = LinkedHashMap<String, BrushTuningState>()
            val keys = root.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val obj = root.optJSONObject(k) ?: continue
                deserializeBrushTuning(obj)?.let { out[k] = it }
            }
            out
        } catch (_: Throwable) {
            emptyMap()
        }
    }

    private fun serializeFloatListMap(map: Map<String, List<Float>>): String {
        val root = JSONObject()
        map.forEach { (k, list) ->
            val arr = JSONArray()
            list.forEach { arr.put(it.toDouble()) }
            root.put(k, arr)
        }
        return root.toString()
    }

    private fun deserializeFloatListMap(raw: String?): Map<String, List<Float>> {
        if (raw.isNullOrBlank()) return emptyMap()
        return try {
            val root = JSONObject(raw)
            val out = LinkedHashMap<String, List<Float>>()
            val keys = root.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val arr = root.optJSONArray(k) ?: continue
                val list = ArrayList<Float>(arr.length())
                for (i in 0 until arr.length()) list.add(arr.optDouble(i).toFloat())
                if (list.isNotEmpty()) out[k] = list
            }
            out
        } catch (_: Throwable) {
            emptyMap()
        }
    }

    private fun serializeImportedAbrList(list: List<ImportedAbrBrush>): String {
        val arr = JSONArray()
        list.forEach { item ->
            arr.put(
                JSONObject().apply {
                    put("id", item.id)
                    put("packName", item.packName)
                    put("tipIndex", item.tipIndex)
                    put("label", item.label)
                    put("filePath", item.filePath)
                },
            )
        }
        return arr.toString()
    }

    private fun deserializeImportedAbrList(raw: String?): List<ImportedAbrBrush> {
        if (raw.isNullOrBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val out = ArrayList<ImportedAbrBrush>(arr.length())
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val fp = o.optString("filePath", "")
                if (fp.isNotBlank() && File(fp).exists()) {
                    out.add(
                        ImportedAbrBrush(
                            id = o.optString("id", "abr_$i"),
                            packName = o.optString("packName", "ABR"),
                            tipIndex = o.optInt("tipIndex", 0),
                            label = o.optString("label", "Tip ${i + 1}"),
                            filePath = fp,
                        ),
                    )
                }
            }
            out
        } catch (_: Throwable) {
            emptyList()
        }
    }

    private fun serializeCustomPresets(list: List<Pair<String, BrushTuningState>>): String {
        val arr = JSONArray()
        list.forEach { (name, tuning) ->
            arr.put(JSONObject().apply {
                put("name", name)
                put("tuning", serializeBrushTuning(tuning))
            })
        }
        return arr.toString()
    }

    private fun deserializeCustomPresets(raw: String?): List<Pair<String, BrushTuningState>> {
        if (raw.isNullOrBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val out = ArrayList<Pair<String, BrushTuningState>>(arr.length())
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val name = o.optString("name", "").ifBlank { continue }
                val tObj = o.optJSONObject("tuning") ?: continue
                val tuning = deserializeBrushTuning(tObj) ?: continue
                out.add(name to tuning)
            }
            out
        } catch (_: Throwable) {
            emptyList()
        }
    }

    private fun applySavedEngineSettings() {
        val cur = uiState.value
        bridge.setBackdropDark(cur.themeMode == StudioThemeMode.DARK)
        bridge.setPaperPreset(prefs.getInt(KEY_PAPER_PRESET, NativeEngineBridge.PAPER_SMOOTH))
        bridge.setPaperStrength(prefs.getFloat(KEY_PAPER_STRENGTH, 0.25f))
        bridge.setBackground(prefs.getInt(KEY_BG_ARGB, 0xFFFFFFFF.toInt()), prefs.getBoolean(KEY_BG_TRANSPARENT, false))
        bridge.setSymmetryMode(prefs.getInt(KEY_SYMMETRY, NativeEngineBridge.SYMMETRY_OFF))
        bridge.setStabilizer(prefs.getFloat(KEY_STABILIZER, 0.25f))
        val hasCustomBezier = kotlin.math.abs(cur.sPenCurveP1X - cur.sPenCurveP1Y) > 0.02f ||
            kotlin.math.abs(cur.sPenCurveP2X - cur.sPenCurveP2Y) > 0.02f
        bridge.setPressureGamma(if (hasCustomBezier) 1.0f else prefs.getFloat(KEY_PRESSURE_GAMMA, 1.0f))
        bridge.setBrushExtraDynamics(cur.eraserStyle, cur.blendSubMode, cur.bristleSpread, cur.sampleAllLayers)
        bridge.setMultiColorBrush(cur.multiColorEnabled, cur.multiColorMode, cur.multiColorStops.toIntArray())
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
            .putString(KEY_SIZE_NOTCHES, s.savedSizeNotches.joinToString(","))
            .putString(KEY_OPACITY_NOTCHES, s.savedOpacityNotches.joinToString(","))
            .putString(KEY_FAV_BRUSHES, s.favoriteBrushIds.joinToString(","))
            .putString(KEY_PENCIL_CASE_SLOTS, s.pencilCaseSlots.joinToString(","))
            .putFloat(KEY_RAIL_OFFSET_Y, s.sliderRailOffsetYDp)
            .putString(KEY_UI_SCALE_MODE, s.uiScaleMode.name)
            .putFloat(KEY_UI_SCALE_FACTOR, s.uiScaleFactor)
            .putString(KEY_SAVED_SWATCHES, s.savedSwatches.joinToString(","))
            .putInt(KEY_ERASER_STYLE, s.eraserStyle)
            .putInt(KEY_BLEND_SUB_MODE, s.blendSubMode)
            .putFloat(KEY_BRISTLE_SPREAD, s.bristleSpread)
            .putBoolean(KEY_SAMPLE_ALL_LAYERS, s.sampleAllLayers)
            .putString(KEY_HARMONY_KIND, s.persistedHarmonyKind)
            .putString(KEY_PER_BRUSH_TUNING, serializePerBrushTuning(s.perBrushTuning))
            .putString(KEY_PER_BRUSH_SIZE_NOTCHES, serializeFloatListMap(s.perBrushSizeNotches))
            .putString(KEY_PER_BRUSH_OPACITY_NOTCHES, serializeFloatListMap(s.perBrushOpacityNotches))
            .putString(KEY_IMPORTED_ABR_JSON, serializeImportedAbrList(s.importedAbrBrushes))
            .putString(KEY_CUSTOM_PRESETS_JSON, serializeCustomPresets(s.customBrushPresets))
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
        saveAutosaveSessionAsync()
        super.onPause()
    }

    override fun onDestroy() {
        stopAnimationPlayback()
        stopPoseTimer()
        periodicAutosaveRunnable?.let { mainHandler.removeCallbacks(it) }
        periodicAutosaveRunnable = null
        roomCodeRepo?.dispose()
        roomCodeRepo = null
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

    // ---------- Full Native Parity Extensions (Hover, Offsets, Overlays, Media, Cloud, Live Collab) ----------

    private fun handleCanvasHover(event: MotionEvent): Boolean {
        val barrel = (event.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY) != 0
        return when (event.actionMasked) {
            MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE -> {
                stylusHoverActive = true
                lastStylusEventMs = event.eventTime
                sawStylusThisSession = true
                uiState.update {
                    it.copy(
                        hoverActive = true,
                        hoverX = event.x,
                        hoverY = event.y,
                        hoverTilt = event.getAxisValue(MotionEvent.AXIS_TILT),
                        hoverAzimuth = event.getAxisValue(MotionEvent.AXIS_ORIENTATION),
                        sPenBarrelHeld = barrel,
                        viewZoom = zoom,
                    )
                }
                true
            }
            MotionEvent.ACTION_HOVER_EXIT -> {
                stylusHoverActive = false
                lastStylusEventMs = event.eventTime
                uiState.update { it.copy(hoverActive = false, sPenBarrelHeld = false) }
                true
            }
            else -> false
        }
    }

    private fun applyFingerOffsetScreen(
        x: Float,
        y: Float,
        isStylus: Boolean,
        offset: FingerOffsetState,
    ): Pair<Float, Float> {
        if (isStylus || offset.offsetDp <= 0) return x to y
        val offPx = offset.offsetDp * resources.displayMetrics.density
        val ox = if (offset.leftHanded) offPx * 0.45f else -offPx * 0.45f
        return (x + ox) to (y - offPx)
    }

    private fun buildExtendedCallbacks(): StudioExtendedCallbacks = StudioExtendedCallbacks(
        onCreateAdjustmentLayer = { kind ->
            glHandler.post {
                val id = bridge.createAdjustmentLayer(kind, 0f, 0f, 0f)
                if (id > 0) {
                    bridge.setActiveLayer(id)
                    requestRender(); emitSnapshot()
                    mainHandler.post { showToast("Added GPU Adjustment Layer") }
                }
            }
            StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, uiState.value.audioFeedbackEnabled)
        },
        onUpdateLayerAdjustment = { layerId, adjKind, p0, p1, p2 ->
            glHandler.post {
                if (bridge.setLayerAdjustment(layerId, adjKind, p0, p1, p2)) {
                    requestRender(); emitSnapshot()
                }
            }
        },
        onCreateLayerGroup = {
            glHandler.post {
                val gid = bridge.createLayerGroup()
                if (gid > 0) {
                    requestRender(); emitSnapshot()
                    mainHandler.post { showToast("Created Layer Group") }
                }
            }
            StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, uiState.value.audioFeedbackEnabled)
        },
        onToggleLayerGroup = { layerId, groupId, expanded ->
            glHandler.post {
                if (bridge.setLayerGroup(layerId, groupId, expanded)) {
                    requestRender(); emitSnapshot()
                }
            }
        },
        onSetLayerMaskMode = { layerId, enabled, editing ->
            glHandler.post {
                if (bridge.setLayerMaskMode(layerId, enabled, editing)) {
                    requestRender(); emitSnapshot()
                    mainHandler.post {
                        showToast(
                            when {
                                !enabled -> "Layer mask disabled"
                                editing -> "Painting layer mask (draw to reveal/erase)"
                                else -> "Mask active (painting layer color)"
                            },
                        )
                    }
                }
            }
        },
        onClearOrInvertLayerMask = { layerId, invert ->
            glHandler.post {
                if (bridge.clearOrInvertLayerMask(layerId, invert)) {
                    requestRender(); emitSnapshot()
                    mainHandler.post { showToast(if (invert) "Inverted mask" else "Cleared mask") }
                }
            }
        },
        onUpdatePrecisionDrafting = { next ->
            uiState.update { it.copy(precisionDrafting = next) }
            StudioAudioEngine.play(StudioAudioEngine.Cue.SNAP, uiState.value.audioFeedbackEnabled)
        },
        onUpdatePerspectivePoints = { hy, x1, y1, x2, y2, x3, y3 ->
            val mode = uiState.value.perspectiveMode
            uiState.update {
                it.copy(
                    perspectiveHorizonY = hy,
                    perspectiveVp1X = x1, perspectiveVp1Y = y1,
                    perspectiveVp2X = x2, perspectiveVp2Y = y2,
                    perspectiveVp3X = x3, perspectiveVp3Y = y3,
                )
            }
            glHandler.post {
                bridge.setPerspectiveGuide(mode, hy, x1, y1, x2, y2, x3, y3)
                requestRender()
            }
        },
        onCommitInteractiveTransform = { commitInteractiveTransform() },
        onCancelInteractiveTransform = {
            uiState.update {
                it.copy(toolMode = ToolMode.BRUSH, transformDraft = TransformDraftState())
            }
        },
        onUpdateTextDraft = { next -> uiState.update { it.copy(textDraft = next) } },
        onStampInteractiveText = { stampInteractiveText() },
        onApplyCustomTip = { alpha, w, h, name ->
            glHandler.post { bridge.setCustomTipAlpha(alpha, w, h) }
            uiState.update { it.copy(customTipActive = true, customTipName = name) }
            showToast("Tip applied: $name")
        },
        onApplyCustomGrain = { alpha, w, h, name ->
            glHandler.post { bridge.setCustomGrainAlpha(alpha, w, h) }
            uiState.update { it.copy(customGrainActive = true, customGrainName = name) }
            showToast("Grain applied: $name")
        },
        onClearCustomTipGrain = { tip, grain ->
            glHandler.post { bridge.clearCustomTipGrain(tip, grain) }
            uiState.update {
                it.copy(
                    customTipActive = if (tip) false else it.customTipActive,
                    customTipName = if (tip) "Default" else it.customTipName,
                    customGrainActive = if (grain) false else it.customGrainActive,
                    customGrainName = if (grain) "Default" else it.customGrainName,
                )
            }
            showToast("Reset custom texture")
        },
        onPickTipPng = { pickTipPngLauncher.launch("image/*") },
        onPickGrainPng = { pickGrainPngLauncher.launch("image/*") },
        onAssignDockSlot = { slotIdx, brushId ->
            uiState.update { cur ->
                val list = cur.dockSlots.toMutableList()
                if (slotIdx in list.indices) list[slotIdx] = brushId
                cur.copy(dockSlots = list)
            }
            savePreferences()
            showToast("Updated Dock Slot ${slotIdx + 1}")
        },
        onExportAbrPack = { exportBrushPackFile(asAbr = true) },
        onExportJsonPack = { exportBrushPackFile(asAbr = false) },
        onInstallCommunityBrush = { packId, tuning, tipAlpha, packName ->
            glHandler.post { bridge.setCustomTipAlpha(tipAlpha, 96, 96) }
            uiState.update { cur ->
                cur.copy(
                    activeBrush = tuning,
                    customTipActive = true,
                    customTipName = packName,
                    customBrushIds = (cur.customBrushIds + packId).distinct(),
                )
            }
            showToast("Installed \"$packName\"")
            StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
        },
        onUpdateSmoothingCurve = { curve, stab ->
            uiState.update { it.copy(smoothingCurve = curve) }
            glHandler.post { bridge.setStabilizer(stab); emitSnapshot() }
        },
        onUpdateLayoutConfig = { cfg -> uiState.update { it.copy(layoutConfig = cfg) } },
        onUpdateFingerOffset = { off -> uiState.update { it.copy(fingerOffset = off) } },
        onUpdateBarrelAction = { act ->
            uiState.update { it.copy(sPenBarrelAction = act) }
            showToast("S Pen Barrel: ${act.label}")
        },
        onToggleSingleTouchCompanion = {
            uiState.update { it.copy(singleTouchCompanion = !it.singleTouchCompanion) }
        },
        onToggleAudioFeedback = {
            val next = !uiState.value.audioFeedbackEnabled
            uiState.update { it.copy(audioFeedbackEnabled = next) }
            if (next) StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, true)
        },
        onPanCanvasDelta = { dx, dy ->
            panX += dx
            panY += dy
            uiState.update { it.copy(viewPanX = panX, viewPanY = panY) }
            glHandler.post { requestRender() }
        },
        onZoomCanvasFactor = { factor ->
            zoom = (zoom * factor).coerceIn(0.12f, 12f)
            uiState.update { it.copy(viewZoom = zoom) }
            glHandler.post { requestRender() }
        },
        onRotateCanvasDeltaDeg = { deg ->
            rotationRad += deg * PI.toFloat() / 180f
            uiState.update { it.copy(canvasRotationDeg = rotationRad * 180f / PI.toFloat()) }
            glHandler.post { requestRender() }
        },
        onTogglePageAssist = {
            uiState.update { it.copy(pageAssist = it.pageAssist.copy(enabled = !it.pageAssist.enabled)) }
        },
        onSelectPage = { idx -> switchSketchPage(idx) },
        onAddPage = { addOrDuplicateSketchPage(duplicate = false) },
        onDuplicatePage = { addOrDuplicateSketchPage(duplicate = true) },
        onDeletePage = { deleteActiveSketchPage() },
        onSendPoseToReference = { bmp, startTimer ->
            uiState.update {
                it.copy(
                    reference = it.reference.copy(visible = true, traceMode = false, bitmap = bmp),
                )
            }
            if (startTimer) {
                setPoseTimerDuration(60)
                if (!uiState.value.poseTimerActive) startPoseTimer()
            }
            showToast(if (startTimer) "Pose loaded + 60s timer started" else "Pose sent to Reference Window")
        },
        onUpdateVideoWindow = { next -> uiState.update { it.copy(videoInspiration = next) } },
        onPickLocalVideo = { pickLocalVideoLauncher.launch("video/*") },
        onExportMp4Timelapse = { exportMp4TimelapseVideo() },
        onExportAtelierPackage = { exportAtelierPackageFile() },
        onImportAtelierPackage = { pickAtelierLauncher.launch("*/*") },
        onCloudSignIn = { email, pwd, create -> performCloudSignIn(email, pwd, create) },
        onCloudSignOut = {
            uiState.update { it.copy(cloudSync = CloudSyncState()) }
            showToast("Signed out of Atelier Cloud")
        },
        onCloudUploadCurrent = { performCloudUploadCurrent() },
        onCloudRefresh = { performCloudRefresh() },
        onCloudRestoreArtwork = { art -> performCloudRestore(art) },
        onCloudDeleteArtwork = { id -> performCloudDelete(id) },
        onCollabUpdateConfig = { url, code, name ->
            uiState.update {
                it.copy(
                    collabRoom = it.collabRoom.copy(
                        serverUrl = url,
                        roomCode = RoomCodeRepository.normalizeRoomCode(code),
                        selfName = name,
                    ),
                )
            }
        },
        onCollabConnect = { url, code, name -> joinCollabRoom(url, code, name) },
        onCollabHost = { url, code, name -> hostCollabRoom(url, code, name) },
        onCollabJoin = { url, code, name -> joinCollabRoom(url, code, name) },
        onCollabReconnect = { roomCodeRepo?.reconnectNow() },
        onCollabDisconnect = {
            roomCodeRepo?.leaveRoom("Left room")
            uiState.update {
                it.copy(
                    collabRoom = it.collabRoom.copy(
                        connected = false,
                        connecting = false,
                        participants = emptyList(),
                        activePing = null,
                        statusNote = "Disconnected from room",
                    ),
                )
            }
        },
        onCollabSendChat = { msg ->
            val room = uiState.value.collabRoom
            val name = room.selfName.ifBlank { "Artist" }
            roomCodeRepo?.sendChat(name, msg, room.selfColorArgb)
            uiState.update { cur ->
                val list = (cur.collabRoom.messages + CollabChatMessage(
                    sender = name,
                    text = msg,
                    timestampMs = System.currentTimeMillis(),
                    colorArgb = cur.collabRoom.selfColorArgb,
                    isSelf = true,
                )).takeLast(40)
                cur.copy(collabRoom = cur.collabRoom.copy(messages = list))
            }
        },
        onCollabToast = { msg -> showToast(msg) },
        // Toolbar Parity Handlers
        onToggleTopBarCollapsed = {
            uiState.update { it.copy(topBarCollapsed = !it.topBarCollapsed, showTopMenuDrop = false) }
            performSubtleHaptic(surfaceView)
        },
        onToggleTopDropdown = {
            uiState.update {
                val next = !it.showTopMenuDrop
                it.copy(
                    showTopMenuDrop = next,
                    showColorPopover = if (next) false else it.showColorPopover,
                    showToolDynamicsPopover = if (next) false else it.showToolDynamicsPopover,
                    showRightDrawer = if (next) false else it.showRightDrawer,
                    showQuickColors = if (next) false else it.showQuickColors,
                    showValueRamp = if (next) false else it.showValueRamp,
                )
            }
            performSubtleHaptic(surfaceView)
        },
        onDismissTopDropdown = { uiState.update { it.copy(showTopMenuDrop = false) } },
        onQuickExport = { fmt, share, transparent -> exportArtwork(fmt, share, transparent) },
        onToggleQuickColors = {
            uiState.update {
                val next = !it.showQuickColors
                it.copy(
                    showQuickColors = next,
                    showValueRamp = if (next) false else it.showValueRamp,
                    showColorPopover = if (next) false else it.showColorPopover,
                    showToolDynamicsPopover = if (next) false else it.showToolDynamicsPopover,
                    showRightDrawer = if (next) false else it.showRightDrawer,
                    showTopMenuDrop = if (next) false else it.showTopMenuDrop,
                )
            }
            performSubtleHaptic(surfaceView)
        },
        onToggleValueRamp = {
            uiState.update {
                val next = !it.showValueRamp
                it.copy(
                    showValueRamp = next,
                    showQuickColors = if (next) false else it.showQuickColors,
                    showColorPopover = if (next) false else it.showColorPopover,
                    showToolDynamicsPopover = if (next) false else it.showToolDynamicsPopover,
                    showRightDrawer = if (next) false else it.showRightDrawer,
                    showTopMenuDrop = if (next) false else it.showTopMenuDrop,
                )
            }
            performSubtleHaptic(surfaceView)
        },
        onUpdateSliderRailOffsetY = { nextY ->
            uiState.update { it.copy(sliderRailOffsetYDp = nextY) }
            prefs.edit().putFloat(KEY_RAIL_OFFSET_Y, nextY).apply()
        },
        onToggleSizeNotch = { curSize ->
            val rounded = curSize.coerceIn(2f, 500f)
            var removed = false
            uiState.update { cur ->
                val existing = cur.savedSizeNotches.firstOrNull { kotlin.math.abs(it - rounded) <= 6f }
                val nextList = if (existing != null) {
                    removed = true
                    cur.savedSizeNotches.filter { it != existing }
                } else {
                    (cur.savedSizeNotches + rounded).sorted().takeLast(4)
                }
                cur.copy(
                    savedSizeNotches = nextList,
                    perBrushSizeNotches = cur.perBrushSizeNotches + (cur.activeBrush.brushId to nextList),
                )
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            StudioAudioEngine.play(StudioAudioEngine.Cue.SNAP, uiState.value.audioFeedbackEnabled)
            showToast(if (removed) "Removed size mark" else "Pinned ${rounded.toInt()}px size mark")
        },
        onToggleOpacityNotch = { curOp ->
            val clamped = curOp.coerceIn(0.05f, 1f)
            var removed = false
            uiState.update { cur ->
                val existing = cur.savedOpacityNotches.firstOrNull { kotlin.math.abs(it - clamped) <= 0.04f }
                val nextList = if (existing != null) {
                    removed = true
                    cur.savedOpacityNotches.filter { it != existing }
                } else {
                    (cur.savedOpacityNotches + clamped).sorted().takeLast(4)
                }
                cur.copy(
                    savedOpacityNotches = nextList,
                    perBrushOpacityNotches = cur.perBrushOpacityNotches + (cur.activeBrush.brushId to nextList),
                )
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            StudioAudioEngine.play(StudioAudioEngine.Cue.SNAP, uiState.value.audioFeedbackEnabled)
            showToast(if (removed) "Removed opacity mark" else "Pinned ${(clamped * 100).toInt()}% opacity mark")
        },
        onNotchSnapHaptic = {
            performSubtleHaptic(surfaceView)
            StudioAudioEngine.play(StudioAudioEngine.Cue.SNAP, uiState.value.audioFeedbackEnabled)
        },
        onToggleFavoriteBrush = { brushId ->
            var added = false
            uiState.update { cur ->
                val next = if (cur.favoriteBrushIds.contains(brushId)) {
                    cur.favoriteBrushIds.filter { it != brushId }
                } else {
                    added = true
                    (listOf(brushId) + cur.favoriteBrushIds).take(16)
                }
                cur.copy(favoriteBrushIds = next)
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            val label = StudioCatalog.getBrush(brushId).label
            showToast(if (added) "Pinned $label to Favorites" else "Removed $label from Favorites")
        },
        onSelectPencilCaseSlot = { slotIdx ->
            performSubtleHaptic(surfaceView)
            uiState.update { cur ->
                val targetId = cur.pencilCaseSlots.getOrElse(slotIdx) { "pencil" }
                switchActiveBrush(cur, targetId, dockSlotIdx = null, updateDockSlot = false)
            }
            savePreferences()
            StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, uiState.value.audioFeedbackEnabled)
        },
        onAssignCurrentToPencilCaseSlot = { slotIdx ->
            val curId = uiState.value.activeBrush.brushId
            uiState.update { cur ->
                val next = cur.pencilCaseSlots.toMutableList()
                if (slotIdx in next.indices) next[slotIdx] = curId
                cur.copy(pencilCaseSlots = next)
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
            showToast("Saved ${StudioCatalog.getBrush(curId).label} to Pencil Case #${slotIdx + 1}")
        },
        onSwapPencilCasePrevious = {
            performSubtleHaptic(surfaceView)
            uiState.update { cur ->
                val target = cur.pencilCasePrevBrushId
                switchActiveBrush(cur, target, dockSlotIdx = null, updateDockSlot = false)
            }
            savePreferences()
            StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, uiState.value.audioFeedbackEnabled)
        },
        onTogglePencilCaseCollapsed = {
            uiState.update { it.copy(pencilCaseCollapsed = !it.pencilCaseCollapsed) }
            performSubtleHaptic(surfaceView)
        },
        onMoveSingleTouchCard = { dx, dy ->
            uiState.update { cur ->
                val maxX = (cur.viewportW - 140).coerceAtLeast(100).toFloat()
                val maxY = (cur.viewportH - 160).coerceAtLeast(140).toFloat()
                cur.copy(
                    singleTouchOffsetX = (cur.singleTouchOffsetX + dx).coerceIn(8f, maxX),
                    singleTouchOffsetY = (cur.singleTouchOffsetY + dy).coerceIn(52f, maxY),
                )
            }
        },
        onToggleSingleTouchCollapsed = {
            uiState.update { it.copy(singleTouchCollapsed = !it.singleTouchCollapsed) }
        },
        onToggleSingleTouchPanMode = {
            val next = !uiState.value.singleTouchPanMode
            uiState.update { it.copy(singleTouchPanMode = next) }
            performSubtleHaptic(surfaceView)
            showToast(if (next) "1-Finger Move Mode ON" else "1-Finger Draw Mode")
        },
        onToggleWatercolorFlowPaused = {
            val nextPaused = !uiState.value.watercolorFlowPaused
            glHandler.post {
                bridge.setWatercolorFlowPaused(nextPaused)
                if (!nextPaused && bridge.isWatercolorFlowActive()) {
                    requestRender()
                }
            }
            uiState.update { it.copy(watercolorFlowPaused = nextPaused, watercolorFlowActive = !nextPaused && it.paperWet) }
            performSubtleHaptic(surfaceView)
            showToast(if (nextPaused) "Watercolor flow paused" else "Watercolor flow resumed")
        },
        onSelectClearWater = {
            val target = if (uiState.value.activeBrush.brushId == "clear_water") "water" else "clear_water"
            uiState.update { cur ->
                switchActiveBrush(cur, target, dockSlotIdx = null, updateDockSlot = false)
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            showToast(if (target == "clear_water") "Clear Water brush active" else "Watercolor wash brush active")
        },
        onDeletePalette = { palId ->
            uiState.update { cur -> cur.copy(savedPalettes = cur.savedPalettes.filterNot { it.id == palId }) }
            showToast("Removed palette")
        },
        onUpdateMultiColor = { enabled, mode, stops ->
            val cleanStops = stops.take(8).ifEmpty { listOf(0xFF1E46B8.toInt(), 0xFFF7D12E.toInt()) }
            uiState.update { it.copy(multiColorEnabled = enabled, multiColorMode = mode, multiColorStops = cleanStops) }
            glHandler.post { bridge.setMultiColorBrush(enabled, mode, cleanStops.toIntArray()) }
        },
        onToggleSavedSwatch = { argb ->
            var added = true
            uiState.update { cur ->
                val exists = cur.savedSwatches.any { (it and 0x00FFFFFF) == (argb and 0x00FFFFFF) }
                val next = if (exists) {
                    added = false
                    cur.savedSwatches.filterNot { (it and 0x00FFFFFF) == (argb and 0x00FFFFFF) }
                } else {
                    (listOf(argb) + cur.savedSwatches).take(24)
                }
                cur.copy(savedSwatches = next)
            }
            savePreferences()
            val name = StudioColorNaming.describe(argb).name
            showToast(if (added) "Saved swatch: $name" else "Removed swatch: $name")
        },
        onToggleColorCardsView = {
            uiState.update { it.copy(colorCardsView = !it.colorCardsView) }
        },
        onToggleToolDynamicsPopover = {
            uiState.update { cur ->
                val next = !cur.showToolDynamicsPopover
                cur.copy(
                    showToolDynamicsPopover = next,
                    showColorPopover = if (next) false else cur.showColorPopover,
                    showRightDrawer = if (next) false else cur.showRightDrawer,
                    showQuickColors = if (next) false else cur.showQuickColors,
                    showValueRamp = if (next) false else cur.showValueRamp,
                    showTopMenuDrop = if (next) false else cur.showTopMenuDrop,
                )
            }
        },
        onUpdateBrushExtraDynamics = { eraserStyle, blendSubMode, bristleSpread, sampleAllLayers ->
            uiState.update {
                it.copy(
                    eraserStyle = eraserStyle,
                    blendSubMode = blendSubMode,
                    bristleSpread = bristleSpread,
                    sampleAllLayers = sampleAllLayers,
                )
            }
            glHandler.post { bridge.setBrushExtraDynamics(eraserStyle, blendSubMode, bristleSpread, sampleAllLayers) }
            savePreferences()
        },
        onSaveCustomBrushPreset = { name, tuning ->
            uiState.update { cur ->
                val next = (listOf(name to tuning) + cur.customBrushPresets.filterNot { it.first == name }).take(12)
                cur.copy(customBrushPresets = next)
            }
            savePreferences()
            showToast("Saved brush preset \"$name\"")
        },
        onSetUiScale = { mode, factor ->
            uiState.update { it.copy(uiScaleMode = mode, uiScaleFactor = factor.coerceIn(0.80f, 1.25f)) }
            savePreferences()
        },
        // Phase 2 Parity Callbacks
        onToggleWetStripCollapsed = {
            uiState.update { it.copy(wetStripCollapsed = !it.wetStripCollapsed) }
            performSubtleHaptic(surfaceView)
        },
        onSelectHarmonyKind = { kind ->
            uiState.update { it.copy(persistedHarmonyKind = kind) }
            savePreferences()
        },
        onSelectBrushVariant = { variant ->
            performSubtleHaptic(surfaceView)
            uiState.update { cur ->
                val base = StudioCatalog.getBrush(variant.parentBrushId)
                val nextEraserStyle = when (variant.id) {
                    "eraser_hard" -> NativeEngineBridge.ERASER_HARD_CLEAN
                    "eraser_soft" -> NativeEngineBridge.ERASER_SOFT_AIRBRUSH
                    "eraser_kneaded" -> NativeEngineBridge.ERASER_KNEADED_RUBBER
                    "eraser_grain" -> NativeEngineBridge.ERASER_TEXTURED_GRAIN
                    else -> cur.eraserStyle
                }
                val nextBlendSub = when (variant.id) {
                    "blend_smudge" -> NativeEngineBridge.BLEND_SUB_SMUDGE
                    "blend_soften" -> NativeEngineBridge.BLEND_SUB_SOFTEN
                    "blend_water" -> NativeEngineBridge.BLEND_SUB_WATER
                    "blend_grain" -> NativeEngineBridge.BLEND_SUB_GRAIN_RUB
                    else -> cur.blendSubMode
                }
                val tuned = BrushTuningState(
                    brushId = base.id,
                    size = (base.defaultSize * variant.sizeScale).coerceIn(1f, 500f),
                    opacity = variant.opacity,
                    flow = variant.flow,
                    hardness = variant.hardness,
                    spacing = variant.spacing ?: base.defaultSpacing,
                    scatter = variant.scatter ?: base.defaultScatter,
                    taper = variant.taper,
                    grainAmount = variant.grain,
                    wetMix = variant.defaultWetMix,
                    kmMix = variant.defaultKmMix,
                    roundness = variant.roundness ?: base.defaultRoundness,
                    angleDeg = variant.angleDeg ?: base.defaultAngleDeg,
                    angleJitter = variant.angleJitter ?: base.defaultAngleJitter,
                    sizeJitter = variant.sizeJitter ?: base.defaultSizeJitter,
                    opacityJitter = variant.opacityJitter ?: base.defaultOpacityJitter,
                    paintLoad = variant.paintLoad ?: base.defaultPaintLoad,
                    granulationDensity = variant.granulationDensity ?: base.defaultGranulationDensity,
                    wetEdgeBleedRadius = variant.wetEdgeBleedRadius ?: base.defaultWetEdgeBleedRadius,
                )
                cur.copy(
                    toolMode = ToolMode.BRUSH,
                    activeBrush = tuned,
                    activeVariantId = variant.id,
                    eraserStyle = nextEraserStyle,
                    blendSubMode = nextBlendSub,
                    perBrushTuning = cur.perBrushTuning + (base.id to tuned),
                )
            }
            val syncedBrush = uiState.value.activeBrush
            glHandler.post {
                bridge.setWatercolorPhysics(syncedBrush.granulationDensity, syncedBrush.wetEdgeBleedRadius)
                requestRender()
            }
            savePreferences()
            showToast(variant.label)
        },
        onSelectImportedAbrBrush = { abr -> selectImportedAbrBrush(abr) },
        onImportPendingWatchFiles = { importPendingWatchFiles() },
        onDismissWatchPrompt = { uiState.update { it.copy(watchPromptDismissed = true) } },
        onScanWatchFolder = { scanWatchFolder(announce = true) },
        onRasterizeVectorInk = {
            val lid = uiState.value.snapshot.activeLayerId
            sessionDirty = true
            glHandler.post {
                if (bridge.rasterizeVectorStrokes(lid)) {
                    requestRender()
                    emitSnapshot()
                    mainHandler.post { showToast("Rasterized vector ink layer") }
                }
            }
        },
        onExportVectorSvg = { exportVectorSvgFile() },
        onToggleFullscreenUi = { toggleFullscreenUi() },
        onSampleColorAtScreen = { sx, sy ->
            val cx = screenToCanvasX(sx, sy).toInt()
            val cy = screenToCanvasY(sx, sy).toInt()
            sampleColorAndPreview(sx, sy, cx, cy)
        },
        onCommitSampleColorAtScreen = { sx, sy ->
            val cx = screenToCanvasX(sx, sy).toInt()
            val cy = screenToCanvasY(sx, sy).toInt()
            glHandler.post {
                val sampled = bridge.sampleColorAt(cx, cy)
                mainHandler.post {
                    uiState.update { st ->
                        val next = listOf(sampled) + st.recentColors.filter { (it and 0x00FFFFFF) != (sampled and 0x00FFFFFF) }
                        st.copy(
                            previousColorArgb = if ((st.colorArgb and 0x00FFFFFF) != (sampled and 0x00FFFFFF)) st.colorArgb else st.previousColorArgb,
                            colorArgb = sampled,
                            recentColors = next.take(8),
                            toolMode = ToolMode.BRUSH,
                            loupeColorArgb = null,
                        )
                    }
                    savePreferences()
                    performSubtleHaptic(surfaceView)
                }
            }
        },
        onColorDropAtScreen = { sx, sy ->
            val cur = uiState.value
            val cx = screenToCanvasX(sx, sy).toInt()
            val cy = screenToCanvasY(sx, sy).toInt()
            if (cx in 0 until cur.snapshot.canvasWidth && cy in 0 until cur.snapshot.canvasHeight) {
                val sampleAll = cur.sampleAllLayers
                glHandler.post {
                    if (bridge.fillAtEx(cur.snapshot.activeLayerId, cx, cy, cur.colorArgb, cur.fillTolerance, cur.activeBrush.opacity, sampleAll, 1)) {
                        sessionDirty = true
                        requestRender()
                        emitSnapshot()
                        maybeCaptureTimelapse()
                        mainHandler.post {
                            showToast(if (sampleAll) "ColorDrop Fill · All Layers" else "ColorDrop Fill")
                        }
                    }
                }
                scheduleDebouncedAutosave()
                performSubtleHaptic(surfaceView)
            }
        },
        onBeginColorDropPreview = { sx, sy, initialTolerance ->
            val cur = uiState.value
            val cx = screenToCanvasX(sx, sy).toInt()
            val cy = screenToCanvasY(sx, sy).toInt()
            val clampedTol = initialTolerance.coerceIn(0.02f, 0.96f)
            latestColorDropTolerance = clampedTol
            colorDropUpdatePending.set(false)
            if (cx in 0 until cur.snapshot.canvasWidth && cy in 0 until cur.snapshot.canvasHeight) {
                val sampleAll = cur.sampleAllLayers
                performSubtleHaptic(surfaceView)
                glHandler.post {
                    bridge.beginColorDropPreview(
                        cur.snapshot.activeLayerId,
                        cx,
                        cy,
                        cur.colorArgb,
                        clampedTol,
                        cur.activeBrush.opacity,
                        sampleAll,
                        1,
                    )
                    requestRender()
                }
            }
        },
        onUpdateColorDropThreshold = { tol ->
            latestColorDropTolerance = tol.coerceIn(0.02f, 0.96f)
            if (colorDropUpdatePending.compareAndSet(false, true)) {
                glHandler.post {
                    colorDropUpdatePending.set(false)
                    bridge.updateColorDropThreshold(latestColorDropTolerance)
                    requestRender()
                }
            }
        },
        onCommitColorDropPreview = { finalTol ->
            val clampedTol = finalTol.coerceIn(0.02f, 0.96f)
            latestColorDropTolerance = clampedTol
            colorDropUpdatePending.set(false)
            uiState.update { it.copy(fillTolerance = clampedTol) }
            glHandler.post {
                bridge.updateColorDropThreshold(clampedTol)
                if (bridge.commitColorDropPreview()) {
                    sessionDirty = true
                    requestRender()
                    emitSnapshot()
                    maybeCaptureTimelapse()
                    mainHandler.post {
                        showToast("ColorDrop · ${(clampedTol * 100f).toInt()}%")
                    }
                } else {
                    requestRender()
                }
            }
            scheduleDebouncedAutosave()
            performSubtleHaptic(surfaceView)
        },
        onCancelColorDropPreview = {
            colorDropUpdatePending.set(false)
            glHandler.post {
                bridge.cancelColorDropPreview()
                requestRender()
            }
        },
        onBeginAdjustmentPreview = {
            val lid = uiState.value.snapshot.activeLayerId
            adjustmentPreviewUpdatePending.set(false)
            pendingAdjustmentPreviewTask = null
            glHandler.post {
                bridge.beginAdjustmentPreview(lid)
                requestRender()
            }
        },
        onPreviewHsb = { hueDeg, satDelta, lightDelta ->
            pendingAdjustmentPreviewTask = {
                bridge.previewHsb(hueDeg, satDelta, lightDelta, 1f)
            }
            if (adjustmentPreviewUpdatePending.compareAndSet(false, true)) {
                glHandler.post {
                    adjustmentPreviewUpdatePending.set(false)
                    pendingAdjustmentPreviewTask?.invoke()
                    requestRender()
                }
            }
        },
        onPreviewCurves = { shadowY, midY, highlightY ->
            pendingAdjustmentPreviewTask = {
                bridge.previewCurves(shadowY, midY, highlightY, 1f)
            }
            if (adjustmentPreviewUpdatePending.compareAndSet(false, true)) {
                glHandler.post {
                    adjustmentPreviewUpdatePending.set(false)
                    pendingAdjustmentPreviewTask?.invoke()
                    requestRender()
                }
            }
        },
        onPreviewEffect = { kind, p0, p1, p2, p3, presetId ->
            pendingAdjustmentPreviewTask = {
                bridge.previewEffect(kind, p0, p1, p2, p3, presetId)
            }
            if (adjustmentPreviewUpdatePending.compareAndSet(false, true)) {
                glHandler.post {
                    adjustmentPreviewUpdatePending.set(false)
                    pendingAdjustmentPreviewTask?.invoke()
                    requestRender()
                }
            }
        },
        onSetAdjustmentCompareOriginal = { showOriginal ->
            glHandler.post {
                bridge.setAdjustmentCompareOriginal(showOriginal)
                requestRender()
            }
        },
        onCommitAdjustmentPreview = { label ->
            adjustmentPreviewUpdatePending.set(false)
            val finalTask = pendingAdjustmentPreviewTask
            pendingAdjustmentPreviewTask = null
            glHandler.post {
                finalTask?.invoke()
                if (bridge.commitAdjustmentPreview()) {
                    sessionDirty = true
                    requestRender()
                    emitSnapshot()
                    maybeCaptureTimelapse()
                    mainHandler.post {
                        showToast("Applied $label")
                    }
                } else {
                    requestRender()
                }
            }
            scheduleDebouncedAutosave()
            performSubtleHaptic(surfaceView)
        },
        onCancelAdjustmentPreview = {
            adjustmentPreviewUpdatePending.set(false)
            pendingAdjustmentPreviewTask = null
            glHandler.post {
                bridge.cancelAdjustmentPreview()
                requestRender()
            }
        },
        onToggleAltBrushSize = { slotIdx ->
            val cur = uiState.value
            val targetId = cur.dockSlots.getOrElse(slotIdx) { cur.activeBrush.brushId }
            val currentSize = cur.perBrushTuning[targetId]?.size
                ?: if (cur.activeBrush.brushId == targetId) cur.activeBrush.size else StudioCatalog.getBrush(targetId).defaultSize
            val storedAlt = prevAltBrushSizes[targetId]
            val nextSize = if (storedAlt != null && kotlin.math.abs(storedAlt - currentSize) >= 2f) {
                storedAlt
            } else if (currentSize >= 14f) {
                6f
            } else {
                24f
            }
            prevAltBrushSizes[targetId] = currentSize
            uiState.update { st ->
                val switched = switchActiveBrush(st, targetId, dockSlotIdx = slotIdx, updateDockSlot = true)
                val updatedBrush = switched.activeBrush.copy(size = nextSize)
                switched.copy(
                    activeBrush = updatedBrush,
                    perBrushTuning = switched.perBrushTuning + (targetId to updatedBrush),
                )
            }
            savePreferences()
            performSubtleHaptic(surfaceView)
            val label = StudioCatalog.getBrush(targetId).label
            showToast("$label · ${nextSize.toInt()} px")
        },
        onClearActiveLayerConfirmed = {
            val lid = uiState.value.snapshot.activeLayerId
            glHandler.post {
                bridge.clearLayer(lid)
                requestRender()
                emitSnapshot()
            }
            performSubtleHaptic(surfaceView)
            showToast("Layer cleared · 2-finger tap to undo")
        },
        onToggleFadeWhileDrawing = {
            uiState.update { it.copy(fadeWhileDrawing = !it.fadeWhileDrawing, isActivelyDrawing = false) }
            performSubtleHaptic(surfaceView)
        },
        onToggleBrushOutline = {
            uiState.update { it.copy(brushOutlineEnabled = !it.brushOutlineEnabled) }
            performSubtleHaptic(surfaceView)
        },
        onSetSideExtrasAction = { act ->
            uiState.update { it.copy(sideExtrasAction = act) }
            performSubtleHaptic(surfaceView)
            showToast("Side button: ${act.label}")
        },
        onSetPaperDisplayTint = { tint ->
            uiState.update { it.copy(paperDisplayTint = tint) }
            performSubtleHaptic(surfaceView)
        },
        onSendPoseToTrace = { bmp, gray, flip, timerSec, title, source ->
            uiState.update { cur ->
                cur.copy(
                    reference = cur.reference.copy(
                        visible = true,
                        traceMode = true,
                        bitmap = bmp,
                        opacity = 0.42f,
                        grayscale = gray,
                        flipX = flip,
                        traceLocked = true,
                        traceOffsetX = 0f,
                        traceOffsetY = 0f,
                        traceScale = 1f,
                        rotationDeg = 0f,
                        title = title,
                        sourceLabel = source,
                    ),
                )
            }
            if (timerSec > 0) {
                setPoseTimerDuration(timerSec)
                if (!uiState.value.poseTimerActive) startPoseTimer()
            }
            performSubtleHaptic(surfaceView)
            showToast(if (timerSec > 0) "Tracing \"$title\" · ${timerSec}s timer" else "Tracing \"$title\" on canvas")
        },
        onStampReferenceToLayer = { bmp, label ->
            val snap = uiState.value.snapshot
            val cw = snap.canvasWidth.coerceAtLeast(1)
            val ch = snap.canvasHeight.coerceAtLeast(1)
            sessionDirty = true
            glHandler.post {
                val fitted = Bitmap.createBitmap(cw, ch, Bitmap.Config.ARGB_8888)
                val canvas = android.graphics.Canvas(fitted)
                val scale = minOf(cw.toFloat() / bmp.width.coerceAtLeast(1), ch.toFloat() / bmp.height.coerceAtLeast(1))
                val drawW = bmp.width * scale
                val drawH = bmp.height * scale
                val left = (cw - drawW) * 0.5f
                val top = (ch - drawH) * 0.5f
                val dst = android.graphics.RectF(left, top, left + drawW, top + drawH)
                val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG or android.graphics.Paint.FILTER_BITMAP_FLAG)
                canvas.drawBitmap(bmp, null, dst, paint)
                val newId = bridge.createLayer()
                if (newId > 0) {
                    bridge.setActiveLayer(newId)
                    bridge.importBitmapToLayer(newId, fitted)
                    requestRender()
                    emitSnapshot()
                }
                fitted.recycle()
                mainHandler.post {
                    performSubtleHaptic(surfaceView)
                    showToast("Stamped \"$label\" to new layer")
                }
            }
        },
        onCollabUpdateOptions = { nextRoom ->
            val prevRoom = uiState.value.collabRoom
            uiState.update { it.copy(collabRoom = nextRoom) }
            val repo = roomCodeRepo
            if (repo != null && repo.isConnected) {
                if (nextRoom.selfColorArgb != prevRoom.selfColorArgb || nextRoom.selfName != prevRoom.selfName) {
                    repo.sendProfileUpdate(nextRoom.selfName, nextRoom.selfColorArgb)
                }
                if (nextRoom.roomLocked != prevRoom.roomLocked) {
                    repo.sendRoomLock(nextRoom.roomLocked)
                }
            }
        },
        onCollabSendPing = {
            val room = uiState.value.collabRoom
            val snap = uiState.value.snapshot
            val px = if (lastCollabStrokeX > 1f) lastCollabStrokeX else snap.canvasWidth * 0.5f
            val py = if (lastCollabStrokeY > 1f) lastCollabStrokeY else snap.canvasHeight * 0.5f
            val sender = room.selfName.ifBlank { "Artist" }
            roomCodeRepo?.sendPing(sender, room.selfColorArgb, px, py)
            val now = System.currentTimeMillis()
            val pulse = CollabPingPulse(
                id = now,
                sender = sender,
                colorArgb = room.selfColorArgb,
                x = px,
                y = py,
                createdAtMs = now,
            )
            uiState.update { it.copy(collabRoom = it.collabRoom.copy(activePing = pulse)) }
            mainHandler.postDelayed({
                uiState.update { cur ->
                    if (cur.collabRoom.activePing?.id == pulse.id) {
                        cur.copy(collabRoom = cur.collabRoom.copy(activePing = null))
                    } else cur
                }
            }, 3000L)
            performSubtleHaptic(surfaceView)
            showToast("Pinged canvas for partners")
        },
        onCollabClearChat = {
            uiState.update { it.copy(collabRoom = it.collabRoom.copy(messages = emptyList(), unreadCount = 0)) }
            showToast("Cleared room chat")
        },
    )


    private fun commitInteractiveTransform() {
        val cur = uiState.value
        val d = cur.transformDraft
        val lid = cur.snapshot.activeLayerId
        val cw = cur.snapshot.canvasWidth.coerceAtLeast(1).toFloat()
        val ch = cur.snapshot.canvasHeight.coerceAtLeast(1).toFloat()
        glHandler.post {
            val ok = if (d.perspectiveMode) {
                val sxRatio = cw / viewportWidth.coerceAtLeast(1)
                val syRatio = ch / viewportHeight.coerceAtLeast(1)
                val q = floatArrayOf(
                    d.tx + d.cornerTlX * sxRatio, d.ty + d.cornerTlY * syRatio,
                    cw + d.tx + d.cornerTrX * sxRatio, d.ty + d.cornerTrY * syRatio,
                    cw + d.tx + d.cornerBrX * sxRatio, ch + d.ty + d.cornerBrY * syRatio,
                    d.tx + d.cornerBlX * sxRatio, ch + d.ty + d.cornerBlY * syRatio,
                )
                bridge.warpLayerHomography(lid, q)
            } else {
                bridge.transformLayer(lid, d.tx, d.ty, d.scaleX, d.scaleY, d.rotationDeg * PI.toFloat() / 180f)
            }
            if (ok) {
                requestRender(); emitSnapshot()
            }
            mainHandler.post {
                uiState.update { it.copy(toolMode = ToolMode.BRUSH, transformDraft = TransformDraftState()) }
                showToast(if (d.perspectiveMode) "Applied Free Distort warp" else "Applied layer transform")
                StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
            }
        }
    }

    private fun stampInteractiveText() {
        val cur = uiState.value
        val d = cur.textDraft
        if (d.text.isBlank()) return
        glHandler.post {
            val snap = bridge.readSnapshot()
            val w = snap.canvasWidth
            val h = snap.canvasHeight
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = android.graphics.Canvas(bmp)
            val style = when {
                d.bold && d.italic -> android.graphics.Typeface.BOLD_ITALIC
                d.bold -> android.graphics.Typeface.BOLD
                d.italic -> android.graphics.Typeface.ITALIC
                else -> android.graphics.Typeface.NORMAL
            }
            val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                typeface = android.graphics.Typeface.create(android.graphics.Typeface.SANS_SERIF, style)
                textSize = d.sizePx
                textAlign = android.graphics.Paint.Align.CENTER
                color = cur.colorArgb
            }
            val px = d.xNorm * w
            val py = d.yNorm * h + d.sizePx * 0.32f
            canvas.save()
            canvas.rotate(d.rotationDeg, px, py)
            if (d.outline) {
                paint.style = android.graphics.Paint.Style.STROKE
                paint.strokeWidth = (d.sizePx * 0.08f).coerceAtLeast(4f)
                paint.color = android.graphics.Color.WHITE
                canvas.drawText(d.text, px, py, paint)
                paint.style = android.graphics.Paint.Style.FILL
                paint.color = cur.colorArgb
            }
            canvas.drawText(d.text, px, py, paint)
            canvas.restore()
            val targetId = if (d.newLayer) bridge.createLayer() else snap.activeLayerId
            if (d.newLayer && targetId > 0) bridge.setActiveLayer(targetId)
            val ok = targetId > 0 && bridge.importBitmapToLayer(targetId, bmp)
            bmp.recycle()
            if (ok) {
                requestRender(); emitSnapshot()
                mainHandler.post {
                    uiState.update { it.copy(textDraft = it.textDraft.copy(active = false)) }
                    showToast("Stamped live text")
                    StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                }
            }
        }
    }

    private fun exportBrushPackFile(asAbr: Boolean) {
        ioExecutor.execute {
            try {
                val brushes = StudioCatalog.ALL_BRUSHES.take(32)
                val bytes = if (asAbr) BrushPackExporter.buildAbrV2Bytes(brushes)
                else BrushPackExporter.buildJsonPack(brushes).toByteArray(Charsets.UTF_8)
                val ext = if (asAbr) "abr" else "json"
                val file = BrushPackExporter.exportToFile(this, "AtelierTouch_Brushes_${System.currentTimeMillis()}.$ext", bytes)
                val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
                mainHandler.post {
                    showToast("Exported ${file.name}")
                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                        type = if (asAbr) "application/octet-stream" else "application/json"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(Intent.createChooser(shareIntent, "Share Brush Pack"))
                }
            } catch (_: Throwable) {
                mainHandler.post { showToast("Brush pack export failed") }
            }
        }
    }

    private fun exportMp4TimelapseVideo() {
        val frames = uiState.value.timelapseFrames
        if (frames.isEmpty()) {
            showToast("Draw a few strokes first")
            return
        }
        uiState.update { it.copy(mp4Exporting = true, mp4ExportProgress = 0f) }
        ioExecutor.execute {
            val file = Mp4TimelapseEncoder.encodeFramesToMp4(this, frames, fps = 10) { prog ->
                mainHandler.post { uiState.update { it.copy(mp4ExportProgress = prog) } }
            }
            mainHandler.post {
                uiState.update { it.copy(mp4Exporting = false, mp4ExportProgress = 0f) }
                if (file != null) {
                    showToast("Saved MP4: ${file.name}")
                    StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                    try {
                        val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "video/mp4"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivity(Intent.createChooser(intent, "Share Time-Lapse MP4"))
                    } catch (_: Throwable) {}
                } else {
                    showToast("MP4 encoding failed on this device")
                }
            }
        }
    }

    private fun exportAtelierPackageFile() {
        val cur = uiState.value
        val title = cur.currentProjectTitle
        val layers = cur.layers
        val w = cur.snapshot.canvasWidth
        val h = cur.snapshot.canvasHeight
        glHandler.post {
            val file = AtelierPackageCodec.exportProject(this, title, bridge, layers, w, h)
            mainHandler.post {
                if (file != null) {
                    showToast("Saved ${file.name}")
                    StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                    try {
                        val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "application/zip"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivity(Intent.createChooser(intent, "Share .atelier Project"))
                    } catch (_: Throwable) {}
                } else {
                    showToast("Could not export .atelier package")
                }
            }
        }
    }

    private fun pageFileFor(pageId: String): File {
        val dir = File(filesDir, "sketchbook_pages").apply { mkdirs() }
        return File(dir, "$pageId.png")
    }

    private fun saveCurrentPageSnapshotLocked(pageId: String) {
        val snap = bridge.readSnapshot()
        val bmp = Bitmap.createBitmap(snap.canvasWidth, snap.canvasHeight, Bitmap.Config.ARGB_8888)
        if (bridge.exportToBitmap(bmp)) {
            FileOutputStream(pageFileFor(pageId)).use { bmp.compress(Bitmap.CompressFormat.PNG, 92, it) }
        }
        bmp.recycle()
    }

    private fun switchSketchPage(targetIdx: Int) {
        val pa = uiState.value.pageAssist
        if (targetIdx !in pa.pages.indices || targetIdx == pa.activeIndex) return
        val fromPage = pa.pages[pa.activeIndex]
        val toPage = pa.pages[targetIdx]
        glHandler.post {
            saveCurrentPageSnapshotLocked(fromPage.id)
            val snap = bridge.readSnapshot()
            bridge.initCanvas(snap.canvasWidth, snap.canvasHeight)
            val targetFile = pageFileFor(toPage.id)
            if (targetFile.exists()) {
                val bmp = BitmapFactory.decodeFile(targetFile.absolutePath)
                if (bmp != null) {
                    val firstId = bridge.readLayers().firstOrNull()?.id ?: 1
                    bridge.importBitmapToLayer(firstId, bmp)
                    bmp.recycle()
                }
            }
            requestRender(); emitSnapshot()
            mainHandler.post {
                uiState.update { it.copy(pageAssist = it.pageAssist.copy(activeIndex = targetIdx)) }
                showToast("Switched to ${toPage.label}")
            }
        }
    }

    private fun addOrDuplicateSketchPage(duplicate: Boolean) {
        val pa = uiState.value.pageAssist
        val curPage = pa.pages[pa.activeIndex]
        val newNum = pa.pages.size + 1
        val newPage = SketchPageInfo("page_${System.currentTimeMillis()}", "Page $newNum")
        glHandler.post {
            saveCurrentPageSnapshotLocked(curPage.id)
            if (!duplicate) {
                val snap = bridge.readSnapshot()
                bridge.initCanvas(snap.canvasWidth, snap.canvasHeight)
            }
            saveCurrentPageSnapshotLocked(newPage.id)
            requestRender(); emitSnapshot()
            mainHandler.post {
                uiState.update { cur ->
                    val list = cur.pageAssist.pages + newPage
                    cur.copy(pageAssist = cur.pageAssist.copy(pages = list, activeIndex = list.lastIndex))
                }
                showToast(if (duplicate) "Duplicated to ${newPage.label}" else "Added ${newPage.label}")
            }
        }
    }

    private fun deleteActiveSketchPage() {
        val pa = uiState.value.pageAssist
        if (pa.pages.size <= 1) return
        val doomed = pa.pages[pa.activeIndex]
        val remaining = pa.pages.filterIndexed { i, _ -> i != pa.activeIndex }
        val nextIdx = pa.activeIndex.coerceAtMost(remaining.lastIndex)
        val nextPage = remaining[nextIdx]
        glHandler.post {
            pageFileFor(doomed.id).delete()
            val snap = bridge.readSnapshot()
            bridge.initCanvas(snap.canvasWidth, snap.canvasHeight)
            val f = pageFileFor(nextPage.id)
            if (f.exists()) {
                val bmp = BitmapFactory.decodeFile(f.absolutePath)
                if (bmp != null) {
                    val firstId = bridge.readLayers().firstOrNull()?.id ?: 1
                    bridge.importBitmapToLayer(firstId, bmp)
                    bmp.recycle()
                }
            }
            requestRender(); emitSnapshot()
            mainHandler.post {
                uiState.update { it.copy(pageAssist = it.pageAssist.copy(pages = remaining, activeIndex = nextIdx)) }
                showToast("Deleted ${doomed.label}")
            }
        }
    }

    private fun performCloudSignIn(email: String, password: String, create: Boolean) {
        uiState.update { it.copy(cloudSync = it.cloudSync.copy(syncing = true, statusMessage = "Authenticating...")) }
        ioExecutor.execute {
            val res = FirestoreRestSyncClient.signInOrUp(email, password, create)
            if (res.ok) {
                val (arts, listErr) = FirestoreRestSyncClient.listArtworks(res.uid, res.idToken)
                mainHandler.post {
                    uiState.update {
                        it.copy(
                            cloudSync = CloudSyncState(
                                signedInEmail = res.email,
                                uid = res.uid,
                                idToken = res.idToken,
                                syncing = false,
                                statusMessage = listErr ?: "Synced ${arts.size} cloud artwork(s)",
                                cloudArtworks = arts,
                            ),
                        )
                    }
                    StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                }
            } else {
                mainHandler.post {
                    uiState.update { it.copy(cloudSync = it.cloudSync.copy(syncing = false, statusMessage = res.error)) }
                }
            }
        }
    }

    private fun performCloudRefresh() {
        val cs = uiState.value.cloudSync
        val uid = cs.uid ?: return
        val token = cs.idToken ?: return
        uiState.update { it.copy(cloudSync = it.cloudSync.copy(syncing = true, statusMessage = "Refreshing cloud library...")) }
        ioExecutor.execute {
            val (arts, err) = FirestoreRestSyncClient.listArtworks(uid, token)
            mainHandler.post {
                uiState.update {
                    it.copy(
                        cloudSync = it.cloudSync.copy(
                            syncing = false,
                            statusMessage = err ?: "Synced ${arts.size} cloud artwork(s)",
                            cloudArtworks = arts,
                        ),
                    )
                }
            }
        }
    }

    private fun performCloudUploadCurrent() {
        val cur = uiState.value
        val uid = cur.cloudSync.uid ?: return
        val token = cur.cloudSync.idToken ?: return
        val title = cur.currentProjectTitle
        val w = cur.snapshot.canvasWidth
        val h = cur.snapshot.canvasHeight
        uiState.update { it.copy(cloudSync = it.cloudSync.copy(syncing = true, statusMessage = "Uploading \"$title\"...")) }
        glHandler.post {
            val bmp = Bitmap.createBitmap(w.coerceAtMost(960), h.coerceAtMost(960), Bitmap.Config.ARGB_8888)
            val ok = bridge.exportCompositePreview(bmp)
            ioExecutor.execute {
                val artId = "art_${System.currentTimeMillis()}"
                val err = if (ok) FirestoreRestSyncClient.uploadArtwork(uid, token, artId, title, w, h, bmp) else "Preview failed"
                bmp.recycle()
                val (arts, _) = FirestoreRestSyncClient.listArtworks(uid, token)
                mainHandler.post {
                    uiState.update {
                        it.copy(
                            cloudSync = it.cloudSync.copy(
                                syncing = false,
                                statusMessage = err ?: "Uploaded \"$title\" to Atelier Cloud",
                                cloudArtworks = arts,
                            ),
                        )
                    }
                    if (err == null) StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                }
            }
        }
    }

    private fun performCloudRestore(art: CloudArtworkRecord) {
        ioExecutor.execute {
            val bmp = FirestoreRestSyncClient.decodeThumbnailDataUrl(art.thumbnailDataUrl)
            if (bmp != null) {
                glHandler.post {
                    bridge.initCanvas(art.width.coerceIn(256, 4096), art.height.coerceIn(256, 4096))
                    val firstId = bridge.readLayers().firstOrNull()?.id ?: 1
                    bridge.importBitmapToLayer(firstId, bmp)
                    bmp.recycle()
                    fittedOnce = false
                    requestRender(); emitSnapshot()
                    mainHandler.post {
                        uiState.update { it.copy(currentProjectTitle = art.title) }
                        showToast("Loaded \"${art.title}\" from cloud")
                    }
                }
            } else {
                mainHandler.post { showToast("Cloud artwork has no preview data") }
            }
        }
    }

    private fun performCloudDelete(artworkId: String) {
        val cs = uiState.value.cloudSync
        val uid = cs.uid ?: return
        val token = cs.idToken ?: return
        ioExecutor.execute {
            FirestoreRestSyncClient.deleteArtwork(uid, token, artworkId)
            val (arts, _) = FirestoreRestSyncClient.listArtworks(uid, token)
            mainHandler.post {
                uiState.update {
                    it.copy(cloudSync = it.cloudSync.copy(cloudArtworks = arts, statusMessage = "Deleted cloud artwork"))
                }
            }
        }
    }

    private fun ensureRoomCodeRepository(): RoomCodeRepository {
        roomCodeRepo?.let { return it }
        val repo = RoomCodeRepository(
            onSessionChanged = { nextSession ->
                mainHandler.post {
                    val prevStatus = uiState.value.collabRoom.session.status
                    uiState.update { cur ->
                        cur.copy(
                            collabRoom = cur.collabRoom.copy(
                                connected = nextSession.isConnected,
                                connecting = nextSession.status == RoomSessionStatus.CONNECTING,
                                serverUrl = nextSession.relayUrl,
                                roomCode = nextSession.roomCode.ifBlank { cur.collabRoom.roomCode },
                                maxSeats = nextSession.maxPeers,
                                statusNote = nextSession.statusNote,
                                session = nextSession,
                            ),
                        )
                    }
                    if (nextSession.isConnected && prevStatus != RoomSessionStatus.CONNECTED) {
                        showToast(nextSession.statusNote)
                        StudioAudioEngine.play(StudioAudioEngine.Cue.SUCCESS, uiState.value.audioFeedbackEnabled)
                    } else if (nextSession.status == RoomSessionStatus.FULL) {
                        showToast("Room is full (2/2 artists)")
                    }
                }
            },
            onParticipantsChanged = { peers ->
                mainHandler.post {
                    uiState.update { cur ->
                        cur.copy(collabRoom = cur.collabRoom.copy(participants = peers))
                    }
                }
            },
            onStrokeBatchReceived = { batch ->
                if (uiState.value.collabRoom.receiveRemoteStrokes && batch.pointCount > 0) {
                    val lid = uiState.value.snapshot.activeLayerId
                    glHandler.post {
                        val n = batch.pointCount.coerceAtMost(batch.points.size / 3)
                        if (n == 1) {
                            val x = batch.points[0]
                            val y = batch.points[1]
                            bridge.drawShape(
                                layerId = lid,
                                shapeKind = NativeEngineBridge.SHAPE_LINE,
                                argb = batch.colorArgb,
                                size = batch.size,
                                opacity = batch.opacity,
                                hardness = batch.hardness,
                                x0 = x, y0 = y, x1 = x + 0.25f, y1 = y + 0.25f,
                            )
                        } else {
                            for (i in 0 until n - 1) {
                                val b0 = i * 3
                                val b1 = (i + 1) * 3
                                val segPressure = ((batch.points[b0 + 2] + batch.points[b1 + 2]) * 0.5f).coerceIn(0.2f, 1f)
                                bridge.drawShape(
                                    layerId = lid,
                                    shapeKind = NativeEngineBridge.SHAPE_LINE,
                                    argb = batch.colorArgb,
                                    size = (batch.size * (0.45f + 0.55f * segPressure)).coerceAtLeast(1f),
                                    opacity = batch.opacity,
                                    hardness = batch.hardness,
                                    x0 = batch.points[b0],
                                    y0 = batch.points[b0 + 1],
                                    x1 = batch.points[b1],
                                    y1 = batch.points[b1 + 1],
                                )
                            }
                        }
                        requestRender()
                    }
                }
            },
            onTileDirtyReceived = { _ ->
                if (uiState.value.collabRoom.receiveRemoteStrokes) {
                    glHandler.post { requestRender() }
                }
            },
            onChatReceived = { msg ->
                mainHandler.post {
                    var shouldToast = false
                    uiState.update { cur ->
                        val list = (cur.collabRoom.messages + msg).takeLast(40)
                        val isOpen = cur.activeModal == ActiveModal.COLLAB_ROOM
                        shouldToast = !isOpen && !cur.collabRoom.muteChatToasts
                        cur.copy(
                            collabRoom = cur.collabRoom.copy(
                                messages = list,
                                unreadCount = if (isOpen) 0 else cur.collabRoom.unreadCount + 1,
                            ),
                        )
                    }
                    if (shouldToast) {
                        showToast("${msg.sender}: ${msg.text.take(48)}")
                    }
                }
            },
            onPingReceived = { pulse ->
                mainHandler.post {
                    uiState.update { cur ->
                        cur.copy(collabRoom = cur.collabRoom.copy(activePing = pulse))
                    }
                    if (!uiState.value.collabRoom.muteChatToasts) {
                        showToast("${pulse.sender} pinged the canvas")
                        StudioAudioEngine.play(StudioAudioEngine.Cue.TAP, uiState.value.audioFeedbackEnabled)
                    }
                    mainHandler.postDelayed({
                        uiState.update { cur ->
                            if (cur.collabRoom.activePing?.id == pulse.id) {
                                cur.copy(collabRoom = cur.collabRoom.copy(activePing = null))
                            } else cur
                        }
                    }, 3000L)
                }
            },
            onRoomLockChanged = { locked ->
                mainHandler.post {
                    uiState.update { cur ->
                        cur.copy(collabRoom = cur.collabRoom.copy(roomLocked = locked))
                    }
                    showToast(if (locked) "Room locked by partner" else "Room unlocked")
                }
            },
        )
        roomCodeRepo = repo
        return repo
    }

    private fun hostCollabRoom(url: String, requestedCode: String, displayName: String) {
        val repo = ensureRoomCodeRepository()
        val cur = uiState.value
        val code = repo.hostRoom(
            relayUrl = url,
            requestedCode = requestedCode,
            displayName = displayName,
            colorArgb = cur.collabRoom.selfColorArgb,
            canvasWidth = cur.snapshot.canvasWidth,
            canvasHeight = cur.snapshot.canvasHeight,
        )
        uiState.update {
            it.copy(
                collabRoom = it.collabRoom.copy(
                    serverUrl = url.trim(),
                    roomCode = code,
                    selfName = displayName,
                ),
            )
        }
    }

    private fun joinCollabRoom(url: String, rawCode: String, displayName: String) {
        val repo = ensureRoomCodeRepository()
        val cur = uiState.value
        val norm = RoomCodeRepository.normalizeRoomCode(rawCode)
        uiState.update {
            it.copy(
                collabRoom = it.collabRoom.copy(
                    serverUrl = url.trim(),
                    roomCode = norm,
                    selfName = displayName,
                ),
            )
        }
        repo.joinRoom(
            relayUrl = url,
            rawCode = norm,
            displayName = displayName,
            colorArgb = cur.collabRoom.selfColorArgb,
            canvasWidth = cur.snapshot.canvasWidth,
            canvasHeight = cur.snapshot.canvasHeight,
        )
    }

    private fun handleIncomingDeepLink(incoming: Intent?) {
        val dataUri = incoming?.data ?: return
        if (!dataUri.scheme.equals(RoomCodeRepository.JOIN_URI_SCHEME, ignoreCase = true)) return
        if (!dataUri.host.equals(RoomCodeRepository.JOIN_URI_HOST, ignoreCase = true)) return
        val (parsedCode, parsedRelay) = RoomCodeRepository.parseJoinPayload(dataUri.toString())
        if (!RoomCodeRepository.isValidRoomCode(parsedCode)) return

        val cur = uiState.value
        val targetRelay = parsedRelay ?: cur.collabRoom.serverUrl.ifBlank { RoomCodeRepository.DEFAULT_RELAY_URL }
        val displayName = cur.collabRoom.selfName.ifBlank { "Artist" }
        uiState.update {
            it.copy(
                showSplash = false,
                activeModal = ActiveModal.COLLAB_ROOM,
            )
        }
        performSubtleHaptic(surfaceView)
        showToast("Joining room ${RoomCodeRepository.formatRoomCodeDisplay(parsedCode)}...")
        joinCollabRoom(targetRelay, parsedCode, displayName)
    }

    private fun beginCollabStrokeBatch(cx: Float, cy: Float, pressure: Float, brushSize: Float, eventTimeMs: Long) {
        collabBatchCount = 0
        collabBatchLastFlushMs = eventTimeMs
        collabDirtyMinTx = Int.MAX_VALUE
        collabDirtyMinTy = Int.MAX_VALUE
        collabDirtyMaxTx = Int.MIN_VALUE
        collabDirtyMaxTy = Int.MIN_VALUE
        val repo = roomCodeRepo
        if (repo == null || !repo.isSessionActive) return
        val cur = uiState.value
        if (!cur.collabRoom.broadcastMyStrokes) return
        collabBatchPts[0] = cx
        collabBatchPts[1] = cy
        collabBatchPts[2] = pressure
        collabBatchCount = 1
        expandCollabDirtyTileBounds(cx, cy, brushSize, cur.snapshot.canvasWidth, cur.snapshot.canvasHeight)
    }

    private fun appendCollabStrokePoint(curMove: StudioUiState, cx: Float, cy: Float, pressure: Float, eventTimeMs: Long) {
        val repo = roomCodeRepo ?: return
        if (!repo.isSessionActive) return
        if (curMove.collabRoom.broadcastMyStrokes) {
            if (collabBatchCount < COLLAB_BATCH_MAX_PTS) {
                val base = collabBatchCount * 3
                collabBatchPts[base] = cx
                collabBatchPts[base + 1] = cy
                collabBatchPts[base + 2] = pressure
                collabBatchCount++
            }
            expandCollabDirtyTileBounds(cx, cy, curMove.activeBrush.size, curMove.snapshot.canvasWidth, curMove.snapshot.canvasHeight)
            if (collabBatchCount >= 16 || (collabBatchCount >= 2 && eventTimeMs - collabBatchLastFlushMs >= 40L)) {
                flushCollabStrokeBatch(curMove, finalFlush = false)
                collabBatchLastFlushMs = eventTimeMs
            }
        }
        if (repo.isConnected && eventTimeMs - lastCollabCursorMs > 75L) {
            lastCollabCursorMs = eventTimeMs
            repo.sendCursor(cx, cy, drawing = curMove.collabRoom.broadcastMyStrokes)
        }
    }

    private fun expandCollabDirtyTileBounds(cx: Float, cy: Float, brushSize: Float, canvasW: Int, canvasH: Int) {
        val half = (brushSize * 0.55f).coerceAtLeast(4f)
        val maxTxBound = ((canvasW - 1).coerceAtLeast(0)) shr 8
        val maxTyBound = ((canvasH - 1).coerceAtLeast(0)) shr 8
        val tx0 = (((cx - half).toInt()).coerceIn(0, (canvasW - 1).coerceAtLeast(0)) shr 8).coerceIn(0, maxTxBound)
        val ty0 = (((cy - half).toInt()).coerceIn(0, (canvasH - 1).coerceAtLeast(0)) shr 8).coerceIn(0, maxTyBound)
        val tx1 = (((cx + half).toInt()).coerceIn(0, (canvasW - 1).coerceAtLeast(0)) shr 8).coerceIn(0, maxTxBound)
        val ty1 = (((cy + half).toInt()).coerceIn(0, (canvasH - 1).coerceAtLeast(0)) shr 8).coerceIn(0, maxTyBound)
        if (tx0 < collabDirtyMinTx) collabDirtyMinTx = tx0
        if (ty0 < collabDirtyMinTy) collabDirtyMinTy = ty0
        if (tx1 > collabDirtyMaxTx) collabDirtyMaxTx = tx1
        if (ty1 > collabDirtyMaxTy) collabDirtyMaxTy = ty1
    }

    private fun resetCollabStrokeStaging() {
        collabBatchCount = 0
        collabDirtyMinTx = Int.MAX_VALUE
        collabDirtyMinTy = Int.MAX_VALUE
        collabDirtyMaxTx = Int.MIN_VALUE
        collabDirtyMaxTy = Int.MIN_VALUE
    }

    private fun flushCollabStrokeBatch(cur: StudioUiState, finalFlush: Boolean) {
        val repo = roomCodeRepo
        if (repo == null || !repo.isSessionActive || !cur.collabRoom.broadcastMyStrokes) {
            resetCollabStrokeStaging()
            return
        }
        val count = collabBatchCount
        if (count > 0) {
            val copy = collabBatchPts.copyOf(count * 3)
            val seq = ++collabBatchSeq
            val lastX = collabBatchPts[(count - 1) * 3]
            val lastY = collabBatchPts[(count - 1) * 3 + 1]
            val lastP = collabBatchPts[(count - 1) * 3 + 2]
            repo.enqueueFrame(
                CollabFrame.StrokeBatch(
                    batchId = "sb_$seq",
                    layerId = cur.snapshot.activeLayerId,
                    brushId = cur.activeBrush.brushId,
                    colorArgb = cur.colorArgb,
                    size = cur.activeBrush.size,
                    opacity = cur.activeBrush.opacity,
                    hardness = cur.activeBrush.hardness,
                    points = copy,
                    pointCount = count,
                ),
            )
            if (finalFlush) {
                collabBatchCount = 0
            } else {
                // Keep tail point as continuity anchor for next StrokeBatch segment
                collabBatchPts[0] = lastX
                collabBatchPts[1] = lastY
                collabBatchPts[2] = lastP
                collabBatchCount = 1
            }
        }
        if (collabDirtyMinTx <= collabDirtyMaxTx && collabDirtyMinTy <= collabDirtyMaxTy) {
            val lid = cur.snapshot.activeLayerId
            val rev = System.currentTimeMillis()
            var emitted = 0
            for (ty in collabDirtyMinTy..collabDirtyMaxTy) {
                for (tx in collabDirtyMinTx..collabDirtyMaxTx) {
                    if (emitted >= 32) break
                    repo.enqueueFrame(
                        CollabFrame.TileDirty(
                            layerId = lid,
                            tileX = tx,
                            tileY = ty,
                            tileSize = COLLAB_TILE_SIZE,
                            revision = rev,
                        ),
                    )
                    emitted++
                }
                if (emitted >= 32) break
            }
            collabDirtyMinTx = Int.MAX_VALUE
            collabDirtyMinTy = Int.MAX_VALUE
            collabDirtyMaxTx = Int.MIN_VALUE
            collabDirtyMaxTy = Int.MIN_VALUE
        }
    }

    companion object {
        private const val TAG = "AtelierNative"
        private const val COLLAB_BATCH_MAX_PTS = 24
        private const val COLLAB_TILE_SIZE = 256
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
        private const val KEY_SIZE_NOTCHES = "saved_size_notches"
        private const val KEY_OPACITY_NOTCHES = "saved_opacity_notches"
        private const val KEY_FAV_BRUSHES = "favorite_brush_ids"
        private const val KEY_PENCIL_CASE_SLOTS = "pencil_case_slots"
        private const val KEY_RAIL_OFFSET_Y = "slider_rail_offset_y"
        private const val KEY_UI_SCALE_MODE = "ui_scale_mode"
        private const val KEY_UI_SCALE_FACTOR = "ui_scale_factor"
        private const val KEY_SAVED_SWATCHES = "saved_swatches"
        private const val KEY_ERASER_STYLE = "eraser_style"
        private const val KEY_BLEND_SUB_MODE = "blend_sub_mode"
        private const val KEY_BRISTLE_SPREAD = "bristle_spread"
        private const val KEY_SAMPLE_ALL_LAYERS = "sample_all_layers"
        private const val KEY_HARMONY_KIND = "persisted_harmony_kind"
        private const val KEY_PER_BRUSH_TUNING = "per_brush_tuning_json"
        private const val KEY_PER_BRUSH_SIZE_NOTCHES = "per_brush_size_notches_json"
        private const val KEY_PER_BRUSH_OPACITY_NOTCHES = "per_brush_opacity_notches_json"
        private const val KEY_IMPORTED_ABR_JSON = "imported_abr_json"
        private const val KEY_CUSTOM_PRESETS_JSON = "custom_brush_presets_json"
        private const val KEY_WATCH_IMPORTED_FILES = "watch_imported_files_set"
    }
}

