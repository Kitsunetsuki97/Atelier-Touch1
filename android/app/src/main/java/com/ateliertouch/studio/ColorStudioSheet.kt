package com.ateliertouch.studio

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color as AndroidColor
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File
import java.io.FileOutputStream
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private const val DISH_W = 180
private const val DISH_H = 92
private const val KNIFE_RADIUS = 13f
private const val DISH_FILE_NAME = "atelier_porcelain_dish_v1.png"

private val DISH_TUBE_PIGMENTS: List<Pair<String, Int>> = listOf(
    "Titanium White" to 0xFFFAF8F2.toInt(),
    "Cadmium Yellow" to 0xFFF7D12E.toInt(),
    "Vermilion" to 0xFFE8542C.toInt(),
    "Alizarin Crimson" to 0xFFB91C45.toInt(),
    "Ultramarine Blue" to 0xFF1E46B8.toInt(),
    "Cerulean Teal" to 0xFF1A9CB8.toInt(),
    "Viridian Green" to 0xFF19875E.toInt(),
    "Burnt Umber" to 0xFF6B4226.toInt(),
    "Ivory Black" to 0xFF1C1B21.toInt(),
)

private val CURATED_STUDIO_PALETTES: List<SavedPalette> = listOf(
    SavedPalette(
        "curated_portrait",
        "Portrait Skin & Warmth",
        listOf(0xFFFBE5D5.toInt(), 0xFFE8B496.toInt(), 0xFFC78462.toInt(), 0xFF93573E.toInt(), 0xFF563226.toInt(), 0xFF2B1B18.toInt()),
    ),
    SavedPalette(
        "curated_botanical",
        "Botanical Garden",
        listOf(0xFFE7F0DC.toInt(), 0xFF9EC07C.toInt(), 0xFF4F8250.toInt(), 0xFF264E3B.toInt(), 0xFFE07A5F.toInt(), 0xFFF2CC8F.toInt()),
    ),
    SavedPalette(
        "curated_cinematic",
        "Cinematic Teal & Amber",
        listOf(0xFF0E1B24.toInt(), 0xFF1D4E63.toInt(), 0xFF4CA3B0.toInt(), 0xFFF2D0A4.toInt(), 0xFFE07A3F.toInt(), 0xFF8C2F1F.toInt()),
    ),
    SavedPalette(
        "curated_pastel",
        "Soft Chalk Pastel",
        listOf(0xFFFADADD.toInt(), 0xFFFCE7C8.toInt(), 0xFFE2F0CB.toInt(), 0xFFC7E2F0.toInt(), 0xFFD9CFF0.toInt(), 0xFF8E829C.toInt()),
    ),
    SavedPalette(
        "curated_watercolor",
        "Atelier Watercolor",
        listOf(0xFF1E46B8.toInt(), 0xFF1A9CB8.toInt(), 0xFF19875E.toInt(), 0xFFF7D12E.toInt(), 0xFFE8542C.toInt(), 0xFF7B2D5F.toInt()),
    ),
)

// Temperature-oriented color wheel mapping:
// Warm hues (red/orange/yellow ~30 deg) sit at TOP (-90 deg screen angle)
// Cool hues (cyan/blue ~210 deg) sit at BOTTOM (+90 deg screen angle)
private fun hueToWheelAngleRad(hueDeg: Float): Double {
    val shiftedDeg = (hueDeg - 120f + 360f) % 360f
    return shiftedDeg * PI / 180.0
}

private fun wheelAngleRadToHue(rad: Double): Float {
    val deg = (rad * 180.0 / PI).toFloat()
    return ((deg + 120f) % 360f + 360f) % 360f
}

/**
 * Full Atelier Touch v0.6 (Dec 28) Color Studio:
 * - Full non-truncated artist pigment names (maxLines = 2), tone summary, 1-tap previous swap & HEX editor
 * - Always-reachable 7-step Shade & Light Temperature Ramp + Cool/Warm/Dark/Light micro-nudges
 * - 5 Tabs:
 *   1. Tones — 50-swatch matrix, Grayscale, Skin & Earth
 *   2. Wheel — Temperature-oriented circular Warm/Cool Hue Ring + inscribed SV Square + geometric harmony chords & tappable dots + Temperature Shift
 *   3. Mix — Persistent 2D 7-band Kubelka-Munk glazed Porcelain Paint Dish with zero-scroll compact sizing
 *   4. Multi — Real Multi-Color Brush ON/OFF, Gradient | Ribbon | Order Step modes, 2..8 editable KM stops & presets
 *   5. Palettes — Saved Swatches + Color Cards accessibility toggle + Custom Palettes CRUD (+ From Harmony) + Curated Palettes
 */
@Composable
fun ColorStudioSheet(
    state: StudioUiState,
    palette: StudioPalette,
    onSelectTab: (ColorTab) -> Unit,
    onPickColor: (Int) -> Unit,
    onMixPigmentKM: (Int, Int, Float) -> Int,
    onSavePalette: (SavedPalette) -> Unit,
    onDeletePalette: (String) -> Unit,
    onUpdateDishColor: (Int) -> Unit,
    onUpdateMultiColor: (Boolean, Int, List<Int>) -> Unit,
    onToggleSavedSwatch: (Int) -> Unit,
    onToggleColorCardsView: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hsv = remember(state.colorArgb) {
        FloatArray(3).also { AndroidColor.colorToHSV(state.colorArgb, it) }
    }
    var hue by remember { mutableFloatStateOf(hsv[0]) }
    var sat by remember { mutableFloatStateOf(hsv[1]) }
    var valC by remember { mutableFloatStateOf(hsv[2]) }
    var editingHex by remember { mutableStateOf(false) }
    var hexDraft by remember(state.colorArgb) { mutableStateOf(String.format("#%06X", state.colorArgb and 0xFFFFFF)) }

    LaunchedEffect(state.colorArgb) {
        val next = FloatArray(3)
        AndroidColor.colorToHSV(state.colorArgb, next)
        hue = next[0]; sat = next[1]; valC = next[2]
    }

    val colorInfo = remember(state.colorArgb) { StudioColorNaming.describe(state.colorArgb) }
    val ramp = remember(state.colorArgb) { StudioPresets.shadeLightRamp(state.colorArgb) }
    val hexText = remember(state.colorArgb) { String.format("#%06X", state.colorArgb and 0xFFFFFF) }
    val previousColor = remember(state.recentColors, state.colorArgb) {
        state.recentColors.firstOrNull { it != state.colorArgb }
    }

    BoxWithConstraints(modifier = modifier) {
        val compactScreen = maxHeight < 520.dp
        val sheetMaxH = if (compactScreen) (maxHeight - 12.dp).coerceAtLeast(320.dp) else 564.dp

        Column(
            modifier = Modifier
                .width(322.dp)
                .heightIn(max = sheetMaxH)
                .shadow(18.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(horizontal = 12.dp, vertical = if (compactScreen) 8.dp else 11.dp),
            verticalArrangement = Arrangement.spacedBy(if (compactScreen) 5.dp else 7.dp),
        ) {
            // Header: Active + Previous Swap Swatch | FULL Non-Truncated Artist Pigment Name | Done
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(modifier = Modifier.width(42.dp).height(36.dp)) {
                    if (previousColor != null) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(20.dp)
                                .clip(CircleShape)
                                .background(Color(previousColor))
                                .border(1.5.dp, palette.panelStrong, CircleShape)
                                .clickable { onPickColor(previousColor) },
                        )
                    }
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(Color(state.colorArgb))
                            .border(1.5.dp, palette.border, CircleShape),
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    // Dec 28 v0.6: Full readable color name with zero truncation
                    Text(
                        text = colorInfo.name,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        lineHeight = 15.sp,
                        maxLines = 2,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (editingHex) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.accent, RoundedCornerShape(6.dp))
                                    .padding(horizontal = 5.dp, vertical = 2.dp),
                            ) {
                                BasicTextField(
                                    value = hexDraft,
                                    onValueChange = { raw ->
                                        val cleaned = raw.uppercase().filter { it in "#0123456789ABCDEF" }.take(7)
                                        hexDraft = cleaned
                                        StudioColorNaming.parseHexOrNull(cleaned)?.let { onPickColor(it) }
                                    },
                                    singleLine = true,
                                    textStyle = TextStyle(
                                        color = palette.textPrimary,
                                        fontSize = 10.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    cursorBrush = SolidColor(palette.accent),
                                    modifier = Modifier.width(62.dp),
                                )
                                Text(
                                    "OK",
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.accent,
                                    modifier = Modifier.clickable {
                                        StudioColorNaming.parseHexOrNull(hexDraft)?.let { onPickColor(it) }
                                        editingHex = false
                                    },
                                )
                            }
                        } else {
                            Text(
                                text = hexText,
                                fontSize = 9.5.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.accent,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(palette.surfaceMuted)
                                    .clickable {
                                        hexDraft = hexText
                                        editingHex = true
                                    }
                                    .padding(horizontal = 5.dp, vertical = 1.dp),
                            )
                        }
                        Text(
                            text = colorInfo.toneSummary,
                            fontSize = 9.sp,
                            color = palette.textSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                StudioChip("Done", true, palette, onClose)
            }

            // Always-reachable 7-step Shade & Light Ramp (cool shadow -> warm light)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(if (compactScreen) 18.dp else 21.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(8.dp)),
            ) {
                ramp.forEach { c ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .background(Color(c))
                            .clickable { onPickColor(c) },
                    )
                }
            }

            // 4 One-Tap Temperature & Value Micro-Nudges
            if (!compactScreen || state.colorTab != ColorTab.MIX) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    StudioChip("Cool", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = -10f)) }, Modifier.weight(1f))
                    StudioChip("Warm", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = 10f)) }, Modifier.weight(1f))
                    StudioChip("Dark", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = -0.10f)) }, Modifier.weight(1f))
                    StudioChip("Light", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = 0.10f)) }, Modifier.weight(1f))
                }
            }

            // Stacked 5-Tab Bar: Tones | Wheel | Mix | Multi | Palettes
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.surfaceMuted)
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                ColorTab.values().forEach { tab ->
                    val sel = state.colorTab == tab
                    val label = if (tab == ColorTab.MULTI && state.multiColorEnabled) "Multi•" else tab.label
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (sel) palette.panelStrong else Color.Transparent)
                            .clickable { onSelectTab(tab) }
                            .padding(vertical = 5.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 10.sp,
                            fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                            color = if (sel) palette.accent else palette.textSecondary,
                            maxLines = 1,
                        )
                    }
                }
            }

            // Tab Body (Mix tab stays zero-scroll compact; other tabs scroll gracefully if needed)
            val bodyModifier = if (state.colorTab == ColorTab.MIX) {
                Modifier.fillMaxWidth().weight(1f, fill = false)
            } else {
                Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState())
            }
            Box(modifier = bodyModifier) {
                when (state.colorTab) {
                    ColorTab.TONES -> QuickTonesTabContent(palette, onPickColor)
                    ColorTab.WHEEL -> TemperatureColorWheelTab(
                        activeArgb = state.colorArgb,
                        hue = hue,
                        sat = sat,
                        valC = valC,
                        palette = palette,
                        compact = compactScreen,
                        onHueChange = { h ->
                            hue = h
                            onPickColor(AndroidColor.HSVToColor(floatArrayOf(h, sat, valC)))
                        },
                        onSvChange = { s, v ->
                            sat = s; valC = v
                            onPickColor(AndroidColor.HSVToColor(floatArrayOf(hue, s, v)))
                        },
                        onPickColor = onPickColor,
                        onSaveHarmonyPalette = { kind, cols ->
                            onSavePalette(
                                SavedPalette(
                                    "h_${System.currentTimeMillis()}",
                                    "${colorInfo.name} (${kind.label})",
                                    cols,
                                ),
                            )
                        },
                    )
                    ColorTab.MIX -> PorcelainMixingDishContent(
                        activeArgb = state.colorArgb,
                        dishArgb = state.dishMixedArgb,
                        palette = palette,
                        compact = compactScreen,
                        onMixKM = onMixPigmentKM,
                        onUpdateDish = onUpdateDishColor,
                        onPickColor = onPickColor,
                        onSaveMixedSwatch = { mixed ->
                            onToggleSavedSwatch(mixed)
                        },
                    )
                    ColorTab.MULTI -> MultiColorBrushTabContent(
                        activeArgb = state.colorArgb,
                        hue = hue,
                        sat = sat,
                        valC = valC,
                        enabled = state.multiColorEnabled,
                        mode = state.multiColorMode,
                        stops = state.multiColorStops,
                        palette = palette,
                        onUpdateMultiColor = onUpdateMultiColor,
                        onPickColor = onPickColor,
                    )
                    ColorTab.PALETTES -> PalettesTabContent(
                        palettes = state.savedPalettes,
                        savedSwatches = state.savedSwatches,
                        colorCardsView = state.colorCardsView,
                        activeColor = state.colorArgb,
                        colorName = colorInfo.name,
                        palette = palette,
                        onPickColor = onPickColor,
                        onToggleSavedSwatch = onToggleSavedSwatch,
                        onToggleColorCardsView = onToggleColorCardsView,
                        onSavePalette = onSavePalette,
                        onDeletePalette = onDeletePalette,
                    )
                }
            }

            // Recent Colors Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Recent", fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                state.recentColors.take(8).forEach { c ->
                    Box(
                        modifier = Modifier
                            .size(21.dp)
                            .clip(CircleShape)
                            .background(Color(c))
                            .border(if (c == state.colorArgb) 2.dp else 1.dp, if (c == state.colorArgb) palette.accent else palette.border, CircleShape)
                            .clickable { onPickColor(c) },
                    )
                }
            }
        }
    }
}

@Composable
private fun QuickTonesTabContent(palette: StudioPalette, onPickColor: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp)),
        ) {
            for (r in 0 until 5) {
                Row(modifier = Modifier.fillMaxWidth().height(25.dp)) {
                    for (c in 0 until 10) {
                        val argb = StudioPresets.QUICK_TONES_MATRIX[r * 10 + c]
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .background(Color(argb))
                                .clickable { onPickColor(argb) },
                        )
                    }
                }
            }
        }
        Text("Neutral Grayscale", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
        Row(
            modifier = Modifier.fillMaxWidth().height(21.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
        ) {
            StudioPresets.GRAYSCALE_BAR.forEach { argb ->
                Box(Modifier.weight(1f).fillMaxHeight().background(Color(argb)).clickable { onPickColor(argb) })
            }
        }
        Text("Skin & Earth", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
        Row(
            modifier = Modifier.fillMaxWidth().height(21.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
        ) {
            StudioPresets.SKIN_EARTH_BAR.forEach { argb ->
                Box(Modifier.weight(1f).fillMaxHeight().background(Color(argb)).clickable { onPickColor(argb) })
            }
        }
    }
}

/**
 * Dec 28 v0.6 Temperature-Oriented Circular Color Wheel:
 * - Warm hues (red/orange/yellow) oriented at TOP, Cool hues (cyan/blue) at BOTTOM
 * - Warm / Cool perimeter temperature arcs
 * - Inscribed Saturation/Value square
 * - Subtle dashed geometric harmony chords behind the square + tappable harmony dots on the ring
 * - Temperature Shift micro-slider + 6 Color Harmony modes + Save Harmony Set
 */
@Composable
private fun TemperatureColorWheelTab(
    activeArgb: Int,
    hue: Float,
    sat: Float,
    valC: Float,
    palette: StudioPalette,
    compact: Boolean,
    onHueChange: (Float) -> Unit,
    onSvChange: (Float, Float) -> Unit,
    onPickColor: (Int) -> Unit,
    onSaveHarmonyPalette: (ColorHarmonyKind, List<Int>) -> Unit,
) {
    var harmonyKind by remember { mutableStateOf(ColorHarmonyKind.ANALOGOUS) }
    val harmonyColors = remember(activeArgb, harmonyKind) {
        StudioColorHarmonies.generate(activeArgb, harmonyKind)
    }
    val harmonyHues = remember(harmonyColors) {
        harmonyColors.map { c ->
            FloatArray(3).also { AndroidColor.colorToHSV(c, it) }[0]
        }
    }
    var tempShift by remember { mutableFloatStateOf(0f) }

    val wheelDp = if (compact) 168.dp else 196.dp
    val latestHue by rememberUpdatedState(hue)
    val latestSat by rememberUpdatedState(sat)
    val latestVal by rememberUpdatedState(valC)
    val latestHarmonyColors by rememberUpdatedState(harmonyColors)
    val latestHarmonyHues by rememberUpdatedState(harmonyHues)

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Warm label at top, Circular Wheel + Inscribed SV Square, Cool label at bottom
        Box(
            modifier = Modifier
                .size(wheelDp)
                .pointerInput(Unit) {
                    var dragTarget = 0 // 1 = ring, 2 = svSquare
                    detectTapGestures { pos ->
                        val w = size.width.toFloat()
                        val h = size.height.toFloat()
                        val cx = w * 0.5f
                        val cy = h * 0.5f
                        val outerR = min(w, h) * 0.45f
                        val ringW = outerR * 0.24f
                        val innerR = outerR - ringW
                        val midRingR = (outerR + innerR) * 0.5f

                        // First check if tapping any harmony partner dot on the ring
                        for (i in 1 until latestHarmonyHues.size) {
                            val ang = hueToWheelAngleRad(latestHarmonyHues[i])
                            val hx = cx + (cos(ang) * midRingR).toFloat()
                            val hy = cy + (sin(ang) * midRingR).toFloat()
                            if (hypot(pos.x - hx, pos.y - hy) <= ringW * 0.85f) {
                                latestHarmonyColors.getOrNull(i)?.let { onPickColor(it) }
                                return@detectTapGestures
                            }
                        }

                        val dx = pos.x - cx
                        val dy = pos.y - cy
                        val dist = hypot(dx, dy)
                        val sqHalf = innerR * 0.65f
                        if (dist >= innerR - 6f && dist <= outerR + 12f) {
                            onHueChange(wheelAngleRadToHue(atan2(dy.toDouble(), dx.toDouble())))
                        } else if (pos.x in (cx - sqHalf - 6f)..(cx + sqHalf + 6f) && pos.y in (cy - sqHalf - 6f)..(cy + sqHalf + 6f)) {
                            val ns = ((pos.x - (cx - sqHalf)) / (sqHalf * 2f)).coerceIn(0f, 1f)
                            val nv = (1f - (pos.y - (cy - sqHalf)) / (sqHalf * 2f)).coerceIn(0f, 1f)
                            onSvChange(ns, nv)
                        }
                    }
                }
                .pointerInput(Unit) {
                    var dragTarget = 0
                    detectDragGestures(
                        onDragStart = { pos ->
                            val w = size.width.toFloat()
                            val h = size.height.toFloat()
                            val cx = w * 0.5f
                            val cy = h * 0.5f
                            val outerR = min(w, h) * 0.45f
                            val ringW = outerR * 0.24f
                            val innerR = outerR - ringW
                            val dist = hypot(pos.x - cx, pos.y - cy)
                            dragTarget = if (dist >= innerR - 4f) 1 else 2
                        },
                        onDragEnd = { dragTarget = 0 },
                        onDragCancel = { dragTarget = 0 },
                    ) { change, _ ->
                        change.consume()
                        val pos = change.position
                        val w = size.width.toFloat()
                        val h = size.height.toFloat()
                        val cx = w * 0.5f
                        val cy = h * 0.5f
                        val outerR = min(w, h) * 0.45f
                        val ringW = outerR * 0.24f
                        val innerR = outerR - ringW
                        val sqHalf = innerR * 0.65f
                        if (dragTarget == 1) {
                            onHueChange(wheelAngleRadToHue(atan2((pos.y - cy).toDouble(), (pos.x - cx).toDouble())))
                        } else if (dragTarget == 2) {
                            val ns = ((pos.x - (cx - sqHalf)) / (sqHalf * 2f)).coerceIn(0f, 1f)
                            val nv = (1f - (pos.y - (cy - sqHalf)) / (sqHalf * 2f)).coerceIn(0f, 1f)
                            onSvChange(ns, nv)
                        }
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width * 0.5f
                val cy = size.height * 0.5f
                val outerR = min(size.width, size.height) * 0.45f
                val ringW = outerR * 0.24f
                val innerR = outerR - ringW
                val midRingR = (outerR + innerR) * 0.5f

                // Perimeter Warm (top) & Cool (bottom) subtle temperature guide arcs
                val arcR = outerR + 4.dp.toPx()
                drawArc(
                    color = Color(0xFFE85D3F).copy(alpha = 0.45f),
                    startAngle = -150f,
                    sweepAngle = 120f,
                    useCenter = false,
                    topLeft = Offset(cx - arcR, cy - arcR),
                    size = Size(arcR * 2f, arcR * 2f),
                    style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
                )
                drawArc(
                    color = Color(0xFF2563EB).copy(alpha = 0.45f),
                    startAngle = 30f,
                    sweepAngle = 120f,
                    useCenter = false,
                    topLeft = Offset(cx - arcR, cy - arcR),
                    size = Size(arcR * 2f, arcR * 2f),
                    style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
                )

                // Temperature-oriented circular Hue Ring (72 smooth segments)
                val segs = 72
                val sweep = 360f / segs + 1.2f
                for (i in 0 until segs) {
                    val screenDeg = (i * 360f / segs)
                    val hDeg = ((screenDeg + 120f) % 360f + 360f) % 360f
                    val segColor = Color(AndroidColor.HSVToColor(floatArrayOf(hDeg, 0.92f, 0.96f)))
                    drawArc(
                        color = segColor,
                        startAngle = screenDeg,
                        sweepAngle = sweep,
                        useCenter = false,
                        topLeft = Offset(cx - midRingR, cy - midRingR),
                        size = Size(midRingR * 2f, midRingR * 2f),
                        style = Stroke(width = ringW),
                    )
                }

                // Subtle dashed geometric harmony chords behind the inscribed SV square
                if (harmonyHues.size >= 2) {
                    val chordDash = PathEffect.dashPathEffect(floatArrayOf(5f, 5f), 0f)
                    val pts = harmonyHues.map { hh ->
                        val a = hueToWheelAngleRad(hh)
                        Offset(cx + (cos(a) * midRingR).toFloat(), cy + (sin(a) * midRingR).toFloat())
                    }
                    for (i in 1 until pts.size) {
                        drawLine(
                            color = palette.textSecondary.copy(alpha = 0.35f),
                            start = pts[0],
                            end = pts[i],
                            strokeWidth = 1.2.dp.toPx(),
                            pathEffect = chordDash,
                        )
                    }
                    if (pts.size >= 3) {
                        for (i in 1 until pts.size - 1) {
                            drawLine(
                                color = palette.textSecondary.copy(alpha = 0.22f),
                                start = pts[i],
                                end = pts[i + 1],
                                strokeWidth = 1.dp.toPx(),
                                pathEffect = chordDash,
                            )
                        }
                    }
                }

                // Inscribed SV Square
                val sqHalf = innerR * 0.65f
                val sqLeft = cx - sqHalf
                val sqTop = cy - sqHalf
                val sqSize = sqHalf * 2f
                val baseHueCol = Color(AndroidColor.HSVToColor(floatArrayOf(hue, 1f, 1f)))
                drawRoundRect(
                    brush = Brush.horizontalGradient(listOf(Color.White, baseHueCol), startX = sqLeft, endX = sqLeft + sqSize),
                    topLeft = Offset(sqLeft, sqTop),
                    size = Size(sqSize, sqSize),
                    cornerRadius = CornerRadius(6.dp.toPx()),
                )
                drawRoundRect(
                    brush = Brush.verticalGradient(listOf(Color.Transparent, Color.Black), startY = sqTop, endY = sqTop + sqSize),
                    topLeft = Offset(sqLeft, sqTop),
                    size = Size(sqSize, sqSize),
                    cornerRadius = CornerRadius(6.dp.toPx()),
                )
                drawRoundRect(
                    color = palette.border,
                    topLeft = Offset(sqLeft, sqTop),
                    size = Size(sqSize, sqSize),
                    cornerRadius = CornerRadius(6.dp.toPx()),
                    style = Stroke(1.dp.toPx()),
                )

                // SV Thumb
                val svX = sqLeft + sat * sqSize
                val svY = sqTop + (1f - valC) * sqSize
                drawCircle(Color(activeArgb), 6.dp.toPx(), Offset(svX, svY))
                drawCircle(Color.White, 6.5.dp.toPx(), Offset(svX, svY), style = Stroke(2.dp.toPx()))
                drawCircle(Color.Black.copy(alpha = 0.35f), 7.5.dp.toPx(), Offset(svX, svY), style = Stroke(1.dp.toPx()))

                // Tappable Harmony Partner Dots on the Hue Ring
                for (i in 1 until harmonyHues.size) {
                    val ang = hueToWheelAngleRad(harmonyHues[i])
                    val hx = cx + (cos(ang) * midRingR).toFloat()
                    val hy = cy + (sin(ang) * midRingR).toFloat()
                    val partnerCol = Color(harmonyColors.getOrElse(i) { activeArgb })
                    drawCircle(partnerCol, 5.dp.toPx(), Offset(hx, hy))
                    drawCircle(Color.White, 5.5.dp.toPx(), Offset(hx, hy), style = Stroke(1.6.dp.toPx()))
                }

                // Active Hue Ring Thumb
                val activeAng = hueToWheelAngleRad(hue)
                val tx = cx + (cos(activeAng) * midRingR).toFloat()
                val ty = cy + (sin(activeAng) * midRingR).toFloat()
                drawCircle(baseHueCol, 7.dp.toPx(), Offset(tx, ty))
                drawCircle(Color.White, 7.5.dp.toPx(), Offset(tx, ty), style = Stroke(2.4.dp.toPx()))
                drawCircle(Color.Black.copy(alpha = 0.35f), 8.5.dp.toPx(), Offset(tx, ty), style = Stroke(1.dp.toPx()))
            }

            Text(
                "WARM",
                fontSize = 8.sp,
                fontWeight = FontWeight.Bold,
                color = Color(0xFFE85D3F),
                modifier = Modifier.align(Alignment.TopCenter),
            )
            Text(
                "COOL",
                fontSize = 8.sp,
                fontWeight = FontWeight.Bold,
                color = Color(0xFF2563EB),
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }

        // Temperature Shift Micro-Slider
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("Cool", fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF2563EB))
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(14.dp)
                    .clip(RoundedCornerShape(7.dp))
                    .background(
                        Brush.horizontalGradient(
                            listOf(Color(0xFF2563EB), Color(0xFF94A3B8), Color(0xFFE85D3F)),
                        ),
                    )
                    .pointerInput(activeArgb) {
                        detectTapGestures { pos ->
                            val norm = ((pos.x / size.width.coerceAtLeast(1)) * 2f - 1f).coerceIn(-1f, 1f)
                            tempShift = norm
                            onPickColor(StudioPresets.nudgeColor(activeArgb, dHue = norm * 16f))
                        }
                    }
                    .pointerInput(activeArgb) {
                        detectDragGestures(
                            onDragEnd = { tempShift = 0f },
                            onDragCancel = { tempShift = 0f },
                        ) { change, _ ->
                            change.consume()
                            val norm = ((change.position.x / size.width.coerceAtLeast(1)) * 2f - 1f).coerceIn(-1f, 1f)
                            tempShift = norm
                            onPickColor(StudioPresets.nudgeColor(activeArgb, dHue = norm * 12f))
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val tx = ((tempShift + 1f) * 0.5f) * size.width
                    drawCircle(Color.White, 5.5.dp.toPx(), Offset(tx, size.height * 0.5f))
                    drawCircle(Color.Black.copy(alpha = 0.25f), 5.5.dp.toPx(), Offset(tx, size.height * 0.5f), style = Stroke(1.dp.toPx()))
                }
            }
            Text("Warm", fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFE85D3F))
        }

        // Interactive 6-mode Color Harmonies
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Color Harmony", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
            Text(
                "+ Save Set",
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent,
                modifier = Modifier.clickable { onSaveHarmonyPalette(harmonyKind, harmonyColors) },
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            ColorHarmonyKind.values().forEach { k ->
                val sel = harmonyKind == k
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(7.dp))
                        .background(if (sel) palette.accent else palette.surfaceMuted)
                        .clickable { harmonyKind = k }
                        .padding(vertical = 4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = k.label,
                        fontSize = 8.5.sp,
                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                        color = if (sel) Color.White else palette.textSecondary,
                        maxLines = 1,
                    )
                }
            }
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            harmonyColors.forEach { c ->
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(22.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(c))
                        .border(if (c == activeArgb) 2.dp else 1.dp, if (c == activeArgb) palette.accent else palette.border, RoundedCornerShape(6.dp))
                        .clickable { onPickColor(c) },
                )
            }
        }
    }
}

/**
 * Interactive Glazed Porcelain Paint Mixing Dish (Dec 28 v0.6):
 * - Real 2D wet pigment pixel buffer with 7-band Kubelka-Munk spectral mixing
 * - Persisted automatically to internal storage so mixed paint survives closing/reopening
 * - Compact zero-scroll sizing on short/landscape screens
 */
@Composable
private fun PorcelainMixingDishContent(
    activeArgb: Int,
    dishArgb: Int,
    palette: StudioPalette,
    compact: Boolean,
    onMixKM: (Int, Int, Float) -> Int,
    onUpdateDish: (Int) -> Unit,
    onPickColor: (Int) -> Unit,
    onSaveMixedSwatch: (Int) -> Unit,
) {
    val context = LocalContext.current
    val dishFile = remember(context) { File(context.filesDir, DISH_FILE_NAME) }

    var mode by remember { mutableStateOf("paint") } // paint | swirl | pick
    var selectedWellIndex by remember { mutableIntStateOf(4) } // Ultramarine Blue default
    var waterDilute by remember { mutableStateOf(false) }
    var hasPaintOnDish by remember { mutableStateOf(false) }
    var mixedPreviewArgb by remember { mutableIntStateOf(dishArgb) }
    var loupeNorm by remember { mutableStateOf<Pair<Float, Float>?>(null) }
    var dishRevision by remember { mutableIntStateOf(0) }

    val pixels = remember { IntArray(DISH_W * DISH_H) }
    val dishBitmap = remember { Bitmap.createBitmap(DISH_W, DISH_H, Bitmap.Config.ARGB_8888) }
    var loadedPigment by remember { mutableStateOf<Int?>(null) }
    var lastDishPt by remember { mutableStateOf<Offset?>(null) }

    // Load persisted Porcelain Dish paint pixels on mount
    LaunchedEffect(dishFile) {
        if (dishFile.exists()) {
            runCatching {
                val decoded = BitmapFactory.decodeFile(dishFile.absolutePath)
                if (decoded != null && decoded.width == DISH_W && decoded.height == DISH_H) {
                    decoded.getPixels(pixels, 0, DISH_W, 0, 0, DISH_W, DISH_H)
                    dishBitmap.setPixels(pixels, 0, DISH_W, 0, 0, DISH_W, DISH_H)
                    var anyPaint = false
                    for (px in pixels) {
                        if (((px ushr 24) and 0xFF) > 16) {
                            anyPaint = true
                            break
                        }
                    }
                    hasPaintOnDish = anyPaint
                    dishRevision++
                }
                decoded?.recycle()
            }
        }
    }

    fun persistDishNow() {
        runCatching {
            FileOutputStream(dishFile).use { fos ->
                dishBitmap.compress(Bitmap.CompressFormat.PNG, 100, fos)
            }
        }
    }

    val wells = remember(activeArgb) {
        DISH_TUBE_PIGMENTS + ("Mine" to activeArgb)
    }
    val selectedWellArgb = wells.getOrElse(selectedWellIndex) { "Mine" to activeArgb }.second
    val selectedWellName = wells.getOrElse(selectedWellIndex) { "Mine" to activeArgb }.first

    fun sampleDishPigment(gx: Float, gy: Float): Int? {
        var sumR = 0f; var sumG = 0f; var sumB = 0f; var sumW = 0f
        val ix = gx.roundToInt(); val iy = gy.roundToInt()
        for (dy in -3..3) {
            for (dx in -3..3) {
                val px = (ix + dx).coerceIn(0, DISH_W - 1)
                val py = (iy + dy).coerceIn(0, DISH_H - 1)
                val c = pixels[py * DISH_W + px]
                val a = ((c ushr 24) and 0xFF) / 255f
                if (a > 0.12f) {
                    sumR += ((c shr 16) and 0xFF) * a
                    sumG += ((c shr 8) and 0xFF) * a
                    sumB += (c and 0xFF) * a
                    sumW += a
                }
            }
        }
        if (sumW < 0.22f) return null
        val r = (sumR / sumW).roundToInt().coerceIn(0, 255)
        val g = (sumG / sumW).roundToInt().coerceIn(0, 255)
        val b = (sumB / sumW).roundToInt().coerceIn(0, 255)
        return (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    }

    fun applyDishStroke(x0: Float, y0: Float, x1: Float, y1: Float, isSwirlOnly: Boolean, wellColor: Int) {
        val dist = hypot(x1 - x0, y1 - y0)
        val stepLen = max(1.8f, KNIFE_RADIUS * 0.22f)
        val steps = max(1, ceil(dist / stepLen).toInt())
        val angle = if (dist > 0.5f) atan2(y1 - y0, x1 - x0) else 0f
        val perpX = -sin(angle)
        val perpY = cos(angle)

        var loaded = loadedPigment
        for (s in 0..steps) {
            val t = if (steps == 0) 1f else s.toFloat() / steps
            val cx = x0 + (x1 - x0) * t
            val cy = y0 + (y1 - y0) * t

            val under = sampleDishPigment(cx, cy)
            if (isSwirlOnly) {
                if (loaded == null) {
                    if (under != null) loaded = under else continue
                } else if (under != null) {
                    loaded = KubelkaMunkSpectral.mixArgb(loaded, under, if (waterDilute) 0.44f else 0.34f)
                }
            } else {
                if (loaded == null) loaded = wellColor
                if (under != null) {
                    loaded = KubelkaMunkSpectral.mixArgb(loaded, under, if (waterDilute) 0.32f else 0.22f)
                }
            }

            val curLoaded = loaded ?: continue
            val lR = (curLoaded shr 16) and 0xFF
            val lG = (curLoaded shr 8) and 0xFF
            val lB = curLoaded and 0xFF

            val minX = max(0, floor(cx - KNIFE_RADIUS).toInt())
            val maxX = min(DISH_W - 1, ceil(cx + KNIFE_RADIUS).toInt())
            val minY = max(0, floor(cy - KNIFE_RADIUS).toInt())
            val maxY = min(DISH_H - 1, ceil(cy + KNIFE_RADIUS).toInt())

            for (y in minY..maxY) {
                for (x in minX..maxX) {
                    val dx = x - cx
                    val dy = y - cy
                    val nd = hypot(dx, dy) / KNIFE_RADIUS
                    if (nd >= 1f) continue

                    val across = dx * perpX + dy * perpY
                    val bristle = 0.84f + 0.16f * sin(across * 1.35f)
                    val falloff = (1f - nd * nd) * (1f - nd * nd) * bristle
                    val deposit = (falloff * (if (isSwirlOnly) 0.62f else if (waterDilute) 0.56f else 0.78f)).coerceIn(0f, 0.88f)
                    if (deposit < 0.015f) continue

                    val idx = y * DISH_W + x
                    val dst = pixels[idx]
                    val dstA = ((dst ushr 24) and 0xFF) / 255f

                    if (dstA < 0.08f) {
                        val nextA = ((dstA + deposit * (if (waterDilute) 0.88f else 1.45f)).coerceIn(0f, 1f) * 255f).roundToInt()
                        pixels[idx] = (nextA shl 24) or (lR shl 16) or (lG shl 8) or lB
                    } else {
                        val mixed = KubelkaMunkSpectral.mixRgb(
                            (dst shr 16) and 0xFF, (dst shr 8) and 0xFF, dst and 0xFF,
                            lR, lG, lB,
                            deposit * 0.68f,
                        )
                        val nextA = ((dstA + deposit * (if (waterDilute) 0.55f else 0.92f)).coerceIn(0f, 1f) * 255f).roundToInt()
                        pixels[idx] = (nextA shl 24) or (mixed and 0x00FFFFFF)
                    }
                }
            }
        }

        loadedPigment = loaded
        if (loaded != null) {
            dishBitmap.setPixels(pixels, 0, DISH_W, 0, 0, DISH_W, DISH_H)
            dishRevision++
            hasPaintOnDish = true
            mixedPreviewArgb = loaded
            onUpdateDish(loaded)
            onPickColor(loaded)
        }
    }

    val mixedInfo = remember(mixedPreviewArgb) { StudioColorNaming.describe(mixedPreviewArgb) }
    val wellHeight = if (compact) 21.dp else 25.dp
    val dishHeight = if (compact) 104.dp else 128.dp

    Column(verticalArrangement = Arrangement.spacedBy(if (compact) 5.dp else 6.dp)) {
        // Compact 5x2 Studio Paint Tube Wells (9 fine-art pigments + Mine)
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            for (r in 0 until 2) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (c in 0 until 5) {
                        val idx = r * 5 + c
                        val (_, argb) = wells[idx]
                        val sel = mode == "paint" && selectedWellIndex == idx
                        val info = StudioColorNaming.describe(argb)
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(wellHeight)
                                .clip(RoundedCornerShape(7.dp))
                                .background(Color(argb))
                                .border(
                                    width = if (sel) 2.dp else 1.dp,
                                    color = if (sel) palette.accent else Color(0x33000000),
                                    shape = RoundedCornerShape(7.dp),
                                )
                                .clickable {
                                    selectedWellIndex = idx
                                    mode = "paint"
                                    if (!hasPaintOnDish) {
                                        mixedPreviewArgb = onMixKM(argb, argb, 0f)
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = if (idx == 9) "Mine" else if (sel) "✓" else "",
                                fontSize = if (idx == 9) 8.5.sp else 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (info.isLight) Color(0xFF141418) else Color.White,
                            )
                        }
                    }
                }
            }
        }

        // Glazed Porcelain 2D Mixing Dish
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(dishHeight)
                .clip(RoundedCornerShape(15.dp))
                .background(Color(0xFFEFE9DD))
                .border(1.5.dp, Color(0xFFD5CCB9), RoundedCornerShape(15.dp))
                .pointerInput(mode, selectedWellArgb, waterDilute) {
                    detectTapGestures { offset ->
                        val nx = (offset.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                        val ny = (offset.y / size.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                        val gx = nx * (DISH_W - 1)
                        val gy = ny * (DISH_H - 1)
                        if (mode == "pick" || mode == "swirl") {
                            sampleDishPigment(gx, gy)?.let { sampled ->
                                loadedPigment = sampled
                                mixedPreviewArgb = sampled
                                onUpdateDish(sampled)
                                onPickColor(sampled)
                            }
                        } else {
                            loadedPigment = selectedWellArgb
                            applyDishStroke(gx, gy, gx + 0.1f, gy + 0.1f, false, selectedWellArgb)
                            persistDishNow()
                        }
                    }
                }
                .pointerInput(mode, selectedWellArgb, waterDilute) {
                    detectDragGestures(
                        onDragStart = { offset ->
                            val nx = (offset.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                            val ny = (offset.y / size.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                            val gx = nx * (DISH_W - 1)
                            val gy = ny * (DISH_H - 1)
                            lastDishPt = Offset(gx, gy)
                            loupeNorm = nx to ny
                            if (mode == "pick" || mode == "swirl") {
                                val sampled = sampleDishPigment(gx, gy)
                                loadedPigment = sampled
                                if (sampled != null) {
                                    mixedPreviewArgb = sampled
                                    onUpdateDish(sampled)
                                    onPickColor(sampled)
                                }
                            } else {
                                loadedPigment = selectedWellArgb
                                applyDishStroke(gx, gy, gx + 0.1f, gy + 0.1f, false, selectedWellArgb)
                            }
                        },
                        onDragEnd = {
                            lastDishPt = null
                            loupeNorm = null
                            if (mode != "pick") persistDishNow()
                        },
                        onDragCancel = {
                            lastDishPt = null
                            loupeNorm = null
                        },
                        onDrag = { change, _ ->
                            change.consume()
                            val nx = (change.position.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                            val ny = (change.position.y / size.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                            val gx = nx * (DISH_W - 1)
                            val gy = ny * (DISH_H - 1)
                            val prev = lastDishPt ?: Offset(gx, gy)
                            loupeNorm = nx to ny
                            if (mode == "pick") {
                                sampleDishPigment(gx, gy)?.let { sampled ->
                                    loadedPigment = sampled
                                    mixedPreviewArgb = sampled
                                    onUpdateDish(sampled)
                                    onPickColor(sampled)
                                }
                            } else {
                                applyDishStroke(prev.x, prev.y, gx, gy, mode == "swirl", selectedWellArgb)
                            }
                            lastDishPt = Offset(gx, gy)
                        },
                    )
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val rev = dishRevision
                if (rev >= 0) {
                    drawRect(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0xFFFCF9F3), Color(0xFFF2ECE1), Color(0xFFE2D9C9)),
                            center = Offset(size.width * 0.45f, size.height * 0.35f),
                            radius = size.width * 0.68f,
                        ),
                    )
                    drawRoundRect(
                        color = Color(0x288A7C68),
                        topLeft = Offset(5.dp.toPx(), 5.dp.toPx()),
                        size = Size(size.width - 10.dp.toPx(), size.height - 10.dp.toPx()),
                        cornerRadius = CornerRadius(11.dp.toPx(), 11.dp.toPx()),
                        style = Stroke(1.2.dp.toPx()),
                    )
                    drawImage(
                        image = dishBitmap.asImageBitmap(),
                        dstOffset = IntOffset.Zero,
                        dstSize = IntSize(size.width.roundToInt(), size.height.roundToInt()),
                    )
                }
            }

            if (!hasPaintOnDish) {
                Column(
                    modifier = Modifier.align(Alignment.Center).padding(horizontal = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text("Tap a well, paint & swirl on porcelain", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF665C4E))
                    Text("7-band Kubelka-Munk • Saved automatically", fontSize = 8.5.sp, color = Color(0xFF8E8271))
                }
            } else {
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = when (mode) {
                            "paint" -> selectedWellName
                            "swirl" -> "Swirl to blend"
                            else -> "Tap to sample"
                        },
                        fontSize = 8.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color(0xFF5C5346),
                        maxLines = 1,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(Color(mixedPreviewArgb))
                                .border(1.dp, Color(0x33000000), CircleShape),
                        )
                        Text(
                            text = mixedInfo.name,
                            fontSize = 8.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF423A30),
                            maxLines = 1,
                        )
                    }
                }
            }

            loupeNorm?.let { (nx, ny) ->
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val lx = (nx.coerceIn(0.12f, 0.88f)) * size.width
                    val ly = ((ny - 0.24f).coerceIn(0.16f, 0.80f)) * size.height
                    drawCircle(Color(0x44000000), 15.dp.toPx(), Offset(lx, ly + 2.dp.toPx()))
                    drawCircle(Color(mixedPreviewArgb), 13.dp.toPx(), Offset(lx, ly))
                    drawCircle(Color.White, 13.dp.toPx(), Offset(lx, ly), style = Stroke(2.2.dp.toPx()))
                }
            }
        }

        // Paint | Swirl | Pick mode bar
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StudioChip("Paint", mode == "paint", palette, { mode = "paint" }, Modifier.weight(1f))
            StudioChip("Swirl", mode == "swirl", palette, { mode = "swirl" }, Modifier.weight(1f))
            StudioChip("Pick", mode == "pick", palette, { mode = "pick" }, Modifier.weight(1f))
        }

        // Water Dilute + Save Swatch + Clear Dish
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StudioChip(
                label = if (waterDilute) "Water On" else "Water",
                selected = waterDilute,
                palette = palette,
                onClick = { waterDilute = !waterDilute },
                modifier = Modifier.weight(1f),
            )
            StudioChip(
                label = "+ Save",
                selected = false,
                palette = palette,
                onClick = { onSaveMixedSwatch(mixedPreviewArgb) },
                modifier = Modifier.weight(0.95f),
            )
            StudioChip(
                label = "Clear",
                selected = false,
                palette = palette,
                onClick = {
                    pixels.fill(0)
                    dishBitmap.setPixels(pixels, 0, DISH_W, 0, 0, DISH_W, DISH_H)
                    dishRevision++
                    hasPaintOnDish = false
                    loadedPigment = null
                    loupeNorm = null
                    runCatching { if (dishFile.exists()) dishFile.delete() }
                    onUpdateDish(0xFFFAF7F0.toInt())
                },
                modifier = Modifier.weight(0.85f),
            )
        }
    }
}

/**
 * Dec 28 v0.6 Real Multi-Color Brush Tab:
 * - Toggle Multi-Color Brush ON/OFF (live native C++20 KM multi-color stamping!)
 * - Choose mode: Gradient | Ribbon | Order Step
 * - Edit/add/remove/reorder 2..8 color stops + 1-tap curated presets
 */
@Composable
private fun MultiColorBrushTabContent(
    activeArgb: Int,
    hue: Float,
    sat: Float,
    valC: Float,
    enabled: Boolean,
    mode: Int,
    stops: List<Int>,
    palette: StudioPalette,
    onUpdateMultiColor: (Boolean, Int, List<Int>) -> Unit,
    onPickColor: (Int) -> Unit,
) {
    var selectedStopIndex by remember { mutableIntStateOf(0) }
    val safeStops = if (stops.size >= 2) stops else listOf(0xFF1E46B8.toInt(), 0xFFF7D12E.toInt())
    val safeIdx = selectedStopIndex.coerceIn(0, safeStops.lastIndex)

    val presets = listOf(
        "Ultramarine → Cadmium" to listOf(0xFF1E46B8.toInt(), 0xFFF7D12E.toInt()),
        "Crimson → Ochre" to listOf(0xFFB91C45.toInt(), 0xFFCA8A04.toInt(), 0xFFFFE4A0.toInt()),
        "Sunset Ribbon" to listOf(0xFF1C1033.toInt(), 0xFF9D2B5C.toInt(), 0xFFF27D3B.toInt(), 0xFFFFE8A3.toInt()),
        "Ocean Wash" to listOf(0xFF0A1926.toInt(), 0xFF16536E.toInt(), 0xFF4F9EB8.toInt(), 0xFFE3F2F8.toInt()),
        "Active Analogous" to listOf(-40f, -15f, 15f, 40f).map { dh ->
            AndroidColor.HSVToColor(floatArrayOf((hue + dh + 360f) % 360f, sat, valC))
        },
    )

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // ON / OFF Master Toggle + Mode Selector
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Multi-Color Brush", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                Text(
                    if (enabled) "Painting live 7-band KM multi-pigment strokes" else "Enable to paint multi-color strokes",
                    fontSize = 9.sp,
                    color = palette.textSecondary,
                )
            }
            StudioChip(
                label = if (enabled) "Active" else "Off",
                selected = enabled,
                palette = palette,
                onClick = { onUpdateMultiColor(!enabled, mode, safeStops) },
            )
        }

        // 3 Multi-Color Stroke Modes
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StudioChip("Gradient", mode == NativeEngineBridge.MULTI_MODE_GRADIENT, palette, {
                onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_GRADIENT, safeStops)
            }, Modifier.weight(1f))
            StudioChip("Ribbon", mode == NativeEngineBridge.MULTI_MODE_RIBBON, palette, {
                onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_RIBBON, safeStops)
            }, Modifier.weight(1f))
            StudioChip("Cycle", mode == NativeEngineBridge.MULTI_MODE_CYCLE, palette, {
                onUpdateMultiColor(true, NativeEngineBridge.MULTI_MODE_CYCLE, safeStops)
            }, Modifier.weight(1f))
        }

        // Live KM Blended Ribbon Preview
        val previewSteps = remember(safeStops, mode) {
            if (mode == NativeEngineBridge.MULTI_MODE_CYCLE) safeStops
            else (0 until 12).map { i -> KubelkaMunkSpectral.samplePalette(safeStops, i / 11f) }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(22.dp)
                .clip(RoundedCornerShape(8.dp))
                .border(1.dp, if (enabled) palette.accent else palette.border, RoundedCornerShape(8.dp)),
        ) {
            previewSteps.forEach { c ->
                Box(Modifier.weight(1f).fillMaxHeight().background(Color(c)).clickable { onPickColor(c) })
            }
        }

        // Interactive Color Stops Editor (2..8 stops)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            safeStops.forEachIndexed { idx, c ->
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(Color(c))
                        .border(if (idx == safeIdx) 2.5.dp else 1.dp, if (idx == safeIdx) palette.accent else palette.border, CircleShape)
                        .clickable {
                            selectedStopIndex = idx
                            onPickColor(c)
                        },
                )
            }
            if (safeStops.size < 8) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, CircleShape)
                        .clickable {
                            val next = safeStops + activeArgb
                            selectedStopIndex = next.lastIndex
                            onUpdateMultiColor(true, mode, next)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("+", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                }
            }
        }

        // Stop Actions: Replace with Active | Shift Left/Right | Remove
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StudioChip("Use Active", false, palette, {
                val next = safeStops.toMutableList()
                next[safeIdx] = activeArgb
                onUpdateMultiColor(true, mode, next)
            }, Modifier.weight(1.2f))
            StudioChip("←", false, palette, {
                if (safeIdx > 0) {
                    val next = safeStops.toMutableList()
                    val tmp = next[safeIdx - 1]
                    next[safeIdx - 1] = next[safeIdx]
                    next[safeIdx] = tmp
                    selectedStopIndex = safeIdx - 1
                    onUpdateMultiColor(enabled, mode, next)
                }
            }, Modifier.weight(0.55f))
            StudioChip("→", false, palette, {
                if (safeIdx < safeStops.lastIndex) {
                    val next = safeStops.toMutableList()
                    val tmp = next[safeIdx + 1]
                    next[safeIdx + 1] = next[safeIdx]
                    next[safeIdx] = tmp
                    selectedStopIndex = safeIdx + 1
                    onUpdateMultiColor(enabled, mode, next)
                }
            }, Modifier.weight(0.55f))
            StudioChip("Remove", false, palette, {
                if (safeStops.size > 2) {
                    val next = safeStops.toMutableList().also { it.removeAt(safeIdx) }
                    selectedStopIndex = (safeIdx - 1).coerceAtLeast(0)
                    onUpdateMultiColor(enabled, mode, next)
                }
            }, Modifier.weight(0.95f))
        }

        // 1-Tap KM Multi-Color Presets
        Text("Studio Multi-Color Presets", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
        presets.forEach { (title, anchors) ->
            val steps = remember(anchors) {
                (0 until 7).map { i -> KubelkaMunkSpectral.samplePalette(anchors, i / 6f) }
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        onUpdateMultiColor(true, mode, anchors)
                    },
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(title, fontSize = 9.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                Row(
                    modifier = Modifier.fillMaxWidth().height(18.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
                ) {
                    steps.forEach { c ->
                        Box(Modifier.weight(1f).fillMaxHeight().background(Color(c)))
                    }
                }
            }
        }
    }
}

/**
 * Dec 28 v0.6 Palettes Tab:
 * - Saved Swatches with + Save Active, remove, and Color Cards accessible list toggle
 * - Custom Palettes CRUD (+ From Active, + From Harmony, append active color, delete)
 * - Cleanly curated Built-in Palettes (Portrait, Botanical, Cinematic, Pastel, Watercolor)
 */
@Composable
private fun PalettesTabContent(
    palettes: List<SavedPalette>,
    savedSwatches: List<Int>,
    colorCardsView: Boolean,
    activeColor: Int,
    colorName: String,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onToggleSavedSwatch: (Int) -> Unit,
    onToggleColorCardsView: () -> Unit,
    onSavePalette: (SavedPalette) -> Unit,
    onDeletePalette: (String) -> Unit,
) {
    var manageSwatches by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Saved Swatches Header + Color Cards Accessibility Toggle
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Saved Swatches (${savedSwatches.size})", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    if (colorCardsView) "Grid" else "Cards",
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                    modifier = Modifier.clickable { onToggleColorCardsView() },
                )
                Text(
                    if (manageSwatches) "Done" else "Edit",
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textSecondary,
                    modifier = Modifier.clickable { manageSwatches = !manageSwatches },
                )
                Text(
                    "+ Save",
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.accent,
                    modifier = Modifier.clickable { onToggleSavedSwatch(activeColor) },
                )
            }
        }

        if (colorCardsView) {
            // Color Cards Accessible View: full pigment name + tone + HEX per swatch
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                savedSwatches.forEach { c ->
                    val info = remember(c) { StudioColorNaming.describe(c) }
                    val hex = remember(c) { String.format("#%06X", c and 0xFFFFFF) }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.surfaceMuted)
                            .border(if (c == activeColor) 1.5.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(9.dp))
                            .clickable {
                                if (manageSwatches) onToggleSavedSwatch(c) else onPickColor(c)
                            }
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .background(Color(c))
                                .border(1.dp, palette.border, RoundedCornerShape(6.dp)),
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(info.name, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${info.toneSummary} • $hex", fontSize = 8.5.sp, color = palette.textSecondary, maxLines = 1)
                        }
                        if (manageSwatches) {
                            Text("×", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.danger)
                        }
                    }
                }
            }
        } else {
            // Compact Swatch Grid
            savedSwatches.chunked(6).forEach { rowCols ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    rowCols.forEach { c ->
                        val info = remember(c) { StudioColorNaming.describe(c) }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(24.dp)
                                .clip(RoundedCornerShape(7.dp))
                                .background(Color(c))
                                .border(if (c == activeColor) 2.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(7.dp))
                                .clickable {
                                    if (manageSwatches) onToggleSavedSwatch(c) else onPickColor(c)
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (manageSwatches) {
                                Text("×", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (info.isLight) Color.Black else Color.White)
                            }
                        }
                    }
                    repeat(6 - rowCols.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }

        // Custom Palettes Actions: + From Active | + From Harmony
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            StudioChip("+ New Palette", false, palette, {
                onSavePalette(
                    SavedPalette(
                        "custom_${System.currentTimeMillis()}",
                        "$colorName Set",
                        listOf(activeColor) + StudioPresets.shadeLightRamp(activeColor).filter { it != activeColor }.take(4),
                    ),
                )
            }, Modifier.weight(1f))
            StudioChip("+ From Harmony", true, palette, {
                val cols = (StudioColorHarmonies.generate(activeColor, ColorHarmonyKind.ANALOGOUS) +
                    StudioColorHarmonies.generate(activeColor, ColorHarmonyKind.COMPLEMENTARY).last()).distinct().take(6)
                onSavePalette(SavedPalette("harm_${System.currentTimeMillis()}", "$colorName Harmony", cols))
            }, Modifier.weight(1f))
        }

        // Custom & Saved Palettes
        Text("My Palettes", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
        palettes.forEach { sp ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .padding(7.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(sp.name, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "+",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.accent,
                            modifier = Modifier.clickable {
                                val nextCols = (sp.colors + activeColor).distinct().take(8)
                                onSavePalette(sp.copy(colors = nextCols))
                            },
                        )
                        Text(
                            "×",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.textSecondary,
                            modifier = Modifier.clickable { onDeletePalette(sp.id) },
                        )
                    }
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    sp.colors.forEach { c ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(22.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .background(Color(c))
                                .border(if (c == activeColor) 2.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(6.dp))
                                .clickable { onPickColor(c) },
                        )
                    }
                }
            }
        }

        // Curated Studio Palettes
        Text("Curated Studio Palettes", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
        CURATED_STUDIO_PALETTES.forEach { sp ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted.copy(alpha = 0.7f))
                    .padding(7.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(sp.name, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    sp.colors.forEach { c ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(20.dp)
                                .clip(RoundedCornerShape(5.dp))
                                .background(Color(c))
                                .border(if (c == activeColor) 2.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(5.dp))
                                .clickable { onPickColor(c) },
                        )
                    }
                }
            }
        }
    }
}
