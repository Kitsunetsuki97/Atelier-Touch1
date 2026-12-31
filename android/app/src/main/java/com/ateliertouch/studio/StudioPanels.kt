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
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin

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

// ---------- 1. Brush Library Bottom Sheet (Studio Families Accordion + 61+ Brushes) ----------
private data class BrushFamilyGroup(
    val id: String,
    val title: String,
    val iconKind: String,
    val previewKind: String,
    val brushIds: List<String>,
    val featuredLabel: String = "",
)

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
) {
    var viewMode by remember { mutableStateOf("families") } // "families" | "favorites" | "all"
    var searchOpen by remember { mutableStateOf(false) }
    var search by remember { mutableStateOf("") }
    var expandedFamilyId by remember { mutableStateOf<String?>(null) }
    var peeking by remember { mutableStateOf(false) }

    val allowedBrushes = remember(profile.allowedBrushIds) {
        StudioCatalog.ALL_BRUSHES.filter { it.id in profile.allowedBrushIds && !it.isUtility }
    }
    val allLookupById = remember(profile.allowedBrushIds) {
        StudioCatalog.ALL_BRUSHES
            .filter { it.id in profile.allowedBrushIds || it.id == "blend" }
            .associateBy { it.id }
    }
    val allowedById = remember(allowedBrushes) { allowedBrushes.associateBy { it.id } }

    val familyGroups = remember(allowedBrushes, allLookupById) {
        val coreGroups = listOf(
            BrushFamilyGroup("pencils", "Pencils", "pencil", "pencil", listOf("pencil", "charcoal", "crayon"), "Fluffy Colored Pencil"),
            BrushFamilyGroup("sketching", "Sketching", "rotring", "sketch", listOf("pen", "pencil"), "Technical Lead"),
            BrushFamilyGroup("pastels", "Pastels", "pastel", "pastel", listOf("pastel", "charcoal", "crayon"), "Vine Charcoal"),
            BrushFamilyGroup("inking", "Inking", "ink", "ink", listOf("ink", "pen"), "Fineliner"),
            BrushFamilyGroup("markers", "Markers", "marker", "marker", listOf("marker"), "Bullet Marker"),
            BrushFamilyGroup("painting", "Painting", "paint", "paint", listOf("oil", "acrylic", "gouache", "brush", "paletteKnife"), "Oil Glaze"),
            BrushFamilyGroup("watercolor", "Watercolor", "water", "watercolor", listOf("water", "clear_water", "water_lift", "waterSurface"), "Water Lift"),
            BrushFamilyGroup("airbrush", "Airbrush", "airbrush", "airbrush", listOf("airbrush", "splatter"), "Splatter"),
            BrushFamilyGroup("blend", "Blend", "smudge", "blend", listOf("blend"), "Smudge"),
        )
        val extraCats = listOf(
            Triple("nature", "Nature & Organic", BrushCategory.NATURE),
            Triple("animal", "Animal & Fur", BrushCategory.ANIMAL),
            Triple("material", "Materials & Grain", BrushCategory.MATERIAL),
            Triple("shapes", "Shapes & Stamps", BrushCategory.SHAPES),
            Triple("patterns", "Patterns & Halftone", BrushCategory.PATTERNS),
            Triple("fx", "Atmosphere & FX", BrushCategory.FX),
        ).mapNotNull { (id, title, cat) ->
            val ids = allowedBrushes.filter { it.category == cat }.map { it.id }
            val iconKind = when (cat) {
                BrushCategory.PATTERNS -> "patterns"
                BrushCategory.FX -> "fx"
                else -> "paint"
            }
            if (ids.isEmpty()) null else BrushFamilyGroup(id, title, iconKind, id, ids)
        }
        (coreGroups + extraCats).mapNotNull { grp ->
            val present = grp.brushIds.filter { it in allLookupById }
            if (present.isEmpty()) null else grp.copy(brushIds = present)
        }
    }

    val flatBrushes = remember(viewMode, search, allowedBrushes, state.favoriteBrushIds) {
        val q = search.trim().lowercase()
        val base = when (viewMode) {
            "favorites" -> state.favoriteBrushIds.mapNotNull { allLookupById[it] }.distinctBy { it.id }
            else -> allowedBrushes
        }
        if (q.isEmpty()) base else allLookupById.values.filter {
            it.label.lowercase().contains(q) || it.desc.lowercase().contains(q) || it.category.label.lowercase().contains(q)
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
                .fillMaxHeight(0.68f)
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
                    .padding(horizontal = 16.dp, vertical = 9.dp),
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

            // 2. Icon Action Toolbar Row (★  ↓  [🖋️]  |\   ...   🎛️  🔍  +  ×)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    // Favorites ★
                    BrushLibTopIconBtn(
                        active = viewMode == "favorites",
                        palette = palette,
                        onClick = { viewMode = if (viewMode == "favorites") "families" else "favorites" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(18.dp)) {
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
                    // Import .ABR ↓
                    BrushLibTopIconBtn(
                        active = false,
                        palette = palette,
                        onClick = onImportAbr,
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
                    // Studio Families (active coral-tinted circle matching screenshot)
                    BrushLibTopIconBtn(
                        active = viewMode == "families",
                        palette = palette,
                        onClick = { viewMode = "families" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(18.dp)) {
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
                    // All Brushes |\\
                    BrushLibTopIconBtn(
                        active = viewMode == "all",
                        palette = palette,
                        onClick = { viewMode = if (viewMode == "all") "families" else "all" },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val sw = 1.6.dp.toPx()
                            drawLine(c, Offset(size.width * 0.22f, size.height * 0.18f), Offset(size.width * 0.22f, size.height * 0.82f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.46f, size.height * 0.22f), Offset(size.width * 0.46f, size.height * 0.82f), sw, StrokeCap.Round)
                            drawLine(c, Offset(size.width * 0.68f, size.height * 0.20f), Offset(size.width * 0.84f, size.height * 0.82f), sw, StrokeCap.Round)
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    // Coral Sliders (Brush Studio)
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
                            if (!searchOpen) search = ""
                        },
                    ) { c ->
                        Canvas(modifier = Modifier.size(17.dp)) {
                            val sw = 1.6.dp.toPx()
                            drawCircle(c, size.minDimension * 0.31f, Offset(size.width * 0.44f, size.height * 0.44f), style = Stroke(sw))
                            drawLine(c, Offset(size.width * 0.68f, size.height * 0.68f), Offset(size.width * 0.88f, size.height * 0.88f), sw, StrokeCap.Round)
                        }
                    }
                    // + Custom Tip & Grain Creator
                    BrushLibTopIconBtn(
                        active = false,
                        palette = palette,
                        onClick = onOpenTipGrain,
                    ) { c ->
                        Canvas(modifier = Modifier.size(16.dp)) {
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

            // Smoothly expandable Search Bar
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
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                ) {
                    if (search.isEmpty()) {
                        Text("Search 61+ brushes...", fontSize = 12.5.sp, color = palette.textSecondary)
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

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp)
                    .height(0.8.dp)
                    .background(palette.border.copy(alpha = 0.75f)),
            )

            // 3. Main Scrollable List (Accordion Families OR Flat Search / Favorites / All)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                if (viewMode == "families" && search.isBlank()) {
                    items(familyGroups, key = { it.id }) { grp ->
                        val isExpanded = expandedFamilyId == grp.id
                        val familyBrushes = grp.brushIds.mapNotNull { allLookupById[it] }
                        val familyVariants = remember(grp.id, familyBrushes) {
                            familyBrushes.flatMap { StudioCatalog.variantsFor(it.id) }
                        }
                        val totalPresets = (familyBrushes.size + familyVariants.size).coerceAtLeast(familyBrushes.size)
                        val hasActive = familyBrushes.any { it.id == state.activeBrush.brushId }
                        val activeRowHighlight by animateColorAsState(
                            targetValue = when {
                                hasActive -> if (palette.isDark) Color(0xFF2D201E) else Color(0xFFFCEEE9)
                                isExpanded -> palette.surfaceMuted.copy(alpha = 0.45f)
                                else -> Color.Transparent
                            },
                            animationSpec = tween(durationMillis = 180),
                            label = "familyRowBg",
                        )
                        val subtitleFeatured = grp.featuredLabel.ifEmpty { familyBrushes.firstOrNull()?.label ?: "" }

                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(activeRowHighlight)
                                    .clickable {
                                        expandedFamilyId = if (isExpanded) null else grp.id
                                    }
                                    .padding(horizontal = 16.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                BrushFamilyToolSilhouette(
                                    kind = grp.iconKind,
                                    color = if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20),
                                    isDark = palette.isDark,
                                    active = hasActive || isExpanded,
                                )
                                Spacer(Modifier.width(14.dp))
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Text(
                                        text = grp.title,
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.textPrimary,
                                        maxLines = 1,
                                    )
                                    Text(
                                        text = "$totalPresets · $subtitleFeatured",
                                        fontSize = 11.5.sp,
                                        color = palette.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                BrushStrokeWavePreview(
                                    kind = grp.previewKind,
                                    isDark = palette.isDark,
                                    modifier = Modifier
                                        .width(114.dp)
                                        .height(28.dp),
                                )
                                Spacer(Modifier.width(10.dp))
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

                            // Smooth animated accordion for inline brushes & sub-variants
                            AnimatedVisibility(
                                visible = isExpanded,
                                enter = expandVertically(animationSpec = spring(dampingRatio = 0.86f, stiffness = 480f)) + fadeIn(tween(140)),
                                exit = shrinkVertically(animationSpec = tween(150)) + fadeOut(tween(110)),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(palette.surfaceMuted.copy(alpha = 0.52f))
                                        .padding(horizontal = 12.dp, vertical = 7.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    familyBrushes.forEach { entry ->
                                        BrushLibraryEntryRow(
                                            entry = entry,
                                            selected = state.activeBrush.brushId == entry.id,
                                            isFavorite = entry.id in state.favoriteBrushIds,
                                            palette = palette,
                                            previewKind = grp.previewKind,
                                            onSelect = { onSelectBrush(entry.id) },
                                            onToggleFavorite = { onToggleFavorite(entry.id) },
                                        )
                                        val entryVariants = StudioCatalog.variantsFor(entry.id)
                                        if (entryVariants.isNotEmpty()) {
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .horizontalScroll(rememberScrollState())
                                                    .padding(start = 6.dp, bottom = 2.dp),
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                entryVariants.forEach { variant ->
                                                    StudioChip(
                                                        label = variant.label,
                                                        selected = state.activeVariantId == variant.id,
                                                        palette = palette,
                                                        onClick = { onSelectVariant(variant) },
                                                        modifier = Modifier,
                                                    )
                                                }
                                            }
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
                    if (flatBrushes.isEmpty()) {
                        item {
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
                        items(flatBrushes, key = { it.id }) { entry ->
                            val previewKind = when (entry.id) {
                                "pencil" -> "pencil"
                                "pen", "ink" -> "ink"
                                "marker" -> "marker"
                                "pastel", "charcoal", "crayon" -> "pastel"
                                "water", "clear_water", "water_lift", "waterSurface" -> "watercolor"
                                "airbrush", "splatter" -> "airbrush"
                                "blend" -> "blend"
                                else -> "paint"
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 3.dp),
                            ) {
                                BrushLibraryEntryRow(
                                    entry = entry,
                                    selected = state.activeBrush.brushId == entry.id,
                                    isFavorite = entry.id in state.favoriteBrushIds,
                                    palette = palette,
                                    previewKind = previewKind,
                                    onSelect = { onSelectBrush(entry.id) },
                                    onToggleFavorite = { onToggleFavorite(entry.id) },
                                )
                            }
                        }
                    }
                }

                // Imported multi-tip .ABR packs & Watch Folder section
                item(key = "imported_abr_section") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Imported .ABR Brushes (${state.importedAbrBrushes.size})",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textSecondary,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StudioChip(
                                    label = "Scan Folder",
                                    selected = false,
                                    palette = palette,
                                    onClick = onScanWatchFolder,
                                    modifier = Modifier,
                                )
                                StudioChip(
                                    label = "+ .ABR",
                                    selected = false,
                                    palette = palette,
                                    onClick = onImportAbr,
                                    modifier = Modifier,
                                )
                            }
                        }
                        if (state.importedAbrBrushes.isNotEmpty()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                state.importedAbrBrushes.forEach { abr ->
                                    StudioChip(
                                        label = abr.label,
                                        selected = state.activeImportedAbrId == abr.id && state.customTipActive,
                                        palette = palette,
                                        onClick = { onSelectImportedAbr(abr) },
                                        modifier = Modifier,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 4. Pinned Bottom Utility Footer: [ Smudge | Eraser ] (matches Chrome_123331)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(0.8.dp)
                    .background(palette.border.copy(alpha = 0.8f)),
            )
            val smudgeActive = state.activeBrush.brushId == "blend"
            val eraserActive = state.activeBrush.brushId == "eraser"
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // Smudge button (warm coral soft tint)
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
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
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.accent,
                    )
                }

                // Eraser button
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(
                            if (eraserActive) palette.accentSoft else Color.Transparent,
                        )
                        .border(
                            1.dp,
                            if (eraserActive) palette.accent.copy(alpha = 0.55f) else Color.Transparent,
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
                        fontSize = 14.sp,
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
            .size(36.dp)
            .clip(CircleShape)
            .background(if (active) palette.accentSoft else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        icon(if (active) palette.accent else palette.textPrimary.copy(alpha = 0.82f))
    }
}

@Composable
private fun BrushLibraryEntryRow(
    entry: BrushCatalogEntry,
    selected: Boolean,
    isFavorite: Boolean,
    palette: StudioPalette,
    previewKind: String,
    onSelect: () -> Unit,
    onToggleFavorite: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(13.dp))
            .background(if (selected) palette.accentSoft else palette.panelStrong)
            .border(
                1.dp,
                if (selected) palette.accent else palette.border.copy(alpha = 0.7f),
                RoundedCornerShape(13.dp),
            )
            .clickable(onClick = onSelect)
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                text = entry.label,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (selected) palette.accent else palette.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = entry.desc,
                fontSize = 10.5.sp,
                color = palette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        BrushStrokeWavePreview(
            kind = previewKind,
            isDark = palette.isDark,
            modifier = Modifier
                .width(74.dp)
                .height(20.dp),
        )
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .clickable(onClick = onToggleFavorite),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.size(14.dp)) {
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
                    drawPath(p, palette.textSecondary.copy(alpha = 0.65f), style = Stroke(1.3.dp.toPx(), join = StrokeJoin.Round))
                }
            }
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
        val ferrule = if (isDark) Color(0xFF3E4554) else Color(0xFFE7E9F0)
        val sheen = if (isDark) Color(0x45FFFFFF) else Color(0xCCFFFFFF)
        val coral = Color(0xFFE85D3F)
        val coloredTipFamily = family == "marker" || family == "paint" || family == "acrylic" || family == "pastel" || family == "water"
        val tipFill = if (accentColor != null && coloredTipFamily) accentColor else ferrule
        val tipStroke = stroke

        fun x(v: Float) = v * sx
        fun y(v: Float) = v * sy
        fun sw(v: Float, cap: StrokeCap = StrokeCap.Butt, join: StrokeJoin = StrokeJoin.Miter) =
            Stroke(width = (v * u).coerceAtLeast(0.8f), cap = cap, join = join)

        when (family) {
            "pencil" -> {
                drawLine(stroke, Offset(x(18f), y(4f)), Offset(x(18f), y(11f)), strokeWidth = 1.7f * u, cap = StrokeCap.Round)
                val lead = Path().apply {
                    moveTo(x(16.2f), y(11f)); lineTo(x(19.8f), y(11f)); lineTo(x(20.8f), y(18f)); lineTo(x(15.2f), y(18f)); close()
                }
                drawPath(lead, stroke)
                val cone = Path().apply {
                    moveTo(x(15.2f), y(18f)); lineTo(x(12.6f), y(26f)); lineTo(x(23.4f), y(26f)); lineTo(x(20.8f), y(18f)); close()
                }
                drawPath(cone, barrel)
                drawPath(cone, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawRect(ferrule, Offset(x(12.6f), y(26f)), Size(x(10.8f), y(10f)))
                drawRect(stroke, Offset(x(12.6f), y(26f)), Size(x(10.8f), y(10f)), style = sw(1.5f))
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(12.6f), y(29.5f)), Offset(x(23.4f), y(29.5f)), strokeWidth = 1f * u)
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(12.6f), y(32.5f)), Offset(x(23.4f), y(32.5f)), strokeWidth = 1f * u)
                drawRoundRect(barrel, Offset(x(12.6f), y(36f)), Size(x(10.8f), y(28f)), CornerRadius(0.8f * u))
                drawRoundRect(stroke, Offset(x(12.6f), y(36f)), Size(x(10.8f), y(28f)), CornerRadius(0.8f * u), style = sw(1.5f))
                drawLine(stroke.copy(alpha = 0.35f), Offset(x(16.2f), y(36f)), Offset(x(16.2f), y(64f)), strokeWidth = 1f * u)
                drawLine(stroke.copy(alpha = 0.35f), Offset(x(19.8f), y(36f)), Offset(x(19.8f), y(64f)), strokeWidth = 1f * u)
                drawLine(sheen.copy(alpha = 0.5f), Offset(x(14.4f), y(38f)), Offset(x(14.4f), y(62f)), strokeWidth = 1.1f * u)
                val clip = Path().apply {
                    moveTo(x(23.4f), y(40f)); lineTo(x(26.2f), y(40f)); lineTo(x(26.2f), y(53f)); lineTo(x(23.4f), y(53f))
                }
                drawPath(clip, ferrule)
                drawPath(clip, stroke, style = sw(1.3f, join = StrokeJoin.Round))
            }
            "rotring", "sketch" -> {
                drawLine(stroke, Offset(x(18f), y(3.5f)), Offset(x(18f), y(11f)), strokeWidth = 1.5f * u, cap = StrokeCap.Round)
                drawRoundRect(stroke, Offset(x(16f), y(11f)), Size(x(4f), y(5f)), CornerRadius(0.6f * u))
                val collar = Path().apply {
                    moveTo(x(14.5f), y(16f)); lineTo(x(21.5f), y(16f)); lineTo(x(22.5f), y(23f)); lineTo(x(13.5f), y(23f)); close()
                }
                drawPath(collar, ferrule)
                drawPath(collar, stroke, style = sw(1.4f, join = StrokeJoin.Round))
                drawRect(ferrule, Offset(x(13f), y(23f)), Size(x(10f), y(7.5f)))
                drawRect(stroke, Offset(x(13f), y(23f)), Size(x(10f), y(7.5f)), style = sw(1.4f))
                drawLine(stroke.copy(alpha = 0.55f), Offset(x(13f), y(25.5f)), Offset(x(23f), y(25.5f)), strokeWidth = 0.9f * u)
                drawLine(stroke.copy(alpha = 0.55f), Offset(x(13f), y(28f)), Offset(x(23f), y(28f)), strokeWidth = 0.9f * u)
                drawRect(if (active) coral else stroke, Offset(x(13f), y(30.5f)), Size(x(10f), y(3.2f)))
                drawRoundRect(barrel, Offset(x(13f), y(33.7f)), Size(x(10f), y(30.3f)), CornerRadius(0.9f * u))
                drawRoundRect(stroke, Offset(x(13f), y(33.7f)), Size(x(10f), y(30.3f)), CornerRadius(0.9f * u), style = sw(1.5f))
                drawLine(sheen.copy(alpha = 0.5f), Offset(x(15.3f), y(36f)), Offset(x(15.3f), y(62f)), strokeWidth = 1.1f * u)
                val clip = Path().apply {
                    moveTo(x(23f), y(36.5f)); lineTo(x(25.8f), y(36.5f)); lineTo(x(25.8f), y(52f)); lineTo(x(23f), y(52f))
                }
                drawPath(clip, ferrule)
                drawPath(clip, stroke, style = sw(1.3f, join = StrokeJoin.Round))
            }
            "ink" -> {
                val nib = Path().apply {
                    moveTo(x(18f), y(5f))
                    cubicTo(x(15.5f), y(14f), x(11f), y(20f), x(11f), y(25f))
                    cubicTo(x(11f), y(29.5f), x(13f), y(33f), x(13.8f), y(36f))
                    lineTo(x(22.2f), y(36f))
                    cubicTo(x(23f), y(33f), x(25f), y(29.5f), x(25f), y(25f))
                    cubicTo(x(25f), y(20f), x(20.5f), y(14f), x(18f), y(5f))
                    close()
                }
                drawPath(nib, ferrule)
                drawPath(nib, stroke, style = sw(1.6f, join = StrokeJoin.Round))
                drawLine(stroke, Offset(x(18f), y(5.5f)), Offset(x(18f), y(21.5f)), strokeWidth = 1.4f * u)
                drawCircle(stroke, 2f * u, Offset(x(18f), y(23.5f)))
                drawRoundRect(ferrule, Offset(x(12.4f), y(36f)), Size(x(11.2f), y(6f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(12.4f), y(36f)), Size(x(11.2f), y(6f)), CornerRadius(1f * u), style = sw(1.5f))
                val body = Path().apply {
                    moveTo(x(12.4f), y(42f)); lineTo(x(23.6f), y(42f)); lineTo(x(24.4f), y(64f)); lineTo(x(11.6f), y(64f)); close()
                }
                drawPath(body, barrel)
                drawPath(body, stroke, style = sw(1.5f))
                drawLine(sheen.copy(alpha = 0.5f), Offset(x(14.8f), y(44f)), Offset(x(14.2f), y(62f)), strokeWidth = 1.2f * u)
            }
            "marker" -> {
                val nib = Path().apply {
                    moveTo(x(12.5f), y(15f)); lineTo(x(23.5f), y(8f)); lineTo(x(23.5f), y(22f)); lineTo(x(12.5f), y(22f)); close()
                }
                drawPath(nib, tipFill)
                drawPath(nib, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.7f), Offset(x(14.8f), y(15.2f)), Offset(x(20.8f), y(11.4f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
                drawRoundRect(ferrule, Offset(x(10.5f), y(22f)), Size(x(15f), y(7f)), CornerRadius(1.5f * u))
                drawRoundRect(stroke, Offset(x(10.5f), y(22f)), Size(x(15f), y(7f)), CornerRadius(1.5f * u), style = sw(1.5f))
                drawRoundRect(barrel, Offset(x(9.5f), y(29f)), Size(x(17f), y(35f)), CornerRadius(2f * u))
                drawRoundRect(stroke, Offset(x(9.5f), y(29f)), Size(x(17f), y(35f)), CornerRadius(2f * u), style = sw(1.6f))
                drawRoundRect(tipFill.copy(alpha = if (accentColor != null) 0.95f else 0.72f), Offset(x(12f), y(36f)), Size(x(12f), y(4.5f)), CornerRadius(1f * u))
                drawRoundRect(tipStroke.copy(alpha = 0.65f), Offset(x(12f), y(36f)), Size(x(12f), y(4.5f)), CornerRadius(1f * u), style = sw(0.6f))
                drawLine(sheen.copy(alpha = 0.45f), Offset(x(12.2f), y(44f)), Offset(x(12.2f), y(61f)), strokeWidth = 1.3f * u, cap = StrokeCap.Round)
            }
            "pastel" -> {
                val stick = Path().apply {
                    moveTo(x(11.5f), y(11.5f)); lineTo(x(24.5f), y(7.5f)); lineTo(x(24.5f), y(27f)); lineTo(x(11.5f), y(27f)); close()
                }
                drawPath(stick, tipFill)
                drawPath(stick, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.7f), Offset(x(14.5f), y(16f)), Offset(x(17.5f), y(14f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
                drawLine(sheen.copy(alpha = 0.7f), Offset(x(15.5f), y(22f)), Offset(x(20.5f), y(19f)), strokeWidth = 1.2f * u, cap = StrokeCap.Round)
                drawRoundRect(barrel, Offset(x(10.5f), y(27f)), Size(x(15f), y(37f)), CornerRadius(1.5f * u))
                drawRoundRect(stroke, Offset(x(10.5f), y(27f)), Size(x(15f), y(37f)), CornerRadius(1.5f * u), style = sw(1.6f))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(10.5f), y(34f)), Offset(x(25.5f), y(34f)), strokeWidth = 1.2f * u)
                drawLine(sheen.copy(alpha = 0.45f), Offset(x(13.2f), y(37f)), Offset(x(13.2f), y(61f)), strokeWidth = 1.2f * u)
            }
            "charcoal" -> {
                val stick = Path().apply {
                    moveTo(x(12.5f), y(9f)); lineTo(x(23.5f), y(6.5f)); lineTo(x(23.5f), y(22f)); lineTo(x(12.5f), y(22f)); close()
                }
                drawPath(stick, if (active) stroke else ferrule)
                drawPath(stick, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(sheen.copy(alpha = 0.55f), Offset(x(15.5f), y(12f)), Offset(x(20f), y(10.8f)), strokeWidth = 1f * u)
                drawRoundRect(barrel, Offset(x(11f), y(22f)), Size(x(14f), y(42f)), CornerRadius(1.4f * u))
                drawRoundRect(stroke, Offset(x(11f), y(22f)), Size(x(14f), y(42f)), CornerRadius(1.4f * u), style = sw(1.6f))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(11f), y(31f)), Offset(x(25f), y(31f)), strokeWidth = 1.1f * u)
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(11f), y(35f)), Offset(x(25f), y(35f)), strokeWidth = 1.1f * u)
                drawLine(sheen.copy(alpha = 0.45f), Offset(x(13.8f), y(25f)), Offset(x(13.8f), y(61f)), strokeWidth = 1.1f * u)
            }
            "water" -> {
                val mop = Path().apply {
                    moveTo(x(18f), y(5f))
                    cubicTo(x(12.8f), y(11.5f), x(10.2f), y(18.8f), x(11.5f), y(25.5f))
                    cubicTo(x(12.2f), y(29f), x(13f), y(31.2f), x(13.4f), y(33f))
                    lineTo(x(22.6f), y(33f))
                    cubicTo(x(23f), y(31.2f), x(23.8f), y(29f), x(24.5f), y(25.5f))
                    cubicTo(x(25.8f), y(18.8f), x(23.2f), y(11.5f), x(18f), y(5f))
                    close()
                }
                drawPath(mop, tipFill.copy(alpha = if (accentColor != null) 0.82f else 0.45f))
                drawPath(mop, tipStroke, style = sw(1.5f, join = StrokeJoin.Round))
                val sheenArc = Path().apply {
                    moveTo(x(15.4f), y(13f))
                    cubicTo(x(13.8f), y(16.5f), x(13.4f), y(20.5f), x(14f), y(24.5f))
                }
                drawPath(sheenArc, sheen.copy(alpha = 0.75f), style = sw(1.3f, cap = StrokeCap.Round))
                drawRoundRect(ferrule, Offset(x(12.6f), y(33f)), Size(x(10.8f), y(8f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(12.6f), y(33f)), Size(x(10.8f), y(8f)), CornerRadius(1f * u), style = sw(1.5f))
                val handle = Path().apply {
                    moveTo(x(12.6f), y(41f)); lineTo(x(23.4f), y(41f)); lineTo(x(21.5f), y(64f)); lineTo(x(14.5f), y(64f)); close()
                }
                drawPath(handle, barrel)
                drawPath(handle, stroke, style = sw(1.5f))
            }
            "airbrush" -> {
                drawCircle((if (active) coral else stroke).copy(alpha = 0.9f), 1.4f * u, Offset(x(18f), y(5.5f)))
                drawCircle(stroke.copy(alpha = 0.65f), 1.0f * u, Offset(x(13.5f), y(9f)))
                drawCircle(stroke.copy(alpha = 0.65f), 1.0f * u, Offset(x(22.5f), y(9f)))
                drawCircle(stroke.copy(alpha = 0.45f), 0.8f * u, Offset(x(11f), y(5f)))
                drawCircle(stroke.copy(alpha = 0.45f), 0.8f * u, Offset(x(25f), y(5f)))
                val nozzle = Path().apply {
                    moveTo(x(16f), y(14f)); lineTo(x(20f), y(14f)); lineTo(x(21.8f), y(25f)); lineTo(x(14.2f), y(25f)); close()
                }
                drawPath(nozzle, ferrule)
                drawPath(nozzle, stroke, style = sw(1.4f, join = StrokeJoin.Round))
                drawRoundRect(ferrule, Offset(x(12.5f), y(25f)), Size(x(11f), y(8f)), CornerRadius(1.2f * u))
                drawRoundRect(stroke, Offset(x(12.5f), y(25f)), Size(x(11f), y(8f)), CornerRadius(1.2f * u), style = sw(1.5f))
                drawRoundRect(barrel, Offset(x(14.5f), y(33f)), Size(x(7f), y(31f)), CornerRadius(2f * u))
                drawRoundRect(stroke, Offset(x(14.5f), y(33f)), Size(x(7f), y(31f)), CornerRadius(2f * u), style = sw(1.5f))
                drawRoundRect(ferrule, Offset(x(21.5f), y(36f)), Size(x(4f), y(8f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(21.5f), y(36f)), Size(x(4f), y(8f)), CornerRadius(1f * u), style = sw(1.2f))
                drawLine(sheen.copy(alpha = 0.5f), Offset(x(16.4f), y(35f)), Offset(x(16.4f), y(61f)), strokeWidth = 1.1f * u)
            }
            "smudge", "blend" -> {
                val stump = Path().apply {
                    moveTo(x(18f), y(6f)); lineTo(x(24.5f), y(29f)); lineTo(x(22.5f), y(64f)); lineTo(x(13.5f), y(64f)); lineTo(x(11.5f), y(29f)); close()
                }
                drawPath(stump, barrel)
                drawPath(stump, stroke, style = sw(1.6f, join = StrokeJoin.Round))
                val tip = Path().apply {
                    moveTo(x(18f), y(6f)); lineTo(x(21f), y(17f)); lineTo(x(15f), y(17f)); close()
                }
                drawPath(tip, (if (active) coral else stroke).copy(alpha = 0.85f))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(12.2f), y(29f)), Offset(x(23.8f), y(29f)), strokeWidth = 1f * u)
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(13.2f), y(42f)), Offset(x(22.8f), y(36f)), strokeWidth = 1f * u)
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(13.5f), y(52f)), Offset(x(22.5f), y(46f)), strokeWidth = 1f * u)
            }
            "eraser" -> {
                val rubber = Path().apply {
                    moveTo(x(9.5f), y(14f)); lineTo(x(20.5f), y(9f)); lineTo(x(26.5f), y(13f)); lineTo(x(26.5f), y(31f)); lineTo(x(9.5f), y(31f)); close()
                }
                drawPath(rubber, ferrule)
                drawPath(rubber, stroke, style = sw(1.5f, join = StrokeJoin.Round))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(20.5f), y(9f)), Offset(x(20.5f), y(31f)), strokeWidth = 1.1f * u)
                drawRoundRect(barrel, Offset(x(9f), y(31f)), Size(x(18f), y(33f)), CornerRadius(2f * u))
                drawRoundRect(stroke, Offset(x(9f), y(31f)), Size(x(18f), y(33f)), CornerRadius(2f * u), style = sw(1.6f))
                drawLine(stroke.copy(alpha = 0.5f), Offset(x(9f), y(38f)), Offset(x(27f), y(38f)), strokeWidth = 1.2f * u)
                drawLine(sheen.copy(alpha = 0.45f), Offset(x(12f), y(41f)), Offset(x(12f), y(61f)), strokeWidth = 1.2f * u)
            }
            "patterns" -> {
                val dotFill = if (active) Color.White else barrel
                drawRoundRect(stroke, Offset(x(9.5f), y(6f)), Size(x(17f), y(52f)), CornerRadius(1.5f * u))
                for (cy in listOf(12f, 18f, 24f, 30f, 36f, 42f, 48f, 54f)) {
                    drawCircle(dotFill, 1.45f * u, Offset(x(13.5f), y(cy)))
                    drawCircle(dotFill.copy(alpha = if (cy.toInt() % 12 == 0) 0.95f else 0.72f), 1.45f * u, Offset(x(18f), y(cy)))
                    drawCircle(dotFill, 1.45f * u, Offset(x(22.5f), y(cy)))
                }
            }
            "fx" -> {
                val star = Path().apply {
                    moveTo(x(18f), y(6f)); lineTo(x(20.4f), y(13.4f)); lineTo(x(27.8f), y(15.8f))
                    lineTo(x(20.4f), y(18.2f)); lineTo(x(18f), y(25.6f)); lineTo(x(15.6f), y(18.2f))
                    lineTo(x(8.2f), y(15.8f)); lineTo(x(15.6f), y(13.4f)); close()
                }
                drawPath(star, if (active) Color(0xFFF5B841) else ferrule)
                drawPath(star, stroke, style = sw(1.2f, join = StrokeJoin.Round))
                drawCircle(stroke.copy(alpha = 0.8f), 2f * u, Offset(x(26.5f), y(9.5f)))
                drawCircle(stroke.copy(alpha = 0.7f), 1.6f * u, Offset(x(9.5f), y(23.5f)))
                drawRect(barrel, Offset(x(16f), y(29f)), Size(x(4f), y(35f)))
                drawRect(stroke, Offset(x(16f), y(29f)), Size(x(4f), y(35f)), style = sw(1.5f))
            }
            else -> {
                // Painting / Acrylic / Oil pointed artist brush
                val tuft = Path().apply {
                    moveTo(x(18f), y(4f))
                    cubicTo(x(15.2f), y(10.5f), x(12f), y(16f), x(12.6f), y(22f))
                    cubicTo(x(13f), y(26.2f), x(13.8f), y(29f), x(14f), y(31f))
                    lineTo(x(22f), y(31f))
                    cubicTo(x(22.2f), y(29f), x(23f), y(26.2f), x(23.4f), y(22f))
                    cubicTo(x(24f), y(16f), x(20.8f), y(10.5f), x(18f), y(4f))
                    close()
                }
                drawPath(tuft, tipFill)
                drawPath(tuft, tipStroke, style = sw(1.4f, join = StrokeJoin.Round))
                val hi = Path().apply {
                    moveTo(x(16.2f), y(11f))
                    cubicTo(x(15.2f), y(14.5f), x(14.8f), y(18f), x(15f), y(21.5f))
                }
                drawPath(hi, sheen.copy(alpha = 0.65f), style = sw(1.1f, cap = StrokeCap.Round))
                drawRoundRect(ferrule, Offset(x(13f), y(31f)), Size(x(10f), y(10f)), CornerRadius(1f * u))
                drawRoundRect(stroke, Offset(x(13f), y(31f)), Size(x(10f), y(10f)), CornerRadius(1f * u), style = sw(1.5f))
                drawLine(stroke.copy(alpha = 0.45f), Offset(x(13f), y(34.5f)), Offset(x(23f), y(34.5f)), strokeWidth = 1.1f * u)
                val handle = Path().apply {
                    moveTo(x(13f), y(41f)); lineTo(x(23f), y(41f)); lineTo(x(22.2f), y(64f)); lineTo(x(13.8f), y(64f)); close()
                }
                drawPath(handle, barrel)
                drawPath(handle, stroke, style = sw(1.5f))
                drawLine(sheen.copy(alpha = 0.45f), Offset(x(15.3f), y(43f)), Offset(x(15.6f), y(62f)), strokeWidth = 1.1f * u)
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

@Composable
private fun BrushStrokeWavePreview(
    kind: String,
    isDark: Boolean,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val ink = if (isDark) Color(0xFFE5E7EB) else Color(0xFF2B2E36)

        if (kind == "watercolor") {
            // Soft feathered periwinkle watercolor wash pill (matches Screenshot_20261230_135900!)
            val cr = CornerRadius(h * 0.48f, h * 0.48f)
            drawRoundRect(
                brush = Brush.linearGradient(
                    colors = listOf(
                        Color(0xFFACC9F6).copy(alpha = 0.40f),
                        Color(0xFF8FB4F2).copy(alpha = 0.56f),
                        Color(0xFFC8DCFA).copy(alpha = 0.48f),
                        Color(0xFF9AC0F5).copy(alpha = 0.42f),
                    ),
                    start = Offset(w * 0.04f, 0f),
                    end = Offset(w * 0.96f, h),
                ),
                topLeft = Offset(w * 0.05f, h * 0.14f),
                size = Size(w * 0.90f, h * 0.72f),
                cornerRadius = cr,
            )
            val bloom = Path().apply {
                moveTo(w * 0.12f, h * 0.68f)
                cubicTo(w * 0.36f, h * 0.32f, w * 0.62f, h * 0.70f, w * 0.88f, h * 0.34f)
            }
            drawPath(bloom, Color(0xFF7CA7EE).copy(alpha = 0.28f), style = Stroke(h * 0.36f, cap = StrokeCap.Round))
            drawPath(bloom, Color(0xFFFFFFFF).copy(alpha = if (isDark) 0.12f else 0.35f), style = Stroke(h * 0.14f, cap = StrokeCap.Round))
            return@Canvas
        }

        if (kind == "airbrush") {
            // Organic splatter / mist constellation along S-arc (matches Screenshot_20261230_135900!)
            for (i in 0..38) {
                val t = i / 38f
                val x = w * (0.06f + t * 0.88f)
                val baseY = h * (0.52f + sin(t * 2.0 * PI).toFloat() * 0.18f)
                val spreadY = (((i * 67 + 13) % 19) - 9) * (h * 0.042f)
                val spreadX = (((i * 29 + 5) % 9) - 4) * 0.65.dp.toPx()
                val radius = when {
                    i % 7 == 0 -> 2.15.dp.toPx()
                    i % 3 == 0 -> 1.35.dp.toPx()
                    else -> 0.78.dp.toPx()
                }
                val a = if (i % 5 == 0) 0.82f else if (i % 2 == 0) 0.56f else 0.36f
                drawCircle(ink.copy(alpha = a), radius, Offset(x + spreadX, (baseY + spreadY).coerceIn(2f, h - 2f)))
            }
            return@Canvas
        }

        val wave = Path().apply {
            moveTo(w * 0.06f, h * 0.52f)
            cubicTo(w * 0.34f, h * 0.84f, w * 0.66f, h * 0.20f, w * 0.94f, h * 0.52f)
        }

        when (kind) {
            "blend" -> {
                // Soft feathered multi-pass dark smudge band (matches Screenshot_20261230_135900!)
                drawPath(wave, ink.copy(alpha = 0.12f), style = Stroke(12.dp.toPx(), cap = StrokeCap.Round))
                drawPath(wave, ink.copy(alpha = 0.26f), style = Stroke(9.2.dp.toPx(), cap = StrokeCap.Round))
                drawPath(wave, ink.copy(alpha = 0.55f), style = Stroke(6.8.dp.toPx(), cap = StrokeCap.Round))
                drawPath(wave, ink.copy(alpha = 0.82f), style = Stroke(4.4.dp.toPx(), cap = StrokeCap.Round))
            }
            "pencil" -> {
                drawPath(wave, ink.copy(alpha = 0.24f), style = Stroke(5.8.dp.toPx(), cap = StrokeCap.Round))
                drawPath(wave, ink.copy(alpha = 0.58f), style = Stroke(3.4.dp.toPx(), cap = StrokeCap.Round))
                for (i in 0..28) {
                    val t = i / 28f
                    val x = w * (0.07f + t * 0.86f)
                    val y = h * (0.52f + sin(t * 2.0 * PI).toFloat() * 0.14f)
                    val jitter = ((i * 37) % 7 - 3) * 0.55.dp.toPx()
                    drawCircle(ink.copy(alpha = 0.45f), 0.95.dp.toPx(), Offset(x, y + jitter))
                }
            }
            "sketch" -> {
                drawPath(wave, ink.copy(alpha = 0.56f), style = Stroke(1.35.dp.toPx(), cap = StrokeCap.Round))
            }
            "pastel" -> {
                drawPath(wave, ink.copy(alpha = 0.22f), style = Stroke(8.dp.toPx(), cap = StrokeCap.Round))
                drawPath(wave, ink.copy(alpha = 0.52f), style = Stroke(5.2.dp.toPx(), cap = StrokeCap.Round))
                for (i in 0..34) {
                    val t = i / 34f
                    val x = w * (0.07f + t * 0.86f)
                    val y = h * (0.52f + sin(t * 2.0 * PI).toFloat() * 0.14f)
                    val jitter = ((i * 53) % 9 - 4) * 0.65.dp.toPx()
                    drawCircle(ink.copy(alpha = 0.36f), 1.15.dp.toPx(), Offset(x, y + jitter))
                }
            }
            "ink" -> {
                drawPath(wave, ink.copy(alpha = 0.92f), style = Stroke(2.2.dp.toPx(), cap = StrokeCap.Round))
            }
            "marker" -> {
                drawPath(wave, ink.copy(alpha = 0.68f), style = Stroke(5.4.dp.toPx(), cap = StrokeCap.Round))
            }
            "paint" -> {
                drawPath(wave, ink.copy(alpha = 0.36f), style = Stroke(8.6.dp.toPx(), cap = StrokeCap.Butt))
                drawPath(wave, ink.copy(alpha = 0.22f), style = Stroke(5.0.dp.toPx(), cap = StrokeCap.Round))
            }
            else -> {
                drawPath(wave, ink.copy(alpha = 0.52f), style = Stroke(3.2.dp.toPx(), cap = StrokeCap.Round))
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
    onSaveCustomPreset: (String, BrushTuningState) -> Unit = { _, _ -> },
) {
    val b = state.activeBrush
    val meta = StudioCatalog.getBrush(b.brushId)
    var showPinInput by remember { mutableStateOf(false) }
    var pinName by remember(b.brushId) { mutableStateOf("${meta.label} ${b.size.roundToInt()}px") }

    StudioModalBackdrop(onDismiss = onClose) {
        Column(
            modifier = Modifier
                .widthIn(max = 400.dp)
                .fillMaxWidth(0.90f)
                .fillMaxHeight(0.72f)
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
                    StudioChip(
                        label = "Tip & Grain",
                        selected = state.customTipActive || state.customGrainActive,
                        palette = palette,
                        onClick = onOpenTipGrain,
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Smooth Curve",
                        selected = false,
                        palette = palette,
                        onClick = onOpenSmoothingCurve,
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

                // Quick-Action Favorite Presets (1-tap Pin & Recall)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Quick Favorites (${state.customBrushPresets.size})",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                    StudioChip(
                        label = if (showPinInput) "Cancel" else "+ Pin Current",
                        selected = showPinInput,
                        palette = palette,
                        onClick = {
                            if (!showPinInput) {
                                pinName = "${meta.label} ${b.size.roundToInt()}px"
                            }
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
                                val clean = pinName.trim().ifBlank { "${meta.label} ${b.size.roundToInt()}px" }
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
                            .horizontalScroll(rememberScrollState())
                            .padding(bottom = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        state.customBrushPresets.forEach { (presetLabel, presetTuning) ->
                            val isMatch = presetTuning.brushId == b.brushId &&
                                kotlin.math.abs(presetTuning.size - b.size) < 1f &&
                                kotlin.math.abs(presetTuning.opacity - b.opacity) < 0.02f
                            StudioChip(
                                label = "★ $presetLabel",
                                selected = isMatch,
                                palette = palette,
                                onClick = { onUpdateBrush(presetTuning) },
                            )
                        }
                    }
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
                        StudioChip(
                            label = fp.label,
                            selected = false,
                            palette = palette,
                            onClick = {
                                onSetStabilizer(fp.stabilizer)
                                onUpdateBrush(b.copy(taper = fp.taper, flow = fp.flow, spacing = fp.spacing))
                            },
                        )
                    }
                }

                // v0.6 Studio Brush Recipes
                Text("Studio Recipes", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioPresets.STUDIO_RECIPES.forEach { rec ->
                        StudioChip(
                            label = rec.label,
                            selected = false,
                            palette = palette,
                            onClick = {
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
                            },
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
                LabeledSlider("Roundness", "${(b.roundness * 100).roundToInt()}%", b.roundness, 0.12f..1f, palette, {
                    onUpdateBrush(b.copy(roundness = it))
                })
                LabeledSlider("Nib Angle", "${b.angleDeg.roundToInt()}°", b.angleDeg, -90f..90f, palette, {
                    onUpdateBrush(b.copy(angleDeg = it))
                })
                LabeledSlider("Scatter", "${(b.scatter * 100).roundToInt()}%", b.scatter, 0f..1f, palette, {
                    onUpdateBrush(b.copy(scatter = it))
                })
                LabeledSlider("Taper", "${(b.taper * 100).roundToInt()}%", b.taper, 0f..1f, palette, {
                    onUpdateBrush(b.copy(taper = it))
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
                LabeledSlider("Paint Load", "${(b.paintLoad * 100).roundToInt()}%", b.paintLoad, 0.15f..1f, palette, {
                    onUpdateBrush(b.copy(paintLoad = it))
                })
                LabeledSlider("Paper Grain", "${(b.grainAmount * 100).roundToInt()}%", b.grainAmount, 0f..1f, palette, {
                    onUpdateBrush(b.copy(grainAmount = it))
                })
                LabeledSlider("Wet Mix", "${(b.wetMix * 100).roundToInt()}%", b.wetMix, 0f..1f, palette, {
                    onUpdateBrush(b.copy(wetMix = it))
                })

                Spacer(Modifier.height(2.dp))
                Text("Stroke Style", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp),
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
