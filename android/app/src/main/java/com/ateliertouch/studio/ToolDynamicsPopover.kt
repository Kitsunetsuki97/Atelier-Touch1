package com.ateliertouch.studio

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

private data class FeelPreset(
    val label: String,
    val stabilizer: Float,
    val taper: Float,
    val flow: Float,
    val hardness: Float,
)

private val STROKE_FEEL_PRESETS = listOf(
    FeelPreset("Raw", 0.04f, 0.20f, 0.95f, 0.82f),
    FeelPreset("Clean Ink", 0.52f, 0.65f, 1.0f, 0.94f),
    FeelPreset("Silky", 0.72f, 0.55f, 0.84f, 0.62f),
    FeelPreset("Soft Shade", 0.28f, 0.35f, 0.52f, 0.18f),
)

private data class QuickFlowPreset(
    val label: String,
    val flow: Float,
)

private val QUICK_FLOW_PRESETS = listOf(
    QuickFlowPreset("25%", 0.25f),
    QuickFlowPreset("55%", 0.55f),
    QuickFlowPreset("80%", 0.80f),
    QuickFlowPreset("100%", 1.00f),
)

private data class QuickWetnessPreset(
    val label: String,
    val wetMix: Float,
    val enableKm: Boolean,
)

private val QUICK_WETNESS_PRESETS = listOf(
    QuickWetnessPreset("Dry", 0.0f, false),
    QuickWetnessPreset("Damp", 0.38f, true),
    QuickWetnessPreset("Wet", 0.78f, true),
    QuickWetnessPreset("Soak", 0.96f, true),
)

private data class PopoverPadDab(
    val x: Float,
    val y: Float,
    val radius: Float,
    val alpha: Float,
    val color: Color,
)

/**
 * Dec 28 v0.6 Floating Edge-Hugging Tool Dynamics Popover:
 * - Non-blocking floating card so artists can test live strokes on the canvas right beside it
 *   until tapping Done (no full-screen dimmed blocker!)
 * - Full non-truncated brush name header (maxLines = 2) + Brushes & Studio shortcuts
 * - Interactive touch-drawable live scratchpad with sample stroke preview
 * - Contextual Eraser Styles (4), Blend Modes (5 + Sample All Layers), and 3-tab Brush Dynamics
 *   (Stroke | Paint | Color), Quick Sizes, 4 Feel Presets, 6 Studio Recipes, KM comparison swatch,
 *   Multi-Color Brush toggle, and inline Save Custom Preset.
 */
@Composable
fun ToolDynamicsPopover(
    state: StudioUiState,
    palette: StudioPalette,
    onUpdateBrush: (BrushTuningState) -> Unit,
    onSetStabilizer: (Float) -> Unit,
    onUpdateExtraDynamics: (Int, Int, Float, Boolean) -> Unit,
    onUpdateMultiColor: (Boolean, Int, List<Int>) -> Unit,
    onSaveCustomPreset: (String, BrushTuningState) -> Unit,
    onOpenBrushLibrary: () -> Unit,
    onOpenBrushStudio: () -> Unit,
    onOpenMultiColorTab: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val brush = state.activeBrush
    val entry = remember(brush.brushId) { StudioCatalog.getBrush(brush.brushId) }
    val isEraser = brush.brushId == "eraser"
    val isBlend = brush.brushId == "blend"
    var activeTab by remember(brush.brushId) { mutableIntStateOf(0) } // 0=Stroke, 1=Paint, 2=Color

    // Visual Kubelka-Munk Blue + Yellow vs Digital RGB comparison swatches
    val kmBlueYellow = remember { KubelkaMunkSpectral.mixArgb(0xFF1E46B8.toInt(), 0xFFF7D12E.toInt(), 0.5f) }
    val rgbBlueYellow = remember {
        val r = (0x1E + 0xF7) / 2
        val g = (0x46 + 0xD1) / 2
        val b = (0xB8 + 0x2E) / 2
        (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    }

    BoxWithConstraints(modifier = modifier) {
        val maxH = if (maxHeight < 520.dp) (maxHeight - 16.dp).coerceAtLeast(300.dp) else 548.dp

        Column(
            modifier = Modifier
                .width(316.dp)
                .heightIn(max = maxH)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Header: Active Preset / Brush Name + Brushes + Done
            val activePresetLabel = remember(state.activeVariantId, brush.brushId) {
                StudioCatalog.getPreset(state.activeVariantId)?.takeIf { it.parentBrushId == brush.brushId }?.label
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(
                        text = activePresetLabel ?: entry.label,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        lineHeight = 16.sp,
                        maxLines = 2,
                    )
                    Text(
                        text = "${entry.label} · ${brush.size.roundToInt()}px · ${(brush.opacity * 100f).roundToInt()}%",
                        fontSize = 9.5.sp,
                        color = palette.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                StudioChip(label = "Brushes", selected = false, palette = palette, onClick = onOpenBrushLibrary)
                StudioChip(label = "Done", selected = true, palette = palette, onClick = onDismiss)
            }

            // Interactive Live Scratchpad (renders realistic brush stroke preview + accepts live strokes!)
            LiveDynamicsScratchpad(
                tuning = brush,
                activeVariantId = state.activeVariantId,
                colorArgb = state.colorArgb,
                multiColorEnabled = state.multiColorEnabled && !isEraser && !isBlend,
                multiColorStops = state.multiColorStops,
                isEraser = isEraser,
                palette = palette,
            )

            // Scrollable Body
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                when {
                    isEraser -> {
                        Text("Eraser Type", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                        val eraserTypes = listOf(
                            NativeEngineBridge.ERASER_HARD_CLEAN to "Hard Clean",
                            NativeEngineBridge.ERASER_SOFT_AIRBRUSH to "Soft Airbrush",
                            NativeEngineBridge.ERASER_KNEADED_RUBBER to "Kneaded Rubber",
                            NativeEngineBridge.ERASER_TEXTURED_GRAIN to "Textured Grain",
                        )
                        eraserTypes.chunked(2).forEach { pair ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                pair.forEach { (styleId, label) ->
                                    StudioChip(
                                        label = label,
                                        selected = state.eraserStyle == styleId,
                                        palette = palette,
                                        onClick = {
                                            onUpdateExtraDynamics(styleId, state.blendSubMode, state.bristleSpread, state.sampleAllLayers)
                                            val h = when (styleId) {
                                                NativeEngineBridge.ERASER_HARD_CLEAN -> 0.92f
                                                NativeEngineBridge.ERASER_SOFT_AIRBRUSH -> 0.08f
                                                NativeEngineBridge.ERASER_KNEADED_RUBBER -> 0.28f
                                                else -> 0.48f
                                            }
                                            onUpdateBrush(brush.copy(hardness = h))
                                        },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                        QuickSizeRow(brush, palette, onUpdateBrush)
                        LabeledSlider("Size", "${brush.size.roundToInt()} px", perceptualSizeToSlider(brush.size), 0f..1f, palette, { onUpdateBrush(brush.copy(size = perceptualSliderToSize(it))) })
                        LabeledSlider("Strength", "${(brush.opacity * 100f).roundToInt()}%", brush.opacity, 0.05f..1f, palette, { onUpdateBrush(brush.copy(opacity = it)) })
                        LabeledSlider("Edge Hardness", "${(brush.hardness * 100f).roundToInt()}%", brush.hardness, 0f..1f, palette, { onUpdateBrush(brush.copy(hardness = it)) })
                        LabeledSlider("Paper Grain", "${(brush.grainAmount * 100f).roundToInt()}%", brush.grainAmount, 0f..1f, palette, { onUpdateBrush(brush.copy(grainAmount = it)) })
                    }

                    isBlend -> {
                        Text("Blend Tool Mode", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                        val blendModes = listOf(
                            NativeEngineBridge.BLEND_SUB_SMUDGE to "Smudge",
                            NativeEngineBridge.BLEND_SUB_SOFTEN to "Soften",
                            NativeEngineBridge.BLEND_SUB_WATER to "Water Blend",
                            NativeEngineBridge.BLEND_SUB_GRAIN_RUB to "Grain Rub",
                            NativeEngineBridge.BLEND_SUB_STIPPLE to "Stipple",
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            blendModes.forEach { (modeId, label) ->
                                StudioChip(
                                    label = label,
                                    selected = state.blendSubMode == modeId,
                                    palette = palette,
                                    onClick = {
                                        onUpdateExtraDynamics(state.eraserStyle, modeId, state.bristleSpread, state.sampleAllLayers)
                                    },
                                )
                            }
                        }
                        // Sample All Layers Toggle
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.surfaceMuted)
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Sample All Layers", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("Pull & blend pigments from visible layers below", fontSize = 9.sp, color = palette.textSecondary)
                            }
                            Switch(
                                checked = state.sampleAllLayers,
                                onCheckedChange = { checked ->
                                    onUpdateExtraDynamics(state.eraserStyle, state.blendSubMode, state.bristleSpread, checked)
                                },
                                colors = SwitchDefaults.colors(checkedTrackColor = palette.accent, checkedThumbColor = Color.White),
                            )
                        }
                        QuickSizeRow(brush, palette, onUpdateBrush)
                        LabeledSlider("Size", "${brush.size.roundToInt()} px", perceptualSizeToSlider(brush.size), 0f..1f, palette, { onUpdateBrush(brush.copy(size = perceptualSliderToSize(it))) })
                        LabeledSlider("Pull Strength", "${(brush.opacity * 100f).roundToInt()}%", brush.opacity, 0.05f..1f, palette, { onUpdateBrush(brush.copy(opacity = it)) })
                        LabeledSlider("Softness", "${((1f - brush.hardness) * 100f).roundToInt()}%", 1f - brush.hardness, 0f..1f, palette, { onUpdateBrush(brush.copy(hardness = 1f - it)) })
                        LabeledSlider("Grain Rub", "${(brush.grainAmount * 100f).roundToInt()}%", brush.grainAmount, 0f..1f, palette, { onUpdateBrush(brush.copy(grainAmount = it)) })
                    }

                    else -> {
                        // One-Handed Quick-Action Flow Rate & Wetness Presets
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                .padding(horizontal = 8.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Quick Flow", fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                                Text("${(brush.flow * 100f).roundToInt()}%", fontSize = 9.5.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                QUICK_FLOW_PRESETS.forEach { preset ->
                                    val isSelected = kotlin.math.abs(brush.flow - preset.flow) < 0.06f
                                    StudioChip(
                                        label = preset.label,
                                        selected = isSelected,
                                        palette = palette,
                                        onClick = { onUpdateBrush(brush.copy(flow = preset.flow)) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        // 3 Focused Tabs: Stroke | Paint | Color
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(11.dp))
                                .background(palette.surfaceMuted)
                                .padding(3.dp),
                            horizontalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            listOf("Stroke", "Paint", "Color").forEachIndexed { idx, label ->
                                val sel = activeTab == idx
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (sel) palette.panelStrong else Color.Transparent)
                                        .clickable { activeTab = idx }
                                        .padding(vertical = 5.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = if (idx == 2 && state.multiColorEnabled) "Color•" else label,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) palette.accent else palette.textSecondary,
                                    )
                                }
                            }
                        }

                        when (activeTab) {
                            0 -> {
                                // STROKE TAB: Quick Sizes + 4 Stroke Feel Presets + Core Sliders
                                QuickSizeRow(brush, palette, onUpdateBrush)
                                Text("Stroke Feel", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    STROKE_FEEL_PRESETS.forEach { preset ->
                                        val isMatched = kotlin.math.abs(state.snapshot.stabilizer - preset.stabilizer) < 0.08f &&
                                            kotlin.math.abs(brush.hardness - preset.hardness) < 0.12f
                                        StudioChip(
                                            label = preset.label,
                                            selected = isMatched,
                                            palette = palette,
                                            onClick = {
                                                onSetStabilizer(preset.stabilizer)
                                                onUpdateBrush(
                                                    brush.copy(
                                                        taper = preset.taper,
                                                        flow = preset.flow,
                                                        hardness = preset.hardness,
                                                    ),
                                                )
                                            },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                                LabeledSlider("Size", "${brush.size.roundToInt()} px", perceptualSizeToSlider(brush.size), 0f..1f, palette, { onUpdateBrush(brush.copy(size = perceptualSliderToSize(it))) })
                                LabeledSlider("Opacity", "${(brush.opacity * 100f).roundToInt()}%", brush.opacity, 0.05f..1f, palette, { onUpdateBrush(brush.copy(opacity = it)) })
                                LabeledSlider("Flow", "${(brush.flow * 100f).roundToInt()}%", brush.flow, 0.05f..1f, palette, { onUpdateBrush(brush.copy(flow = it)) })
                                LabeledSlider("Hardness", "${(brush.hardness * 100f).roundToInt()}%", brush.hardness, 0f..1f, palette, { onUpdateBrush(brush.copy(hardness = it)) })
                                LabeledSlider("Spacing", "${(brush.spacing * 100f).roundToInt()}%", brush.spacing, 0.04f..0.85f, palette, { onUpdateBrush(brush.copy(spacing = it)) })
                                LabeledSlider("Taper", "${(brush.taper * 100f).roundToInt()}%", brush.taper, 0f..1f, palette, { onUpdateBrush(brush.copy(taper = it)) })

                                // Dedicated StreamLine & Stabilization Card for Ultra-Smooth Ink Lines
                                var streamlineAmt by remember { mutableFloatStateOf(state.snapshot.stabilizer.coerceIn(0f, 1f)) }
                                var stabilizationAmt by remember { mutableFloatStateOf((state.snapshot.stabilizer * 0.85f).coerceIn(0f, 1f)) }
                                LaunchedEffect(state.snapshot.stabilizer) {
                                    val expected = (streamlineAmt * 0.60f + stabilizationAmt * 0.40f).coerceIn(0f, 0.95f)
                                    if (kotlin.math.abs(expected - state.snapshot.stabilizer) > 0.04f) {
                                        streamlineAmt = state.snapshot.stabilizer.coerceIn(0f, 1f)
                                        stabilizationAmt = (state.snapshot.stabilizer * 0.85f).coerceIn(0f, 1f)
                                    }
                                }
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(palette.surfaceMuted)
                                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                        .padding(9.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("StreamLine & Stabilization", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                                            Text("Ultra-smooth ink curves & tremor damping", fontSize = 9.sp, color = palette.textSecondary)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            val isUltraInk = streamlineAmt >= 0.72f && stabilizationAmt >= 0.60f
                                            StudioChip(
                                                label = "Ultra Ink",
                                                selected = isUltraInk,
                                                palette = palette,
                                                onClick = {
                                                    streamlineAmt = 0.84f
                                                    stabilizationAmt = 0.76f
                                                    onSetStabilizer((streamlineAmt * 0.60f + stabilizationAmt * 0.40f).coerceIn(0f, 0.95f))
                                                    onUpdateBrush(brush.copy(spacing = brush.spacing.coerceAtMost(0.08f)))
                                                },
                                                modifier = Modifier,
                                            )
                                            if (state.snapshot.stabilizer > 0.01f) {
                                                StudioChip(
                                                    label = "Off",
                                                    selected = false,
                                                    palette = palette,
                                                    onClick = {
                                                        streamlineAmt = 0f
                                                        stabilizationAmt = 0f
                                                        onSetStabilizer(0f)
                                                    },
                                                    modifier = Modifier,
                                                )
                                            }
                                        }
                                    }
                                    LabeledSlider(
                                        label = "StreamLine",
                                        valueText = "${(streamlineAmt * 100f).roundToInt()}%",
                                        value = streamlineAmt,
                                        range = 0f..1f,
                                        palette = palette,
                                        onValueChange = { nextStream ->
                                            streamlineAmt = nextStream
                                            onSetStabilizer((nextStream * 0.60f + stabilizationAmt * 0.40f).coerceIn(0f, 0.95f))
                                        },
                                    )
                                    LabeledSlider(
                                        label = "Stabilization",
                                        valueText = "${(stabilizationAmt * 100f).roundToInt()}%",
                                        value = stabilizationAmt,
                                        range = 0f..1f,
                                        palette = palette,
                                        onValueChange = { nextStab ->
                                            stabilizationAmt = nextStab
                                            onSetStabilizer((streamlineAmt * 0.60f + nextStab * 0.40f).coerceIn(0f, 0.95f))
                                        },
                                    )
                                }
                            }

                            1 -> {
                                // PAINT TAB: Single Clear Paint State (Dry · Damp · Wet · Flood) + Contextual Watercolor Physics + Bristle & Grain
                                val isWetActive = brush.wetMix >= 0.14f
                                val paintStateDesc = when {
                                    brush.wetMix < 0.14f -> "Crisp strokes on top — no smearing or wet blending."
                                    brush.wetMix <= 0.56f -> "Soft painterly blend — gently pulls nearby colors together."
                                    brush.wetMix < 0.89f -> "Fluid wet-on-wet wash — rich pigment flow with soft edges."
                                    else -> "Saturated watercolor pool — heavy bleed, blooms & settling."
                                }
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(palette.surfaceMuted)
                                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                        .padding(9.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text("Paint State", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                                        Text(
                                            text = if (!isWetActive) "Dry" else "${(brush.wetMix * 100f).roundToInt()}% Wet",
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (isWetActive) Color(0xFF0284C7) else palette.accent,
                                        )
                                    }
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        QUICK_WETNESS_PRESETS.forEach { preset ->
                                            val isSelected = when (preset.label) {
                                                "Dry" -> brush.wetMix < 0.14f
                                                "Damp" -> brush.wetMix in 0.14f..0.56f
                                                "Wet" -> brush.wetMix > 0.56f && brush.wetMix < 0.89f
                                                else -> brush.wetMix >= 0.89f
                                            }
                                            StudioChip(
                                                label = preset.label,
                                                selected = isSelected,
                                                palette = palette,
                                                onClick = {
                                                    onUpdateBrush(
                                                        brush.copy(
                                                            wetMix = preset.wetMix,
                                                            kmMix = if (preset.enableKm) true else brush.kmMix,
                                                        ),
                                                    )
                                                },
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                    }
                                    Text(paintStateDesc, fontSize = 9.5.sp, color = palette.textSecondary)
                                    LabeledSlider(
                                        label = "Fine Wetness & Blend",
                                        valueText = if (!isWetActive) "Dry" else "${(brush.wetMix * 100f).roundToInt()}%",
                                        value = brush.wetMix,
                                        range = 0f..1f,
                                        palette = palette,
                                        onValueChange = { nextWet ->
                                            onUpdateBrush(
                                                brush.copy(
                                                    wetMix = nextWet,
                                                    kmMix = if (nextWet >= 0.14f) true else brush.kmMix,
                                                ),
                                            )
                                        },
                                    )
                                }

                                // Contextual Water Edge & Pigment Settling (shown when Damp / Wet / Flood)
                                if (isWetActive) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(palette.surfaceMuted)
                                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                            .padding(9.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Text("Water Edge & Pigment Settling", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                                        LabeledSlider(
                                            label = "Edge Bleed Halo",
                                            valueText = "${(brush.wetEdgeBleedRadius * 100f).roundToInt()}%",
                                            value = brush.wetEdgeBleedRadius,
                                            range = 0f..1f,
                                            palette = palette,
                                            onValueChange = { onUpdateBrush(brush.copy(wetEdgeBleedRadius = it)) },
                                        )
                                        LabeledSlider(
                                            label = "Pigment Settling",
                                            valueText = "${(brush.granulationDensity * 100f).roundToInt()}%",
                                            value = brush.granulationDensity,
                                            range = 0f..1f,
                                            palette = palette,
                                            onValueChange = { onUpdateBrush(brush.copy(granulationDensity = it)) },
                                        )
                                    }
                                }

                                // Natural Pigment Mixing Toggle + Blue+Yellow Comparison Strip
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(palette.surfaceMuted)
                                        .border(1.dp, if (brush.kmMix) palette.accent.copy(alpha = 0.5f) else palette.border, RoundedCornerShape(12.dp))
                                        .padding(9.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Natural Pigment Mix", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                                            Text("Blue + Yellow blends cleanly to Green", fontSize = 9.sp, color = palette.textSecondary)
                                        }
                                        Switch(
                                            checked = brush.kmMix,
                                            onCheckedChange = { onUpdateBrush(brush.copy(kmMix = it)) },
                                            colors = SwitchDefaults.colors(checkedTrackColor = palette.accent, checkedThumbColor = Color.White),
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Row(
                                            modifier = Modifier.weight(1f),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Box(Modifier.size(14.dp).clip(CircleShape).background(Color(0xFF1E46B8)))
                                            Text("+", fontSize = 9.sp, color = palette.textSecondary)
                                            Box(Modifier.size(14.dp).clip(CircleShape).background(Color(0xFFF7D12E)))
                                            Text("=", fontSize = 9.sp, color = palette.textSecondary)
                                            Box(Modifier.size(16.dp).clip(CircleShape).background(Color(kmBlueYellow)).border(1.5.dp, palette.accent, CircleShape))
                                            Text("Pigment", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                                        }
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Text("vs", fontSize = 9.sp, color = palette.textSecondary)
                                            Box(Modifier.size(14.dp).clip(CircleShape).background(Color(rgbBlueYellow)).border(1.dp, palette.border, CircleShape))
                                            Text("RGB", fontSize = 9.sp, color = palette.textSecondary)
                                        }
                                    }
                                }

                                LabeledSlider("Bristle Fan / Spread", "${(state.bristleSpread * 100f).roundToInt()}%", state.bristleSpread, 0f..1f, palette, {
                                    onUpdateExtraDynamics(state.eraserStyle, state.blendSubMode, it, state.sampleAllLayers)
                                })
                                LabeledSlider("Paper Grain Catch", "${(brush.grainAmount * 100f).roundToInt()}%", brush.grainAmount, 0f..1f, palette, { onUpdateBrush(brush.copy(grainAmount = it)) })
                            }

                            else -> {
                                // COLOR TAB: Scatter + Multi-Color Brush Controls
                                LabeledSlider("Dab Scatter", "${(brush.scatter * 100f).roundToInt()}%", brush.scatter, 0f..1f, palette, { onUpdateBrush(brush.copy(scatter = it)) })

                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(palette.surfaceMuted)
                                        .border(1.dp, if (state.multiColorEnabled) palette.accent else palette.border, RoundedCornerShape(12.dp))
                                        .padding(9.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Multi-Color Brush", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                                            Text("Gradient, Ribbon, or Cycle KM stops", fontSize = 9.sp, color = palette.textSecondary)
                                        }
                                        Switch(
                                            checked = state.multiColorEnabled,
                                            onCheckedChange = { onUpdateMultiColor(it, state.multiColorMode, state.multiColorStops) },
                                            colors = SwitchDefaults.colors(checkedTrackColor = palette.accent, checkedThumbColor = Color.White),
                                        )
                                    }
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        StudioChip(
                                            label = "Gradient",
                                            selected = state.multiColorMode == NativeEngineBridge.MULTI_MODE_GRADIENT,
                                            palette = palette,
                                            onClick = { onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_GRADIENT, state.multiColorStops) },
                                            modifier = Modifier.weight(1f),
                                        )
                                        StudioChip(
                                            label = "Ribbon",
                                            selected = state.multiColorMode == NativeEngineBridge.MULTI_MODE_RIBBON,
                                            palette = palette,
                                            onClick = { onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_RIBBON, state.multiColorStops) },
                                            modifier = Modifier.weight(1f),
                                        )
                                        StudioChip(
                                            label = "Cycle",
                                            selected = state.multiColorMode == NativeEngineBridge.MULTI_MODE_CYCLE,
                                            palette = palette,
                                            onClick = { onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_CYCLE, state.multiColorStops) },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth().height(18.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
                                    ) {
                                        val preview = remember(state.multiColorStops) {
                                            (0 until 10).map { i -> KubelkaMunkSpectral.samplePalette(state.multiColorStops, i / 9f) }
                                        }
                                        preview.forEach { c -> Box(Modifier.weight(1f).fillMaxHeight().background(Color(c))) }
                                    }
                                    StudioChip(
                                        label = "Edit Color Stops in Color Studio",
                                        selected = false,
                                        palette = palette,
                                        onClick = onOpenMultiColorTab,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }
                        }

                        // Saved Custom Presets (1-tap recall) + Inline Save Preset & Full Studio
                        if (state.customBrushPresets.isNotEmpty()) {
                            Text("My Saved Presets", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                state.customBrushPresets.forEach { (presetName, presetTuning) ->
                                    StudioChip(label = presetName, selected = false, palette = palette, onClick = { onUpdateBrush(presetTuning) })
                                }
                            }
                        }

                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(
                                label = "+ Save Preset",
                                selected = false,
                                palette = palette,
                                onClick = {
                                    val name = "${entry.label.take(14)} ${brush.size.roundToInt()}px"
                                    onSaveCustomPreset(name, brush)
                                },
                                modifier = Modifier.weight(1f),
                            )
                            StudioChip(
                                label = "Full Studio",
                                selected = false,
                                palette = palette,
                                onClick = onOpenBrushStudio,
                                modifier = Modifier.weight(0.9f),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickSizeRow(
    brush: BrushTuningState,
    palette: StudioPalette,
    onUpdateBrush: (BrushTuningState) -> Unit,
) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        listOf(4f, 12f, 28f, 64f).forEach { sz ->
            val sel = kotlin.math.abs(brush.size - sz) < 2.5f
            StudioChip(
                label = "${sz.roundToInt()}px",
                selected = sel,
                palette = palette,
                onClick = { onUpdateBrush(brush.copy(size = sz)) },
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun LiveDynamicsScratchpad(
    tuning: BrushTuningState,
    activeVariantId: String?,
    colorArgb: Int,
    multiColorEnabled: Boolean,
    multiColorStops: List<Int>,
    isEraser: Boolean,
    palette: StudioPalette,
) {
    val dabs = remember { mutableStateListOf<PopoverPadDab>() }
    val latestTuning by rememberUpdatedState(tuning)
    val latestColor by rememberUpdatedState(colorArgb)
    val latestMulti by rememberUpdatedState(multiColorEnabled)
    val latestStops by rememberUpdatedState(multiColorStops)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(68.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (palette.isDark) Color(0xFF1A1D26) else Color(0xFFFAF9F6))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    var prev = down.position
                    var rng = 0x5EED4242
                    var travel = 0f
                    fun nextRand(): Float {
                        rng = rng xor (rng shl 13)
                        rng = rng xor (rng ushr 17)
                        rng = rng xor (rng shl 5)
                        return ((rng and 0x7FFFFFFF).toFloat() / Int.MAX_VALUE.toFloat())
                    }
                    fun stampSeg(a: Offset, b: Offset, pressure: Float) {
                        val t = latestTuning
                        val p = if (pressure > 0.02f) pressure.coerceIn(0.1f, 1.0f) else 0.72f
                        val baseR = (t.size * 0.24f * (0.35f + 0.65f * p)).coerceIn(1.8f, 22f)
                        val step = (baseR * t.spacing.coerceIn(0.08f, 0.85f)).coerceAtLeast(1.8f)
                        val dist = hypot(b.x - a.x, b.y - a.y)
                        val count = max(1, (dist / step).toInt())
                        for (i in 0..count) {
                            val u = i.toFloat() / count
                            travel += dist / count
                            val cArgb = if (latestMulti && latestStops.size >= 2) {
                                val phase = ((travel / 95f) % 2f).let { if (it <= 1f) it else 2f - it }
                                KubelkaMunkSpectral.samplePalette(latestStops, phase)
                            } else {
                                latestColor
                            }
                            val jx = (nextRand() - 0.5f) * t.scatter * baseR * 2f
                            val jy = (nextRand() - 0.5f) * t.scatter * baseR * 2f
                            val alpha = (t.opacity * t.flow * (0.38f + 0.62f * p)).coerceIn(0.05f, 1f)
                            dabs.add(
                                PopoverPadDab(
                                    x = a.x + (b.x - a.x) * u + jx,
                                    y = a.y + (b.y - a.y) * u + jy,
                                    radius = baseR,
                                    alpha = alpha,
                                    color = Color(cArgb),
                                ),
                            )
                            if (dabs.size > 1100) dabs.removeAt(0)
                        }
                    }
                    stampSeg(prev, prev, down.pressure)
                    while (true) {
                        val ev = awaitPointerEvent()
                        val change = ev.changes.firstOrNull() ?: break
                        if (!change.pressed) break
                        change.consume()
                        stampSeg(prev, change.position, change.pressure)
                        prev = change.position
                    }
                }
            },
    ) {
        if (dabs.isEmpty()) {
            val previewTint = if (isEraser || tuning.brushId == "clear_water" || tuning.brushId == "water_lift") {
                null
            } else {
                Color(colorArgb)
            }
            RealisticBrushStrokePreview(
                spec = tuningToPreviewSpec(tuning, activeVariantId),
                isDark = palette.isDark,
                accentColor = previewTint,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
            )
        } else {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val showBleedHalo = !isEraser && tuning.wetMix >= 0.22f && tuning.wetEdgeBleedRadius > 0.05f
                dabs.forEach { d ->
                    if (showBleedHalo) {
                        val haloR = d.radius * (1.12f + tuning.wetEdgeBleedRadius * 0.65f)
                        drawCircle(
                            color = d.color.copy(alpha = (d.alpha * 0.16f * tuning.wetEdgeBleedRadius).coerceIn(0.02f, 0.22f)),
                            radius = haloR,
                            center = Offset(d.x, d.y),
                        )
                    }
                    drawCircle(
                        color = d.color.copy(alpha = d.alpha * (0.45f + 0.55f * tuning.hardness)),
                        radius = d.radius,
                        center = Offset(d.x, d.y),
                    )
                }
            }
        }
        Text(
            text = if (dabs.isEmpty()) "Draw here to test" else "Reset",
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (dabs.isEmpty()) palette.textSecondary.copy(alpha = 0.72f) else palette.accent,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(horizontal = 7.dp, vertical = 4.dp)
                .clickable(enabled = dabs.isNotEmpty()) { dabs.clear() },
        )
    }
}
