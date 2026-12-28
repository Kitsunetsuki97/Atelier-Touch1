package com.ateliertouch.studio

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

enum class BrushCategory(val label: String) {
    SKETCH("Sketch"),
    PAINT("Paint"),
    FX("FX"),
    UTILITY("Utility"),
}

data class StudioBrushPreset(
    val id: String,
    val label: String,
    val fullName: String,
    val category: BrushCategory,
    val brushMode: Int,
    val defaultSize: Float,
    val defaultOpacity: Float,
    val defaultHardness: Float,
    val defaultSpacing: Float,
)

object BrushCatalog {
    val ALL: List<StudioBrushPreset> = listOf(
        // Sketch
        StudioBrushPreset("pencil", "Pencil", "Graphite Pencil", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_PENCIL, 7f, 0.85f, 0.55f, 0.08f),
        StudioBrushPreset("rotring", "Rotring", "Rotring Technical", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_ROTRING, 5f, 1.0f, 0.96f, 0.06f),
        StudioBrushPreset("calligraphy", "Pen", "Pen Brush", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_CALLIGRAPHY, 16f, 0.96f, 0.88f, 0.07f),
        StudioBrushPreset("marker", "Marker", "Alcohol Marker", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_MARKER, 26f, 0.62f, 0.72f, 0.08f),
        StudioBrushPreset("charcoal", "Coal", "Willow Charcoal", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_CHARCOAL, 28f, 0.78f, 0.35f, 0.10f),
        StudioBrushPreset("pastel", "Pastel", "Oil Pastel", BrushCategory.SKETCH, NativeEngineBridge.BRUSH_PASTEL, 24f, 0.88f, 0.45f, 0.09f),
        // Paint
        StudioBrushPreset("round", "Brush", "Round Brush", BrushCategory.PAINT, NativeEngineBridge.BRUSH_PAINT, 26f, 0.82f, 0.48f, 0.10f),
        StudioBrushPreset("watercolor", "Water", "Watercolor Wash", BrushCategory.PAINT, NativeEngineBridge.BRUSH_WATERCOLOR, 42f, 0.46f, 0.22f, 0.12f),
        StudioBrushPreset("oil", "Oil", "Oil Impasto", BrushCategory.PAINT, NativeEngineBridge.BRUSH_OIL, 34f, 0.92f, 0.58f, 0.09f),
        StudioBrushPreset("acrylic", "Acrylic", "Acrylic Heavy", BrushCategory.PAINT, NativeEngineBridge.BRUSH_ACRYLIC, 30f, 0.90f, 0.65f, 0.10f),
        StudioBrushPreset("km", "KM", "Pigment KM Mix", BrushCategory.PAINT, NativeEngineBridge.BRUSH_PIGMENT_KM, 34f, 0.85f, 0.45f, 0.12f),
        // FX
        StudioBrushPreset("airbrush", "Air", "Soft Airbrush", BrushCategory.FX, NativeEngineBridge.BRUSH_AIRBRUSH, 58f, 0.28f, 0.08f, 0.08f),
        StudioBrushPreset("splatter", "Splat", "Ink Splatter", BrushCategory.FX, NativeEngineBridge.BRUSH_SPLATTER, 44f, 0.85f, 0.60f, 0.26f),
        // Utility
        StudioBrushPreset("smudge", "Smudge", "Smudge Blender", BrushCategory.UTILITY, NativeEngineBridge.BRUSH_SMUDGE, 36f, 0.72f, 0.28f, 0.09f),
        StudioBrushPreset("eraser", "Erase", "Clean Eraser", BrushCategory.UTILITY, NativeEngineBridge.BRUSH_ERASER, 32f, 1.0f, 0.84f, 0.08f),
    )

    val DEFAULT_DOCK: List<StudioBrushPreset> = listOf(
        ALL[0],  // Pencil
        ALL[1],  // Rotring
        ALL[6],  // Round Brush
        ALL[13], // Smudge
        ALL[14], // Eraser
    )

    fun byId(id: String): StudioBrushPreset? = ALL.firstOrNull { it.id == id }
}

enum class ToolMode {
    BRUSH,
    FILL,
    EYEDROPPER,
    SHAPE,
}

enum class DrawerTab(val label: String) {
    LAYERS("Layers"),
    PAPER("Paper"),
    CANVAS("Canvas"),
    EXPORT("Export"),
}

data class StudioUiState(
    val dockSlots: List<StudioBrushPreset> = BrushCatalog.DEFAULT_DOCK,
    val activeDockIndex: Int = 0,
    val activeToolMode: ToolMode = ToolMode.BRUSH,
    val activeShapeKind: Int = NativeEngineBridge.SHAPE_LINE,
    val activeColorArgb: Int = 0xFF1A1A1E.toInt(),
    val dishColorB: Int = 0xFF2E5C8A.toInt(),
    val recentColors: List<Int> = listOf(
        0xFF1A1A1E.toInt(),
        0xFFC94A38.toInt(),
        0xFF2E5C8A.toInt(),
        0xFFE29D3B.toInt(),
    ),
    val brushSize: Float = BrushCatalog.DEFAULT_DOCK[0].defaultSize,
    val brushOpacity: Float = BrushCatalog.DEFAULT_DOCK[0].defaultOpacity,
    val brushHardness: Float = BrushCatalog.DEFAULT_DOCK[0].defaultHardness,
    val brushSpacing: Float = BrushCatalog.DEFAULT_DOCK[0].defaultSpacing,
    val fillTolerance: Float = 0.22f,
    val showLayersDrawer: Boolean = false,
    val showColorPicker: Boolean = false,
    val showBrushTuning: Boolean = false,
    val showBrushLibrary: Boolean = false,
    val showGuidesPopover: Boolean = false,
    val showShapesPopover: Boolean = false,
    val showStabilizerPopover: Boolean = false,
    val drawerTab: DrawerTab = DrawerTab.LAYERS,
    val flippedViewX: Boolean = false,
    val eyedropperPreview: Pair<Float, Float>? = null,
    val eyedropperColor: Int = 0xFF1A1A1E.toInt(),
    val snapshot: EngineSnapshot = EngineSnapshot(),
    val layers: List<LayerUiInfo> = emptyList(),
    val brushFileCount: Int = 0,
    val brushFileNames: List<String> = emptyList(),
    val exportStatus: String = "",
) {
    val activePreset: StudioBrushPreset
        get() = dockSlots.getOrElse(activeDockIndex) { BrushCatalog.DEFAULT_DOCK[0] }
}

private val BgPanel = Color(0xEB1B1B20)
private val BgPanelSolid = Color(0xFF1A1A20)
private val BgChip = Color(0xFF282832)
private val BorderSubtle = Color(0xFF363643)
private val AccentColor = Color(0xFFE85D3F)
private val TextPrimary = Color(0xFFF3F3F6)
private val TextMuted = Color(0xFF9F9FAD)

private val QuickToneSwatches = listOf(
    0xFF141418.toInt(),
    0xFF3E3A36.toInt(),
    0xFF7C4D3B.toInt(),
    0xFFC94A38.toInt(),
    0xFFE29D3B.toInt(),
    0xFF3F7D58.toInt(),
    0xFF2E5C8A.toInt(),
    0xFFF4EFE6.toInt(),
)

private val PaperStocks = listOf(
    NativeEngineBridge.PAPER_SMOOTH to "Smooth",
    NativeEngineBridge.PAPER_SKETCH to "Sketch",
    NativeEngineBridge.PAPER_HOT_PRESS to "Hot Press",
    NativeEngineBridge.PAPER_COLD_PRESS to "Cold Press",
    NativeEngineBridge.PAPER_ROUGH_TORCHON to "Torchon",
    NativeEngineBridge.PAPER_CANVAS_WEAVE to "Canvas",
    NativeEngineBridge.PAPER_LAID_CHARCOAL to "Charcoal",
)

private val BackgroundSwatches = listOf(
    Triple(0xFFFFFFFF.toInt(), false, "White"),
    Triple(0xFFF7F3EA.toInt(), false, "Cream"),
    Triple(0xFFF0E6D2.toInt(), false, "Parchment"),
    Triple(0xFFE7DDD0.toInt(), false, "Warm Gray"),
    Triple(0xFFDCD6CC.toInt(), false, "Newsprint"),
    Triple(0xFFE3EAF0.toInt(), false, "Ice Blue"),
    Triple(0xFFE3ECE5.toInt(), false, "Sage"),
    Triple(0xFFF1E3E6.toInt(), false, "Blush"),
    Triple(0xFF3A3C42.toInt(), false, "Slate"),
    Triple(0xFF232428.toInt(), false, "Graphite"),
    Triple(0xFF121216.toInt(), false, "Charcoal"),
    Triple(0x00000000, true, "Clear"),
)

private val CanvasPresets = listOf(
    Triple("Portrait", 2400, 3200),
    Triple("Square", 2400, 2400),
    Triple("Landscape", 3200, 1800),
    Triple("Phone", 1440, 3200),
    Triple("Classic", 3200, 2400),
    Triple("Ultra HD", 3000, 4000),
    Triple("A4 300 DPI", 2480, 3508),
    Triple("Letter 300", 2550, 3300),
)

private val SymmetryOptions = listOf(
    NativeEngineBridge.SYMMETRY_OFF to "Off",
    NativeEngineBridge.SYMMETRY_VERTICAL to "Vertical",
    NativeEngineBridge.SYMMETRY_HORIZONTAL to "Horizontal",
    NativeEngineBridge.SYMMETRY_QUADRANT to "Quadrant",
    NativeEngineBridge.SYMMETRY_RADIAL_8 to "Radial 8x",
)

private val ShapeOptions = listOf(
    Pair(null, "Freehand"),
    Pair(NativeEngineBridge.SHAPE_LINE, "Line"),
    Pair(NativeEngineBridge.SHAPE_RECT, "Rect"),
    Pair(NativeEngineBridge.SHAPE_ELLIPSE, "Ellipse"),
)

@Composable
fun StudioOverlay(
    state: StudioUiState,
    onSelectDockIndex: (Int) -> Unit,
    onAssignBrushToActiveSlot: (StudioBrushPreset) -> Unit,
    onSelectToolMode: (ToolMode) -> Unit,
    onSelectShapeKind: (Int?) -> Unit,
    onColorChanged: (Int) -> Unit,
    onCommitRecentColor: (Int) -> Unit,
    onDishColorBChanged: (Int) -> Unit,
    onMixColorsKM: (Int, Int, Float) -> Int,
    onSizeChanged: (Float) -> Unit,
    onOpacityChanged: (Float) -> Unit,
    onHardnessChanged: (Float) -> Unit,
    onSpacingChanged: (Float) -> Unit,
    onFillToleranceChanged: (Float) -> Unit,
    onToggleBrushTuning: () -> Unit,
    onToggleBrushLibrary: () -> Unit,
    onToggleColorPicker: () -> Unit,
    onToggleLayersDrawer: () -> Unit,
    onSelectDrawerTab: (DrawerTab) -> Unit,
    onToggleGuidesPopover: () -> Unit,
    onToggleShapesPopover: () -> Unit,
    onToggleStabilizerPopover: () -> Unit,
    onSelectSymmetry: (Int) -> Unit,
    onStabilizerChanged: (Float) -> Unit,
    onPressureGammaChanged: (Float) -> Unit,
    onFlipViewX: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onResetView: () -> Unit,
    onSelectLayer: (Int) -> Unit,
    onAddLayer: () -> Unit,
    onDuplicateLayer: (Int) -> Unit,
    onMergeLayerDown: (Int) -> Unit,
    onReorderLayer: (Int, Int) -> Unit,
    onFlipLayerHorizontal: (Int) -> Unit,
    onFlipLayerVertical: (Int) -> Unit,
    onToggleLayerVisible: (Int, Boolean) -> Unit,
    onLayerOpacityChanged: (Int, Float) -> Unit,
    onLayerBlendModeChanged: (Int, Int) -> Unit,
    onLayerAlphaLockChanged: (Int, Boolean) -> Unit,
    onLayerClippedChanged: (Int, Boolean) -> Unit,
    onClearLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onSelectPaper: (Int) -> Unit,
    onPaperStrengthChanged: (Float) -> Unit,
    onSelectBackground: (Int, Boolean) -> Unit,
    onSelectCanvasSize: (Int, Int) -> Unit,
    onRescanBrushes: () -> Unit,
    onSaveToGallery: () -> Unit,
    onShareArtwork: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        // Top-left floating tools strip
        Row(
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(start = 10.dp, top = 10.dp, end = 66.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 5.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            IconButtonBox(enabled = state.snapshot.undoCount > 0, onClick = onUndo) {
                UndoArrowIcon(enabled = state.snapshot.undoCount > 0)
            }
            IconButtonBox(enabled = state.snapshot.redoCount > 0, onClick = onRedo) {
                RedoArrowIcon(enabled = state.snapshot.redoCount > 0)
            }
            HairlineDivider()
            CompactChip("FIT", active = false, onClick = onResetView)
            CompactChip("FLIP", active = state.flippedViewX, onClick = onFlipViewX)
            HairlineDivider()
            IconButtonBox(
                enabled = true,
                active = state.activeToolMode == ToolMode.EYEDROPPER,
                onClick = {
                    onSelectToolMode(
                        if (state.activeToolMode == ToolMode.EYEDROPPER) ToolMode.BRUSH else ToolMode.EYEDROPPER
                    )
                },
            ) {
                EyedropperIcon(tint = if (state.activeToolMode == ToolMode.EYEDROPPER) AccentColor else TextPrimary)
            }
            IconButtonBox(
                enabled = true,
                active = state.activeToolMode == ToolMode.FILL,
                onClick = {
                    onSelectToolMode(
                        if (state.activeToolMode == ToolMode.FILL) ToolMode.BRUSH else ToolMode.FILL
                    )
                },
            ) {
                FillBucketIcon(tint = if (state.activeToolMode == ToolMode.FILL) AccentColor else TextPrimary)
            }
            IconButtonBox(
                enabled = true,
                active = state.showGuidesPopover || state.snapshot.symmetryMode != NativeEngineBridge.SYMMETRY_OFF,
                onClick = onToggleGuidesPopover,
            ) {
                SymmetryIcon(
                    tint = if (state.showGuidesPopover || state.snapshot.symmetryMode != NativeEngineBridge.SYMMETRY_OFF) {
                        AccentColor
                    } else {
                        TextPrimary
                    }
                )
            }
            IconButtonBox(
                enabled = true,
                active = state.showShapesPopover || state.activeToolMode == ToolMode.SHAPE,
                onClick = onToggleShapesPopover,
            ) {
                ShapeIcon(
                    tint = if (state.showShapesPopover || state.activeToolMode == ToolMode.SHAPE) {
                        AccentColor
                    } else {
                        TextPrimary
                    }
                )
            }
            CompactChip(
                text = "CURVE",
                active = state.showStabilizerPopover,
                onClick = onToggleStabilizerPopover,
            )
        }

        // Top-right floating Layers button
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(end = 10.dp, top = 10.dp)
                .size(44.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(if (state.showLayersDrawer) AccentColor else BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(14.dp))
                .clickable(onClick = onToggleLayersDrawer),
            contentAlignment = Alignment.Center,
        ) {
            LayersStackIcon(tint = TextPrimary)
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(3.dp)
                    .size(16.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF121215)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = state.snapshot.layerCount.toString(),
                    color = TextPrimary,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        // Symmetry popover
        AnimatedVisibility(
            visible = state.showGuidesPopover,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 60.dp),
        ) {
            PopoverCard(title = "Symmetry Guides") {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    SymmetryOptions.forEach { (mode, label) ->
                        ChoiceChip(
                            label = label,
                            selected = state.snapshot.symmetryMode == mode,
                            onClick = { onSelectSymmetry(mode) },
                        )
                    }
                }
            }
        }

        // Shapes popover
        AnimatedVisibility(
            visible = state.showShapesPopover,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 60.dp),
        ) {
            PopoverCard(title = "Shape Assist") {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ShapeOptions.forEach { (kind, label) ->
                        val selected = if (kind == null) {
                            state.activeToolMode != ToolMode.SHAPE
                        } else {
                            state.activeToolMode == ToolMode.SHAPE && state.activeShapeKind == kind
                        }
                        ChoiceChip(
                            label = label,
                            selected = selected,
                            onClick = { onSelectShapeKind(kind) },
                        )
                    }
                }
            }
        }

        // Stabilizer & S Pen Pressure Curve popover
        AnimatedVisibility(
            visible = state.showStabilizerPopover,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 60.dp),
        ) {
            PopoverCard(title = "Stabilizer & S Pen Curve", widthDp = 286) {
                LabeledSlider(
                    label = "Stroke Smoothing",
                    valueText = "${(state.snapshot.stabilizer * 100).roundToInt()}%",
                    value = state.snapshot.stabilizer,
                    range = 0f..0.92f,
                    onValueChange = onStabilizerChanged,
                )
                Text("Pressure Response", color = TextMuted, fontSize = 11.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val curves = listOf(
                        Triple(0.65f, "Soft", kotlin.math.abs(state.snapshot.pressureGamma - 0.65f) < 0.1f),
                        Triple(1.0f, "Linear", kotlin.math.abs(state.snapshot.pressureGamma - 1.0f) < 0.1f),
                        Triple(1.6f, "Firm", kotlin.math.abs(state.snapshot.pressureGamma - 1.6f) < 0.1f),
                    )
                    curves.forEach { (gamma, label, selected) ->
                        ChoiceChip(
                            label = label,
                            selected = selected,
                            onClick = { onPressureGammaChanged(gamma) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        // Bottom-left floating Colors button
        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 10.dp, bottom = 16.dp)
                .size(46.dp)
                .clip(CircleShape)
                .background(BgPanel)
                .border(
                    width = if (state.showColorPicker) 2.5.dp else 1.5.dp,
                    color = if (state.showColorPicker) AccentColor else BorderSubtle,
                    shape = CircleShape,
                )
                .clickable(onClick = onToggleColorPicker),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(CircleShape)
                    .background(Color(state.activeColorArgb))
                    .border(1.5.dp, Color.White.copy(alpha = 0.65f), CircleShape),
            )
        }

        // Bottom-right floating Brush Library button
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 10.dp, bottom = 16.dp)
                .size(46.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(if (state.showBrushLibrary) AccentColor else BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(14.dp))
                .clickable(onClick = onToggleBrushLibrary),
            contentAlignment = Alignment.Center,
        ) {
            LibraryGridIcon(tint = TextPrimary)
        }

        // Tool Dynamics popover (Size, Opacity, Hardness, Spacing, Fill Tolerance)
        AnimatedVisibility(
            visible = state.showBrushTuning && !state.showColorPicker && !state.showBrushLibrary,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 84.dp),
        ) {
            PopoverCard(
                title = if (state.activeToolMode == ToolMode.FILL) "Fill Tool" else state.activePreset.fullName,
                widthDp = 280,
            ) {
                if (state.activeToolMode == ToolMode.FILL) {
                    LabeledSlider(
                        label = "Tolerance",
                        valueText = "${(state.fillTolerance * 100).roundToInt()}%",
                        value = state.fillTolerance,
                        range = 0.02f..0.85f,
                        onValueChange = onFillToleranceChanged,
                    )
                    LabeledSlider(
                        label = "Opacity",
                        valueText = "${(state.brushOpacity * 100).roundToInt()}%",
                        value = state.brushOpacity,
                        range = 0.05f..1.0f,
                        onValueChange = onOpacityChanged,
                    )
                } else {
                    LabeledSlider(
                        label = "Size",
                        valueText = "${state.brushSize.roundToInt()} px",
                        value = state.brushSize,
                        range = 1f..180f,
                        onValueChange = onSizeChanged,
                    )
                    LabeledSlider(
                        label = "Opacity",
                        valueText = "${(state.brushOpacity * 100).roundToInt()}%",
                        value = state.brushOpacity,
                        range = 0.05f..1.0f,
                        onValueChange = onOpacityChanged,
                    )
                    LabeledSlider(
                        label = "Hardness",
                        valueText = "${(state.brushHardness * 100).roundToInt()}%",
                        value = state.brushHardness,
                        range = 0.05f..1.0f,
                        onValueChange = onHardnessChanged,
                    )
                    LabeledSlider(
                        label = "Spacing",
                        valueText = "${(state.brushSpacing * 100).roundToInt()}%",
                        value = state.brushSpacing,
                        range = 0.04f..0.55f,
                        onValueChange = onSpacingChanged,
                    )
                }
            }
        }

        // 5-slot customizable bottom dock
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 14.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(22.dp))
                .padding(horizontal = 6.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            state.dockSlots.forEachIndexed { idx, preset ->
                val selected = state.activeToolMode == ToolMode.BRUSH && idx == state.activeDockIndex
                Column(
                    modifier = Modifier
                        .width(48.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (selected) AccentColor.copy(alpha = 0.22f) else Color.Transparent)
                        .border(
                            width = if (selected) 1.dp else 0.dp,
                            color = if (selected) AccentColor else Color.Transparent,
                            shape = RoundedCornerShape(14.dp),
                        )
                        .clickable {
                            if (selected) onToggleBrushTuning() else onSelectDockIndex(idx)
                        }
                        .padding(vertical = 5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    BrushModeIcon(
                        brushMode = preset.brushMode,
                        tint = if (selected) AccentColor else TextPrimary,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = preset.label,
                        color = if (selected) AccentColor else TextMuted,
                        fontSize = 9.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }

        // Full 15-Brush Library Popover
        AnimatedVisibility(
            visible = state.showBrushLibrary,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 10.dp, bottom = 74.dp),
        ) {
            BrushLibraryPopover(
                activeSlotLabel = "Slot ${state.activeDockIndex + 1}",
                activePresetId = state.activePreset.id,
                onSelectPreset = onAssignBrushToActiveSlot,
                onClose = onToggleBrushLibrary,
            )
        }

        // Floating Color Studio (Wheel + Harmonies + KM Paint Dish + Quick Tones + Recent)
        AnimatedVisibility(
            visible = state.showColorPicker,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 10.dp, bottom = 74.dp),
        ) {
            ColorStudioPopover(
                colorArgb = state.activeColorArgb,
                dishColorB = state.dishColorB,
                recentColors = state.recentColors,
                onColorChanged = onColorChanged,
                onCommitRecentColor = onCommitRecentColor,
                onDishColorBChanged = onDishColorBChanged,
                onMixColorsKM = onMixColorsKM,
                onClose = onToggleColorPicker,
            )
        }

        // Right-side Studio Drawer (Layers / Paper / Canvas / Export)
        AnimatedVisibility(
            visible = state.showLayersDrawer,
            enter = slideInHorizontally { it } + fadeIn(),
            exit = slideOutHorizontally { it } + fadeOut(),
            modifier = Modifier.align(Alignment.CenterEnd),
        ) {
            StudioDrawer(
                state = state,
                onClose = onToggleLayersDrawer,
                onSelectTab = onSelectDrawerTab,
                onSelectLayer = onSelectLayer,
                onAddLayer = onAddLayer,
                onDuplicateLayer = onDuplicateLayer,
                onMergeLayerDown = onMergeLayerDown,
                onReorderLayer = onReorderLayer,
                onFlipLayerHorizontal = onFlipLayerHorizontal,
                onFlipLayerVertical = onFlipLayerVertical,
                onToggleLayerVisible = onToggleLayerVisible,
                onLayerOpacityChanged = onLayerOpacityChanged,
                onLayerBlendModeChanged = onLayerBlendModeChanged,
                onLayerAlphaLockChanged = onLayerAlphaLockChanged,
                onLayerClippedChanged = onLayerClippedChanged,
                onClearLayer = onClearLayer,
                onDeleteLayer = onDeleteLayer,
                onSelectPaper = onSelectPaper,
                onPaperStrengthChanged = onPaperStrengthChanged,
                onSelectBackground = onSelectBackground,
                onSelectCanvasSize = onSelectCanvasSize,
                onRescanBrushes = onRescanBrushes,
                onSaveToGallery = onSaveToGallery,
                onShareArtwork = onShareArtwork,
            )
        }

        // Eyedropper Loupe Overlay when dragging to sample color
        val preview = state.eyedropperPreview
        if (preview != null) {
            val density = LocalDensity.current
            val loupeSizePx = with(density) { 64.dp.toPx() }
            val offsetY = with(density) { 78.dp.toPx() }
            Box(
                modifier = Modifier
                    .offset {
                        IntOffset(
                            (preview.first - loupeSizePx * 0.5f).roundToInt(),
                            (preview.second - loupeSizePx - offsetY).roundToInt(),
                        )
                    }
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(Color(state.eyedropperColor))
                    .border(3.dp, Color.White, CircleShape)
                    .border(4.dp, Color(0xAA000000), CircleShape),
            )
        }
    }
}

@Composable
private fun BrushLibraryPopover(
    activeSlotLabel: String,
    activePresetId: String,
    onSelectPreset: (StudioBrushPreset) -> Unit,
    onClose: () -> Unit,
) {
    var selectedCategory by remember { mutableStateOf<BrushCategory?>(null) }
    val filtered = if (selectedCategory == null) {
        BrushCatalog.ALL
    } else {
        BrushCatalog.ALL.filter { it.category == selectedCategory }
    }

    Column(
        modifier = Modifier
            .width(296.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(BgPanelSolid)
            .border(1.dp, BorderSubtle, RoundedCornerShape(18.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("Brush Library (15)", color = TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text("Assigns to $activeSlotLabel", color = TextMuted, fontSize = 10.sp)
            }
            Text(
                text = "✕",
                color = TextMuted,
                fontSize = 14.sp,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(onClick = onClose)
                    .padding(horizontal = 6.dp, vertical = 4.dp),
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            ChoiceChip("All", selectedCategory == null, onClick = { selectedCategory = null })
            BrushCategory.entries.forEach { cat ->
                ChoiceChip(cat.label, selectedCategory == cat, onClick = { selectedCategory = cat })
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .height(248.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            items(filtered, key = { it.id }) { preset ->
                val isCurrent = preset.id == activePresetId
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isCurrent) AccentColor.copy(alpha = 0.22f) else BgChip)
                        .border(1.dp, if (isCurrent) AccentColor else Color.Transparent, RoundedCornerShape(10.dp))
                        .clickable { onSelectPreset(preset) }
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    BrushModeIcon(
                        brushMode = preset.brushMode,
                        tint = if (isCurrent) AccentColor else TextPrimary,
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(preset.fullName, color = TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Text(
                            "${preset.category.label} • ${preset.defaultSize.roundToInt()}px • ${(preset.defaultOpacity * 100).roundToInt()}%",
                            color = TextMuted,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                    if (isCurrent) {
                        Text("ACTIVE", color = AccentColor, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun ColorStudioPopover(
    colorArgb: Int,
    dishColorB: Int,
    recentColors: List<Int>,
    onColorChanged: (Int) -> Unit,
    onCommitRecentColor: (Int) -> Unit,
    onDishColorBChanged: (Int) -> Unit,
    onMixColorsKM: (Int, Int, Float) -> Int,
    onClose: () -> Unit,
) {
    var hue by remember { mutableFloatStateOf(0f) }
    var sat by remember { mutableFloatStateOf(0f) }
    var value by remember { mutableFloatStateOf(0.12f) }
    var mixRatio by remember { mutableFloatStateOf(0.5f) }

    LaunchedEffect(colorArgb) {
        val hsv = FloatArray(3)
        android.graphics.Color.colorToHSV(colorArgb, hsv)
        hue = hsv[0]
        sat = hsv[1]
        value = hsv[2]
    }

    val mixedColor = remember(colorArgb, dishColorB, mixRatio) {
        onMixColorsKM(colorArgb, dishColorB, mixRatio)
    }

    val harmonies = remember(hue, sat, value) {
        listOf(
            "Comp" to listOf((hue + 180f) % 360f),
            "Analog" to listOf((hue + 30f) % 360f, (hue + 330f) % 360f),
            "Triad" to listOf((hue + 120f) % 360f, (hue + 240f) % 360f),
        )
    }

    Column(
        modifier = Modifier
            .width(268.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(BgPanelSolid)
            .border(1.dp, BorderSubtle, RoundedCornerShape(18.dp))
            .verticalScroll(rememberScrollState())
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Color Studio", color = TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Text(
                text = String.format("#%06X", 0xFFFFFF and colorArgb),
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
            )
        }

        // HSV Wheel + SV Square
        Box(
            modifier = Modifier
                .size(182.dp)
                .align(Alignment.CenterHorizontally)
                .pointerInput(Unit) {
                    detectTapGestures { pos ->
                        updateHsvFromWheel(pos, size.width.toFloat(), size.height.toFloat(), hue, sat, value) { nh, ns, nv ->
                            hue = nh; sat = ns; value = nv
                            val c = android.graphics.Color.HSVToColor(floatArrayOf(nh, ns, nv))
                            onColorChanged(c)
                            onCommitRecentColor(c)
                        }
                    }
                }
                .pointerInput(Unit) {
                    detectDragGestures(
                        onDragEnd = { onCommitRecentColor(android.graphics.Color.HSVToColor(floatArrayOf(hue, sat, value))) },
                    ) { change, _ ->
                        change.consume()
                        updateHsvFromWheel(change.position, size.width.toFloat(), size.height.toFloat(), hue, sat, value) { nh, ns, nv ->
                            hue = nh; sat = ns; value = nv
                            onColorChanged(android.graphics.Color.HSVToColor(floatArrayOf(nh, ns, nv)))
                        }
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width * 0.5f
                val cy = size.height * 0.5f
                val outerR = size.minDimension * 0.47f
                val strokeW = size.minDimension * 0.11f

                val ringColors = (0..360 step 30).map { deg ->
                    Color(android.graphics.Color.HSVToColor(floatArrayOf(deg.toFloat(), 1f, 1f)))
                }
                drawCircle(
                    brush = Brush.sweepGradient(ringColors, Offset(cx, cy)),
                    radius = outerR - strokeW * 0.5f,
                    center = Offset(cx, cy),
                    style = Stroke(width = strokeW),
                )
                val hueRad = hue * (PI / 180.0)
                val hx = cx + (outerR - strokeW * 0.5f) * cos(hueRad).toFloat()
                val hy = cy + (outerR - strokeW * 0.5f) * sin(hueRad).toFloat()
                drawCircle(Color.White, radius = 6.dp.toPx(), center = Offset(hx, hy), style = Stroke(2.dp.toPx()))

                val sqHalf = outerR * 0.46f
                val left = cx - sqHalf
                val top = cy - sqHalf
                val side = sqHalf * 2f
                val pureHue = Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, 1f, 1f)))
                drawRect(
                    brush = Brush.horizontalGradient(listOf(Color.White, pureHue), startX = left, endX = left + side),
                    topLeft = Offset(left, top),
                    size = Size(side, side),
                )
                drawRect(
                    brush = Brush.verticalGradient(listOf(Color.Transparent, Color.Black), startY = top, endY = top + side),
                    topLeft = Offset(left, top),
                    size = Size(side, side),
                )
                val sx = left + sat * side
                val sy = top + (1f - value) * side
                drawCircle(Color.White, radius = 5.5.dp.toPx(), center = Offset(sx, sy), style = Stroke(2.dp.toPx()))
            }
        }

        // Harmonies row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            harmonies.forEach { (label, hues) ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(label, color = TextMuted, fontSize = 9.sp)
                    hues.forEach { h ->
                        val c = android.graphics.Color.HSVToColor(floatArrayOf(h, sat.coerceAtLeast(0.45f), value.coerceAtLeast(0.55f)))
                        Box(
                            modifier = Modifier
                                .size(16.dp)
                                .clip(CircleShape)
                                .background(Color(c))
                                .border(1.dp, Color.White.copy(alpha = 0.25f), CircleShape)
                                .clickable {
                                    onColorChanged(c)
                                    onCommitRecentColor(c)
                                },
                        )
                    }
                }
            }
        }

        HorizontalDivider(color = BorderSubtle)

        // Kubelka-Munk Paint Mixing Dish
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("KM Paint Dish", color = TextMuted, fontSize = 10.sp, fontWeight = FontWeight.Medium)
            Text(
                text = "Set B",
                color = AccentColor,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(AccentColor.copy(alpha = 0.14f))
                    .clickable { onDishColorBChanged(colorArgb) }
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .clip(CircleShape)
                    .background(Color(colorArgb))
                    .border(1.dp, Color.White.copy(alpha = 0.35f), CircleShape),
            )
            Slider(
                value = mixRatio,
                onValueChange = { mixRatio = it },
                valueRange = 0f..1f,
                modifier = Modifier.weight(1f),
                colors = SliderDefaults.colors(
                    thumbColor = Color(mixedColor),
                    activeTrackColor = AccentColor,
                    inactiveTrackColor = BgChip,
                ),
            )
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .clip(CircleShape)
                    .background(Color(dishColorB))
                    .border(1.dp, Color.White.copy(alpha = 0.35f), CircleShape),
            )
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(Color(mixedColor))
                    .border(1.5.dp, AccentColor, RoundedCornerShape(8.dp))
                    .clickable {
                        onColorChanged(mixedColor)
                        onCommitRecentColor(mixedColor)
                    },
            )
        }

        // Quick Tones palette
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            QuickToneSwatches.forEach { swatch ->
                val active = (swatch and 0x00FFFFFF) == (colorArgb and 0x00FFFFFF)
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(Color(swatch))
                        .border(
                            width = if (active) 2.dp else 1.dp,
                            color = if (active) AccentColor else Color.White.copy(alpha = 0.25f),
                            shape = CircleShape,
                        )
                        .clickable {
                            onColorChanged(swatch)
                            onCommitRecentColor(swatch)
                        },
                )
            }
        }

        // Recent colors
        if (recentColors.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Recent", color = TextMuted, fontSize = 9.sp)
                recentColors.take(7).forEach { recent ->
                    Box(
                        modifier = Modifier
                            .size(18.dp)
                            .clip(RoundedCornerShape(5.dp))
                            .background(Color(recent))
                            .border(1.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(5.dp))
                            .clickable { onColorChanged(recent) },
                    )
                }
            }
        }

        Text(
            text = "Done",
            color = AccentColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier
                .align(Alignment.End)
                .clip(RoundedCornerShape(8.dp))
                .clickable(onClick = onClose)
                .padding(horizontal = 8.dp, vertical = 4.dp),
        )
    }
}

private fun updateHsvFromWheel(
    pos: Offset,
    w: Float,
    h: Float,
    curH: Float,
    curS: Float,
    curV: Float,
    onResult: (Float, Float, Float) -> Unit,
) {
    val cx = w * 0.5f
    val cy = h * 0.5f
    val outerR = minOf(w, h) * 0.47f
    val innerR = outerR - minOf(w, h) * 0.13f
    val dx = pos.x - cx
    val dy = pos.y - cy
    val dist = hypot(dx, dy)
    if (dist >= innerR) {
        var angle = (atan2(dy, dx) * 180.0 / PI).toFloat()
        if (angle < 0f) angle += 360f
        onResult(angle, curS, curV)
    } else {
        val sqHalf = outerR * 0.46f
        val left = cx - sqHalf
        val top = cy - sqHalf
        val side = sqHalf * 2f
        val s = ((pos.x - left) / side).coerceIn(0f, 1f)
        val v = (1f - (pos.y - top) / side).coerceIn(0f, 1f)
        onResult(curH, s, v)
    }
}

@Composable
private fun StudioDrawer(
    state: StudioUiState,
    onClose: () -> Unit,
    onSelectTab: (DrawerTab) -> Unit,
    onSelectLayer: (Int) -> Unit,
    onAddLayer: () -> Unit,
    onDuplicateLayer: (Int) -> Unit,
    onMergeLayerDown: (Int) -> Unit,
    onReorderLayer: (Int, Int) -> Unit,
    onFlipLayerHorizontal: (Int) -> Unit,
    onFlipLayerVertical: (Int) -> Unit,
    onToggleLayerVisible: (Int, Boolean) -> Unit,
    onLayerOpacityChanged: (Int, Float) -> Unit,
    onLayerBlendModeChanged: (Int, Int) -> Unit,
    onLayerAlphaLockChanged: (Int, Boolean) -> Unit,
    onLayerClippedChanged: (Int, Boolean) -> Unit,
    onClearLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onSelectPaper: (Int) -> Unit,
    onPaperStrengthChanged: (Float) -> Unit,
    onSelectBackground: (Int, Boolean) -> Unit,
    onSelectCanvasSize: (Int, Int) -> Unit,
    onRescanBrushes: () -> Unit,
    onSaveToGallery: () -> Unit,
    onShareArtwork: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(308.dp)
            .fillMaxHeight()
            .background(BgPanelSolid)
            .border(1.dp, BorderSubtle)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Atelier Studio", color = TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Text(
                text = "✕",
                color = TextMuted,
                fontSize = 15.sp,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(onClick = onClose)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }

        // Tabs
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(BgChip)
                .padding(3.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            DrawerTab.entries.forEach { tab ->
                val selected = state.drawerTab == tab
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (selected) AccentColor else Color.Transparent)
                        .clickable { onSelectTab(tab) }
                        .padding(vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = tab.label,
                        color = if (selected) Color.White else TextMuted,
                        fontSize = 11.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }

        when (state.drawerTab) {
            DrawerTab.LAYERS -> LayersTabContent(
                state = state,
                onSelectLayer = onSelectLayer,
                onAddLayer = onAddLayer,
                onDuplicateLayer = onDuplicateLayer,
                onMergeLayerDown = onMergeLayerDown,
                onReorderLayer = onReorderLayer,
                onFlipLayerHorizontal = onFlipLayerHorizontal,
                onFlipLayerVertical = onFlipLayerVertical,
                onToggleLayerVisible = onToggleLayerVisible,
                onLayerOpacityChanged = onLayerOpacityChanged,
                onLayerBlendModeChanged = onLayerBlendModeChanged,
                onLayerAlphaLockChanged = onLayerAlphaLockChanged,
                onLayerClippedChanged = onLayerClippedChanged,
                onClearLayer = onClearLayer,
                onDeleteLayer = onDeleteLayer,
            )
            DrawerTab.PAPER -> PaperTabContent(
                state = state,
                onSelectPaper = onSelectPaper,
                onPaperStrengthChanged = onPaperStrengthChanged,
                onSelectBackground = onSelectBackground,
            )
            DrawerTab.CANVAS -> CanvasTabContent(
                state = state,
                onSelectCanvasSize = onSelectCanvasSize,
                onRescanBrushes = onRescanBrushes,
            )
            DrawerTab.EXPORT -> ExportTabContent(
                state = state,
                onSaveToGallery = onSaveToGallery,
                onShareArtwork = onShareArtwork,
            )
        }
    }
}

@Composable
private fun LayersTabContent(
    state: StudioUiState,
    onSelectLayer: (Int) -> Unit,
    onAddLayer: () -> Unit,
    onDuplicateLayer: (Int) -> Unit,
    onMergeLayerDown: (Int) -> Unit,
    onReorderLayer: (Int, Int) -> Unit,
    onFlipLayerHorizontal: (Int) -> Unit,
    onFlipLayerVertical: (Int) -> Unit,
    onToggleLayerVisible: (Int, Boolean) -> Unit,
    onLayerOpacityChanged: (Int, Float) -> Unit,
    onLayerBlendModeChanged: (Int, Int) -> Unit,
    onLayerAlphaLockChanged: (Int, Boolean) -> Unit,
    onLayerClippedChanged: (Int, Boolean) -> Unit,
    onClearLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
) {
    val activeLayer = state.layers.firstOrNull { it.id == state.snapshot.activeLayerId }
    val activeIndex = state.layers.indexOfFirst { it.id == state.snapshot.activeLayerId }

    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Quick action bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            ChoiceChip("+ Add", false, onClick = onAddLayer, modifier = Modifier.weight(1f))
            if (activeLayer != null) {
                ChoiceChip("Dup", false, onClick = { onDuplicateLayer(activeLayer.id) }, modifier = Modifier.weight(1f))
                ChoiceChip(
                    label = "Merge",
                    selected = false,
                    onClick = { if (activeIndex > 0) onMergeLayerDown(activeLayer.id) },
                    modifier = Modifier.weight(1f),
                )
            }
        }

        // Layer stack (topmost first)
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            items(state.layers.reversed(), key = { it.id }) { layer ->
                val idx = state.layers.indexOfFirst { it.id == layer.id }
                val selected = layer.id == state.snapshot.activeLayerId
                val blendName = NativeEngineBridge.BLEND_MODE_NAMES.getOrElse(layer.blendMode) { "Normal" }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) AccentColor.copy(alpha = 0.2f) else BgChip)
                        .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(10.dp))
                        .clickable { onSelectLayer(layer.id) }
                        .padding(horizontal = 9.dp, vertical = 7.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Layer ${layer.id}" +
                                    (if (layer.alphaLock) " [LOCK]" else "") +
                                    (if (layer.clipped) " [CLIP]" else ""),
                                color = TextPrimary,
                                fontSize = 12.sp,
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "$blendName • ${(layer.opacity * 100).roundToInt()}% • ${layer.allocatedTiles}t",
                                color = TextMuted,
                                fontSize = 10.sp,
                                fontFamily = FontFamily.Monospace,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                            MiniAction("↑", enabled = idx < state.layers.lastIndex) { onReorderLayer(idx, idx + 1) }
                            MiniAction("↓", enabled = idx > 0) { onReorderLayer(idx, idx - 1) }
                            Text(
                                text = if (layer.visible) "ON" else "OFF",
                                color = if (layer.visible) TextPrimary else TextMuted,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(if (layer.visible) AccentColor.copy(alpha = 0.35f) else Color.Black.copy(alpha = 0.35f))
                                    .clickable { onToggleLayerVisible(layer.id, !layer.visible) }
                                    .padding(horizontal = 5.dp, vertical = 3.dp),
                            )
                        }
                    }
                }
            }
        }

        if (activeLayer != null) {
            HorizontalDivider(color = BorderSubtle)
            LabeledSlider(
                label = "Layer ${activeLayer.id} Opacity",
                valueText = "${(activeLayer.opacity * 100).roundToInt()}%",
                value = activeLayer.opacity,
                range = 0f..1f,
                onValueChange = { onLayerOpacityChanged(activeLayer.id, it) },
            )

            // 10 Blend modes horizontal selector
            Text("Blend Mode", color = TextMuted, fontSize = 10.sp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                NativeEngineBridge.BLEND_MODE_NAMES.forEachIndexed { modeIdx, modeName ->
                    ChoiceChip(
                        label = modeName,
                        selected = activeLayer.blendMode == modeIdx,
                        onClick = { onLayerBlendModeChanged(activeLayer.id, modeIdx) },
                    )
                }
            }

            // Alpha Lock / Clipping Mask / Flip H / Flip V
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                ChoiceChip(
                    label = "Lock",
                    selected = activeLayer.alphaLock,
                    onClick = { onLayerAlphaLockChanged(activeLayer.id, !activeLayer.alphaLock) },
                    modifier = Modifier.weight(1f),
                )
                ChoiceChip(
                    label = "Clip",
                    selected = activeLayer.clipped,
                    onClick = { onLayerClippedChanged(activeLayer.id, !activeLayer.clipped) },
                    modifier = Modifier.weight(1f),
                )
                ChoiceChip("Flip H", false, onClick = { onFlipLayerHorizontal(activeLayer.id) }, modifier = Modifier.weight(1f))
                ChoiceChip("Flip V", false, onClick = { onFlipLayerVertical(activeLayer.id) }, modifier = Modifier.weight(1f))
            }

            // Clear / Delete
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                ChoiceChip("Clear Layer", false, onClick = { onClearLayer(activeLayer.id) }, modifier = Modifier.weight(1f))
                if (state.layers.size > 1) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .background(Color(0x33FF5E4D))
                            .border(1.dp, Color(0x66FF5E4D), RoundedCornerShape(8.dp))
                            .clickable { onDeleteLayer(activeLayer.id) }
                            .padding(vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Delete", color = Color(0xFFFF8A7A), fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun PaperTabContent(
    state: StudioUiState,
    onSelectPaper: (Int) -> Unit,
    onPaperStrengthChanged: (Float) -> Unit,
    onSelectBackground: (Int, Boolean) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Paper Stock (7)", color = TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        PaperStocks.chunked(2).forEach { pair ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                pair.forEach { (preset, label) ->
                    val selected = state.snapshot.paperPreset == preset
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (selected) AccentColor.copy(alpha = 0.25f) else BgChip)
                            .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(9.dp))
                            .clickable { onSelectPaper(preset) }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, color = if (selected) AccentColor else TextPrimary, fontSize = 11.sp)
                    }
                }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }

        LabeledSlider(
            label = "Grain Strength",
            valueText = "${(state.snapshot.paperStrength * 100).roundToInt()}%",
            value = state.snapshot.paperStrength,
            range = 0f..1.5f,
            onValueChange = onPaperStrengthChanged,
        )

        HorizontalDivider(color = BorderSubtle)

        Text("Background Color", color = TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        BackgroundSwatches.chunked(4).forEach { row ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.forEach { (argb, isTransparent, label) ->
                    val selected = if (isTransparent) {
                        state.snapshot.bgTransparent
                    } else {
                        !state.snapshot.bgTransparent && (state.snapshot.bgArgb and 0x00FFFFFF) == (argb and 0x00FFFFFF)
                    }
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (selected) AccentColor.copy(alpha = 0.18f) else BgChip)
                            .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(8.dp))
                            .clickable { onSelectBackground(argb, isTransparent) }
                            .padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(if (isTransparent) Color(0xFFB8B8C0) else Color(argb))
                                .border(1.dp, Color.White.copy(alpha = 0.35f), CircleShape),
                        )
                        Text(label, color = TextMuted, fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun CanvasTabContent(
    state: StudioUiState,
    onSelectCanvasSize: (Int, Int) -> Unit,
    onRescanBrushes: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Canvas Presets (8)", color = TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        CanvasPresets.chunked(2).forEach { pair ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                pair.forEach { (label, w, h) ->
                    val selected = state.snapshot.canvasWidth == w && state.snapshot.canvasHeight == h
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (selected) AccentColor.copy(alpha = 0.24f) else BgChip)
                            .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(9.dp))
                            .clickable { onSelectCanvasSize(w, h) }
                            .padding(vertical = 8.dp, horizontal = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(label, color = if (selected) AccentColor else TextPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                        Text("${w}×${h}", color = TextMuted, fontSize = 9.sp, fontFamily = FontFamily.Monospace)
                    }
                }
            }
        }

        HorizontalDivider(color = BorderSubtle)

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(9.dp))
                .background(BgChip)
                .clickable(onClick = onRescanBrushes)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Brush Folder (${state.brushFileCount})", color = TextPrimary, fontSize = 11.sp)
            Text("Rescan", color = AccentColor, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }
        if (state.brushFileNames.isNotEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(Color(0xFF141418))
                    .padding(8.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                state.brushFileNames.take(12).forEach { name ->
                    Text(name, color = TextMuted, fontSize = 10.sp, fontFamily = FontFamily.Monospace, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        } else {
            Text(
                "Drop .brush / .abr / .png files in Documents/AtelierTouch/Brushes.",
                color = TextMuted,
                fontSize = 10.sp,
            )
        }
    }
}

@Composable
private fun ExportTabContent(
    state: StudioUiState,
    onSaveToGallery: () -> Unit,
    onShareArtwork: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(BgChip)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text("Artwork Details", color = TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(
                "${state.snapshot.canvasWidth} × ${state.snapshot.canvasHeight} px",
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
            )
            Text(
                "${state.snapshot.layerCount} layers • ${state.snapshot.allocatedTiles} active tiles",
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
            )
            Text(
                "${state.snapshot.undoCount} undo • ${state.snapshot.redoCount} redo",
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
            )
        }

        Button(
            onClick = onSaveToGallery,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = BgChip),
            shape = RoundedCornerShape(10.dp),
        ) {
            Text("Save PNG to Pictures", color = TextPrimary, fontSize = 12.sp)
        }
        Button(
            onClick = onShareArtwork,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = AccentColor),
            shape = RoundedCornerShape(10.dp),
        ) {
            Text("Share PNG", color = Color.White, fontSize = 12.sp)
        }

        if (state.exportStatus.isNotEmpty()) {
            Text(state.exportStatus, color = AccentColor, fontSize = 11.sp)
        }
    }
}

@Composable
private fun PopoverCard(
    title: String,
    widthDp: Int? = null,
    content: @Composable () -> Unit,
) {
    val base = Modifier
        .clip(RoundedCornerShape(16.dp))
        .background(BgPanelSolid)
        .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
        .padding(12.dp)
    val mod = if (widthDp != null) base.width(widthDp.dp) else base
    Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        content()
    }
}

@Composable
private fun LabeledSlider(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit,
) {
    Column {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = TextMuted, fontSize = 11.sp)
            Text(valueText, color = TextPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
        }
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = AccentColor,
                activeTrackColor = AccentColor,
                inactiveTrackColor = BgChip,
            ),
        )
    }
}

@Composable
private fun ChoiceChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) AccentColor.copy(alpha = 0.25f) else BgChip)
            .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = if (selected) AccentColor else TextPrimary,
            fontSize = 10.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
            maxLines = 1,
        )
    }
}

@Composable
private fun CompactChip(
    text: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Text(
        text = text,
        color = if (active) AccentColor else TextMuted,
        fontSize = 10.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (active) AccentColor.copy(alpha = 0.2f) else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 7.dp),
    )
}

@Composable
private fun MiniAction(text: String, enabled: Boolean, onClick: () -> Unit) {
    Text(
        text = text,
        color = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.35f),
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier
            .clip(RoundedCornerShape(5.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 2.dp),
    )
}

@Composable
private fun HairlineDivider() {
    Box(
        modifier = Modifier
            .width(1.dp)
            .height(20.dp)
            .background(BorderSubtle),
    )
}

@Composable
private fun IconButtonBox(
    enabled: Boolean,
    active: Boolean = false,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(if (active) AccentColor.copy(alpha = 0.22f) else Color.Transparent)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
private fun UndoArrowIcon(enabled: Boolean) {
    val tint = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.38f)
    Canvas(modifier = Modifier.size(17.dp)) {
        val path = Path().apply {
            moveTo(size.width * 0.42f, size.height * 0.25f)
            lineTo(size.width * 0.16f, size.height * 0.45f)
            lineTo(size.width * 0.42f, size.height * 0.65f)
            moveTo(size.width * 0.18f, size.height * 0.45f)
            lineTo(size.width * 0.66f, size.height * 0.45f)
            cubicTo(size.width * 0.88f, size.height * 0.45f, size.width * 0.88f, size.height * 0.78f, size.width * 0.60f, size.height * 0.78f)
        }
        drawPath(path, tint, style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun RedoArrowIcon(enabled: Boolean) {
    val tint = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.38f)
    Canvas(modifier = Modifier.size(17.dp)) {
        val path = Path().apply {
            moveTo(size.width * 0.58f, size.height * 0.25f)
            lineTo(size.width * 0.84f, size.height * 0.45f)
            lineTo(size.width * 0.58f, size.height * 0.65f)
            moveTo(size.width * 0.82f, size.height * 0.45f)
            lineTo(size.width * 0.34f, size.height * 0.45f)
            cubicTo(size.width * 0.12f, size.height * 0.45f, size.width * 0.12f, size.height * 0.78f, size.width * 0.40f, size.height * 0.78f)
        }
        drawPath(path, tint, style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun LayersStackIcon(tint: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width; val h = size.height
        val top = Path().apply {
            moveTo(w * 0.5f, h * 0.14f); lineTo(w * 0.88f, h * 0.34f)
            lineTo(w * 0.5f, h * 0.54f); lineTo(w * 0.12f, h * 0.34f); close()
        }
        drawPath(top, tint, style = Stroke(1.7.dp.toPx(), join = StrokeJoin.Round))
        drawPath(
            Path().apply { moveTo(w * 0.12f, h * 0.52f); lineTo(w * 0.5f, h * 0.72f); lineTo(w * 0.88f, h * 0.52f) },
            tint,
            style = Stroke(1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
        drawPath(
            Path().apply { moveTo(w * 0.12f, h * 0.68f); lineTo(w * 0.5f, h * 0.88f); lineTo(w * 0.88f, h * 0.68f) },
            tint,
            style = Stroke(1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}

@Composable
private fun EyedropperIcon(tint: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val w = size.width; val h = size.height
        val s = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(tint, Offset(w * 0.2f, h * 0.82f), Offset(w * 0.68f, h * 0.34f), 1.8.dp.toPx(), StrokeCap.Round)
        drawLine(tint, Offset(w * 0.54f, h * 0.2f), Offset(w * 0.82f, h * 0.48f), 1.8.dp.toPx(), StrokeCap.Round)
        drawCircle(tint, radius = 2.6.dp.toPx(), center = Offset(w * 0.76f, h * 0.24f), style = s)
    }
}

@Composable
private fun FillBucketIcon(tint: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.22f, h * 0.52f); lineTo(w * 0.54f, h * 0.20f)
            lineTo(w * 0.80f, h * 0.46f); lineTo(w * 0.48f, h * 0.78f); close()
        }
        drawPath(p, tint, style = Stroke(1.6.dp.toPx(), join = StrokeJoin.Round))
        drawCircle(tint, radius = 1.8.dp.toPx(), center = Offset(w * 0.82f, h * 0.76f))
    }
}

@Composable
private fun SymmetryIcon(tint: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val w = size.width; val h = size.height
        drawLine(tint, Offset(w * 0.5f, h * 0.10f), Offset(w * 0.5f, h * 0.90f), 1.4.dp.toPx(), StrokeCap.Round)
        val s = Stroke(1.4.dp.toPx(), join = StrokeJoin.Round)
        drawPath(Path().apply { moveTo(w * 0.36f, h * 0.26f); lineTo(w * 0.14f, h * 0.50f); lineTo(w * 0.36f, h * 0.74f); close() }, tint, style = s)
        drawPath(Path().apply { moveTo(w * 0.64f, h * 0.26f); lineTo(w * 0.86f, h * 0.50f); lineTo(w * 0.64f, h * 0.74f); close() }, tint, style = s)
    }
}

@Composable
private fun ShapeIcon(tint: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val w = size.width; val h = size.height
        val s = Stroke(1.5.dp.toPx(), join = StrokeJoin.Round)
        drawRect(tint, topLeft = Offset(w * 0.14f, h * 0.16f), size = Size(w * 0.44f, h * 0.44f), style = s)
        drawCircle(tint, radius = w * 0.22f, center = Offset(w * 0.68f, h * 0.68f), style = s)
    }
}

@Composable
private fun LibraryGridIcon(tint: Color) {
    Canvas(modifier = Modifier.size(18.dp)) {
        val w = size.width; val h = size.height
        val s = Stroke(1.6.dp.toPx(), join = StrokeJoin.Round)
        val cell = w * 0.34f
        drawRoundRect(tint, Offset(w * 0.10f, h * 0.10f), Size(cell, cell), CornerRadius(2.dp.toPx()), style = s)
        drawRoundRect(tint, Offset(w * 0.56f, h * 0.10f), Size(cell, cell), CornerRadius(2.dp.toPx()), style = s)
        drawRoundRect(tint, Offset(w * 0.10f, h * 0.56f), Size(cell, cell), CornerRadius(2.dp.toPx()), style = s)
        drawRoundRect(tint, Offset(w * 0.56f, h * 0.56f), Size(cell, cell), CornerRadius(2.dp.toPx()), style = s)
    }
}

@Composable
private fun BrushModeIcon(brushMode: Int, tint: Color) {
    Canvas(modifier = Modifier.size(19.dp)) {
        val w = size.width; val h = size.height
        val stroke = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (brushMode) {
            NativeEngineBridge.BRUSH_PENCIL, NativeEngineBridge.BRUSH_CHARCOAL, NativeEngineBridge.BRUSH_PASTEL -> {
                val p = Path().apply {
                    moveTo(w * 0.20f, h * 0.80f); lineTo(w * 0.26f, h * 0.58f)
                    lineTo(w * 0.70f, h * 0.14f); lineTo(w * 0.86f, h * 0.30f)
                    lineTo(w * 0.42f, h * 0.74f); close()
                }
                drawPath(p, tint, style = stroke)
            }
            NativeEngineBridge.BRUSH_ROTRING -> {
                drawLine(tint, Offset(w * 0.5f, h * 0.10f), Offset(w * 0.5f, h * 0.30f), 1.4.dp.toPx(), StrokeCap.Round)
                drawRoundRect(tint, Offset(w * 0.34f, h * 0.30f), Size(w * 0.32f, h * 0.58f), CornerRadius(2.dp.toPx()), style = stroke)
            }
            NativeEngineBridge.BRUSH_CALLIGRAPHY -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.12f); lineTo(w * 0.78f, h * 0.54f)
                    lineTo(w * 0.64f, h * 0.88f); lineTo(w * 0.36f, h * 0.88f)
                    lineTo(w * 0.22f, h * 0.54f); close()
                }
                drawPath(p, tint, style = stroke)
                drawLine(tint, Offset(w * 0.5f, h * 0.12f), Offset(w * 0.5f, h * 0.50f), 1.3.dp.toPx())
            }
            NativeEngineBridge.BRUSH_MARKER -> {
                drawRoundRect(tint, Offset(w * 0.28f, h * 0.32f), Size(w * 0.44f, h * 0.56f), CornerRadius(2.dp.toPx()), style = stroke)
                drawPath(Path().apply { moveTo(w * 0.34f, h * 0.32f); lineTo(w * 0.34f, h * 0.16f); lineTo(w * 0.66f, h * 0.10f); lineTo(w * 0.66f, h * 0.32f) }, tint, style = stroke)
            }
            NativeEngineBridge.BRUSH_WATERCOLOR, NativeEngineBridge.BRUSH_PIGMENT_KM -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.14f)
                    cubicTo(w * 0.82f, h * 0.48f, w * 0.80f, h * 0.86f, w * 0.5f, h * 0.86f)
                    cubicTo(w * 0.20f, h * 0.86f, w * 0.18f, h * 0.48f, w * 0.5f, h * 0.14f)
                }
                drawPath(p, tint, style = stroke)
            }
            NativeEngineBridge.BRUSH_AIRBRUSH -> {
                drawCircle(tint, radius = 2.dp.toPx(), center = Offset(w * 0.5f, h * 0.5f))
                drawCircle(tint, radius = 5.dp.toPx(), center = Offset(w * 0.5f, h * 0.5f), style = Stroke(1.2.dp.toPx()))
                drawCircle(tint.copy(alpha = 0.6f), radius = 7.5.dp.toPx(), center = Offset(w * 0.5f, h * 0.5f), style = Stroke(1.dp.toPx()))
            }
            NativeEngineBridge.BRUSH_SPLATTER -> {
                drawCircle(tint, radius = 2.6.dp.toPx(), center = Offset(w * 0.48f, h * 0.48f))
                drawCircle(tint, radius = 1.6.dp.toPx(), center = Offset(w * 0.24f, h * 0.30f))
                drawCircle(tint, radius = 1.3.dp.toPx(), center = Offset(w * 0.78f, h * 0.34f))
                drawCircle(tint, radius = 1.8.dp.toPx(), center = Offset(w * 0.72f, h * 0.74f))
                drawCircle(tint, radius = 1.2.dp.toPx(), center = Offset(w * 0.28f, h * 0.72f))
            }
            NativeEngineBridge.BRUSH_SMUDGE -> {
                drawLine(tint, Offset(w * 0.18f, h * 0.72f), Offset(w * 0.82f, h * 0.28f), 2.dp.toPx(), StrokeCap.Round)
                drawLine(tint, Offset(w * 0.28f, h * 0.84f), Offset(w * 0.84f, h * 0.48f), 1.5.dp.toPx(), StrokeCap.Round)
                drawCircle(tint, radius = 2.dp.toPx(), center = Offset(w * 0.32f, h * 0.34f), style = stroke)
            }
            NativeEngineBridge.BRUSH_ERASER -> {
                drawRoundRect(tint, Offset(w * 0.22f, h * 0.26f), Size(w * 0.56f, h * 0.48f), CornerRadius(3.dp.toPx()), style = stroke)
                drawLine(tint, Offset(w * 0.22f, h * 0.54f), Offset(w * 0.78f, h * 0.54f), 1.5.dp.toPx())
            }
            else -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.12f)
                    cubicTo(w * 0.78f, h * 0.38f, w * 0.74f, h * 0.62f, w * 0.5f, h * 0.68f)
                    cubicTo(w * 0.26f, h * 0.62f, w * 0.22f, h * 0.38f, w * 0.5f, h * 0.12f)
                }
                drawPath(p, tint, style = stroke)
                drawLine(tint, Offset(w * 0.5f, h * 0.68f), Offset(w * 0.5f, h * 0.90f), 2.2.dp.toPx(), StrokeCap.Round)
            }
        }
    }
}
