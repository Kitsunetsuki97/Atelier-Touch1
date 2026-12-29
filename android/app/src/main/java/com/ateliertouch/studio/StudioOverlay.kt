package com.ateliertouch.studio

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

/**
 * Pure Jetpack Compose Atelier Touch studio overlay.
 * Matches the ultra-clean minimalist light studio screenshot:
 *   Top edge:    Undo  Redo   |   •••   |   Gallery  Layers(badge)
 *   Left rail:   < collapse, Size slider, ✦ Brush Studio, Opacity checkerboard slider
 *   Bottom-left: Color swatch circle with previous-color badge
 *   Bottom dock: Frosted pill with 5 vertical drawn tools + Eyedropper
 */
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
) {
    val palette = StudioPalette.of(state.themeMode)
    val profile = remember(state.artistMode, state.cleanMode) {
        StudioCatalog.getModeProfile(state.artistMode, state.cleanMode)
    }

    Box(modifier = Modifier.fillMaxSize()) {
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

        // --- ULTRA-MINIMAL TOP EDGE BAR (matches screenshot exactly) ---
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            // Left: Undo + Redo bare crisp icons
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .clickable(enabled = state.snapshot.undoCount > 0, onClick = onUndo),
                    contentAlignment = Alignment.Center,
                ) {
                    UndoRedoGlyph(
                        isRedo = false,
                        color = if (state.snapshot.undoCount > 0) palette.textPrimary else palette.textSecondary.copy(alpha = 0.35f),
                    )
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .clickable(enabled = state.snapshot.redoCount > 0, onClick = onRedo),
                    contentAlignment = Alignment.Center,
                ) {
                    UndoRedoGlyph(
                        isRedo = true,
                        color = if (state.snapshot.redoCount > 0) palette.textPrimary else palette.textSecondary.copy(alpha = 0.35f),
                    )
                }
            }

            // Center: ••• (opens full Actions, Tools, Share, Effects, Guides, Settings)
            Box(
                modifier = Modifier
                    .height(34.dp)
                    .clip(CircleShape)
                    .clickable { onSetModal(ActiveModal.ACTIONS) }
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "•••",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Black,
                    letterSpacing = 1.sp,
                    color = palette.textPrimary,
                )
                if (state.availableUpdate != null) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .offset(x = (-6).dp, y = 4.dp)
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(palette.accent),
                    )
                }
            }

            // Right: Gallery (2x2 grid) + Layers (stack with count badge)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .clickable { onSetModal(ActiveModal.GALLERY) },
                    contentAlignment = Alignment.Center,
                ) {
                    GridGlyph(palette.textPrimary)
                }
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(if (state.showRightDrawer) palette.accentSoft else Color.Transparent)
                        .clickable(onClick = onToggleRightDrawer),
                    contentAlignment = Alignment.Center,
                ) {
                    LayersGlyph(if (state.showRightDrawer) palette.accent else palette.textPrimary)
                    // Circular layer count badge (top-right corner like screenshot)
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .offset(x = (-1).dp, y = 2.dp)
                            .size(16.dp)
                            .clip(CircleShape)
                            .background(palette.textPrimary),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "${state.layers.size}",
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White,
                        )
                    }
                }
            }
        }

        // --- FLOATING ROTATION RESET BADGE (appears when canvas is rotated >= 1 deg) ---
        if (kotlin.math.abs(state.canvasRotationDeg) >= 1f) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .statusBarsPadding()
                    .padding(top = 56.dp, start = 14.dp)
                    .shadow(6.dp, RoundedCornerShape(14.dp))
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .clickable(onClick = onResetRotation)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
            ) {
                Text(
                    text = "${state.canvasRotationDeg.roundToInt()}° ↺",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                )
            }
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
                    .statusBarsPadding()
                    .padding(top = if (state.toolMode != ToolMode.BRUSH || state.hasSelection) 114.dp else 54.dp),
            )
        }

        // --- CONTEXTUAL SUB-BAR (only when non-brush tool or selection is active) ---
        if (state.toolMode != ToolMode.BRUSH || state.hasSelection) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 56.dp, start = 58.dp, end = 16.dp),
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

        // --- LEFT-EDGE COLLAPSIBLE VERTICAL RAIL (matches screenshot!) ---
        Column(
            modifier = Modifier
                .align(Alignment.CenterStart)
                .padding(start = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Circular collapse/expand chevron button
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .shadow(6.dp, CircleShape)
                    .clip(CircleShape)
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, CircleShape)
                    .clickable(onClick = onToggleSliders),
                contentAlignment = Alignment.Center,
            ) {
                ChevronGlyph(
                    direction = if (state.showSliders) "left" else "right",
                    color = palette.textPrimary,
                )
            }

            if (state.showSliders) {
                // Vertical Size Slider (white rounded pill with floating circle thumb)
                ScreenshotSizeSlider(
                    value = ((state.activeBrush.size - 2f) / 498f).coerceIn(0f, 1f),
                    palette = palette,
                    onChange = { onUpdateBrush(state.activeBrush.copy(size = 2f + it * 498f)) },
                )

                // Sparkle Brush Studio icon button (✦)
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .clickable { onSetModal(ActiveModal.BRUSH_STUDIO) },
                    contentAlignment = Alignment.Center,
                ) {
                    SparkleGlyph(palette.textPrimary)
                }

                // Subtle divider dash
                Box(
                    modifier = Modifier
                        .width(18.dp)
                        .height(3.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(palette.textSecondary.copy(alpha = 0.25f)),
                )

                // Vertical Opacity Slider with Checkerboard Transparency Track
                ScreenshotOpacitySlider(
                    value = ((state.activeBrush.opacity - 0.05f) / 0.95f).coerceIn(0f, 1f),
                    palette = palette,
                    onChange = { onUpdateBrush(state.activeBrush.copy(opacity = 0.05f + it * 0.95f)) },
                )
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
            )
        }

        // --- BOTTOM BAR: Color Swatch (left) + Frosted 5-Tool Dock w/ Eyedropper (center) ---
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 12.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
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

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom,
            ) {
                // Bottom-left Color Swatch button with mini ^ chevron & previous-color dot
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    ChevronGlyph("up", palette.textSecondary.copy(alpha = 0.7f), Modifier.size(12.dp).padding(bottom = 2.dp))
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clickable(onClick = onToggleColorPopover),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .shadow(8.dp, CircleShape)
                                .clip(CircleShape)
                                .background(Color.White)
                                .padding(3.dp)
                                .clip(CircleShape)
                                .background(Color(state.colorArgb)),
                        )
                        // Overlapping mini previous-color swatch badge (matching screenshot)
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(17.dp)
                                .shadow(3.dp, CircleShape)
                                .clip(CircleShape)
                                .background(Color.White)
                                .padding(2.dp)
                                .clip(CircleShape)
                                .background(Color(state.previousColorArgb)),
                        )
                    }
                }

                Spacer(Modifier.weight(1f))

                // Bottom-center Frosted Pill Dock: 5 vertical tools + Eyedropper
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable(onClick = onToggleDockCollapsed)
                            .padding(horizontal = 10.dp, vertical = 2.dp),
                    ) {
                        ChevronGlyph(
                            direction = if (state.dockCollapsed) "up" else "down",
                            color = palette.textSecondary.copy(alpha = 0.65f),
                            modifier = Modifier.size(13.dp),
                        )
                    }
                    if (!state.dockCollapsed) {
                        Row(
                            modifier = Modifier
                                .shadow(12.dp, RoundedCornerShape(30.dp))
                                .clip(RoundedCornerShape(30.dp))
                                .background(palette.panelBg)
                                .border(1.dp, palette.border, RoundedCornerShape(30.dp))
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            state.dockSlots.forEachIndexed { idx, brushId ->
                                val isActive = state.toolMode == ToolMode.BRUSH && state.activeDockSlot == idx
                                Box(
                                    modifier = Modifier
                                        .size(width = 40.dp, height = 46.dp)
                                        .clip(CircleShape)
                                        .background(if (isActive) palette.surfaceMuted else Color.Transparent)
                                        .border(
                                            if (isActive) 1.5.dp else 0.dp,
                                            if (isActive) palette.textSecondary.copy(alpha = 0.35f) else Color.Transparent,
                                            CircleShape,
                                        )
                                        .clickable {
                                            if (isActive) onSetModal(ActiveModal.BRUSH_LIBRARY)
                                            else onSelectDockSlot(idx)
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    VerticalDockToolGlyph(
                                        brushId = brushId,
                                        slotIndex = idx,
                                        color = if (isActive) palette.textPrimary else palette.textPrimary.copy(alpha = 0.78f),
                                    )
                                }
                            }
                            // Eyedropper right inside the pill (matching screenshot!)
                            val dropperActive = state.toolMode == ToolMode.EYEDROPPER
                            Box(
                                modifier = Modifier
                                    .size(width = 38.dp, height = 46.dp)
                                    .clip(CircleShape)
                                    .background(if (dropperActive) palette.accentSoft else Color.Transparent)
                                    .clickable { onSelectToolMode(if (dropperActive) ToolMode.BRUSH else ToolMode.EYEDROPPER) },
                                contentAlignment = Alignment.Center,
                            ) {
                                EyedropperGlyph(if (dropperActive) palette.accent else palette.textPrimary)
                            }
                        }
                    }
                }

                Spacer(Modifier.weight(1f))
                // Balance spacer to center the dock cleanly
                Spacer(Modifier.width(44.dp))
            }
        }

        // --- v0.6 5-TAB COLOR STUDIO SHEET ---
        AnimatedVisibility(
            visible = state.showColorPopover,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .navigationBarsPadding()
                .padding(start = 12.dp, bottom = 74.dp),
        ) {
            ColorStudioSheet(
                state = state,
                palette = palette,
                onSelectTab = onSelectColorTab,
                onPickColor = onPickColor,
                onMixPigmentKM = onMixPigmentKM,
                onSavePalette = onSavePalette,
                onUpdateDishColor = onUpdateDishColor,
                onClose = onToggleColorPopover,
            )
        }

        // --- RIGHT-SIDE 4-TAB STUDIO DRAWER ---
        AnimatedVisibility(
            visible = state.showRightDrawer,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(top = 56.dp, bottom = 76.dp, end = 10.dp),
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
                onFitCanvas = onFitCanvas,
                onToggleViewFlipX = onToggleViewFlipX,
                onOpenEffects = { onSetModal(ActiveModal.EFFECTS) },
                onExport = onExport,
            )
        }

        // --- TEARDROP EYEDROPPER LOUPE (⊕ reticle floating clear of finger) ---
        state.loupeColorArgb?.let { sampled ->
            val lx = (state.loupeScreenX - 30f).roundToInt()
            val ly = (state.loupeScreenY - 110f).coerceAtLeast(36f).roundToInt()
            Column(
                modifier = Modifier.offset { IntOffset(lx, ly) },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .shadow(14.dp, CircleShape)
                        .clip(CircleShape)
                        .background(Color(sampled))
                        .border(3.5.dp, Color.White, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(modifier = Modifier.size(14.dp)) {
                        val c = if (android.graphics.Color.luminance(sampled) > 0.5f) Color.Black else Color.White
                        drawLine(c, Offset(size.width / 2f, 0f), Offset(size.width / 2f, size.height), strokeWidth = 1.5.dp.toPx())
                        drawLine(c, Offset(0f, size.height / 2f), Offset(size.width, size.height / 2f), strokeWidth = 1.5.dp.toPx())
                    }
                }
            }
        }

        // --- TOAST ---
        state.toastMessage?.let { msg ->
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 58.dp)
                    .shadow(8.dp, RoundedCornerShape(20.dp))
                    .clip(RoundedCornerShape(20.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(20.dp))
                    .padding(horizontal = 14.dp, vertical = 7.dp),
            ) {
                Text(msg, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
            }
        }

        // --- MODALS ---
        when (state.activeModal) {
            ActiveModal.BRUSH_LIBRARY -> BrushLibraryModal(
                state = state, palette = palette, profile = profile,
                onSelectBrush = {
                    onSelectBrushFromLibrary(it)
                    onSetModal(ActiveModal.NONE)
                },
                onOpenBrushStudio = { onSetModal(ActiveModal.BRUSH_STUDIO) },
                onImportAbr = onImportAbr,
                onClose = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.BRUSH_STUDIO -> BrushStudioModal(
                state = state, palette = palette, profile = profile,
                onUpdateBrush = onUpdateBrush,
                onSetStabilizer = onSetStabilizer,
                onSetPressureGamma = onSetPressureGamma,
                onResetDefaults = onResetBrushDefaults,
                onClose = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.EFFECTS -> EffectsSheet(
                palette = palette,
                onApplyEffect = { k, p0, p1, p2, p3, preset ->
                    onApplyEffect(k, p0, p1, p2, p3, preset)
                    onSetModal(ActiveModal.NONE)
                },
                onClose = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.GUIDES -> GuidesModal(
                state = state, palette = palette,
                onSetSymmetry = onSetSymmetryMode,
                onSetPerspective = onSetPerspectiveGuide,
                onToggleRulers = onToggleRulers,
                onClose = { onSetModal(ActiveModal.NONE) },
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
            )
            ActiveModal.SKETCH_SPARK -> SketchSparkModal(
                palette = palette,
                onPickColor = { onPickColor(it) },
                onClose = { onSetModal(ActiveModal.NONE) },
            )
            ActiveModal.QUICK_MENU -> QuickMenuOverlay(
                palette = palette,
                onUndo = onUndo,
                onRedo = onRedo,
                onClearLayer = { onClearLayer(state.snapshot.activeLayerId) },
                onFlipCanvas = onToggleViewFlipX,
                onNewLayer = onCreateLayer,
                onEyedropper = { onSelectToolMode(ToolMode.EYEDROPPER) },
                onFitCanvas = onFitCanvas,
                onToggleTheme = onToggleTheme,
                onClose = { onSetModal(ActiveModal.NONE) },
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
            )
            ActiveModal.TIMELAPSE -> TimelapseModal(
                state = state, palette = palette,
                onClose = { onSetModal(ActiveModal.NONE) },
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
            ActiveModal.FEEDBACK -> StudioModalBackdrop(onDismiss = { onSetModal(ActiveModal.NONE) }) {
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
            ActiveModal.NONE -> Unit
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
                    .statusBarsPadding()
                    .padding(top = 54.dp),
            )
        }

        // --- ANIMATED OPENING SPLASH SCREEN (overlays full studio on launch) ---
        if (state.showSplash) {
            OpeningSplashScreen(onFinished = onSplashFinished)
        }
    }
}

// ---------- Screenshot-Matched Sliders & Crisp Drawn Glyphs ----------

@Composable
private fun ScreenshotSizeSlider(
    value: Float,
    palette: StudioPalette,
    onChange: (Float) -> Unit,
) {
    Box(
        modifier = Modifier
            .width(26.dp)
            .height(118.dp)
            .pointerInput(Unit) {
                detectTapGestures { p -> onChange((1f - p.y / size.height).coerceIn(0f, 1f)) }
            }
            .pointerInput(Unit) {
                detectDragGestures { ch, _ ->
                    ch.consume()
                    onChange((1f - ch.position.y / size.height).coerceIn(0f, 1f))
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = 10.dp.toPx()
            val x = (size.width - w) / 2f
            drawRoundRect(
                color = Color.White,
                topLeft = Offset(x, 6.dp.toPx()),
                size = Size(w, size.height - 12.dp.toPx()),
                cornerRadius = CornerRadius(w / 2f),
            )
            drawRoundRect(
                color = palette.border,
                topLeft = Offset(x, 6.dp.toPx()),
                size = Size(w, size.height - 12.dp.toPx()),
                cornerRadius = CornerRadius(w / 2f),
                style = Stroke(1.dp.toPx()),
            )
            val usable = size.height - 20.dp.toPx()
            val ty = 10.dp.toPx() + (1f - value.coerceIn(0f, 1f)) * usable
            drawCircle(Color.White, 9.dp.toPx(), Offset(size.width / 2f, ty))
            drawCircle(palette.textPrimary, 9.dp.toPx(), Offset(size.width / 2f, ty), style = Stroke(1.8.dp.toPx()))
        }
    }
}

@Composable
private fun ScreenshotOpacitySlider(
    value: Float,
    palette: StudioPalette,
    onChange: (Float) -> Unit,
) {
    Box(
        modifier = Modifier
            .width(26.dp)
            .height(118.dp)
            .pointerInput(Unit) {
                detectTapGestures { p -> onChange((1f - p.y / size.height).coerceIn(0f, 1f)) }
            }
            .pointerInput(Unit) {
                detectDragGestures { ch, _ ->
                    ch.consume()
                    onChange((1f - ch.position.y / size.height).coerceIn(0f, 1f))
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = 10.dp.toPx()
            val x = (size.width - w) / 2f
            val top = 6.dp.toPx()
            val h = size.height - 12.dp.toPx()
            // Subtle checkerboard transparency track
            val cell = 5.dp.toPx()
            var cy = top
            var row = 0
            while (cy < top + h) {
                val ch = minOf(cell, top + h - cy)
                drawRect(if (row % 2 == 0) Color(0xFFD5D8DC) else Color(0xFFF2F3F5), Offset(x, cy), Size(w / 2f, ch))
                drawRect(if (row % 2 == 1) Color(0xFFD5D8DC) else Color(0xFFF2F3F5), Offset(x + w / 2f, cy), Size(w / 2f, ch))
                cy += cell; row++
            }
            // Dark gradient fade over top representing opacity
            drawRoundRect(
                brush = Brush.verticalGradient(listOf(palette.textPrimary.copy(alpha = 0.85f), Color.Transparent)),
                topLeft = Offset(x, top),
                size = Size(w, h),
                cornerRadius = CornerRadius(w / 2f),
            )
            drawRoundRect(
                color = palette.border,
                topLeft = Offset(x, top),
                size = Size(w, h),
                cornerRadius = CornerRadius(w / 2f),
                style = Stroke(1.dp.toPx()),
            )
            val usable = size.height - 20.dp.toPx()
            val ty = 10.dp.toPx() + (1f - value.coerceIn(0f, 1f)) * usable
            drawCircle(Color.White, 9.dp.toPx(), Offset(size.width / 2f, ty))
            drawCircle(palette.textPrimary, 9.dp.toPx(), Offset(size.width / 2f, ty), style = Stroke(1.8.dp.toPx()))
        }
    }
}

@Composable
private fun VerticalDockToolGlyph(brushId: String, slotIndex: Int, color: Color) {
    Canvas(modifier = Modifier.size(width = 20.dp, height = 34.dp)) {
        val w = size.width; val h = size.height; val cx = w / 2f
        val sw = Stroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when {
            brushId == "pencil" || slotIndex == 0 && brushId == "pencil" -> {
                val p = Path().apply {
                    moveTo(cx, h * 0.08f)
                    lineTo(w * 0.82f, h * 0.34f)
                    lineTo(w * 0.82f, h * 0.94f)
                    lineTo(w * 0.18f, h * 0.94f)
                    lineTo(w * 0.18f, h * 0.34f)
                    close()
                }
                drawPath(p, color, style = sw)
                drawLine(color, Offset(w * 0.18f, h * 0.56f), Offset(w * 0.82f, h * 0.44f), strokeWidth = 1.dp.toPx())
                drawLine(color, Offset(w * 0.18f, h * 0.72f), Offset(w * 0.82f, h * 0.60f), strokeWidth = 1.dp.toPx())
            }
            brushId == "pen" -> {
                drawLine(color, Offset(cx, h * 0.06f), Offset(cx, h * 0.24f), strokeWidth = 1.3.dp.toPx())
                drawRect(color, Offset(w * 0.32f, h * 0.24f), Size(w * 0.36f, h * 0.14f), style = sw)
                drawRect(color, Offset(w * 0.22f, h * 0.38f), Size(w * 0.56f, h * 0.56f), style = sw)
                drawLine(color, Offset(w * 0.22f, h * 0.60f), Offset(w * 0.78f, h * 0.60f), strokeWidth = 1.dp.toPx())
            }
            brushId == "brush" -> {
                val tip = Path().apply {
                    moveTo(cx, h * 0.06f)
                    cubicTo(w * 0.90f, h * 0.26f, w * 0.85f, h * 0.48f, w * 0.68f, h * 0.56f)
                    lineTo(w * 0.32f, h * 0.56f)
                    cubicTo(w * 0.15f, h * 0.48f, w * 0.10f, h * 0.26f, cx, h * 0.06f)
                }
                drawPath(tip, color, style = sw)
                drawLine(color, Offset(w * 0.36f, h * 0.56f), Offset(w * 0.32f, h * 0.94f), strokeWidth = 1.3.dp.toPx())
                drawLine(color, Offset(w * 0.64f, h * 0.56f), Offset(w * 0.68f, h * 0.94f), strokeWidth = 1.3.dp.toPx())
            }
            brushId == "eraser" -> {
                val p = Path().apply {
                    moveTo(w * 0.22f, h * 0.24f)
                    lineTo(cx, h * 0.12f)
                    lineTo(w * 0.78f, h * 0.24f)
                    lineTo(w * 0.78f, h * 0.94f)
                    lineTo(w * 0.22f, h * 0.94f)
                    close()
                }
                drawPath(p, color, style = sw)
                drawLine(color, Offset(w * 0.22f, h * 0.44f), Offset(w * 0.78f, h * 0.44f), strokeWidth = 1.2.dp.toPx())
            }
            else -> {
                // Chisel marker / blend body
                drawRect(color, Offset(w * 0.28f, h * 0.12f), Size(w * 0.44f, h * 0.22f), style = sw)
                drawRect(color, Offset(w * 0.18f, h * 0.34f), Size(w * 0.64f, h * 0.60f), style = sw)
            }
        }
    }
}

@Composable
private fun EyedropperGlyph(color: Color) {
    Canvas(modifier = Modifier.size(19.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(color, Offset(w * 0.22f, h * 0.78f), Offset(w * 0.64f, h * 0.36f), strokeWidth = 2.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(color, w * 0.16f, Offset(w * 0.74f, h * 0.26f), style = sw)
        drawLine(color, Offset(w * 0.14f, h * 0.86f), Offset(w * 0.26f, h * 0.74f), strokeWidth = 1.8.dp.toPx(), cap = StrokeCap.Round)
    }
}

@Composable
private fun SparkleGlyph(color: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.5.dp.toPx(), join = StrokeJoin.Round)
        val star = Path().apply {
            moveTo(w * 0.56f, h * 0.14f)
            lineTo(w * 0.65f, h * 0.45f)
            lineTo(w * 0.94f, h * 0.54f)
            lineTo(w * 0.65f, h * 0.63f)
            lineTo(w * 0.56f, h * 0.92f)
            lineTo(w * 0.47f, h * 0.63f)
            lineTo(w * 0.18f, h * 0.54f)
            lineTo(w * 0.47f, h * 0.45f)
            close()
        }
        drawPath(star, color, style = sw)
        drawCircle(color, 1.8.dp.toPx(), Offset(w * 0.22f, h * 0.24f))
    }
}

@Composable
private fun ChevronGlyph(direction: String, color: Color, modifier: Modifier = Modifier.size(14.dp)) {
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
    Canvas(modifier = Modifier.size(21.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            if (!isRedo) {
                moveTo(w * 0.34f, h * 0.22f); lineTo(w * 0.14f, h * 0.42f); lineTo(w * 0.34f, h * 0.62f)
                moveTo(w * 0.16f, h * 0.42f); lineTo(w * 0.62f, h * 0.42f)
                cubicTo(w * 0.86f, h * 0.42f, w * 0.86f, h * 0.80f, w * 0.62f, h * 0.80f)
            } else {
                moveTo(w * 0.66f, h * 0.22f); lineTo(w * 0.86f, h * 0.42f); lineTo(w * 0.66f, h * 0.62f)
                moveTo(w * 0.84f, h * 0.42f); lineTo(w * 0.38f, h * 0.42f)
                cubicTo(w * 0.14f, h * 0.42f, w * 0.14f, h * 0.80f, w * 0.38f, h * 0.80f)
            }
        }
        drawPath(path, color, style = sw)
    }
}

@Composable
private fun LayersGlyph(color: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), join = StrokeJoin.Round)
        val top = Path().apply {
            moveTo(w * 0.50f, h * 0.16f); lineTo(w * 0.88f, h * 0.36f)
            lineTo(w * 0.50f, h * 0.56f); lineTo(w * 0.12f, h * 0.36f); close()
        }
        drawPath(top, color, style = sw)
        val mid = Path().apply {
            moveTo(w * 0.14f, h * 0.56f); lineTo(w * 0.50f, h * 0.76f); lineTo(w * 0.86f, h * 0.56f)
        }
        drawPath(mid, color, style = sw)
        val bot = Path().apply {
            moveTo(w * 0.14f, h * 0.72f); lineTo(w * 0.50f, h * 0.90f); lineTo(w * 0.86f, h * 0.72f)
        }
        drawPath(bot, color, style = sw)
    }
}

@Composable
private fun GridGlyph(color: Color) {
    Canvas(modifier = Modifier.size(19.dp)) {
        val s = size.width * 0.36f; val g = size.width * 0.10f
        val sw = Stroke(width = 1.7.dp.toPx())
        drawRoundRect(color, Offset(g, g), Size(s, s), CornerRadius(2.dp.toPx()), style = sw)
        drawRoundRect(color, Offset(size.width - g - s, g), Size(s, s), CornerRadius(2.dp.toPx()), style = sw)
        drawRoundRect(color, Offset(g, size.height - g - s), Size(s, s), CornerRadius(2.dp.toPx()), style = sw)
        drawRoundRect(color, Offset(size.width - g - s, size.height - g - s), Size(s, s), CornerRadius(2.dp.toPx()), style = sw)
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
                StudioChip("Done", true, palette) { onSelectToolMode(ToolMode.BRUSH) }
            }
            ToolMode.SHAPE -> {
                StudioCatalog.PRECISION_SHAPE_LABELS.forEachIndexed { idx, label ->
                    StudioChip(label, state.precisionShape.kind == idx, palette) {
                        onUpdatePrecisionShape(state.precisionShape.copy(kind = idx))
                    }
                }
                StudioChip(if (state.precisionShape.fillEnabled) "Fill ON" else "Fill OFF", state.precisionShape.fillEnabled, palette) {
                    onUpdatePrecisionShape(state.precisionShape.copy(fillEnabled = !state.precisionShape.fillEnabled))
                }
                StudioChip(if (state.precisionShape.strokeEnabled) "Stroke ON" else "Stroke OFF", state.precisionShape.strokeEnabled, palette) {
                    onUpdatePrecisionShape(state.precisionShape.copy(strokeEnabled = !state.precisionShape.strokeEnabled))
                }
                StudioChip("Done", true, palette) { onSelectToolMode(ToolMode.BRUSH) }
            }
            ToolMode.LIQUIFY -> {
                StudioCatalog.LIQUIFY_LABELS.forEachIndexed { idx, label ->
                    StudioChip(label, state.liquifyMode == idx, palette) {
                        onSetLiquify(idx, state.liquifyRadius, state.liquifyStrength)
                    }
                }
                Slider(
                    value = state.liquifyRadius,
                    onValueChange = { onSetLiquify(state.liquifyMode, it, state.liquifyStrength) },
                    valueRange = 40f..360f,
                    modifier = Modifier.width(86.dp).height(24.dp),
                    colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                )
                StudioChip("Done", true, palette) { onSelectToolMode(ToolMode.BRUSH) }
            }
            ToolMode.SELECT_RECT, ToolMode.SELECT_ELLIPSE, ToolMode.SELECT_LASSO, ToolMode.SELECT_WAND -> {
                StudioChip("Rect", state.toolMode == ToolMode.SELECT_RECT, palette) { onSelectToolMode(ToolMode.SELECT_RECT) }
                StudioChip("Ellipse", state.toolMode == ToolMode.SELECT_ELLIPSE, palette) { onSelectToolMode(ToolMode.SELECT_ELLIPSE) }
                StudioChip("Lasso", state.toolMode == ToolMode.SELECT_LASSO, palette) { onSelectToolMode(ToolMode.SELECT_LASSO) }
                StudioChip("Wand", state.toolMode == ToolMode.SELECT_WAND, palette) { onSelectToolMode(ToolMode.SELECT_WAND) }
                if (state.hasSelection) {
                    StudioChip("Invert", state.selectionInverted, palette, onInvertSelection)
                    StudioChip("Copy", false, palette, onCopySelection)
                    StudioChip("Cut", false, palette, onCutSelection)
                    StudioChip("Fill", false, palette, onFillSelection)
                    StudioChip("Delete", false, palette, onDeleteSelection)
                    StudioChip("Clear", false, palette, onClearSelection)
                }
                if (state.hasClipboard) {
                    StudioChip("Paste", false, palette, onPasteClipboard)
                }
                StudioChip("Done", true, palette) { onSelectToolMode(ToolMode.BRUSH) }
            }
            ToolMode.TRANSFORM -> {
                StudioChip("Flip H", false, palette, onFlipLayerHorizontal)
                StudioChip("Flip V", false, palette, onFlipLayerVertical)
                StudioChip("-90°", false, palette) { onApplyTransform(0f, 0f, 1f, 1f, -90f) }
                StudioChip("+90°", false, palette) { onApplyTransform(0f, 0f, 1f, 1f, 90f) }
                StudioChip("110%", false, palette) { onApplyTransform(0f, 0f, 1.1f, 1.1f, 0f) }
                StudioChip("90%", false, palette) { onApplyTransform(0f, 0f, 0.9f, 0.9f, 0f) }
                StudioChip("Done", true, palette) { onSelectToolMode(ToolMode.BRUSH) }
            }
            ToolMode.EYEDROPPER -> {
                Text("Drag to sample • release to pick", fontSize = 11.sp, color = palette.textPrimary)
            }
            ToolMode.BRUSH -> {
                if (state.hasSelection) {
                    Text("Selection:", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.accent)
                    StudioChip("Invert", state.selectionInverted, palette, onInvertSelection)
                    StudioChip("Fill", false, palette, onFillSelection)
                    StudioChip("Delete", false, palette, onDeleteSelection)
                    StudioChip("Clear", false, palette, onClearSelection)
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
    onFitCanvas: () -> Unit,
    onToggleViewFlipX: () -> Unit,
    onOpenEffects: () -> Unit,
    onExport: (ExportFormat, Boolean) -> Unit,
) {
    Column(
        modifier = Modifier
            .width(292.dp)
            .fillMaxHeight()
            .shadow(18.dp, RoundedCornerShape(22.dp))
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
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

        when (state.drawerTab) {
            DrawerTab.LAYERS -> {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    StudioChip("+ New", true, palette, onCreateLayer, Modifier.weight(1f))
                    StudioChip("FX", false, palette, onOpenEffects, Modifier.weight(0.8f))
                    if (profile.showLayerMerge) {
                        StudioChip("Merge", false, palette, onMergeVisibleLayers, Modifier.weight(1f))
                        StudioChip("Flat", false, palette, onFlattenAllLayers, Modifier.weight(0.8f))
                    }
                }
                val displayLayers = state.layers.reversed()
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    itemsIndexed(displayLayers, key = { _, l -> l.id }) { revIdx, layer ->
                        val engineIdx = state.layers.size - 1 - revIdx
                        val active = layer.id == state.snapshot.activeLayerId
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (active) palette.accentSoft else palette.surfaceMuted)
                                .border(1.dp, if (active) palette.accent else palette.border, RoundedCornerShape(12.dp))
                                .clickable { onSetActiveLayer(layer.id) }
                                .padding(8.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("Layer ${layer.id}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(if (layer.visible) "Vis" else "Hid", fontSize = 10.sp, color = if (layer.visible) palette.accent else palette.textSecondary, modifier = Modifier.clickable { onSetLayerVisible(layer.id, !layer.visible) })
                                    Text("Dup", fontSize = 10.sp, color = palette.textSecondary, modifier = Modifier.clickable { onDuplicateLayer(layer.id) })
                                    Text("Clr", fontSize = 10.sp, color = palette.textSecondary, modifier = Modifier.clickable { onClearLayer(layer.id) })
                                    if (state.layers.size > 1) {
                                        Text("Del", fontSize = 10.sp, color = palette.danger, modifier = Modifier.clickable { onDeleteLayer(layer.id) })
                                    }
                                }
                            }
                            if (active) {
                                LabeledSlider("Opacity", "${(layer.opacity * 100).roundToInt()}%", layer.opacity, 0f..1f, palette, { onSetLayerOpacity(layer.id, it) })
                                if (profile.showBlendModes) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        NativeEngineBridge.BLEND_MODE_NAMES.forEachIndexed { bIdx, bName ->
                                            StudioChip(bName, layer.blendMode == bIdx, palette) {
                                                onSetLayerBlendMode(layer.id, bIdx)
                                            }
                                        }
                                    }
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    if (profile.showAlphaLockClip) {
                                        StudioChip("α Lock", layer.alphaLock, palette) { onSetLayerAlphaLock(layer.id, !layer.alphaLock) }
                                        StudioChip("Clip", layer.clipped, palette) { onSetLayerClipped(layer.id, !layer.clipped) }
                                    }
                                    StudioChip("Flip H", false, palette) { onFlipLayerHorizontal(layer.id) }
                                    StudioChip("Flip V", false, palette) { onFlipLayerVertical(layer.id) }
                                    if (engineIdx > 0) {
                                        StudioChip("Down", false, palette) { onReorderLayer(engineIdx, engineIdx - 1) }
                                        StudioChip("Merge ↓", false, palette) { onMergeLayerDown(layer.id) }
                                    }
                                    if (engineIdx < state.layers.size - 1) {
                                        StudioChip("Up", false, palette) { onReorderLayer(engineIdx, engineIdx + 1) }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            DrawerTab.PAPER -> {
                Column(modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Paper Stock", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    StudioCatalog.PAPER_STOCKS.forEach { stock ->
                        val sel = state.snapshot.paperPreset == stock.id
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (sel) palette.accentSoft else palette.surfaceMuted)
                                .border(1.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(10.dp))
                                .clickable { onSetPaperPreset(stock.id) }
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                        ) {
                            Text(stock.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                            Text(stock.subtitle, fontSize = 10.sp, color = palette.textSecondary)
                        }
                    }
                    LabeledSlider("Tooth Strength", "${(state.snapshot.paperStrength * 100).roundToInt()}%", state.snapshot.paperStrength, 0f..1.5f, palette, onSetPaperStrength)
                    Text("Background Tone", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioChip("Transp", state.snapshot.bgTransparent, palette) { onSetBackground(state.snapshot.bgArgb, !state.snapshot.bgTransparent) }
                        StudioCatalog.BG_SWATCHES.forEach { sw ->
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(Color(sw))
                                    .border(if (state.snapshot.bgArgb == sw && !state.snapshot.bgTransparent) 2.dp else 1.dp, if (state.snapshot.bgArgb == sw) palette.accent else palette.border, CircleShape)
                                    .clickable { onSetBackground(sw, false) },
                            )
                        }
                    }
                }
            }
            DrawerTab.CANVAS -> {
                Column(modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${state.snapshot.canvasWidth} × ${state.snapshot.canvasHeight} px", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioChip("Fit View", false, palette, onFitCanvas, Modifier.weight(1f))
                        StudioChip(if (state.viewFlipX) "Flipped" else "Flip View", state.viewFlipX, palette, onToggleViewFlipX, Modifier.weight(1f))
                    }
                    Text("Symmetry", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        StudioCatalog.SYMMETRY_LABELS.forEachIndexed { idx, label ->
                            StudioChip(label, state.snapshot.symmetryMode == idx, palette) { onSetSymmetryMode(idx) }
                        }
                    }
                    Text("Perspective", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        StudioCatalog.PERSPECTIVE_LABELS.forEachIndexed { idx, label ->
                            StudioChip(label, state.perspectiveMode == idx, palette) { onSetPerspectiveGuide(idx, state.perspectiveHorizonY) }
                        }
                    }
                    Text("Canvas Presets", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                    StudioCatalog.CANVAS_PRESETS.forEach { preset ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                .clickable { onResizeCanvas(preset.width, preset.height) }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(preset.label, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                            Text(preset.subtitle, fontSize = 10.sp, color = palette.textSecondary)
                        }
                    }
                }
            }
            DrawerTab.EXPORT -> {
                Column(modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Export & Interchange", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                    ExportFormat.values().forEach { fmt ->
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(palette.surfaceMuted).padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("${fmt.label} (${fmt.ext.uppercase()})", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StudioChip("Save", false, palette, { onExport(fmt, false) }, Modifier.weight(1f))
                                StudioChip("Share", true, palette, { onExport(fmt, true) }, Modifier.weight(1f))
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
