package com.ateliertouch.studio

import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import java.io.File
import kotlin.math.roundToInt

/**
 * Pure Jetpack Compose v1.0.35 studio modals & floating bars.
 * Zero icon-library bloat — every glyph is drawn crisply on Canvas.
 */

@Composable
fun StudioModalBackdrop(
    onDismiss: () -> Unit,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x66000000))
            .clickable(onClick = onDismiss),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier.clickable(enabled = false) {},
            content = content,
        )
    }
}

@Composable
fun StudioChip(
    label: String,
    selected: Boolean,
    palette: StudioPalette,
    onClick: () -> Unit,
) {
    StudioChip(
        label = label,
        selected = selected,
        palette = palette,
        onClick = onClick,
        modifier = Modifier,
    )
}

@Composable
fun StudioChip(
    label: String,
    selected: Boolean,
    palette: StudioPalette,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) palette.accent else palette.surfaceMuted)
            .border(
                1.dp,
                if (selected) palette.accent else palette.border,
                RoundedCornerShape(12.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) Color.White else palette.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun LabeledSlider(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    palette: StudioPalette,
    onValueChange: (Float) -> Unit,
    onValueChangeFinished: (() -> Unit)? = null,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(label, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
            Text(valueText, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
        }
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onValueChange,
            onValueChangeFinished = onValueChangeFinished,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = palette.accent,
                activeTrackColor = palette.accent,
                inactiveTrackColor = palette.sliderTrack,
            ),
            modifier = Modifier.height(28.dp),
        )
    }
}

@Composable
fun CloseGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val stroke = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round)
        val p = size.width * 0.22f
        drawLine(color, Offset(p, p), Offset(size.width - p, size.height - p), strokeWidth = stroke.width, cap = StrokeCap.Round)
        drawLine(color, Offset(size.width - p, p), Offset(p, size.height - p), strokeWidth = stroke.width, cap = StrokeCap.Round)
    }
}

@Composable
fun StudioModalHeader(
    title: String,
    subtitle: String? = null,
    palette: StudioPalette,
    onClose: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
            if (subtitle != null) {
                Text(subtitle, fontSize = 11.sp, color = palette.textSecondary)
            }
        }
        Box(
            modifier = Modifier
                .size(32.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onClose),
            contentAlignment = Alignment.Center,
        ) {
            CloseGlyph(palette.textPrimary)
        }
    }
}

@Composable
fun BrushGlyph(
    category: BrushCategory,
    isUtility: Boolean,
    id: String,
    color: Color,
    modifier: Modifier = Modifier.size(20.dp),
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val sw = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when {
            id == "eraser" -> {
                drawRoundRect(color, Offset(w * 0.18f, h * 0.34f), Size(w * 0.64f, h * 0.38f), CornerRadius(3.dp.toPx()), style = sw)
                drawLine(color, Offset(w * 0.45f, h * 0.34f), Offset(w * 0.45f, h * 0.72f), strokeWidth = 1.5.dp.toPx())
            }
            id == "blend" -> {
                val path = Path().apply {
                    moveTo(w * 0.5f, h * 0.14f)
                    cubicTo(w * 0.78f, h * 0.46f, w * 0.78f, h * 0.80f, w * 0.5f, h * 0.86f)
                    cubicTo(w * 0.22f, h * 0.80f, w * 0.22f, h * 0.46f, w * 0.5f, h * 0.14f)
                }
                drawPath(path, color, style = sw)
            }
            category == BrushCategory.SKETCH -> {
                drawLine(color, Offset(w * 0.22f, h * 0.78f), Offset(w * 0.76f, h * 0.22f), strokeWidth = 2.1.dp.toPx(), cap = StrokeCap.Round)
                drawLine(color, Offset(w * 0.18f, h * 0.82f), Offset(w * 0.30f, h * 0.78f), strokeWidth = 1.6.dp.toPx(), cap = StrokeCap.Round)
            }
            category == BrushCategory.PAINT -> {
                val path = Path().apply {
                    moveTo(w * 0.16f, h * 0.76f)
                    cubicTo(w * 0.34f, h * 0.46f, w * 0.62f, h * 0.56f, w * 0.84f, h * 0.22f)
                }
                drawPath(path, color, style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round))
            }
            category == BrushCategory.NATURE -> {
                val path = Path().apply {
                    moveTo(w * 0.24f, h * 0.78f)
                    cubicTo(w * 0.22f, h * 0.30f, w * 0.60f, h * 0.16f, w * 0.80f, h * 0.22f)
                    cubicTo(w * 0.74f, h * 0.54f, w * 0.50f, h * 0.78f, w * 0.24f, h * 0.78f)
                }
                drawPath(path, color, style = sw)
            }
            category == BrushCategory.ANIMAL -> {
                drawCircle(color, w * 0.14f, Offset(w * 0.32f, h * 0.42f))
                drawCircle(color, w * 0.14f, Offset(w * 0.68f, h * 0.42f))
                drawCircle(color, w * 0.22f, Offset(w * 0.50f, h * 0.66f), style = sw)
            }
            category == BrushCategory.MATERIAL -> {
                drawRect(color, Offset(w * 0.18f, h * 0.22f), Size(w * 0.64f, h * 0.56f), style = sw)
                drawLine(color, Offset(w * 0.18f, h * 0.50f), Offset(w * 0.82f, h * 0.50f), strokeWidth = 1.4.dp.toPx())
                drawLine(color, Offset(w * 0.50f, h * 0.22f), Offset(w * 0.50f, h * 0.50f), strokeWidth = 1.4.dp.toPx())
            }
            category == BrushCategory.SHAPES -> {
                drawCircle(color, w * 0.20f, Offset(w * 0.38f, h * 0.44f), style = sw)
                drawRect(color, Offset(w * 0.48f, h * 0.48f), Size(w * 0.32f, h * 0.32f), style = sw)
            }
            category == BrushCategory.PATTERNS -> {
                for (r in 0..2) for (c in 0..2) {
                    drawCircle(color, w * 0.07f, Offset(w * (0.24f + c * 0.26f), h * (0.24f + r * 0.26f)))
                }
            }
            else -> {
                // FX sparkle
                val path = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    lineTo(w * 0.58f, h * 0.42f)
                    lineTo(w * 0.88f, h * 0.50f)
                    lineTo(w * 0.58f, h * 0.58f)
                    lineTo(w * 0.50f, h * 0.88f)
                    lineTo(w * 0.42f, h * 0.58f)
                    lineTo(w * 0.12f, h * 0.50f)
                    lineTo(w * 0.42f, h * 0.42f)
                    close()
                }
                drawPath(path, color, style = sw)
            }
        }
    }
}

// ---------- 1. Brush Library Modal (61+ brushes) ----------
@Composable
fun BrushLibraryModal(
    state: StudioUiState,
    palette: StudioPalette,
    profile: ArtistModeProfile,
    onSelectBrush: (String) -> Unit,
    onOpenBrushStudio: () -> Unit,
    onImportAbr: () -> Unit,
    onClose: () -> Unit,
) {
    var selectedCat by remember { mutableStateOf(BrushCategory.ALL) }
    var search by remember { mutableStateOf("") }

    val visibleBrushes = remember(selectedCat, search, profile.allowedBrushIds) {
        val q = search.trim().lowercase()
        StudioCatalog.ALL_BRUSHES.filter { entry ->
            entry.id in profile.allowedBrushIds &&
                (selectedCat == BrushCategory.ALL || entry.category == selectedCat) &&
                (q.isEmpty() || entry.label.lowercase().contains(q) || entry.desc.lowercase().contains(q))
        }
    }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 460.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.80f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
        ) {
            StudioModalHeader(
                title = "Brush Library",
                subtitle = "${visibleBrushes.size} brushes • Slot ${state.activeDockSlot + 1} • ${state.artistMode.label} Mode",
                palette = palette,
                onClose = onClose,
            )

            // Search + Studio button
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    if (search.isEmpty()) {
                        Text("Search 61+ brushes...", fontSize = 12.sp, color = palette.textSecondary)
                    }
                    BasicTextField(
                        value = search,
                        onValueChange = { search = it },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (profile.showBrushStudio) {
                    StudioChip("Tune", false, palette, onClick = onOpenBrushStudio)
                }
                StudioChip(".ABR", false, palette, onClick = onImportAbr)
            }

            // Category chips
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(bottom = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                BrushCategory.values().forEach { cat ->
                    StudioChip(
                        label = cat.label,
                        selected = selectedCat == cat,
                        palette = palette,
                        onClick = { selectedCat = cat },
                    )
                }
            }

            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = 126.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f),
            ) {
                items(visibleBrushes, key = { it.id }) { entry ->
                    val isSelected = state.activeBrush.brushId == entry.id
                    Column(
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (isSelected) palette.accentSoft else palette.surfaceMuted)
                            .border(
                                1.2.dp,
                                if (isSelected) palette.accent else palette.border,
                                RoundedCornerShape(14.dp),
                            )
                            .clickable { onSelectBrush(entry.id) }
                            .padding(10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            BrushGlyph(
                                category = entry.category,
                                isUtility = entry.isUtility,
                                id = entry.id,
                                color = if (isSelected) palette.accent else palette.textPrimary,
                            )
                            Text(
                                text = entry.label,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary,
                                lineHeight = 14.sp,
                                maxLines = 2,
                            )
                        }
                        Text(
                            text = entry.desc,
                            fontSize = 10.sp,
                            color = palette.textSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            lineHeight = 13.sp,
                        )
                    }
                }
            }
        }
    }
}

// ---------- 2. Brush Studio Modal ----------
@Composable
fun BrushStudioModal(
    state: StudioUiState,
    palette: StudioPalette,
    profile: ArtistModeProfile,
    onUpdateBrush: (BrushTuningState) -> Unit,
    onSetStabilizer: (Float) -> Unit,
    onSetPressureGamma: (Float) -> Unit,
    onResetDefaults: () -> Unit,
    onClose: () -> Unit,
    onOpenTipGrain: () -> Unit = {},
    onOpenSmoothingCurve: () -> Unit = {},
    onOpenBrushFamily: () -> Unit = {},
) {
    val b = state.activeBrush
    val meta = StudioCatalog.getBrush(b.brushId)

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 400.dp)
                .fillMaxWidth(0.90f)
                .fillMaxHeight(0.84f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
        ) {
            StudioModalHeader(
                title = "Brush Studio",
                subtitle = meta.label,
                palette = palette,
                onClose = onClose,
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                BrushStudioTestPad(tuning = b, colorArgb = state.colorArgb, palette = palette)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip("Tip & Grain", state.customTipActive || state.customGrainActive, palette, onOpenTipGrain, Modifier.weight(1f))
                    StudioChip("Smooth Curve", false, palette, onOpenSmoothingCurve, Modifier.weight(1f))
                    StudioChip("Dock / .ABR", false, palette, onOpenBrushFamily, Modifier.weight(1f))
                }
                // v0.6 Quick Brush Sizes (4, 12, 28, 64 px)
                Text("Quick Size", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioPresets.QUICK_SIZES.forEach { sz ->
                        StudioChip(
                            label = "${sz.roundToInt()} px",
                            selected = kotlin.math.abs(b.size - sz) < 1f,
                            palette = palette,
                            onClick = { onUpdateBrush(b.copy(size = sz)) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                // v0.6 Stroke Feel Presets (Raw, Clean Ink, Silky, Soft Shade)
                Text("Stroke Feel", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioPresets.STROKE_FEEL_PRESETS.forEach { fp ->
                        StudioChip(fp.label, false, palette) {
                            onSetStabilizer(fp.stabilizer)
                            onUpdateBrush(b.copy(taper = fp.taper, flow = fp.flow, spacing = fp.spacing))
                        }
                    }
                }

                // v0.6 Studio Brush Recipes
                Text("Studio Recipes", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioPresets.STUDIO_RECIPES.forEach { rec ->
                        StudioChip(rec.label, false, palette) {
                            onUpdateBrush(
                                b.copy(
                                    hardness = rec.hardness,
                                    flow = rec.flow,
                                    spacing = rec.spacing,
                                    scatter = rec.scatter,
                                    taper = rec.taper,
                                    grainAmount = rec.grainAmount,
                                    wetMix = rec.wetMix,
                                    kmMix = rec.kmMix,
                                )
                            )
                        }
                    }
                }

                LabeledSlider("Size", "${b.size.roundToInt()} px", b.size, 2f..500f, palette, {
                    onUpdateBrush(b.copy(size = it))
                })
                LabeledSlider("Opacity", "${(b.opacity * 100).roundToInt()}%", b.opacity, 0.05f..1f, palette, {
                    onUpdateBrush(b.copy(opacity = it))
                })
                LabeledSlider("Flow", "${(b.flow * 100).roundToInt()}%", b.flow, 0.05f..1f, palette, {
                    onUpdateBrush(b.copy(flow = it))
                })
                LabeledSlider("Hardness", "${(b.hardness * 100).roundToInt()}%", b.hardness, 0.02f..1f, palette, {
                    onUpdateBrush(b.copy(hardness = it))
                })
                LabeledSlider("Spacing", "${(b.spacing * 100).roundToInt()}%", b.spacing, 0.05f..1.2f, palette, {
                    onUpdateBrush(b.copy(spacing = it))
                })
                LabeledSlider("Scatter", "${(b.scatter * 100).roundToInt()}%", b.scatter, 0f..1f, palette, {
                    onUpdateBrush(b.copy(scatter = it))
                })
                LabeledSlider("Taper", "${(b.taper * 100).roundToInt()}%", b.taper, 0f..1f, palette, {
                    onUpdateBrush(b.copy(taper = it))
                })
                LabeledSlider("Paper Grain", "${(b.grainAmount * 100).roundToInt()}%", b.grainAmount, 0f..1f, palette, {
                    onUpdateBrush(b.copy(grainAmount = it))
                })
                LabeledSlider("Wet Mix", "${(b.wetMix * 100).roundToInt()}%", b.wetMix, 0f..1f, palette, {
                    onUpdateBrush(b.copy(wetMix = it))
                })

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text("Kubelka-Munk Pigment Mix", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        Text("Physical yellow + blue → green mixing", fontSize = 10.sp, color = palette.textSecondary)
                    }
                    Switch(
                        checked = b.kmMix,
                        onCheckedChange = { onUpdateBrush(b.copy(kmMix = it)) },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                if (profile.showSmoothing) {
                    LabeledSlider("Stabilizer", "${(state.snapshot.stabilizer * 100).roundToInt()}%", state.snapshot.stabilizer, 0f..0.95f, palette, onSetStabilizer)
                }

                if (profile.showSPenControls) {
                    Spacer(Modifier.height(4.dp))
                    Text("S Pen Pressure Curve", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("Soft" to 0.65f, "Linear" to 1.0f, "Firm" to 1.45f, "Heavy" to 1.9f).forEach { (label, g) ->
                            StudioChip(
                                label = label,
                                selected = kotlin.math.abs(state.snapshot.pressureGamma - g) < 0.08f,
                                palette = palette,
                                onClick = { onSetPressureGamma(g) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                    LabeledSlider("Gamma", String.format("%.2f", state.snapshot.pressureGamma), state.snapshot.pressureGamma, 0.45f..2.2f, palette, onSetPressureGamma)
                }
            }

            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StudioChip("Reset Brush", false, palette, onClick = onResetDefaults, modifier = Modifier.weight(1f))
                StudioChip("Done", true, palette, onClick = onClose, modifier = Modifier.weight(1f))
            }
        }
    }
}

// ---------- 3. Effects Sheet (12 v1.0.35 pixel filters) ----------
@Composable
fun EffectsSheet(
    palette: StudioPalette,
    onApplyEffect: (kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int) -> Unit,
    onClose: () -> Unit,
) {
    var selectedEffect by remember { mutableStateOf(StudioCatalog.EFFECTS.first()) }
    var p0 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p0Default) }
    var p1 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p1Default) }
    var p2 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p2Default) }
    var p3 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p3Default) }
    var presetId by remember { mutableIntStateOf(0) }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 440.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.78f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
        ) {
            StudioModalHeader(
                title = "Layer Effects",
                subtitle = "12 native C++20 filters applied to active layer",
                palette = palette,
                onClose = onClose,
            )

            LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .weight(1f)
                    .padding(bottom = 10.dp),
            ) {
                items(StudioCatalog.EFFECTS, key = { it.kind }) { fx ->
                    val sel = fx.kind == selectedEffect.kind
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (sel) palette.accentSoft else palette.surfaceMuted)
                            .border(1.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(10.dp))
                            .clickable { selectedEffect = fx }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = fx.label,
                            fontSize = 11.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) palette.accent else palette.textPrimary,
                            textAlign = TextAlign.Center,
                            maxLines = 2,
                        )
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.surfaceMuted)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(selectedEffect.label, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                Text(selectedEffect.description, fontSize = 11.sp, color = palette.textSecondary)

                if (selectedEffect.usesGradientPreset) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        StudioCatalog.GRADIENT_PRESETS.forEach { gp ->
                            val sel = gp.id == presetId
                            Column(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .border(1.5.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(10.dp))
                                    .clickable { presetId = gp.id }
                                    .padding(6.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Row(horizontalArrangement = Arrangement.spacedBy(1.dp)) {
                                    gp.stops.forEach { c ->
                                        Box(Modifier.size(width = 14.dp, height = 10.dp).background(Color(c)))
                                    }
                                }
                                Text(gp.label, fontSize = 9.sp, color = palette.textPrimary, modifier = Modifier.padding(top = 3.dp))
                            }
                        }
                    }
                }

                if (selectedEffect.hasP0) {
                    LabeledSlider(selectedEffect.p0Label, String.format("%.2f", p0), p0, selectedEffect.p0Min..selectedEffect.p0Max, palette, { p0 = it })
                }
                if (selectedEffect.hasP1) {
                    LabeledSlider(selectedEffect.p1Label, String.format("%.2f", p1), p1, selectedEffect.p1Min..selectedEffect.p1Max, palette, { p1 = it })
                }
                if (selectedEffect.hasP2) {
                    LabeledSlider(selectedEffect.p2Label, String.format("%.2f", p2), p2, selectedEffect.p2Min..selectedEffect.p2Max, palette, { p2 = it })
                }
                if (selectedEffect.hasP3) {
                    LabeledSlider(selectedEffect.p3Label, String.format("%.0f°", p3), p3, selectedEffect.p3Min..selectedEffect.p3Max, palette, { p3 = it })
                }
            }

            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StudioChip("Cancel", false, palette, onClick = onClose, modifier = Modifier.weight(1f))
                StudioChip(
                    label = "Apply ${selectedEffect.label}",
                    selected = true,
                    palette = palette,
                    onClick = { onApplyEffect(selectedEffect.kind, p0, p1, p2, p3, presetId) },
                    modifier = Modifier.weight(1.4f),
                )
            }
        }
    }
}

// ---------- 4. Guides Modal (Symmetry + Perspective + Rulers) ----------
@Composable
fun GuidesModal(
    state: StudioUiState,
    palette: StudioPalette,
    onSetSymmetry: (Int) -> Unit,
    onSetPerspective: (Int, Float) -> Unit,
    onToggleRulers: () -> Unit,
    onClose: () -> Unit,
) {
    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 390.dp)
                .fillMaxWidth(0.90f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader("Drawing Guides", "Symmetry, Perspective & Rulers", palette, onClose)

            Text("Symmetry Assist", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioCatalog.SYMMETRY_LABELS.forEachIndexed { idx, label ->
                    StudioChip(label, state.snapshot.symmetryMode == idx, palette) { onSetSymmetry(idx) }
                }
            }

            Text("Perspective Grid", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioCatalog.PERSPECTIVE_LABELS.forEachIndexed { idx, label ->
                    StudioChip(label, state.perspectiveMode == idx, palette) {
                        onSetPerspective(idx, state.perspectiveHorizonY)
                    }
                }
            }

            if (state.perspectiveMode in 1..3) {
                LabeledSlider(
                    "Horizon Height",
                    "${(state.perspectiveHorizonY * 100).roundToInt()}%",
                    state.perspectiveHorizonY,
                    0.15f..0.85f,
                    palette,
                    { onSetPerspective(state.perspectiveMode, it) },
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Show Edge Rulers", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                Switch(
                    checked = state.showRulers,
                    onCheckedChange = { onToggleRulers() },
                    colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                )
            }
        }
    }
}

// ---------- 5. Gallery Modal ----------
@Composable
fun GalleryModal(
    state: StudioUiState,
    palette: StudioPalette,
    onSaveCurrent: (String) -> Unit,
    onOpenProject: (ProjectEntry) -> Unit,
    onDeleteProject: (ProjectEntry) -> Unit,
    onNewProject: (CanvasPresetInfo) -> Unit,
    onClose: () -> Unit,
    onExportAtelier: () -> Unit = {},
    onImportAtelier: () -> Unit = {},
) {
    var titleInput by remember(state.currentProjectTitle) { mutableStateOf(state.currentProjectTitle) }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 460.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.80f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
        ) {
            StudioModalHeader("Studio Gallery", "${state.projects.size} saved locally", palette, onClose)

            // Save current artwork row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    BasicTextField(
                        value = titleInput,
                        onValueChange = { titleInput = it },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                StudioChip("Save", true, palette) {
                    onSaveCurrent(titleInput.ifBlank { "Untitled Sketch" })
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StudioChip("Export .atelier", false, palette, onExportAtelier, Modifier.weight(1f))
                StudioChip("Import .atelier", false, palette, onImportAtelier, Modifier.weight(1f))
            }

            // New canvas presets row
            Text("New Canvas", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioCatalog.CANVAS_PRESETS.forEach { preset ->
                    StudioChip("${preset.label} (${preset.width}×${preset.height})", false, palette) {
                        onNewProject(preset)
                    }
                }
            }

            Spacer(Modifier.height(6.dp))
            if (state.projects.isEmpty()) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "Tap Save to keep your first artwork in the local gallery.",
                        fontSize = 12.sp,
                        color = palette.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    items(state.projects, key = { it.id }) { proj ->
                        val bmp = remember(proj.thumbPath, proj.updatedAtMs) {
                            proj.thumbPath?.let { path ->
                                if (File(path).exists()) BitmapFactory.decodeFile(path) else null
                            }
                        }
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .clickable { onOpenProject(proj) }
                                .padding(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(104.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color.White),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (bmp != null) {
                                    Image(
                                        bitmap = bmp.asImageBitmap(),
                                        contentDescription = proj.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                } else {
                                    Text("Preview", fontSize = 10.sp, color = Color.Gray)
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(proj.title, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("${proj.width}×${proj.height}", fontSize = 9.sp, color = palette.textSecondary)
                                }
                                Text(
                                    "Del",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.danger,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .clickable { onDeleteProject(proj) }
                                        .padding(horizontal = 6.dp, vertical = 3.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------- 6. Sketch Spark Prompt Modal ----------
@Composable
fun SketchSparkModal(
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onClose: () -> Unit,
) {
    var cat by remember { mutableStateOf("all") }
    var index by remember { mutableIntStateOf(0) }
    val pool = remember(cat) {
        if (cat == "all") StudioCatalog.SKETCH_PROMPTS
        else StudioCatalog.SKETCH_PROMPTS.filter { it.category == cat }
    }
    val card = pool.getOrElse(index % pool.size.coerceAtLeast(1)) { StudioCatalog.SKETCH_PROMPTS.first() }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth(0.92f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader("Sketch Spark", "${card.suggestedMinutes} min warm-up", palette, onClose)

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioCatalog.SKETCH_PROMPT_CATEGORIES.forEach { c ->
                    StudioChip(c.label, cat == c.id, palette) {
                        cat = c.id
                        index = 0
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.surfaceMuted)
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(card.title, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                Text(card.prompt, fontSize = 12.sp, color = palette.textPrimary, lineHeight = 17.sp)
                Text("Tip: ${card.tip}", fontSize = 11.sp, color = palette.textSecondary, lineHeight = 15.sp)

                Spacer(Modifier.height(2.dp))
                Text("Palette • ${card.paletteName} (tap to load)", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    card.palette.forEach { argb ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(argb))
                                .border(1.dp, palette.border, RoundedCornerShape(8.dp))
                                .clickable { onPickColor(argb) },
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StudioChip("Next Prompt", false, palette, { index = (index + 1) % pool.size.coerceAtLeast(1) }, Modifier.weight(1f))
                StudioChip("Start Drawing", true, palette, onClose, Modifier.weight(1f))
            }
        }
    }
}

// ---------- 7. Quick Menu (8 one-tap actions) ----------
@Composable
fun QuickMenuOverlay(
    palette: StudioPalette,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onClearLayer: () -> Unit,
    onFlipCanvas: () -> Unit,
    onNewLayer: () -> Unit,
    onEyedropper: () -> Unit,
    onFitCanvas: () -> Unit,
    onToggleTheme: () -> Unit,
    onClose: () -> Unit,
) {
    val actions = listOf(
        "Undo" to onUndo,
        "Redo" to onRedo,
        "New Layer" to onNewLayer,
        "Clear Layer" to onClearLayer,
        "Flip View" to onFlipCanvas,
        "Eyedropper" to onEyedropper,
        "Fit Canvas" to onFitCanvas,
        "Light / Dark" to onToggleTheme,
    )

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 320.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader("Quick Menu", "One-tap studio actions", palette, onClose)
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.heightIn(max = 260.dp),
            ) {
                items(actions) { (label, fn) ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .clickable {
                                fn()
                                onClose()
                            }
                            .padding(vertical = 14.dp, horizontal = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    }
                }
            }
        }
    }
}

// ---------- 8. Actions / Settings Sheet ----------
@Composable
fun ActionsSettingsSheet(
    state: StudioUiState,
    palette: StudioPalette,
    onSetArtistMode: (ArtistMode) -> Unit,
    onToggleCleanMode: () -> Unit,
    onToggleTheme: () -> Unit,
    onToggleRulers: () -> Unit,
    onToggleAnimAssist: () -> Unit,
    onToggleLockRotation: () -> Unit,
    onToggleLockZoom: () -> Unit,
    onToggleFingerBlends: () -> Unit,
    onToggleValueCheckBW: () -> Unit,
    onOpenEffects: () -> Unit,
    onOpenGuides: () -> Unit,
    onOpenQuickMenu: () -> Unit,
    onSelectToolMode: (ToolMode) -> Unit,
    onPickReference: () -> Unit,
    onToggleReferenceTrace: () -> Unit,
    onOpenTimelapse: () -> Unit,
    onOpenSketchSpark: () -> Unit,
    onOpenGallery: () -> Unit,
    onUpscaleCanvas2x: () -> Unit,
    onImportAbr: () -> Unit,
    onImportPsd: () -> Unit,
    onOpenAdjustments: () -> Unit,
    onOpenTextTool: () -> Unit,
    onToggleVectorInk: () -> Unit,
    onToggleQuickShape: () -> Unit,
    onRasterizeVectors: () -> Unit,
    onClearVectors: () -> Unit,
    onExportSvg: () -> Unit,
    onOpenSPenCurve: () -> Unit,
    onOpenHelpGuide: () -> Unit,
    onSetProportionGrid: (ProportionGridMode) -> Unit,
    onTogglePoseTimer: () -> Unit,
    onToggleHaptics: () -> Unit,
    onScanBrushFolder: () -> Unit,
    onReplaySplash: () -> Unit,
    onOpenUpdates: () -> Unit,
    onOpenFeedback: () -> Unit,
    onExport: (ExportFormat, Boolean) -> Unit,
    onClose: () -> Unit,
    onTogglePrecisionDrafting: () -> Unit = {},
    onOpenInteractiveText: () -> Unit = {},
    onOpenTipGrain: () -> Unit = {},
    onOpenBrushFamily: () -> Unit = {},
    onOpenOnlineBrushes: () -> Unit = {},
    onOpenSmoothingCurve: () -> Unit = {},
    onOpenLayoutEditor: () -> Unit = {},
    onToggleQuickBrushStrip: () -> Unit = {},
    onTogglePencilCase: () -> Unit = {},
    onTogglePageAssist: () -> Unit = {},
    onToggleSingleTouch: () -> Unit = {},
    onToggleAudioFeedback: () -> Unit = {},
    onOpenOnlinePoses: () -> Unit = {},
    onToggleVideoWindow: () -> Unit = {},
    onExportAtelier: () -> Unit = {},
    onImportAtelier: () -> Unit = {},
    onOpenCloudSync: () -> Unit = {},
    onOpenCollabRoom: () -> Unit = {},
    onSetUiScale: (UiScaleMode, Float) -> Unit = { _, _ -> },
) {
    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.84f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
        ) {
            StudioModalHeader(
                title = "Studio Actions",
                subtitle = "Atelier Touch v${state.appVersionName} Native (${state.abi})",
                palette = palette,
                onClose = onClose,
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Artist Mode", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ArtistMode.values().forEach { m ->
                        StudioChip(
                            label = m.label,
                            selected = state.artistMode == m,
                            palette = palette,
                            onClick = { onSetArtistMode(m) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                Text(state.artistMode.summary, fontSize = 10.sp, color = palette.textSecondary)

                // Dec 28 v0.6 Auto Device UI Overlay Scale (80% - 125%)
                Text("Interface Scale (Canvas stays 1:1 native)", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    UiScaleMode.values().forEach { mode ->
                        StudioChip(
                            label = mode.label,
                            selected = state.uiScaleMode == mode,
                            palette = palette,
                            onClick = { onSetUiScale(mode, mode.scale) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                LabeledSlider(
                    label = "Overlay Scale",
                    valueText = "${(state.uiScaleFactor * 100f).roundToInt()}%",
                    value = state.uiScaleFactor,
                    range = 0.80f..1.25f,
                    palette = palette,
                    onValueChange = { v -> onSetUiScale(UiScaleMode.BALANCED, v) },
                )

                // Toggles
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Clean Mode", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        Text("Hide advanced panels for calm sketching", fontSize = 10.sp, color = palette.textSecondary)
                    }
                    Switch(
                        checked = state.cleanMode,
                        onCheckedChange = { onToggleCleanMode() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Dark Studio Theme", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    Switch(
                        checked = state.themeMode == StudioThemeMode.DARK,
                        onCheckedChange = { onToggleTheme() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Edge Rulers", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    Switch(
                        checked = state.showRulers,
                        onCheckedChange = { onToggleRulers() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Animation Assist", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                    Switch(
                        checked = state.animEnabled,
                        onCheckedChange = { onToggleAnimAssist() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Finger Blends w/ S Pen", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        Text("Single finger smudges while stylus draws", fontSize = 10.sp, color = palette.textSecondary)
                    }
                    Switch(
                        checked = state.fingerBlendsWithStylus,
                        onCheckedChange = { onToggleFingerBlends() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text("Haptic Feedback", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        Text("Subtle ticks on undo, redo & timer finish", fontSize = 10.sp, color = palette.textSecondary)
                    }
                    Switch(
                        checked = state.hapticsEnabled,
                        onCheckedChange = { onToggleHaptics() },
                        colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip(if (state.lockRotation) "Rot: Locked" else "Rot: Free", state.lockRotation, palette, onToggleLockRotation, Modifier.weight(1f))
                    StudioChip(if (state.lockZoom) "Zoom: Locked" else "Zoom: Free", state.lockZoom, palette, onToggleLockZoom, Modifier.weight(1f))
                    StudioChip(if (state.valueCheckBW) "B&W: ON" else "B&W Check", state.valueCheckBW, palette, onToggleValueCheckBW, Modifier.weight(1f))
                }

                Text("Proportion Grid", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ProportionGridMode.values().forEach { mode ->
                        StudioChip(
                            label = mode.label,
                            selected = state.proportionGrid == mode,
                            palette = palette,
                            onClick = { onSetProportionGrid(mode) },
                        )
                    }
                }

                Text("Studio Tools", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Fill", state.toolMode == ToolMode.FILL, palette, { onSelectToolMode(ToolMode.FILL); onClose() }, Modifier.weight(1f))
                    StudioChip("Shape", state.toolMode == ToolMode.SHAPE, palette, { onSelectToolMode(ToolMode.SHAPE); onClose() }, Modifier.weight(1f))
                    StudioChip("Liquify", state.toolMode == ToolMode.LIQUIFY, palette, { onSelectToolMode(ToolMode.LIQUIFY); onClose() }, Modifier.weight(1f))
                    StudioChip("Select", state.toolMode == ToolMode.SELECT_RECT, palette, { onSelectToolMode(ToolMode.SELECT_RECT); onClose() }, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Move", state.toolMode == ToolMode.TRANSFORM, palette, { onSelectToolMode(ToolMode.TRANSFORM); onClose() }, Modifier.weight(1f))
                    StudioChip("Effects", false, palette, onOpenEffects, Modifier.weight(1f))
                    StudioChip("Adjust", false, palette, onOpenAdjustments, Modifier.weight(1f))
                    StudioChip("Text", false, palette, onOpenTextTool, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Lasso", state.toolMode == ToolMode.SELECT_LASSO, palette, { onSelectToolMode(ToolMode.SELECT_LASSO); onClose() }, Modifier.weight(1f))
                    StudioChip("Wand", state.toolMode == ToolMode.SELECT_WAND, palette, { onSelectToolMode(ToolMode.SELECT_WAND); onClose() }, Modifier.weight(1f))
                    StudioChip("Guides", false, palette, onOpenGuides, Modifier.weight(1f))
                    StudioChip("Quick", false, palette, onOpenQuickMenu, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip(if (state.quickShapeEnabled) "QuickShape: ON" else "QuickShape", state.quickShapeEnabled, palette, onToggleQuickShape, Modifier.weight(1f))
                    StudioChip(if (state.vectorInkEnabled) "Vector: ON (${state.vectorStrokeCount})" else "Vector Ink", state.vectorInkEnabled, palette, onToggleVectorInk, Modifier.weight(1f))
                }
                if (state.vectorStrokeCount > 0) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioChip("Rasterize Vec", false, palette, { onRasterizeVectors(); onClose() }, Modifier.weight(1f))
                        StudioChip("Export .SVG", false, palette, { onExportSvg(); onClose() }, Modifier.weight(1f))
                        StudioChip("Clear Vec", false, palette, onClearVectors, Modifier.weight(0.8f))
                    }
                }

                Text("Workspace", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip("Gallery", false, palette, onOpenGallery, Modifier.weight(1f))
                    StudioChip("Sketch Spark", false, palette, onOpenSketchSpark, Modifier.weight(1f))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip("Ref Image", false, palette, onPickReference, Modifier.weight(1f))
                    StudioChip(
                        if (state.reference.traceMode) "Trace: ON" else "Trace: OFF",
                        state.reference.traceMode,
                        palette,
                        onToggleReferenceTrace,
                        Modifier.weight(1f),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip("Timelapse (${state.timelapseFrames.size})", false, palette, onOpenTimelapse, Modifier.weight(1f))
                    StudioChip("2× HD", false, palette, onUpscaleCanvas2x, Modifier.weight(0.7f))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip("Import .ABR", false, palette, onImportAbr, Modifier.weight(1f))
                    StudioChip("Import .PSD", false, palette, onImportPsd, Modifier.weight(1f))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip("S Pen Curve", false, palette, onOpenSPenCurve, Modifier.weight(1f))
                    StudioChip(if (state.poseTimerActive) "Timer: ON" else "Pose Timer", state.poseTimerActive, palette, { onTogglePoseTimer(); onClose() }, Modifier.weight(1f))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip("Scan (${state.brushFolderCount})", false, palette, onScanBrushFolder, Modifier.weight(1f))
                    StudioChip("Help Guide", false, palette, onOpenHelpGuide, Modifier.weight(1f))
                    StudioChip("Splash", false, palette, { onReplaySplash(); onClose() }, Modifier.weight(0.75f))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip(
                        label = if (state.availableUpdate != null) "Update v${state.availableUpdate.versionName}!" else "Updates",
                        selected = state.availableUpdate != null,
                        palette = palette,
                        onClick = onOpenUpdates,
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Send Feedback",
                        selected = false,
                        palette = palette,
                        onClick = onOpenFeedback,
                        modifier = Modifier.weight(1f),
                    )
                }

                Text("Export Artwork", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                ExportFormat.values().forEach { fmt ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        StudioChip("Save ${fmt.label}", false, palette, { onExport(fmt, false) }, Modifier.weight(1f))
                        StudioChip("Share ${fmt.label}", true, palette, { onExport(fmt, true) }, Modifier.weight(1f))
                    }
                }

                Spacer(Modifier.height(6.dp))
                Text("Drafting, Brush & Layout Studio", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip(
                        if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) "Ruler / Arc" else "Drafting ON",
                        state.precisionDrafting.mode != PrecisionDraftingMode.OFF,
                        palette,
                        onTogglePrecisionDrafting,
                        Modifier.weight(1f),
                    )
                    StudioChip("Live Text", state.textDraft.active, palette, onOpenInteractiveText, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Tip & Grain", state.customTipActive || state.customGrainActive, palette, onOpenTipGrain, Modifier.weight(1f))
                    StudioChip("Dock & .ABR", false, palette, onOpenBrushFamily, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Brush Packs", false, palette, onOpenOnlineBrushes, Modifier.weight(1f))
                    StudioChip("Smooth Curve", false, palette, onOpenSmoothingCurve, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Layout & S Pen", false, palette, onOpenLayoutEditor, Modifier.weight(1f))
                    StudioChip("Page Assist", state.pageAssist.enabled, palette, onTogglePageAssist, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Quick Strip", state.layoutConfig.showQuickBrushStrip, palette, onToggleQuickBrushStrip, Modifier.weight(1f))
                    StudioChip("Pencil Case", state.layoutConfig.showPencilCase, palette, onTogglePencilCase, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("1-Touch Nav", state.singleTouchCompanion, palette, onToggleSingleTouch, Modifier.weight(1f))
                    StudioChip(if (state.audioFeedbackEnabled) "Audio ON" else "Audio OFF", state.audioFeedbackEnabled, palette, onToggleAudioFeedback, Modifier.weight(1f))
                }

                Spacer(Modifier.height(6.dp))
                Text("Study, Packages, Cloud & Live Collab", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Pose Browser", false, palette, onOpenOnlinePoses, Modifier.weight(1f))
                    StudioChip("Video Window", state.videoInspiration.visible, palette, onToggleVideoWindow, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Export .atelier", false, palette, onExportAtelier, Modifier.weight(1f))
                    StudioChip("Import .atelier", false, palette, onImportAtelier, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip("Cloud Sync", state.cloudSync.idToken != null, palette, onOpenCloudSync, Modifier.weight(1f))
                    StudioChip(
                        if (state.collabRoom.connected) "Collab LIVE" else "Live Collab",
                        state.collabRoom.connected,
                        palette,
                        onOpenCollabRoom,
                        Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

// ---------- 9. Animation Assist Bottom Strip ----------
@Composable
fun AnimationAssistBar(
    state: StudioUiState,
    palette: StudioPalette,
    onSelectFrame: (Int) -> Unit,
    onAddFrame: () -> Unit,
    onDuplicateFrame: () -> Unit,
    onDeleteFrame: () -> Unit,
    onTogglePlay: () -> Unit,
    onSetFps: (Int) -> Unit,
    onSetOnionSkin: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .shadow(14.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.horizontalScroll(rememberScrollState()),
        ) {
            // Play / Pause primary pill with drawn glyph
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (state.animPlaying) palette.accent else palette.surfaceMuted)
                    .border(1.dp, if (state.animPlaying) palette.accent else palette.border, RoundedCornerShape(11.dp))
                    .clickable(onClick = onTogglePlay)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                if (state.animPlaying) {
                    PauseGlyph(Color.White, Modifier.size(13.dp))
                } else {
                    PlayGlyph(palette.textPrimary, Modifier.size(13.dp))
                }
                Text(
                    if (state.animPlaying) "Pause" else "Play",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (state.animPlaying) Color.White else palette.textPrimary,
                )
            }
            // Add Frame (+)
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.accentSoft)
                    .border(1.dp, palette.accent.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                    .clickable(onClick = onAddFrame),
                contentAlignment = Alignment.Center,
            ) {
                PlusGlyph(palette.accent, Modifier.size(13.dp))
            }
            // Duplicate Frame
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .clickable(onClick = onDuplicateFrame),
                contentAlignment = Alignment.Center,
            ) {
                CopyGlyph(palette.textPrimary, Modifier.size(13.dp))
            }
            // Delete Frame
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .clickable(onClick = onDeleteFrame),
                contentAlignment = Alignment.Center,
            ) {
                TrashGlyph(palette.danger, Modifier.size(13.dp))
            }
            StudioChip("${state.animFps} FPS", false, palette) {
                val next = when (state.animFps) { 4 -> 8; 8 -> 12; 12 -> 24; else -> 4 }
                onSetFps(next)
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (state.animOnionSkin > 0.01f) palette.accentSoft else palette.surfaceMuted)
                    .border(1.dp, if (state.animOnionSkin > 0.01f) palette.accent.copy(alpha = 0.45f) else palette.border, RoundedCornerShape(10.dp))
                    .clickable {
                        val next = if (state.animOnionSkin >= 0.6f) 0f else state.animOnionSkin + 0.2f
                        onSetOnionSkin(next)
                    }
                    .padding(horizontal = 8.dp, vertical = 5.dp),
            ) {
                Text(
                    "Onion ${(state.animOnionSkin * 100).roundToInt()}%",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (state.animOnionSkin > 0.01f) palette.accent else palette.textSecondary,
                )
            }
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.horizontalScroll(rememberScrollState()),
        ) {
            state.animFrames.forEachIndexed { idx, _ ->
                val sel = idx == state.animActiveFrame
                Box(
                    modifier = Modifier
                        .size(width = 48.dp, height = 36.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (sel) palette.accentSoft else palette.surfaceMuted)
                        .border(if (sel) 1.7.dp else 1.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(9.dp))
                        .clickable { onSelectFrame(idx) },
                ) {
                    if (sel) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .fillMaxWidth()
                                .height(3.dp)
                                .background(palette.accent),
                        )
                    }
                    Text(
                        "F${idx + 1}",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (sel) palette.accent else palette.textPrimary,
                        modifier = Modifier.align(Alignment.Center),
                    )
                }
            }
        }
    }
}


// ---------- 10. Reference Image Overlay (Compare / Trace) ----------
@Composable
fun ReferenceWindowOverlay(
    ref: ReferenceState,
    palette: StudioPalette,
    onMove: (Float, Float) -> Unit,
    onUpdateOpacity: (Float) -> Unit,
    onToggleFlip: () -> Unit,
    onToggleGrayscale: () -> Unit,
    onToggleTrace: () -> Unit,
    onClose: () -> Unit,
) {
    val bmp = ref.bitmap ?: return
    val colorFilter = if (ref.grayscale) {
        ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })
    } else null

    if (ref.traceMode) {
        Image(
            bitmap = bmp.asImageBitmap(),
            contentDescription = "Reference Trace",
            contentScale = ContentScale.Fit,
            colorFilter = colorFilter,
            modifier = Modifier
                .fillMaxSize()
                .alpha(ref.opacity.coerceIn(0.1f, 0.7f))
                .graphicsLayer { scaleX = if (ref.flipX) -1f else 1f },
        )
    } else {
        Column(
            modifier = Modifier
                .offset { IntOffset(ref.offsetX.roundToInt(), ref.offsetY.roundToInt()) }
                .width(190.dp)
                .shadow(14.dp, RoundedCornerShape(14.dp))
                .clip(RoundedCornerShape(14.dp))
                .background(palette.panelBg)
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        onMove(drag.x, drag.y)
                    }
                }
                .padding(6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Reference", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("F", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = if (ref.flipX) palette.accent else palette.textSecondary, modifier = Modifier.clickable(onClick = onToggleFlip))
                    Text("BW", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = if (ref.grayscale) palette.accent else palette.textSecondary, modifier = Modifier.clickable(onClick = onToggleGrayscale))
                    Text("Tr", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary, modifier = Modifier.clickable(onClick = onToggleTrace))
                    CloseGlyph(palette.textPrimary, Modifier.size(12.dp).clickable(onClick = onClose))
                }
            }
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = "Reference",
                contentScale = ContentScale.Crop,
                colorFilter = colorFilter,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(140.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .alpha(ref.opacity)
                    .graphicsLayer { scaleX = if (ref.flipX) -1f else 1f },
            )
            Slider(
                value = ref.opacity,
                onValueChange = onUpdateOpacity,
                valueRange = 0.15f..1f,
                colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                modifier = Modifier.height(20.dp),
            )
        }
    }
}

// ---------- 11. Timelapse Replay Modal ----------
@Composable
fun TimelapseModal(
    state: StudioUiState,
    palette: StudioPalette,
    onClose: () -> Unit,
    onExportMp4: () -> Unit = {},
) {
    val frames = state.timelapseFrames
    var frameIdx by remember { mutableIntStateOf((frames.size - 1).coerceAtLeast(0)) }
    var playing by remember { mutableStateOf(frames.size > 1) }

    LaunchedEffect(playing, frames.size) {
        while (playing && frames.size > 1) {
            delay(180)
            frameIdx = (frameIdx + 1) % frames.size
        }
    }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 420.dp)
                .fillMaxWidth(0.92f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader("Timelapse Replay", "${frames.size} recorded stroke snapshots", palette, onClose)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(280.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.White),
                contentAlignment = Alignment.Center,
            ) {
                if (frames.isNotEmpty()) {
                    Image(
                        bitmap = frames[frameIdx.coerceIn(0, frames.lastIndex)].asImageBitmap(),
                        contentDescription = "Timelapse Frame",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Text("Make a few strokes to record a timelapse.", fontSize = 12.sp, color = Color.Gray)
                }
            }
            if (frames.size > 1) {
                LabeledSlider(
                    "Frame ${frameIdx + 1} / ${frames.size}",
                    "${((frameIdx + 1) * 100f / frames.size).roundToInt()}%",
                    frameIdx.toFloat(),
                    0f..(frames.lastIndex.toFloat()),
                    palette,
                    {
                        playing = false
                        frameIdx = it.roundToInt()
                    },
                )
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioChip(if (playing) "Pause" else "Play", playing, palette, { playing = !playing }, Modifier.weight(1f))
                StudioChip(
                    if (state.mp4Exporting) "MP4 ${(state.mp4ExportProgress * 100f).roundToInt()}%" else "Export MP4",
                    !state.mp4Exporting && frames.isNotEmpty(),
                    palette,
                    { if (!state.mp4Exporting && frames.isNotEmpty()) onExportMp4() },
                    Modifier.weight(1f),
                )
                StudioChip("Close", false, palette, onClose, Modifier.weight(1f))
            }
        }
    }
}
