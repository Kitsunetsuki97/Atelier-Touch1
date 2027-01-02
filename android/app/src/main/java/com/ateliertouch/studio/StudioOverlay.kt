package com.ateliertouch.studio

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt

private const val BRUSH_SIZE_MIN_PX = 1f
private const val BRUSH_SIZE_MAX_PX = 500f

internal fun perceptualSliderToSize(t: Float): Float {
    val c = t.coerceIn(0f, 1f)
    val raw = BRUSH_SIZE_MIN_PX * (BRUSH_SIZE_MAX_PX / BRUSH_SIZE_MIN_PX).pow(c)
    return if (raw < 10f) {
        (raw * 10f).roundToInt() / 10f
    } else {
        raw.roundToInt().toFloat()
    }.coerceIn(BRUSH_SIZE_MIN_PX, BRUSH_SIZE_MAX_PX)
}

internal fun perceptualSizeToSlider(size: Float): Float {
    val clamped = size.coerceIn(BRUSH_SIZE_MIN_PX, BRUSH_SIZE_MAX_PX)
    return (ln(clamped / BRUSH_SIZE_MIN_PX) / ln(BRUSH_SIZE_MAX_PX / BRUSH_SIZE_MIN_PX)).coerceIn(0f, 1f)
}

/**
 * Pure Jetpack Compose Atelier Touch studio overlay.
 * Matches the ultra-clean minimalist light studio screenshot:
 *   Top edge:    Undo  Redo   |   •••   |   Gallery  Layers(badge)
 *   Left rail:   < collapse, Size slider, ✦ Brush Studio, Opacity checkerboard slider
 *   Bottom-left: Color swatch circle with previous-color badge
 *   Bottom dock: Frosted pill with 5 vertical drawn tools + Eyedropper
 */
data class StudioExtendedCallbacks(
    val onCreateAdjustmentLayer: (Int) -> Unit = {},
    val onUpdateLayerAdjustment: (Int, Int, Float, Float, Float) -> Unit = { _, _, _, _, _ -> },
    val onCreateLayerGroup: () -> Unit = {},
    val onToggleLayerGroup: (Int, Int, Boolean) -> Unit = { _, _, _ -> },
    val onSetLayerMaskMode: (Int, Boolean, Boolean) -> Unit = { _, _, _ -> },
    val onClearOrInvertLayerMask: (Int, Boolean) -> Unit = { _, _ -> },
    val onUpdatePrecisionDrafting: (PrecisionDraftingState) -> Unit = {},
    val onUpdatePerspectivePoints: (Float, Float, Float, Float, Float, Float, Float) -> Unit = { _, _, _, _, _, _, _ -> },
    val onCommitInteractiveTransform: () -> Unit = {},
    val onCancelInteractiveTransform: () -> Unit = {},
    val onUpdateTextDraft: (TextDraftState) -> Unit = {},
    val onStampInteractiveText: () -> Unit = {},
    val onApplyCustomTip: (ByteArray, Int, Int, String) -> Unit = { _, _, _, _ -> },
    val onApplyCustomGrain: (ByteArray, Int, Int, String) -> Unit = { _, _, _, _ -> },
    val onClearCustomTipGrain: (Boolean, Boolean) -> Unit = { _, _ -> },
    val onPickTipPng: () -> Unit = {},
    val onPickGrainPng: () -> Unit = {},
    val onAssignDockSlot: (Int, String) -> Unit = { _, _ -> },
    val onExportAbrPack: () -> Unit = {},
    val onExportJsonPack: () -> Unit = {},
    val onInstallCommunityBrush: (String, BrushTuningState, ByteArray, String) -> Unit = { _, _, _, _ -> },
    val onUpdateSmoothingCurve: (SmoothingCurveState, Float) -> Unit = { _, _ -> },
    val onUpdateLayoutConfig: (LayoutConfigState) -> Unit = {},
    val onUpdateFingerOffset: (FingerOffsetState) -> Unit = {},
    val onUpdateBarrelAction: (SPenBarrelAction) -> Unit = {},
    val onToggleSingleTouchCompanion: () -> Unit = {},
    val onToggleAudioFeedback: () -> Unit = {},
    val onPanCanvasDelta: (Float, Float) -> Unit = { _, _ -> },
    val onZoomCanvasFactor: (Float) -> Unit = {},
    val onRotateCanvasDeltaDeg: (Float) -> Unit = {},
    val onTogglePageAssist: () -> Unit = {},
    val onSelectPage: (Int) -> Unit = {},
    val onAddPage: () -> Unit = {},
    val onDuplicatePage: () -> Unit = {},
    val onDeletePage: () -> Unit = {},
    val onSendPoseToReference: (android.graphics.Bitmap, Boolean) -> Unit = { _, _ -> },
    val onUpdateVideoWindow: (VideoInspirationState) -> Unit = {},
    val onPickLocalVideo: () -> Unit = {},
    val onExportMp4Timelapse: () -> Unit = {},
    val onExportAtelierPackage: () -> Unit = {},
    val onImportAtelierPackage: () -> Unit = {},
    val onCloudSignIn: (String, String, Boolean) -> Unit = { _, _, _ -> },
    val onCloudSignOut: () -> Unit = {},
    val onCloudUploadCurrent: () -> Unit = {},
    val onCloudRefresh: () -> Unit = {},
    val onCloudRestoreArtwork: (CloudArtworkRecord) -> Unit = {},
    val onCloudDeleteArtwork: (String) -> Unit = {},
    val onCollabUpdateConfig: (String, String, String) -> Unit = { _, _, _ -> },
    val onCollabConnect: (String, String, String) -> Unit = { _, _, _ -> },
    val onCollabHost: (String, String, String) -> Unit = { _, _, _ -> },
    val onCollabJoin: (String, String, String) -> Unit = { _, _, _ -> },
    val onCollabReconnect: () -> Unit = {},
    val onCollabDisconnect: () -> Unit = {},
    val onCollabSendChat: (String) -> Unit = {},
    val onCollabToast: (String) -> Unit = {},
    // Toolbar Parity Callbacks
    val onToggleTopBarCollapsed: () -> Unit = {},
    val onToggleTopDropdown: () -> Unit = {},
    val onDismissTopDropdown: () -> Unit = {},
    val onQuickExport: (ExportFormat, Boolean, Boolean) -> Unit = { _, _, _ -> },
    val onToggleQuickColors: () -> Unit = {},
    val onToggleValueRamp: () -> Unit = {},
    val onUpdateSliderRailOffsetY: (Float) -> Unit = {},
    val onToggleSizeNotch: (Float) -> Unit = {},
    val onToggleOpacityNotch: (Float) -> Unit = {},
    val onNotchSnapHaptic: () -> Unit = {},
    val onToggleFavoriteBrush: (String) -> Unit = {},
    val onSelectPencilCaseSlot: (Int) -> Unit = {},
    val onAssignCurrentToPencilCaseSlot: (Int) -> Unit = {},
    val onSwapPencilCasePrevious: () -> Unit = {},
    val onTogglePencilCaseCollapsed: () -> Unit = {},
    val onMoveSingleTouchCard: (Float, Float) -> Unit = { _, _ -> },
    val onToggleSingleTouchCollapsed: () -> Unit = {},
    val onToggleSingleTouchPanMode: () -> Unit = {},
    // Real-Time Watercolor Physics Callbacks
    val onToggleWatercolorFlowPaused: () -> Unit = {},
    val onSelectClearWater: () -> Unit = {},
    // Dec 28 v0.6 Color Studio, Floating Tool Dynamics & UI Scale Callbacks
    val onDeletePalette: (String) -> Unit = {},
    val onUpdateMultiColor: (Boolean, Int, List<Int>) -> Unit = { _, _, _ -> },
    val onToggleSavedSwatch: (Int) -> Unit = {},
    val onToggleColorCardsView: () -> Unit = {},
    val onToggleToolDynamicsPopover: () -> Unit = {},
    val onUpdateBrushExtraDynamics: (Int, Int, Float, Boolean) -> Unit = { _, _, _, _ -> },
    val onSaveCustomBrushPreset: (String, BrushTuningState) -> Unit = { _, _ -> },
    val onSetUiScale: (UiScaleMode, Float) -> Unit = { _, _ -> },
    // Phase 2 Parity Callbacks
    val onToggleWetStripCollapsed: () -> Unit = {},
    val onSelectHarmonyKind: (String) -> Unit = {},
    val onSelectBrushVariant: (BrushVariantPreset) -> Unit = {},
    val onSelectImportedAbrBrush: (ImportedAbrBrush) -> Unit = {},
    val onImportPendingWatchFiles: () -> Unit = {},
    val onDismissWatchPrompt: () -> Unit = {},
    val onScanWatchFolder: () -> Unit = {},
    val onRasterizeVectorInk: () -> Unit = {},
    val onExportVectorSvg: () -> Unit = {},
    // Intuitive Webapp Interaction Parity Callbacks
    val onToggleFullscreenUi: () -> Unit = {},
    val onSampleColorAtScreen: (Float, Float) -> Unit = { _, _ -> },
    val onCommitSampleColorAtScreen: (Float, Float) -> Unit = { _, _ -> },
    val onColorDropAtScreen: (Float, Float) -> Unit = { _, _ -> },
    val onBeginColorDropPreview: (Float, Float, Float) -> Unit = { _, _, _ -> },
    val onUpdateColorDropThreshold: (Float) -> Unit = {},
    val onCommitColorDropPreview: (Float) -> Unit = {},
    val onCancelColorDropPreview: () -> Unit = {},
    val onBeginAdjustmentPreview: () -> Unit = {},
    val onPreviewHsb: (Float, Float, Float) -> Unit = { _, _, _ -> },
    val onPreviewCurves: (Float, Float, Float) -> Unit = { _, _, _ -> },
    val onPreviewEffect: (Int, Float, Float, Float, Float, Int) -> Unit = { _, _, _, _, _, _ -> },
    val onSetAdjustmentCompareOriginal: (Boolean) -> Unit = {},
    val onCommitAdjustmentPreview: (String) -> Unit = {},
    val onCancelAdjustmentPreview: () -> Unit = {},
    val onToggleAltBrushSize: (Int) -> Unit = {},
    val onClearActiveLayerConfirmed: () -> Unit = {},
    val onToggleFadeWhileDrawing: () -> Unit = {},
    val onToggleBrushOutline: () -> Unit = {},
    val onSetSideExtrasAction: (SideExtrasAction) -> Unit = {},
    val onSetPaperDisplayTint: (PaperDisplayTint) -> Unit = {},
    // Online Reference Trace & Draw Together Upgrades
    val onSendPoseToTrace: (android.graphics.Bitmap, Boolean, Boolean, Int, String, String) -> Unit = { _, _, _, _, _, _ -> },
    val onStampReferenceToLayer: (android.graphics.Bitmap, String) -> Unit = { _, _ -> },
    val onCollabUpdateOptions: (CollabRoomState) -> Unit = {},
    val onCollabSendPing: () -> Unit = {},
    val onCollabClearChat: () -> Unit = {},
)


@Composable
fun StudioOverlay(
    state: StudioUiState,
    // Undo / Redo / History / View
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onFitCanvas: () -> Unit,
    onToggleViewFlipX: () -> Unit,
    onToggleTheme: () -> Unit,
    onToggleRulers: () -> Unit,
    onToggleSliders: () -> Unit,
    onToggleDockCollapsed: () -> Unit,
    onToggleLockRotation: () -> Unit,
    onToggleLockZoom: () -> Unit,
    onToggleFingerBlends: () -> Unit,
    onToggleValueCheckBW: () -> Unit,
    // Tool & Dock
    onSelectToolMode: (ToolMode) -> Unit,
    onSelectDockSlot: (Int) -> Unit,
    onSelectBrushFromLibrary: (String) -> Unit,
    onUpdateBrush: (BrushTuningState) -> Unit,
    onResetBrushDefaults: () -> Unit,
    onSetStabilizer: (Float) -> Unit,
    onSetPressureGamma: (Float) -> Unit,
    onImportAbr: () -> Unit,
    // Color Studio
    onSelectColorTab: (ColorTab) -> Unit,
    onPickColor: (Int) -> Unit,
    onMixPigmentKM: (Int, Int, Float) -> Int,
    onSavePalette: (SavedPalette) -> Unit,
    onUpdateDishColor: (Int) -> Unit,
    onToggleColorPopover: () -> Unit,
    // Fill / Shape / Liquify / Selection / Transform
    onSetFillTolerance: (Float) -> Unit,
    onUpdatePrecisionShape: (PrecisionShapeState) -> Unit,
    onSetLiquify: (mode: Int, radius: Float, strength: Float) -> Unit,
    onInvertSelection: () -> Unit,
    onClearSelection: () -> Unit,
    onDeleteSelection: () -> Unit,
    onFillSelection: () -> Unit,
    onApplyTransform: (tx: Float, ty: Float, sx: Float, sy: Float, rotDeg: Float) -> Unit,
    onUpdateTransformDraft: (TransformDraftState) -> Unit,
    // Layers
    onToggleRightDrawer: () -> Unit,
    onSelectDrawerTab: (DrawerTab) -> Unit,
    onSetActiveLayer: (Int) -> Unit,
    onCreateLayer: () -> Unit,
    onDuplicateLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onClearLayer: (Int) -> Unit,
    onMergeLayerDown: (Int) -> Unit,
    onMergeVisibleLayers: () -> Unit,
    onFlattenAllLayers: () -> Unit,
    onReorderLayer: (from: Int, to: Int) -> Unit,
    onSetLayerVisible: (Int, Boolean) -> Unit,
    onSetLayerOpacity: (Int, Float) -> Unit,
    onSetLayerBlendMode: (Int, Int) -> Unit,
    onSetLayerAlphaLock: (Int, Boolean) -> Unit,
    onSetLayerClipped: (Int, Boolean) -> Unit,
    onFlipLayerHorizontal: (Int) -> Unit,
    onFlipLayerVertical: (Int) -> Unit,
    // Paper / Canvas / Guides / Effects
    onSetPaperPreset: (Int) -> Unit,
    onSetPaperStrength: (Float) -> Unit,
    onSetBackground: (Int, Boolean) -> Unit,
    onSetSymmetryMode: (Int) -> Unit,
    onSetPerspectiveGuide: (Int, Float) -> Unit,
    onResizeCanvas: (Int, Int) -> Unit,
    onUpscaleCanvas2x: () -> Unit,
    onApplyEffect: (kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int) -> Unit,
    // Modals & Workspace
    onSetModal: (ActiveModal) -> Unit,
    onSetArtistMode: (ArtistMode) -> Unit,
    onToggleCleanMode: () -> Unit,
    onSaveProject: (String) -> Unit,
    onOpenProject: (ProjectEntry) -> Unit,
    onDeleteProject: (ProjectEntry) -> Unit,
    onNewProject: (CanvasPresetInfo) -> Unit,
    // Animation Assist
    onToggleAnimAssist: () -> Unit,
    onSelectAnimFrame: (Int) -> Unit,
    onAddAnimFrame: () -> Unit,
    onDuplicateAnimFrame: () -> Unit,
    onDeleteAnimFrame: () -> Unit,
    onToggleAnimPlay: () -> Unit,
    onSetAnimFps: (Int) -> Unit,
    onSetAnimOnionSkin: (Float) -> Unit,
    // Reference Image
    onPickReference: () -> Unit,
    onUpdateReference: (ReferenceState) -> Unit,
    // Export
    onExport: (ExportFormat, Boolean) -> Unit,
    // C++20 Pro Studio Extensions
    onCopySelection: () -> Unit,
    onCutSelection: () -> Unit,
    onPasteClipboard: () -> Unit,
    onApplyLevels: (blackPt: Float, gamma: Float, whitePt: Float, outB: Float, outW: Float) -> Unit,
    onApplyHsl: (hueDeg: Float, sat: Float, light: Float) -> Unit,
    onApplyColorBalance: (cr: Float, mg: Float, yb: Float) -> Unit,
    onApplyCurvesPreset: (presetId: Int) -> Unit,
    onWetPaperAll: () -> Unit,
    onDryPaperAll: () -> Unit,
    onApplyWatercolorBloom: () -> Unit,
    onApplyPerspectiveWarp: (topInset: Float, bottomInset: Float, leftTilt: Float) -> Unit,
    onStampText: (text: String, sizePx: Float, bold: Boolean, italic: Boolean, outline: Boolean, newLayer: Boolean, colorArgb: Int) -> Unit,
    onToggleVectorInk: () -> Unit,
    onToggleQuickShape: () -> Unit,
    onRasterizeVectors: () -> Unit,
    onClearVectors: () -> Unit,
    onExportSvg: () -> Unit,
    onImportPsd: () -> Unit,
    // Splash & Studio Extras
    onSplashFinished: () -> Unit,
    onReplaySplash: () -> Unit,
    onResetRotation: () -> Unit,
    onSetProportionGrid: (ProportionGridMode) -> Unit,
    onToggleHaptics: () -> Unit,
    onScanBrushFolder: () -> Unit,
    onUpdateSPenCurve: (p1x: Float, p1y: Float, p2x: Float, p2y: Float, presetName: String, gamma: Float) -> Unit,
    onTogglePoseTimer: () -> Unit,
    onPoseTimerTogglePause: () -> Unit,
    onPoseTimerReset: () -> Unit,
    onPoseTimerSetDuration: (Int) -> Unit,
    onPoseTimerStop: () -> Unit,
    // Updates & Feedback
    onCheckUpdatesNow: () -> Unit,
    onSaveGithubRepo: (String) -> Unit,
    onDownloadUpdate: (AppUpdateInfo) -> Unit,
    onOpenReleasePage: (String) -> Unit,
    onDismissUpdateBanner: () -> Unit,
    onCaptureCanvasForFeedback: () -> Unit,
    onSendFeedbackEmail: (LocalFeedbackEntry) -> Unit,
    onSendFeedbackGithub: (LocalFeedbackEntry) -> Unit,
    onSaveFeedbackOnly: (LocalFeedbackEntry) -> Unit,
    onDeleteFeedbackEntry: (String) -> Unit,
    ext: StudioExtendedCallbacks = StudioExtendedCallbacks(),
) {
    val palette = StudioPalette.of(state.themeMode)
    val profile = remember(state.artistMode, state.cleanMode) {
        StudioCatalog.getModeProfile(state.artistMode, state.cleanMode)
    }
    var draggingSlider by remember { mutableStateOf<String?>(null) }
    var lastTouchedSlider by remember { mutableStateOf<String?>(null) }
    var fineSliderActive by remember { mutableStateOf(false) }

    // Linger the slider readout + pin-notch pill briefly after releasing so user can tap "+ Pin"
    LaunchedEffect(draggingSlider, lastTouchedSlider) {
        if (draggingSlider == null && lastTouchedSlider != null) {
            kotlinx.coroutines.delay(2200L)
            lastTouchedSlider = null
        }
    }


    val baseDensity = LocalDensity.current
    val cfg = LocalConfiguration.current
    val autoScale = remember(cfg.smallestScreenWidthDp) {
        when {
            cfg.smallestScreenWidthDp >= 840 -> 1.05f
            cfg.smallestScreenWidthDp < 380 -> 0.90f
            else -> 1.0f
        }
    }
    val effectiveUiScale = remember(state.uiScaleMode, state.uiScaleFactor, autoScale) {
        val raw = if (state.uiScaleMode == UiScaleMode.AUTO) autoScale else state.uiScaleFactor
        raw.coerceIn(0.80f, 1.25f)
    }
    val scaledDensity = remember(baseDensity, effectiveUiScale) {
        Density(
            density = baseDensity.density * effectiveUiScale,
            fontScale = baseDensity.fontScale * effectiveUiScale,
        )
    }

    val overlayScope = rememberCoroutineScope()
    var colorDropDragScreenPos by remember { mutableStateOf<Offset?>(null) }
    var colorDropSeedScreenPos by remember { mutableStateOf<Offset?>(null) }
    var colorDropThresholdActive by remember { mutableStateOf(false) }
    var colorDropLiveThreshold by remember { mutableStateOf(state.fillTolerance) }
    val chromeFadeAlpha by animateFloatAsState(
        targetValue = if (
            state.fadeWhileDrawing &&
            state.isActivelyDrawing &&
            state.activeModal == ActiveModal.NONE &&
            !state.showColorPopover &&
            !state.showToolDynamicsPopover &&
            !state.showRightDrawer &&
            !state.showTopMenuDrop
        ) 0.14f else 1f,
        animationSpec = tween(durationMillis = if (state.isActivelyDrawing) 180 else 150),
        label = "chromeFadeWhileDraw",
    )

    CompositionLocalProvider(LocalDensity provides scaledDensity) {
    Box(modifier = Modifier.fillMaxSize()) {
        // Optional Display-Only Paper Tint Wash (zero touch interception)
        if (state.paperDisplayTint != PaperDisplayTint.WHITE) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(state.paperDisplayTint.overlayArgb)),
            )
        }

        // Optional Reference Image Trace overlay
        if (state.reference.visible && state.reference.traceMode) {
            ReferenceWindowOverlay(
                ref = state.reference,
                palette = palette,
                onMove = { _, _ -> },
                onUpdateOpacity = { onUpdateReference(state.reference.copy(opacity = it)) },
                onToggleFlip = { onUpdateReference(state.reference.copy(flipX = !state.reference.flipX)) },
                onToggleGrayscale = { onUpdateReference(state.reference.copy(grayscale = !state.reference.grayscale)) },
                onToggleTrace = { onUpdateReference(state.reference.copy(traceMode = !state.reference.traceMode)) },
                onClose = { onUpdateReference(state.reference.copy(visible = false)) },
                onUpdateRef = onUpdateReference,
                onOpenOnline = { onSetModal(ActiveModal.ONLINE_POSES) },
                onStampToLayer = {
                    val bmp = state.reference.bitmap
                    if (bmp != null && !bmp.isRecycled) {
                        ext.onStampReferenceToLayer(bmp, state.reference.title)
                    }
                },
            )
        }

        // Non-blocking Composition / Proportion Grid Overlay
        ProportionGridOverlay(
            mode = state.proportionGrid,
            isDark = palette.isDark,
        )

        // Optional Edge Rulers
        if (state.showRulers) {
            EdgeRulersOverlay(palette)
        }

        // Interactive Perspective Handles (VP1/VP2/VP3 & Horizon)
        InteractivePerspectiveOverlay(
            mode = state.perspectiveMode,
            horizonY = state.perspectiveHorizonY,
            vp1x = state.perspectiveVp1X,
            vp1y = state.perspectiveVp1Y,
            vp2x = state.perspectiveVp2X,
            vp2y = state.perspectiveVp2Y,
            vp3x = state.perspectiveVp3X,
            vp3y = state.perspectiveVp3Y,
            palette = palette,
            onUpdate = ext.onUpdatePerspectivePoints,
        )

        // Interactive Precision Drafting Tools (Ruler, Protractor Arc, Compass, French Curve)
        PrecisionDraftingOverlay(
            state = state.precisionDrafting,
            palette = palette,
            onChange = ext.onUpdatePrecisionDrafting,
            onClose = { ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = PrecisionDraftingMode.OFF)) },
        )

        // Interactive On-Canvas Transform & 4-Corner Free Distort Overlay
        if (state.toolMode == ToolMode.TRANSFORM) {
            InteractiveTransformOverlay(
                draft = state.transformDraft,
                canvasW = state.snapshot.canvasWidth,
                canvasH = state.snapshot.canvasHeight,
                palette = palette,
                onChange = onUpdateTransformDraft,
                onApply = ext.onCommitInteractiveTransform,
                onCancel = ext.onCancelInteractiveTransform,
            )
        }

        // Animated Selection Marching Ants & Live Lasso Path Overlay
        if ((state.hasSelection || state.selectionDragging) && state.selectionOutlineKind != 0) {
            SelectionMarchingAntsOverlay(
                kind = state.selectionOutlineKind,
                canvasPts = state.selectionOutlineCanvasPts,
                inverted = state.selectionInverted,
                isDragging = state.selectionDragging,
                canvasW = state.snapshot.canvasWidth,
                canvasH = state.snapshot.canvasHeight,
                viewportW = state.viewportW,
                viewportH = state.viewportH,
                viewZoom = state.viewZoom,
                viewPanX = state.viewPanX,
                viewPanY = state.viewPanY,
                canvasRotationDeg = state.canvasRotationDeg,
                viewFlipX = state.viewFlipX,
                palette = palette,
            )
        }

        // Interactive On-Canvas Live Text Overlay
        InteractiveTextOverlay(
            draft = state.textDraft,
            colorArgb = state.colorArgb,
            palette = palette,
            onChange = ext.onUpdateTextDraft,
            onStamp = ext.onStampInteractiveText,
            onCancel = { ext.onUpdateTextDraft(state.textDraft.copy(active = false)) },
        )

        // Live Liquify Brush Ring
        LiquifyBrushRingOverlay(
            active = state.toolMode == ToolMode.LIQUIFY && state.liquifyCursorActive,
            x = state.liquifyCursorX,
            y = state.liquifyCursorY,
            radiusPx = state.liquifyRadius * state.viewZoom,
            mode = state.liquifyMode,
            palette = palette,
        )

        // Dynamic S Pen Hover Reticle (nib roundness, angle, azimuth, tilt elongation & barrel badge)
        HoverCursorOverlay(
            active = state.hoverActive && state.brushOutlineEnabled,
            x = state.hoverX,
            y = state.hoverY,
            brushSizePx = state.activeBrush.size,
            zoom = state.viewZoom,
            barrelHeld = state.sPenBarrelHeld,
            barrelAction = state.sPenBarrelAction,
            palette = palette,
            tilt = state.hoverTilt,
            azimuthRad = state.hoverAzimuth,
            roundness = state.activeBrush.roundness,
            nibAngleDeg = state.activeBrush.angleDeg,
            brushId = state.activeBrush.brushId,
            toolMode = state.toolMode,
        )

        // Hold-at-End QuickShape Snapped Indicator Pill
        AnimatedVisibility(
            visible = state.quickShapeSnappedBadge != null,
            enter = fadeIn(tween(150)) + scaleIn(tween(170), initialScale = 0.88f),
            exit = fadeOut(tween(220)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .padding(top = 60.dp),
        ) {
            Row(
                modifier = Modifier
                    .shadow(10.dp, RoundedCornerShape(16.dp))
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.panelStrong.copy(alpha = 0.94f))
                    .border(1.dp, palette.accent.copy(alpha = 0.55f), RoundedCornerShape(16.dp))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(palette.accent),
                )
                Text(
                    text = state.quickShapeSnappedBadge ?: "",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                )
            }
        }

        // Finger Offset Crosshair Reticle
        FingerOffsetOverlay(
            active = state.fingerTouchActive,
            touchX = state.fingerTouchX,
            touchY = state.fingerTouchY,
            offset = state.fingerOffset,
            palette = palette,
        )

        // Live Multiplayer Peer Cursors & Attention Ping Beacon
        CollabPeerCursorsOverlay(
            participants = state.collabRoom.participants,
            canvasW = state.snapshot.canvasWidth,
            canvasH = state.snapshot.canvasHeight,
            viewportW = state.viewportW,
            viewportH = state.viewportH,
            showCursors = state.collabRoom.showRemoteCursors,
            activePing = state.collabRoom.activePing,
        )

        // Compact Non-Blocking Draw Together Status Pill (Connected / Connecting / Reconnecting)
        AnimatedVisibility(
            visible = state.collabRoom.session.isActive && !state.fullscreenUiHidden && !state.cleanMode && state.activeModal == ActiveModal.NONE,
            enter = fadeIn(tween(220)) + slideInVertically(tween(220)) { -it / 2 },
            exit = fadeOut(tween(180)) + slideOutVertically(tween(180)) { -it / 2 },
            modifier = Modifier
                .align(Alignment.TopCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .padding(top = if (state.reference.visible && state.reference.traceMode) 118.dp else 60.dp),
        ) {
            DrawTogetherStatusPill(
                state = state.collabRoom,
                palette = palette,
                onOpenSheet = { onSetModal(ActiveModal.COLLAB_ROOM) },
                onToggleBroadcast = {
                    ext.onCollabUpdateOptions(
                        state.collabRoom.copy(broadcastMyStrokes = !state.collabRoom.broadcastMyStrokes),
                    )
                },
                onPingCanvas = ext.onCollabSendPing,
                modifier = Modifier,
            )
        }

        // Floating Video Inspiration Window
        VideoInspirationWindow(
            state = state.videoInspiration,
            palette = palette,
            onChange = ext.onUpdateVideoWindow,
            onPickLocalVideo = ext.onPickLocalVideo,
            onClose = { ext.onUpdateVideoWindow(state.videoInspiration.copy(visible = false)) },
        )

        // --- FULLSCREEN DISTRACTION-FREE RESTORE PILL (4-finger tap or QuickMenu Hide UI) ---
        AnimatedVisibility(
            visible = state.fullscreenUiHidden,
            enter = fadeIn(tween(180)) + slideInVertically(tween(180)) { -it / 2 },
            exit = fadeOut(tween(140)) + slideOutVertically(tween(140)) { -it / 2 },
            modifier = Modifier
                .align(Alignment.TopCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .padding(top = 12.dp),
        ) {
            Row(
                modifier = Modifier
                    .shadow(8.dp, RoundedCornerShape(18.dp))
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.panelStrong.copy(alpha = 0.88f))
                    .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                    .clickable(onClick = ext.onToggleFullscreenUi)
                    .padding(horizontal = 14.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(palette.accent),
                )
                Text(
                    text = "Exit Fullscreen",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                )
            }
        }

        // --- PULLABLE & RETRACTABLE TOP EDGE BAR + FLOATING ••• DROPDOWN ---
        var topBarDragOffsetPx by remember { mutableFloatStateOf(0f) }
        LaunchedEffect(state.topBarCollapsed, state.fullscreenUiHidden) {
            topBarDragOffsetPx = 0f
        }
        val animatedTopBarDragPx by animateFloatAsState(
            targetValue = topBarDragOffsetPx,
            animationSpec = spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = if (topBarDragOffsetPx != 0f) Spring.StiffnessHigh else Spring.StiffnessMediumLow,
            ),
            label = "topBarDragOffset",
        )
        val topBarDragAlpha = (1f - ((-animatedTopBarDragPx) / (68f * LocalDensity.current.density)).coerceIn(0f, 0.45f))

        AnimatedVisibility(
            visible = !state.fullscreenUiHidden && state.topBarCollapsed,
            enter = slideInVertically(
                animationSpec = spring(dampingRatio = 0.82f, stiffness = 480f),
            ) { -it } + fadeIn(tween(150)),
            exit = slideOutVertically(animationSpec = tween(120)) { -it } + fadeOut(tween(110)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .graphicsLayer { alpha = chromeFadeAlpha },
        ) {
            CollapsedTopBarPill(
                palette = palette,
                onExpand = ext.onToggleTopBarCollapsed,
                modifier = Modifier,
            )
        }

        AnimatedVisibility(
            visible = !state.fullscreenUiHidden && !state.topBarCollapsed,
            enter = slideInVertically(
                animationSpec = spring(dampingRatio = 0.82f, stiffness = 460f),
            ) { -it } + fadeIn(tween(160)),
            exit = slideOutVertically(animationSpec = tween(140)) { -it } + fadeOut(tween(120)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .graphicsLayer {
                    alpha = chromeFadeAlpha * topBarDragAlpha
                    translationY = animatedTopBarDragPx
                },
        ) {
            val topGuidesActive = state.snapshot.symmetryMode != NativeEngineBridge.SYMMETRY_OFF ||
                state.perspectiveMode != NativeEngineBridge.PERSPECTIVE_OFF ||
                state.showRulers ||
                state.proportionGrid != ProportionGridMode.OFF ||
                state.precisionDrafting.mode != PrecisionDraftingMode.OFF

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(start = 12.dp, end = 12.dp, top = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    // Left: Hold-to-repeat Undo + Redo bare crisp icons + inline rotation reset chip
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        HoldRepeatIconButton(
                            enabled = state.snapshot.undoCount > 0,
                            onStep = onUndo,
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape),
                        ) {
                            UndoRedoGlyph(
                                isRedo = false,
                                color = if (state.snapshot.undoCount > 0) palette.textPrimary else palette.textPrimary.copy(alpha = 0.28f),
                            )
                        }
                        HoldRepeatIconButton(
                            enabled = state.snapshot.redoCount > 0,
                            onStep = onRedo,
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape),
                        ) {
                            UndoRedoGlyph(
                                isRedo = true,
                                color = if (state.snapshot.redoCount > 0) palette.textPrimary else palette.textPrimary.copy(alpha = 0.28f),
                            )
                        }
                        val rotDegInt = state.canvasRotationDeg.roundToInt()
                        var rotationRecentlyActive by remember { mutableStateOf(false) }
                        LaunchedEffect(rotDegInt) {
                            if (rotDegInt != 0) {
                                rotationRecentlyActive = true
                                kotlinx.coroutines.delay(1800L)
                                rotationRecentlyActive = false
                            } else {
                                rotationRecentlyActive = false
                            }
                        }
                        AnimatedVisibility(
                            visible = rotDegInt != 0 && (rotationRecentlyActive || !state.isActivelyDrawing),
                            enter = fadeIn(tween(120)) + scaleIn(initialScale = 0.9f, animationSpec = tween(120)),
                            exit = fadeOut(tween(160)) + scaleOut(targetScale = 0.92f, animationSpec = tween(140)),
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(
                                        if (rotationRecentlyActive) palette.accent.copy(alpha = 0.14f)
                                        else Color.Transparent
                                    )
                                    .clickable(onClick = onResetRotation)
                                    .padding(horizontal = 6.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    text = "↺ ${rotDegInt}°",
                                    fontSize = 11.5.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (rotationRecentlyActive) {
                                        palette.accent
                                    } else {
                                        palette.textPrimary.copy(alpha = 0.62f)
                                    },
                                )
                            }
                        }
                    }

                    // Center: Drawn 3-dot ••• menu (switches to coral X circle when Top Dropdown or Actions is open)
                    val centerOpen = state.showTopMenuDrop || state.activeModal == ActiveModal.ACTIONS
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .then(
                                if (centerOpen) {
                                    Modifier
                                        .shadow(6.dp, CircleShape)
                                        .clip(CircleShape)
                                        .background(palette.accent)
                                } else {
                                    Modifier.clip(CircleShape)
                                }
                            )
                            .clickable(
                                onClick = {
                                    if (state.activeModal == ActiveModal.ACTIONS) {
                                        onSetModal(ActiveModal.NONE)
                                    } else {
                                        ext.onToggleTopDropdown()
                                    }
                                },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (centerOpen) {
                            CloseGlyph(Color.White, Modifier.size(16.dp))
                        } else {
                            MoreDotsGlyph(palette.textPrimary)
                        }
                        if (!centerOpen && (state.availableUpdate != null || topGuidesActive || state.collabRoom.session.isActive)) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .offset(x = (-6).dp, y = 7.dp)
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(
                                        when {
                                            state.collabRoom.session.isConnected -> Color(0xFF10B981)
                                            state.collabRoom.session.isReconnecting -> Color(0xFFF59E0B)
                                            state.collabRoom.session.isActive -> Color(0xFF38BDF8)
                                            topGuidesActive -> if (palette.isDark) Color(0xFFF5F6F8) else Color(0xFF141418)
                                            else -> palette.accent
                                        }
                                    )
                                    .border(1.2.dp, palette.panelStrong, CircleShape),
                            )
                        }
                    }

                    // Right: Hide UI + Gallery (2x2 grid) + Layers (stack with ringed count badge)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .clickable(onClick = ext.onToggleFullscreenUi),
                            contentAlignment = Alignment.Center,
                        ) {
                            EyeHideGlyph(
                                color = palette.textPrimary,
                                hidden = false,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .clickable(onClick = { onSetModal(ActiveModal.GALLERY) }),
                            contentAlignment = Alignment.Center,
                        ) {
                            GridGlyph(palette.textPrimary)
                        }
                        Box(
                            modifier = Modifier
                                .size(42.dp)
                                .then(
                                    if (state.showRightDrawer) {
                                        Modifier
                                            .shadow(6.dp, CircleShape)
                                            .clip(CircleShape)
                                            .background(palette.panelStrong)
                                            .border(1.8.dp, palette.accent.copy(alpha = 0.72f), CircleShape)
                                    } else {
                                        Modifier.clip(CircleShape)
                                    }
                                )
                                .clickable(onClick = onToggleRightDrawer),
                            contentAlignment = Alignment.Center,
                        ) {
                            LayersGlyph(palette.textPrimary)
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .offset(x = (-1).dp, y = 2.dp)
                                    .size(18.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (state.showRightDrawer) palette.accent
                                        else if (palette.isDark) Color(0xFFF5F6F8) else Color(0xFF141418)
                                    )
                                    .border(1.5.dp, palette.panelStrong, CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "${state.layers.size}",
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (state.showRightDrawer) Color.White else if (palette.isDark) Color(0xFF141418) else Color.White,
                                )
                            }
                        }
                    }
                }

                // Dedicated non-overlapping centered drag-up / tap handle to retract the toolbar head
                if (!state.showTopMenuDrop) {
                    TopBarRetractHandle(
                        palette = palette,
                        onRetract = {
                            if (state.showTopMenuDrop) ext.onDismissTopDropdown()
                            ext.onToggleTopBarCollapsed()
                        },
                        onDragOffsetChange = { offsetPx -> topBarDragOffsetPx = offsetPx },
                        modifier = Modifier.padding(top = 1.dp),
                    )
                }
            }
        }

        // --- FLOATING CENTER ••• DROPDOWN CARD + TAP-OUTSIDE SCRIM ---
        if (state.showTopMenuDrop && !state.topBarCollapsed) {
            StudioDismissScrim(
                onDismiss = ext.onDismissTopDropdown,
                modifier = Modifier.fillMaxSize(),
            )
        }
        AnimatedVisibility(
            visible = state.showTopMenuDrop && !state.topBarCollapsed,
            enter = scaleIn(
                initialScale = 0.94f,
                animationSpec = spring(dampingRatio = 0.82f, stiffness = 500f),
            ) + fadeIn(tween(150)),
            exit = scaleOut(
                targetScale = 0.95f,
                animationSpec = tween(120),
            ) + fadeOut(tween(120)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .padding(top = 68.dp),
        ) {
            TopCenterDropdownCard(
                state = state,
                palette = palette,
                onOpenGuides = { onSetModal(ActiveModal.GUIDES) },
                onQuickExport = ext.onQuickExport,
                onPaste = onPasteClipboard,
                onOpenSettings = { onSetModal(ActiveModal.ACTIONS) },
                onOpenModal = onSetModal,
                onSelectToolMode = onSelectToolMode,
                onTogglePrecisionDrafting = {
                    val next = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) PrecisionDraftingMode.RULER else PrecisionDraftingMode.OFF
                    ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = next))
                },
                onOpenInteractiveText = { ext.onUpdateTextDraft(state.textDraft.copy(active = true)) },
                onToggleVideoWindow = { ext.onUpdateVideoWindow(state.videoInspiration.copy(visible = !state.videoInspiration.visible)) },
                onTogglePoseTimer = onTogglePoseTimer,
                onCollapseTopBar = ext.onToggleTopBarCollapsed,
                onDismiss = ext.onDismissTopDropdown,
            )
        }

        // --- FLOATING POSE STUDY COUNTDOWN BAR ---
        if (state.poseTimerActive) {
            PoseTimerFloatingBar(
                state = state,
                palette = palette,
                onTogglePause = onPoseTimerTogglePause,
                onReset = onPoseTimerReset,
                onSelectDuration = onPoseTimerSetDuration,
                onStop = onPoseTimerStop,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = if (state.toolMode != ToolMode.BRUSH || state.hasSelection) 126.dp else 68.dp),
            )
        }

        // --- CONTEXTUAL SUB-BAR (only when non-brush tool or selection is active) ---
        if (state.toolMode != ToolMode.BRUSH || state.hasSelection) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = 68.dp, start = 58.dp, end = 16.dp),
            ) {
                ContextToolSubBar(
                    state = state,
                    palette = palette,
                    onSelectToolMode = onSelectToolMode,
                    onSetFillTolerance = onSetFillTolerance,
                    onUpdatePrecisionShape = onUpdatePrecisionShape,
                    onSetLiquify = onSetLiquify,
                    onInvertSelection = onInvertSelection,
                    onClearSelection = onClearSelection,
                    onDeleteSelection = onDeleteSelection,
                    onFillSelection = onFillSelection,
                    onCopySelection = onCopySelection,
                    onCutSelection = onCutSelection,
                    onPasteClipboard = onPasteClipboard,
                    onApplyTransform = onApplyTransform,
                    onFlipLayerHorizontal = { onFlipLayerHorizontal(state.snapshot.activeLayerId) },
                    onFlipLayerVertical = { onFlipLayerVertical(state.snapshot.activeLayerId) },
                )
            }
        }

        // --- COLLAPSIBLE VERTICAL SLIDER RAIL WITH PERCEPTUAL CURVE, MAGNETIC NOTCHES, FINE MODE & Y-OFFSET GRIP ---
        val railRight = state.layoutConfig.railOnRight
        val latestRailOffsetY by rememberUpdatedState(state.sliderRailOffsetYDp)
        val latestShowSliders by rememberUpdatedState(state.showSliders)
        val latestSideAction by rememberUpdatedState(state.sideExtrasAction)
        val latestToolMode by rememberUpdatedState(state.toolMode)
        val latestHasClipboard by rememberUpdatedState(state.hasClipboard)
        if (!state.fullscreenUiHidden) {
        Column(
            modifier = Modifier
                .align(if (railRight) Alignment.CenterEnd else Alignment.CenterStart)
                .graphicsLayer { alpha = chromeFadeAlpha }
                .offset(y = state.sliderRailOffsetYDp.dp)
                .padding(start = if (railRight) 0.dp else 8.dp, end = if (railRight) 8.dp else 0.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Circular collapse/expand chevron: unified single gesture — tap OR flick outward to tuck, drag vertically to slide rail
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .shadow(8.dp, CircleShape)
                    .clip(CircleShape)
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, CircleShape)
                    .pointerInput(railRight) {
                        val outwardThreshold = 22.dp.toPx()
                        val tapSlop = 7.dp.toPx()
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            down.consume()
                            val startPos = down.position
                            var prevPos = startPos
                            var moved = false
                            var flickHandled = false
                            while (true) {
                                val ev = awaitPointerEvent()
                                val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                if (!ch.pressed) {
                                    ch.consume()
                                    break
                                }
                                val totalDx = ch.position.x - startPos.x
                                val totalDy = ch.position.y - startPos.y
                                val stepDy = ch.position.y - prevPos.y
                                prevPos = ch.position
                                if (kotlin.math.hypot(totalDx, totalDy) > tapSlop) {
                                    moved = true
                                }
                                if (moved && !flickHandled) {
                                    val flickedOutward = if (railRight) totalDx > outwardThreshold else totalDx < -outwardThreshold
                                    val flickedInward = if (railRight) totalDx < -outwardThreshold else totalDx > outwardThreshold
                                    if (kotlin.math.abs(totalDx) > kotlin.math.abs(totalDy) * 1.15f &&
                                        ((latestShowSliders && flickedOutward) || (!latestShowSliders && flickedInward))
                                    ) {
                                        flickHandled = true
                                        onToggleSliders()
                                    } else if (kotlin.math.abs(totalDy) >= kotlin.math.abs(totalDx)) {
                                        val deltaDp = stepDy / density
                                        ext.onUpdateSliderRailOffsetY((latestRailOffsetY + deltaDp).coerceIn(-130f, 110f))
                                    }
                                }
                                ch.consume()
                            }
                            if (!moved && !flickHandled) {
                                onToggleSliders()
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                ChevronGlyph(
                    direction = if (state.showSliders) (if (railRight) "right" else "left") else (if (railRight) "left" else "right"),
                    color = palette.textPrimary,
                    modifier = Modifier.size(14.dp),
                )
            }

            if (state.showSliders) {
                // Vertical Size Slider with Webapp Perceptual Logarithmic Curve + Magnetic Notches + Fine Mode
                val sizeNorm = perceptualSizeToSlider(state.activeBrush.size)
                val sizeNotchNorms = remember(state.savedSizeNotches) {
                    state.savedSizeNotches.map { perceptualSizeToSlider(it) }
                }
                ScreenshotSizeSlider(
                    value = sizeNorm,
                    notchNorms = sizeNotchNorms,
                    palette = palette,
                    onDragActive = { active ->
                        draggingSlider = if (active) "size" else null
                        if (active) lastTouchedSlider = "size" else fineSliderActive = false
                    },
                    onFineMode = { fine -> fineSliderActive = fine },
                    onNotchSnap = ext.onNotchSnapHaptic,
                    onDoubleTapNotch = { ext.onToggleSizeNotch(state.activeBrush.size) },
                    onChange = { onUpdateBrush(state.activeBrush.copy(size = perceptualSliderToSize(it))) },
                )

                // Side Extras button (hidden in Clean Mode; honors QuickMenu / Dropper / Copy-Paste setting; long-press = Brush Studio)
                if (!state.cleanMode) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .pointerInput(Unit) {
                                detectTapGestures(
                                    onTap = {
                                        when (latestSideAction) {
                                            SideExtrasAction.QUICK_MENU -> onSetModal(ActiveModal.QUICK_MENU)
                                            SideExtrasAction.EYEDROPPER -> onSelectToolMode(
                                                if (latestToolMode == ToolMode.EYEDROPPER) ToolMode.BRUSH else ToolMode.EYEDROPPER,
                                            )
                                            SideExtrasAction.COPY_PASTE -> {
                                                if (latestHasClipboard) onPasteClipboard() else onCopySelection()
                                            }
                                        }
                                    },
                                    onLongPress = { onSetModal(ActiveModal.BRUSH_STUDIO) },
                                )
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        SparkleGlyph(
                            if (latestSideAction == SideExtrasAction.EYEDROPPER && state.toolMode == ToolMode.EYEDROPPER) {
                                palette.accent
                            } else {
                                palette.textPrimary
                            },
                        )
                    }
                }

                // Draggable tactile reposition pill handle (slides rail smoothly up/down)
                Box(
                    modifier = Modifier
                        .size(width = 40.dp, height = 28.dp)
                        .pointerInput(Unit) {
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                down.consume()
                                var prevY = down.position.y
                                while (true) {
                                    val ev = awaitPointerEvent()
                                    val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                    if (!ch.pressed) {
                                        ch.consume()
                                        break
                                    }
                                    val deltaDp = (ch.position.y - prevY) / density
                                    prevY = ch.position.y
                                    ext.onUpdateSliderRailOffsetY((latestRailOffsetY + deltaDp).coerceIn(-130f, 110f))
                                    ch.consume()
                                }
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .width(22.dp)
                            .height(5.dp)
                            .clip(RoundedCornerShape(3.dp))
                            .background(palette.textSecondary.copy(alpha = 0.62f))
                            .border(0.75.dp, Color(0xAAFFFFFF), RoundedCornerShape(3.dp)),
                    )
                }

                // Vertical Opacity Slider with magnetic saved notches & horizontal drag-away fine precision
                val opNorm = ((state.activeBrush.opacity - 0.05f) / 0.95f).coerceIn(0f, 1f)
                val opNotchNorms = remember(state.savedOpacityNotches) {
                    state.savedOpacityNotches.map { ((it - 0.05f) / 0.95f).coerceIn(0f, 1f) }
                }
                ScreenshotOpacitySlider(
                    value = opNorm,
                    notchNorms = opNotchNorms,
                    palette = palette,
                    onDragActive = { active ->
                        draggingSlider = if (active) "opacity" else null
                        if (active) lastTouchedSlider = "opacity" else fineSliderActive = false
                    },
                    onFineMode = { fine -> fineSliderActive = fine },
                    onNotchSnap = ext.onNotchSnapHaptic,
                    onDoubleTapNotch = { ext.onToggleOpacityNotch(state.activeBrush.opacity) },
                    onChange = { onUpdateBrush(state.activeBrush.copy(opacity = 0.05f + it * 0.95f)) },
                )
            }
        }
        } // end !state.fullscreenUiHidden (slider rail)

        // Compact auto-fading Pin-Mark pill beside slider (ONLY appears briefly after releasing slider — no duplicate HUD while dragging!)
        val showPostReleasePin = !state.fullscreenUiHidden &&
            draggingSlider == null &&
            (lastTouchedSlider == "size" || lastTouchedSlider == "opacity")
        val pinIsSize = lastTouchedSlider == "size"
        AnimatedVisibility(
            visible = showPostReleasePin,
            enter = fadeIn(tween(150)) + scaleIn(initialScale = 0.94f, animationSpec = tween(150)),
            exit = fadeOut(tween(180)) + scaleOut(targetScale = 0.94f, animationSpec = tween(180)),
            modifier = Modifier
                .align(if (railRight) Alignment.CenterEnd else Alignment.CenterStart)
                .padding(start = if (railRight) 0.dp else 52.dp, end = if (railRight) 52.dp else 0.dp)
                .offset(y = (state.sliderRailOffsetYDp + if (pinIsSize) -66f else 94f).dp),
        ) {
            val nearExistingNotch = if (pinIsSize) {
                state.savedSizeNotches.any { kotlin.math.abs(it - state.activeBrush.size) <= 6f }
            } else {
                state.savedOpacityNotches.any { kotlin.math.abs(it - state.activeBrush.opacity) <= 0.04f }
            }
            Row(
                modifier = Modifier
                    .shadow(10.dp, RoundedCornerShape(12.dp))
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xEE141418))
                    .padding(horizontal = 9.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Text(
                    text = if (pinIsSize) {
                        if (state.activeBrush.size < 10f) "${"%.1f".format(state.activeBrush.size)} px"
                        else "${state.activeBrush.size.roundToInt()} px"
                    } else {
                        "${(state.activeBrush.opacity * 100).roundToInt()}%"
                    },
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.White,
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(if (nearExistingNotch) Color(0x38EF4444) else Color(0x38E85D3F))
                        .clickable {
                            if (pinIsSize) ext.onToggleSizeNotch(state.activeBrush.size)
                            else ext.onToggleOpacityNotch(state.activeBrush.opacity)
                        }
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = if (nearExistingNotch) "× Remove" else "+ Pin",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (nearExistingNotch) Color(0xFFFCA5A5) else Color(0xFFFFB4A2),
                    )
                }
            }
        }


        // --- LIVE CENTERED ON-CANVAS BRUSH RING PREVIEW WHILE DRAGGING SLIDER ---
        if (draggingSlider != null) {
            val previewDiameterDp = (state.activeBrush.size * 0.42f).coerceIn(18f, 118f).dp
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(previewDiameterDp)
                        .shadow(10.dp, CircleShape)
                        .clip(CircleShape)
                        .border(2.dp, Color.White, CircleShape)
                        .border(1.dp, Color(0x55141418), CircleShape),
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val cell = 6.dp.toPx()
                        var y = 0f
                        var row = 0
                        while (y < size.height) {
                            var x = 0f
                            var col = 0
                            while (x < size.width) {
                                drawRect(
                                    color = if ((row + col) % 2 == 0) Color(0xFFD5D9E0) else Color.White,
                                    topLeft = Offset(x, y),
                                    size = Size(cell, cell),
                                )
                                x += cell
                                col++
                            }
                            y += cell
                            row++
                        }
                        drawCircle(
                            color = Color(state.colorArgb).copy(alpha = state.activeBrush.opacity.coerceIn(0.05f, 1f)),
                            radius = size.minDimension / 2f,
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .shadow(8.dp, RoundedCornerShape(14.dp))
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color(0xE8141418))
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                ) {
                    Text(
                        text = if (draggingSlider == "size") {
                            val szLabel = if (state.activeBrush.size < 10f) "${"%.1f".format(state.activeBrush.size)} px"
                            else "${state.activeBrush.size.roundToInt()} px"
                            if (fineSliderActive) "Size · $szLabel · FINE" else "Size · $szLabel"
                        } else {
                            val opPct = "${(state.activeBrush.opacity * 100).roundToInt()}%"
                            if (fineSliderActive) "Opacity · $opPct · FINE" else "Opacity · $opPct"
                        },
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (fineSliderActive) Color(0xFFFCD34D) else Color.White,
                    )
                }
            }
        }

        // --- FLOATING DRAGGABLE REFERENCE WINDOW (Compare mode) ---
        if (state.reference.visible && !state.reference.traceMode) {
            ReferenceWindowOverlay(
                ref = state.reference,
                palette = palette,
                onMove = { dx, dy ->
                    onUpdateReference(
                        state.reference.copy(
                            offsetX = (state.reference.offsetX + dx).coerceAtLeast(0f),
                            offsetY = (state.reference.offsetY + dy).coerceAtLeast(52f),
                        )
                    )
                },
                onUpdateOpacity = { onUpdateReference(state.reference.copy(opacity = it)) },
                onToggleFlip = { onUpdateReference(state.reference.copy(flipX = !state.reference.flipX)) },
                onToggleGrayscale = { onUpdateReference(state.reference.copy(grayscale = !state.reference.grayscale)) },
                onToggleTrace = { onUpdateReference(state.reference.copy(traceMode = !state.reference.traceMode)) },
                onClose = { onUpdateReference(state.reference.copy(visible = false)) },
                onUpdateRef = onUpdateReference,
                onOpenOnline = { onSetModal(ActiveModal.ONLINE_POSES) },
                onStampToLayer = {
                    val bmp = state.reference.bitmap
                    if (bmp != null && !bmp.isRecycled) {
                        ext.onStampReferenceToLayer(bmp, state.reference.title)
                    }
                },
            )
        }

        // --- FLOATING DRAGGABLE SINGLE-TOUCH COMPANION CARD ---
        if (state.singleTouchCompanion) {
            SingleTouchCompanionBar(
                visible = true,
                panModeActive = state.singleTouchPanMode,
                collapsed = state.singleTouchCollapsed,
                offsetX = state.singleTouchOffsetX,
                offsetY = state.singleTouchOffsetY,
                zoom = state.viewZoom,
                rotationDeg = state.canvasRotationDeg,
                canUndo = state.snapshot.undoCount > 0,
                canRedo = state.snapshot.redoCount > 0,
                hasClipboard = state.hasClipboard,
                cleanMode = state.cleanMode,
                palette = palette,
                onMoveCard = ext.onMoveSingleTouchCard,
                onToggleCollapsed = ext.onToggleSingleTouchCollapsed,
                onTogglePanMode = ext.onToggleSingleTouchPanMode,
                onUndo = onUndo,
                onRedo = onRedo,
                onZoomFactor = ext.onZoomCanvasFactor,
                onRotateDeltaDeg = ext.onRotateCanvasDeltaDeg,
                onResetRotation = onResetRotation,
                onResetView = onFitCanvas,
                onEyedropper = { onSelectToolMode(if (state.toolMode == ToolMode.EYEDROPPER) ToolMode.BRUSH else ToolMode.EYEDROPPER) },
                onPaste = onPasteClipboard,
                onQuickMenu = { onSetModal(ActiveModal.QUICK_MENU) },
                onToggleCleanMode = onToggleCleanMode,
                onClose = ext.onToggleSingleTouchCompanion,
            )
        }

        // --- EDGE-HUGGING VERTICAL PENCIL CASE DOCK (44dp vertical pill matching web PencilCaseDock) ---
        if (state.layoutConfig.showPencilCase) {
            Box(
                modifier = Modifier
                    .align(if (railRight) Alignment.BottomEnd else Alignment.BottomStart)
                    .navigationBarsPadding()
                    .padding(
                        bottom = 86.dp,
                        start = if (railRight) 0.dp else (if (state.showSliders) 54.dp else 12.dp),
                        end = if (railRight) (if (state.showSliders) 54.dp else 12.dp) else 0.dp,
                    ),
            ) {
                PencilCaseDockDrawer(
                    activeBrushId = state.activeBrush.brushId,
                    slots = state.pencilCaseSlots,
                    prevBrushId = state.pencilCasePrevBrushId,
                    collapsed = state.pencilCaseCollapsed,
                    palette = palette,
                    onSelectSlot = ext.onSelectPencilCaseSlot,
                    onAssignCurrentToSlot = ext.onAssignCurrentToPencilCaseSlot,
                    onSwapPrevious = ext.onSwapPencilCasePrevious,
                    onToggleCollapsed = ext.onTogglePencilCaseCollapsed,
                    onClose = { ext.onUpdateLayoutConfig(state.layoutConfig.copy(showPencilCase = false)) },
                )
            }
        }

        // --- QUICK POP COLOR COLUMN + TAP-OUTSIDE SCRIM ---
        if (state.showQuickColors && !state.showColorPopover) {
            StudioDismissScrim(
                onDismiss = ext.onToggleQuickColors,
                modifier = Modifier.fillMaxSize(),
            )
        }
        AnimatedVisibility(
            visible = state.showQuickColors && !state.showColorPopover && !state.fullscreenUiHidden,
            enter = slideInVertically(spring(dampingRatio = 0.84f, stiffness = 500f)) { it / 3 } + scaleIn(initialScale = 0.92f, animationSpec = tween(160)) + fadeIn(tween(150)),
            exit = slideOutVertically(tween(130)) { it / 4 } + scaleOut(targetScale = 0.94f, animationSpec = tween(130)) + fadeOut(tween(120)),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .navigationBarsPadding()
                .padding(start = 15.dp, bottom = 82.dp),
        ) {
            QuickPopColorColumn(
                activeColorArgb = state.colorArgb,
                palette = palette,
                onPickColor = { argb ->
                    onPickColor(argb)
                    ext.onToggleQuickColors()
                },
                onOpenFullPicker = {
                    ext.onToggleQuickColors()
                    onToggleColorPopover()
                },
            )
        }

        // --- HOLD-TO-OPEN 5-STEP PAINTER VALUE & TEMPERATURE RAMP + TAP-OUTSIDE SCRIM ---
        if (state.showValueRamp && !state.showColorPopover) {
            StudioDismissScrim(
                onDismiss = ext.onToggleValueRamp,
                modifier = Modifier.fillMaxSize(),
            )
        }
        AnimatedVisibility(
            visible = state.showValueRamp && !state.showColorPopover && !state.fullscreenUiHidden,
            enter = slideInVertically(spring(dampingRatio = 0.82f, stiffness = 500f)) { it / 3 } + scaleIn(initialScale = 0.92f, animationSpec = tween(160)) + fadeIn(tween(150)),
            exit = slideOutVertically(tween(130)) { it / 4 } + scaleOut(targetScale = 0.94f, animationSpec = tween(130)) + fadeOut(tween(120)),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .navigationBarsPadding()
                .padding(start = 12.dp, bottom = 82.dp),
        ) {
            PainterValueRampBar(
                baseColorArgb = state.colorArgb,
                palette = palette,
                onPickColor = onPickColor,
                onDismiss = ext.onToggleValueRamp,
                showFingerBlend = profile.showSPenControls,
                fingerBlends = state.fingerBlendsWithStylus,
                onToggleFingerBlends = onToggleFingerBlends,
            )
        }

        // Tap-outside scrim for floating Quick Brush Strip (above canvas, below bottom dock column)
        if (state.layoutConfig.showQuickBrushStrip && !state.showColorPopover && state.activeModal == ActiveModal.NONE) {
            StudioDismissScrim(
                onDismiss = { ext.onUpdateLayoutConfig(state.layoutConfig.copy(showQuickBrushStrip = false)) },
                modifier = Modifier.fillMaxSize(),
            )
        }

        // --- BOTTOM BAR: Color Swatch (left) + Frosted 5-Tool Dock w/ Eyedropper (center) ---
        if (!state.fullscreenUiHidden) {
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .graphicsLayer { alpha = chromeFadeAlpha }
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 12.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (state.pageAssist.enabled) {
                PageAssistBar(
                    state = state.pageAssist,
                    palette = palette,
                    onSelectPage = ext.onSelectPage,
                    onAddPage = ext.onAddPage,
                    onDuplicatePage = ext.onDuplicatePage,
                    onDeletePage = ext.onDeletePage,
                    onClose = ext.onTogglePageAssist,
                )
            }

            AnimatedVisibility(
                visible = state.layoutConfig.showQuickBrushStrip,
                enter = slideInVertically(spring(dampingRatio = 0.84f, stiffness = 500f)) { it / 2 } + fadeIn(tween(150)),
                exit = slideOutVertically(tween(130)) { it / 2 } + fadeOut(tween(120)),
            ) {
                QuickBrushStripBar(
                    activeBrushId = state.activeBrush.brushId,
                    favoriteIds = state.favoriteBrushIds,
                    recentIds = state.recentBrushIds,
                    palette = palette,
                    onSelectBrush = onSelectBrushFromLibrary,
                    onToggleFavorite = ext.onToggleFavoriteBrush,
                    onOpenLibrary = { onSetModal(ActiveModal.BRUSH_LIBRARY) },
                    onClose = { ext.onUpdateLayoutConfig(state.layoutConfig.copy(showQuickBrushStrip = false)) },
                )
            }

            if (state.animEnabled) {
                AnimationAssistBar(
                    state = state,
                    palette = palette,
                    onSelectFrame = onSelectAnimFrame,
                    onAddFrame = onAddAnimFrame,
                    onDuplicateFrame = onDuplicateAnimFrame,
                    onDeleteFrame = onDeleteAnimFrame,
                    onTogglePlay = onToggleAnimPlay,
                    onSetFps = onSetAnimFps,
                    onSetOnionSkin = onSetAnimOnionSkin,
                )
            }

            // Contextual Vector Ink pill when Vector Ink mode is active
            if (state.vectorInkEnabled) {
                Row(
                    modifier = Modifier
                        .shadow(6.dp, RoundedCornerShape(14.dp))
                        .clip(RoundedCornerShape(14.dp))
                        .background(palette.panelStrong)
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                        .padding(horizontal = 9.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Vector Ink (${state.vectorStrokeCount})",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                    )
                    StudioChip(
                        label = "Rasterize",
                        selected = false,
                        palette = palette,
                        onClick = ext.onRasterizeVectorInk,
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = "SVG",
                        selected = false,
                        palette = palette,
                        onClick = ext.onExportVectorSvg,
                        modifier = Modifier,
                    )
                }
            }

            // Inline Wet Paint, Live Watercolor Physics & Stylus Finger Blend status strip (collapsible & context-gated)
            val isWatercolorBrush = state.activeBrush.brushId == "water" ||
                state.activeBrush.brushId == "clear_water" ||
                state.activeBrush.brushId == "water_lift"
            WetPaintStatusRow(
                isWetBrush = isWatercolorBrush || state.activeBrush.wetMix > 0.35f,
                paperWet = state.paperWet,
                fingerBlends = state.fingerBlendsWithStylus,
                palette = palette,
                onDryPaint = onDryPaperAll,
                onToggleWetPaper = { if (state.paperWet) onDryPaperAll() else onWetPaperAll() },
                onToggleFingerBlends = onToggleFingerBlends,
                watercolorFlowActive = state.watercolorFlowActive,
                watercolorFlowPaused = state.watercolorFlowPaused,
                isClearWaterActive = state.activeBrush.brushId == "clear_water",
                onToggleFlowPaused = ext.onToggleWatercolorFlowPaused,
                onSelectClearWater = ext.onSelectClearWater,
                isWatercolorContext = isWatercolorBrush,
                collapsed = state.wetStripCollapsed,
                onToggleCollapsed = ext.onToggleWetStripCollapsed,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
            ) {
                // Bottom-left Color Swatch: ^ toggles Quick Colors; Tap = Color Studio; Hold = Value Ramp; Drag onto canvas = ColorDrop Fill!
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = ext.onToggleQuickColors)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        ChevronGlyph(
                            direction = if (state.showQuickColors) "down" else "up",
                            color = if (state.showQuickColors) palette.accent else palette.textPrimary.copy(alpha = 0.65f),
                            modifier = Modifier.size(12.dp),
                        )
                    }
                    var swatchRootOrigin by remember { mutableStateOf(Offset.Zero) }
                    Box(
                        modifier = Modifier.size(50.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .onGloballyPositioned { coords -> swatchRootOrigin = coords.positionInRoot() }
                                .shadow(10.dp, CircleShape)
                                .clip(CircleShape)
                                .background(if (palette.isDark) Color(0xFF252833) else Color.White)
                                .border(1.dp, if (state.showValueRamp || colorDropDragScreenPos != null) palette.accent else palette.border, CircleShape)
                                .pointerInput(Unit) {
                                    detectTapGestures(
                                        onTap = { onToggleColorPopover() },
                                        onLongPress = { ext.onToggleValueRamp() },
                                    )
                                }
                                .pointerInput(state.fillTolerance, ext) {
                                    var totalDrag = Offset.Zero
                                    var lastRootPos = Offset.Zero
                                    var holdAnchorPos = Offset.Zero
                                    var activeDrop = false
                                    var thresholdMode = false
                                    var thresholdAnchorX = 0f
                                    var thresholdStartVal = state.fillTolerance.coerceIn(0.02f, 0.96f)
                                    var currentThreshold = thresholdStartVal
                                    var lastDispatchedThreshold = thresholdStartVal
                                    var lastDispatchMs = 0L
                                    var holdJob: Job? = null

                                    fun scheduleHoldLock() {
                                        holdJob?.cancel()
                                        val lockedPos = lastRootPos
                                        holdAnchorPos = lockedPos
                                        holdJob = overlayScope.launch {
                                            delay(360L)
                                            if (activeDrop && !thresholdMode) {
                                                thresholdMode = true
                                                thresholdAnchorX = lockedPos.x
                                                thresholdStartVal = state.fillTolerance.coerceIn(0.02f, 0.96f)
                                                currentThreshold = thresholdStartVal
                                                lastDispatchedThreshold = thresholdStartVal
                                                colorDropThresholdActive = true
                                                colorDropLiveThreshold = thresholdStartVal
                                                colorDropSeedScreenPos = lockedPos
                                                ext.onBeginColorDropPreview(lockedPos.x, lockedPos.y, thresholdStartVal)
                                            }
                                        }
                                    }

                                    detectDragGestures(
                                        onDragStart = { startLocal ->
                                            holdJob?.cancel()
                                            totalDrag = Offset.Zero
                                            activeDrop = false
                                            thresholdMode = false
                                            lastRootPos = swatchRootOrigin + startLocal
                                            holdAnchorPos = lastRootPos
                                            thresholdStartVal = state.fillTolerance.coerceIn(0.02f, 0.96f)
                                            currentThreshold = thresholdStartVal
                                        },
                                        onDragEnd = {
                                            holdJob?.cancel()
                                            if (thresholdMode) {
                                                ext.onCommitColorDropPreview(currentThreshold)
                                            } else if (activeDrop) {
                                                ext.onColorDropAtScreen(lastRootPos.x, lastRootPos.y)
                                            }
                                            colorDropDragScreenPos = null
                                            colorDropSeedScreenPos = null
                                            colorDropThresholdActive = false
                                            activeDrop = false
                                            thresholdMode = false
                                        },
                                        onDragCancel = {
                                            holdJob?.cancel()
                                            if (thresholdMode) {
                                                ext.onCancelColorDropPreview()
                                            }
                                            colorDropDragScreenPos = null
                                            colorDropSeedScreenPos = null
                                            colorDropThresholdActive = false
                                            activeDrop = false
                                            thresholdMode = false
                                        },
                                    ) { change, drag ->
                                        change.consume()
                                        totalDrag += drag
                                        lastRootPos = swatchRootOrigin + change.position
                                        if (!activeDrop && kotlin.math.hypot(totalDrag.x, totalDrag.y) > 18.dp.toPx()) {
                                            activeDrop = true
                                            scheduleHoldLock()
                                        }
                                        if (activeDrop) {
                                            colorDropDragScreenPos = lastRootPos
                                            if (!thresholdMode) {
                                                val moveFromHold = kotlin.math.hypot(
                                                    lastRootPos.x - holdAnchorPos.x,
                                                    lastRootPos.y - holdAnchorPos.y,
                                                )
                                                if (moveFromHold > 12.dp.toPx()) {
                                                    scheduleHoldLock()
                                                }
                                            } else {
                                                val spanPx = 240.dp.toPx().coerceAtLeast(140f)
                                                val nextTol = (thresholdStartVal + (lastRootPos.x - thresholdAnchorX) / spanPx)
                                                    .coerceIn(0.02f, 0.96f)
                                                currentThreshold = nextTol
                                                colorDropLiveThreshold = nextTol
                                                val now = System.currentTimeMillis()
                                                if (kotlin.math.abs(nextTol - lastDispatchedThreshold) >= 0.01f && now - lastDispatchMs >= 24L) {
                                                    lastDispatchedThreshold = nextTol
                                                    lastDispatchMs = now
                                                    ext.onUpdateColorDropThreshold(nextTol)
                                                }
                                            }
                                        }
                                    }
                                }
                                .padding(3.dp)
                                .clip(CircleShape)
                                .background(Color(state.colorArgb)),
                        )
                        // Clickable overlapping mini previous-color swatch badge (swaps directly to previous color!)
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(19.dp)
                                .shadow(4.dp, CircleShape)
                                .clip(CircleShape)
                                .background(if (palette.isDark) Color(0xFF252833) else Color.White)
                                .clickable { onPickColor(state.previousColorArgb) }
                                .padding(2.dp)
                                .clip(CircleShape)
                                .background(Color(state.previousColorArgb)),
                        )
                    }
                }

                Spacer(Modifier.weight(0.45f))

                // Bottom-center Frosted Pill Dock: ^ or swipe up/down toggles Quick Brush Strip; 5 studio tools + Tap/Drag Eyedropper
                val latestLayoutConfig by rememberUpdatedState(state.layoutConfig)
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable {
                                ext.onUpdateLayoutConfig(
                                    state.layoutConfig.copy(showQuickBrushStrip = !state.layoutConfig.showQuickBrushStrip),
                                )
                            }
                            .padding(horizontal = 12.dp, vertical = 2.dp),
                    ) {
                        ChevronGlyph(
                            direction = if (state.layoutConfig.showQuickBrushStrip) "down" else "up",
                            color = if (state.layoutConfig.showQuickBrushStrip) palette.accent else palette.textPrimary.copy(alpha = 0.65f),
                            modifier = Modifier.size(13.dp),
                        )
                    }
                    Row(
                        modifier = Modifier
                            .shadow(16.dp, RoundedCornerShape(32.dp))
                            .clip(RoundedCornerShape(32.dp))
                            .background(palette.panelBg)
                            .border(1.dp, palette.border, RoundedCornerShape(32.dp))
                            .pointerInput(Unit) {
                                var dyAccum = 0f
                                var triggered = false
                                detectDragGestures(
                                    onDragStart = { dyAccum = 0f; triggered = false },
                                    onDragEnd = { dyAccum = 0f; triggered = false },
                                    onDragCancel = { dyAccum = 0f; triggered = false },
                                ) { change, drag ->
                                    dyAccum += drag.y
                                    val thresh = 24.dp.toPx()
                                    if (!triggered && dyAccum < -thresh && !latestLayoutConfig.showQuickBrushStrip) {
                                        change.consume()
                                        triggered = true
                                        ext.onUpdateLayoutConfig(latestLayoutConfig.copy(showQuickBrushStrip = true))
                                    } else if (!triggered && dyAccum > thresh && latestLayoutConfig.showQuickBrushStrip) {
                                        change.consume()
                                        triggered = true
                                        ext.onUpdateLayoutConfig(latestLayoutConfig.copy(showQuickBrushStrip = false))
                                    }
                                }
                            }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.Bottom,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        state.dockSlots.forEachIndexed { idx, brushId ->
                            val isActive = state.toolMode == ToolMode.BRUSH && state.activeDockSlot == idx
                            val latestActive by rememberUpdatedState(isActive)
                            val latestBrushId by rememberUpdatedState(brushId)
                            val liftY by animateDpAsState(
                                targetValue = if (isActive) (-7).dp else 0.dp,
                                animationSpec = spring(
                                    dampingRatio = 0.72f,
                                    stiffness = 480f,
                                ),
                                label = "dockLift",
                            )
                            val toolScale by animateFloatAsState(
                                targetValue = if (isActive) 1.08f else 1.0f,
                                animationSpec = spring(
                                    dampingRatio = 0.74f,
                                    stiffness = 480f,
                                ),
                                label = "dockScale",
                            )
                            val activeHighlightBg by animateColorAsState(
                                targetValue = if (isActive) {
                                    if (palette.isDark) Color(0x1EFFFFFF) else Color(0x11141418)
                                } else {
                                    Color.Transparent
                                },
                                animationSpec = tween(160),
                                label = "dockSlotBg",
                            )
                            val activeHighlightBorder by animateColorAsState(
                                targetValue = if (isActive) {
                                    if (palette.isDark) Color(0x30FFFFFF) else Color(0x20141418)
                                } else {
                                    Color.Transparent
                                },
                                animationSpec = tween(160),
                                label = "dockSlotBorder",
                            )
                            Box(
                                modifier = Modifier
                                    .size(width = 43.dp, height = 50.dp)
                                    .clip(CircleShape)
                                    .background(activeHighlightBg)
                                    .border(
                                        if (isActive) 1.dp else 0.dp,
                                        activeHighlightBorder,
                                        CircleShape,
                                    )
                                    .pointerInput(idx) {
                                        detectTapGestures(
                                            onTap = {
                                                if (latestActive) onSetModal(ActiveModal.BRUSH_LIBRARY)
                                                else onSelectDockSlot(idx)
                                            },
                                            onDoubleTap = {
                                                if (latestBrushId == "eraser") {
                                                    onSelectDockSlot(idx)
                                                    ext.onClearActiveLayerConfirmed()
                                                } else {
                                                    ext.onToggleAltBrushSize(idx)
                                                }
                                            },
                                            onLongPress = {
                                                onSelectDockSlot(idx)
                                                ext.onToggleToolDynamicsPopover()
                                            },
                                        )
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .offset(y = liftY)
                                        .graphicsLayer {
                                            scaleX = toolScale
                                            scaleY = toolScale
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    VerticalDockToolGlyph(
                                        brushId = brushId,
                                        color = if (isActive) palette.textPrimary else palette.textPrimary.copy(alpha = 0.78f),
                                        activePigment = Color(state.colorArgb),
                                        isActive = isActive,
                                        isDark = palette.isDark,
                                    )
                                }
                                if (isActive) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.BottomCenter)
                                            .padding(bottom = 3.dp)
                                            .width(14.dp)
                                            .height(2.5.dp)
                                            .clip(RoundedCornerShape(2.dp))
                                            .background(if (brushId == "eraser") palette.textPrimary else Color(state.colorArgb)),
                                    )
                                }
                            }
                        }
                        // Eyedropper right inside the pill: Tap to toggle OR press-and-drag directly onto canvas to live-sample!
                        val dropperActive = state.toolMode == ToolMode.EYEDROPPER
                        val latestDropperActive by rememberUpdatedState(dropperActive)
                        var dropperRootOrigin by remember { mutableStateOf(Offset.Zero) }
                        Box(
                            modifier = Modifier
                                .size(width = 40.dp, height = 50.dp)
                                .onGloballyPositioned { coords -> dropperRootOrigin = coords.positionInRoot() }
                                .clip(CircleShape)
                                .background(if (dropperActive) palette.accentSoft else Color.Transparent)
                                .border(
                                    if (dropperActive) 1.dp else 0.dp,
                                    if (dropperActive) palette.accent.copy(alpha = 0.45f) else Color.Transparent,
                                    CircleShape,
                                )
                                .pointerInput(Unit) {
                                    detectTapGestures(
                                        onTap = {
                                            onSelectToolMode(if (latestDropperActive) ToolMode.BRUSH else ToolMode.EYEDROPPER)
                                        },
                                    )
                                }
                                .pointerInput(Unit) {
                                    var dragStartedSampling = false
                                    var lastRootPos = Offset.Zero
                                    var totalDrag = Offset.Zero
                                    detectDragGestures(
                                        onDragStart = { startLocal ->
                                            dragStartedSampling = false
                                            totalDrag = Offset.Zero
                                            lastRootPos = dropperRootOrigin + startLocal
                                        },
                                        onDragEnd = {
                                            if (dragStartedSampling) {
                                                ext.onCommitSampleColorAtScreen(lastRootPos.x, lastRootPos.y)
                                            }
                                            dragStartedSampling = false
                                        },
                                        onDragCancel = {
                                            dragStartedSampling = false
                                        },
                                    ) { change, drag ->
                                        change.consume()
                                        totalDrag += drag
                                        lastRootPos = dropperRootOrigin + change.position
                                        if (!dragStartedSampling && kotlin.math.hypot(totalDrag.x, totalDrag.y) > 16.dp.toPx()) {
                                            dragStartedSampling = true
                                        }
                                        if (dragStartedSampling) {
                                            ext.onSampleColorAtScreen(lastRootPos.x, lastRootPos.y)
                                        }
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            EyedropperGlyph(if (dropperActive) palette.accent else palette.textPrimary)
                        }
                    }
                }

                Spacer(Modifier.weight(0.55f))
            }
        }
        } // end !state.fullscreenUiHidden (bottom dock)

        // --- LIVE FLOATING COLORDROP TARGET CROSSHAIR + PROCREATE HOLD-AND-SLIDE THRESHOLD HUD ---
        if (colorDropThresholdActive) {
            // Subtle pin marker at the locked flood-fill seed point
            colorDropSeedScreenPos?.let { seed ->
                Canvas(modifier = Modifier.fillMaxSize()) {
                    drawCircle(
                        color = Color.White.copy(alpha = 0.92f),
                        radius = 8.dp.toPx(),
                        center = seed,
                        style = Stroke(width = 2.6.dp.toPx()),
                    )
                    drawCircle(
                        color = palette.accent,
                        radius = 8.dp.toPx(),
                        center = seed,
                        style = Stroke(width = 1.4.dp.toPx()),
                    )
                    drawCircle(Color.White, radius = 2.8.dp.toPx(), center = seed)
                    drawCircle(Color(state.colorArgb), radius = 1.8.dp.toPx(), center = seed)
                }
            }
            // Procreate-style Top ColorDrop Threshold HUD Bar
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = 12.dp, start = 20.dp, end = 20.dp)
                    .widthIn(min = 230.dp, max = 330.dp)
                    .shadow(14.dp, RoundedCornerShape(18.dp))
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.panelStrong.copy(alpha = 0.96f))
                    .border(1.2.dp, palette.accent.copy(alpha = 0.55f), RoundedCornerShape(18.dp))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(13.dp)
                                    .clip(CircleShape)
                                    .background(Color(state.colorArgb))
                                    .border(1.5.dp, Color.White, CircleShape),
                            )
                            Text(
                                if (state.sampleAllLayers) "ColorDrop Threshold · All" else "ColorDrop Threshold",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary,
                            )
                        }
                        Text(
                            "${(colorDropLiveThreshold * 100f).roundToInt()}%",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.accent,
                        )
                    }
                    // Smooth horizontal progress gauge with crisp thumb indicator
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(palette.sliderTrack.copy(alpha = 0.72f)),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(colorDropLiveThreshold.coerceIn(0.02f, 1f))
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(palette.accent.copy(alpha = 0.78f), palette.accent),
                                    ),
                                ),
                        )
                    }
                    Text(
                        "Slide left / right to refine fill · Lift to apply",
                        fontSize = 9.5.sp,
                        color = palette.textSecondary,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                    )
                }
            }
        } else {
            colorDropDragScreenPos?.let { pos ->
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val tipOffsetY = 64.dp.toPx()
                    val ringCenter = Offset(pos.x, pos.y - tipOffsetY)
                    // Tether line from floating swatch down to exact fill target point
                    drawLine(
                        color = Color.White.copy(alpha = 0.85f),
                        start = Offset(ringCenter.x, ringCenter.y + 22.dp.toPx()),
                        end = Offset(pos.x, pos.y - 7.dp.toPx()),
                        strokeWidth = 3.dp.toPx(),
                        cap = StrokeCap.Round,
                    )
                    drawLine(
                        color = Color(state.colorArgb),
                        start = Offset(ringCenter.x, ringCenter.y + 22.dp.toPx()),
                        end = Offset(pos.x, pos.y - 7.dp.toPx()),
                        strokeWidth = 1.6.dp.toPx(),
                        cap = StrokeCap.Round,
                    )
                    // Exact drop target ring + crosshair
                    drawCircle(
                        color = Color.White.copy(alpha = 0.92f),
                        radius = 9.dp.toPx(),
                        center = pos,
                        style = Stroke(width = 3.dp.toPx()),
                    )
                    drawCircle(
                        color = Color(state.colorArgb),
                        radius = 9.dp.toPx(),
                        center = pos,
                        style = Stroke(width = 1.6.dp.toPx()),
                    )
                    drawCircle(Color.White, radius = 3.dp.toPx(), center = pos)
                    drawCircle(Color(0xFF141418), radius = 1.6.dp.toPx(), center = pos)
                }
                Column(
                    modifier = Modifier
                        .offset { IntOffset((pos.x - 62.dp.toPx()).roundToInt(), (pos.y - 102.dp.toPx()).roundToInt()) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .shadow(12.dp, CircleShape)
                            .size(48.dp)
                            .clip(CircleShape)
                            .background(Color.White)
                            .border(2.dp, palette.accent, CircleShape)
                            .padding(4.dp)
                            .clip(CircleShape)
                            .background(Color(state.colorArgb)),
                    )
                    Box(
                        modifier = Modifier
                            .shadow(6.dp, RoundedCornerShape(10.dp))
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.panelStrong.copy(alpha = 0.94f))
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        val tolPct = (state.fillTolerance * 100f).roundToInt()
                        val label = if (state.sampleAllLayers) "Drop · ${tolPct}% · All · Hold" else "Drop · ${tolPct}% · Hold"
                        Text(label, fontSize = 9.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                    }
                }
            }
        }

        // --- v0.6 5-TAB COLOR STUDIO BOTTOM SHEET + TAP-OUTSIDE SCRIM ---
        if (state.showColorPopover) {
            StudioDismissScrim(
                onDismiss = onToggleColorPopover,
                modifier = Modifier.fillMaxSize(),
                dimAlpha = 0.14f,
            )
        }
        AnimatedVisibility(
            visible = state.showColorPopover,
            enter = slideInVertically(
                animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f),
            ) { it / 4 } + fadeIn(tween(180)),
            exit = slideOutVertically(
                animationSpec = tween(160),
            ) { it / 5 } + fadeOut(tween(140)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(top = 64.dp, start = 6.dp, end = 6.dp, bottom = 2.dp),
        ) {
            ColorStudioSheet(
                state = state,
                palette = palette,
                onSelectTab = onSelectColorTab,
                onPickColor = onPickColor,
                onMixPigmentKM = onMixPigmentKM,
                onSavePalette = onSavePalette,
                onDeletePalette = ext.onDeletePalette,
                onUpdateDishColor = onUpdateDishColor,
                onUpdateMultiColor = ext.onUpdateMultiColor,
                onToggleSavedSwatch = ext.onToggleSavedSwatch,
                onToggleColorCardsView = ext.onToggleColorCardsView,
                onClose = onToggleColorPopover,
                onSelectHarmonyKind = ext.onSelectHarmonyKind,
            )
        }

        // --- Dec 28 v0.6 FLOATING TOOL DYNAMICS POPOVER + TAP-OUTSIDE SCRIM ---
        if (state.showToolDynamicsPopover && !state.showColorPopover && state.activeModal == ActiveModal.NONE) {
            StudioDismissScrim(
                onDismiss = ext.onToggleToolDynamicsPopover,
                modifier = Modifier.fillMaxSize(),
            )
        }
        AnimatedVisibility(
            visible = state.showToolDynamicsPopover && !state.showColorPopover && state.activeModal == ActiveModal.NONE,
            enter = scaleIn(
                initialScale = 0.94f,
                animationSpec = spring(dampingRatio = 0.82f, stiffness = 500f),
            ) + fadeIn(tween(150)),
            exit = scaleOut(
                targetScale = 0.95f,
                animationSpec = tween(120),
            ) + fadeOut(tween(120)),
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .navigationBarsPadding()
                .padding(end = 12.dp, bottom = 76.dp),
        ) {
            ToolDynamicsPopover(
                state = state,
                palette = palette,
                onUpdateBrush = onUpdateBrush,
                onSetStabilizer = onSetStabilizer,
                onUpdateExtraDynamics = ext.onUpdateBrushExtraDynamics,
                onUpdateMultiColor = ext.onUpdateMultiColor,
                onSaveCustomPreset = ext.onSaveCustomBrushPreset,
                onOpenBrushLibrary = {
                    ext.onToggleToolDynamicsPopover()
                    onSetModal(ActiveModal.BRUSH_LIBRARY)
                },
                onOpenBrushStudio = {
                    ext.onToggleToolDynamicsPopover()
                    onSetModal(ActiveModal.BRUSH_STUDIO)
                },
                onOpenMultiColorTab = {
                    ext.onToggleToolDynamicsPopover()
                    onSelectColorTab(ColorTab.MULTI)
                    if (!state.showColorPopover) onToggleColorPopover()
                },
                onDismiss = ext.onToggleToolDynamicsPopover,
            )
        }

        // --- FLOATING ICON-ONLY DESKTOP / TABLET QUICK-ACCESS STUDIO RAIL ---
        if (state.layoutConfig.showDesktopRail && !state.showRightDrawer) {
            Box(
                modifier = Modifier
                    .align(if (state.layoutConfig.railOnRight) Alignment.CenterStart else Alignment.CenterEnd)
                    .padding(horizontal = 8.dp),
            ) {
                DesktopStudioRail(
                    state = state,
                    palette = palette,
                    onToolSelect = onSelectToolMode,
                    onOpenModal = onSetModal,
                    onToggleRuler = {
                        val next = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) PrecisionDraftingMode.RULER else PrecisionDraftingMode.OFF
                        ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = next))
                    },
                    onOpenLayers = onToggleRightDrawer,
                    onOpenColor = onToggleColorPopover,
                    onOpenText = { ext.onUpdateTextDraft(state.textDraft.copy(active = true)) },
                    onCycleSymmetry = {
                        val nextSym = when (state.snapshot.symmetryMode) {
                            NativeEngineBridge.SYMMETRY_OFF -> NativeEngineBridge.SYMMETRY_VERTICAL
                            NativeEngineBridge.SYMMETRY_VERTICAL -> NativeEngineBridge.SYMMETRY_QUADRANT
                            NativeEngineBridge.SYMMETRY_QUADRANT -> NativeEngineBridge.SYMMETRY_RADIAL_8
                            else -> NativeEngineBridge.SYMMETRY_OFF
                        }
                        onSetSymmetryMode(nextSym)
                    },
                    onUndo = onUndo,
                    onRedo = onRedo,
                    onFitCanvas = onFitCanvas,
                )
            }
        }


        // --- LAYERS & STUDIO BOTTOM SHEET + TAP-OUTSIDE SCRIM (matches 121950) ---
        if (state.showRightDrawer) {
            StudioDismissScrim(
                onDismiss = onToggleRightDrawer,
                modifier = Modifier.fillMaxSize(),
                dimAlpha = 0.08f,
            )
        }
        AnimatedVisibility(
            visible = state.showRightDrawer,
            enter = slideInVertically(
                animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f),
            ) { it / 4 } + fadeIn(tween(180)),
            exit = slideOutVertically(
                animationSpec = tween(160),
            ) { it / 5 } + fadeOut(tween(140)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .displayCutoutPadding()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(top = 84.dp, start = 10.dp, end = 10.dp),
        ) {
            RightStudioDrawer(
                state = state,
                palette = palette,
                profile = profile,
                onSelectTab = onSelectDrawerTab,
                onSetActiveLayer = onSetActiveLayer,
                onCreateLayer = onCreateLayer,
                onDuplicateLayer = onDuplicateLayer,
                onDeleteLayer = onDeleteLayer,
                onClearLayer = onClearLayer,
                onMergeLayerDown = onMergeLayerDown,
                onMergeVisibleLayers = onMergeVisibleLayers,
                onFlattenAllLayers = onFlattenAllLayers,
                onReorderLayer = onReorderLayer,
                onSetLayerVisible = onSetLayerVisible,
                onSetLayerOpacity = onSetLayerOpacity,
                onSetLayerBlendMode = onSetLayerBlendMode,
                onSetLayerAlphaLock = onSetLayerAlphaLock,
                onSetLayerClipped = onSetLayerClipped,
                onFlipLayerHorizontal = onFlipLayerHorizontal,
                onFlipLayerVertical = onFlipLayerVertical,
                onSetPaperPreset = onSetPaperPreset,
                onSetPaperStrength = onSetPaperStrength,
                onSetBackground = onSetBackground,
                onSetSymmetryMode = onSetSymmetryMode,
                onSetPerspectiveGuide = onSetPerspectiveGuide,
                onResizeCanvas = onResizeCanvas,
                onUpscaleCanvas2x = onUpscaleCanvas2x,
                onFitCanvas = onFitCanvas,
                onToggleViewFlipX = onToggleViewFlipX,
                onOpenEffects = { onSetModal(ActiveModal.EFFECTS) },
                onExport = onExport,
                ext = ext,
                onClose = onToggleRightDrawer,
                onOpenHelp = { onSetModal(ActiveModal.HELP_GUIDE) },
                onToggleVectorInk = onToggleVectorInk,
            )
        }

        // --- PROCREATE-STYLE DUAL-RING COMPARISON EYEDROPPER LOUPE ---
        state.loupeColorArgb?.let { sampled ->
            val sampledInfo = remember(sampled) { StudioColorNaming.describe(sampled) }
            val hexLabel = remember(sampled) { String.format("#%06X", sampled and 0x00FFFFFF) }
            val loupeRadiusDp = 42.dp
            val loupePx = with(LocalDensity.current) { loupeRadiusDp.toPx() }
            val screenWPx = with(LocalDensity.current) { cfg.screenWidthDp.dp.toPx() }
            val clampedX = state.loupeScreenX.coerceIn(loupePx + 16f, (screenWPx - loupePx - 16f).coerceAtLeast(loupePx + 16f))
            val clampedY = (state.loupeScreenY - loupePx * 2.25f).coerceAtLeast(48f)

            // Exact sampling target pinpoint crosshair at touch/stylus location
            Canvas(modifier = Modifier.fillMaxSize()) {
                val p = Offset(state.loupeScreenX, state.loupeScreenY)
                drawCircle(Color.White.copy(alpha = 0.92f), 7.dp.toPx(), p, style = Stroke(2.4.dp.toPx()))
                drawCircle(Color(0xFF141418).copy(alpha = 0.85f), 7.dp.toPx(), p, style = Stroke(1.2.dp.toPx()))
                drawCircle(Color.White, 2.2.dp.toPx(), p)
                drawCircle(Color(sampled), 1.4.dp.toPx(), p)
            }

            Column(
                modifier = Modifier.offset {
                    IntOffset((clampedX - 70.dp.toPx()).roundToInt(), (clampedY - 26.dp.toPx()).coerceAtLeast(16f).roundToInt())
                }.width(140.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                // Studio Color Name + Hex chip
                Box(
                    modifier = Modifier
                        .shadow(8.dp, RoundedCornerShape(10.dp))
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.panelStrong.copy(alpha = 0.95f))
                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                        .padding(horizontal = 9.dp, vertical = 3.dp),
                ) {
                    Text(
                        "${sampledInfo.name} · $hexLabel",
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                // Dual-Ring Split Comparison Loupe (Top Arc = New Sampled Color, Bottom Arc = Current Active Color)
                Box(
                    modifier = Modifier
                        .size(84.dp)
                        .shadow(16.dp, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val ringW = 14.dp.toPx()
                        val ringInset = ringW * 0.5f + 2.dp.toPx()
                        val arcSize = Size(size.width - ringInset * 2f, size.height - ringInset * 2f)
                        val arcTopLeft = Offset(ringInset, ringInset)

                        // Crisp white outer rim
                        drawCircle(Color.White, size.minDimension * 0.5f, center)
                        // Subtle neutral translucent center aperture so artwork peeks cleanly
                        drawCircle(
                            color = Color(sampled).copy(alpha = 0.16f),
                            radius = size.minDimension * 0.5f - ringW - 1.dp.toPx(),
                            center = center,
                        )
                        // Top semicircle = New Sampled Color
                        drawArc(
                            color = Color(sampled),
                            startAngle = 180f,
                            sweepAngle = 180f,
                            useCenter = false,
                            topLeft = arcTopLeft,
                            size = arcSize,
                            style = Stroke(width = ringW),
                        )
                        // Bottom semicircle = Current Active Brush Color (instant comparison!)
                        drawArc(
                            color = Color(state.colorArgb),
                            startAngle = 0f,
                            sweepAngle = 180f,
                            useCenter = false,
                            topLeft = arcTopLeft,
                            size = arcSize,
                            style = Stroke(width = ringW),
                        )
                        // Crisp horizontal split hairline between New (top) & Current (bottom)
                        drawLine(
                            color = Color.White.copy(alpha = 0.92f),
                            start = Offset(2.dp.toPx(), center.y),
                            end = Offset(ringW + 3.dp.toPx(), center.y),
                            strokeWidth = 1.6.dp.toPx(),
                        )
                        drawLine(
                            color = Color.White.copy(alpha = 0.92f),
                            start = Offset(size.width - ringW - 3.dp.toPx(), center.y),
                            end = Offset(size.width - 2.dp.toPx(), center.y),
                            strokeWidth = 1.6.dp.toPx(),
                        )
                        // Inner glass ring + precision center reticle
                        val innerR = size.minDimension * 0.5f - ringW - 2.dp.toPx()
                        drawCircle(Color.White.copy(alpha = 0.9f), innerR, center, style = Stroke(1.6.dp.toPx()))
                        drawCircle(Color(0x33000000), size.minDimension * 0.5f - 0.8.dp.toPx(), center, style = Stroke(1.dp.toPx()))

                        val cross = 7.dp.toPx()
                        val reticleC = if (android.graphics.Color.luminance(sampled) > 0.55f) Color(0xFF141418) else Color.White
                        drawLine(reticleC.copy(alpha = 0.85f), Offset(center.x - cross, center.y), Offset(center.x + cross, center.y), 1.5.dp.toPx())
                        drawLine(reticleC.copy(alpha = 0.85f), Offset(center.x, center.y - cross), Offset(center.x, center.y + cross), 1.5.dp.toPx())
                        drawCircle(Color(sampled), 2.5.dp.toPx(), center)
                    }
                }
            }
        }

        // --- COMPACT FLOATING GRAYSCALE LAYER MASK EDITING BAR ---
        val activeMaskLayer = state.layers.firstOrNull { it.id == state.snapshot.activeLayerId }
        if (activeMaskLayer != null && activeMaskLayer.maskEnabled && activeMaskLayer.maskEditing && state.activeModal == ActiveModal.NONE) {
            val isPaintingBlack = android.graphics.Color.luminance(state.colorArgb) < 0.35f
            Row(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = 64.dp, start = 14.dp, end = 14.dp)
                    .shadow(12.dp, RoundedCornerShape(18.dp))
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.panelStrong.copy(alpha = 0.96f))
                    .border(1.2.dp, palette.accent.copy(alpha = 0.55f), RoundedCornerShape(18.dp))
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Text(
                    "Mask",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.accent,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                // Black = Hide paint
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isPaintingBlack) palette.accent else palette.surfaceMuted)
                        .border(1.dp, if (isPaintingBlack) palette.accent else palette.border, RoundedCornerShape(10.dp))
                        .clickable { onPickColor(0xFF000000.toInt()) }
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(Color.Black)
                            .border(1.dp, Color.White, CircleShape),
                    )
                    Text(
                        "Hide",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (isPaintingBlack) Color.White else palette.textPrimary,
                    )
                }
                // White = Reveal paint
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (!isPaintingBlack) palette.accent else palette.surfaceMuted)
                        .border(1.dp, if (!isPaintingBlack) palette.accent else palette.border, RoundedCornerShape(10.dp))
                        .clickable { onPickColor(0xFFFFFFFF.toInt()) }
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(Color.White)
                            .border(1.dp, Color(0x66000000), CircleShape),
                    )
                    Text(
                        "Reveal",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (!isPaintingBlack) Color.White else palette.textPrimary,
                    )
                }
                Text(
                    "Invert",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textPrimary,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.surfaceMuted)
                        .clickable { ext.onClearOrInvertLayerMask(activeMaskLayer.id, true) }
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                )
                Text(
                    "Clear",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textSecondary,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.surfaceMuted)
                        .clickable { ext.onClearOrInvertLayerMask(activeMaskLayer.id, false) }
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                )
                Text(
                    "Done",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.accent)
                        .clickable { ext.onSetLayerMaskMode(activeMaskLayer.id, true, false) }
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                )
            }
        }

        // --- TOAST ---
        state.toastMessage?.let { msg ->
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = 68.dp)
                    .shadow(8.dp, RoundedCornerShape(20.dp))
                    .clip(RoundedCornerShape(20.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(20.dp))
                    .padding(horizontal = 14.dp, vertical = 7.dp),
            ) {
                Text(msg, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
            }
        }

        // --- MODALS (smooth webapp-style spring slide + fade) ---
        AnimatedContent(
            targetState = state.activeModal,
            transitionSpec = {
                when {
                    targetState == ActiveModal.NONE -> {
                        fadeIn(tween(120)) togetherWith (
                            slideOutVertically(animationSpec = tween(150)) { it / 8 } + fadeOut(tween(130))
                        )
                    }
                    initialState == ActiveModal.NONE -> {
                        (
                            slideInVertically(
                                animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f),
                            ) { it / 7 } + fadeIn(tween(180))
                        ) togetherWith fadeOut(tween(120))
                    }
                    else -> {
                        fadeIn(tween(160)) togetherWith fadeOut(tween(120))
                    }
                }
            },
            label = "studioModalHost",
            modifier = Modifier.fillMaxSize(),
        ) { modal ->
        when (modal) {
            ActiveModal.BRUSH_LIBRARY -> BrushLibraryModal(
                state = state, palette = palette, profile = profile,
                onSelectBrush = {
                    onSelectBrushFromLibrary(it)
                    onSetModal(ActiveModal.NONE)
                },
                onOpenBrushStudio = { onSetModal(ActiveModal.BRUSH_STUDIO) },
                onImportAbr = onImportAbr,
                onClose = { onSetModal(ActiveModal.NONE) },
                onToggleFavorite = ext.onToggleFavoriteBrush,
                onOpenTipGrain = { onSetModal(ActiveModal.TIP_GRAIN) },
                onSelectSmudge = {
                    onSelectBrushFromLibrary("blend")
                    onSetModal(ActiveModal.NONE)
                },
                onSelectEraser = {
                    onSelectBrushFromLibrary("eraser")
                    onSetModal(ActiveModal.NONE)
                },
                onSelectVariant = { variant ->
                    ext.onSelectBrushVariant(variant)
                    onSetModal(ActiveModal.NONE)
                },
                onSelectImportedAbr = { imported ->
                    ext.onSelectImportedAbrBrush(imported)
                    onSetModal(ActiveModal.NONE)
                },
                onScanWatchFolder = ext.onScanWatchFolder,
                onOpenOnlineBrushes = { onSetModal(ActiveModal.ONLINE_BRUSHES) },
                onSelectCustomPreset = { presetTuning ->
                    onUpdateBrush(presetTuning)
                    onSetModal(ActiveModal.NONE)
                },
            )
            ActiveModal.BRUSH_STUDIO -> BrushStudioModal(
                state = state, palette = palette, profile = profile,
                onUpdateBrush = onUpdateBrush,
                onSetStabilizer = onSetStabilizer,
                onSetPressureGamma = onSetPressureGamma,
                onResetDefaults = onResetBrushDefaults,
                onClose = { onSetModal(ActiveModal.NONE) },
                onOpenTipGrain = { onSetModal(ActiveModal.TIP_GRAIN) },
                onOpenSmoothingCurve = { onSetModal(ActiveModal.SMOOTHING_CURVE) },
                onOpenBrushFamily = { onSetModal(ActiveModal.BRUSH_FAMILY) },
                onSaveCustomPreset = ext.onSaveCustomBrushPreset,
            )
            ActiveModal.EFFECTS -> EffectsSheet(
                palette = palette,
                onApplyEffect = { k, p0, p1, p2, p3, preset ->
                    onApplyEffect(k, p0, p1, p2, p3, preset)
                    onSetModal(ActiveModal.NONE)
                },
                onClose = { onSetModal(ActiveModal.NONE) },
                onBeginLivePreview = ext.onBeginAdjustmentPreview,
                onPreviewHsb = ext.onPreviewHsb,
                onPreviewCurves = ext.onPreviewCurves,
                onPreviewEffect = ext.onPreviewEffect,
                onSetCompareOriginal = ext.onSetAdjustmentCompareOriginal,
                onCommitLivePreview = { label ->
                    ext.onCommitAdjustmentPreview(label)
                    onSetModal(ActiveModal.NONE)
                },
                onCancelLivePreview = ext.onCancelAdjustmentPreview,
            )
            ActiveModal.GUIDES -> GuidesModal(
                state = state, palette = palette,
                onSetSymmetry = onSetSymmetryMode,
                onSetPerspective = onSetPerspectiveGuide,
                onToggleRulers = onToggleRulers,
                onClose = { onSetModal(ActiveModal.NONE) },
                onToggleQuickShape = onToggleQuickShape,
                onToggleMirrorCanvas = onToggleViewFlipX,
                onSetProportionGrid = onSetProportionGrid,
                onResetVPs = {
                    ext.onUpdatePerspectivePoints(0.45f, 0.50f, 0.45f, 0.88f, 0.45f, 0.50f, 0.92f)
                },
                onToggleDraftingSnap = {
                    ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(snapEnabled = !state.precisionDrafting.snapEnabled))
                },
                onToggleScaleBar = {
                    val next = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) PrecisionDraftingMode.RULER else PrecisionDraftingMode.OFF
                    ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = next))
                },
            )
            ActiveModal.GALLERY -> GalleryModal(
                state = state, palette = palette,
                onSaveCurrent = onSaveProject,
                onOpenProject = {
                    onOpenProject(it)
                    onSetModal(ActiveModal.NONE)
                },
                onDeleteProject = onDeleteProject,
                onNewProject = {
                    onNewProject(it)
                    onSetModal(ActiveModal.NONE)
                },
                onClose = { onSetModal(ActiveModal.NONE) },
                onExportAtelier = ext.onExportAtelierPackage,
                onImportAtelier = {
                    ext.onImportAtelierPackage()
                    onSetModal(ActiveModal.NONE)
                },
                onImportPsd = {
                    onImportPsd()
                    onSetModal(ActiveModal.NONE)
                },
            )
            ActiveModal.SKETCH_SPARK -> SketchSparkModal(
                palette = palette,
                onPickColor = { onPickColor(it) },
                onClose = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.QUICK_MENU -> QuickMenuOverlay(
                state = state,
                palette = palette,
                onOpenStabilizer = { onSetModal(ActiveModal.BRUSH_STUDIO) },
                onToggleBW = onToggleValueCheckBW,
                onCopy = onCopySelection,
                onPaste = onPasteClipboard,
                onToggleHideUi = ext.onToggleFullscreenUi,
                onToggleLasso = {
                    onSelectToolMode(if (state.toolMode == ToolMode.SELECT_LASSO) ToolMode.BRUSH else ToolMode.SELECT_LASSO)
                },
                onFitCanvas = onFitCanvas,
                onFlipCanvas = onToggleViewFlipX,
                onToggleLockRotation = onToggleLockRotation,
                onToggleLockZoom = onToggleLockZoom,
                onToggleDrafting = {
                    val next = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) PrecisionDraftingMode.RULER else PrecisionDraftingMode.OFF
                    ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = next))
                },
                onOpenAdjustments = { onSetModal(ActiveModal.ADJUSTMENTS) },
                onToggleTrace = {
                    if (state.reference.bitmap == null) onPickReference()
                    else onUpdateReference(state.reference.copy(traceMode = !state.reference.traceMode, visible = true))
                },
                onOpenText = { ext.onUpdateTextDraft(state.textDraft.copy(active = true)) },
                onToggleShapes = {
                    onSelectToolMode(if (state.toolMode == ToolMode.SHAPE) ToolMode.BRUSH else ToolMode.SHAPE)
                },
                onOpenEffects = { onSetModal(ActiveModal.EFFECTS) },
                onToggleLiquify = {
                    onSelectToolMode(if (state.toolMode == ToolMode.LIQUIFY) ToolMode.BRUSH else ToolMode.LIQUIFY)
                },
                onOpenPoses = { onSetModal(ActiveModal.ONLINE_POSES) },
                onToggleVideos = {
                    ext.onUpdateVideoWindow(state.videoInspiration.copy(visible = !state.videoInspiration.visible))
                },
                onOpenReplay = { onSetModal(ActiveModal.TIMELAPSE) },
                onToggleAnimAssist = onToggleAnimAssist,
                onTogglePoseTimer = onTogglePoseTimer,
                onDryWatercolor = onDryPaperAll,
                onToggleTheme = onToggleTheme,
                onClose = { onSetModal(ActiveModal.NONE) },
                onOpenCanvasSetup = {
                    onSelectDrawerTab(DrawerTab.CANVAS)
                    if (!state.showRightDrawer) onToggleRightDrawer()
                },
                onPickPhoto = onPickReference,
                onOpenPrompts = { onSetModal(ActiveModal.SKETCH_SPARK) },
            )
            ActiveModal.ACTIONS -> ActionsSettingsSheet(
                state = state, palette = palette,
                onSetArtistMode = onSetArtistMode,
                onToggleCleanMode = onToggleCleanMode,
                onToggleTheme = onToggleTheme,
                onToggleRulers = onToggleRulers,
                onToggleAnimAssist = onToggleAnimAssist,
                onToggleLockRotation = onToggleLockRotation,
                onToggleLockZoom = onToggleLockZoom,
                onToggleFingerBlends = onToggleFingerBlends,
                onToggleValueCheckBW = onToggleValueCheckBW,
                onOpenEffects = { onSetModal(ActiveModal.EFFECTS) },
                onOpenGuides = { onSetModal(ActiveModal.GUIDES) },
                onOpenQuickMenu = { onSetModal(ActiveModal.QUICK_MENU) },
                onSelectToolMode = onSelectToolMode,
                onPickReference = {
                    onPickReference()
                    onSetModal(ActiveModal.NONE)
                },
                onToggleReferenceTrace = {
                    onUpdateReference(state.reference.copy(traceMode = !state.reference.traceMode, visible = state.reference.bitmap != null))
                    onSetModal(ActiveModal.NONE)
                },
                onOpenTimelapse = { onSetModal(ActiveModal.TIMELAPSE) },
                onOpenSketchSpark = { onSetModal(ActiveModal.SKETCH_SPARK) },
                onOpenGallery = { onSetModal(ActiveModal.GALLERY) },
                onUpscaleCanvas2x = {
                    onUpscaleCanvas2x()
                    onSetModal(ActiveModal.NONE)
                },
                onImportAbr = {
                    onImportAbr()
                    onSetModal(ActiveModal.NONE)
                },
                onImportPsd = {
                    onImportPsd()
                    onSetModal(ActiveModal.NONE)
                },
                onOpenAdjustments = { onSetModal(ActiveModal.ADJUSTMENTS) },
                onOpenTextTool = { onSetModal(ActiveModal.TEXT_TOOL) },
                onToggleVectorInk = onToggleVectorInk,
                onToggleQuickShape = onToggleQuickShape,
                onRasterizeVectors = onRasterizeVectors,
                onClearVectors = onClearVectors,
                onExportSvg = onExportSvg,
                onOpenSPenCurve = { onSetModal(ActiveModal.SPEN_CURVE) },
                onOpenHelpGuide = { onSetModal(ActiveModal.HELP_GUIDE) },
                onSetProportionGrid = onSetProportionGrid,
                onTogglePoseTimer = onTogglePoseTimer,
                onToggleHaptics = onToggleHaptics,
                onScanBrushFolder = onScanBrushFolder,
                onReplaySplash = onReplaySplash,
                onOpenUpdates = { onSetModal(ActiveModal.UPDATE) },
                onOpenFeedback = { onSetModal(ActiveModal.FEEDBACK) },
                onExport = { fmt, share ->
                    onExport(fmt, share)
                    onSetModal(ActiveModal.NONE)
                },
                onClose = { onSetModal(ActiveModal.NONE) },
                onTogglePrecisionDrafting = {
                    val next = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) PrecisionDraftingMode.RULER else PrecisionDraftingMode.OFF
                    ext.onUpdatePrecisionDrafting(state.precisionDrafting.copy(mode = next))
                    onSetModal(ActiveModal.NONE)
                },
                onOpenInteractiveText = {
                    ext.onUpdateTextDraft(state.textDraft.copy(active = true))
                    onSetModal(ActiveModal.NONE)
                },
                onOpenTipGrain = { onSetModal(ActiveModal.TIP_GRAIN) },
                onOpenBrushFamily = { onSetModal(ActiveModal.BRUSH_FAMILY) },
                onOpenOnlineBrushes = { onSetModal(ActiveModal.ONLINE_BRUSHES) },
                onOpenSmoothingCurve = { onSetModal(ActiveModal.SMOOTHING_CURVE) },
                onOpenLayoutEditor = { onSetModal(ActiveModal.LAYOUT_EDITOR) },
                onToggleQuickBrushStrip = {
                    ext.onUpdateLayoutConfig(state.layoutConfig.copy(showQuickBrushStrip = !state.layoutConfig.showQuickBrushStrip))
                },
                onTogglePencilCase = {
                    ext.onUpdateLayoutConfig(state.layoutConfig.copy(showPencilCase = !state.layoutConfig.showPencilCase))
                },
                onSetUiScale = ext.onSetUiScale,
                onTogglePageAssist = {
                    ext.onTogglePageAssist()
                    onSetModal(ActiveModal.NONE)
                },
                onToggleSingleTouch = {
                    ext.onToggleSingleTouchCompanion()
                    onSetModal(ActiveModal.NONE)
                },
                onToggleAudioFeedback = ext.onToggleAudioFeedback,
                onOpenOnlinePoses = { onSetModal(ActiveModal.ONLINE_POSES) },
                onToggleVideoWindow = {
                    ext.onUpdateVideoWindow(state.videoInspiration.copy(visible = !state.videoInspiration.visible))
                    onSetModal(ActiveModal.NONE)
                },
                onExportAtelier = {
                    ext.onExportAtelierPackage()
                    onSetModal(ActiveModal.NONE)
                },
                onImportAtelier = {
                    ext.onImportAtelierPackage()
                    onSetModal(ActiveModal.NONE)
                },
                onOpenCloudSync = { onSetModal(ActiveModal.CLOUD_SYNC) },
                onOpenCollabRoom = { onSetModal(ActiveModal.COLLAB_ROOM) },
                onToggleRightHandRail = {
                    ext.onUpdateLayoutConfig(state.layoutConfig.copy(railOnRight = !state.layoutConfig.railOnRight))
                },
                onToggleFadeWhileDrawing = ext.onToggleFadeWhileDrawing,
                onToggleBrushOutline = ext.onToggleBrushOutline,
                onSetSideExtrasAction = ext.onSetSideExtrasAction,
                onSetPaperDisplayTint = ext.onSetPaperDisplayTint,
            )
            ActiveModal.TIMELAPSE -> TimelapseModal(
                state = state, palette = palette,
                onClose = { onSetModal(ActiveModal.NONE) },
                onExportMp4 = ext.onExportMp4Timelapse,
            )
            ActiveModal.ADJUSTMENTS -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
                AdjustmentsStudioModal(
                    state = state,
                    palette = palette,
                    onApplyLevels = onApplyLevels,
                    onApplyHsl = onApplyHsl,
                    onApplyColorBalance = onApplyColorBalance,
                    onApplyCurvesPreset = onApplyCurvesPreset,
                    onWetPaperAll = onWetPaperAll,
                    onDryPaperAll = onDryPaperAll,
                    onApplyWatercolorBloom = onApplyWatercolorBloom,
                    onApplyPerspectiveWarp = onApplyPerspectiveWarp,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.TEXT_TOOL -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
                TextStampModal(
                    palette = palette,
                    defaultColorArgb = state.colorArgb,
                    onStampText = onStampText,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.SPEN_CURVE -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
                SPenPressureCurveModal(
                    state = state,
                    palette = palette,
                    onUpdateCurve = onUpdateSPenCurve,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.HELP_GUIDE -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
                StudioHelpGuideModal(
                    palette = palette,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.UPDATE -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
                AppUpdateModal(
                    state = state,
                    palette = palette,
                    onCheckNow = onCheckUpdatesNow,
                    onSaveRepo = onSaveGithubRepo,
                    onUpdateNow = onDownloadUpdate,
                    onOpenReleasePage = onOpenReleasePage,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.FEEDBACK -> Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x52000000))
                    .clickable(remember { MutableInteractionSource() }, null) { onSetModal(ActiveModal.NONE) },
                contentAlignment = Alignment.BottomCenter,
            ) {
                val brushName = StudioCatalog.BRUSH_BY_ID[state.activeBrush.brushId]?.label ?: state.activeBrush.brushId
                val ctxSummary = "v${state.appVersionName} (#${state.appVersionCode}) · ${state.abi} · ${state.snapshot.canvasWidth}×${state.snapshot.canvasHeight} · ${state.layers.size} layers · $brushName"
                StudioFeedbackModal(
                    state = state,
                    palette = palette,
                    appContextSummary = ctxSummary,
                    onCaptureCanvas = onCaptureCanvasForFeedback,
                    onSaveAndSendEmail = onSendFeedbackEmail,
                    onSaveAndOpenGithub = onSendFeedbackGithub,
                    onSaveOnly = onSaveFeedbackOnly,
                    onDeleteEntry = onDeleteFeedbackEntry,
                    onClose = { onSetModal(ActiveModal.NONE) },
                )
            }
            ActiveModal.TIP_GRAIN -> TipGrainCreatorModal(
                state = state,
                palette = palette,
                onApplyTip = ext.onApplyCustomTip,
                onApplyGrain = ext.onApplyCustomGrain,
                onClearCustom = ext.onClearCustomTipGrain,
                onPickTipPng = ext.onPickTipPng,
                onPickGrainPng = ext.onPickGrainPng,
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.BRUSH_FAMILY -> BrushFamilyAssignModal(
                state = state,
                palette = palette,
                onAssignSlot = ext.onAssignDockSlot,
                onExportAbr = ext.onExportAbrPack,
                onExportJson = ext.onExportJsonPack,
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.ONLINE_BRUSHES -> OnlineBrushBrowserModal(
                installedIds = state.customBrushIds,
                palette = palette,
                onInstallAndUse = { id, tuning, tip, name ->
                    ext.onInstallCommunityBrush(id, tuning, tip, name)
                    onSetModal(ActiveModal.NONE)
                },
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.SMOOTHING_CURVE -> SmoothingCurveModal(
                state = state.smoothingCurve,
                stabilizerAmount = state.snapshot.stabilizer,
                palette = palette,
                onUpdateCurve = ext.onUpdateSmoothingCurve,
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.LAYOUT_EDITOR -> FloatingLayoutEditorModal(
                state = state,
                palette = palette,
                onUpdateLayout = ext.onUpdateLayoutConfig,
                onUpdateFingerOffset = ext.onUpdateFingerOffset,
                onUpdateBarrelAction = ext.onUpdateBarrelAction,
                onToggleSingleTouch = ext.onToggleSingleTouchCompanion,
                onToggleAudio = ext.onToggleAudioFeedback,
                onTogglePageAssist = ext.onTogglePageAssist,
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.ONLINE_POSES -> OnlinePoseBrowserModal(
                palette = palette,
                onSendToReference = { bmp, startTimer ->
                    ext.onSendPoseToReference(bmp, startTimer)
                    onSetModal(ActiveModal.NONE)
                },
                onDismiss = { onSetModal(ActiveModal.NONE) },
                onSendToTrace = { bmp, gray, flip, timerSec, title, src ->
                    ext.onSendPoseToTrace(bmp, gray, flip, timerSec, title, src)
                    onSetModal(ActiveModal.NONE)
                },
                onStampToLayer = { bmp, title ->
                    ext.onStampReferenceToLayer(bmp, title)
                    onSetModal(ActiveModal.NONE)
                },
            )
            ActiveModal.CLOUD_SYNC -> CloudSyncModal(
                state = state.cloudSync,
                currentTitle = state.currentProjectTitle,
                palette = palette,
                onSignIn = ext.onCloudSignIn,
                onSignOut = ext.onCloudSignOut,
                onUploadCurrent = ext.onCloudUploadCurrent,
                onRefresh = ext.onCloudRefresh,
                onRestoreArtwork = { art ->
                    ext.onCloudRestoreArtwork(art)
                    onSetModal(ActiveModal.NONE)
                },
                onDeleteArtwork = ext.onCloudDeleteArtwork,
                onDismiss = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.COLLAB_ROOM -> DrawTogetherSheet(
                state = state.collabRoom,
                palette = palette,
                onUpdateConfig = ext.onCollabUpdateConfig,
                onHostRoom = ext.onCollabHost,
                onJoinRoom = ext.onCollabJoin,
                onReconnect = ext.onCollabReconnect,
                onDisconnect = ext.onCollabDisconnect,
                onSendChat = ext.onCollabSendChat,
                onUpdateOptions = ext.onCollabUpdateOptions,
                onSendPing = ext.onCollabSendPing,
                onClearChat = ext.onCollabClearChat,
                onDismiss = { onSetModal(ActiveModal.NONE) },
                hapticsEnabled = state.hapticsEnabled,
                onNotifyToast = ext.onCollabToast,
                modifier = Modifier,
            )
            ActiveModal.NONE -> Unit
        }
        }

        // --- FLOATING UPDATE AVAILABLE BANNER (above studio, below splash) ---
        val availUpd = state.availableUpdate
        if (availUpd != null && !state.updateBannerDismissed && !state.showSplash && state.activeModal != ActiveModal.UPDATE) {
            AppUpdateBanner(
                update = availUpd,
                palette = palette,
                downloading = state.updateDownloading,
                downloadProgress = state.updateDownloadProgress,
                onUpdateNow = { onDownloadUpdate(availUpd) },
                onDismiss = onDismissUpdateBanner,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = 68.dp),
            )
        }

        // --- FLOATING WATCH FOLDER IMPORT BANNER ---
        if (state.pendingWatchFiles.isNotEmpty() && !state.watchPromptDismissed && !state.showSplash && state.activeModal == ActiveModal.NONE) {
            BrushWatchPromptBanner(
                fileCount = state.pendingWatchFiles.size,
                palette = palette,
                onImportAll = ext.onImportPendingWatchFiles,
                onDismiss = ext.onDismissWatchPrompt,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .displayCutoutPadding()
                    .statusBarsPadding()
                    .padding(top = if (availUpd != null && !state.updateBannerDismissed) 140.dp else 68.dp),
            )
        }

        // --- ANIMATED OPENING SPLASH SCREEN (overlays full studio on launch) ---
        if (state.showSplash) {
            OpeningSplashScreen(
                isDark = palette.isDark,
                onFinished = onSplashFinished,
            )
        }
    }
    }
}

// ---------- Screenshot-Matched Sliders & Crisp Drawn Glyphs ----------

@Composable
private fun ScreenshotSizeSlider(
    value: Float,
    notchNorms: List<Float>,
    palette: StudioPalette,
    onDragActive: (Boolean) -> Unit,
    onFineMode: (Boolean) -> Unit,
    onNotchSnap: () -> Unit,
    onDoubleTapNotch: () -> Unit,
    onChange: (Float) -> Unit,
) {
    val latestValue by rememberUpdatedState(value)
    val latestNotches by rememberUpdatedState(notchNorms)
    var lastSnappedNotch by remember { mutableStateOf<Float?>(null) }

    fun applyMagneticSnap(raw: Float): Float {
        val hit = latestNotches.minByOrNull { kotlin.math.abs(it - raw) }
        return if (hit != null && kotlin.math.abs(hit - raw) <= 0.032f) {
            if (lastSnappedNotch != hit) {
                lastSnappedNotch = hit
                onNotchSnap()
            }
            hit
        } else {
            lastSnappedNotch = null
            raw
        }
    }

    Box(
        modifier = Modifier
            .width(38.dp)
            .height(146.dp)
            .pointerInput(Unit) {
                val pad = 11.dp.toPx()
                val dragSlop = 6.dp.toPx()
                val thumbTapRadius = 18.dp.toPx()
                val notchTapRadius = 11.dp.toPx()
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    val usable = (size.height - pad * 2f).coerceAtLeast(1f)
                    val startThumbY = pad + (1f - latestValue.coerceIn(0f, 1f)) * usable
                    val tappedThumb = kotlin.math.abs(down.position.y - startThumbY) <= thumbTapRadius
                    val startPos = down.position
                    var prevPos = down.position
                    var accumVal = latestValue
                    var isDragging = false

                    while (true) {
                        val ev = awaitPointerEvent()
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ch.pressed) {
                            ch.consume()
                            if (isDragging) {
                                onDragActive(false)
                                onFineMode(false)
                            } else {
                                // Pure tap: thumb toggles pin/remove; tapped saved notch removes if active or jumps to it; empty track jumps & shows + Pin pill
                                val tappedNotch = latestNotches.minByOrNull { n ->
                                    val ny = pad + (1f - n.coerceIn(0f, 1f)) * usable
                                    kotlin.math.abs(down.position.y - ny)
                                }
                                val tappedNotchDist = tappedNotch?.let { n ->
                                    val ny = pad + (1f - n.coerceIn(0f, 1f)) * usable
                                    kotlin.math.abs(down.position.y - ny)
                                } ?: Float.MAX_VALUE
                                if (tappedThumb) {
                                    onDragActive(true)
                                    onDoubleTapNotch()
                                    onDragActive(false)
                                } else if (tappedNotch != null && tappedNotchDist <= notchTapRadius) {
                                    onDragActive(true)
                                    if (kotlin.math.abs(latestValue - tappedNotch) <= 0.032f) {
                                        onDoubleTapNotch()
                                    } else {
                                        onNotchSnap()
                                        onChange(tappedNotch)
                                    }
                                    onDragActive(false)
                                } else {
                                    val raw = (1f - (down.position.y - pad) / usable).coerceIn(0f, 1f)
                                    onDragActive(true)
                                    onChange(applyMagneticSnap(raw))
                                    onDragActive(false)
                                }
                            }
                            break
                        }
                        val moveDist = kotlin.math.hypot(ch.position.x - startPos.x, ch.position.y - startPos.y)
                        if (!isDragging && moveDist > dragSlop) {
                            isDragging = true
                            accumVal = latestValue
                            onDragActive(true)
                        }
                        if (isDragging) {
                            ch.consume()
                            val dragDy = ch.position.y - prevPos.y
                            val horizDist = kotlin.math.abs(ch.position.x - size.width * 0.5f)
                            val fine = horizDist > 46.dp.toPx()
                            onFineMode(fine)
                            val nextRaw = if (fine) {
                                accumVal = (accumVal - (dragDy / usable) * 0.24f).coerceIn(0f, 1f)
                                accumVal
                            } else {
                                val direct = (1f - (ch.position.y - pad) / usable).coerceIn(0f, 1f)
                                accumVal = direct
                                direct
                            }
                            onChange(if (fine) nextRaw else applyMagneticSnap(nextRaw))
                        }
                        prevPos = ch.position
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = 10.dp.toPx()
            val x = (size.width - w) / 2f
            val top = 9.dp.toPx()
            val trackH = size.height - 18.dp.toPx()
            val clamped = value.coerceIn(0f, 1f)
            val usable = (trackH - 4.dp.toPx()).coerceAtLeast(1f)
            val ty = top + 2.dp.toPx() + (1f - clamped) * usable
            val trackBg = if (palette.isDark) Color(0xFF252833) else Color(0xF8FFFFFF)
            val onSavedNotch = notchNorms.any { kotlin.math.abs(it - clamped) <= 0.032f }

            // Subtle drop shadow behind track capsule
            drawRoundRect(
                color = Color(0x16000000),
                topLeft = Offset(x, top + 1.5.dp.toPx()),
                size = Size(w, trackH),
                cornerRadius = CornerRadius(w / 2f),
            )

            // Clip inner fill cleanly inside rounded pill
            val pillPath = Path().apply {
                addRoundRect(
                    RoundRect(
                        rect = Rect(x, top, x + w, top + trackH),
                        cornerRadius = CornerRadius(w / 2f, w / 2f),
                    )
                )
            }
            clipPath(pillPath) {
                drawRect(trackBg, Offset(x, top), Size(w, trackH))
                // Subtle frosted active fill up to thumb (matches 121638 clean rail)
                val fillTop = ty.coerceIn(top, top + trackH)
                drawRect(
                    color = if (palette.isDark) Color(0x38F5F6F8) else Color(0x1C141418),
                    topLeft = Offset(x, fillTop),
                    size = Size(w, (top + trackH - fillTop).coerceAtLeast(0f)),
                )
            }

            // Crisp hairline border
            drawRoundRect(
                color = palette.border,
                topLeft = Offset(x, top),
                size = Size(w, trackH),
                cornerRadius = CornerRadius(w / 2f),
                style = Stroke(1.dp.toPx()),
            )

            // Saved magnetic memory notches on track edge
            notchNorms.forEach { n ->
                val ny = top + 2.dp.toPx() + (1f - n.coerceIn(0f, 1f)) * usable
                val matched = kotlin.math.abs(n - clamped) <= 0.032f
                drawLine(
                    color = if (matched) palette.accent else palette.accent.copy(alpha = 0.78f),
                    start = Offset(x - if (matched) 5.dp.toPx() else 3.5.dp.toPx(), ny),
                    end = Offset(x + w + if (matched) 5.dp.toPx() else 3.5.dp.toPx(), ny),
                    strokeWidth = if (matched) 2.6.dp.toPx() else 2.1.dp.toPx(),
                    cap = StrokeCap.Round,
                )
            }

            // Crisp circular thumb with shadow + bold ring (fills accent when sitting on a saved preset)
            val thumbR = 9.dp.toPx()
            drawCircle(Color(0x22000000), thumbR + 1.dp.toPx(), Offset(size.width / 2f, ty + 1.5.dp.toPx()))
            drawCircle(if (onSavedNotch) palette.accent else Color.White, thumbR, Offset(size.width / 2f, ty))
            drawCircle(
                color = if (onSavedNotch) Color.White else if (palette.isDark) Color(0xFFF5F6F8) else Color(0xFF141418),
                radius = thumbR,
                center = Offset(size.width / 2f, ty),
                style = Stroke(2.2.dp.toPx()),
            )
        }
    }
}

@Composable
private fun ScreenshotOpacitySlider(
    value: Float,
    notchNorms: List<Float>,
    palette: StudioPalette,
    onDragActive: (Boolean) -> Unit,
    onFineMode: (Boolean) -> Unit,
    onNotchSnap: () -> Unit,
    onDoubleTapNotch: () -> Unit,
    onChange: (Float) -> Unit,
) {
    val latestValue by rememberUpdatedState(value)
    val latestNotches by rememberUpdatedState(notchNorms)
    var lastSnappedNotch by remember { mutableStateOf<Float?>(null) }

    fun applyMagneticSnap(raw: Float): Float {
        val hit = latestNotches.minByOrNull { kotlin.math.abs(it - raw) }
        return if (hit != null && kotlin.math.abs(hit - raw) <= 0.032f) {
            if (lastSnappedNotch != hit) {
                lastSnappedNotch = hit
                onNotchSnap()
            }
            hit
        } else {
            lastSnappedNotch = null
            raw
        }
    }

    Box(
        modifier = Modifier
            .width(38.dp)
            .height(132.dp)
            .pointerInput(Unit) {
                val pad = 11.dp.toPx()
                val dragSlop = 6.dp.toPx()
                val thumbTapRadius = 18.dp.toPx()
                val notchTapRadius = 11.dp.toPx()
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    val usable = (size.height - pad * 2f).coerceAtLeast(1f)
                    val startThumbY = pad + (1f - latestValue.coerceIn(0f, 1f)) * usable
                    val tappedThumb = kotlin.math.abs(down.position.y - startThumbY) <= thumbTapRadius
                    val startPos = down.position
                    var prevPos = down.position
                    var accumVal = latestValue
                    var isDragging = false

                    while (true) {
                        val ev = awaitPointerEvent()
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ch.pressed) {
                            ch.consume()
                            if (isDragging) {
                                onDragActive(false)
                                onFineMode(false)
                            } else {
                                val tappedNotch = latestNotches.minByOrNull { n ->
                                    val ny = pad + (1f - n.coerceIn(0f, 1f)) * usable
                                    kotlin.math.abs(down.position.y - ny)
                                }
                                val tappedNotchDist = tappedNotch?.let { n ->
                                    val ny = pad + (1f - n.coerceIn(0f, 1f)) * usable
                                    kotlin.math.abs(down.position.y - ny)
                                } ?: Float.MAX_VALUE
                                if (tappedThumb) {
                                    onDragActive(true)
                                    onDoubleTapNotch()
                                    onDragActive(false)
                                } else if (tappedNotch != null && tappedNotchDist <= notchTapRadius) {
                                    onDragActive(true)
                                    if (kotlin.math.abs(latestValue - tappedNotch) <= 0.032f) {
                                        onDoubleTapNotch()
                                    } else {
                                        onNotchSnap()
                                        onChange(tappedNotch)
                                    }
                                    onDragActive(false)
                                } else {
                                    val raw = (1f - (down.position.y - pad) / usable).coerceIn(0f, 1f)
                                    onDragActive(true)
                                    onChange(applyMagneticSnap(raw))
                                    onDragActive(false)
                                }
                            }
                            break
                        }
                        val moveDist = kotlin.math.hypot(ch.position.x - startPos.x, ch.position.y - startPos.y)
                        if (!isDragging && moveDist > dragSlop) {
                            isDragging = true
                            accumVal = latestValue
                            onDragActive(true)
                        }
                        if (isDragging) {
                            ch.consume()
                            val dragDy = ch.position.y - prevPos.y
                            val horizDist = kotlin.math.abs(ch.position.x - size.width * 0.5f)
                            val fine = horizDist > 46.dp.toPx()
                            onFineMode(fine)
                            val nextRaw = if (fine) {
                                accumVal = (accumVal - (dragDy / usable) * 0.24f).coerceIn(0f, 1f)
                                accumVal
                            } else {
                                val direct = (1f - (ch.position.y - pad) / usable).coerceIn(0f, 1f)
                                accumVal = direct
                                direct
                            }
                            onChange(if (fine) nextRaw else applyMagneticSnap(nextRaw))
                        }
                        prevPos = ch.position
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = 10.dp.toPx()
            val x = (size.width - w) / 2f
            val top = 9.dp.toPx()
            val trackH = size.height - 18.dp.toPx()
            val clamped = value.coerceIn(0f, 1f)
            val usable = (trackH - 4.dp.toPx()).coerceAtLeast(1f)
            val ty = top + 2.dp.toPx() + (1f - clamped) * usable

            // Subtle drop shadow behind track capsule
            drawRoundRect(
                color = Color(0x16000000),
                topLeft = Offset(x, top + 1.5.dp.toPx()),
                size = Size(w, trackH),
                cornerRadius = CornerRadius(w / 2f),
            )

            // Strictly pill-clipped checkerboard + opacity gradient + top veil
            val pillPath = Path().apply {
                addRoundRect(
                    RoundRect(
                        rect = Rect(x, top, x + w, top + trackH),
                        cornerRadius = CornerRadius(w / 2f, w / 2f),
                    )
                )
            }
            val cLight = if (palette.isDark) Color(0xFF1E212B) else Color(0xFFFFFFFF)
            val cDark = if (palette.isDark) Color(0xFF323747) else Color(0xFFCDD2DA)
            clipPath(pillPath) {
                val cell = 5.dp.toPx()
                var cy = top
                var row = 0
                while (cy < top + trackH) {
                    val ch = minOf(cell, top + trackH - cy)
                    drawRect(if (row % 2 == 0) cDark else cLight, Offset(x, cy), Size(w / 2f, ch))
                    drawRect(if (row % 2 == 1) cDark else cLight, Offset(x + w / 2f, cy), Size(w / 2f, ch))
                    cy += cell
                    row++
                }
                // Vertical pigment opacity gradient (opaque charcoal top -> clear bottom)
                drawRect(
                    brush = Brush.verticalGradient(
                        colors = listOf(
                            if (palette.isDark) Color(0xE8F5F6F8) else Color(0xE0141418),
                            if (palette.isDark) Color(0x55F5F6F8) else Color(0x55141418),
                            Color.Transparent,
                        ),
                        startY = top,
                        endY = top + trackH,
                    ),
                    topLeft = Offset(x, top),
                    size = Size(w, trackH),
                )
                // Soft veil above thumb showing unused opacity headroom
                val veilH = (ty - top).coerceAtLeast(0f)
                if (veilH > 0.5f) {
                    drawRect(
                        color = if (palette.isDark) Color(0x881B1D24) else Color(0x99FFFFFF),
                        topLeft = Offset(x, top),
                        size = Size(w, veilH),
                    )
                }
            }

            // Crisp outer hairline border
            drawRoundRect(
                color = palette.border,
                topLeft = Offset(x, top),
                size = Size(w, trackH),
                cornerRadius = CornerRadius(w / 2f),
                style = Stroke(1.dp.toPx()),
            )

            // Saved magnetic memory notches on track edge
            val onSavedNotch = notchNorms.any { kotlin.math.abs(it - clamped) <= 0.032f }
            notchNorms.forEach { n ->
                val ny = top + 2.dp.toPx() + (1f - n.coerceIn(0f, 1f)) * usable
                val matched = kotlin.math.abs(n - clamped) <= 0.032f
                drawLine(
                    color = if (matched) palette.accent else palette.accent.copy(alpha = 0.78f),
                    start = Offset(x - if (matched) 5.dp.toPx() else 3.5.dp.toPx(), ny),
                    end = Offset(x + w + if (matched) 5.dp.toPx() else 3.5.dp.toPx(), ny),
                    strokeWidth = if (matched) 2.6.dp.toPx() else 2.1.dp.toPx(),
                    cap = StrokeCap.Round,
                )
            }

            // Crisp circular thumb with shadow + bold ring (fills accent when sitting on a saved preset)
            val thumbR = 9.dp.toPx()
            drawCircle(Color(0x22000000), thumbR + 1.dp.toPx(), Offset(size.width / 2f, ty + 1.5.dp.toPx()))
            drawCircle(if (onSavedNotch) palette.accent else Color.White, thumbR, Offset(size.width / 2f, ty))
            drawCircle(
                color = if (onSavedNotch) Color.White else if (palette.isDark) Color(0xFFF5F6F8) else Color(0xFF141418),
                radius = thumbR,
                center = Offset(size.width / 2f, ty),
                style = Stroke(2.2.dp.toPx()),
            )
        }
    }
}


@Composable
private fun VerticalDockToolGlyph(
    brushId: String,
    color: Color,
    activePigment: Color,
    isActive: Boolean,
    isDark: Boolean,
) {
    WebappToolFamilyGlyph(
        family = brushIdToWebappFamily(brushId),
        active = isActive,
        accentColor = if (isActive && brushId != "eraser" && brushId != "blend") activePigment else null,
        strokeColor = color,
        isDark = isDark,
        modifier = Modifier.size(width = 22.dp, height = 39.dp),
    )
}

@Composable
private fun MoreDotsGlyph(color: Color) {
    Canvas(modifier = Modifier.size(width = 24.dp, height = 12.dp)) {
        val r = 2.1.dp.toPx()
        val cy = size.height / 2f
        drawCircle(color, r, Offset(size.width * 0.20f, cy))
        drawCircle(color, r, Offset(size.width * 0.50f, cy))
        drawCircle(color, r, Offset(size.width * 0.80f, cy))
    }
}

@Composable
private fun EyedropperGlyph(color: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val sw = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        // Diagonal glass dropper barrel
        val barrel = Path().apply {
            moveTo(w * 0.16f, h * 0.84f)
            lineTo(w * 0.26f, h * 0.64f)
            lineTo(w * 0.62f, h * 0.28f)
            lineTo(w * 0.72f, h * 0.38f)
            lineTo(w * 0.36f, h * 0.74f)
            close()
        }
        drawPath(barrel, color, style = sw)
        // Collar ring
        drawLine(color, Offset(w * 0.56f, h * 0.22f), Offset(w * 0.78f, h * 0.44f), strokeWidth = 1.8.dp.toPx(), cap = StrokeCap.Round)
        // Rubber bulb at top-right
        drawCircle(color, w * 0.13f, Offset(w * 0.77f, h * 0.23f), style = sw)
    }
}

@Composable
private fun SparkleGlyph(color: Color) {
    Canvas(modifier = Modifier.size(22.dp)) {
        val w = size.width
        val h = size.height
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        // Main 4-point sparkle
        val star = Path().apply {
            moveTo(w * 0.48f, h * 0.14f)
            lineTo(w * 0.57f, h * 0.44f)
            lineTo(w * 0.86f, h * 0.52f)
            lineTo(w * 0.57f, h * 0.60f)
            lineTo(w * 0.48f, h * 0.88f)
            lineTo(w * 0.39f, h * 0.60f)
            lineTo(w * 0.12f, h * 0.52f)
            lineTo(w * 0.39f, h * 0.44f)
            close()
        }
        drawPath(star, color, style = sw)
        // Small upper-right + glint
        drawLine(color, Offset(w * 0.80f, h * 0.12f), Offset(w * 0.80f, h * 0.28f), strokeWidth = 1.4.dp.toPx(), cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.72f, h * 0.20f), Offset(w * 0.88f, h * 0.20f), strokeWidth = 1.4.dp.toPx(), cap = StrokeCap.Round)
        // Tiny lower-left dot
        drawCircle(color, 1.5.dp.toPx(), Offset(w * 0.20f, h * 0.78f))
    }
}

@Composable
internal fun ChevronGlyph(direction: String, color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            when (direction) {
                "left" -> { moveTo(w * 0.65f, h * 0.22f); lineTo(w * 0.32f, h * 0.50f); lineTo(w * 0.65f, h * 0.78f) }
                "right" -> { moveTo(w * 0.35f, h * 0.22f); lineTo(w * 0.68f, h * 0.50f); lineTo(w * 0.35f, h * 0.78f) }
                "up" -> { moveTo(w * 0.22f, h * 0.65f); lineTo(w * 0.50f, h * 0.32f); lineTo(w * 0.78f, h * 0.65f) }
                else -> { moveTo(w * 0.22f, h * 0.35f); lineTo(w * 0.50f, h * 0.68f); lineTo(w * 0.78f, h * 0.35f) }
            }
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
private fun UndoRedoGlyph(isRedo: Boolean, color: Color) {
    Canvas(modifier = Modifier.size(22.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 2.0.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            if (!isRedo) {
                moveTo(w * 0.36f, h * 0.20f); lineTo(w * 0.14f, h * 0.42f); lineTo(w * 0.36f, h * 0.64f)
                moveTo(w * 0.16f, h * 0.42f); lineTo(w * 0.62f, h * 0.42f)
                cubicTo(w * 0.88f, h * 0.42f, w * 0.88f, h * 0.82f, w * 0.60f, h * 0.82f)
            } else {
                moveTo(w * 0.64f, h * 0.20f); lineTo(w * 0.86f, h * 0.42f); lineTo(w * 0.64f, h * 0.64f)
                moveTo(w * 0.84f, h * 0.42f); lineTo(w * 0.38f, h * 0.42f)
                cubicTo(w * 0.12f, h * 0.42f, w * 0.12f, h * 0.82f, w * 0.40f, h * 0.82f)
            }
        }
        drawPath(path, color, style = sw)
    }
}

@Composable
private fun LayersGlyph(color: Color) {
    Canvas(modifier = Modifier.size(21.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.75.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val top = Path().apply {
            moveTo(w * 0.50f, h * 0.14f); lineTo(w * 0.88f, h * 0.35f)
            lineTo(w * 0.50f, h * 0.56f); lineTo(w * 0.12f, h * 0.35f); close()
        }
        drawPath(top, color, style = sw)
        val mid = Path().apply {
            moveTo(w * 0.13f, h * 0.56f); lineTo(w * 0.50f, h * 0.76f); lineTo(w * 0.87f, h * 0.56f)
        }
        drawPath(mid, color, style = sw)
        val bot = Path().apply {
            moveTo(w * 0.13f, h * 0.73f); lineTo(w * 0.50f, h * 0.92f); lineTo(w * 0.87f, h * 0.73f)
        }
        drawPath(bot, color, style = sw)
    }
}

@Composable
internal fun GridGlyph(color: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val s = size.width * 0.35f; val g = size.width * 0.10f
        val sw = Stroke(width = 1.75.dp.toPx(), join = StrokeJoin.Round)
        val cr = CornerRadius(2.2.dp.toPx())
        drawRoundRect(color, Offset(g, g), Size(s, s), cr, style = sw)
        drawRoundRect(color, Offset(size.width - g - s, g), Size(s, s), cr, style = sw)
        drawRoundRect(color, Offset(g, size.height - g - s), Size(s, s), cr, style = sw)
        drawRoundRect(color, Offset(size.width - g - s, size.height - g - s), Size(s, s), cr, style = sw)
    }
}

@Composable
private fun ContextToolSubBar(
    state: StudioUiState,
    palette: StudioPalette,
    onSelectToolMode: (ToolMode) -> Unit,
    onSetFillTolerance: (Float) -> Unit,
    onUpdatePrecisionShape: (PrecisionShapeState) -> Unit,
    onSetLiquify: (Int, Float, Float) -> Unit,
    onInvertSelection: () -> Unit,
    onClearSelection: () -> Unit,
    onDeleteSelection: () -> Unit,
    onFillSelection: () -> Unit,
    onCopySelection: () -> Unit,
    onCutSelection: () -> Unit,
    onPasteClipboard: () -> Unit,
    onApplyTransform: (Float, Float, Float, Float, Float) -> Unit,
    onFlipLayerHorizontal: () -> Unit,
    onFlipLayerVertical: () -> Unit,
) {
    Row(
        modifier = Modifier
            .shadow(8.dp, RoundedCornerShape(14.dp))
            .clip(RoundedCornerShape(14.dp))
            .background(palette.panelBg)
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        when (state.toolMode) {
            ToolMode.FILL -> {
                Text("Tol ${(state.fillTolerance * 100).roundToInt()}%", fontSize = 11.sp, color = palette.textPrimary)
                Slider(
                    value = state.fillTolerance,
                    onValueChange = onSetFillTolerance,
                    valueRange = 0.02f..0.65f,
                    modifier = Modifier.width(120.dp).height(24.dp),
                    colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                )
                StudioChip(label = "Done", selected = true, palette = palette, onClick = { onSelectToolMode(ToolMode.BRUSH) })
            }
            ToolMode.SHAPE -> {
                StudioCatalog.PRECISION_SHAPE_LABELS.forEachIndexed { idx, label ->
                    StudioChip(
                        label = label,
                        selected = state.precisionShape.kind == idx,
                        palette = palette,
                        onClick = { onUpdatePrecisionShape(state.precisionShape.copy(kind = idx)) },
                    )
                }
                StudioChip(
                    label = if (state.precisionShape.fillEnabled) "Fill ON" else "Fill OFF",
                    selected = state.precisionShape.fillEnabled,
                    palette = palette,
                    onClick = { onUpdatePrecisionShape(state.precisionShape.copy(fillEnabled = !state.precisionShape.fillEnabled)) },
                )
                StudioChip(
                    label = if (state.precisionShape.strokeEnabled) "Stroke ON" else "Stroke OFF",
                    selected = state.precisionShape.strokeEnabled,
                    palette = palette,
                    onClick = { onUpdatePrecisionShape(state.precisionShape.copy(strokeEnabled = !state.precisionShape.strokeEnabled)) },
                )
                StudioChip(label = "Done", selected = true, palette = palette, onClick = { onSelectToolMode(ToolMode.BRUSH) })
            }
            ToolMode.LIQUIFY -> {
                StudioCatalog.LIQUIFY_LABELS.forEachIndexed { idx, label ->
                    StudioChip(
                        label = label,
                        selected = state.liquifyMode == idx,
                        palette = palette,
                        onClick = { onSetLiquify(idx, state.liquifyRadius, state.liquifyStrength) },
                    )
                }
                Slider(
                    value = state.liquifyRadius,
                    onValueChange = { onSetLiquify(state.liquifyMode, it, state.liquifyStrength) },
                    valueRange = 40f..360f,
                    modifier = Modifier.width(86.dp).height(24.dp),
                    colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                )
                StudioChip(label = "Done", selected = true, palette = palette, onClick = { onSelectToolMode(ToolMode.BRUSH) })
            }
            ToolMode.SELECT_RECT, ToolMode.SELECT_ELLIPSE, ToolMode.SELECT_LASSO, ToolMode.SELECT_WAND -> {
                StudioChip(label = "Rect", selected = state.toolMode == ToolMode.SELECT_RECT, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_RECT) })
                StudioChip(label = "Ellipse", selected = state.toolMode == ToolMode.SELECT_ELLIPSE, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_ELLIPSE) })
                StudioChip(label = "Lasso", selected = state.toolMode == ToolMode.SELECT_LASSO, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_LASSO) })
                StudioChip(label = "Wand", selected = state.toolMode == ToolMode.SELECT_WAND, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_WAND) })
                if (state.hasSelection) {
                    StudioChip(label = "Invert", selected = state.selectionInverted, palette = palette, onClick = onInvertSelection)
                    StudioChip(label = "Copy", selected = false, palette = palette, onClick = onCopySelection)
                    StudioChip(label = "Cut", selected = false, palette = palette, onClick = onCutSelection)
                    StudioChip(label = "Fill", selected = false, palette = palette, onClick = onFillSelection)
                    StudioChip(label = "Delete", selected = false, palette = palette, onClick = onDeleteSelection)
                    StudioChip(label = "Clear", selected = false, palette = palette, onClick = onClearSelection)
                }
                if (state.hasClipboard) {
                    StudioChip(label = "Paste", selected = false, palette = palette, onClick = onPasteClipboard)
                }
                StudioChip(label = "Done", selected = true, palette = palette, onClick = { onSelectToolMode(ToolMode.BRUSH) })
            }
            ToolMode.TRANSFORM -> {
                StudioChip(label = "Flip H", selected = false, palette = palette, onClick = onFlipLayerHorizontal)
                StudioChip(label = "Flip V", selected = false, palette = palette, onClick = onFlipLayerVertical)
                StudioChip(label = "-90°", selected = false, palette = palette, onClick = { onApplyTransform(0f, 0f, 1f, 1f, -90f) })
                StudioChip(label = "+90°", selected = false, palette = palette, onClick = { onApplyTransform(0f, 0f, 1f, 1f, 90f) })
                StudioChip(label = "110%", selected = false, palette = palette, onClick = { onApplyTransform(0f, 0f, 1.1f, 1.1f, 0f) })
                StudioChip(label = "90%", selected = false, palette = palette, onClick = { onApplyTransform(0f, 0f, 0.9f, 0.9f, 0f) })
                StudioChip(label = "Done", selected = true, palette = palette, onClick = { onSelectToolMode(ToolMode.BRUSH) })
            }
            ToolMode.EYEDROPPER -> {
                Text("Drag to sample • release to pick", fontSize = 11.sp, color = palette.textPrimary)
            }
            ToolMode.BRUSH -> {
                if (state.hasSelection) {
                    Text("Selection:", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.accent)
                    StudioChip(label = "Invert", selected = state.selectionInverted, palette = palette, onClick = onInvertSelection)
                    StudioChip(label = "Fill", selected = false, palette = palette, onClick = onFillSelection)
                    StudioChip(label = "Delete", selected = false, palette = palette, onClick = onDeleteSelection)
                    StudioChip(label = "Clear", selected = false, palette = palette, onClick = onClearSelection)
                }
            }
        }
    }
}

@Composable
private fun RightStudioDrawer(
    state: StudioUiState,
    palette: StudioPalette,
    profile: ArtistModeProfile,
    onSelectTab: (DrawerTab) -> Unit,
    onSetActiveLayer: (Int) -> Unit,
    onCreateLayer: () -> Unit,
    onDuplicateLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onClearLayer: (Int) -> Unit,
    onMergeLayerDown: (Int) -> Unit,
    onMergeVisibleLayers: () -> Unit,
    onFlattenAllLayers: () -> Unit,
    onReorderLayer: (Int, Int) -> Unit,
    onSetLayerVisible: (Int, Boolean) -> Unit,
    onSetLayerOpacity: (Int, Float) -> Unit,
    onSetLayerBlendMode: (Int, Int) -> Unit,
    onSetLayerAlphaLock: (Int, Boolean) -> Unit,
    onSetLayerClipped: (Int, Boolean) -> Unit,
    onFlipLayerHorizontal: (Int) -> Unit,
    onFlipLayerVertical: (Int) -> Unit,
    onSetPaperPreset: (Int) -> Unit,
    onSetPaperStrength: (Float) -> Unit,
    onSetBackground: (Int, Boolean) -> Unit,
    onSetSymmetryMode: (Int) -> Unit,
    onSetPerspectiveGuide: (Int, Float) -> Unit,
    onResizeCanvas: (Int, Int) -> Unit,
    onUpscaleCanvas2x: () -> Unit = {},
    onFitCanvas: () -> Unit,
    onToggleViewFlipX: () -> Unit,
    onOpenEffects: () -> Unit,
    onExport: (ExportFormat, Boolean) -> Unit,
    ext: StudioExtendedCallbacks = StudioExtendedCallbacks(),
    onClose: () -> Unit = {},
    onOpenHelp: () -> Unit = {},
    onToggleVectorInk: () -> Unit = {},
) {
    var peekSheet by remember { mutableStateOf(false) }
    var expandedSettingsLayerId by remember { mutableIntStateOf(-1) }
    val sheetAlpha by animateFloatAsState(
        targetValue = if (peekSheet) 0.24f else 0.98f,
        animationSpec = tween(durationMillis = 180),
        label = "layerSheetPeek",
    )
    val sheetShape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp, bottomStart = 18.dp, bottomEnd = 18.dp)
    val inkDark = Color(0xFF141418)
    val terracotta = Color(0xFFE85D3F)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .widthIn(max = 480.dp)
            .fillMaxHeight(0.68f)
            .graphicsLayer { alpha = sheetAlpha }
            .shadow(20.dp, sheetShape)
            .clip(sheetShape)
            .background(palette.panelStrong)
            .border(1.dp, palette.border, sheetShape),
    ) {
        // Top chrome row: collapse chevron | grab pill | peek eye
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .clickable(onClick = onClose),
                contentAlignment = Alignment.Center,
            ) {
                ChevronGlyph(direction = "down", color = palette.textSecondary, modifier = Modifier.size(16.dp))
            }
            Box(
                modifier = Modifier
                    .width(42.dp)
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(palette.border.copy(alpha = 0.85f)),
            )
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(if (peekSheet) palette.accentSoft else Color.Transparent)
                    .clickable { peekSheet = !peekSheet },
                contentAlignment = Alignment.Center,
            ) {
                LayerEyeGlyph(visible = !peekSheet, color = if (peekSheet) terracotta else palette.textSecondary, modifier = Modifier.size(18.dp))
            }
        }

        // Header row: ?  Layers 1/16    [wand]  [×]
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(26.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onOpenHelp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("?", fontSize = 16.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                }
                Text(
                    when (state.drawerTab) {
                        DrawerTab.LAYERS -> "Layers"
                        DrawerTab.PAPER -> "Paper"
                        DrawerTab.CANVAS -> "Canvas"
                        DrawerTab.EXPORT -> "Export"
                    },
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                )
                if (state.drawerTab == DrawerTab.LAYERS) {
                    Text(
                        "${state.layers.size}/16",
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                        color = palette.textSecondary,
                    )
                }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onOpenEffects),
                    contentAlignment = Alignment.Center,
                ) {
                    LayerMagicWandGlyph(color = terracotta, modifier = Modifier.size(19.dp))
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    CloseGlyph(color = palette.textPrimary, modifier = Modifier.size(17.dp))
                }
            }
        }

        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.65f)))

        // Show compact tab bar when viewing Paper / Canvas / Export (or allow switching back to Layers cleanly)
        if (state.drawerTab != DrawerTab.LAYERS) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                DrawerTab.values().forEach { tab ->
                    StudioChip(
                        label = tab.name.lowercase().replaceFirstChar { it.uppercase() },
                        selected = state.drawerTab == tab,
                        palette = palette,
                        onClick = { onSelectTab(tab) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        when (state.drawerTab) {
            DrawerTab.LAYERS -> {
                val activeLayer = state.layers.firstOrNull { it.id == state.snapshot.activeLayerId }
                    ?: state.layers.lastOrNull()

                // Active-layer Opacity slider, Blend pills & Alpha Lock / Duplicate / Clear pills
                if (activeLayer != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // Opacity slider row (matching 121950)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            LayerOpacityCirclesGlyph(color = inkDark, modifier = Modifier.size(20.dp))
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(28.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Slider(
                                    value = activeLayer.opacity.coerceIn(0f, 1f),
                                    onValueChange = { onSetLayerOpacity(activeLayer.id, it) },
                                    valueRange = 0f..1f,
                                    colors = SliderDefaults.colors(
                                        thumbColor = inkDark,
                                        activeTrackColor = Color(0xFFD5D4DA),
                                        inactiveTrackColor = Color(0xFFE4E3E8),
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            Text(
                                "${(activeLayer.opacity * 100).roundToInt()}%",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                fontFamily = FontFamily.Monospace,
                                color = palette.textPrimary,
                                modifier = Modifier.widthIn(min = 38.dp),
                            )
                        }

                        // Blend Mode horizontal pill row (active = solid dark ink #141418)
                        if (profile.showBlendModes && activeLayer.kind == NativeEngineBridge.LAYER_KIND_RASTER) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                NativeEngineBridge.BLEND_MODE_NAMES.forEachIndexed { bIdx, bName ->
                                    val isSelected = activeLayer.blendMode == bIdx
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (isSelected) inkDark else palette.panelStrong)
                                            .border(
                                                1.dp,
                                                if (isSelected) inkDark else palette.border,
                                                RoundedCornerShape(10.dp),
                                            )
                                            .clickable { onSetLayerBlendMode(activeLayer.id, bIdx) }
                                            .padding(horizontal = 13.dp, vertical = 7.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            bName,
                                            fontSize = 12.sp,
                                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                                            color = if (isSelected) Color.White else palette.textPrimary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }

                        // Action pill row: [Alpha Lock] [Duplicate] [Clear]
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (profile.showAlphaLockClip && activeLayer.kind == NativeEngineBridge.LAYER_KIND_RASTER) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (activeLayer.alphaLock) palette.accentSoft else palette.panelStrong)
                                        .border(
                                            1.dp,
                                            if (activeLayer.alphaLock) palette.accent.copy(alpha = 0.6f) else palette.border,
                                            RoundedCornerShape(10.dp),
                                        )
                                        .clickable { onSetLayerAlphaLock(activeLayer.id, !activeLayer.alphaLock) }
                                        .padding(horizontal = 13.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Text(
                                        "Alpha Lock",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = if (activeLayer.alphaLock) terracotta else palette.textPrimary,
                                    )
                                }
                            }
                            if (activeLayer.kind == NativeEngineBridge.LAYER_KIND_RASTER) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(palette.panelStrong)
                                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                        .clickable { onDuplicateLayer(activeLayer.id) }
                                        .padding(horizontal = 13.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    LayerDuplicateGlyph(color = palette.textPrimary, modifier = Modifier.size(13.dp))
                                    Text("Duplicate", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                                }
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(palette.panelStrong)
                                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                        .clickable { onClearLayer(activeLayer.id) }
                                        .padding(horizontal = 13.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    LayerClearDiamondGlyph(color = terracotta, modifier = Modifier.size(13.dp))
                                    Text("Clear", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                                }
                            }
                        }
                    }
                }

                // Hairline-framed 4-column creation strip: + Paint | Vector | Adjust | Group
                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.7f)))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .background(palette.surfaceMuted.copy(alpha = 0.45f)),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    // + Paint
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clickable(onClick = onCreateLayer),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                    ) {
                        Text("+", fontSize = 16.sp, fontWeight = FontWeight.Medium, color = terracotta)
                        Text("Paint", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    }
                    Box(modifier = Modifier.width(1.dp).fillMaxHeight().background(palette.border.copy(alpha = 0.7f)))
                    // Vector
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .background(if (state.vectorInkEnabled) palette.accentSoft else Color.Transparent)
                            .clickable(onClick = onToggleVectorInk),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                    ) {
                        LayerVectorNibGlyph(color = terracotta, modifier = Modifier.size(14.dp))
                        Text(
                            "Vector",
                            fontSize = 12.5.sp,
                            fontWeight = if (state.vectorInkEnabled) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (state.vectorInkEnabled) terracotta else palette.textPrimary,
                        )
                    }
                    Box(modifier = Modifier.width(1.dp).fillMaxHeight().background(palette.border.copy(alpha = 0.7f)))
                    // Adjust
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clickable { ext.onCreateAdjustmentLayer(NativeEngineBridge.ADJ_HSL) },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                    ) {
                        LayerAdjustSlidersGlyph(color = terracotta, modifier = Modifier.size(14.dp))
                        Text("Adjust", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    }
                    Box(modifier = Modifier.width(1.dp).fillMaxHeight().background(palette.border.copy(alpha = 0.7f)))
                    // Group
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clickable(onClick = ext.onCreateLayerGroup),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                    ) {
                        LayerFolderPlusGlyph(color = terracotta, modifier = Modifier.size(15.dp))
                        Text("Group", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    }
                }
                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.7f)))

                val groupsById = state.layers.filter { it.kind == NativeEngineBridge.LAYER_KIND_GROUP }.associateBy { it.id }
                val groupIds = groupsById.keys.toList()
                val displayLayers = state.layers.reversed().filter { l ->
                    l.groupId <= 0 || (groupsById[l.groupId]?.groupExpanded != false)
                }

                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    itemsIndexed(displayLayers, key = { _, l -> l.id }) { _, layer ->
                        val engineIdx = state.layers.indexOfFirst { it.id == layer.id }.coerceAtLeast(0)
                        val active = layer.id == state.snapshot.activeLayerId
                        val isGroup = layer.kind == NativeEngineBridge.LAYER_KIND_GROUP
                        val isAdj = layer.kind == NativeEngineBridge.LAYER_KIND_ADJUSTMENT
                        val showGearDrawer = expandedSettingsLayerId == layer.id || (active && isAdj)
                        val clipPrefix = if (layer.clipped && !isGroup) "↳ " else ""
                        val titleText = when {
                            isGroup -> "${if (layer.groupExpanded) "▾" else "▸"} Group ${layer.id}"
                            isAdj -> "${clipPrefix}Adj · ${NativeEngineBridge.ADJ_KIND_NAMES.getOrElse(layer.adjKind) { "HSL" }}"
                            else -> "${clipPrefix}Layer ${layer.id}"
                        }
                        val blendName = NativeEngineBridge.BLEND_MODE_NAMES.getOrElse(layer.blendMode) { "Normal" }
                        val metaTags = buildList {
                            add(if (isGroup) "Group" else if (isAdj) "Adjustment" else blendName)
                            add("${(layer.opacity * 100).roundToInt()}%")
                            if (layer.clipped) add("Clip")
                            if (layer.maskEditing) add("Mask Edit")
                            else if (layer.maskEnabled) add("Mask")
                        }.joinToString(" · ")
                        val rowIndentDp = (if (layer.groupId > 0 && !isGroup) 14.dp else 0.dp) + (if (layer.clipped && !isGroup) 10.dp else 0.dp)
                        val cardBg = if (active) Color(0xFFFCEEE9) else palette.panelStrong
                        val cardBorder = if (active) Color(0xFFF29F85) else palette.border

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = rowIndentDp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(if (palette.isDark && active) palette.accentSoft else cardBg)
                                .border(
                                    width = if (active) 1.2.dp else 1.dp,
                                    color = if (palette.isDark && active) palette.accent else cardBorder,
                                    shape = RoundedCornerShape(16.dp),
                                )
                                .clickable {
                                    if (isGroup) ext.onToggleLayerGroup(layer.id, 0, !layer.groupExpanded)
                                    else onSetActiveLayer(layer.id)
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                // Left eye visibility toggle
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .clickable { onSetLayerVisible(layer.id, !layer.visible) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    LayerEyeGlyph(
                                        visible = layer.visible,
                                        color = if (layer.visible) palette.textPrimary else palette.textSecondary.copy(alpha = 0.45f),
                                        modifier = Modifier.size(19.dp),
                                    )
                                }

                                // Rounded white thumbnail preview box (matching 121950)
                                Box(
                                    modifier = Modifier
                                        .size(44.dp)
                                        .shadow(3.dp, RoundedCornerShape(10.dp), clip = false)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (isGroup) palette.surfaceMuted else Color.White)
                                        .border(1.dp, palette.border.copy(alpha = 0.6f), RoundedCornerShape(10.dp)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    when {
                                        isGroup -> LayerFolderPlusGlyph(color = terracotta, modifier = Modifier.size(20.dp))
                                        isAdj -> LayerAdjustSlidersGlyph(color = terracotta, modifier = Modifier.size(20.dp))
                                        else -> {
                                            // Subtle miniature ink-stroke preview mark inside white sheet thumbnail
                                            Canvas(modifier = Modifier.fillMaxSize().padding(7.dp)) {
                                                val p = Path().apply {
                                                    moveTo(size.width * 0.25f, size.height * 0.22f)
                                                    quadraticTo(size.width * 0.48f, size.height * 0.48f, size.width * 0.42f, size.height * 0.80f)
                                                }
                                                drawPath(p, Color(0xFF4B4B55).copy(alpha = 0.35f), style = Stroke(width = 1.6f, cap = StrokeCap.Round))
                                            }
                                        }
                                    }
                                }

                                // Layer title + Normal · 100% metadata
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Text(
                                        titleText,
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (isAdj) terracotta else palette.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        metaTags,
                                        fontSize = 11.5.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = palette.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                // Right Alpha-Lock checkerboard-lock icon
                                if (!isGroup && !isAdj) {
                                    Box(
                                        modifier = Modifier
                                            .size(30.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(if (layer.alphaLock) palette.accent.copy(alpha = 0.14f) else Color.Transparent)
                                            .clickable { onSetLayerAlphaLock(layer.id, !layer.alphaLock) },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        LayerAlphaLockGlyph(
                                            locked = layer.alphaLock,
                                            color = if (layer.alphaLock) terracotta else palette.textPrimary,
                                            modifier = Modifier.size(19.dp),
                                        )
                                    }
                                }

                                // Right Gear settings button
                                Box(
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(if (showGearDrawer) palette.accent.copy(alpha = 0.14f) else Color.Transparent)
                                        .clickable {
                                            onSetActiveLayer(layer.id)
                                            expandedSettingsLayerId = if (expandedSettingsLayerId == layer.id) -1 else layer.id
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    LayerGearGlyph(
                                        color = if (showGearDrawer) terracotta else palette.textSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }

                            // Expandable inline layer settings (Adjustments, Clip, Mask, Group, Flip, Reorder, Merge, Delete)
                            if (showGearDrawer) {
                                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.5f)))
                                if (isAdj) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        for (ak in 1..5) {
                                            StudioChip(
                                                label = NativeEngineBridge.ADJ_KIND_NAMES.getOrElse(ak) { "Adj" },
                                                selected = layer.adjKind == ak,
                                                palette = palette,
                                                onClick = { ext.onUpdateLayerAdjustment(layer.id, ak, 0f, 0f, 0f) },
                                                modifier = Modifier,
                                            )
                                        }
                                        StudioChip(
                                            label = "Reset",
                                            selected = false,
                                            palette = palette,
                                            onClick = { ext.onUpdateLayerAdjustment(layer.id, layer.adjKind, 0f, 0f, 0f) },
                                            modifier = Modifier,
                                        )
                                    }
                                    val (l0, l1, l2) = when (layer.adjKind) {
                                        NativeEngineBridge.ADJ_BRIGHT_CONTRAST -> Triple("Brightness", "Contrast", "Exposure")
                                        NativeEngineBridge.ADJ_COLOR_BALANCE -> Triple("Cyan/Red", "Mag/Green", "Yel/Blue")
                                        NativeEngineBridge.ADJ_CURVES -> Triple("Contrast", "Midtones", "Fade")
                                        NativeEngineBridge.ADJ_VIGNETTE -> Triple("Amount", "Radius", "Softness")
                                        else -> Triple("Hue", "Saturation", "Lightness")
                                    }
                                    LabeledSlider(l0, String.format("%.2f", layer.adjP0), layer.adjP0, -1f..1f, palette, {
                                        ext.onUpdateLayerAdjustment(layer.id, layer.adjKind, it, layer.adjP1, layer.adjP2)
                                    })
                                    LabeledSlider(l1, String.format("%.2f", layer.adjP1), layer.adjP1, -1f..1f, palette, {
                                        ext.onUpdateLayerAdjustment(layer.id, layer.adjKind, layer.adjP0, it, layer.adjP2)
                                    })
                                    LabeledSlider(l2, String.format("%.2f", layer.adjP2), layer.adjP2, -1f..1f, palette, {
                                        ext.onUpdateLayerAdjustment(layer.id, layer.adjKind, layer.adjP0, layer.adjP1, it)
                                    })
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    if (!isGroup && !isAdj) {
                                        if (profile.showAlphaLockClip) {
                                            StudioChip(label = "Clip", selected = layer.clipped, palette = palette, onClick = { onSetLayerClipped(layer.id, !layer.clipped) }, modifier = Modifier)
                                        }
                                        StudioChip(
                                            label = if (layer.maskEditing) "Mask Edit" else "Mask",
                                            selected = layer.maskEnabled,
                                            palette = palette,
                                            onClick = {
                                                if (!layer.maskEnabled) ext.onSetLayerMaskMode(layer.id, true, true)
                                                else if (layer.maskEditing) ext.onSetLayerMaskMode(layer.id, true, false)
                                                else ext.onSetLayerMaskMode(layer.id, false, false)
                                            },
                                            modifier = Modifier,
                                        )
                                        if (layer.maskEnabled) {
                                            StudioChip(label = "Inv Mask", selected = false, palette = palette, onClick = { ext.onClearOrInvertLayerMask(layer.id, true) }, modifier = Modifier)
                                            StudioChip(label = "Clr Mask", selected = false, palette = palette, onClick = { ext.onClearOrInvertLayerMask(layer.id, false) }, modifier = Modifier)
                                        }
                                        if (groupIds.isNotEmpty()) {
                                            val curIdx = groupIds.indexOf(layer.groupId)
                                            val nextGrp = when {
                                                curIdx < 0 -> groupIds.first()
                                                curIdx + 1 < groupIds.size -> groupIds[curIdx + 1]
                                                else -> 0
                                            }
                                            StudioChip(
                                                label = if (layer.groupId > 0) "Grp ${layer.groupId} ↻" else "+ Group",
                                                selected = layer.groupId > 0,
                                                palette = palette,
                                                onClick = { ext.onToggleLayerGroup(layer.id, nextGrp, true) },
                                                modifier = Modifier,
                                            )
                                        }
                                        StudioChip(label = "Flip H", selected = false, palette = palette, onClick = { onFlipLayerHorizontal(layer.id) }, modifier = Modifier)
                                        StudioChip(label = "Flip V", selected = false, palette = palette, onClick = { onFlipLayerVertical(layer.id) }, modifier = Modifier)
                                    } else if (isAdj && profile.showAlphaLockClip) {
                                        StudioChip(label = "Clip", selected = layer.clipped, palette = palette, onClick = { onSetLayerClipped(layer.id, !layer.clipped) }, modifier = Modifier)
                                    }
                                    if (engineIdx > 0) {
                                        StudioChip(label = "Down", selected = false, palette = palette, onClick = { onReorderLayer(engineIdx, engineIdx - 1) }, modifier = Modifier)
                                        if (!isAdj && !isGroup) {
                                            StudioChip(label = "Merge ↓", selected = false, palette = palette, onClick = { onMergeLayerDown(layer.id) }, modifier = Modifier)
                                        }
                                    }
                                    if (engineIdx < state.layers.size - 1) {
                                        StudioChip(label = "Up", selected = false, palette = palette, onClick = { onReorderLayer(engineIdx, engineIdx + 1) }, modifier = Modifier)
                                    }
                                    if (profile.showLayerMerge && state.layers.size > 1) {
                                        StudioChip(label = "Merge Vis", selected = false, palette = palette, onClick = onMergeVisibleLayers, modifier = Modifier)
                                        StudioChip(label = "Flatten", selected = false, palette = palette, onClick = onFlattenAllLayers, modifier = Modifier)
                                    }
                                    if (state.layers.size > 1) {
                                        StudioChip(label = "Delete", selected = false, palette = palette, onClick = { onDeleteLayer(layer.id) }, modifier = Modifier)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            DrawerTab.PAPER -> {
                val activePaperBgLabel = remember(state.snapshot.bgArgb, state.snapshot.bgTransparent) {
                    if (state.snapshot.bgTransparent) "Transparent"
                    else StudioCatalog.CANVAS_BG_SWATCHES.firstOrNull {
                        !it.isTransparent && (it.argb and 0xFFFFFF) == (state.snapshot.bgArgb and 0xFFFFFF)
                    }?.label ?: String.format("#%06X", state.snapshot.bgArgb and 0xFFFFFF)
                }
                val activeStockLabel = remember(state.snapshot.paperPreset) {
                    StudioCatalog.PAPER_STOCKS.firstOrNull { it.id == state.snapshot.paperPreset }?.label
                        ?: "Plain Smooth"
                }

                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Live Paper Summary Card + 1-Tap Watercolor Paper Preset (matches CanvasSetupPopover.tsx)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .border(1.dp, palette.border, RoundedCornerShape(10.dp)),
                        ) {
                            if (state.snapshot.bgTransparent) {
                                CheckerboardSwatchCanvas(modifier = Modifier.fillMaxSize(), cellDp = 5f)
                            } else {
                                Box(modifier = Modifier.fillMaxSize().background(Color(state.snapshot.bgArgb)))
                            }
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                activePaperBgLabel,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                "$activeStockLabel surface",
                                fontSize = 10.sp,
                                color = palette.textSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(9.dp))
                                .background(if (palette.isDark) palette.accent else Color(0xFF141418))
                                .clickable {
                                    onSetBackground(0xFFF7F3EA.toInt(), false)
                                    onSetPaperPreset(NativeEngineBridge.PAPER_COLD_PRESS)
                                    onSetPaperStrength(0.75f)
                                }
                                .padding(horizontal = 9.dp, vertical = 6.dp),
                        ) {
                            Text("Watercolor", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                    }

                    // Paper Color: Header + Use Brush + 6x2 Web Swatch Grid (11 grounds + Clear checkerboard)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Paper Color", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(8.dp))
                                .clickable { onSetBackground(state.colorArgb, false) }
                                .padding(horizontal = 7.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .clip(CircleShape)
                                    .background(Color(state.colorArgb))
                                    .border(0.75.dp, palette.border, CircleShape),
                            )
                            Text("Use Brush", fontSize = 10.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioCatalog.CANVAS_BG_SWATCHES.chunked(6).forEach { rowSwatches ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                rowSwatches.forEach { sw ->
                                    val selected = if (sw.isTransparent) {
                                        state.snapshot.bgTransparent
                                    } else {
                                        !state.snapshot.bgTransparent &&
                                            (state.snapshot.bgArgb and 0xFFFFFF) == (sw.argb and 0xFFFFFF)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(30.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .border(
                                                width = if (selected) 2.dp else 1.dp,
                                                color = if (selected) palette.accent else palette.border,
                                                shape = RoundedCornerShape(8.dp),
                                            )
                                            .clickable {
                                                if (sw.isTransparent) onSetBackground(state.snapshot.bgArgb, true)
                                                else onSetBackground(sw.argb, false)
                                            },
                                    ) {
                                        if (sw.isTransparent) {
                                            CheckerboardSwatchCanvas(modifier = Modifier.fillMaxSize(), cellDp = 5f)
                                        } else {
                                            Box(modifier = Modifier.fillMaxSize().background(Color(sw.argb)))
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Paper Texture list matching CanvasSetupPopover.tsx PaperTextureRow
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Paper Texture", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Text(activeStockLabel, fontSize = 10.5.sp, color = palette.textSecondary)
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        StudioCatalog.PAPER_STOCKS.forEach { stock ->
                            val sel = state.snapshot.paperPreset == stock.id
                            PaperTextureStockRow(
                                stock = stock,
                                selected = sel,
                                isDark = palette.isDark,
                                onClick = { onSetPaperPreset(stock.id) },
                            )
                        }
                    }

                    if (state.snapshot.paperPreset != NativeEngineBridge.PAPER_SMOOTH) {
                        LabeledSlider(
                            label = "Paper Tooth Depth",
                            valueText = "${((state.snapshot.paperStrength / 1.35f) * 100f).roundToInt().coerceIn(0, 100)}%",
                            value = state.snapshot.paperStrength,
                            range = 0.15f..1.35f,
                            palette = palette,
                            onValueChange = onSetPaperStrength,
                        )
                    }
                }
            }
            DrawerTab.CANVAS -> {
                var customW by remember(state.snapshot.canvasWidth) { mutableStateOf(state.snapshot.canvasWidth.toString()) }
                var customH by remember(state.snapshot.canvasHeight) { mutableStateOf(state.snapshot.canvasHeight.toString()) }
                val canUpscale = state.snapshot.canvasWidth < 3200 && state.snapshot.canvasHeight < 3200

                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    // Canvas Dimensions & 2x HD Upscale Banner
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(
                                "${state.snapshot.canvasWidth} × ${state.snapshot.canvasHeight} px",
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                color = palette.textPrimary,
                            )
                            Text(
                                "${state.layers.size} layer${if (state.layers.size == 1) "" else "s"}",
                                fontSize = 10.sp,
                                color = palette.textSecondary,
                            )
                        }
                        if (canUpscale) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(palette.accentSoft)
                                    .border(1.dp, palette.accent.copy(alpha = 0.45f), RoundedCornerShape(9.dp))
                                    .clickable(onClick = onUpscaleCanvas2x)
                                    .padding(horizontal = 9.dp, vertical = 5.dp),
                            ) {
                                Text("✦ 2× HD", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = palette.accent)
                            }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioChip(label = "Fit View", selected = false, palette = palette, onClick = onFitCanvas, modifier = Modifier.weight(1f))
                        StudioChip(label = if (state.viewFlipX) "Mirror On" else "Mirror View", selected = state.viewFlipX, palette = palette, onClick = onToggleViewFlipX, modifier = Modifier.weight(1f))
                    }

                    Text("Symmetry", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        StudioCatalog.SYMMETRY_LABELS.forEachIndexed { idx, label ->
                            StudioChip(label = label, selected = state.snapshot.symmetryMode == idx, palette = palette, onClick = { onSetSymmetryMode(idx) })
                        }
                    }

                    Text("Perspective", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        StudioCatalog.PERSPECTIVE_LABELS.forEachIndexed { idx, label ->
                            StudioChip(label = label, selected = state.perspectiveMode == idx, palette = palette, onClick = { onSetPerspectiveGuide(idx, state.perspectiveHorizonY) })
                        }
                    }

                    // Visual 2-Column Proportional Canvas Presets (Web Parity)
                    Text("Canvas Presets", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioCatalog.CANVAS_PRESETS.chunked(2).forEach { pair ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                pair.forEach { preset ->
                                    val isCurrent = state.snapshot.canvasWidth == preset.width &&
                                        state.snapshot.canvasHeight == preset.height
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (isCurrent) palette.accentSoft else palette.surfaceMuted)
                                            .border(
                                                width = if (isCurrent) 1.5.dp else 1.dp,
                                                color = if (isCurrent) palette.accent else palette.border,
                                                shape = RoundedCornerShape(12.dp),
                                            )
                                            .clickable { onResizeCanvas(preset.width, preset.height) }
                                            .padding(horizontal = 6.dp, vertical = 9.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        CanvasProportionPreviewBox(
                                            width = preset.width,
                                            height = preset.height,
                                            maxBoxDp = 24f,
                                            selected = isCurrent,
                                            palette = palette,
                                        )
                                        Text(
                                            preset.label,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.textPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            "${preset.width}×${preset.height}",
                                            fontSize = 9.sp,
                                            fontFamily = FontFamily.Monospace,
                                            color = palette.textSecondary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                                if (pair.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }

                    // Custom Pixel Dimensions Resize with Aspect Ratio Lock
                    var lockCanvasRatio by remember { mutableStateOf(false) }
                    val canvasAspect = remember(state.snapshot.canvasWidth, state.snapshot.canvasHeight) {
                        state.snapshot.canvasWidth.toFloat() / state.snapshot.canvasHeight.coerceAtLeast(1).toFloat()
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .padding(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Custom Size (256–4096)", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                            StudioChip(
                                label = if (lockCanvasRatio) "Ratio Locked" else "Free Ratio",
                                selected = lockCanvasRatio,
                                palette = palette,
                                onClick = { lockCanvasRatio = !lockCanvasRatio },
                                modifier = Modifier,
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 7.dp, vertical = 6.dp),
                            ) {
                                BasicTextField(
                                    value = customW,
                                    onValueChange = { raw ->
                                        val digits = raw.filter { it.isDigit() }.take(4)
                                        customW = digits
                                        val parsed = digits.toIntOrNull()
                                        if (lockCanvasRatio && parsed != null && parsed > 0) {
                                            customH = (parsed / canvasAspect).roundToInt().coerceIn(256, 4096).toString()
                                        }
                                    },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    textStyle = TextStyle(color = palette.textPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(8.dp))
                                    .clickable(onClick = {
                                        val tmp = customW
                                        customW = customH
                                        customH = tmp
                                    })
                                    .padding(horizontal = 7.dp, vertical = 5.dp),
                            ) {
                                Text("⇄", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                            }
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 7.dp, vertical = 6.dp),
                            ) {
                                BasicTextField(
                                    value = customH,
                                    onValueChange = { raw ->
                                        val digits = raw.filter { it.isDigit() }.take(4)
                                        customH = digits
                                        val parsed = digits.toIntOrNull()
                                        if (lockCanvasRatio && parsed != null && parsed > 0) {
                                            customW = (parsed * canvasAspect).roundToInt().coerceIn(256, 4096).toString()
                                        }
                                    },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    textStyle = TextStyle(color = palette.textPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(9.dp))
                                .background(palette.accent)
                                .clickable(onClick = {
                                    val w = (customW.toIntOrNull() ?: state.snapshot.canvasWidth).coerceIn(256, 4096)
                                    val h = (customH.toIntOrNull() ?: state.snapshot.canvasHeight).coerceIn(256, 4096)
                                    customW = w.toString()
                                    customH = h.toString()
                                    onResizeCanvas(w, h)
                                })
                                .padding(vertical = 7.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("Apply Custom Size", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                    }
                }
            }
            DrawerTab.EXPORT -> {
                Column(modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Export & Interchange", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                    ExportFormat.values().forEach { fmt ->
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(palette.surfaceMuted).padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("${fmt.label} (${fmt.ext.uppercase()})", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StudioChip(label = "Save", selected = false, palette = palette, onClick = { onExport(fmt, false) }, modifier = Modifier.weight(1f))
                                StudioChip(label = "Share", selected = true, palette = palette, onClick = { onExport(fmt, true) }, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                    Text("C++20/NDK GLES 3.x • ${state.abi}\n12 W3C blend modes • 256px sparse tiles", fontSize = 10.sp, color = palette.textSecondary)
                }
            }
        }
    }
}

@Composable
private fun PaperTextureStockRow(
    stock: PaperStockInfo,
    selected: Boolean,
    isDark: Boolean,
    onClick: () -> Unit,
) {
    val activeBarColor = if (isDark) Color(0xFFE85D3F) else Color(0xFF141418)
    val borderColor = if (selected) Color(0x55141418) else Color(0x22141418)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(RoundedCornerShape(11.dp))
            .background(Color(0xFFF7F3EA))
            .border(if (selected) 1.5.dp else 1.dp, borderColor, RoundedCornerShape(11.dp))
            .clickable(onClick = onClick),
    ) {
        // Tactile procedural paper grain preview matching CanvasSetupPopover PaperTextureRow
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            when (stock.id) {
                NativeEngineBridge.PAPER_SMOOTH -> Unit
                NativeEngineBridge.PAPER_SKETCH -> {
                    val step = 5.dp.toPx()
                    var y = step
                    while (y < h) {
                        drawLine(Color(0x123A3024), Offset(0f, y), Offset(w, y), strokeWidth = 0.7f)
                        y += step
                    }
                }
                NativeEngineBridge.PAPER_HOT_PRESS -> {
                    val step = 7.dp.toPx()
                    var x = 0f
                    var idx = 0
                    while (x < w) {
                        var y = 0f
                        while (y < h) {
                            if ((idx % 3) == 0) {
                                drawCircle(Color(0x104A3D2E), radius = 1.6f, center = Offset(x, y))
                            }
                            y += step; idx++
                        }
                        x += step
                    }
                }
                NativeEngineBridge.PAPER_COLD_PRESS -> {
                    val step = 6.dp.toPx()
                    var x = 0f
                    var idx = 0
                    while (x < w) {
                        var y = 0f
                        while (y < h) {
                            val dark = ((idx * 7 + (x.toInt() xor y.toInt())) and 3) == 0
                            drawCircle(
                                color = if (dark) Color(0x1C3A2E20) else Color(0x16FFFFFF),
                                radius = 2.6f,
                                center = Offset(x + (idx % 3), y + ((idx * 5) % 3)),
                            )
                            y += step; idx++
                        }
                        x += step
                    }
                }
                NativeEngineBridge.PAPER_ROUGH_TORCHON -> {
                    val step = 8.dp.toPx()
                    var x = 0f
                    var idx = 0
                    while (x < w) {
                        var y = 0f
                        while (y < h) {
                            val shade = ((idx * 13 + x.toInt()) % 5)
                            drawCircle(
                                color = if (shade < 2) Color(0x24382A1A) else Color(0x18FFFFFF),
                                radius = 3.8f,
                                center = Offset(x + (shade * 1.4f), y),
                            )
                            y += step; idx++
                        }
                        x += step
                    }
                }
                NativeEngineBridge.PAPER_CANVAS_WEAVE -> {
                    val step = 5.5.dp.toPx()
                    var x = 0f
                    while (x < w) {
                        drawLine(Color(0x18423424), Offset(x, 0f), Offset(x, h), strokeWidth = 1.1f)
                        x += step
                    }
                    var y = 0f
                    while (y < h) {
                        drawLine(Color(0x18423424), Offset(0f, y), Offset(w, y), strokeWidth = 1.1f)
                        y += step
                    }
                }
                NativeEngineBridge.PAPER_LAID_CHARCOAL -> {
                    val rib = 3.5.dp.toPx()
                    var y = 0f
                    while (y < h) {
                        drawLine(Color(0x1F3E3022), Offset(0f, y), Offset(w, y), strokeWidth = 1.0f)
                        y += rib
                    }
                    val chain = 26.dp.toPx()
                    var x = chain * 0.5f
                    while (x < w) {
                        drawLine(Color(0x1E3E3022), Offset(x, 0f), Offset(x, h), strokeWidth = 1.2f)
                        x += chain
                    }
                }
            }
            // Soft left-to-right readability veil matching web PaperTextureRow
            drawRect(
                brush = Brush.horizontalGradient(
                    0.0f to Color(0xC8F7F3EA),
                    0.55f to Color(0x66F7F3EA),
                    1.0f to Color.Transparent,
                )
            )
        }

        Row(
            modifier = Modifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .width(5.dp)
                    .fillMaxHeight()
                    .background(if (selected) activeBarColor else Color.Transparent),
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 10.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = stock.label,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF141418),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = stock.subtitle,
                    fontSize = 9.5.sp,
                    color = Color(0xFF3F3F48),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun EdgeRulersOverlay(palette: StudioPalette) {
    Canvas(modifier = Modifier.fillMaxSize()) {
        val bar = 16.dp.toPx()
        drawRect(palette.panelBg, Offset.Zero, Size(size.width, bar))
        drawRect(palette.panelBg, Offset.Zero, Size(bar, size.height))
        val step = 32.dp.toPx()
        var x = bar; var i = 0
        while (x < size.width) {
            val h = if (i % 4 == 0) bar * 0.65f else bar * 0.35f
            drawLine(palette.textSecondary, Offset(x, bar - h), Offset(x, bar), strokeWidth = 1.dp.toPx())
            x += step; i++
        }
        var y = bar; i = 0
        while (y < size.height) {
            val w = if (i % 4 == 0) bar * 0.65f else bar * 0.35f
            drawLine(palette.textSecondary, Offset(bar - w, y), Offset(bar, y), strokeWidth = 1.dp.toPx())
            y += step; i++
        }
    }
}

@Composable
private fun LayerEyeGlyph(visible: Boolean, color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.55.dp.toPx()
        val w = size.width
        val h = size.height
        val cy = h * 0.5f
        val path = Path().apply {
            moveTo(w * 0.1f, cy)
            quadraticTo(w * 0.5f, h * 0.12f, w * 0.9f, cy)
            quadraticTo(w * 0.5f, h * 0.88f, w * 0.1f, cy)
            close()
        }
        drawPath(path, color, style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawCircle(color, radius = w * 0.13f, center = Offset(w * 0.5f, cy), style = Stroke(width = sw))
        if (!visible) {
            drawLine(color, Offset(w * 0.16f, h * 0.82f), Offset(w * 0.84f, h * 0.18f), strokeWidth = sw, cap = StrokeCap.Round)
        }
    }
}

@Composable
private fun LayerMagicWandGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.6.dp.toPx()
        val w = size.width
        val h = size.height
        drawLine(color, Offset(w * 0.18f, h * 0.84f), Offset(w * 0.78f, h * 0.24f), strokeWidth = sw * 1.1f, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.63f, h * 0.39f), Offset(w * 0.74f, h * 0.50f), strokeWidth = sw, cap = StrokeCap.Round)
        // Sparkle stars
        drawLine(color, Offset(w * 0.30f, h * 0.14f), Offset(w * 0.30f, h * 0.32f), strokeWidth = sw * 0.85f, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.21f, h * 0.23f), Offset(w * 0.39f, h * 0.23f), strokeWidth = sw * 0.85f, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.76f, h * 0.68f), Offset(w * 0.76f, h * 0.84f), strokeWidth = sw * 0.85f, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.68f, h * 0.76f), Offset(w * 0.84f, h * 0.76f), strokeWidth = sw * 0.85f, cap = StrokeCap.Round)
    }
}

@Composable
private fun LayerOpacityCirclesGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val r = size.minDimension * 0.32f
        drawCircle(color, radius = r, center = Offset(size.width * 0.38f, size.height * 0.42f))
        drawCircle(color.copy(alpha = 0.45f), radius = r, center = Offset(size.width * 0.62f, size.height * 0.60f))
    }
}

@Composable
private fun LayerDuplicateGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.35.dp.toPx()
        val w = size.width
        val h = size.height
        drawRoundRect(color, Offset(w * 0.30f, h * 0.30f), Size(w * 0.58f, h * 0.58f), CornerRadius(2.dp.toPx()), style = Stroke(sw))
        val back = Path().apply {
            moveTo(w * 0.30f, h * 0.68f)
            lineTo(w * 0.14f, h * 0.68f)
            lineTo(w * 0.14f, h * 0.14f)
            lineTo(w * 0.68f, h * 0.14f)
            lineTo(w * 0.68f, h * 0.30f)
        }
        drawPath(back, color, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun LayerClearDiamondGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.4.dp.toPx()
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(w * 0.50f, h * 0.14f)
            lineTo(w * 0.86f, h * 0.50f)
            lineTo(w * 0.58f, h * 0.78f)
            lineTo(w * 0.30f, h * 0.78f)
            lineTo(w * 0.14f, h * 0.56f)
            close()
        }
        drawPath(path, color, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawLine(color, Offset(w * 0.24f, h * 0.84f), Offset(w * 0.84f, h * 0.84f), strokeWidth = sw, cap = StrokeCap.Round)
    }
}

@Composable
private fun LayerVectorNibGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.4.dp.toPx()
        val w = size.width
        val h = size.height
        val nib = Path().apply {
            moveTo(w * 0.20f, h * 0.20f)
            lineTo(w * 0.76f, h * 0.36f)
            lineTo(w * 0.60f, h * 0.62f)
            lineTo(w * 0.36f, h * 0.78f)
            close()
        }
        drawPath(nib, color, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawLine(color, Offset(w * 0.20f, h * 0.20f), Offset(w * 0.48f, h * 0.48f), strokeWidth = sw * 0.9f)
        drawCircle(color, radius = 1.6.dp.toPx(), center = Offset(w * 0.50f, h * 0.50f))
    }
}

@Composable
private fun LayerAdjustSlidersGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.4.dp.toPx()
        val w = size.width
        val h = size.height
        val ys = listOf(h * 0.22f, h * 0.50f, h * 0.78f)
        val knobs = listOf(w * 0.35f, w * 0.68f, w * 0.42f)
        ys.forEachIndexed { idx, y ->
            drawLine(color, Offset(w * 0.12f, y), Offset(w * 0.88f, y), strokeWidth = sw, cap = StrokeCap.Round)
            drawLine(color, Offset(knobs[idx], y - 2.6.dp.toPx()), Offset(knobs[idx], y + 2.6.dp.toPx()), strokeWidth = sw * 1.15f, cap = StrokeCap.Round)
        }
    }
}

@Composable
private fun LayerFolderPlusGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.4.dp.toPx()
        val w = size.width
        val h = size.height
        val folder = Path().apply {
            moveTo(w * 0.12f, h * 0.24f)
            lineTo(w * 0.42f, h * 0.24f)
            lineTo(w * 0.52f, h * 0.36f)
            lineTo(w * 0.88f, h * 0.36f)
            lineTo(w * 0.88f, h * 0.80f)
            lineTo(w * 0.12f, h * 0.80f)
            close()
        }
        drawPath(folder, color, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawLine(color, Offset(w * 0.50f, h * 0.48f), Offset(w * 0.50f, h * 0.68f), strokeWidth = sw, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.40f, h * 0.58f), Offset(w * 0.60f, h * 0.58f), strokeWidth = sw, cap = StrokeCap.Round)
    }
}

@Composable
private fun LayerAlphaLockGlyph(locked: Boolean, color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cell = w * 0.24f
        val checker = color.copy(alpha = 0.22f)
        for (r in 0..3) {
            for (c in 0..3) {
                if ((r + c) % 2 == 0) {
                    drawRect(checker, Offset(c * cell, r * cell), Size(cell, cell))
                }
            }
        }
        val sw = 1.45.dp.toPx()
        val bodyTop = h * 0.46f
        drawRoundRect(color, Offset(w * 0.24f, bodyTop), Size(w * 0.52f, h * 0.40f), CornerRadius(2.dp.toPx()))
        val shackle = Path().apply {
            if (locked) {
                moveTo(w * 0.36f, bodyTop)
                lineTo(w * 0.36f, h * 0.30f)
                quadraticTo(w * 0.50f, h * 0.14f, w * 0.64f, h * 0.30f)
                lineTo(w * 0.64f, bodyTop)
            } else {
                moveTo(w * 0.56f, bodyTop)
                lineTo(w * 0.56f, h * 0.30f)
                quadraticTo(w * 0.70f, h * 0.14f, w * 0.84f, h * 0.30f)
                lineTo(w * 0.84f, h * 0.42f)
            }
        }
        drawPath(shackle, color, style = Stroke(sw, cap = StrokeCap.Round))
    }
}

@Composable
private fun LayerGearGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = 1.45.dp.toPx()
        val cx = size.width * 0.5f
        val cy = size.height * 0.5f
        val rInner = size.minDimension * 0.17f
        val rOuter = size.minDimension * 0.32f
        val rTooth = size.minDimension * 0.43f
        drawCircle(color, radius = rInner, center = Offset(cx, cy), style = Stroke(sw))
        drawCircle(color, radius = rOuter, center = Offset(cx, cy), style = Stroke(sw))
        for (i in 0 until 8) {
            val a = i * (kotlin.math.PI / 4.0)
            val cosA = kotlin.math.cos(a).toFloat()
            val sinA = kotlin.math.sin(a).toFloat()
            drawLine(
                color,
                Offset(cx + cosA * rOuter, cy + sinA * rOuter),
                Offset(cx + cosA * rTooth, cy + sinA * rTooth),
                strokeWidth = sw * 1.15f,
                cap = StrokeCap.Round,
            )
        }
    }
}

