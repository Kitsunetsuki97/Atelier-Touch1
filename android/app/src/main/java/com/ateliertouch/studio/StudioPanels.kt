package com.ateliertouch.studio

import android.graphics.BitmapFactory
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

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
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier.clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            ),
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
    modifier: Modifier = Modifier,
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

// ---------- 1. Brush Library Bottom Sheet (Clean Webapp-Aligned 8-Family Accordion) ----------
@Composable
fun BrushLibraryModal(
    state: StudioUiState,
    palette: StudioPalette,
    profile: ArtistModeProfile,
    onSelectBrush: (String) -> Unit,
    onOpenBrushStudio: () -> Unit,
    onImportAbr: () -> Unit,
    onClose: () -> Unit,
    onToggleFavorite: (String) -> Unit = {},
    onOpenTipGrain: () -> Unit = {},
    onSelectSmudge: () -> Unit = { onSelectBrush("blend") },
    onSelectEraser: () -> Unit = { onSelectBrush("eraser") },
    onSelectVariant: (BrushVariantPreset) -> Unit = {},
    onSelectImportedAbr: (ImportedAbrBrush) -> Unit = {},
    onScanWatchFolder: () -> Unit = {},
    onOpenOnlineBrushes: () -> Unit = {},
    onSelectCustomPreset: (BrushTuningState) -> Unit = {},
) {
    var viewMode by remember { mutableStateOf("families") } // "families" | "favorites" | "imported" | "all"
    var searchOpen by remember { mutableStateOf(false) }
    var addMenuOpen by remember { mutableStateOf(false) }
    var search by remember { mutableStateOf("") }
    var expandedFamilyId by remember { mutableStateOf<String?>(null) }
    var peeking by remember { mutableStateOf(false) }

    val visibleFamilies = remember(profile.allowedBrushIds) {
        StudioCatalog.STUDIO_FAMILIES.mapNotNull { fam ->
            val allowedPresets = fam.presets.filter { it.parentBrushId in profile.allowedBrushIds }
            if (allowedPresets.isEmpty()) null else fam.copy(presets = allowedPresets)
        }
    }

    val allVisiblePresets = remember(visibleFamilies, profile.allowedBrushIds) {
        val core = visibleFamilies.flatMap { it.presets }
        val utils = buildList {
            if ("blend" in profile.allowedBrushIds) addAll(StudioCatalog.SMUDGE_PRESETS)
            if ("eraser" in profile.allowedBrushIds) addAll(StudioCatalog.ERASER_PRESETS)
        }
        core + utils
    }

    val flatPresets = remember(viewMode, search, allVisiblePresets, state.favoriteBrushIds) {
        val q = search.trim().lowercase()
        if (q.isNotEmpty()) {
            allVisiblePresets.filter { preset ->
                val parent = StudioCatalog.getBrush(preset.parentBrushId)
                preset.label.lowercase().contains(q) ||
                    parent.label.lowercase().contains(q) ||
                    preset.parentBrushId.lowercase().contains(q)
            }
        } else if (viewMode == "favorites") {
            val favSet = state.favoriteBrushIds.map { StudioCatalog.normalizeBrushId(it) }.toSet()
            val direct = allVisiblePresets.filter { it.id in state.favoriteBrushIds }
            val byParent = StudioCatalog.STUDIO_FAMILIES
                .flatMap { it.presets }
                .filter { it.parentBrushId in favSet }
                .groupBy { it.parentBrushId }
                .values
                .mapNotNull { it.firstOrNull() }
            (direct + byParent).distinctBy { it.id }
        } else {
            allVisiblePresets
        }
    }

    val sheetAlpha by animateFloatAsState(
        targetValue = if (peeking) 0.22f else 1f,
        animationSpec = tween(durationMillis = 180),
        label = "brushLibPeekAlpha",
    )
    val scrimAlpha by animateFloatAsState(
        targetValue = if (peeking) 0.04f else 0.18f,
        animationSpec = tween(durationMillis = 180),
        label = "brushLibScrimAlpha",
    )

    val sheetShape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    val sheetSurface = if (palette.isDark) Color(0xFF191C24) else Color(0xFFFCFCFD)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = scrimAlpha))
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
                onClick = onClose,
            )
            .displayCutoutPadding()
            .statusBarsPadding()
            .padding(top = 68.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 520.dp)
                .fillMaxHeight(0.66f)
                .graphicsLayer { alpha = sheetAlpha }
                .shadow(24.dp, sheetShape)
                .clip(sheetShape)
                .background(sheetSurface)
                .border(1.dp, palette.border, sheetShape)
                .navigationBarsPadding()
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() },
                    onClick = {},
                ),
        ) {
            // 1. Top Phone Sheet Handle (Chevron Down | Grab Pill | Eye Peek Toggle)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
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
                    Canvas(modifier = Modifier.size(13.dp)) {
                        val p = Path().apply {
                            moveTo(size.width * 0.16f, size.height * 0.34f)
                            lineTo(size.width * 0.50f, size.height * 0.68f)
                            lineTo(size.width * 0.84f, size.height * 0.34f)
                        }
                        drawPath(p, palette.textSecondary, style = Stroke(1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                    }
                }
                Box(
                    modifier = Modifier
                        .width(42.dp)
                        .height(4.dp)
                        .clip(CircleShape)
                        .background(palette.textSecondary.copy(alpha = 0.28f)),
                )
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(if (peeking) palette.accentSoft else Color.Transparent)
                        .clickable { peeking = !peeking },
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(modifier = Modifier.size(16.dp)) {
                        val c = if (peeking) palette.accent else palette.textSecondary
                        val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                        val eye = Path().apply {
                            moveTo(size.width * 0.08f, size.height * 0.50f)
                            quadraticBezierTo(size.width * 0.50f, size.height * 0.14f, size.width * 0.92f, size.height * 0.50f)
                            quadraticBezierTo(size.width * 0.50f, size.height * 0.86f, size.width * 0.08f, size.height * 0.50f)
                        }
                        drawPath(eye, c, style = sw)
                        drawCircle(c, size.minDimension * 0.14f, center, style = sw)
                    }
                }
            }

            // 2. Clean Webapp Icon Toolbar Row (★  ↓  [🖋️]  📚   ...   🎛️  🔍  +  ×)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    // Favorites ★
                    BrushLibTopIconBtn(
                        active = viewMode == "favorites",
                        palette = palette,
                        onClick = { viewMode = if (viewMode == "favorites") "families" else "favorites" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val p = Path()
                            for (i in 0 until 10) {
                                val r = if (i % 2 == 0) size.minDimension * 0.44f else size.minDimension * 0.20f
                                val a = (-90.0 + i * 36.0) * PI / 180.0
                                val x = center.x + (cos(a) * r).toFloat()
                                val y = center.y + (sin(a) * r).toFloat()
                                if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                            }
                            p.close()
                            drawPath(p, c, style = Stroke(1.5.dp.toPx(), join = StrokeJoin.Round))
                        }
                    }
                    // Imported & Custom ↓
                    BrushLibTopIconBtn(
                        active = viewMode == "imported",
                        palette = palette,
                        onClick = { viewMode = if (viewMode == "imported") "families" else "imported" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val sw = 1.55.dp.toPx()
                            drawLine(c, Offset(center.x, size.height * 0.14f), Offset(center.x, size.height * 0.66f), sw, StrokeCap.Round)
                            val arrow = Path().apply {
                                moveTo(size.width * 0.28f, size.height * 0.48f)
                                lineTo(center.x, size.height * 0.70f)
                                lineTo(size.width * 0.72f, size.height * 0.48f)
                            }
                            drawPath(arrow, c, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
                            val tray = Path().apply {
                                moveTo(size.width * 0.16f, size.height * 0.72f)
                                lineTo(size.width * 0.16f, size.height * 0.88f)
                                lineTo(size.width * 0.84f, size.height * 0.88f)
                                lineTo(size.width * 0.84f, size.height * 0.72f)
                            }
                            drawPath(tray, c, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
                        }
                    }
                    // Core Families 🖋️
                    BrushLibTopIconBtn(
                        active = viewMode == "families",
                        palette = palette,
                        onClick = { viewMode = "families" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                            val nib = Path().apply {
                                moveTo(size.width * 0.18f, size.height * 0.18f)
                                lineTo(size.width * 0.76f, size.height * 0.36f)
                                lineTo(size.width * 0.86f, size.height * 0.68f)
                                lineTo(size.width * 0.68f, size.height * 0.86f)
                                lineTo(size.width * 0.36f, size.height * 0.76f)
                                close()
                            }
                            drawPath(nib, c, style = sw)
                            drawLine(c, Offset(size.width * 0.18f, size.height * 0.18f), Offset(size.width * 0.48f, size.height * 0.48f), 1.3.dp.toPx(), StrokeCap.Round)
                            drawCircle(c, 1.8.dp.toPx(), Offset(size.width * 0.50f, size.height * 0.50f))
                        }
                    }
                    // All Presets |\\
                    BrushLibTopIconBtn(
                        active = viewMode == "all",
                        palette = palette,
                        onClick = { viewMode = if (viewMode == "all") "families" else "all" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(16.dp)) {
                            val sw = 1.6.dp.toPx()
                            drawLine(c, Offset(size.width * 0.22f, size.height * 0.18f), Offset(size.width * 0.22f, size.height * 0.82f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.46f, size.height * 0.22f), Offset(size.width * 0.46f, size.height * 0.82f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.68f, size.height * 0.20f), Offset(size.width * 0.84f, size.height * 0.82f), sw, StrokeCap.Round)
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    if (profile.showBrushStudio) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .clickable(onClick = onOpenBrushStudio),
                            contentAlignment = Alignment.Center,
                        ) {
                            Canvas(modifier = Modifier.size(17.dp)) {
                                val c = palette.accent
                                val sw = 1.55.dp.toPx()
                                val ys = listOf(0.24f, 0.50f, 0.76f)
                                val ks = listOf(0.66f, 0.34f, 0.60f)
                                ys.forEachIndexed { idx, yf ->
                                    val y = size.height * yf
                                    drawLine(c, Offset(size.width * 0.10f, y), Offset(size.width * 0.90f, y), sw, StrokeCap.Round)
                                    drawLine(c, Offset(size.width * ks[idx], y - 2.6.dp.toPx()), Offset(size.width * ks[idx], y + 2.6.dp.toPx()), sw + 0.4f, StrokeCap.Round)
                                }
                            }
                        }
                    }
                    // Search 🔍
                    BrushLibTopIconBtn(
                        active = searchOpen || search.isNotEmpty(),
                        palette = palette,
                        onClick = {
                            searchOpen = !searchOpen
                            if (searchOpen) addMenuOpen = false
                            if (!searchOpen) search = ""
                        },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val sw = 1.6.dp.toPx()
                            drawCircle(c, size.minDimension * 0.31f, Offset(size.width * 0.44f, size.height * 0.44f), style = Stroke(sw))
                            drawLine(c, Offset(size.width * 0.68f, size.height * 0.68f), Offset(size.width * 0.88f, size.height * 0.88f), sw, StrokeCap.Round)
                        }
                    }
                    // + Expandable Actions Drawer (Import .ABR / Tip & Grain / Online Packs)
                    BrushLibTopIconBtn(
                        active = addMenuOpen,
                        palette = palette,
                        onClick = {
                            addMenuOpen = !addMenuOpen
                            if (addMenuOpen) searchOpen = false
                        },
                    ) { c ->
                        Canvas(modifier = Modifier.size(15.dp)) {
                            val sw = 1.65.dp.toPx()
                            drawLine(c, Offset(center.x, size.height * 0.18f), Offset(center.x, size.height * 0.82f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.18f, center.y), Offset(size.width * 0.82f, center.y), sw, StrokeCap.Round)
                        }
                    }
                    // Close ×
                    BrushLibTopIconBtn(
                        active = false,
                        palette = palette,
                        onClick = onClose,
                    ) { c ->
                        Canvas(modifier = Modifier.size(15.dp)) {
                            val sw = 1.65.dp.toPx()
                            drawLine(c, Offset(size.width * 0.22f, size.height * 0.22f), Offset(size.width * 0.78f, size.height * 0.78f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.78f, size.height * 0.22f), Offset(size.width * 0.22f, size.height * 0.78f), sw, StrokeCap.Round)
                        }
                    }
                }
            }

            // Expandable Search Bar
            AnimatedVisibility(
                visible = searchOpen,
                enter = expandVertically(animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f)) + fadeIn(tween(140)),
                exit = shrinkVertically(animationSpec = tween(150)) + fadeOut(tween(120)),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 6.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    if (search.isEmpty()) {
                        Text("Search brushes & presets...", fontSize = 12.5.sp, color = palette.textSecondary)
                    }
                    BasicTextField(
                        value = search,
                        onValueChange = { search = it },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.5.sp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // Expandable "+" Actions Drawer (matches webapp BrushLibraryPopover)
            AnimatedVisibility(
                visible = addMenuOpen,
                enter = expandVertically(animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f)) + fadeIn(tween(140)),
                exit = shrinkVertically(animationSpec = tween(150)) + fadeOut(tween(120)),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip(
                        label = "Import .ABR",
                        selected = false,
                        palette = palette,
                        onClick = { addMenuOpen = false; onImportAbr() },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Tip & Grain",
                        selected = state.customTipActive || state.customGrainActive,
                        palette = palette,
                        onClick = { addMenuOpen = false; onOpenTipGrain() },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Online Packs",
                        selected = false,
                        palette = palette,
                        onClick = { addMenuOpen = false; onOpenOnlineBrushes() },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp)
                    .height(0.8.dp)
                    .background(palette.border.copy(alpha = 0.75f)),
            )

            // 3. Main Scrollable List (Clean 8-Family Accordion | Favorites | Imported | All / Search)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                if (viewMode == "imported" && search.isBlank()) {
                    item(key = "imported_actions") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            StudioChip(
                                label = "+ Import .ABR",
                                selected = true,
                                palette = palette,
                                onClick = onImportAbr,
                                modifier = Modifier.weight(1f),
                            )
                            StudioChip(
                                label = "Scan Folder",
                                selected = false,
                                palette = palette,
                                onClick = onScanWatchFolder,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    if (state.importedAbrBrushes.isNotEmpty()) {
                        item(key = "hdr_abr") {
                            Text(
                                text = "Imported .ABR (${state.importedAbrBrushes.size})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textSecondary,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                            )
                        }
                        items(state.importedAbrBrushes, key = { "abr_${it.id}" }) { abr ->
                            val selected = state.activeImportedAbrId == abr.id && state.customTipActive
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(if (selected) palette.accentSoft else Color.Transparent)
                                    .clickable { onSelectImportedAbr(abr) }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                TipShapeGlyph("softStar", if (selected) palette.accent else palette.textSecondary, Modifier.size(18.dp))
                                Text(
                                    text = abr.label,
                                    fontSize = 13.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (selected) palette.accent else palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                RealisticBrushStrokePreview(
                                    spec = BrushStrokePreviewSpec(
                                        previewShape = "sCurve",
                                        thickness = 0.52f,
                                        opacity = 0.90f,
                                        hardness = 0.65f,
                                        grain = 0.35f,
                                        taper = 0.30f,
                                        seed = abr.id.hashCode(),
                                    ),
                                    isDark = palette.isDark,
                                    modifier = Modifier.width(104.dp).height(24.dp),
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(0.6.dp)
                                    .background(palette.border.copy(alpha = 0.55f)),
                            )
                        }
                    }

                    if (state.customBrushPresets.isNotEmpty()) {
                        item(key = "hdr_custom") {
                            Text(
                                text = "Saved Custom Presets (${state.customBrushPresets.size})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textSecondary,
                                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                            )
                        }
                        items(state.customBrushPresets, key = { "custom_${it.first}" }) { (presetLabel, presetTuning) ->
                            val selected = presetTuning.brushId == state.activeBrush.brushId &&
                                abs(presetTuning.size - state.activeBrush.size) < 1f &&
                                abs(presetTuning.opacity - state.activeBrush.opacity) < 0.02f
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(if (selected) palette.accentSoft else Color.Transparent)
                                    .clickable { onSelectCustomPreset(presetTuning) }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                TipShapeGlyph("mediumCircle", if (selected) palette.accent else palette.textSecondary, Modifier.size(18.dp))
                                Text(
                                    text = presetLabel,
                                    fontSize = 13.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (selected) palette.accent else palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                RealisticBrushStrokePreview(
                                    spec = tuningToPreviewSpec(presetTuning),
                                    isDark = palette.isDark,
                                    modifier = Modifier.width(104.dp).height(24.dp),
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(0.6.dp)
                                    .background(palette.border.copy(alpha = 0.55f)),
                            )
                        }
                    }

                    if (state.importedAbrBrushes.isEmpty() && state.customBrushPresets.isEmpty()) {
                        item(key = "empty_imported") {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 24.dp, vertical = 32.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = "No imported or custom brushes yet",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.textPrimary,
                                )
                                Text(
                                    text = "Import Photoshop .ABR files or pin custom presets in Brush Studio.",
                                    fontSize = 11.5.sp,
                                    color = palette.textSecondary,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }
                } else if (viewMode == "families" && search.isBlank()) {
                    items(visibleFamilies, key = { it.id }) { fam ->
                        val isExpanded = expandedFamilyId == fam.id
                        val activePresetInFamily = fam.presets.firstOrNull {
                            it.id == state.activeVariantId
                        } ?: fam.presets.firstOrNull {
                            it.parentBrushId == state.activeBrush.brushId
                        }
                        val hasActive = activePresetInFamily != null
                        val previewPreset = activePresetInFamily
                            ?: fam.presets.firstOrNull { it.id == fam.defaultPresetId }
                            ?: fam.presets.first()

                        val rowBg by animateColorAsState(
                            targetValue = when {
                                hasActive -> if (palette.isDark) Color(0xFF2B1F1D) else Color(0xFFFDF0EC)
                                isExpanded -> palette.surfaceMuted.copy(alpha = 0.55f)
                                else -> Color.Transparent
                            },
                            animationSpec = tween(durationMillis = 160),
                            label = "familyRowBg",
                        )

                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(rowBg)
                                    .clickable { expandedFamilyId = if (isExpanded) null else fam.id }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                BrushFamilyToolSilhouette(
                                    kind = fam.iconKind,
                                    color = if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20),
                                    isDark = palette.isDark,
                                    active = hasActive || isExpanded,
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(1.dp),
                                ) {
                                    Text(
                                        text = fam.title,
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (hasActive) palette.accent else palette.textPrimary,
                                        maxLines = 1,
                                    )
                                    Text(
                                        text = "${fam.presets.size} · ${previewPreset.label}",
                                        fontSize = 11.sp,
                                        color = palette.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                RealisticBrushStrokePreview(
                                    spec = remember(previewPreset.id) { presetToPreviewSpec(previewPreset) },
                                    isDark = palette.isDark,
                                    modifier = Modifier
                                        .width(114.dp)
                                        .height(28.dp),
                                )
                                Spacer(Modifier.width(8.dp))
                                Canvas(modifier = Modifier.size(12.dp)) {
                                    val p = Path()
                                    if (isExpanded) {
                                        p.moveTo(size.width * 0.18f, size.height * 0.34f)
                                        p.lineTo(size.width * 0.50f, size.height * 0.68f)
                                        p.lineTo(size.width * 0.82f, size.height * 0.34f)
                                    } else {
                                        p.moveTo(size.width * 0.34f, size.height * 0.18f)
                                        p.lineTo(size.width * 0.68f, size.height * 0.50f)
                                        p.lineTo(size.width * 0.34f, size.height * 0.82f)
                                    }
                                    drawPath(p, palette.textSecondary, style = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                                }
                            }

                            // Clean hairline-divided preset rows (zero nested cards, zero clutter)
                            AnimatedVisibility(
                                visible = isExpanded,
                                enter = expandVertically(animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f)) + fadeIn(tween(140)),
                                exit = shrinkVertically(animationSpec = tween(150)) + fadeOut(tween(110)),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(if (palette.isDark) Color(0xFF141720) else Color(0xFFF6F6F9)),
                                ) {
                                    fam.presets.forEachIndexed { idx, preset ->
                                        val isPresetActive = state.activeVariantId == preset.id ||
                                            (state.activeVariantId.isNullOrBlank() && state.activeBrush.brushId == preset.parentBrushId && preset.id == fam.defaultPresetId)
                                        val isFav = preset.id in state.favoriteBrushIds || preset.parentBrushId in state.favoriteBrushIds
                                        BrushPresetRow(
                                            preset = preset,
                                            selected = isPresetActive,
                                            isFavorite = isFav,
                                            showStudioShortcut = isPresetActive && profile.showBrushStudio,
                                            palette = palette,
                                            onSelect = { onSelectVariant(preset) },
                                            onToggleFavorite = { onToggleFavorite(preset.parentBrushId) },
                                            onOpenStudio = onOpenBrushStudio,
                                        )
                                        if (idx < fam.presets.lastIndex) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(start = 46.dp)
                                                    .height(0.6.dp)
                                                    .background(palette.border.copy(alpha = 0.55f)),
                                            )
                                        }
                                    }
                                }
                            }

                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(0.75.dp)
                                    .background(palette.border.copy(alpha = 0.6f)),
                            )
                        }
                    }
                } else {
                    if (flatPresets.isEmpty()) {
                        item(key = "empty_flat") {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 36.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = if (viewMode == "favorites") "Tap ★ on any brush to save it here" else "No matching brushes",
                                    fontSize = 12.5.sp,
                                    color = palette.textSecondary,
                                )
                            }
                        }
                    } else {
                        items(flatPresets, key = { it.id }) { preset ->
                            val isPresetActive = state.activeVariantId == preset.id ||
                                (state.activeVariantId.isNullOrBlank() && state.activeBrush.brushId == preset.parentBrushId)
                            val isFav = preset.id in state.favoriteBrushIds || preset.parentBrushId in state.favoriteBrushIds
                            BrushPresetRow(
                                preset = preset,
                                selected = isPresetActive,
                                isFavorite = isFav,
                                showStudioShortcut = isPresetActive && profile.showBrushStudio,
                                palette = palette,
                                onSelect = { onSelectVariant(preset) },
                                onToggleFavorite = { onToggleFavorite(preset.parentBrushId) },
                                onOpenStudio = onOpenBrushStudio,
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 46.dp)
                                    .height(0.6.dp)
                                    .background(palette.border.copy(alpha = 0.55f)),
                            )
                        }
                    }
                }
            }

            // 4. Contextual Smudge / Eraser Preset Strip (only shown when Smudge or Eraser is active)
            val smudgeActive = state.activeBrush.brushId == "blend"
            val eraserActive = state.activeBrush.brushId == "eraser"
            val utilityPresets = when {
                smudgeActive -> StudioCatalog.SMUDGE_PRESETS
                eraserActive -> StudioCatalog.ERASER_PRESETS
                else -> emptyList()
            }
            AnimatedVisibility(
                visible = utilityPresets.isNotEmpty(),
                enter = expandVertically(animationSpec = tween(150)) + fadeIn(tween(120)),
                exit = shrinkVertically(animationSpec = tween(120)) + fadeOut(tween(100)),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(0.7.dp)
                            .background(palette.border.copy(alpha = 0.6f)),
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        utilityPresets.forEach { preset ->
                            StudioChip(
                                label = preset.label,
                                selected = state.activeVariantId == preset.id,
                                palette = palette,
                                onClick = { onSelectVariant(preset) },
                            )
                        }
                    }
                }
            }

            // 5. Pinned Bottom Utility Footer: [ Smudge | Eraser ]
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(0.8.dp)
                    .background(palette.border.copy(alpha = 0.8f)),
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 9.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(
                            if (smudgeActive) palette.accent.copy(alpha = 0.18f)
                            else if (palette.isDark) Color(0xFF2B201E) else Color(0xFFFCE9E3),
                        )
                        .border(
                            1.dp,
                            if (smudgeActive) palette.accent.copy(alpha = 0.55f) else Color.Transparent,
                            RoundedCornerShape(14.dp),
                        )
                        .clickable(onClick = onSelectSmudge),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    BrushFamilyToolSilhouette(
                        kind = "smudge",
                        color = if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20),
                        isDark = palette.isDark,
                        compact = true,
                        active = true,
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "Smudge",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                    )
                }

                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (eraserActive) palette.accentSoft else Color.Transparent)
                        .border(
                            1.dp,
                            if (eraserActive) palette.accent.copy(alpha = 0.55f) else palette.border.copy(alpha = 0.55f),
                            RoundedCornerShape(14.dp),
                        )
                        .clickable(onClick = onSelectEraser),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    BrushFamilyToolSilhouette(
                        kind = "eraser",
                        color = if (eraserActive) palette.accent else (if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20)),
                        isDark = palette.isDark,
                        compact = true,
                        active = eraserActive,
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "Eraser",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (eraserActive) palette.accent else palette.textPrimary,
                    )
                }
            }
        }
    }
}

@Composable
private fun BrushLibTopIconBtn(
    active: Boolean,
    palette: StudioPalette,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .background(if (active) palette.accentSoft else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        icon(if (active) palette.accent else palette.textPrimary.copy(alpha = 0.82f))
    }
}

@Composable
private fun BrushPresetRow(
    preset: BrushVariantPreset,
    selected: Boolean,
    isFavorite: Boolean,
    showStudioShortcut: Boolean,
    palette: StudioPalette,
    onSelect: () -> Unit,
    onToggleFavorite: () -> Unit,
    onOpenStudio: () -> Unit,
) {
    val rowBg = if (selected) {
        if (palette.isDark) Color(0xFF2D211F) else Color(0xFFFDEEE9)
    } else {
        Color.Transparent
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(rowBg)
            .clickable(onClick = onSelect)
            .padding(start = 18.dp, end = 12.dp, top = 9.dp, bottom = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        TipShapeGlyph(
            kind = preset.glyphKind,
            color = if (selected) palette.accent else palette.textPrimary.copy(alpha = 0.78f),
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = preset.label,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.width(106.dp),
        )
        RealisticBrushStrokePreview(
            spec = remember(preset.id) { presetToPreviewSpec(preset) },
            isDark = palette.isDark,
            modifier = Modifier
                .weight(1f)
                .height(26.dp),
        )
        if (showStudioShortcut) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(CircleShape)
                    .background(palette.accentSoft)
                    .clickable(onClick = onOpenStudio),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(13.dp)) {
                    val c = palette.accent
                    val sw = 1.4.dp.toPx()
                    val ys = listOf(0.25f, 0.50f, 0.75f)
                    val ks = listOf(0.66f, 0.34f, 0.58f)
                    ys.forEachIndexed { idx, yf ->
                        val y = size.height * yf
                        drawLine(c, Offset(size.width * 0.1f, y), Offset(size.width * 0.9f, y), sw, StrokeCap.Round)
                        drawLine(c, Offset(size.width * ks[idx], y - 2.dp.toPx()), Offset(size.width * ks[idx], y + 2.dp.toPx()), sw, StrokeCap.Round)
                    }
                }
            }
        }
        Box(
            modifier = Modifier
                .size(26.dp)
                .clip(CircleShape)
                .clickable(onClick = onToggleFavorite),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.size(13.dp)) {
                val p = Path()
                for (i in 0 until 10) {
                    val r = if (i % 2 == 0) size.minDimension * 0.46f else size.minDimension * 0.21f
                    val a = (-90.0 + i * 36.0) * PI / 180.0
                    val x = center.x + (cos(a) * r).toFloat()
                    val y = center.y + (sin(a) * r).toFloat()
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                p.close()
                if (isFavorite) {
                    drawPath(p, palette.accent)
                } else {
                    drawPath(p, palette.textSecondary.copy(alpha = 0.55f), style = Stroke(1.25.dp.toPx(), join = StrokeJoin.Round))
                }
            }
        }
    }
}

@Composable
internal fun TipShapeGlyph(
    kind: String,
    color: Color,
    modifier: Modifier = Modifier.size(18.dp),
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cx = w * 0.5f
        val cy = h * 0.5f
        val sw = Stroke(1.35.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (kind) {
            "filledDot" -> drawCircle(color, w * 0.16f, Offset(cx, cy))
            "smallCircle" -> drawCircle(color, w * 0.24f, Offset(cx, cy), style = sw)
            "mediumCircle" -> drawCircle(color, w * 0.34f, Offset(cx, cy), style = sw)
            "largeCircle" -> drawCircle(color, w * 0.42f, Offset(cx, cy), style = sw)
            "hatchedCircle" -> {
                drawCircle(color, w * 0.38f, Offset(cx, cy), style = sw)
                drawLine(color.copy(alpha = 0.65f), Offset(w * 0.26f, h * 0.66f), Offset(w * 0.66f, h * 0.26f), 1.1.dp.toPx(), StrokeCap.Round)
                drawLine(color.copy(alpha = 0.65f), Offset(w * 0.38f, h * 0.78f), Offset(w * 0.78f, h * 0.38f), 1.1.dp.toPx(), StrokeCap.Round)
            }
            "scallopedCircle" -> {
                val r = w * 0.36f
                for (i in 0 until 8) {
                    val a = i * PI / 4.0
                    drawCircle(color, w * 0.10f, Offset(cx + (cos(a) * r).toFloat(), cy + (sin(a) * r).toFloat()), style = Stroke(1.1.dp.toPx()))
                }
            }
            "broadChisel" -> {
                rotate(-32f, Offset(cx, cy)) {
                    drawRoundRect(color, Offset(w * 0.12f, h * 0.34f), Size(w * 0.76f, h * 0.32f), CornerRadius(2.dp.toPx()), style = sw)
                }
            }
            "smallChisel" -> {
                rotate(-28f, Offset(cx, cy)) {
                    drawRoundRect(color, Offset(w * 0.20f, h * 0.38f), Size(w * 0.60f, h * 0.24f), CornerRadius(1.5.dp.toPx()), style = sw)
                }
            }
            "taperedDrop" -> {
                val p = Path().apply {
                    moveTo(cx, h * 0.12f)
                    cubicTo(w * 0.76f, h * 0.44f, w * 0.72f, h * 0.84f, cx, h * 0.88f)
                    cubicTo(w * 0.28f, h * 0.84f, w * 0.24f, h * 0.44f, cx, h * 0.12f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "wideDrop" -> {
                val p = Path().apply {
                    moveTo(cx, h * 0.10f)
                    cubicTo(w * 0.86f, h * 0.42f, w * 0.82f, h * 0.86f, cx, h * 0.90f)
                    cubicTo(w * 0.18f, h * 0.86f, w * 0.14f, h * 0.42f, cx, h * 0.10f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "wideDropRight" -> {
                rotate(28f, Offset(cx, cy)) {
                    val p = Path().apply {
                        moveTo(cx, h * 0.14f)
                        cubicTo(w * 0.76f, h * 0.46f, w * 0.72f, h * 0.84f, cx, h * 0.88f)
                        cubicTo(w * 0.28f, h * 0.84f, w * 0.24f, h * 0.46f, cx, h * 0.14f)
                        close()
                    }
                    drawPath(p, color, style = sw)
                }
            }
            "droplet", "tallDroplet" -> {
                val topY = if (kind == "tallDroplet") h * 0.08f else h * 0.16f
                val p = Path().apply {
                    moveTo(cx, topY)
                    cubicTo(w * 0.78f, h * 0.50f, w * 0.80f, h * 0.88f, cx, h * 0.88f)
                    cubicTo(w * 0.20f, h * 0.88f, w * 0.22f, h * 0.50f, cx, topY)
                    close()
                }
                drawPath(p, color.copy(alpha = 0.16f))
                drawPath(p, color, style = sw)
            }
            "squareBox" -> {
                drawRoundRect(color, Offset(w * 0.18f, h * 0.18f), Size(w * 0.64f, h * 0.64f), CornerRadius(2.dp.toPx()), style = sw)
            }
            "doubleSquares" -> {
                drawRect(color, Offset(w * 0.14f, h * 0.24f), Size(w * 0.48f, h * 0.48f), style = sw)
                drawRect(color, Offset(w * 0.36f, h * 0.34f), Size(w * 0.48f, h * 0.48f), style = sw)
            }
            "leafEye" -> {
                val p = Path().apply {
                    moveTo(w * 0.12f, cy)
                    quadraticBezierTo(cx, h * 0.14f, w * 0.88f, cy)
                    quadraticBezierTo(cx, h * 0.86f, w * 0.12f, cy)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "wedgeTriangle" -> {
                val p = Path().apply {
                    moveTo(w * 0.16f, h * 0.78f)
                    lineTo(w * 0.84f, h * 0.22f)
                    lineTo(w * 0.84f, h * 0.78f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "diagonalHatch" -> {
                drawLine(color, Offset(w * 0.16f, h * 0.70f), Offset(w * 0.70f, h * 0.16f), 1.4.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.26f, h * 0.82f), Offset(w * 0.82f, h * 0.26f), 1.4.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.44f, h * 0.86f), Offset(w * 0.86f, h * 0.44f), 1.2.dp.toPx(), StrokeCap.Round)
            }
            "stippleDots", "dottedCluster" -> {
                val pts = listOf(
                    Offset(0.32f, 0.32f) to 0.09f,
                    Offset(0.64f, 0.28f) to 0.08f,
                    Offset(0.50f, 0.52f) to 0.11f,
                    Offset(0.26f, 0.68f) to 0.07f,
                    Offset(0.72f, 0.66f) to 0.09f,
                    Offset(0.48f, 0.78f) to 0.06f,
                )
                pts.forEach { (o, r) -> drawCircle(color, w * r, Offset(w * o.x, h * o.y)) }
            }
            "softStar" -> {
                val p = Path()
                for (i in 0 until 8) {
                    val r = if (i % 2 == 0) w * 0.42f else w * 0.18f
                    val a = (-90.0 + i * 45.0) * PI / 180.0
                    val x = cx + (cos(a) * r).toFloat()
                    val y = cy + (sin(a) * r).toFloat()
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                p.close()
                drawPath(p, color, style = sw)
            }
            "octagon", "chamferSquare" -> {
                val c = w * 0.26f
                val p = Path().apply {
                    moveTo(w * 0.18f + c, h * 0.18f)
                    lineTo(w * 0.82f - c, h * 0.18f)
                    lineTo(w * 0.82f, h * 0.18f + c)
                    lineTo(w * 0.82f, h * 0.82f - c)
                    lineTo(w * 0.82f - c, h * 0.82f)
                    lineTo(w * 0.18f + c, h * 0.82f)
                    lineTo(w * 0.18f, h * 0.82f - c)
                    lineTo(w * 0.18f, h * 0.18f + c)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            else -> drawCircle(color, w * 0.32f, Offset(cx, cy), style = sw)
        }
    }
}

internal fun brushIdToWebappFamily(brushId: String): String = when (brushId) {
    "pencil" -> "pencil"
    "pen" -> "rotring"
    "ink" -> "ink"
    "marker" -> "marker"
    "charcoal" -> "charcoal"
    "pastel", "crayon" -> "pastel"
    "water", "clear_water", "water_lift", "waterSurface" -> "water"
    "airbrush", "splatter", "clouds", "light", "smoke" -> "airbrush"
    "blend" -> "smudge"
    "eraser" -> "eraser"
    "halftone", "stripes", "gridPattern", "hatch", "chains", "fencing", "rope", "lace" -> "patterns"
    "bubbles", "sparkles", "stars", "fire", "bokeh" -> "fx"
    else -> "paint"
}

/**
 * Exact 1:1 Jetpack Compose Canvas port of src/components/AccordionToolGlyphs.tsx FamilyToolGlyph
 * (viewBox="0 0 36 64"), shared by both the 5-slot bottom dock and the Brush Library rows.
 */
@Composable
internal fun WebappToolFamilyGlyph(
    family: String,
    active: Boolean,
    accentColor: Color?,
    strokeColor: Color,
    isDark: Boolean,
    modifier: Modifier = Modifier.size(width = 22.dp, height = 39.dp),
) {
    Canvas(modifier = modifier) {
        val sx = size.width / 36f
        val sy = size.height / 64f
        val u = (sx + sy) * 0.5f

        val stroke = strokeColor
        val barrel = if (isDark) Color(0xFF282D3A) else Color(0xFFFFFFFF)
        val barrelShade = if (isDark) Color(0x28000000) else Color(0x1614141C)
        val ferrule = if (isDark) Color(0xFF424A5B) else Color(0xFFCFD6E2)
        val warmWood = Color(0xFFE8C59B)
        val warmWoodShade = Color(0xFFCFA06E)
        val brass = Color(0xFFD8B36A)
        val sheen = if (isDark) Color(0x58FFFFFF) else Color(0xD8FFFFFF)
        val coral = Color(0xFFE85D3F)
        val coloredTipFamily = family == "marker" || family == "paint" || family == "acrylic" || family == "pastel" || family == "water"
        val tipFill = if (accentColor != null && coloredTipFamily) accentColor else if (active) stroke else ferrule
        val tipStroke = stroke

        fun x(v: Float) = v * sx
        fun y(v: Float) = v * sy
        fun sw(v: Float, cap: StrokeCap = StrokeCap.Butt, join: StrokeJoin = StrokeJoin.Miter) =
            Stroke(width = (v * u).coerceAtLeast(0.8f), cap = cap, join = join)

        when (family) {
            "pencil" -> {
                // Sharpened hexagonal cedar wooden pencil with scalloped wood collar & gold band
                val lead = Path().apply {
                    moveTo(x(18f), y(4f)); lineTo(x(15.6f), y(13.5f)); lineTo(x(20.4f), y(13.5f)); close()
                }
                drawPath(lead, stroke)
                drawPath(lead, stroke, style = sw(1.2f, join = StrokeJoin.Round))
                val cone = Path().apply {
                    moveTo(x(15.6f), y(13.5f)); lineTo(x(11.8f), y(26.5f))
                    lineTo(x(16.2f), y(25.4f)); lineTo(x(19.8f), y(25.4f))
                    lineTo(x(24.2f), y(26.5f)); lineTo(x(20.4f), y(13.5f)); close()
                }
                drawPath(cone, warmWood)
                val coneShade = Path().apply {
                    moveTo(x(19.3f), y(13.5f)); lineTo(x(22.5f), y(25.8f)); lineTo(x(24.2f), y(26.5f)); lineTo(x(20.4f), y(13.5f)); close()
                }
                drawPath(coneShade, warmWoodShade.copy(alpha = 0.65f))
                drawPath(cone, stroke, style = sw(1.45f, join = StrokeJoin.Round))
                val body = Path().apply {
                    moveTo(x(11.8f), y(26.5f)); lineTo(x(16.2f), y(25.4f)); lineTo(x(19.8f), y(25.4f))
                    lineTo(x(24.2f), y(26.5f)); lineTo(x(24.2f), y(63f)); lineTo(x(11.8f), y(63f)); close()
                }
                drawPath(body, if (active && !isDark) Color(0xFFFFF5EC) else barrel)
                drawRect(barrelShade, Offset(x(20.1f), y(26.5f)), Size(x(4.1f), y(36.5f)))
                drawPath(body, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(15.8f), y(26f)), Offset(x(15.8f), y(63f)), strokeWidth = 1.1f * u)
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(20.2f), y(26f)), Offset(x(20.2f), y(63f)), strokeWidth = 1.1f * u)
                drawLine(sheen.copy(alpha = 0.7f), Offset(x(13.7f), y(29f)), Offset(x(13.7f), y(60f)), strokeWidth = 1.1f * u)
                drawRect(brass, Offset(x(11.8f), y(49f)), Size(x(12.4f), y(4.2f)))
                drawRect(stroke, Offset(x(11.8f), y(49f)), Size(x(12.4f), y(4.2f)), style = sw(1.1f))
            }
            "rotring", "sketch" -> {
                // Precision rapidograph drafting pen with capillary needle, cross-hatched grip & red ring
                drawLine(stroke, Offset(x(18f), y(3.5f)), Offset(x(18f), y(9.5f)), strokeWidth = 1.4f * u, cap = StrokeCap.Round)
                drawRoundRect(ferrule, Offset(x(16.4f), y(9.5f)), Size(x(3.2f), y(5f)), CornerRadius(0.5f * u))
                drawRoundRect(stroke, Offset(x(16.4f), y(9.5f)), Size(x(3.2f), y(5f)), CornerRadius(0.5f * u), style = sw(1.2f))
                val collar = Path().apply {
                    moveTo(x(14.8f), y(14.5f)); lineTo(x(21.2f), y(14.5f)); lineTo(x(22.6f), y(22f)); lineTo(x(13.4f), y(22f)); close()
                }
                drawPath(collar, ferrule)
                drawPath(collar, stroke, style = sw(1.4f, join = StrokeJoin.Round))
                drawRect(ferrule, Offset(x(12.8f), y(22f)), Size(x(10.4f), y(9f)))
                drawRect(stroke, Offset(x(12.8f), y(22f)), Size(x(10.4f), y(9f)), style = sw(1.4f))
                for (gy in listOf(24.2f, 26.5f, 28.8f)) {
                    drawLine(stroke.copy(alpha = 0.48f), Offset(x(13f), y(gy)), Offset(x(23f), y(gy)), strokeWidth = 0.75f * u)
                }
                for (gx in listOf(15.4f, 18f, 20.6f)) {
                    drawLine(stroke.copy(alpha = 0.45f), Offset(x(gx), y(22f)), Offset(x(gx), y(31f)), strokeWidth = 0.75f * u)
                }
                drawRect(coral, Offset(x(12.8f), y(31f)), Size(x(10.4f), y(3.5f)))
                drawRect(stroke, Offset(x(12.8f), y(31f)), Size(x(10.4f), y(3.5f)), style = sw(1.1f))
                drawRoundRect(barrel, Offset(x(12.8f), y(34.5f)), Size(x(10.4f), y(29f)), CornerRadius(1f * u))
                drawRect(barrelShade, Offset(x(19.6f), y(34.5f)), Size(x(3.6f), y(29f)))
                drawRoundRect(stroke, Offset(x(12.8f), y(34.5f)), Size(x(10.4f), y(29f)), CornerRadius(1f * u), style = sw(1.5f))
                drawLine(sheen.copy(alpha = 0.65f), Offset(x(15.1f), y(36.5f)), Offset(x(15.1f), y(61.5f)), strokeWidth = 1.1f * u)
                val clip = Path().apply {
                    moveTo(x(23.2f), y(37f)); lineTo(x(26.4f), y(37f)); lineTo(x(26.4f), y(51.5f)); lineTo(x(24.8f), y(53.5f)); lineTo(x(23.2f), y(51.5f)); close()
                }
                drawPath(clip, ferrule)
                drawPath(clip, stroke, style = sw(1.25f, join = StrokeJoin.Round))
            }
            "ink" -> {
                // Engraved steel fountain / dip nib with flared shoulders, breather hole & brass collar
                val nib = Path().apply {
                    moveTo(x(18f), y(4f))
                    cubicTo(x(16.2f), y(11.5f), x(13f), y(16.8f), x(10.6f), y(22.8f))
                    cubicTo(x(10f), y(24.4f), x(10.6f), y(26.6f), x(12.2f), y(28.5f))
                    lineTo(x(13.5f), y(34.5f)); lineTo(x(22.5f), y(34.5f)); lineTo(x(23.8f), y(28.5f))
                    cubicTo(x(25.4f), y(26.6f), x(26f), y(24.4f), x(25.4f), y(22.8f))
                    cubicTo(x(23f), y(16.8f), x(19.8f), y(11.5f), x(18f), y(4f))
                    close()
                }
                drawPath(nib, ferrule)
                drawPath(nib, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(stroke, Offset(x(18f), y(4.8f)), Offset(x(18f), y(21.2f)), strokeWidth = 1.35f * u)
                drawCircle(stroke, 2.1f * u, Offset(x(18f), y(22.8f)))
                drawRoundRect(brass, Offset(x(12.2f), y(34.5f)), Size(x(11.6f), y(5.5f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(12.2f), y(34.5f)), Size(x(11.6f), y(5.5f)), CornerRadius(1f * u), style = sw(1.4f))
                val body = Path().apply {
                    moveTo(x(12.2f), y(40f)); lineTo(x(23.8f), y(40f)); lineTo(x(24.2f), y(63.5f)); lineTo(x(11.8f), y(63.5f)); close()
                }
                drawPath(body, barrel)
                drawPath(body, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.65f), Offset(x(14.6f), y(42.5f)), Offset(x(14.1f), y(61f)), strokeWidth = 1.25f * u, cap = StrokeCap.Round)
            }
            "marker" -> {
                // Broad Copic-style alcohol marker with 3D beveled chisel tip & color swatch band
                val nib = Path().apply {
                    moveTo(x(12f), y(15.2f)); lineTo(x(22.2f), y(7.2f)); lineTo(x(24.5f), y(9.2f)); lineTo(x(24.5f), y(21.5f)); lineTo(x(12f), y(21.5f)); close()
                }
                drawPath(nib, tipFill)
                drawPath(nib, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.65f), Offset(x(14.5f), y(17.2f)), Offset(x(23.5f), y(9.8f)), strokeWidth = 1.15f * u, cap = StrokeCap.Round)
                val collar = Path().apply {
                    moveTo(x(10.2f), y(21.5f)); lineTo(x(25.8f), y(21.5f)); lineTo(x(26.8f), y(28.5f)); lineTo(x(9.2f), y(28.5f)); close()
                }
                drawPath(collar, ferrule)
                drawPath(collar, stroke, style = sw(1.45f, join = StrokeJoin.Round))
                drawRoundRect(barrel, Offset(x(8.8f), y(28.5f)), Size(x(18.4f), y(35f)), CornerRadius(2.4f * u))
                drawRect(barrelShade, Offset(x(22.4f), y(28.5f)), Size(x(4.8f), y(35f)))
                drawRoundRect(stroke, Offset(x(8.8f), y(28.5f)), Size(x(18.4f), y(35f)), CornerRadius(2.4f * u), style = sw(1.55f))
                drawRect(tipFill.copy(alpha = if (accentColor != null) 0.92f else 0.72f), Offset(x(8.8f), y(34.5f)), Size(x(18.4f), y(7f)))
                drawRect(stroke, Offset(x(8.8f), y(34.5f)), Size(x(18.4f), y(7f)), style = sw(1.15f))
                drawLine(sheen.copy(alpha = 0.58f), Offset(x(11.6f), y(30.5f)), Offset(x(11.6f), y(61f)), strokeWidth = 1.35f * u, cap = StrokeCap.Round)
            }
            "penBrush" -> {
                // Japanese calligraphy fude brush pen with long supple ink tuft & brass ring
                val tuft = Path().apply {
                    moveTo(x(18f), y(3.5f))
                    cubicTo(x(15.5f), y(11.5f), x(13.8f), y(18.5f), x(14.3f), y(25.5f))
                    lineTo(x(21.7f), y(25.5f))
                    cubicTo(x(22.2f), y(18.5f), x(20.5f), y(11.5f), x(18f), y(3.5f))
                    close()
                }
                drawPath(tuft, stroke)
                drawLine(sheen.copy(alpha = 0.7f), Offset(x(16.5f), y(11f)), Offset(x(16.1f), y(24f)), strokeWidth = 1f * u, cap = StrokeCap.Round)
                drawRect(ferrule, Offset(x(13.2f), y(25.5f)), Size(x(9.6f), y(8f)))
                drawRect(stroke, Offset(x(13.2f), y(25.5f)), Size(x(9.6f), y(8f)), style = sw(1.4f))
                drawRect(brass, Offset(x(12.6f), y(33.5f)), Size(x(10.8f), y(3.2f)))
                drawRect(stroke, Offset(x(12.6f), y(33.5f)), Size(x(10.8f), y(3.2f)), style = sw(1.15f))
                val body = Path().apply {
                    moveTo(x(12.6f), y(36.7f)); lineTo(x(23.4f), y(36.7f)); lineTo(x(24.2f), y(63.5f)); lineTo(x(11.8f), y(63.5f)); close()
                }
                drawPath(body, barrel)
                drawPath(body, stroke, style = sw(1.5f, join = StrokeJoin.Round))
            }
            "pastel" -> {
                // Soft artist pastel stick with dust specks & torn jagged paper wrapper
                drawCircle(tipFill.copy(alpha = 0.75f), 1.1f * u, Offset(x(9.2f), y(10.2f)))
                drawCircle(tipFill.copy(alpha = 0.68f), 0.95f * u, Offset(x(27.2f), y(12.4f)))
                val stick = Path().apply {
                    moveTo(x(11.2f), y(12.8f)); lineTo(x(24.8f), y(7.5f)); lineTo(x(24.8f), y(29.5f))
                    lineTo(x(21.5f), y(27.2f)); lineTo(x(18f), y(29.8f)); lineTo(x(14.5f), y(27.4f)); lineTo(x(11.2f), y(29.5f)); close()
                }
                drawPath(stick, tipFill)
                drawPath(stick, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.72f), Offset(x(13.5f), y(16f)), Offset(x(17.2f), y(14f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
                drawLine(sheen.copy(alpha = 0.72f), Offset(x(15.2f), y(21.5f)), Offset(x(20.8f), y(18.8f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
                val sleeve = Path().apply {
                    moveTo(x(10.2f), y(29.5f)); lineTo(x(14.5f), y(27.4f)); lineTo(x(18f), y(29.8f))
                    lineTo(x(21.5f), y(27.2f)); lineTo(x(25.8f), y(29.5f)); lineTo(x(25.8f), y(63.5f)); lineTo(x(10.2f), y(63.5f)); close()
                }
                drawPath(sleeve, barrel)
                drawRect(tipFill.copy(alpha = 0.28f), Offset(x(10.2f), y(37f)), Size(x(15.6f), y(5.5f)))
                drawPath(sleeve, stroke, style = sw(1.55f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(10.2f), y(37f)), Offset(x(25.8f), y(37f)), strokeWidth = 1.1f * u)
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(10.2f), y(42.5f)), Offset(x(25.8f), y(42.5f)), strokeWidth = 1.1f * u)
            }
            "charcoal" -> {
                // Chipped raw charcoal block with charcoal dust & torn paper sleeve
                drawCircle(stroke.copy(alpha = 0.65f), 1.05f * u, Offset(x(9.6f), y(14f)))
                drawCircle(stroke.copy(alpha = 0.55f), 1.15f * u, Offset(x(26.8f), y(9.5f)))
                val stick = Path().apply {
                    moveTo(x(12f), y(10.5f)); lineTo(x(16.5f), y(6.8f)); lineTo(x(20.5f), y(8.2f))
                    lineTo(x(24f), y(6f)); lineTo(x(24f), y(24.5f)); lineTo(x(12f), y(24.5f)); close()
                }
                drawPath(stick, stroke)
                drawPath(stick, stroke, style = sw(1.45f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.5f), Offset(x(14.2f), y(13f)), Offset(x(18.2f), y(11.2f)), strokeWidth = 1f * u, cap = StrokeCap.Round)
                val wrap = Path().apply {
                    moveTo(x(11f), y(24.5f)); lineTo(x(14.5f), y(22.8f)); lineTo(x(18.2f), y(24.8f))
                    lineTo(x(21.6f), y(22.8f)); lineTo(x(25f), y(24.5f)); lineTo(x(25f), y(63.5f)); lineTo(x(11f), y(63.5f)); close()
                }
                drawPath(wrap, barrel)
                drawRect(barrelShade, Offset(x(20.8f), y(24.5f)), Size(x(4.2f), y(39f)))
                drawPath(wrap, stroke, style = sw(1.55f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(11f), y(33.5f)), Offset(x(25f), y(33.5f)), strokeWidth = 1.15f * u)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(11f), y(37.5f)), Offset(x(25f), y(37.5f)), strokeWidth = 1.15f * u)
            }
            "water" -> {
                // Full-bellied squirrel-hair watercolor mop with glistening highlight & 3-wrap brass wire quill
                val mop = Path().apply {
                    moveTo(x(18f), y(4.2f))
                    cubicTo(x(11.8f), y(11.2f), x(9.2f), y(18.6f), x(10.8f), y(25.6f))
                    cubicTo(x(11.6f), y(29.2f), x(12.6f), y(31.2f), x(13.2f), y(33f))
                    lineTo(x(22.8f), y(33f))
                    cubicTo(x(23.4f), y(31.2f), x(24.4f), y(29.2f), x(25.2f), y(25.6f))
                    cubicTo(x(26.8f), y(18.6f), x(24.2f), y(11.2f), x(18f), y(4.2f))
                    close()
                }
                drawPath(mop, tipFill.copy(alpha = if (accentColor != null) 0.84f else 0.62f))
                drawPath(mop, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                val sheenArc = Path().apply {
                    moveTo(x(15.2f), y(12f))
                    cubicTo(x(13.2f), y(16f), x(12.8f), y(20.5f), x(13.6f), y(25f))
                }
                drawPath(sheenArc, sheen.copy(alpha = 0.88f), style = sw(1.55f, cap = StrokeCap.Round))
                drawCircle(sheen.copy(alpha = 0.85f), 1.2f * u, Offset(x(15.8f), y(27.5f)))
                val quill = Path().apply {
                    moveTo(x(12.6f), y(33f)); lineTo(x(23.4f), y(33f)); lineTo(x(22.6f), y(42.5f)); lineTo(x(13.4f), y(42.5f)); close()
                }
                drawPath(quill, ferrule)
                drawLine(brass, Offset(x(12.7f), y(35.6f)), Offset(x(23.3f), y(35.6f)), strokeWidth = 1.65f * u)
                drawLine(brass, Offset(x(12.9f), y(38.2f)), Offset(x(23.1f), y(38.2f)), strokeWidth = 1.65f * u)
                drawLine(brass, Offset(x(13.1f), y(40.6f)), Offset(x(22.9f), y(40.6f)), strokeWidth = 1.4f * u)
                drawPath(quill, stroke, style = sw(1.45f, join = StrokeJoin.Round))
                val handle = Path().apply {
                    moveTo(x(13.4f), y(42.5f)); lineTo(x(22.6f), y(42.5f)); lineTo(x(20.8f), y(63.5f)); lineTo(x(15.2f), y(63.5f)); close()
                }
                drawPath(handle, barrel)
                drawPath(handle, stroke, style = sw(1.5f, join = StrokeJoin.Round))
            }
            "airbrush" -> {
                // Dual-action chrome airbrush with spray mist cone, trigger & side gravity cup
                drawCircle((if (active) coral else stroke).copy(alpha = 0.92f), 1.4f * u, Offset(x(18f), y(4.2f)))
                drawCircle(stroke.copy(alpha = 0.65f), 1.05f * u, Offset(x(13.2f), y(6.6f)))
                drawCircle(stroke.copy(alpha = 0.65f), 1.05f * u, Offset(x(22.8f), y(6.6f)))
                drawCircle(stroke.copy(alpha = 0.42f), 0.8f * u, Offset(x(9.8f), y(3.8f)))
                drawCircle(stroke.copy(alpha = 0.42f), 0.8f * u, Offset(x(26.2f), y(3.8f)))
                drawLine(stroke, Offset(x(18f), y(10.2f)), Offset(x(18f), y(14.5f)), strokeWidth = 1.35f * u, cap = StrokeCap.Round)
                val nozzle = Path().apply {
                    moveTo(x(15.8f), y(14.5f)); lineTo(x(20.2f), y(14.5f)); lineTo(x(21.8f), y(24f)); lineTo(x(14.2f), y(24f)); close()
                }
                drawPath(nozzle, ferrule)
                drawPath(nozzle, stroke, style = sw(1.4f, join = StrokeJoin.Round))
                val cup = Path().apply {
                    moveTo(x(21.8f), y(27f)); lineTo(x(28.4f), y(27f)); lineTo(x(27.2f), y(35.5f)); lineTo(x(21.8f), y(35.5f)); close()
                }
                drawPath(cup, (accentColor ?: ferrule).copy(alpha = if (accentColor != null) 0.72f else 0.9f))
                drawPath(cup, stroke, style = sw(1.35f, join = StrokeJoin.Round))
                drawRoundRect(ferrule, Offset(x(13.5f), y(24f)), Size(x(9f), y(12f)), CornerRadius(1.2f * u))
                drawRoundRect(stroke, Offset(x(13.5f), y(24f)), Size(x(9f), y(12f)), CornerRadius(1.2f * u), style = sw(1.45f))
                drawRect(coral, Offset(x(10.2f), y(31f)), Size(x(3.3f), y(3.5f)))
                drawRect(stroke, Offset(x(10.2f), y(31f)), Size(x(3.3f), y(3.5f)), style = sw(1.2f))
                drawRoundRect(barrel, Offset(x(14.4f), y(36f)), Size(x(7.2f), y(27.5f)), CornerRadius(2f * u))
                drawRoundRect(stroke, Offset(x(14.4f), y(36f)), Size(x(7.2f), y(27.5f)), CornerRadius(2f * u), style = sw(1.5f))
            }
            "smudge", "blend" -> {
                // Coiled spiral paper tortillon blending stump with graphite-stained tip
                val stump = Path().apply {
                    moveTo(x(18f), y(5f)); lineTo(x(24.8f), y(29.5f)); lineTo(x(22.6f), y(63.5f)); lineTo(x(13.4f), y(63.5f)); lineTo(x(11.2f), y(29.5f)); close()
                }
                drawPath(stump, barrel)
                drawPath(stump, stroke, style = sw(1.55f, join = StrokeJoin.Round))
                val tip = Path().apply {
                    moveTo(x(18f), y(5f)); lineTo(x(21.3f), y(17.5f)); lineTo(x(14.7f), y(17.5f)); close()
                }
                drawPath(tip, (if (active) coral else stroke).copy(alpha = 0.84f))
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(13f), y(24.5f)), Offset(x(22.8f), y(20.5f)), strokeWidth = 1.05f * u)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(11.6f), y(31.5f)), Offset(x(24.4f), y(26.5f)), strokeWidth = 1.05f * u)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(12.1f), y(40.5f)), Offset(x(23.9f), y(35.5f)), strokeWidth = 1.05f * u)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(12.7f), y(49.5f)), Offset(x(23.3f), y(44.5f)), strokeWidth = 1.05f * u)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(13.2f), y(57.5f)), Offset(x(22.8f), y(53f)), strokeWidth = 1.05f * u)
            }
            "eraser" -> {
                // Two-tone beveled vinyl block eraser in notched protective sleeve
                val rubber = Path().apply {
                    moveTo(x(9.5f), y(14.5f)); lineTo(x(20.5f), y(8.5f)); lineTo(x(26.5f), y(12.8f)); lineTo(x(26.5f), y(31f)); lineTo(x(9.5f), y(31f)); close()
                }
                drawPath(rubber, if (active) Color(0xFFF7B7A8) else Color(0xFFE8D6D0))
                val bevelSide = Path().apply {
                    moveTo(x(20.5f), y(8.5f)); lineTo(x(26.5f), y(12.8f)); lineTo(x(26.5f), y(31f)); lineTo(x(20.5f), y(31f)); close()
                }
                drawPath(bevelSide, ferrule.copy(alpha = 0.72f))
                drawPath(rubber, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.55f), Offset(x(20.5f), y(8.5f)), Offset(x(20.5f), y(31f)), strokeWidth = 1.2f * u)
                val sleeve = Path().apply {
                    moveTo(x(8.8f), y(31f)); lineTo(x(14.5f), y(31f))
                    cubicTo(x(15.6f), y(33.4f), x(20.4f), y(33.4f), x(21.5f), y(31f))
                    lineTo(x(27.2f), y(31f)); lineTo(x(27.2f), y(63.5f)); lineTo(x(8.8f), y(63.5f)); close()
                }
                drawPath(sleeve, barrel)
                drawRect((if (active) coral else stroke).copy(alpha = 0.16f), Offset(x(8.8f), y(38.5f)), Size(x(18.4f), y(5f)))
                drawPath(sleeve, stroke, style = sw(1.55f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(8.8f), y(38.5f)), Offset(x(27.2f), y(38.5f)), strokeWidth = 1.15f * u)
            }
            "patterns" -> {
                // Halftone pattern roller stamp
                val dotFill = if (active) Color.White else barrel
                drawRoundRect(stroke, Offset(x(8.5f), y(7f)), Size(x(19f), y(25f)), CornerRadius(3f * u))
                listOf(12f, 18f, 24f, 29f).forEachIndexed { idx, cy ->
                    drawCircle(dotFill, (if (idx % 2 == 0) 1.6f else 1.15f) * u, Offset(x(13f), y(cy)))
                    drawCircle(dotFill, (if (idx % 2 == 0) 1.15f else 1.6f) * u, Offset(x(18f), y(cy)))
                    drawCircle(dotFill, (if (idx % 2 == 0) 1.6f else 1.15f) * u, Offset(x(23f), y(cy)))
                }
                drawLine(stroke, Offset(x(18f), y(32f)), Offset(x(18f), y(38f)), strokeWidth = 1.6f * u, cap = StrokeCap.Round)
                drawLine(stroke, Offset(x(12f), y(38f)), Offset(x(24f), y(38f)), strokeWidth = 1.6f * u, cap = StrokeCap.Round)
                drawRoundRect(barrel, Offset(x(14.5f), y(38f)), Size(x(7f), y(25.5f)), CornerRadius(2f * u))
                drawRoundRect(stroke, Offset(x(14.5f), y(38f)), Size(x(7f), y(25.5f)), CornerRadius(2f * u), style = sw(1.5f))
            }
            "fx" -> {
                val star = Path().apply {
                    moveTo(x(18f), y(4.8f)); lineTo(x(20.8f), y(13f)); lineTo(x(29f), y(15.8f))
                    lineTo(x(20.8f), y(18.6f)); lineTo(x(18f), y(26.8f)); lineTo(x(15.2f), y(18.6f))
                    lineTo(x(7f), y(15.8f)); lineTo(x(15.2f), y(13f)); close()
                }
                drawPath(star, if (active) Color(0xFFF5B841) else Color(0xFFF3D27A))
                drawPath(star, stroke, style = sw(1.35f, join = StrokeJoin.Round))
                drawCircle(coral.copy(alpha = 0.85f), 2.1f * u, Offset(x(27.2f), y(8.8f)))
                drawCircle(stroke.copy(alpha = 0.7f), 1.7f * u, Offset(x(8.8f), y(23.5f)))
                drawRoundRect(barrel, Offset(x(15.2f), y(29.5f)), Size(x(5.6f), y(34f)), CornerRadius(1.6f * u))
                drawRoundRect(stroke, Offset(x(15.2f), y(29.5f)), Size(x(5.6f), y(34f)), CornerRadius(1.6f * u), style = sw(1.5f))
                drawLine(brass, Offset(x(15.2f), y(36f)), Offset(x(20.8f), y(36f)), strokeWidth = 1.6f * u)
            }
            else -> {
                // Oil / Acrylic Flat-Filbert Bristle Brush with bristle grooves & double-crimped riveted ferrule
                val tuft = Path().apply {
                    moveTo(x(11.6f), y(10.5f))
                    cubicTo(x(12.2f), y(6.8f), x(14.8f), y(5f), x(18f), y(4.8f))
                    cubicTo(x(21.2f), y(5f), x(23.8f), y(6.8f), x(24.4f), y(10.5f))
                    lineTo(x(23.4f), y(28.5f)); lineTo(x(12.6f), y(28.5f)); close()
                }
                drawPath(tuft, tipFill)
                drawPath(tuft, tipStroke, style = sw(1.45f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(14.4f), y(7.5f)), Offset(x(14.8f), y(27.5f)), strokeWidth = 0.95f * u, cap = StrokeCap.Round)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(17.2f), y(6.5f)), Offset(x(17.2f), y(27.5f)), strokeWidth = 0.95f * u, cap = StrokeCap.Round)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(20f), y(7.2f)), Offset(x(19.8f), y(27.5f)), strokeWidth = 0.95f * u, cap = StrokeCap.Round)
                drawLine(stroke.copy(alpha = 0.48f), Offset(x(22.2f), y(9.2f)), Offset(x(21.8f), y(27.5f)), strokeWidth = 0.95f * u, cap = StrokeCap.Round)
                drawRoundRect(ferrule, Offset(x(12.2f), y(28.5f)), Size(x(11.6f), y(11.5f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(12.2f), y(28.5f)), Size(x(11.6f), y(11.5f)), CornerRadius(1f * u), style = sw(1.45f))
                drawLine(stroke.copy(alpha = 0.55f), Offset(x(12.2f), y(32.2f)), Offset(x(23.8f), y(32.2f)), strokeWidth = 1.1f * u)
                drawLine(stroke.copy(alpha = 0.55f), Offset(x(12.2f), y(36.2f)), Offset(x(23.8f), y(36.2f)), strokeWidth = 1.1f * u)
                drawCircle(stroke.copy(alpha = 0.45f), 0.85f * u, Offset(x(15.4f), y(34.2f)))
                drawCircle(stroke.copy(alpha = 0.45f), 0.85f * u, Offset(x(20.6f), y(34.2f)))
                val handle = Path().apply {
                    moveTo(x(12.4f), y(40f)); lineTo(x(23.6f), y(40f)); lineTo(x(22f), y(63.5f)); lineTo(x(14f), y(63.5f)); close()
                }
                drawPath(handle, barrel)
                drawPath(handle, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.6f), Offset(x(15f), y(42.5f)), Offset(x(15.5f), y(61f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
            }
        }
    }
}

@Composable
private fun BrushFamilyToolSilhouette(
    kind: String,
    color: Color,
    isDark: Boolean,
    compact: Boolean = false,
    active: Boolean = false,
) {
    WebappToolFamilyGlyph(
        family = kind,
        active = active,
        accentColor = null,
        strokeColor = color,
        isDark = isDark,
        modifier = Modifier.size(
            width = if (compact) 16.dp else 22.dp,
            height = if (compact) 28.dp else 39.dp,
        ),
    )
}

internal data class BrushStrokePreviewSpec(
    val previewShape: String = "sCurve",
    val thickness: Float = 0.50f,
    val opacity: Float = 0.90f,
    val hardness: Float = 0.72f,
    val grain: Float = 0.25f,
    val taper: Float = 0.30f,
    val roundness: Float = 0.92f,
    val angleDeg: Float = 0f,
    val scatter: Float = 0f,
    val wetMix: Float = 0f,
    val granulationDensity: Float = 0.45f,
    val wetEdgeBleedRadius: Float = 0.42f,
    val seed: Int = 17,
)

internal fun presetToPreviewSpec(preset: BrushVariantPreset): BrushStrokePreviewSpec {
    val base = StudioCatalog.getBrush(preset.parentBrushId)
    val effSize = (base.defaultSize * preset.sizeScale).coerceIn(2f, 96f)
    val normThickness = ((sqrt(effSize) - 1.4f) / 7.2f).coerceIn(0.14f, 0.96f)
    return BrushStrokePreviewSpec(
        previewShape = preset.previewShape,
        thickness = normThickness,
        opacity = preset.opacity,
        hardness = preset.hardness,
        grain = preset.grain,
        taper = preset.taper,
        roundness = preset.roundness ?: base.defaultRoundness,
        angleDeg = preset.angleDeg ?: base.defaultAngleDeg,
        scatter = preset.scatter ?: base.defaultScatter,
        wetMix = preset.defaultWetMix,
        granulationDensity = preset.granulationDensity ?: base.defaultGranulationDensity,
        wetEdgeBleedRadius = preset.wetEdgeBleedRadius ?: base.defaultWetEdgeBleedRadius,
        seed = preset.id.hashCode(),
    )
}

internal fun tuningToPreviewSpec(
    tuning: BrushTuningState,
    activeVariantId: String? = null,
): BrushStrokePreviewSpec {
    val matchedPreset = StudioCatalog.getPreset(activeVariantId)?.takeIf { it.parentBrushId == tuning.brushId }
    val shape = matchedPreset?.previewShape ?: when (tuning.brushId) {
        "water" -> when {
            tuning.granulationDensity > 0.68f || tuning.grainAmount > 0.65f -> "watercolorGran"
            tuning.wetEdgeBleedRadius > 0.70f -> "watercolorBloom"
            tuning.wetEdgeBleedRadius < 0.24f && tuning.taper > 0.40f -> "watercolorLiner"
            else -> "watercolorWash"
        }
        "clear_water" -> "clearWater"
        "water_lift" -> "waterLift"
        "airbrush" -> "fade"
        "splatter" -> "stipple"
        "acrylic", "oil" -> if (tuning.grainAmount > 0.48f && tuning.wetMix < 0.15f) "dryBrush" else "bristle"
        "paletteKnife" -> "paletteKnife"
        "marker" -> if (tuning.roundness < 0.62f) "markerChisel" else "markerBullet"
        "charcoal" -> "charcoal"
        "pastel" -> "pastel"
        "ink" -> if (tuning.roundness < 0.55f) "flatChisel" else "doubleTaper"
        "brush" -> "doubleTaper"
        "blend" -> "smudge"
        "eraser" -> "eraser"
        else -> if (tuning.roundness < 0.55f) "flatChisel" else "sCurve"
    }
    val normThickness = ((sqrt(tuning.size.coerceIn(2f, 120f)) - 1.4f) / 7.6f).coerceIn(0.15f, 0.96f)
    return BrushStrokePreviewSpec(
        previewShape = shape,
        thickness = normThickness,
        opacity = tuning.opacity,
        hardness = tuning.hardness,
        grain = tuning.grainAmount,
        taper = tuning.taper,
        roundness = tuning.roundness,
        angleDeg = tuning.angleDeg,
        scatter = tuning.scatter,
        wetMix = tuning.wetMix,
        granulationDensity = tuning.granulationDensity,
        wetEdgeBleedRadius = tuning.wetEdgeBleedRadius,
        seed = tuning.brushId.hashCode() * 31 + shape.hashCode(),
    )
}

private fun previewHash01(seed: Int, idx: Int): Float {
    var h = seed xor (idx * 0x27D4EB2D)
    h = (h xor (h ushr 15)) * 0x2C1B3C6D
    h = h xor (h ushr 12)
    return ((h and 0x7FFFFFFF) % 10000) / 10000f
}

/**
 * Parameter-driven Compose Canvas brush stroke preview renderer.
 * Every brush preset renders an authentic, distinct signature stroke matching its real C++20 stamp kernel.
 */
@Composable
internal fun RealisticBrushStrokePreview(
    spec: BrushStrokePreviewSpec,
    isDark: Boolean,
    modifier: Modifier = Modifier,
    accentColor: Color? = null,
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        if (w < 8f || h < 6f) return@Canvas

        val padX = (w * 0.06f).coerceAtLeast(3.dp.toPx())
        val usableW = (w - padX * 2f).coerceAtLeast(6f)
        val midY = h * 0.50f
        val ampY = h * 0.22f
        val baseInk = accentColor ?: if (isDark) Color(0xFFE6E8EE) else Color(0xFF20232B)
        val maxStrokeR = (h * (0.10f + spec.thickness * 0.27f)).coerceIn(0.85.dp.toPx(), h * 0.38f)

        fun waveX(t: Float) = padX + usableW * t
        fun waveY(t: Float) = midY + sin(t * 2.0 * PI).toFloat() * ampY

        when (spec.previewShape) {
            "watercolorWash", "watercolorBloom", "watercolorGran" -> {
                val washBase = accentColor ?: Color(0xFF6B9BE8)
                val washDeep = accentColor?.copy(
                    red = (accentColor.red * 0.72f).coerceIn(0f, 1f),
                    green = (accentColor.green * 0.72f).coerceIn(0f, 1f),
                    blue = (accentColor.blue * 0.84f).coerceIn(0f, 1f),
                ) ?: Color(0xFF426EC7)
                val isBloom = spec.previewShape == "watercolorBloom"
                val isGran = spec.previewShape == "watercolorGran"
                val bleed = spec.wetEdgeBleedRadius.coerceIn(0f, 1f)
                val gran = spec.granulationDensity.coerceIn(0f, 1f)
                val steps = 34

                // 1. Feathered outer wet-edge bleed halo scaled by wetEdgeBleedRadius
                val haloScale = if (isBloom) (1.42f + bleed * 0.58f) else (1.12f + bleed * 0.34f)
                val haloAlpha = if (isBloom) (0.06f + bleed * 0.08f) else (0.05f + bleed * 0.05f)
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val env = 0.60f + 0.40f * sin(t * PI).toFloat()
                    val r = maxStrokeR * haloScale * env
                    drawCircle(washBase.copy(alpha = haloAlpha * 0.55f), r * 1.18f, Offset(x, y))
                    drawCircle(washBase.copy(alpha = haloAlpha), r, Offset(x, y))
                }

                // 2. Translucent layered pigment body (softer & airier for Soft Bloom, denser for Wet Wash)
                val bodyAlpha = when {
                    isBloom -> (0.08f + spec.opacity * 0.10f).coerceIn(0.06f, 0.22f)
                    isGran -> (0.10f + spec.opacity * 0.14f).coerceIn(0.08f, 0.26f)
                    else -> (0.14f + spec.opacity * 0.18f).coerceIn(0.10f, 0.34f)
                }
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val env = 0.62f + 0.38f * sin(t * PI).toFloat()
                    val jitterY = (previewHash01(spec.seed, i * 3) - 0.5f) * h * (if (isBloom) 0.16f else 0.10f)
                    val r = maxStrokeR * ((if (isBloom) 1.08f else 0.88f) * env)
                    drawCircle(washBase.copy(alpha = bodyAlpha), r, Offset(x, y + jitterY))
                }

                // 3. Capillary drying rim (distinct crisp backrun edge on Wet Wash; faint diffused aura on Soft Bloom)
                if (!isBloom) {
                    val topRim = Path()
                    val botRim = Path()
                    for (i in 0..steps) {
                        val t = i.toFloat() / steps
                        val x = waveX(t)
                        val y = waveY(t)
                        val r = maxStrokeR * (0.68f + 0.30f * sin(t * PI).toFloat())
                        val wobble = (previewHash01(spec.seed, i + 77) - 0.5f) * 1.4.dp.toPx()
                        if (i == 0) {
                            topRim.moveTo(x, (y - r + wobble).coerceIn(1f, h - 1f))
                            botRim.moveTo(x, (y + r - wobble).coerceIn(1f, h - 1f))
                        } else {
                            topRim.lineTo(x, (y - r + wobble).coerceIn(1f, h - 1f))
                            botRim.lineTo(x, (y + r - wobble).coerceIn(1f, h - 1f))
                        }
                    }
                    val rimAlpha = if (isGran) 0.30f else 0.48f
                    drawPath(topRim, washDeep.copy(alpha = rimAlpha), style = Stroke(1.15.dp.toPx(), cap = StrokeCap.Round))
                    drawPath(botRim, washDeep.copy(alpha = rimAlpha * 0.88f), style = Stroke(1.15.dp.toPx(), cap = StrokeCap.Round))
                } else {
                    // Billowing cauliflower tendrils radiating organically around Soft Bloom
                    for (i in 0..16) {
                        val t = previewHash01(spec.seed, i * 7 + 3)
                        val x = waveX(t)
                        val spread = (previewHash01(spec.seed, i * 7 + 4) - 0.5f) * maxStrokeR * 2.1f
                        val y = (waveY(t) + spread).coerceIn(2f, h - 2f)
                        val puffR = maxStrokeR * (0.35f + previewHash01(spec.seed, i * 7 + 5) * 0.45f)
                        drawCircle(washBase.copy(alpha = 0.08f + bleed * 0.07f), puffR, Offset(x, y))
                    }
                }

                // 4. Sedimentary mineral pigment granulation clusters scaled by granulationDensity
                if (isGran || gran > 0.52f || spec.grain > 0.62f) {
                    val speckCount = if (isGran) 86 else (24 + (gran * 46).toInt())
                    for (i in 0 until speckCount) {
                        val t = previewHash01(spec.seed, i * 5 + 1)
                        val x = waveX(t)
                        val spread = (previewHash01(spec.seed, i * 5 + 2) - 0.5f) * maxStrokeR * 1.55f
                        val y = (waveY(t) + spread).coerceIn(2f, h - 2f)
                        val dotR = (0.50f + previewHash01(spec.seed, i * 5 + 3) * (if (isGran) 1.25f else 0.80f)).dp.toPx()
                        val dotA = (0.28f + gran * 0.46f) * (0.55f + 0.45f * previewHash01(spec.seed, i * 5 + 4))
                        drawCircle(washDeep.copy(alpha = dotA.coerceIn(0.18f, 0.78f)), dotR, Offset(x, y))
                    }
                }
            }

            "watercolorLiner" -> {
                // Damp pointed sable liner: crisp tapered ink-fine watercolor line with delicate moist halo
                val washCol = accentColor ?: baseInk
                val steps = 50
                val taperPow = (0.85f + spec.taper * 1.05f).toDouble()
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val swell = sin(t * PI).pow(taperPow).toFloat()
                    val r = (maxStrokeR * (0.12f + 0.88f * swell)).coerceAtLeast(0.55.dp.toPx())
                    // Subtle moist halo proportional to wetEdgeBleedRadius
                    drawCircle(washCol.copy(alpha = 0.12f + spec.wetEdgeBleedRadius * 0.16f), r * (1.28f + spec.wetEdgeBleedRadius * 0.35f), Offset(x, y))
                    drawCircle(washCol.copy(alpha = (spec.opacity * 0.92f).coerceIn(0.35f, 0.96f)), r, Offset(x, y))
                }
            }

            "clearWater" -> {
                val aqua = Color(0xFF56B7EA)
                val wave = Path().apply {
                    moveTo(waveX(0f), waveY(0f))
                    for (i in 1..28) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t))
                    }
                }
                drawPath(wave, aqua.copy(alpha = 0.16f), style = Stroke(maxStrokeR * 2.1f, cap = StrokeCap.Round))
                drawPath(wave, aqua.copy(alpha = 0.28f), style = Stroke(maxStrokeR * 1.35f, cap = StrokeCap.Round))
                // Dashed glistening wet boundary + specular highlight streak
                drawPath(
                    wave,
                    aqua.copy(alpha = 0.58f),
                    style = Stroke(
                        1.1.dp.toPx(),
                        cap = StrokeCap.Round,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f, 4f), 0f),
                    ),
                )
                val highlight = Path().apply {
                    moveTo(waveX(0.10f), waveY(0.10f) - maxStrokeR * 0.28f)
                    for (i in 3..24) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t) - maxStrokeR * 0.28f)
                    }
                }
                drawPath(highlight, Color.White.copy(alpha = if (isDark) 0.45f else 0.78f), style = Stroke(1.3.dp.toPx(), cap = StrokeCap.Round))
            }

            "waterLift" -> {
                val washCol = (accentColor ?: Color(0xFF6B9BE8)).copy(alpha = 0.34f)
                val paperBg = if (isDark) Color(0xFF191C24) else Color(0xFFFAF9F7)
                // Muted pigment wash rectangle behind, with bright soft lifted S-ribbon carved through
                drawRoundRect(
                    color = washCol,
                    topLeft = Offset(padX, h * 0.14f),
                    size = Size(usableW, h * 0.72f),
                    cornerRadius = CornerRadius(h * 0.32f, h * 0.32f),
                )
                val liftPath = Path().apply {
                    moveTo(waveX(0.05f), waveY(0.05f))
                    for (i in 2..28) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t))
                    }
                }
                drawPath(liftPath, paperBg.copy(alpha = 0.55f), style = Stroke(maxStrokeR * 1.65f, cap = StrokeCap.Round))
                drawPath(liftPath, paperBg.copy(alpha = 0.90f), style = Stroke(maxStrokeR * 0.95f, cap = StrokeCap.Round))
            }

            "markerChisel", "markerBullet" -> {
                // Translucent Copic alcohol-dye stroke with crisp felt bevel & authentic darker overlap band
                val isChisel = spec.previewShape == "markerChisel"
                val steps = 46
                val nibW = maxStrokeR * (if (isChisel) 2.25f else 1.80f)
                val nibH = if (isChisel) {
                    (maxStrokeR * 2.1f * spec.roundness.coerceIn(0.22f, 0.52f)).coerceAtLeast(1.3.dp.toPx())
                } else {
                    nibW * 0.94f
                }
                val angle = if (isChisel) (if (abs(spec.angleDeg) > 1f) spec.angleDeg else -34f) else 0f
                val dyeAlpha = (spec.opacity * 0.24f).coerceIn(0.08f, 0.34f)
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val inOverlap = t in 0.52f..0.74f
                    val passAlpha = if (inOverlap) (dyeAlpha * 1.55f).coerceAtMost(0.56f) else dyeAlpha
                    rotate(angle, Offset(x, y)) {
                        if (isChisel) {
                            drawRoundRect(
                                color = baseInk.copy(alpha = passAlpha),
                                topLeft = Offset(x - nibW * 0.5f, y - nibH * 0.5f),
                                size = Size(nibW, nibH),
                                cornerRadius = CornerRadius(1.2.dp.toPx(), 1.2.dp.toPx()),
                            )
                        } else {
                            drawCircle(baseInk.copy(alpha = passAlpha), nibW * 0.5f, Offset(x, y))
                        }
                    }
                }
            }

            "charcoal", "pastel" -> {
                // Fractured dusty charcoal stick or rich tooth-grabbing chalk/oil pastel ribbon
                val isCharcoal = spec.previewShape == "charcoal"
                val steps = 50
                val bgCut = if (isDark) Color(0xFF191C24) else Color(0xFFFCFCFD)
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val endEnv = 1f - spec.taper * 0.58f * (abs(t - 0.5f) * 2f).pow(1.5f)
                    val r = (maxStrokeR * (if (isCharcoal) 1.06f else 1.15f) * endEnv).coerceAtLeast(1.1.dp.toPx())
                    // Smoky outer dust halo for charcoal / soft chalky edge for pastel
                    drawCircle(
                        baseInk.copy(alpha = spec.opacity * (if (isCharcoal) 0.14f else 0.10f)),
                        r * (if (isCharcoal) 1.52f else 1.26f),
                        Offset(x, y),
                    )
                    val coreA = (spec.opacity * (if (isCharcoal) 0.42f else 0.62f) +
                        0.32f * previewHash01(spec.seed, i * 3)).coerceIn(0.24f, 0.96f)
                    drawCircle(baseInk.copy(alpha = coreA), r * 0.92f, Offset(x, y))
                }
                // Pronounced paper-tooth voids & fractured dust specks
                val specks = if (isCharcoal) 96 else 74
                for (i in 0 until specks) {
                    val t = previewHash01(spec.seed, i * 5 + 17)
                    val x = waveX(t)
                    val spread = (previewHash01(spec.seed, i * 5 + 18) - 0.5f) * maxStrokeR * (if (isCharcoal) 2.55f else 2.10f)
                    val y = (waveY(t) + spread).coerceIn(1.5f, h - 1.5f)
                    val isVoid = i % 2 == 0
                    val dotR = (0.55f + previewHash01(spec.seed, i * 5 + 19) * (if (isCharcoal) 1.15f else 0.95f)).dp.toPx()
                    drawCircle(
                        color = if (isVoid) bgCut.copy(alpha = spec.grain * 0.68f) else baseInk.copy(alpha = spec.opacity * 0.64f),
                        radius = dotR,
                        center = Offset(x, y),
                    )
                }
            }

            "paletteKnife" -> {
                // Crisp beveled steel trowel scrape with sculpted impasto highlight lip & drag notches
                val steps = 46
                val bladeW = maxStrokeR * 2.35f
                val bladeH = (maxStrokeR * 0.72f).coerceAtLeast(1.4.dp.toPx())
                val angle = if (abs(spec.angleDeg) > 1f) spec.angleDeg else 14f
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val notchSkip = previewHash01(spec.seed, i * 7) > 0.86f
                    val a = if (notchSkip) spec.opacity * 0.36f else spec.opacity * 0.72f
                    rotate(angle, Offset(x, y)) {
                        drawRect(
                            color = baseInk.copy(alpha = a.coerceIn(0.22f, 0.92f)),
                            topLeft = Offset(x - bladeW * 0.5f, y - bladeH * 0.5f),
                            size = Size(bladeW, bladeH),
                        )
                    }
                }
                val lip = Path().apply {
                    moveTo(waveX(0.08f), waveY(0.08f) - maxStrokeR * 0.42f)
                    for (i in 3..25) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t) - maxStrokeR * 0.42f)
                    }
                }
                drawPath(lip, Color.White.copy(alpha = if (isDark) 0.24f else 0.44f), style = Stroke(1.2.dp.toPx(), cap = StrokeCap.Round))
            }

            "doubleTaper" -> {
                // Expressive calligraphic ribbon with hairline entry/exit and lush center swell
                val steps = 54
                val taperPow = (0.75f + spec.taper * 1.15f).toDouble()
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val swell = sin(t * PI).pow(taperPow).toFloat()
                    val r = (maxStrokeR * (0.10f + 0.90f * swell)).coerceAtLeast(0.55.dp.toPx())
                    if (spec.hardness < 0.85f) {
                        drawCircle(baseInk.copy(alpha = spec.opacity * 0.20f), r * 1.32f, Offset(x, y))
                    }
                    drawCircle(baseInk.copy(alpha = (spec.opacity * 0.96f).coerceIn(0.25f, 1f)), r, Offset(x, y))
                }
            }

            "flatChisel" -> {
                // True oblique chisel/calligraphy nib stamps that vary naturally with stroke tangent
                val steps = 48
                val nibW = maxStrokeR * 2.15f
                val nibH = (maxStrokeR * 2.15f * spec.roundness.coerceIn(0.18f, 0.58f)).coerceAtLeast(1.1.dp.toPx())
                val angle = if (abs(spec.angleDeg) > 1f) spec.angleDeg else -34f
                val stampAlpha = (spec.opacity * 0.42f).coerceIn(0.14f, 0.62f)
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val env = 1f - spec.taper * 0.45f * abs(t - 0.5f) * 2f
                    val cw = nibW * env
                    val ch = nibH * env
                    rotate(angle, Offset(x, y)) {
                        drawRect(
                            color = baseInk.copy(alpha = stampAlpha),
                            topLeft = Offset(x - cw * 0.5f, y - ch * 0.5f),
                            size = Size(cw, ch),
                        )
                    }
                    if (spec.grain > 0.30f && i % 2 == 0) {
                        val gx = x + (previewHash01(spec.seed, i * 3) - 0.5f) * cw * 0.7f
                        val gy = y + (previewHash01(spec.seed, i * 3 + 1) - 0.5f) * ch * 0.8f
                        drawCircle(
                            color = (if (isDark) Color(0xFF191C24) else Color(0xFFFCFCFD)).copy(alpha = spec.grain * 0.42f),
                            radius = 0.75.dp.toPx(),
                            center = Offset(gx, gy),
                        )
                    }
                }
            }

            "bristle" -> {
                // Multi-track oil / acrylic hog-bristle ribbon with parallel filament grooves
                val filaments = 7
                val spread = maxStrokeR * 1.45f
                for (f in 0 until filaments) {
                    val norm = (f.toFloat() / (filaments - 1)) * 2f - 1f // -1..1
                    val offsetY = norm * spread * 0.68f
                    val alpha = (spec.opacity * (0.48f + 0.38f * previewHash01(spec.seed, f * 11 + 3))).coerceIn(0.22f, 0.92f)
                    val width = (maxStrokeR * (0.34f + 0.18f * previewHash01(spec.seed, f * 11 + 5))).coerceAtLeast(1.0.dp.toPx())
                    val p = Path()
                    val endT = 0.90f + 0.10f * previewHash01(spec.seed, f * 11 + 9)
                    for (i in 0..28) {
                        val t = (i / 28f) * endT
                        val x = waveX(t)
                        val y = (waveY(t) + offsetY * (0.78f + 0.22f * sin(t * PI).toFloat())).coerceIn(1.5f, h - 1.5f)
                        if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                    }
                    drawPath(p, baseInk.copy(alpha = alpha), style = Stroke(width, cap = StrokeCap.Round))
                }
                // Subtle specular impasto sheen ridge
                val ridge = Path().apply {
                    moveTo(waveX(0.14f), waveY(0.14f) - spread * 0.18f)
                    for (i in 4..22) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t) - spread * 0.18f)
                    }
                }
                drawPath(ridge, Color.White.copy(alpha = if (isDark) 0.16f else 0.28f), style = Stroke(1.0.dp.toPx(), cap = StrokeCap.Round))
            }

            "dryBrush" -> {
                // Broken streaking bristles that fray into crisp dry gaps toward the right
                val filaments = 8
                val spread = maxStrokeR * 1.45f
                for (f in 0 until filaments) {
                    val norm = (f.toFloat() / (filaments - 1)) * 2f - 1f
                    val offsetY = norm * spread * 0.72f
                    val wPx = (maxStrokeR * (0.24f + 0.16f * previewHash01(spec.seed, f * 7 + 1))).coerceAtLeast(0.85.dp.toPx())
                    for (seg in 0 until 24) {
                        val t0 = seg / 24f
                        val t1 = (seg + 1) / 24f
                        val dryDrop = previewHash01(spec.seed, f * 31 + seg)
                        if (dryDrop < t0 * 0.62f + 0.12f) continue
                        val x0 = waveX(t0)
                        val y0 = (waveY(t0) + offsetY).coerceIn(1.5f, h - 1.5f)
                        val x1 = waveX(t1)
                        val y1 = (waveY(t1) + offsetY).coerceIn(1.5f, h - 1.5f)
                        val a = ((1f - t0 * 0.55f) * spec.opacity * 0.90f).coerceIn(0.16f, 0.95f)
                        drawLine(baseInk.copy(alpha = a), Offset(x0, y0), Offset(x1, y1), wPx, StrokeCap.Round)
                    }
                }
            }

            "fade" -> {
                // Feathered airbrush / soft glaze mist dissolving gently along the S-curve
                val steps = 36
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val fadeEnv = (1f - t * 0.82f).coerceIn(0.08f, 1f)
                    val r = maxStrokeR * (1.35f - t * 0.18f)
                    drawCircle(baseInk.copy(alpha = spec.opacity * fadeEnv * 0.10f), r * 1.45f, Offset(x, y))
                    drawCircle(baseInk.copy(alpha = spec.opacity * fadeEnv * 0.18f), r * 0.95f, Offset(x, y))
                    drawCircle(baseInk.copy(alpha = spec.opacity * fadeEnv * 0.28f), r * 0.52f, Offset(x, y))
                }
                if (spec.grain > 0.18f || spec.scatter > 0.08f) {
                    for (i in 0..42) {
                        val t = previewHash01(spec.seed, i * 3)
                        val fadeEnv = (1f - t * 0.65f).coerceIn(0.15f, 1f)
                        val x = waveX(t)
                        val spread = (previewHash01(spec.seed, i * 3 + 1) - 0.5f) * maxStrokeR * 2.5f
                        val y = (waveY(t) + spread).coerceIn(1.5f, h - 1.5f)
                        drawCircle(baseInk.copy(alpha = 0.45f * fadeEnv), 0.75.dp.toPx(), Offset(x, y))
                    }
                }
            }

            "stipple" -> {
                // Organic multi-droplet splatter constellation along an energetic S-arc
                for (i in 0..44) {
                    val t = previewHash01(spec.seed, i * 4)
                    val x = waveX(t)
                    val spreadY = (previewHash01(spec.seed, i * 4 + 1) - 0.5f) * h * 0.78f
                    val y = (waveY(t) + spreadY).coerceIn(2f, h - 2f)
                    val sizePick = previewHash01(spec.seed, i * 4 + 2)
                    val r = when {
                        sizePick > 0.86f -> 2.3.dp.toPx()
                        sizePick > 0.54f -> 1.35.dp.toPx()
                        else -> 0.72.dp.toPx()
                    }
                    val a = (0.34f + previewHash01(spec.seed, i * 4 + 3) * 0.62f) * spec.opacity
                    drawCircle(baseInk.copy(alpha = a.coerceIn(0.18f, 0.96f)), r, Offset(x, y))
                }
            }

            "smudge" -> {
                // Smooth directional pigment pull fading from rich start to whisper tail
                val steps = 38
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val pull = (1f - t * 0.88f).pow(1.25f)
                    val r = maxStrokeR * (1.15f - t * 0.35f)
                    drawCircle(baseInk.copy(alpha = pull * 0.14f), r * 1.45f, Offset(x, y))
                    drawCircle(baseInk.copy(alpha = pull * 0.28f), r * 0.95f, Offset(x, y))
                    drawCircle(baseInk.copy(alpha = pull * 0.42f), r * 0.52f, Offset(x, y))
                }
                if (spec.grain > 0.35f) {
                    for (i in 0..24) {
                        val t = previewHash01(spec.seed, i * 3) * 0.75f
                        val x = waveX(t)
                        val y = (waveY(t) + (previewHash01(spec.seed, i * 3 + 1) - 0.5f) * maxStrokeR * 1.4f).coerceIn(2f, h - 2f)
                        drawCircle(baseInk.copy(alpha = (1f - t) * 0.42f), 0.75.dp.toPx(), Offset(x, y))
                    }
                }
            }

            "eraser" -> {
                // Micro-checkerboard strip with clean carved eraser wave
                val cell = 4.dp.toPx()
                val cols = (usableW / cell).toInt().coerceAtLeast(1)
                val rows = ((h * 0.68f) / cell).toInt().coerceAtLeast(1)
                val topY = h * 0.16f
                val cLight = if (isDark) Color(0xFF2B3040) else Color(0xFFE5E7EE)
                val cDark = if (isDark) Color(0xFF222634) else Color(0xFFD2D6E2)
                for (r in 0 until rows) {
                    for (c in 0 until cols) {
                        drawRect(
                            color = if ((r + c) % 2 == 0) cLight else cDark,
                            topLeft = Offset(padX + c * cell, topY + r * cell),
                            size = Size(cell, cell),
                        )
                    }
                }
                val eraseCol = if (isDark) Color(0xFF191C24) else Color(0xFFFFFFFF)
                val wave = Path().apply {
                    moveTo(waveX(0.05f), waveY(0.05f))
                    for (i in 2..28) {
                        val t = i / 28f
                        lineTo(waveX(t), waveY(t))
                    }
                }
                if (spec.hardness < 0.6f) {
                    drawPath(wave, eraseCol.copy(alpha = 0.45f), style = Stroke(maxStrokeR * 1.95f, cap = StrokeCap.Round))
                }
                drawPath(wave, eraseCol.copy(alpha = spec.opacity.coerceIn(0.45f, 0.98f)), style = Stroke(maxStrokeR * 1.25f, cap = StrokeCap.Round))
            }

            else -> {
                // "sCurve": Authentic pencil / technical fineliner / ballpoint
                val steps = 54
                val isPaperTooth = spec.grain > 0.30f
                val bgCut = if (isDark) Color(0xFF191C24) else Color(0xFFFCFCFD)
                for (i in 0..steps) {
                    val t = i.toFloat() / steps
                    val x = waveX(t)
                    val y = waveY(t)
                    val endEnv = 1f - spec.taper * 0.72f * (abs(t - 0.5f) * 2f).pow(1.6f)
                    val r = (maxStrokeR * endEnv).coerceAtLeast(0.60.dp.toPx())
                    if (spec.hardness < 0.78f) {
                        val haloAlpha = (spec.opacity * (1f - spec.hardness) * 0.24f).coerceIn(0.04f, 0.26f)
                        drawCircle(baseInk.copy(alpha = haloAlpha), r * 1.42f, Offset(x, y))
                    }
                    val coreAlpha = if (isPaperTooth) {
                        (spec.opacity * (0.44f + 0.32f * previewHash01(spec.seed, i * 2))).coerceIn(0.18f, 0.88f)
                    } else {
                        (spec.opacity * 0.88f).coerceIn(0.24f, 0.98f)
                    }
                    drawCircle(baseInk.copy(alpha = coreAlpha), r, Offset(x, y))
                }
                // Paper tooth texture & crystalline graphite edge grains
                if (isPaperTooth) {
                    val speckCount = (28 + (spec.grain * 42).toInt()).coerceAtMost(70)
                    for (i in 0 until speckCount) {
                        val t = previewHash01(spec.seed, i * 5 + 11)
                        val x = waveX(t)
                        val spread = (previewHash01(spec.seed, i * 5 + 12) - 0.5f) * maxStrokeR * 2.15f
                        val y = (waveY(t) + spread).coerceIn(1.5f, h - 1.5f)
                        val isVoid = i % 3 == 0
                        val dotR = (0.55f + previewHash01(spec.seed, i * 5 + 13) * 0.85f).dp.toPx()
                        drawCircle(
                            color = if (isVoid) bgCut.copy(alpha = spec.grain * 0.52f) else baseInk.copy(alpha = spec.opacity * 0.48f),
                            radius = dotR,
                            center = Offset(x, y),
                        )
                    }
                }
            }
        }
    }
}

// ---------- 2. Brush Studio Modal (Clean 3-Tab Layout: Stroke | Shape & Grain | Paint & Stylus) ----------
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
    onSaveCustomPreset: (String, BrushTuningState) -> Unit = { _, _ -> },
) {
    val b = state.activeBrush
    val meta = StudioCatalog.getBrush(b.brushId)
    val activePresetLabel = StudioCatalog.getPreset(state.activeVariantId)?.takeIf { it.parentBrushId == b.brushId }?.label
    var studioTab by remember { mutableIntStateOf(0) } // 0=Stroke, 1=Shape & Grain, 2=Paint & Stylus
    var showPinInput by remember { mutableStateOf(false) }
    var pinName by remember(b.brushId) { mutableStateOf("${activePresetLabel ?: meta.label} ${b.size.roundToInt()}px") }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 408.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(0.74f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StudioModalHeader(
                title = "Brush Studio",
                subtitle = activePresetLabel ?: meta.label,
                palette = palette,
                onClose = onClose,
            )

            // Pinned Live Brush Test Pad
            BrushStudioTestPad(tuning = b, colorArgb = state.colorArgb, palette = palette)

            // Clean 3-Tab Segmented Selector (Stroke | Shape & Grain | Paint & Stylus)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.surfaceMuted)
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                listOf("Stroke", "Shape & Grain", "Paint & Stylus").forEachIndexed { idx, label ->
                    val sel = studioTab == idx
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (sel) palette.panelStrong else Color.Transparent)
                            .clickable { studioTab = idx }
                            .padding(vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 11.sp,
                            fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                            color = if (sel) palette.accent else palette.textSecondary,
                            maxLines = 1,
                        )
                    }
                }
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                when (studioTab) {
                    0 -> {
                        // TAB 0: STROKE (Quick Size, Feel, Core Sliders, Stroke Style, Pin Favorite)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            StudioPresets.QUICK_SIZES.forEach { sz ->
                                StudioChip(
                                    label = "${sz.roundToInt()} px",
                                    selected = abs(b.size - sz) < 1.5f,
                                    palette = palette,
                                    onClick = { onUpdateBrush(b.copy(size = sz)) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        LabeledSlider(
                            "Size",
                            "${b.size.roundToInt()} px",
                            perceptualSizeToSlider(b.size),
                            0f..1f,
                            palette,
                            { onUpdateBrush(b.copy(size = perceptualSliderToSize(it))) },
                        )
                        LabeledSlider("Opacity", "${(b.opacity * 100).roundToInt()}%", b.opacity, 0.05f..1f, palette, {
                            onUpdateBrush(b.copy(opacity = it))
                        })
                        LabeledSlider("Flow", "${(b.flow * 100).roundToInt()}%", b.flow, 0.05f..1f, palette, {
                            onUpdateBrush(b.copy(flow = it))
                        })
                        LabeledSlider("Hardness", "${(b.hardness * 100).roundToInt()}%", b.hardness, 0.02f..1f, palette, {
                            onUpdateBrush(b.copy(hardness = it))
                        })
                        LabeledSlider("Spacing", "${(b.spacing * 100).roundToInt()}%", b.spacing, 0.04f..1.2f, palette, {
                            onUpdateBrush(b.copy(spacing = it))
                        })
                        LabeledSlider("Taper", "${(b.taper * 100).roundToInt()}%", b.taper, 0f..1f, palette, {
                            onUpdateBrush(b.copy(taper = it))
                        })

                        Text("Stroke Style", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf("Solid" to 0, "Dash" to 1, "Dot" to 2, "Dash·Dot" to 3).forEach { (label, styleId) ->
                                StudioChip(
                                    label = label,
                                    selected = b.dashStyle == styleId,
                                    palette = palette,
                                    onClick = { onUpdateBrush(b.copy(dashStyle = styleId)) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        // Compact Pin Favorite Preset
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Saved Presets (${state.customBrushPresets.size})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textSecondary,
                            )
                            StudioChip(
                                label = if (showPinInput) "Cancel" else "+ Save Preset",
                                selected = showPinInput,
                                palette = palette,
                                onClick = {
                                    if (!showPinInput) pinName = "${activePresetLabel ?: meta.label} ${b.size.roundToInt()}px"
                                    showPinInput = !showPinInput
                                },
                            )
                        }
                        if (showPinInput) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                    .padding(horizontal = 8.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                BasicTextField(
                                    value = pinName,
                                    onValueChange = { pinName = it.take(28) },
                                    singleLine = true,
                                    textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp),
                                    modifier = Modifier.weight(1f),
                                )
                                StudioChip(
                                    label = "Save",
                                    selected = true,
                                    palette = palette,
                                    onClick = {
                                        val clean = pinName.trim().ifBlank { "${activePresetLabel ?: meta.label} ${b.size.roundToInt()}px" }
                                        onSaveCustomPreset(clean, b)
                                        showPinInput = false
                                    },
                                )
                            }
                        }
                        if (state.customBrushPresets.isNotEmpty()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                state.customBrushPresets.forEach { (presetLabel, presetTuning) ->
                                    val isMatch = presetTuning.brushId == b.brushId &&
                                        abs(presetTuning.size - b.size) < 1f &&
                                        abs(presetTuning.opacity - b.opacity) < 0.02f
                                    StudioChip(
                                        label = "★ $presetLabel",
                                        selected = isMatch,
                                        palette = palette,
                                        onClick = { onUpdateBrush(presetTuning) },
                                    )
                                }
                            }
                        }
                    }

                    1 -> {
                        // TAB 1: SHAPE & GRAIN
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            StudioChip(
                                label = "Tip & Grain Editor",
                                selected = state.customTipActive || state.customGrainActive,
                                palette = palette,
                                onClick = onOpenTipGrain,
                                modifier = Modifier.weight(1f),
                            )
                            StudioChip(
                                label = "Dock / .ABR",
                                selected = false,
                                palette = palette,
                                onClick = onOpenBrushFamily,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        LabeledSlider("Roundness", "${(b.roundness * 100).roundToInt()}%", b.roundness, 0.12f..1f, palette, {
                            onUpdateBrush(b.copy(roundness = it))
                        })
                        LabeledSlider("Nib Angle", "${b.angleDeg.roundToInt()}°", b.angleDeg, -90f..90f, palette, {
                            onUpdateBrush(b.copy(angleDeg = it))
                        })
                        LabeledSlider("Paper Grain", "${(b.grainAmount * 100).roundToInt()}%", b.grainAmount, 0f..1f, palette, {
                            onUpdateBrush(b.copy(grainAmount = it))
                        })
                        LabeledSlider("Scatter", "${(b.scatter * 100).roundToInt()}%", b.scatter, 0f..1f, palette, {
                            onUpdateBrush(b.copy(scatter = it))
                        })
                        LabeledSlider("Size Jitter", "${(b.sizeJitter * 100).roundToInt()}%", b.sizeJitter, 0f..1f, palette, {
                            onUpdateBrush(b.copy(sizeJitter = it))
                        })
                        LabeledSlider("Opacity Jitter", "${(b.opacityJitter * 100).roundToInt()}%", b.opacityJitter, 0f..1f, palette, {
                            onUpdateBrush(b.copy(opacityJitter = it))
                        })
                        LabeledSlider("Angle Jitter", "${(b.angleJitter * 100).roundToInt()}%", b.angleJitter, 0f..1f, palette, {
                            onUpdateBrush(b.copy(angleJitter = it))
                        })
                        LabeledSlider("Color Jitter", "${(b.hueJitter * 100).roundToInt()}%", b.hueJitter, 0f..1f, palette, {
                            onUpdateBrush(b.copy(hueJitter = it))
                        })
                    }

                    else -> {
                        // TAB 2: PAINT & STYLUS
                        LabeledSlider("Paint Load", "${(b.paintLoad * 100).roundToInt()}%", b.paintLoad, 0.15f..1f, palette, {
                            onUpdateBrush(b.copy(paintLoad = it))
                        })
                        LabeledSlider("Wet Mix", "${(b.wetMix * 100).roundToInt()}%", b.wetMix, 0f..1f, palette, {
                            onUpdateBrush(b.copy(wetMix = it))
                        })

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.surfaceMuted)
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Kubelka-Munk Pigment Mix", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("Physical yellow + blue → green mixing", fontSize = 10.sp, color = palette.textSecondary)
                            }
                            Switch(
                                checked = b.kmMix,
                                onCheckedChange = { onUpdateBrush(b.copy(kmMix = it)) },
                                colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = palette.accent),
                            )
                        }

                        // Watercolor Pigment Granulation & Wet-Edge Bleeding Halo Physics
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "Watercolor & Wet-Edge Physics",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.textPrimary,
                                    )
                                    Text(
                                        "Mineral granulation settling & feathered halo bleed",
                                        fontSize = 10.sp,
                                        color = palette.textSecondary,
                                    )
                                }
                                // Live mini halo indicator reflecting wetEdgeBleedRadius
                                Canvas(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(CircleShape)
                                        .background(if (palette.isDark) Color(0xFF151820) else Color(0xFFFDFCFA))
                                        .border(1.dp, palette.border, CircleShape),
                                ) {
                                    val c = Offset(size.width * 0.5f, size.height * 0.5f)
                                    val ink = Color(state.colorArgb)
                                    val coreR = size.minDimension * 0.22f
                                    val haloR = coreR * (1.15f + b.wetEdgeBleedRadius * 1.15f)
                                    if (b.wetEdgeBleedRadius > 0.04f) {
                                        drawCircle(
                                            color = ink.copy(alpha = (0.14f + b.wetEdgeBleedRadius * 0.16f).coerceIn(0.08f, 0.30f)),
                                            radius = haloR,
                                            center = c,
                                        )
                                    }
                                    drawCircle(
                                        color = ink.copy(alpha = 0.86f),
                                        radius = coreR,
                                        center = c,
                                    )
                                }
                            }

                            LabeledSlider(
                                label = "Pigment Granulation",
                                valueText = "${(b.granulationDensity * 100f).roundToInt()}%",
                                value = b.granulationDensity,
                                range = 0f..1f,
                                palette = palette,
                                onValueChange = { onUpdateBrush(b.copy(granulationDensity = it)) },
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                listOf("Smooth" to 0.15f, "Mineral" to 0.50f, "Heavy" to 0.88f).forEach { (label, v) ->
                                    StudioChip(
                                        label = label,
                                        selected = abs(b.granulationDensity - v) < 0.10f,
                                        palette = palette,
                                        onClick = { onUpdateBrush(b.copy(granulationDensity = v)) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }

                            LabeledSlider(
                                label = "Wet-Edge Bleed Radius",
                                valueText = "${(b.wetEdgeBleedRadius * 100f).roundToInt()}%",
                                value = b.wetEdgeBleedRadius,
                                range = 0f..1f,
                                palette = palette,
                                onValueChange = { onUpdateBrush(b.copy(wetEdgeBleedRadius = it)) },
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                listOf("Crisp" to 0.14f, "Soft Halo" to 0.50f, "Wide Bloom" to 0.88f).forEach { (label, v) ->
                                    StudioChip(
                                        label = label,
                                        selected = abs(b.wetEdgeBleedRadius - v) < 0.10f,
                                        palette = palette,
                                        onClick = { onUpdateBrush(b.copy(wetEdgeBleedRadius = v)) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        if (profile.showSmoothing) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Stabilizer & Curve", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                                StudioChip(label = "Smooth Curve", selected = false, palette = palette, onClick = onOpenSmoothingCurve)
                            }
                            LabeledSlider("Stabilizer", "${(state.snapshot.stabilizer * 100).roundToInt()}%", state.snapshot.stabilizer, 0f..0.95f, palette, onSetStabilizer)
                        }

                        if (profile.showSPenControls) {
                            Text("S Pen Pressure Curve", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                listOf("Soft" to 0.65f, "Linear" to 1.0f, "Firm" to 1.45f, "Heavy" to 1.9f).forEach { (label, g) ->
                                    StudioChip(
                                        label = label,
                                        selected = abs(state.snapshot.pressureGamma - g) < 0.08f,
                                        palette = palette,
                                        onClick = { onSetPressureGamma(g) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                            LabeledSlider("Gamma", String.format("%.2f", state.snapshot.pressureGamma), state.snapshot.pressureGamma, 0.45f..2.2f, palette, onSetPressureGamma)
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StudioChip(label = "Reset Brush", selected = false, palette = palette, onClick = onResetDefaults, modifier = Modifier.weight(1f))
                StudioChip(label = "Done", selected = true, palette = palette, onClick = onClose, modifier = Modifier.weight(1f))
            }
        }
    }
}

// ---------- 3. Compact Floating Live On-Canvas Adjustments Bar (HSB, Interactive Curves, Gaussian Blur, All Filters) ----------
@Composable
fun EffectsSheet(
    palette: StudioPalette,
    onApplyEffect: (kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int) -> Unit,
    onClose: () -> Unit,
    onBeginLivePreview: () -> Unit = {},
    onPreviewHsb: (hueDeg: Float, satDelta: Float, lightDelta: Float) -> Unit = { _, _, _ -> },
    onPreviewCurves: (shadowY: Float, midY: Float, highlightY: Float) -> Unit = { _, _, _ -> },
    onPreviewEffect: (kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int) -> Unit = { _, _, _, _, _, _ -> },
    onSetCompareOriginal: (Boolean) -> Unit = {},
    onCommitLivePreview: (String) -> Unit = {},
    onCancelLivePreview: () -> Unit = {},
) {
    // Mode tabs: "hsb" | "curves" | "blur" | "filters"
    var activeMode by remember { mutableStateOf("hsb") }
    var compareOriginal by remember { mutableStateOf(false) }
    var committed by remember { mutableStateOf(false) }

    // Live HSB state
    var hueDeg by remember { mutableFloatStateOf(0f) }
    var satDelta by remember { mutableFloatStateOf(0f) }
    var lightDelta by remember { mutableFloatStateOf(0f) }

    // Live Interactive 3-Node Curves state (x = 0.25, 0.50, 0.75)
    var curveShadowY by remember { mutableFloatStateOf(0.25f) }
    var curveMidY by remember { mutableFloatStateOf(0.50f) }
    var curveHighY by remember { mutableFloatStateOf(0.75f) }
    var activeCurveNode by remember { mutableStateOf<Int?>(null) }

    // Live Gaussian Blur radius state
    var blurRadius by remember { mutableFloatStateOf(0f) }

    // Native filter catalog state (for "filters" tab)
    var selectedEffect by remember { mutableStateOf(StudioCatalog.EFFECTS.first()) }
    var p0 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p0Default) }
    var p1 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p1Default) }
    var p2 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p2Default) }
    var p3 by remember(selectedEffect.kind) { mutableFloatStateOf(selectedEffect.p3Default) }
    var presetId by remember { mutableIntStateOf(0) }

    // Start non-destructive C++20 live preview session on mount; restore untouched tiles on cancel/dispose
    DisposableEffect(Unit) {
        onBeginLivePreview()
        onDispose {
            if (!committed) {
                onCancelLivePreview()
            }
        }
    }

    fun dispatchCurrentPreview() {
        if (compareOriginal) {
            compareOriginal = false
            onSetCompareOriginal(false)
        }
        when (activeMode) {
            "hsb" -> onPreviewHsb(hueDeg, satDelta, lightDelta)
            "curves" -> onPreviewCurves(curveShadowY, curveMidY, curveHighY)
            "blur" -> onPreviewEffect(NativeEngineBridge.EFFECT_GAUSSIAN_BLUR, blurRadius, 0f, 0f, 0f, 0)
            else -> onPreviewEffect(selectedEffect.kind, p0, p1, p2, p3, presetId)
        }
    }

    fun resetCurrentMode() {
        compareOriginal = false
        onSetCompareOriginal(false)
        when (activeMode) {
            "hsb" -> {
                hueDeg = 0f; satDelta = 0f; lightDelta = 0f
                onPreviewHsb(0f, 0f, 0f)
            }
            "curves" -> {
                curveShadowY = 0.25f; curveMidY = 0.50f; curveHighY = 0.75f
                onPreviewCurves(0.25f, 0.50f, 0.75f)
            }
            "blur" -> {
                blurRadius = 0f
                onPreviewEffect(NativeEngineBridge.EFFECT_GAUSSIAN_BLUR, 0f, 0f, 0f, 0f, 0)
            }
            else -> {
                p0 = selectedEffect.p0Default
                p1 = selectedEffect.p1Default
                p2 = selectedEffect.p2Default
                p3 = selectedEffect.p3Default
                presetId = 0
                onPreviewEffect(selectedEffect.kind, p0, p1, p2, p3, presetId)
            }
        }
    }

    // Trigger immediate live preview when switching to a filter in Filters tab
    LaunchedEffect(activeMode, selectedEffect.kind, presetId) {
        if (activeMode == "filters") {
            onPreviewEffect(selectedEffect.kind, p0, p1, p2, p3, presetId)
        }
    }

    val activeTitle = when (activeMode) {
        "hsb" -> "HSB"
        "curves" -> "Tone Curves"
        "blur" -> "Gaussian Blur"
        else -> selectedEffect.label
    }

    // Non-blocking bottom-floating translucent studio bar — keeps the entire canvas crystal clear!
    Box(
        modifier = Modifier
            .fillMaxSize()
            .navigationBarsPadding()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 460.dp)
                .fillMaxWidth()
                .shadow(18.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong.copy(alpha = 0.94f))
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // Compact Top Header: Title + Before/After Compare + Reset + Cancel + Apply
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        activeTitle,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                    )
                    // Instant Before / After Compare Toggle
                    Text(
                        if (compareOriginal) "Original" else "Before",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (compareOriginal) Color.White else palette.textSecondary,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (compareOriginal) Color(0xFF0EA5E9) else palette.surfaceMuted)
                            .border(1.dp, if (compareOriginal) Color(0xFF0EA5E9) else palette.border, RoundedCornerShape(8.dp))
                            .clickable {
                                compareOriginal = !compareOriginal
                                onSetCompareOriginal(compareOriginal)
                            }
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                    Text(
                        "Reset",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.textSecondary,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(palette.surfaceMuted)
                            .clickable { resetCurrentMode() }
                            .padding(horizontal = 7.dp, vertical = 4.dp),
                    )
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Cancel",
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.textSecondary,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .clickable {
                                committed = false
                                onCancelLivePreview()
                                onClose()
                            }
                            .padding(horizontal = 9.dp, vertical = 5.dp),
                    )
                    Text(
                        "Apply",
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.accent)
                            .clickable {
                                committed = true
                                dispatchCurrentPreview()
                                onCommitLivePreview(activeTitle)
                            }
                            .padding(horizontal = 11.dp, vertical = 5.dp),
                    )
                }
            }

            // Mode Tabs: HSB | Curves | Blur | Filters
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.surfaceMuted)
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                listOf(
                    "hsb" to "HSB",
                    "curves" to "Curves",
                    "blur" to "Gaussian Blur",
                    "filters" to "Filters",
                ).forEach { (key, title) ->
                    val sel = activeMode == key
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable {
                                activeMode = key
                                if (compareOriginal) {
                                    compareOriginal = false
                                    onSetCompareOriginal(false)
                                }
                                if (key == "hsb") onPreviewHsb(hueDeg, satDelta, lightDelta)
                                else if (key == "curves") onPreviewCurves(curveShadowY, curveMidY, curveHighY)
                                else if (key == "blur") onPreviewEffect(NativeEngineBridge.EFFECT_GAUSSIAN_BLUR, blurRadius, 0f, 0f, 0f, 0)
                                else onPreviewEffect(selectedEffect.kind, p0, p1, p2, p3, presetId)
                            }
                            .padding(vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            title,
                            fontSize = 11.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }

            // Active Adjustment Controls (compact height so canvas remains wide open!)
            when (activeMode) {
                "hsb" -> {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        LabeledSlider(
                            label = "Hue",
                            valueText = "${hueDeg.roundToInt()}°",
                            value = hueDeg,
                            range = -180f..180f,
                            palette = palette,
                            onValueChange = { v ->
                                hueDeg = v
                                dispatchCurrentPreview()
                            },
                        )
                        LabeledSlider(
                            label = "Saturation",
                            valueText = "${(satDelta * 100f).roundToInt()}%",
                            value = satDelta,
                            range = -1f..1f,
                            palette = palette,
                            onValueChange = { v ->
                                satDelta = v
                                dispatchCurrentPreview()
                            },
                        )
                        LabeledSlider(
                            label = "Brightness",
                            valueText = "${(lightDelta * 100f).roundToInt()}%",
                            value = lightDelta,
                            range = -1f..1f,
                            palette = palette,
                            onValueChange = { v ->
                                lightDelta = v
                                dispatchCurrentPreview()
                            },
                        )
                    }
                }

                "curves" -> {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        // Interactive 3-Node Draggable Tone Curve Graph
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(116.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (palette.isDark) Color(0xFF14151B) else Color(0xFFF6F6F9))
                                .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                .pointerInput(curveShadowY, curveMidY, curveHighY) {
                                    detectDragGestures(
                                        onDragStart = { pos ->
                                            val w = size.width.toFloat().coerceAtLeast(1f)
                                            val h = size.height.toFloat().coerceAtLeast(1f)
                                            val dS = hypot(pos.x - 0.25f * w, pos.y - (1f - curveShadowY) * h)
                                            val dM = hypot(pos.x - 0.50f * w, pos.y - (1f - curveMidY) * h)
                                            val dH = hypot(pos.x - 0.75f * w, pos.y - (1f - curveHighY) * h)
                                            activeCurveNode = when {
                                                dS <= dM && dS <= dH -> 0
                                                dM <= dH -> 1
                                                else -> 2
                                            }
                                        },
                                        onDragEnd = { activeCurveNode = null },
                                        onDragCancel = { activeCurveNode = null },
                                        onDrag = { change, _ ->
                                            change.consume()
                                            val h = size.height.toFloat().coerceAtLeast(1f)
                                            val ny = (1f - change.position.y / h).coerceIn(0.02f, 0.98f)
                                            when (activeCurveNode) {
                                                0 -> curveShadowY = ny
                                                1 -> curveMidY = ny
                                                2 -> curveHighY = ny
                                            }
                                            dispatchCurrentPreview()
                                        },
                                    )
                                },
                        ) {
                            Canvas(modifier = Modifier.fillMaxSize().padding(10.dp)) {
                                val w = size.width
                                val h = size.height
                                for (i in 1..3) {
                                    val f = i / 4f
                                    drawLine(palette.border.copy(alpha = 0.6f), Offset(w * f, 0f), Offset(w * f, h), 1.dp.toPx())
                                    drawLine(palette.border.copy(alpha = 0.6f), Offset(0f, h * f), Offset(w, h * f), 1.dp.toPx())
                                }
                                drawLine(
                                    color = palette.sliderTrack,
                                    start = Offset(0f, h),
                                    end = Offset(w, 0f),
                                    strokeWidth = 1.dp.toPx(),
                                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 5f)),
                                )
                                val pts = listOf(
                                    Offset(0f, h),
                                    Offset(0.25f * w, (1f - curveShadowY) * h),
                                    Offset(0.50f * w, (1f - curveMidY) * h),
                                    Offset(0.75f * w, (1f - curveHighY) * h),
                                    Offset(w, 0f),
                                )
                                val path = Path().apply {
                                    moveTo(pts[0].x, pts[0].y)
                                    for (i in 0 until pts.lastIndex) {
                                        val pPrev = pts[(i - 1).coerceAtLeast(0)]
                                        val pCurr = pts[i]
                                        val pNext = pts[i + 1]
                                        val pNext2 = pts[(i + 2).coerceAtMost(pts.lastIndex)]
                                        val cp1x = pCurr.x + (pNext.x - pPrev.x) / 6f
                                        val cp1y = (pCurr.y + (pNext.y - pPrev.y) / 6f).coerceIn(0f, h)
                                        val cp2x = pNext.x - (pNext2.x - pCurr.x) / 6f
                                        val cp2y = (pNext.y - (pNext2.y - pCurr.y) / 6f).coerceIn(0f, h)
                                        cubicTo(cp1x, cp1y, cp2x, cp2y, pNext.x, pNext.y)
                                    }
                                }
                                drawPath(path, palette.accent, style = Stroke(width = 2.6.dp.toPx(), cap = StrokeCap.Round))
                                listOf(pts[1], pts[2], pts[3]).forEachIndexed { idx, pt ->
                                    if (activeCurveNode == idx) {
                                        drawCircle(palette.accent.copy(alpha = 0.24f), 13.dp.toPx(), pt)
                                    }
                                    drawCircle(Color.White, 7.5.dp.toPx(), pt)
                                    drawCircle(palette.accent, 4.8.dp.toPx(), pt)
                                }
                            }
                            Text(
                                "Shadows · Midtones · Highlights",
                                fontSize = 9.sp,
                                color = palette.textSecondary.copy(alpha = 0.78f),
                                modifier = Modifier.align(Alignment.TopStart).padding(start = 8.dp, top = 4.dp),
                            )
                        }
                        // 1-Tap Tone Curve Presets
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            listOf(
                                Triple("Linear", floatArrayOf(0.25f, 0.50f, 0.75f), 0),
                                Triple("S-Curve", floatArrayOf(0.16f, 0.50f, 0.84f), 1),
                                Triple("Lift", floatArrayOf(0.38f, 0.62f, 0.85f), 2),
                                Triple("Matte", floatArrayOf(0.29f, 0.50f, 0.70f), 3),
                                Triple("Punch", floatArrayOf(0.14f, 0.44f, 0.78f), 4),
                            ).forEach { (name, vals, _) ->
                                StudioChip(
                                    label = name,
                                    selected = kotlin.math.abs(curveShadowY - vals[0]) < 0.02f &&
                                        kotlin.math.abs(curveMidY - vals[1]) < 0.02f &&
                                        kotlin.math.abs(curveHighY - vals[2]) < 0.02f,
                                    palette = palette,
                                    onClick = {
                                        curveShadowY = vals[0]
                                        curveMidY = vals[1]
                                        curveHighY = vals[2]
                                        dispatchCurrentPreview()
                                    },
                                )
                            }
                        }
                    }
                }

                "blur" -> {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        LabeledSlider(
                            label = "Blur Radius",
                            valueText = "${String.format("%.1f", blurRadius)} px",
                            value = blurRadius,
                            range = 0f..28f,
                            palette = palette,
                            onValueChange = { v ->
                                blurRadius = v
                                dispatchCurrentPreview()
                            },
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(0f to "Off", 3f to "Soft 3px", 8f to "Dream 8px", 16f to "Bokeh 16px").forEach { (rad, lbl) ->
                                StudioChip(
                                    label = lbl,
                                    selected = kotlin.math.abs(blurRadius - rad) < 0.5f,
                                    palette = palette,
                                    onClick = {
                                        blurRadius = rad
                                        dispatchCurrentPreview()
                                    },
                                )
                            }
                        }
                    }
                }

                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            StudioCatalog.EFFECTS.forEach { fx ->
                                val sel = fx.kind == selectedEffect.kind
                                StudioChip(
                                    label = fx.label,
                                    selected = sel,
                                    palette = palette,
                                    onClick = { selectedEffect = fx },
                                )
                            }
                        }

                        if (selectedEffect.usesGradientPreset) {
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                StudioCatalog.GRADIENT_PRESETS.forEach { gp ->
                                    val sel = gp.id == presetId
                                    Column(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .border(1.5.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(10.dp))
                                            .clickable {
                                                presetId = gp.id
                                                dispatchCurrentPreview()
                                            }
                                            .padding(5.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                    ) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(1.dp)) {
                                            gp.stops.forEach { c ->
                                                Box(Modifier.size(width = 12.dp, height = 9.dp).background(Color(c)))
                                            }
                                        }
                                        Text(gp.label, fontSize = 9.sp, color = palette.textPrimary, modifier = Modifier.padding(top = 2.dp))
                                    }
                                }
                            }
                        }

                        if (selectedEffect.hasP0) {
                            LabeledSlider(
                                label = selectedEffect.p0Label,
                                valueText = String.format("%.2f", p0),
                                value = p0,
                                range = selectedEffect.p0Min..selectedEffect.p0Max,
                                palette = palette,
                                onValueChange = { p0 = it; dispatchCurrentPreview() },
                            )
                        }
                        if (selectedEffect.hasP1) {
                            LabeledSlider(
                                label = selectedEffect.p1Label,
                                valueText = String.format("%.2f", p1),
                                value = p1,
                                range = selectedEffect.p1Min..selectedEffect.p1Max,
                                palette = palette,
                                onValueChange = { p1 = it; dispatchCurrentPreview() },
                            )
                        }
                        if (selectedEffect.hasP2) {
                            LabeledSlider(
                                label = selectedEffect.p2Label,
                                valueText = String.format("%.2f", p2),
                                value = p2,
                                range = selectedEffect.p2Min..selectedEffect.p2Max,
                                palette = palette,
                                onValueChange = { p2 = it; dispatchCurrentPreview() },
                            )
                        }
                        if (selectedEffect.hasP3) {
                            LabeledSlider(
                                label = selectedEffect.p3Label,
                                valueText = String.format("%.0f°", p3),
                                value = p3,
                                range = selectedEffect.p3Min..selectedEffect.p3Max,
                                palette = palette,
                                onValueChange = { p3 = it; dispatchCurrentPreview() },
                            )
                        }
                    }
                }
            }
        }
    }
}

// ---------- 4. Guides & Ruler 3-Tab Bottom Sheet (matches 120927 / 120932 / 120938) ----------
@Composable
fun GuidesModal(
    state: StudioUiState,
    palette: StudioPalette,
    onSetSymmetry: (Int) -> Unit,
    onSetPerspective: (Int, Float) -> Unit,
    onToggleRulers: () -> Unit,
    onClose: () -> Unit,
    onToggleQuickShape: () -> Unit = {},
    onToggleMirrorCanvas: () -> Unit = {},
    onSetProportionGrid: (ProportionGridMode) -> Unit = {},
    onResetVPs: () -> Unit = {},
    onToggleDraftingSnap: () -> Unit = {},
    onToggleScaleBar: () -> Unit = {},
) {
    var activeTab by remember { mutableStateOf("guides") } // "guides" | "symmetry" | "ruler"
    val snapEnabled = state.precisionDrafting.snapEnabled
    val scaleBarOn = state.precisionDrafting.mode != PrecisionDraftingMode.OFF

    val sheetShape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)
    val softActiveBg = if (palette.isDark) Color(0xFF33201B) else Color(0xFFFCEEE9)
    val softActiveBorder = if (palette.isDark) palette.accent.copy(alpha = 0.65f) else Color(0xFFF29F85)
    val cardBg = if (palette.isDark) palette.surfaceMuted else Color(0xFFF9FAFB)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x30000000))
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
                onClick = onClose,
            ),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 500.dp)
                .shadow(24.dp, sheetShape)
                .clip(sheetShape)
                .background(palette.panelStrong)
                .border(1.dp, palette.border, sheetShape)
                .navigationBarsPadding()
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() },
                    onClick = {},
                )
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Grab handle
            Box(
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .width(42.dp)
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(palette.textSecondary.copy(alpha = 0.28f)),
            )

            // Header: Compass + Guides & Ruler | Close ×
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CompassGlyph(palette.accent, Modifier.size(19.dp))
                    Text("Guides & Ruler", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                }
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    CloseGlyph(palette.textSecondary, Modifier.size(15.dp))
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(0.8.dp)
                    .background(palette.border.copy(alpha = 0.65f)),
            )

            // 3-Segment Pill Tab Bar: Guides | Symmetry | Ruler
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("guides" to "Guides", "symmetry" to "Symmetry", "ruler" to "Ruler").forEach { (id, label) ->
                    val sel = activeTab == id
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable { activeTab = id }
                            .padding(vertical = 10.dp, horizontal = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val fg = if (sel) Color.White else palette.textPrimary
                        when (id) {
                            "guides" -> CompassGlyph(fg, Modifier.size(15.dp))
                            "symmetry" -> SymmetryGlyph(fg, Modifier.size(15.dp))
                            else -> RadialActionGlyph("ruler", fg)
                        }
                        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = fg, maxLines = 1)
                    }
                }
            }

            when (activeTab) {
                "guides" -> {
                    val perspOptions = listOf(
                        NativeEngineBridge.PERSPECTIVE_OFF to "Off",
                        NativeEngineBridge.PERSPECTIVE_1PT to "1-Pt",
                        NativeEngineBridge.PERSPECTIVE_2PT to "2-Pt",
                        NativeEngineBridge.PERSPECTIVE_3PT to "3-Pt",
                        NativeEngineBridge.PERSPECTIVE_ISOMETRIC to "Iso",
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Perspective", fontSize = 13.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        if (state.perspectiveMode != NativeEngineBridge.PERSPECTIVE_OFF) {
                            Text(
                                "Reset VPs",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.accent,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable(onClick = onResetVPs)
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }

                    // 5-Segment Perspective Bar: Off | 1-Pt | 2-Pt | 3-Pt | Iso
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        perspOptions.forEach { (modeId, label) ->
                            val sel = state.perspectiveMode == modeId
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (sel) palette.accent else Color.Transparent)
                                    .clickable { onSetPerspective(modeId, state.perspectiveHorizonY) }
                                    .padding(vertical = 10.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    label,
                                    fontSize = 12.5.sp,
                                    fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (sel) Color.White else palette.textPrimary,
                                    maxLines = 1,
                                )
                            }
                        }
                    }

                    // Contextual Snap Lines / Move VPs bar when perspective is active
                    if (state.perspectiveMode != NativeEngineBridge.PERSPECTIVE_OFF) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(if (snapEnabled) softActiveBg else cardBg)
                                    .border(1.dp, if (snapEnabled) softActiveBorder else palette.border, RoundedCornerShape(14.dp))
                                    .clickable(onClick = onToggleDraftingSnap)
                                    .padding(vertical = 11.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    "Snap Lines",
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (snapEnabled) palette.accent else palette.textPrimary,
                                )
                            }
                            if (state.perspectiveMode in 1..3) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(cardBg)
                                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                        .clickable(onClick = onClose)
                                        .padding(vertical = 11.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        "Move VPs",
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = palette.textPrimary,
                                    )
                                }
                            }
                        }
                    }

                    // Grid & QuickShape 2-Col Toggle Cards
                    val gridOn = state.proportionGrid != ProportionGridMode.OFF
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        GuidesToggleCard(
                            label = "Grid",
                            active = gridOn,
                            palette = palette,
                            softActiveBg = softActiveBg,
                            softActiveBorder = softActiveBorder,
                            cardBg = cardBg,
                            modifier = Modifier.weight(1f),
                            onClick = {
                                onSetProportionGrid(if (gridOn) ProportionGridMode.OFF else ProportionGridMode.GRID)
                            },
                            icon = { GridGlyph(palette.accent) },
                        )
                        GuidesToggleCard(
                            label = "QuickShape",
                            active = state.quickShapeEnabled,
                            palette = palette,
                            softActiveBg = softActiveBg,
                            softActiveBorder = softActiveBorder,
                            cardBg = cardBg,
                            modifier = Modifier.weight(1f),
                            onClick = onToggleQuickShape,
                            icon = { RadialActionGlyph("shapes", palette.accent) },
                        )
                    }

                    // Full-Width Mirror Canvas Toggle Card
                    GuidesToggleCard(
                        label = "Mirror Canvas",
                        active = state.viewFlipX,
                        palette = palette,
                        softActiveBg = softActiveBg,
                        softActiveBorder = softActiveBorder,
                        cardBg = cardBg,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = onToggleMirrorCanvas,
                        icon = { SymmetryGlyph(palette.accent, Modifier.size(17.dp)) },
                    )
                }

                "symmetry" -> {
                    val symCards = listOf(
                        Triple(NativeEngineBridge.SYMMETRY_OFF, "Off", "Freehand"),
                        Triple(NativeEngineBridge.SYMMETRY_VERTICAL, "Vertical", "Left & right"),
                        Triple(NativeEngineBridge.SYMMETRY_HORIZONTAL, "Horizontal", "Top & bottom"),
                        Triple(NativeEngineBridge.SYMMETRY_QUADRANT, "4× Quad", "Both axes"),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        symCards.chunked(2).forEach { pair ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                pair.forEach { (modeId, title, sub) ->
                                    val sel = state.snapshot.symmetryMode == modeId
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(if (sel) softActiveBg else cardBg)
                                            .border(1.dp, if (sel) softActiveBorder else palette.border, RoundedCornerShape(16.dp))
                                            .clickable { onSetSymmetry(modeId) }
                                            .padding(horizontal = 14.dp, vertical = 14.dp),
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                        Text(sub, fontSize = 12.sp, color = palette.textSecondary)
                                    }
                                }
                            }
                        }
                        val radialSel = state.snapshot.symmetryMode == NativeEngineBridge.SYMMETRY_RADIAL_8
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(if (radialSel) softActiveBg else cardBg)
                                .border(1.dp, if (radialSel) softActiveBorder else palette.border, RoundedCornerShape(16.dp))
                                .clickable { onSetSymmetry(NativeEngineBridge.SYMMETRY_RADIAL_8) }
                                .padding(horizontal = 14.dp, vertical = 16.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("8× Radial", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                            Text("Mandala circle", fontSize = 12.5.sp, color = palette.textSecondary)
                        }
                    }
                }

                else -> {
                    // Ruler & Proportion Guides Tab — every control drives real canvas overlays & drafting snap
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        GuidesToggleCard(
                            label = "Straightedge",
                            active = scaleBarOn,
                            palette = palette,
                            softActiveBg = softActiveBg,
                            softActiveBorder = softActiveBorder,
                            cardBg = cardBg,
                            modifier = Modifier.weight(1f),
                            onClick = onToggleScaleBar,
                            icon = null,
                        )
                        GuidesToggleCard(
                            label = "Edge Rulers",
                            active = state.showRulers,
                            palette = palette,
                            softActiveBg = softActiveBg,
                            softActiveBorder = softActiveBorder,
                            cardBg = cardBg,
                            modifier = Modifier.weight(1f),
                            onClick = onToggleRulers,
                            icon = null,
                        )
                    }

                    // Live Proportion & Composition Grid Selector (wired directly to canvas overlay)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Proportion Overlay", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                        ProportionGridMode.values().toList().chunked(3).forEach { rowModes ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                rowModes.forEach { gridMode ->
                                    val sel = state.proportionGrid == gridMode
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (sel) softActiveBg else cardBg)
                                            .border(1.dp, if (sel) softActiveBorder else palette.border, RoundedCornerShape(12.dp))
                                            .clickable { onSetProportionGrid(gridMode) }
                                            .padding(vertical = 11.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            gridMode.label,
                                            fontSize = 12.sp,
                                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                                            color = if (sel) palette.accent else palette.textPrimary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Bottom 2-Col Buttons: Golden φ | Snap
                    val goldenOn = state.proportionGrid == ProportionGridMode.GOLDEN
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (palette.isDark) Color(0xFF332919) else Color(0xFFFDF0D5))
                                .border(1.dp, if (goldenOn) palette.accent else Color(0xFFE8B86D), RoundedCornerShape(14.dp))
                                .clickable {
                                    onSetProportionGrid(if (goldenOn) ProportionGridMode.OFF else ProportionGridMode.GOLDEN)
                                }
                                .padding(vertical = 13.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                "Golden φ",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (palette.isDark) Color(0xFFF5D38E) else Color(0xFF8C5311),
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (snapEnabled) softActiveBg else cardBg)
                                .border(1.dp, if (snapEnabled) softActiveBorder else palette.border, RoundedCornerShape(14.dp))
                                .clickable(onClick = onToggleDraftingSnap)
                                .padding(vertical = 13.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                if (snapEnabled) "Snap On" else "Snap Off",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                color = if (snapEnabled) palette.accent else palette.textPrimary,
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
        }
    }
}

@Composable
private fun GuidesToggleCard(
    label: String,
    active: Boolean,
    palette: StudioPalette,
    softActiveBg: Color,
    softActiveBorder: Color,
    cardBg: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    icon: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(if (active) softActiveBg else cardBg)
            .border(1.dp, if (active) softActiveBorder else palette.border, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            icon?.invoke()
            Text(
                label,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            if (active) "On" else "Off",
            fontSize = 12.sp,
            fontFamily = FontFamily.Monospace,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
            color = if (active) palette.textPrimary else palette.textSecondary,
        )
    }
}

// ---------- 5. Full-Screen Studio Gallery & Choose Canvas Size (Web App Parity) ----------
@Composable
fun CanvasProportionPreviewBox(
    width: Int,
    height: Int,
    maxBoxDp: Float,
    selected: Boolean,
    palette: StudioPalette,
) {
    val safeW = width.coerceAtLeast(1).toFloat()
    val safeH = height.coerceAtLeast(1).toFloat()
    val scale = maxBoxDp / maxOf(safeW, safeH)
    val boxW = (safeW * scale).coerceAtLeast(10f).dp
    val boxH = (safeH * scale).coerceAtLeast(10f).dp

    Box(
        modifier = Modifier.size((maxBoxDp + 8f).dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(width = boxW, height = boxH)
                .shadow(if (selected) 4.dp else 1.dp, RoundedCornerShape(4.dp))
                .clip(RoundedCornerShape(4.dp))
                .background(if (palette.isDark) Color(0xFF2B2E3B) else Color.White)
                .border(
                    width = if (selected) 2.dp else 1.5.dp,
                    color = if (selected) palette.accent else Color(0x99E85D3F),
                    shape = RoundedCornerShape(4.dp),
                ),
        )
    }
}

@Composable
fun CheckerboardSwatchCanvas(
    modifier: Modifier = Modifier,
    cellDp: Float = 5f,
) {
    Canvas(modifier = modifier) {
        val cellPx = cellDp.dp.toPx().coerceAtLeast(4f)
        val cols = (size.width / cellPx).toInt() + 1
        val rows = (size.height / cellPx).toInt() + 1
        val light = Color(0xFFF3F4F6)
        val dark = Color(0xFFD2D5DC)
        for (r in 0 until rows) {
            for (c in 0 until cols) {
                drawRect(
                    color = if ((r + c) % 2 == 0) light else dark,
                    topLeft = Offset(c * cellPx, r * cellPx),
                    size = Size(cellPx, cellPx),
                )
            }
        }
    }
}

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
    onImportPsd: () -> Unit = {},
) {
    var showNewSelector by remember { mutableStateOf(false) }
    var titleInput by remember(state.currentProjectTitle) { mutableStateOf(state.currentProjectTitle) }
    var searchQuery by remember { mutableStateOf("") }
    var sortByName by remember { mutableStateOf(false) }
    var customWidthText by remember { mutableStateOf("2400") }
    var customHeightText by remember { mutableStateOf("3200") }

    var showSaveTitleBar by remember { mutableStateOf(false) }
    val terracotta = Color(0xFFE85D3F)
    val galleryBackdrop = if (palette.isDark) Color(0xFF121215) else Color(0xFFF4F5F7)
    val headerBg = if (palette.isDark) Color(0xFF1B1D24) else Color.White
    val cardBg = if (palette.isDark) Color(0xFF1D2028) else Color.White

    val filteredProjects = remember(state.projects, searchQuery, sortByName) {
        val q = searchQuery.trim().lowercase()
        val list = if (q.isEmpty()) state.projects else {
            state.projects.filter { it.title.lowercase().contains(q) || "${it.width}x${it.height}".contains(q) }
        }
        if (sortByName) list.sortedBy { it.title.lowercase() }
        else list.sortedByDescending { it.updatedAtMs }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(galleryBackdrop)
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
            ) {},
    ) {
        // --- Clean White Top Header matching Screenshot_20261230_122002 ---
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(headerBg)
                .displayCutoutPadding()
                .statusBarsPadding()
                .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Row 1: Folder icon + Gallery + [ All (N) | Vector (0) | Trash ]
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (showNewSelector) {
                    Text(
                        text = "New Canvas",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                            .clickable { showNewSelector = false }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Text("← Gallery", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    }
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .clickable(onClick = onClose),
                        contentAlignment = Alignment.Center,
                    ) {
                        CloseGlyph(color = palette.textPrimary, modifier = Modifier.size(16.dp))
                    }
                } else {
                    GalleryFolderGlyph(color = terracotta, modifier = Modifier.size(21.dp))
                    Text(
                        text = "Gallery",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(11.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                            .padding(horizontal = 11.dp, vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        val count = state.projects.size
                        Text(
                            text = if (count == 1) "1 Artwork" else "$count Artworks",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textSecondary,
                            maxLines = 1,
                        )
                    }
                }
            }

            // Row 2: Solid terracotta [+ New Canvas] + circular-rounded [×] (matches 122002!)
            if (!showNewSelector) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .height(42.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(terracotta)
                            .clickable { showNewSelector = true }
                            .padding(horizontal = 18.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("+", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = Color.White)
                        Text("New Canvas", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    }
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.surfaceMuted)
                            .clickable(onClick = onClose),
                        contentAlignment = Alignment.Center,
                    ) {
                        CloseGlyph(color = palette.textPrimary, modifier = Modifier.size(16.dp))
                    }
                    Spacer(Modifier.weight(1f))
                    Box(
                        modifier = Modifier
                            .height(36.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (showSaveTitleBar) palette.accentSoft else palette.surfaceMuted)
                            .border(1.dp, if (showSaveTitleBar) terracotta else palette.border, RoundedCornerShape(12.dp))
                            .clickable { showSaveTitleBar = !showSaveTitleBar }
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Save Current", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = if (showSaveTitleBar) terracotta else palette.textPrimary)
                    }
                }
            }
        }

        // Hairline divider under top bar
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(1.dp)
                .background(palette.border.copy(alpha = 0.7f)),
        )

        if (showNewSelector) {
            // --- Choose Canvas Size View (1:1 parity with GalleryModal.tsx lines 315-465) ---
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Column(
                    modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        "Choose Canvas Size",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                    )
                    Text(
                        "Select a preset proportion or set custom pixel dimensions to start drawing.",
                        fontSize = 12.sp,
                        color = palette.textSecondary,
                        textAlign = TextAlign.Center,
                    )
                }

                // 2-column visual proportion preset grid
                Column(
                    modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    StudioCatalog.CANVAS_PRESETS.chunked(2).forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            pair.forEach { preset ->
                                val isCurrent = state.snapshot.canvasWidth == preset.width &&
                                    state.snapshot.canvasHeight == preset.height
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .shadow(if (isCurrent) 6.dp else 2.dp, RoundedCornerShape(18.dp))
                                        .clip(RoundedCornerShape(18.dp))
                                        .background(if (isCurrent) palette.accentSoft else cardBg)
                                        .border(
                                            width = if (isCurrent) 1.5.dp else 1.dp,
                                            color = if (isCurrent) palette.accent else palette.border,
                                            shape = RoundedCornerShape(18.dp),
                                        )
                                        .clickable {
                                            showNewSelector = false
                                            onNewProject(preset)
                                        }
                                        .padding(horizontal = 12.dp, vertical = 16.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    CanvasProportionPreviewBox(
                                        width = preset.width,
                                        height = preset.height,
                                        maxBoxDp = 34f,
                                        selected = isCurrent,
                                        palette = palette,
                                    )
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Text(
                                            text = preset.label,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.textPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = if (preset.ratio.isNotEmpty()) {
                                                "${preset.ratio} · ${preset.width}×${preset.height}"
                                            } else preset.subtitle,
                                            fontSize = 10.5.sp,
                                            fontFamily = FontFamily.Monospace,
                                            color = palette.textSecondary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                            if (pair.size == 1) {
                                Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }

                // Custom Size Card matching GalleryModal.tsx
                Column(
                    modifier = Modifier
                        .widthIn(max = 560.dp)
                        .fillMaxWidth()
                        .shadow(2.dp, RoundedCornerShape(18.dp))
                        .clip(RoundedCornerShape(18.dp))
                        .background(cardBg)
                        .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "Custom Size",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textPrimary,
                        )
                        Text(
                            "512–4096 px",
                            fontSize = 10.5.sp,
                            fontFamily = FontFamily.Monospace,
                            color = palette.textSecondary,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        // Width input
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Text("Width (px)", fontSize = 10.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 9.dp),
                            ) {
                                BasicTextField(
                                    value = customWidthText,
                                    onValueChange = { raw -> customWidthText = raw.filter { it.isDigit() }.take(4) },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    textStyle = TextStyle(
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }

                        // Swap W <-> H button
                        Box(
                            modifier = Modifier
                                .padding(top = 15.dp)
                                .size(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                .clickable {
                                    val tmp = customWidthText
                                    customWidthText = customHeightText
                                    customHeightText = tmp
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("⇄", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                        }

                        // Height input
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Text("Height (px)", fontSize = 10.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 9.dp),
                            ) {
                                BasicTextField(
                                    value = customHeightText,
                                    onValueChange = { raw -> customHeightText = raw.filter { it.isDigit() }.take(4) },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    textStyle = TextStyle(
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (palette.isDark) palette.accent else Color(0xFF141418))
                            .clickable {
                                val w = (customWidthText.toIntOrNull() ?: 2400).coerceIn(512, 4096)
                                val h = (customHeightText.toIntOrNull() ?: 3200).coerceIn(512, 4096)
                                customWidthText = w.toString()
                                customHeightText = h.toString()
                                showNewSelector = false
                                onNewProject(
                                    CanvasPresetInfo(
                                        id = "custom-${w}x${h}",
                                        label = "Custom ${w}×${h}",
                                        subtitle = "Custom · ${w}×${h}",
                                        width = w,
                                        height = h,
                                        ratio = "Custom",
                                    )
                                )
                            }
                            .padding(vertical = 11.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "Create Custom Canvas",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White,
                        )
                    }
                }

                // Quick Import Row under Custom Size
                Row(
                    modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip(label = "Import .PSD", selected = false, palette = palette, onClick = onImportPsd, modifier = Modifier.weight(1f))
                    StudioChip(label = "Import .atelier", selected = false, palette = palette, onClick = onImportAtelier, modifier = Modifier.weight(1f))
                }
            }
        } else {
            // --- Main Gallery View (matches Screenshot_20261230_122002 verbatim!) ---
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .navigationBarsPadding(),
            ) {
                // Clean white toolbar band (Search + Recent + Import PSD / Import Package / Sync Folder)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(headerBg)
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (showSaveTitleBar) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(13.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            BasicTextField(
                                value = titleInput,
                                onValueChange = { titleInput = it },
                                singleLine = true,
                                textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium),
                                modifier = Modifier.weight(1f),
                            )
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(terracotta)
                                    .clickable {
                                        onSaveCurrent(titleInput.ifBlank { "Untitled Sketch" })
                                        showSaveTitleBar = false
                                    }
                                    .padding(horizontal = 13.dp, vertical = 6.dp),
                            ) {
                                Text("Save", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                        }
                    }

                    // Search pill + Sort pill
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(42.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(cardBg)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("🔍", fontSize = 13.sp, color = palette.textSecondary)
                            Box(modifier = Modifier.weight(1f)) {
                                if (searchQuery.isEmpty()) {
                                    Text("Search artworks, sizes, or vector...", fontSize = 13.sp, color = palette.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                BasicTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    singleLine = true,
                                    textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                        Row(
                            modifier = Modifier
                                .height(42.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(cardBg)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .clickable { sortByName = !sortByName }
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("⇅", fontSize = 13.sp, color = palette.textPrimary)
                            Text(if (sortByName) "A–Z" else "Recent", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        }
                    }

                    // Import PSD | Import Package
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(13.dp))
                                .background(cardBg)
                                .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                                .clickable(onClick = onImportPsd)
                                .padding(horizontal = 13.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Text("❖", fontSize = 13.sp, color = terracotta)
                            Text("Import PSD", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(13.dp))
                                .background(cardBg)
                                .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                                .clickable(onClick = onImportAtelier)
                                .padding(horizontal = 13.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Text("⊞", fontSize = 13.sp, color = terracotta)
                            Text("Import Package", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        }
                    }

                    // Sync Folder (exports .atelier package)
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(13.dp))
                                .background(cardBg)
                                .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                                .clickable(onClick = onExportAtelier)
                                .padding(horizontal = 13.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            GalleryFolderGlyph(color = terracotta, modifier = Modifier.size(15.dp))
                            Text("Sync Folder", fontSize = 13.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                        }
                    }
                }

                Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.65f)))

                if (filteredProjects.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .padding(24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text(
                                text = if (state.projects.isEmpty()) "No saved artworks yet" else "No matching artworks",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textPrimary,
                            )
                            Text(
                                text = if (state.projects.isEmpty()) {
                                    "Tap Save Current above or create a fresh canvas."
                                } else {
                                    "Clear your search to see all artworks."
                                },
                                fontSize = 12.sp,
                                color = palette.textSecondary,
                                textAlign = TextAlign.Center,
                            )
                            if (state.projects.isEmpty()) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(13.dp))
                                        .background(terracotta)
                                        .clickable { showNewSelector = true }
                                        .padding(horizontal = 16.dp, vertical = 10.dp),
                                ) {
                                    Text("+ New Canvas", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                }
                            }
                        }
                    }
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        items(filteredProjects, key = { it.id }) { proj ->
                            val bmp = remember(proj.thumbPath, proj.updatedAtMs) {
                                proj.thumbPath?.let { path ->
                                    if (File(path).exists()) BitmapFactory.decodeFile(path) else null
                                }
                            }
                            val isOpenCard = proj.title == state.currentProjectTitle || (filteredProjects.firstOrNull()?.id == proj.id && state.currentProjectTitle.isBlank())
                            val ageLabel = remember(proj.updatedAtMs) {
                                val diffMin = ((System.currentTimeMillis() - proj.updatedAtMs) / 60_000L).coerceAtLeast(0L)
                                when {
                                    diffMin < 2L -> "Just..."
                                    diffMin < 60L -> "${diffMin}m"
                                    diffMin < 1440L -> "${diffMin / 60L}h"
                                    else -> "${diffMin / 1440L}d"
                                }
                            }

                            Column(
                                modifier = Modifier
                                    .shadow(if (isOpenCard) 6.dp else 3.dp, RoundedCornerShape(18.dp))
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(cardBg)
                                    .border(
                                        width = if (isOpenCard) 1.6.dp else 1.dp,
                                        color = if (isOpenCard) terracotta else palette.border,
                                        shape = RoundedCornerShape(18.dp),
                                    )
                                    .clickable { onOpenProject(proj) },
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .aspectRatio(0.92f)
                                        .background(if (palette.isDark) Color(0xFF282B36) else Color(0xFFF5F6F8)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (bmp != null) {
                                        Image(
                                            bitmap = bmp.asImageBitmap(),
                                            contentDescription = proj.title,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier
                                                .fillMaxSize()
                                                .padding(horizontal = 24.dp)
                                                .background(Color.White),
                                        )
                                    } else {
                                        CanvasProportionPreviewBox(
                                            width = proj.width,
                                            height = proj.height,
                                            maxBoxDp = 44f,
                                            selected = isOpenCard,
                                            palette = palette,
                                        )
                                    }
                                    if (isOpenCard) {
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopStart)
                                                .padding(10.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(terracotta)
                                                .padding(horizontal = 10.dp, vertical = 4.dp),
                                        ) {
                                            Text("Open", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                        }
                                    }
                                }

                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Text(
                                        proj.title,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        "${proj.width}×${proj.height} · 1L · $ageLabel",
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = palette.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }

                                Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp).height(1.dp).background(palette.border.copy(alpha = 0.5f)))

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        "✎",
                                        fontSize = 14.sp,
                                        color = palette.textSecondary,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .clickable {
                                                titleInput = proj.title
                                                showSaveTitleBar = true
                                            }
                                            .padding(4.dp),
                                    )
                                    Text(
                                        "⧉",
                                        fontSize = 14.sp,
                                        color = palette.textSecondary,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .clickable { onSaveCurrent("${proj.title} Copy") }
                                            .padding(4.dp),
                                    )
                                    Text(
                                        "🗑",
                                        fontSize = 14.sp,
                                        color = palette.textSecondary,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .clickable { onDeleteProject(proj) }
                                            .padding(4.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GalleryFolderGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val sw = Stroke(1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width; val h = size.height
        val path = Path().apply {
            moveTo(w * 0.10f, h * 0.22f)
            lineTo(w * 0.40f, h * 0.22f)
            lineTo(w * 0.50f, h * 0.34f)
            lineTo(w * 0.90f, h * 0.34f)
            lineTo(w * 0.90f, h * 0.80f)
            lineTo(w * 0.10f, h * 0.80f)
            close()
        }
        drawPath(path, color, style = sw)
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
                    StudioChip(
                        label = c.label,
                        selected = cat == c.id,
                        palette = palette,
                        onClick = {
                            cat = c.id
                            index = 0
                        },
                    )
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
                StudioChip(
                    label = "Next Prompt",
                    selected = false,
                    palette = palette,
                    onClick = { index = (index + 1) % pool.size.coerceAtLeast(1) },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(label = "Start Drawing", selected = true, palette = palette, onClick = onClose, modifier = Modifier.weight(1f))
            }
        }
    }
}

// ---------- 7. Floating Radial Quick Menu (matches Chrome_123347) ----------
private data class RadialMenuAction(
    val id: String,
    val label: String,
    val iconKind: String,
    val active: Boolean = false,
    val disabled: Boolean = false,
    val onClick: () -> Unit,
)

@Composable
fun QuickMenuOverlay(
    state: StudioUiState,
    palette: StudioPalette,
    onOpenStabilizer: () -> Unit,
    onToggleBW: () -> Unit,
    onCopy: () -> Unit,
    onPaste: () -> Unit,
    onToggleHideUi: () -> Unit,
    onToggleLasso: () -> Unit,
    onFitCanvas: () -> Unit,
    onFlipCanvas: () -> Unit,
    onToggleLockRotation: () -> Unit,
    onToggleLockZoom: () -> Unit,
    onToggleDrafting: () -> Unit,
    onOpenAdjustments: () -> Unit,
    onToggleTrace: () -> Unit,
    onOpenText: () -> Unit,
    onToggleShapes: () -> Unit,
    onOpenEffects: () -> Unit,
    onToggleLiquify: () -> Unit,
    onOpenPoses: () -> Unit,
    onToggleVideos: () -> Unit,
    onOpenReplay: () -> Unit,
    onToggleAnimAssist: () -> Unit,
    onTogglePoseTimer: () -> Unit,
    onDryWatercolor: () -> Unit,
    onToggleTheme: () -> Unit,
    onClose: () -> Unit,
    onOpenCanvasSetup: () -> Unit = onOpenAdjustments,
    onPickPhoto: () -> Unit = onToggleTrace,
    onOpenPrompts: () -> Unit = onOpenPoses,
) {
    var activeGroup by remember { mutableStateOf("quick") }
    val groups = listOf("quick" to "Quick", "canvas" to "Canvas", "create" to "Create", "video" to "Video")
    val zoomPct = (state.viewZoom * 100f).roundToInt()

    val actions = when (activeGroup) {
        "quick" -> listOf(
            RadialMenuAction("steady", "Steady", "steady", active = state.snapshot.stabilizer > 0.05f, onClick = onOpenStabilizer),
            RadialMenuAction("bw", "B&W", "bw", active = state.valueCheckBW, onClick = onToggleBW),
            RadialMenuAction("copy", "Copy", "copy", onClick = onCopy),
            RadialMenuAction("paste", "Paste", "paste", disabled = !state.hasClipboard, onClick = onPaste),
            RadialMenuAction("hideui", "Hide UI", "hideui", active = state.topBarCollapsed, onClick = onToggleHideUi),
            RadialMenuAction("lasso", "Lasso", "lasso", active = state.toolMode == ToolMode.SELECT_LASSO, onClick = onToggleLasso),
        )
        "canvas" -> listOf(
            RadialMenuAction("canvas", "Canvas", "sliders", onClick = onOpenCanvasSetup),
            RadialMenuAction("fit", "Fit $zoomPct%", "fit", onClick = onFitCanvas),
            RadialMenuAction("mirror", "Mirror", "mirror", active = state.viewFlipX, onClick = onFlipCanvas),
            RadialMenuAction("lockrot", "Lock Rot", "lock", active = state.lockRotation, onClick = onToggleLockRotation),
            RadialMenuAction("lockzoom", "Lock Zoom", "zoom", active = state.lockZoom, onClick = onToggleLockZoom),
            RadialMenuAction("photo", "Photo", "shapes", onClick = onPickPhoto),
        )
        "create" -> listOf(
            RadialMenuAction("trace", "Trace", "trace", active = state.reference.traceMode, onClick = onToggleTrace),
            RadialMenuAction("text", "Text", "text", active = state.textDraft.active, onClick = onOpenText),
            RadialMenuAction("shapes", "Shapes", "shapes", active = state.toolMode == ToolMode.SHAPE, onClick = onToggleShapes),
            RadialMenuAction("filters", "Filters", "sparkle", onClick = onOpenEffects),
            RadialMenuAction("liquify", "Liquify", "wave", active = state.toolMode == ToolMode.LIQUIFY, onClick = onToggleLiquify),
            RadialMenuAction("prompts", "Prompts", "sparkle", onClick = onOpenPrompts),
        )
        else -> listOf(
            RadialMenuAction("videos", "Videos", "video", active = state.videoInspiration.visible, onClick = onToggleVideos),
            RadialMenuAction("replay", "Replay", "play", onClick = onOpenReplay),
            RadialMenuAction("animate", "Animate", "film", active = state.animEnabled, onClick = onToggleAnimAssist),
        )
    }

    val pillSurface = if (palette.isDark) Color(0xFF1F232E) else Color.White

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x46000000))
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
                onClick = onClose,
            ),
    ) {
        // Center Hexagonal Radial Constellation
        Box(
            modifier = Modifier
                .align(Alignment.Center)
                .offset(y = (-24).dp)
                .size(340.dp),
            contentAlignment = Alignment.Center,
        ) {
            // Central floating white [×] disc
            Box(
                modifier = Modifier
                    .size(54.dp)
                    .shadow(14.dp, CircleShape)
                    .clip(CircleShape)
                    .background(pillSurface)
                    .border(1.dp, palette.border, CircleShape)
                    .clickable(onClick = onClose),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(16.dp)) {
                    val sw = 1.8.dp.toPx()
                    val c = palette.textPrimary
                    drawLine(c, Offset(size.width * 0.20f, size.height * 0.20f), Offset(size.width * 0.80f, size.height * 0.80f), sw, StrokeCap.Round)
                    drawLine(c, Offset(size.width * 0.80f, size.height * 0.20f), Offset(size.width * 0.20f, size.height * 0.80f), sw, StrokeCap.Round)
                }
            }

            // 6 Radially Positioned Rounded-Pill Buttons (-90° + idx * 60°)
            val radiusXDp = 114.0
            val radiusYDp = 122.0
            actions.forEachIndexed { idx, action ->
                val angleRad = (-90.0 + idx * (360.0 / actions.size)) * PI / 180.0
                val ox = (cos(angleRad) * radiusXDp).dp
                val oy = (sin(angleRad) * radiusYDp).dp

                val bg = when {
                    action.disabled -> pillSurface.copy(alpha = 0.62f)
                    action.active -> palette.accent
                    else -> pillSurface
                }
                val fg = when {
                    action.disabled -> palette.textSecondary.copy(alpha = 0.62f)
                    action.active -> Color.White
                    else -> palette.textPrimary
                }

                Row(
                    modifier = Modifier
                        .offset(x = ox, y = oy)
                        .shadow(if (action.disabled) 4.dp else 12.dp, RoundedCornerShape(18.dp))
                        .clip(RoundedCornerShape(18.dp))
                        .background(bg)
                        .border(
                            1.dp,
                            if (action.active) palette.accent else palette.border.copy(alpha = if (action.disabled) 0.4f else 0.9f),
                            RoundedCornerShape(18.dp),
                        )
                        .clickable(enabled = !action.disabled) {
                            action.onClick()
                            onClose()
                        }
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    RadialActionGlyph(kind = action.iconKind, color = fg)
                    Text(
                        text = action.label,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = fg,
                        maxLines = 1,
                    )
                }
            }
        }

        // Bottom Floating Category Tab Pill ([ Quick | Canvas | Create | Video ])
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 102.dp)
                .shadow(16.dp, RoundedCornerShape(999.dp))
                .clip(RoundedCornerShape(999.dp))
                .background(pillSurface)
                .border(1.dp, palette.border, RoundedCornerShape(999.dp))
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() },
                    onClick = {},
                )
                .padding(5.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            groups.forEach { (id, label) ->
                val isSelected = activeGroup == id
                val activeBg = if (palette.isDark) Color.White else Color(0xFF141418)
                val activeFg = if (palette.isDark) Color(0xFF141418) else Color.White
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (isSelected) activeBg else Color.Transparent)
                        .clickable { activeGroup = id }
                        .padding(horizontal = 16.dp, vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = label,
                        fontSize = 13.sp,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (isSelected) activeFg else palette.textPrimary.copy(alpha = 0.78f),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun RadialActionGlyph(kind: String, color: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        when (kind) {
            "steady" -> {
                val p = Path().apply {
                    moveTo(w * 0.14f, h * 0.74f)
                    cubicTo(w * 0.36f, h * 0.24f, w * 0.62f, h * 0.72f, w * 0.84f, h * 0.30f)
                }
                drawPath(p, color, style = sw)
                drawCircle(color, 1.8.dp.toPx(), Offset(w * 0.84f, h * 0.30f))
            }
            "bw" -> {
                drawCircle(color, w * 0.40f, center, style = sw)
                drawArc(color, -90f, 180f, true, Offset(w * 0.10f, h * 0.10f), Size(w * 0.80f, h * 0.80f))
            }
            "copy", "paste" -> {
                drawRoundRect(color, Offset(w * 0.22f, h * 0.22f), Size(w * 0.56f, h * 0.66f), CornerRadius(2.5.dp.toPx()), style = sw)
                drawRoundRect(color, Offset(w * 0.36f, h * 0.10f), Size(w * 0.28f, h * 0.16f), CornerRadius(1.5.dp.toPx()), style = sw)
                if (kind == "copy") {
                    drawLine(color, Offset(w * 0.46f, h * 0.56f), Offset(w * 0.78f, h * 0.56f), 1.4.dp.toPx(), StrokeCap.Round)
                }
            }
            "hideui" -> {
                val eye = Path().apply {
                    moveTo(w * 0.10f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.18f, w * 0.90f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.82f, w * 0.10f, h * 0.50f)
                }
                drawPath(eye, color, style = sw)
                drawLine(color, Offset(w * 0.18f, h * 0.18f), Offset(w * 0.82f, h * 0.82f), 1.5.dp.toPx(), StrokeCap.Round)
            }
            "lasso" -> {
                drawOval(color, Offset(w * 0.12f, h * 0.14f), Size(w * 0.76f, h * 0.58f), style = sw)
                drawCircle(color, 1.8.dp.toPx(), Offset(w * 0.34f, h * 0.72f))
                val tail = Path().apply {
                    moveTo(w * 0.34f, h * 0.74f)
                    quadraticBezierTo(w * 0.22f, h * 0.88f, w * 0.44f, h * 0.90f)
                }
                drawPath(tail, color, style = sw)
            }
            "fit" -> {
                val c = 0.22f
                drawLine(color, Offset(w * c, h * c), Offset(w * 0.42f, h * c), 1.5.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * c, h * c), Offset(w * c, h * 0.42f), 1.5.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * (1f - c), h * (1f - c)), Offset(w * 0.58f, h * (1f - c)), 1.5.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * (1f - c), h * (1f - c)), Offset(w * (1f - c), h * 0.58f), 1.5.dp.toPx(), StrokeCap.Round)
            }
            "mirror" -> {
                drawLine(color, Offset(w * 0.50f, h * 0.14f), Offset(w * 0.50f, h * 0.86f), 1.4.dp.toPx(), StrokeCap.Round)
                val left = Path().apply {
                    moveTo(w * 0.38f, h * 0.28f); lineTo(w * 0.14f, h * 0.50f); lineTo(w * 0.38f, h * 0.72f); close()
                }
                drawPath(left, color, style = sw)
                val right = Path().apply {
                    moveTo(w * 0.62f, h * 0.28f); lineTo(w * 0.86f, h * 0.50f); lineTo(w * 0.62f, h * 0.72f); close()
                }
                drawPath(right, color)
            }
            "lock" -> {
                drawRoundRect(color, Offset(w * 0.22f, h * 0.44f), Size(w * 0.56f, h * 0.44f), CornerRadius(2.5.dp.toPx()), style = sw)
                drawArc(color, 180f, 180f, false, Offset(w * 0.30f, h * 0.16f), Size(w * 0.40f, h * 0.44f), style = sw)
            }
            "zoom" -> {
                drawCircle(color, w * 0.30f, Offset(w * 0.44f, h * 0.44f), style = sw)
                drawLine(color, Offset(w * 0.66f, h * 0.66f), Offset(w * 0.86f, h * 0.86f), 1.5.dp.toPx(), StrokeCap.Round)
            }
            "ruler" -> {
                drawRoundRect(color, Offset(w * 0.14f, h * 0.30f), Size(w * 0.72f, h * 0.40f), CornerRadius(2.dp.toPx()), style = sw)
                drawLine(color, Offset(w * 0.36f, h * 0.30f), Offset(w * 0.36f, h * 0.52f), 1.3.dp.toPx())
                drawLine(color, Offset(w * 0.64f, h * 0.30f), Offset(w * 0.64f, h * 0.52f), 1.3.dp.toPx())
            }
            "sliders" -> {
                drawLine(color, Offset(w * 0.14f, h * 0.32f), Offset(w * 0.86f, h * 0.32f), 1.4.dp.toPx(), StrokeCap.Round)
                drawCircle(color, 2.dp.toPx(), Offset(w * 0.62f, h * 0.32f))
                drawLine(color, Offset(w * 0.14f, h * 0.68f), Offset(w * 0.86f, h * 0.68f), 1.4.dp.toPx(), StrokeCap.Round)
                drawCircle(color, 2.dp.toPx(), Offset(w * 0.38f, h * 0.68f))
            }
            "text" -> {
                drawLine(color, Offset(w * 0.20f, h * 0.22f), Offset(w * 0.80f, h * 0.22f), 1.6.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.50f, h * 0.22f), Offset(w * 0.50f, h * 0.82f), 1.6.dp.toPx(), StrokeCap.Round)
            }
            "shapes" -> {
                drawRect(color, Offset(w * 0.16f, h * 0.42f), Size(w * 0.40f, h * 0.40f), style = sw)
                drawCircle(color, w * 0.22f, Offset(w * 0.66f, h * 0.36f), style = sw)
            }
            "sparkle" -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.10f)
                    quadraticBezierTo(w * 0.50f, h * 0.50f, w * 0.90f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.50f, w * 0.50f, h * 0.90f)
                    quadraticBezierTo(w * 0.50f, h * 0.50f, w * 0.10f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.50f, w * 0.50f, h * 0.10f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "play", "video", "film" -> {
                val p = Path().apply {
                    moveTo(w * 0.28f, h * 0.20f)
                    lineTo(w * 0.82f, h * 0.50f)
                    lineTo(w * 0.28f, h * 0.80f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "timer" -> {
                drawCircle(color, w * 0.36f, Offset(w * 0.50f, h * 0.54f), style = sw)
                drawLine(color, Offset(w * 0.50f, h * 0.54f), Offset(w * 0.50f, h * 0.32f), 1.4.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.50f, h * 0.54f), Offset(w * 0.66f, h * 0.54f), 1.4.dp.toPx(), StrokeCap.Round)
            }
            "drop" -> {
                val p = Path().apply {
                    moveTo(w * 0.50f, h * 0.12f)
                    cubicTo(w * 0.82f, h * 0.48f, w * 0.80f, h * 0.86f, w * 0.50f, h * 0.86f)
                    cubicTo(w * 0.20f, h * 0.86f, w * 0.18f, h * 0.48f, w * 0.50f, h * 0.12f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            else -> {
                drawCircle(color, w * 0.34f, center, style = sw)
                drawCircle(color, w * 0.12f, center)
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
    onToggleRightHandRail: () -> Unit = {},
    onToggleFadeWhileDrawing: () -> Unit = {},
    onToggleBrushOutline: () -> Unit = {},
    onSetSideExtrasAction: (SideExtrasAction) -> Unit = {},
    onSetPaperDisplayTint: (PaperDisplayTint) -> Unit = {},
) {
    var activeTab by remember { mutableStateOf("layout") } // layout | gestures | spen | access
    var autoDeviceScale by remember(state.uiScaleMode) { mutableStateOf(state.uiScaleMode == UiScaleMode.AUTO) }
    val isDark = state.themeMode == StudioThemeMode.DARK

    val terracotta = Color(0xFFE85D3F)
    val inkDark = Color(0xFF141418)
    val softCoral = Color(0xFFFCEEE9)
    val softCoralBorder = Color(0xFFF29F85)
    val sheetShape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp, bottomStart = 18.dp, bottomEnd = 18.dp)

    val artistTierLabel = when (state.artistMode) {
        ArtistMode.BEGINNER -> "Guided"
        ArtistMode.CASUAL -> "Essentials"
        ArtistMode.PRO -> "Studio"
        ArtistMode.ADVANCED -> "Master Engine"
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0x52000000))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClose,
            )
            .displayCutoutPadding()
            .statusBarsPadding()
            .padding(top = 68.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 460.dp)
                .fillMaxHeight(0.72f)
                .navigationBarsPadding()
                .padding(horizontal = 10.dp)
                .shadow(22.dp, sheetShape)
                .clip(sheetShape)
                .background(palette.panelStrong)
                .border(1.dp, palette.border, sheetShape)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                ),
        ) {
            // Centered top grab pill (matches 121650/121725/121742!)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp, bottom = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .width(42.dp)
                        .height(4.dp)
                        .clip(CircleShape)
                        .background(palette.border),
                )
            }

            // Header: wrench + Studio Settings + [Feedback] + [Help] + [×]
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("🔧", fontSize = 15.sp, color = terracotta)
                Text(
                    "Studio Settings",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                        .clickable(onClick = onOpenFeedback)
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text("💬", fontSize = 11.sp, color = terracotta)
                    Text("Feedback", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                }
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                        .clickable(onClick = onOpenHelpGuide)
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text("?", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = terracotta)
                    Text("Help", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    CloseGlyph(color = palette.textPrimary, modifier = Modifier.size(16.dp))
                }
            }

            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.65f)))

            // ARTIST MODE section (pinned cleanly above tabs like 121650/121725/121742!)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("ARTIST MODE", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary, letterSpacing = 0.6.sp)
                    Text(artistTierLabel, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = terracotta)
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    ArtistMode.values().forEach { m ->
                        val sel = state.artistMode == m
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (sel) inkDark else Color.Transparent)
                                .clickable { onSetArtistMode(m) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                m.label,
                                fontSize = 12.sp,
                                fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                                color = if (sel) Color.White else palette.textPrimary,
                                maxLines = 1,
                            )
                        }
                    }
                }
                Text(state.artistMode.summary, fontSize = 11.sp, color = palette.textSecondary, lineHeight = 15.sp)
            }

            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.65f)))

            // 4-Tab Icon-Over-Label Segmented Bar: Layout | Gestures | S Pen | Access
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp)
                    .clip(RoundedCornerShape(15.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(15.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf(
                    Triple("layout", "Layout", "🎚"),
                    Triple("gestures", "Gestures", "✋"),
                    Triple("spen", "S Pen", "✒"),
                    Triple("access", "Access", "♿"),
                ).forEach { (key, lbl, glyph) ->
                    val sel = activeTab == key
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(11.dp))
                            .background(if (sel) terracotta else Color.Transparent)
                            .clickable { activeTab = key }
                            .padding(vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(glyph, fontSize = 13.sp, color = if (sel) Color.White else palette.textPrimary)
                        Text(
                            lbl,
                            fontSize = 11.5.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textPrimary,
                        )
                    }
                }
            }

            // Tab Body
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, bottom = 18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                when (activeTab) {
                    "layout" -> {
                        // Auto Device Scale card (matches 121650)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(palette.panelStrong)
                                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("📱", fontSize = 15.sp, color = terracotta)
                                Column {
                                    Text("Auto Device Scale", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                    Text(
                                        "${state.uiScaleMode.label} · ${(state.uiScaleFactor * 100f).roundToInt()}%",
                                        fontSize = 11.5.sp,
                                        color = palette.textSecondary,
                                    )
                                }
                            }
                            Switch(
                                checked = autoDeviceScale,
                                onCheckedChange = { checked ->
                                    autoDeviceScale = checked
                                    if (checked) onSetUiScale(UiScaleMode.AUTO, UiScaleMode.AUTO.scale)
                                    else onSetUiScale(UiScaleMode.BALANCED, 1.0f)
                                },
                                colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = terracotta),
                            )
                        }

                        // Clean Mode card (matches 121650)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(palette.panelStrong)
                                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Clean Mode", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("Hide advanced tools & menus", fontSize = 11.5.sp, color = palette.textSecondary)
                            }
                            Switch(
                                checked = state.cleanMode,
                                onCheckedChange = { onToggleCleanMode() },
                                colors = SwitchDefaults.colors(checkedThumbColor = Color.White, checkedTrackColor = terracotta),
                            )
                        }

                        // Resize & Arrange Toolbars card (matches 121650)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(palette.panelStrong)
                                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                                .clickable(onClick = onOpenLayoutEditor)
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Resize & Arrange Toolbars", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("Scale trays or move them along edges", fontSize = 11.5.sp, color = palette.textSecondary)
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(softCoral)
                                    .padding(horizontal = 13.dp, vertical = 6.dp),
                            ) {
                                Text("Edit", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = terracotta)
                            }
                        }

                        // Appearance 2-segment bar (Light | Dark — genuinely wired to studio theme!)
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Appearance", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                    .padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                listOf(
                                    Triple(false, "Light", "☀"),
                                    Triple(true, "Dark", "🌙"),
                                ).forEach { (wantDark, lbl, ic) ->
                                    val sel = isDark == wantDark
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxHeight()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (sel) inkDark else Color.Transparent)
                                            .clickable {
                                                if (isDark != wantDark) onToggleTheme()
                                            },
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                                    ) {
                                        Text(ic, fontSize = 12.sp, color = if (sel) Color.White else palette.textPrimary)
                                        Text(lbl, fontSize = 12.sp, fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium, color = if (sel) Color.White else palette.textPrimary)
                                    }
                                }
                            }
                        }

                        // Paper Tint (Display only): White | Cream | Sepia | Cool | Slate — wired to live canvas overlay!
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("Paper Tint", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                                Text("Display only", fontSize = 11.sp, color = palette.textSecondary)
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                    .padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                listOf(
                                    PaperDisplayTint.WHITE to Color(0xFFFFFFFF),
                                    PaperDisplayTint.CREAM to Color(0xFFF6EFE0),
                                    PaperDisplayTint.SEPIA to Color(0xFFE7D7B7),
                                    PaperDisplayTint.COOL to Color(0xFFE8EFF4),
                                    PaperDisplayTint.SLATE to Color(0xFFD2D7DF),
                                ).forEach { (tint, col) ->
                                    val sel = state.paperDisplayTint == tint
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(11.dp))
                                            .background(if (sel) palette.panelStrong else Color.Transparent)
                                            .border(if (sel) 1.5.dp else 0.dp, if (sel) terracotta else Color.Transparent, RoundedCornerShape(11.dp))
                                            .clickable { onSetPaperDisplayTint(tint) }
                                            .padding(vertical = 8.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(col)
                                                .border(1.dp, palette.border, CircleShape),
                                        )
                                        Text(tint.label, fontSize = 10.5.sp, fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium, color = palette.textPrimary)
                                    }
                                }
                            }
                        }

                        // Real 2-Column Toggle Cards (zero duplicate or fake toggles!)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Right-Hand Bar", state.layoutConfig.railOnRight, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f)) {
                                onToggleRightHandRail()
                            }
                            SettingsPillToggleCard("Fade While Draw", state.fadeWhileDrawing, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f)) {
                                onToggleFadeWhileDrawing()
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Brush Outline", state.brushOutlineEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f)) {
                                onToggleBrushOutline()
                            }
                            SettingsPillToggleCard("Edge Rulers", state.showRulers, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f)) {
                                onToggleRulers()
                            }
                        }

                        // Side Extras Button (QuickMenu | Dropper | Copy/Paste — wired to left rail sparkle button!)
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Side Extras Button", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                SideExtrasAction.values().forEach { act ->
                                    val sel = state.sideExtrasAction == act
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(13.dp))
                                            .background(if (sel) softCoral else palette.panelStrong)
                                            .border(1.dp, if (sel) softCoralBorder else palette.border, RoundedCornerShape(13.dp))
                                            .clickable { onSetSideExtrasAction(act) }
                                            .padding(vertical = 12.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(act.label, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                                    }
                                }
                            }
                        }

                        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.65f)))

                        // App Updates row (matches 121742!)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column {
                                Text("App Updates", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text(
                                    if (state.availableUpdate != null) "Update v${state.availableUpdate.versionName} ready" else "Local build · v${state.appVersionName}",
                                    fontSize = 11.5.sp,
                                    fontFamily = FontFamily.Monospace,
                                    color = palette.textSecondary,
                                )
                            }
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                    .clickable(onClick = onOpenUpdates)
                                    .padding(horizontal = 14.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text("↻", fontSize = 14.sp, color = terracotta)
                                Text("Check", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                            }
                        }
                        Text(
                            "Link GitHub repo for updates",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = terracotta,
                            modifier = Modifier.clickable(onClick = onOpenUpdates),
                        )

                        // Soft-coral Send Feedback & Ideas card (matches 121742!)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(softCoral)
                                .border(1.dp, softCoralBorder, RoundedCornerShape(16.dp))
                                .clickable(onClick = onOpenFeedback)
                                .padding(horizontal = 14.dp, vertical = 13.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("💬", fontSize = 15.sp, color = terracotta)
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Send Feedback & Ideas", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("Pick what to improve · attach in-app canvas...", fontSize = 11.sp, color = palette.textSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Text("Open", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = terracotta)
                        }
                    }

                    "gestures" -> {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Lock Rotation", state.lockRotation, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleLockRotation)
                            SettingsPillToggleCard("Lock Zoom", state.lockZoom, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleLockZoom)
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Finger Blends", state.fingerBlendsWithStylus, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleFingerBlends)
                            SettingsPillToggleCard("Haptics", state.hapticsEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleHaptics)
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Audio FX", state.audioFeedbackEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleAudioFeedback)
                            SettingsPillToggleCard("1-Touch Nav", state.singleTouchCompanion, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleSingleTouch)
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("QuickShape", state.quickShapeEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleQuickShape)
                            SettingsPillToggleCard("Vector Ink", state.vectorInkEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleVectorInk)
                        }
                        if (state.vectorStrokeCount > 0) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StudioChip(label = "Rasterize Vec", selected = false, palette = palette, onClick = { onRasterizeVectors(); onClose() }, modifier = Modifier.weight(1f))
                                StudioChip(label = "Export .SVG", selected = false, palette = palette, onClick = { onExportSvg(); onClose() }, modifier = Modifier.weight(1f))
                                StudioChip(label = "Clear Vec", selected = false, palette = palette, onClick = onClearVectors, modifier = Modifier.weight(0.8f))
                            }
                        }

                        Text("Studio Tools & Quick Actions", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Fill", selected = state.toolMode == ToolMode.FILL, palette = palette, onClick = { onSelectToolMode(ToolMode.FILL); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Shape", selected = state.toolMode == ToolMode.SHAPE, palette = palette, onClick = { onSelectToolMode(ToolMode.SHAPE); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Liquify", selected = state.toolMode == ToolMode.LIQUIFY, palette = palette, onClick = { onSelectToolMode(ToolMode.LIQUIFY); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Select", selected = state.toolMode == ToolMode.SELECT_RECT, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_RECT); onClose() }, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Move", selected = state.toolMode == ToolMode.TRANSFORM, palette = palette, onClick = { onSelectToolMode(ToolMode.TRANSFORM); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Effects", selected = false, palette = palette, onClick = onOpenEffects, modifier = Modifier.weight(1f))
                            StudioChip(label = "Adjust", selected = false, palette = palette, onClick = onOpenAdjustments, modifier = Modifier.weight(1f))
                            StudioChip(label = "Text", selected = false, palette = palette, onClick = onOpenTextTool, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Lasso", selected = state.toolMode == ToolMode.SELECT_LASSO, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_LASSO); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Wand", selected = state.toolMode == ToolMode.SELECT_WAND, palette = palette, onClick = { onSelectToolMode(ToolMode.SELECT_WAND); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Guides", selected = false, palette = palette, onClick = onOpenGuides, modifier = Modifier.weight(1f))
                            StudioChip(label = "Quick", selected = false, palette = palette, onClick = onOpenQuickMenu, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(
                                label = if (state.precisionDrafting.mode == PrecisionDraftingMode.OFF) "Ruler / Arc" else "Drafting ON",
                                selected = state.precisionDrafting.mode != PrecisionDraftingMode.OFF,
                                palette = palette,
                                onClick = onTogglePrecisionDrafting,
                                modifier = Modifier.weight(1f),
                            )
                            StudioChip(label = "Live Text", selected = state.textDraft.active, palette = palette, onClick = onOpenInteractiveText, modifier = Modifier.weight(1f))
                        }
                    }

                    "spen" -> {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "S Pen Curve", selected = false, palette = palette, onClick = onOpenSPenCurve, modifier = Modifier.weight(1f))
                            StudioChip(label = "Smooth Curve", selected = false, palette = palette, onClick = onOpenSmoothingCurve, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Tip & Grain", selected = state.customTipActive || state.customGrainActive, palette = palette, onClick = onOpenTipGrain, modifier = Modifier.weight(1f))
                            StudioChip(label = "Dock & .ABR", selected = false, palette = palette, onClick = onOpenBrushFamily, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Brush Packs", selected = false, palette = palette, onClick = onOpenOnlineBrushes, modifier = Modifier.weight(1f))
                            StudioChip(label = "Scan (${state.brushFolderCount})", selected = false, palette = palette, onClick = onScanBrushFolder, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Import .ABR", selected = false, palette = palette, onClick = onImportAbr, modifier = Modifier.weight(1f))
                            StudioChip(label = "Import .PSD", selected = false, palette = palette, onClick = onImportPsd, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Quick Strip", state.layoutConfig.showQuickBrushStrip, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleQuickBrushStrip)
                            SettingsPillToggleCard("Pencil Case", state.layoutConfig.showPencilCase, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onTogglePencilCase)
                        }
                    }

                    else -> {
                        Text("Interface Scale (Canvas stays 1:1 native)", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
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
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("B&W Check", state.valueCheckBW, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleValueCheckBW)
                            SettingsPillToggleCard("Edge Rulers", state.showRulers, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleRulers)
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SettingsPillToggleCard("Animate", state.animEnabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onToggleAnimAssist)
                            SettingsPillToggleCard("Page Assist", state.pageAssist.enabled, palette, terracotta, softCoral, softCoralBorder, Modifier.weight(1f), onTogglePageAssist)
                        }
                        Text("Proportion Grid", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            ProportionGridMode.values().forEach { mode ->
                                StudioChip(label = mode.label, selected = state.proportionGrid == mode, palette = palette, onClick = { onSetProportionGrid(mode) })
                            }
                        }
                        Text("Workspace, Study & Sync", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Gallery", selected = false, palette = palette, onClick = onOpenGallery, modifier = Modifier.weight(1f))
                            StudioChip(label = "Sketch Spark", selected = false, palette = palette, onClick = onOpenSketchSpark, modifier = Modifier.weight(1f))
                            StudioChip(label = "2× HD", selected = false, palette = palette, onClick = onUpscaleCanvas2x, modifier = Modifier.weight(0.75f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Ref Image", selected = false, palette = palette, onClick = onPickReference, modifier = Modifier.weight(1f))
                            StudioChip(label = if (state.reference.traceMode) "Trace: ON" else "Trace", selected = state.reference.traceMode, palette = palette, onClick = onToggleReferenceTrace, modifier = Modifier.weight(1f))
                            StudioChip(label = "Timelapse", selected = false, palette = palette, onClick = onOpenTimelapse, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Pose Browser", selected = false, palette = palette, onClick = onOpenOnlinePoses, modifier = Modifier.weight(1f))
                            StudioChip(label = if (state.poseTimerActive) "Timer: ON" else "Pose Timer", selected = state.poseTimerActive, palette = palette, onClick = { onTogglePoseTimer(); onClose() }, modifier = Modifier.weight(1f))
                            StudioChip(label = "Videos", selected = state.videoInspiration.visible, palette = palette, onClick = onToggleVideoWindow, modifier = Modifier.weight(0.85f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Export .atelier", selected = false, palette = palette, onClick = onExportAtelier, modifier = Modifier.weight(1f))
                            StudioChip(label = "Import .atelier", selected = false, palette = palette, onClick = onImportAtelier, modifier = Modifier.weight(1f))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StudioChip(label = "Cloud Sync", selected = state.cloudSync.idToken != null, palette = palette, onClick = onOpenCloudSync, modifier = Modifier.weight(1f))
                            StudioChip(label = if (state.collabRoom.connected) "Collab LIVE" else "Live Collab", selected = state.collabRoom.connected, palette = palette, onClick = onOpenCollabRoom, modifier = Modifier.weight(1f))
                        }
                        Text("Export Artwork", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                        ExportFormat.values().forEach { fmt ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                StudioChip(label = "Save ${fmt.label}", selected = false, palette = palette, onClick = { onExport(fmt, false) }, modifier = Modifier.weight(1f))
                                StudioChip(label = "Share ${fmt.label}", selected = true, palette = palette, onClick = { onExport(fmt, true) }, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsPillToggleCard(
    label: String,
    active: Boolean,
    palette: StudioPalette,
    terracotta: Color,
    softCoral: Color,
    softCoralBorder: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(if (active && !palette.isDark) softCoral else if (active) palette.accentSoft else palette.panelStrong)
            .border(1.dp, if (active) softCoralBorder else palette.border, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(4.dp))
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(7.dp))
                .background(if (active) terracotta else palette.surfaceMuted)
                .padding(horizontal = 7.dp, vertical = 3.dp),
        ) {
            Text(
                if (active) "On" else "Off",
                fontSize = 10.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                color = if (active) Color.White else palette.textSecondary,
            )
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
            StudioChip(
                label = "${state.animFps} FPS",
                selected = false,
                palette = palette,
                onClick = {
                    val next = when (state.animFps) { 4 -> 8; 8 -> 12; 12 -> 24; else -> 4 }
                    onSetFps(next)
                },
            )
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
    onUpdateRef: ((ReferenceState) -> Unit)? = null,
    onOpenOnline: (() -> Unit)? = null,
    onStampToLayer: (() -> Unit)? = null,
) {
    val bmp = ref.bitmap ?: return
    if (bmp.isRecycled) return
    val colorFilter = remember(ref.grayscale) {
        if (ref.grayscale) {
            ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })
        } else null
    }
    val latestRef by rememberUpdatedState(ref)

    if (ref.traceMode) {
        Box(modifier = Modifier.fillMaxSize()) {
            val imageModifier = Modifier
                .fillMaxSize()
                .alpha(ref.opacity.coerceIn(0.08f, 0.88f))
                .graphicsLayer {
                    translationX = ref.traceOffsetX
                    translationY = ref.traceOffsetY
                    scaleX = (if (ref.flipX) -1f else 1f) * ref.traceScale.coerceIn(0.25f, 3.0f)
                    scaleY = ref.traceScale.coerceIn(0.25f, 3.0f)
                    rotationZ = ref.rotationDeg
                }
                .let { base ->
                    if (!ref.traceLocked && onUpdateRef != null) {
                        base.pointerInput(Unit) {
                            detectDragGestures { change, drag ->
                                change.consume()
                                val r = latestRef
                                onUpdateRef(
                                    r.copy(
                                        traceOffsetX = r.traceOffsetX + drag.x,
                                        traceOffsetY = r.traceOffsetY + drag.y,
                                    ),
                                )
                            }
                        }
                    } else base
                }

            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = "Reference Trace",
                contentScale = ContentScale.Fit,
                colorFilter = colorFilter,
                modifier = imageModifier,
            )

            // Compact Floating Trace HUD Bar (top-center, clear of canvas center)
            Column(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 62.dp, start = 12.dp, end = 12.dp)
                    .widthIn(max = 460.dp)
                    .shadow(12.dp, RoundedCornerShape(16.dp))
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.panelStrong.copy(alpha = 0.94f))
                    .border(
                        1.dp,
                        if (!ref.traceLocked) palette.accent else palette.border,
                        RoundedCornerShape(16.dp),
                    )
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (onUpdateRef != null) {
                        StudioChip(
                            label = if (ref.traceLocked) "Locked" else "Move",
                            selected = !ref.traceLocked,
                            palette = palette,
                            onClick = { onUpdateRef(ref.copy(traceLocked = !ref.traceLocked)) },
                        )
                    }
                    StudioChip(
                        label = "${(ref.opacity * 100f).roundToInt()}%",
                        selected = false,
                        palette = palette,
                        onClick = {
                            val next = when {
                                ref.opacity > 0.65f -> 0.45f
                                ref.opacity > 0.35f -> 0.22f
                                else -> 0.72f
                            }
                            onUpdateOpacity(next)
                        },
                    )
                    StudioChip(label = "Flip", selected = ref.flipX, palette = palette, onClick = onToggleFlip)
                    StudioChip(label = "B&W", selected = ref.grayscale, palette = palette, onClick = onToggleGrayscale)
                    StudioChip(label = "Card", selected = false, palette = palette, onClick = onToggleTrace)
                    if (onStampToLayer != null) {
                        StudioChip(label = "To Layer", selected = false, palette = palette, onClick = onStampToLayer)
                    }
                    if (onOpenOnline != null) {
                        StudioChip(label = "Online", selected = false, palette = palette, onClick = onOpenOnline)
                    }
                    StudioChip(label = "×", selected = false, palette = palette, onClick = onClose)
                }

                // Expanded alignment sliders when Move/Align is active
                if (!ref.traceLocked && onUpdateRef != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Opac", fontSize = 10.sp, color = palette.textSecondary)
                        Slider(
                            value = ref.opacity.coerceIn(0.08f, 0.88f),
                            onValueChange = onUpdateOpacity,
                            valueRange = 0.08f..0.88f,
                            colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                            modifier = Modifier.weight(1f).height(20.dp),
                        )
                        Text("Scale", fontSize = 10.sp, color = palette.textSecondary)
                        Slider(
                            value = ref.traceScale.coerceIn(0.25f, 3.0f),
                            onValueChange = { onUpdateRef(ref.copy(traceScale = it)) },
                            valueRange = 0.25f..3.0f,
                            colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                            modifier = Modifier.weight(1f).height(20.dp),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Rot ${ref.rotationDeg.roundToInt()}°", fontSize = 10.sp, color = palette.textSecondary)
                        Slider(
                            value = ref.rotationDeg.coerceIn(-180f, 180f),
                            onValueChange = { onUpdateRef(ref.copy(rotationDeg = it)) },
                            valueRange = -180f..180f,
                            colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                            modifier = Modifier.weight(1f).height(20.dp),
                        )
                        StudioChip(
                            label = "Fit",
                            selected = false,
                            palette = palette,
                            onClick = {
                                onUpdateRef(
                                    ref.copy(
                                        traceOffsetX = 0f,
                                        traceOffsetY = 0f,
                                        traceScale = 1.0f,
                                        rotationDeg = 0f,
                                    ),
                                )
                            },
                        )
                        StudioChip(
                            label = "Lock & Draw",
                            selected = true,
                            palette = palette,
                            onClick = { onUpdateRef(ref.copy(traceLocked = true)) },
                        )
                    }
                }
            }
        }
    } else {
        val cardWidth = if (ref.windowExpanded) 268.dp else 198.dp
        val imgHeight = if (ref.windowExpanded) 216.dp else 144.dp
        Column(
            modifier = Modifier
                .offset { IntOffset(ref.offsetX.roundToInt(), ref.offsetY.roundToInt()) }
                .width(cardWidth)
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
                .padding(7.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    ref.title.ifBlank { "Reference" }.take(14),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                    maxLines = 1,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "F",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (ref.flipX) palette.accent else palette.textSecondary,
                        modifier = Modifier.clickable(onClick = onToggleFlip),
                    )
                    Text(
                        "BW",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (ref.grayscale) palette.accent else palette.textSecondary,
                        modifier = Modifier.clickable(onClick = onToggleGrayscale),
                    )
                    Text(
                        "Trace",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.accent,
                        modifier = Modifier.clickable(onClick = onToggleTrace),
                    )
                    if (onUpdateRef != null) {
                        Text(
                            if (ref.windowExpanded) "−" else "+",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.textSecondary,
                            modifier = Modifier.clickable { onUpdateRef(ref.copy(windowExpanded = !ref.windowExpanded)) },
                        )
                    }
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
                    .height(imgHeight)
                    .clip(RoundedCornerShape(10.dp))
                    .alpha(ref.opacity)
                    .graphicsLayer { scaleX = if (ref.flipX) -1f else 1f },
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Slider(
                    value = ref.opacity,
                    onValueChange = onUpdateOpacity,
                    valueRange = 0.15f..1f,
                    colors = SliderDefaults.colors(thumbColor = palette.accent, activeTrackColor = palette.accent),
                    modifier = Modifier.weight(1f).height(20.dp),
                )
                if (onOpenOnline != null) {
                    Text(
                        "Online",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                        modifier = Modifier
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.accentSoft)
                            .clickable(onClick = onOpenOnline)
                            .padding(horizontal = 6.dp, vertical = 3.dp),
                    )
                }
            }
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
                StudioChip(
                    label = if (playing) "Pause" else "Play",
                    selected = playing,
                    palette = palette,
                    onClick = { playing = !playing },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = if (state.mp4Exporting) "MP4 ${(state.mp4ExportProgress * 100f).roundToInt()}%" else "Export MP4",
                    selected = !state.mp4Exporting && frames.isNotEmpty(),
                    palette = palette,
                    onClick = { if (!state.mp4Exporting && frames.isNotEmpty()) onExportMp4() },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(label = "Close", selected = false, palette = palette, onClick = onClose, modifier = Modifier.weight(1f))
            }
        }
    }
}
