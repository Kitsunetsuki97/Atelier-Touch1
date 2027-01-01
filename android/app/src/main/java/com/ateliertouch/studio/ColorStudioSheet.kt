package com.ateliertouch.studio

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color as AndroidColor
import android.speech.tts.TextToSpeech
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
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
import java.util.Locale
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
        "curated_studio",
        "Studio",
        listOf(0xFF141418.toInt(), 0xFFE85D3F.toInt(), 0xFF1E46B8.toInt(), 0xFF19875E.toInt(), 0xFFF7D12E.toInt(), 0xFFF7F3EA.toInt()),
    ),
    SavedPalette(
        "curated_earth",
        "Earth",
        listOf(0xFF3E271E.toInt(), 0xFF7B4329.toInt(), 0xFFB3633D.toInt(), 0xFFD99E6A.toInt(), 0xFF8B8B63.toInt(), 0xFFEEE5D8.toInt()),
    ),
    SavedPalette(
        "curated_ocean",
        "Ocean",
        listOf(0xFF0E1B24.toInt(), 0xFF1D4E63.toInt(), 0xFF1A9CB8.toInt(), 0xFF4CA3B0.toInt(), 0xFF9AD5E0.toInt(), 0xFFE3F2F8.toInt()),
    ),
    SavedPalette(
        "curated_pastel",
        "Pastel",
        listOf(0xFFFADADD.toInt(), 0xFFFCE7C8.toInt(), 0xFFE2F0CB.toInt(), 0xFFC7E2F0.toInt(), 0xFFD9CFF0.toInt(), 0xFFF4EFEA.toInt()),
    ),
    SavedPalette(
        "curated_night",
        "Night",
        listOf(0xFF11131C.toInt(), 0xFF1E2942.toInt(), 0xFF3B3F6B.toInt(), 0xFF744C80.toInt(), 0xFFC86D72.toInt(), 0xFFF2C57C.toInt()),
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
    onSelectHarmonyKind: (String) -> Unit = {},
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

    var peekTransparent by remember { mutableStateOf(false) }
    val sheetPeekAlpha by animateFloatAsState(
        targetValue = if (peekTransparent) 0.22f else 1f,
        animationSpec = tween(durationMillis = 180),
        label = "colorSheetPeekAlpha",
    )
    val isAlreadySaved = remember(state.savedSwatches, state.colorArgb) {
        state.savedSwatches.contains(state.colorArgb)
    }
    val sheetContext = LocalContext.current
    var speakActive by remember { mutableStateOf(false) }
    var ttsReady by remember { mutableStateOf(false) }
    val ttsRef = remember { mutableStateOf<TextToSpeech?>(null) }
    DisposableEffect(sheetContext) {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(sheetContext.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                engine?.language = Locale.getDefault()
                ttsReady = true
            }
        }
        ttsRef.value = engine
        onDispose {
            engine?.stop()
            engine?.shutdown()
            ttsRef.value = null
            ttsReady = false
        }
    }
    LaunchedEffect(speakActive, state.colorArgb, ttsReady) {
        if (speakActive && ttsReady) {
            ttsRef.value?.speak(
                "${colorInfo.name}, ${colorInfo.toneSummary}",
                TextToSpeech.QUEUE_FLUSH,
                null,
                "atelier_pigment_readout",
            )
        }
    }

    BoxWithConstraints(modifier = modifier) {
        val compactScreen = maxHeight < 520.dp
        val sheetMaxH = if (compactScreen) (maxHeight - 8.dp).coerceAtLeast(320.dp) else (maxHeight * 0.68f).coerceIn(400.dp, 550.dp)
        val sheetShape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp, bottomStart = 18.dp, bottomEnd = 18.dp)

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 430.dp)
                .heightIn(max = sheetMaxH)
                .alpha(sheetPeekAlpha)
                .shadow(22.dp, sheetShape)
                .clip(sheetShape)
                .background(palette.panelStrong)
                .border(1.dp, palette.border, sheetShape)
                .padding(horizontal = 14.dp, vertical = if (compactScreen) 6.dp else 9.dp),
            verticalArrangement = Arrangement.spacedBy(if (compactScreen) 6.dp else 8.dp),
        ) {
            // Top Sheet Handle Bar: Collapse Chevron | Centered Grab Pill | Hold/Tap Peek Eye
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 1.dp),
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
                    ColorSheetChevronDownIcon(palette.textSecondary, Modifier.size(13.dp))
                }
                Box(
                    modifier = Modifier
                        .width(40.dp)
                        .height(4.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(palette.textSecondary.copy(alpha = 0.28f))
                        .clickable(onClick = onClose),
                )
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(if (peekTransparent) palette.accentSoft else Color.Transparent)
                        .clickable { peekTransparent = !peekTransparent },
                    contentAlignment = Alignment.Center,
                ) {
                    ColorSheetEyeIcon(
                        color = if (peekTransparent) palette.accent else palette.textSecondary,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }

            // Tier 1 Header: Active Swatch Pill + Swap | Save Swatch (+) + Coral Done Pill
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    // Split / Active Rounded-Rectangle Swatch Pill
                    Row(
                        modifier = Modifier
                            .height(32.dp)
                            .width(54.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp)),
                    ) {
                        if (previousColor != null && previousColor != state.colorArgb) {
                            Box(
                                modifier = Modifier
                                    .width(18.dp)
                                    .fillMaxHeight()
                                    .background(Color(previousColor))
                                    .clickable { onPickColor(previousColor) },
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .background(Color(state.colorArgb)),
                        )
                    }
                    // Circular Swap Previous Color Button
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(palette.surfaceMuted)
                            .clickable {
                                (previousColor ?: state.previousColorArgb).let { onPickColor(it) }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        ColorSwapArrowsIcon(palette.textSecondary, Modifier.size(14.dp))
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    // Speaker / Live Pigment Voice Readout (Android TextToSpeech)
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (speakActive) palette.accentSoft else Color.Transparent)
                            .clickable {
                                val next = !speakActive
                                speakActive = next
                                if (!next) {
                                    ttsRef.value?.stop()
                                } else if (ttsReady) {
                                    ttsRef.value?.speak(
                                        "${colorInfo.name}, ${colorInfo.toneSummary}",
                                        TextToSpeech.QUEUE_FLUSH,
                                        null,
                                        "atelier_pigment_readout",
                                    )
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        ColorSpeakerMiniIcon(
                            color = if (speakActive) palette.accent else palette.textPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    // Save Swatch (+ / Check)
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (isAlreadySaved) palette.accentSoft else Color.Transparent)
                            .clickable { onToggleSavedSwatch(state.colorArgb) },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isAlreadySaved) {
                            ColorCheckMiniIcon(palette.accent, Modifier.size(14.dp))
                        } else {
                            ColorPlusMiniIcon(palette.textPrimary, Modifier.size(14.dp))
                        }
                    }
                    // Coral Check + Done Pill
                    Row(
                        modifier = Modifier
                            .height(34.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.accent)
                            .clickable(onClick = onClose)
                            .padding(horizontal = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        ColorCheckMiniIcon(Color.White, Modifier.size(13.dp))
                        Text("Done", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    }
                }
            }

            // Tier 2 Header: Bold Full Pigment Name (left) | Tone Summary · #HEX (right, tappable to edit HEX)
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = colorInfo.name,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    lineHeight = 18.sp,
                    maxLines = 2,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Spacer(Modifier.width(8.dp))
                if (editingHex) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.accent, RoundedCornerShape(7.dp))
                            .padding(horizontal = 6.dp, vertical = 2.dp),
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
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.SemiBold,
                            ),
                            cursorBrush = SolidColor(palette.accent),
                            modifier = Modifier.width(66.dp),
                        )
                        Text(
                            "OK",
                            fontSize = 10.sp,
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
                        text = "${colorInfo.toneSummary} · $hexText",
                        fontSize = 10.5.sp,
                        color = palette.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .clickable {
                                hexDraft = hexText
                                editingHex = true
                            }
                            .padding(horizontal = 2.dp, vertical = 1.dp),
                    )
                }
            }

            // Segmented 5-Tab Bar with Drawn Icons ABOVE Labels (Active = Solid Coral Pill!)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                ColorTab.values().forEach { tab ->
                    val sel = state.colorTab == tab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(11.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable { onSelectTab(tab) }
                            .padding(vertical = 5.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            ColorTabIcon(
                                tab = tab,
                                color = if (sel) Color.White else palette.textSecondary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = tab.label,
                                fontSize = 10.sp,
                                fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                color = if (sel) Color.White else palette.textSecondary,
                                maxLines = 1,
                            )
                        }
                        if (tab == ColorTab.MULTI && state.multiColorEnabled && !sel) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(top = 3.dp, end = 5.dp)
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xFF22C55E))
                                    .border(1.dp, Color.White, CircleShape),
                            )
                        }
                    }
                }
            }

            // Tab Body (Mix tab stays zero-scroll compact; other tabs scroll smoothly with Painter Strip inside)
            val bodyModifier = if (state.colorTab == ColorTab.MIX) {
                Modifier.fillMaxWidth().weight(1f, fill = false)
            } else {
                Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState())
            }
            Box(modifier = bodyModifier) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(if (compactScreen) 6.dp else 9.dp),
                ) {
                    // Always-Reachable Painter Strip on Tones & Wheel (hidden on Mix, Multi, Palettes — matches 121845/121934!)
                    if (state.colorTab == ColorTab.TONES || state.colorTab == ColorTab.WHEEL) {
                        // Shade & Light Ramp header row (matches 121845)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Shade & Light Ramp", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                            Text("Cool shadow · Warm light", fontSize = 10.5.sp, color = palette.textSecondary)
                        }
                        // 7 Separated Rounded-Rectangle Shade & Light Swatches (Active Center Has Coral Ring + Dot)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ramp.forEachIndexed { idx, c ->
                                val isCurrent = idx == 3
                                val isLight = AndroidColor.luminance(c) > 0.55f
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(if (compactScreen) 24.dp else 30.dp)
                                        .then(
                                            if (isCurrent) {
                                                Modifier
                                                    .border(2.dp, palette.accent, RoundedCornerShape(10.dp))
                                                    .padding(2.dp)
                                            } else {
                                                Modifier
                                            }
                                        )
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(c))
                                        .border(
                                            if (isCurrent) 0.dp else 1.dp,
                                            if (isCurrent) Color.Transparent else palette.border,
                                            RoundedCornerShape(8.dp),
                                        )
                                        .clickable { onPickColor(c) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (isCurrent) {
                                        Box(
                                            modifier = Modifier
                                                .size(6.dp)
                                                .clip(CircleShape)
                                                .background(if (isLight) Color(0xFF141418) else Color.White),
                                        )
                                    }
                                }
                            }
                        }

                        // 4 One-Tap Micro-Nudge Buttons with Crisp Drawn Icons (Cool / Warm / Dark / Light)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            ColorNudgePill(
                                label = "Cool",
                                textColor = Color(0xFF0284C7),
                                palette = palette,
                                modifier = Modifier.weight(1f),
                                onClick = { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = -10f)) },
                            ) { ColorSnowflakeIcon(Color(0xFF0284C7), Modifier.size(13.dp)) }
                            ColorNudgePill(
                                label = "Warm",
                                textColor = Color(0xFFEA580C),
                                palette = palette,
                                modifier = Modifier.weight(1f),
                                onClick = { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = 10f)) },
                            ) { ColorFlameIcon(Color(0xFFEA580C), Modifier.size(13.dp)) }
                            ColorNudgePill(
                                label = "Dark",
                                textColor = palette.textPrimary,
                                palette = palette,
                                modifier = Modifier.weight(1f),
                                onClick = { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = -0.10f)) },
                            ) { ColorMoonIcon(palette.textSecondary, Modifier.size(12.dp)) }
                            ColorNudgePill(
                                label = "Light",
                                textColor = palette.textPrimary,
                                palette = palette,
                                modifier = Modifier.weight(1f),
                                onClick = { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = 0.10f)) },
                            ) { ColorSunIcon(palette.textSecondary, Modifier.size(13.dp)) }
                        }

                        // Recent Colors Strip (Rounded-Rect Swatches in Clean Row)
                        if (state.recentColors.isNotEmpty()) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "Recent",
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = palette.textSecondary,
                                )
                                state.recentColors.take(8).forEach { c ->
                                    val isCur = c == state.colorArgb
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(22.dp)
                                            .then(
                                                if (isCur) {
                                                    Modifier
                                                        .border(1.8.dp, palette.accent, RoundedCornerShape(7.dp))
                                                        .padding(1.5.dp)
                                                } else Modifier
                                            )
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(Color(c))
                                            .border(
                                                if (isCur) 0.dp else 1.dp,
                                                if (isCur) Color.Transparent else palette.border,
                                                RoundedCornerShape(6.dp),
                                            )
                                            .clickable { onPickColor(c) },
                                    )
                                }
                            }
                        }
                    }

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
                            initialHarmonyKind = state.persistedHarmonyKind,
                            onSelectHarmonyKind = onSelectHarmonyKind,
                            onSaveHarmonyPalette = { kind, cols ->
                                onSavePalette(
                                    SavedPalette(
                                        "h_${System.currentTimeMillis()}",
                                        "${colorInfo.name} (${kind.label})",
                                        cols,
                                    ),
                                )
                            },
                            onSaveCuratedPalette = onSavePalette,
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
            }
        }
    }
}

@Composable
private fun QuickTonesTabContent(palette: StudioPalette, onPickColor: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Hues & Tones header (matches 121845)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Hues & Tones", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            Text("Tint · Vivid · Muted · Deep", fontSize = 10.5.sp, color = palette.textSecondary)
        }
        // Separated 10x5 rounded swatch matrix inside subtle framed container
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .padding(5.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            for (r in 0 until 5) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(30.dp),
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    for (c in 0 until 10) {
                        val argb = StudioPresets.QUICK_TONES_MATRIX[r * 10 + c]
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(5.dp))
                                .background(Color(argb))
                                .clickable { onPickColor(argb) },
                        )
                    }
                }
            }
        }
        // Neutrals header (matches 121845)
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Neutrals", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            Text("White to Ink", fontSize = 10.5.sp, color = palette.textSecondary)
        }
        Row(
            modifier = Modifier.fillMaxWidth().height(26.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            StudioPresets.GRAYSCALE_BAR.forEach { argb ->
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(argb))
                        .border(1.dp, palette.border, RoundedCornerShape(6.dp))
                        .clickable { onPickColor(argb) },
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Skin & Earth", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            Text("Warm natural tones", fontSize = 10.5.sp, color = palette.textSecondary)
        }
        Row(
            modifier = Modifier.fillMaxWidth().height(26.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            StudioPresets.SKIN_EARTH_BAR.forEach { argb ->
                Box(
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(argb))
                        .border(1.dp, palette.border, RoundedCornerShape(6.dp))
                        .clickable { onPickColor(argb) },
                )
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
    initialHarmonyKind: String = "COMPLEMENTARY",
    onSelectHarmonyKind: (String) -> Unit = {},
    onSaveHarmonyPalette: (ColorHarmonyKind, List<Int>) -> Unit,
    onSaveCuratedPalette: (SavedPalette) -> Unit = {},
) {
    var harmonyKind by remember(initialHarmonyKind) {
        mutableStateOf(
            ColorHarmonyKind.entries.firstOrNull { it.name == initialHarmonyKind }
                ?: ColorHarmonyKind.COMPLEMENTARY,
        )
    }
    val harmonyColors = remember(activeArgb, harmonyKind) {
        StudioColorHarmonies.generate(activeArgb, harmonyKind)
    }
    val harmonyHues = remember(harmonyColors) {
        harmonyColors.map { c ->
            FloatArray(3).also { AndroidColor.colorToHSV(c, it) }[0]
        }
    }

    val wheelDp = if (compact) 172.dp else 204.dp
    val latestHue by rememberUpdatedState(hue)
    val latestSat by rememberUpdatedState(sat)
    val latestVal by rememberUpdatedState(valC)
    val latestHarmonyColors by rememberUpdatedState(harmonyColors)
    val latestHarmonyHues by rememberUpdatedState(harmonyHues)

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Warm Badge Centered Above Wheel (matches Chrome screenshot!)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            ColorFlameIcon(Color(0xFFEA580C), Modifier.size(13.dp))
            Text("Warm", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFEA580C))
        }

        // Circular Hue Wheel + Perimeter Warm/Cool Arcs + Cardinal Ticks + Inscribed SV Square
        Box(
            modifier = Modifier
                .size(wheelDp)
                .pointerInput(Unit) {
                    detectTapGestures { pos ->
                        val w = size.width.toFloat()
                        val h = size.height.toFloat()
                        val cx = w * 0.5f
                        val cy = h * 0.5f
                        val outerR = min(w, h) * 0.44f
                        val ringW = outerR * 0.22f
                        val innerR = outerR - ringW
                        val midRingR = (outerR + innerR) * 0.5f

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
                            val outerR = min(w, h) * 0.44f
                            val ringW = outerR * 0.22f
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
                        val outerR = min(w, h) * 0.44f
                        val ringW = outerR * 0.22f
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
                val outerR = min(size.width, size.height) * 0.44f
                val ringW = outerR * 0.22f
                val innerR = outerR - ringW
                val midRingR = (outerR + innerR) * 0.5f

                // Perimeter Warm (top) & Cool (bottom) soft guide arcs + subtle cardinal tick marks
                val arcR = outerR + 5.dp.toPx()
                drawArc(
                    color = Color(0xFFEA580C).copy(alpha = 0.35f),
                    startAngle = -150f,
                    sweepAngle = 120f,
                    useCenter = false,
                    topLeft = Offset(cx - arcR, cy - arcR),
                    size = Size(arcR * 2f, arcR * 2f),
                    style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
                )
                drawArc(
                    color = Color(0xFF0284C7).copy(alpha = 0.35f),
                    startAngle = 30f,
                    sweepAngle = 120f,
                    useCenter = false,
                    topLeft = Offset(cx - arcR, cy - arcR),
                    size = Size(arcR * 2f, arcR * 2f),
                    style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round),
                )
                val tickIn = outerR + 2.dp.toPx()
                val tickOut = outerR + 7.dp.toPx()
                drawLine(palette.textSecondary.copy(alpha = 0.35f), Offset(cx - tickOut, cy), Offset(cx - tickIn, cy), 1.dp.toPx())
                drawLine(palette.textSecondary.copy(alpha = 0.35f), Offset(cx + tickIn, cy), Offset(cx + tickOut, cy), 1.dp.toPx())

                // Temperature-oriented circular Hue Ring (72 smooth segments)
                val segs = 72
                val sweep = 360f / segs + 1.2f
                for (i in 0 until segs) {
                    val screenDeg = (i * 360f / segs)
                    val hDeg = ((screenDeg + 120f) % 360f + 360f) % 360f
                    val segColor = Color(AndroidColor.HSVToColor(floatArrayOf(hDeg, 0.94f, 0.98f)))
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
                            strokeWidth = 1.1.dp.toPx(),
                            pathEffect = chordDash,
                        )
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
                    cornerRadius = CornerRadius(10.dp.toPx()),
                )
                drawRoundRect(
                    brush = Brush.verticalGradient(listOf(Color.Transparent, Color.Black), startY = sqTop, endY = sqTop + sqSize),
                    topLeft = Offset(sqLeft, sqTop),
                    size = Size(sqSize, sqSize),
                    cornerRadius = CornerRadius(10.dp.toPx()),
                )
                drawRoundRect(
                    color = palette.border,
                    topLeft = Offset(sqLeft, sqTop),
                    size = Size(sqSize, sqSize),
                    cornerRadius = CornerRadius(10.dp.toPx()),
                    style = Stroke(1.dp.toPx()),
                )

                // SV Thumb
                val svX = sqLeft + sat * sqSize
                val svY = sqTop + (1f - valC) * sqSize
                drawCircle(Color(activeArgb), 7.5.dp.toPx(), Offset(svX, svY))
                drawCircle(Color.White, 8.dp.toPx(), Offset(svX, svY), style = Stroke(2.2.dp.toPx()))
                drawCircle(Color.Black.copy(alpha = 0.30f), 9.dp.toPx(), Offset(svX, svY), style = Stroke(1.dp.toPx()))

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
                drawCircle(baseHueCol, 7.5.dp.toPx(), Offset(tx, ty))
                drawCircle(Color.White, 8.dp.toPx(), Offset(tx, ty), style = Stroke(2.2.dp.toPx()))
                drawCircle(Color.Black.copy(alpha = 0.30f), 9.dp.toPx(), Offset(tx, ty), style = Stroke(1.dp.toPx()))
            }
        }

        // Cool Badge Centered Below Wheel (matches Chrome screenshot!)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            ColorSnowflakeIcon(Color(0xFF0284C7), Modifier.size(13.dp))
            Text("Cool", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF0284C7))
        }

        // Bottom Harmonies Bar: ✨ Harmonies | [Comp | Analog | Triad | Split] | Bookmark+ Save
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                ColorHarmonySparkleIcon(palette.accent, Modifier.size(14.dp))
                Text("Harmonies", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            }
            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .padding(2.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                listOf(
                    ColorHarmonyKind.COMPLEMENTARY,
                    ColorHarmonyKind.ANALOGOUS,
                    ColorHarmonyKind.TRIADIC,
                    ColorHarmonyKind.SPLIT_COMP,
                ).forEach { k ->
                    val sel = harmonyKind == k
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable {
                                harmonyKind = k
                                onSelectHarmonyKind(k.name)
                            }
                            .padding(vertical = 5.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = k.label,
                            fontSize = 10.sp,
                            fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textSecondary,
                            maxLines = 1,
                        )
                    }
                }
            }
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(9.dp))
                    .clickable { onSaveHarmonyPalette(harmonyKind, harmonyColors) },
                contentAlignment = Alignment.Center,
            ) {
                ColorBookmarkPlusIcon(palette.textSecondary, Modifier.size(14.dp))
            }
        }

        // Clickable Harmony Swatch Row (taller rounded cards + white checkmark on active, matches 121902!)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            harmonyColors.forEach { c ->
                val isCur = c == activeArgb
                val isLight = AndroidColor.luminance(c) > 0.55f
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(34.dp)
                        .then(
                            if (isCur) {
                                Modifier
                                    .border(2.dp, palette.accent, RoundedCornerShape(11.dp))
                                    .padding(2.dp)
                            } else Modifier,
                        )
                        .clip(RoundedCornerShape(9.dp))
                        .background(Color(c))
                        .border(if (isCur) 0.dp else 1.dp, if (isCur) Color.Transparent else palette.border, RoundedCornerShape(9.dp))
                        .clickable { onPickColor(c) },
                    contentAlignment = Alignment.Center,
                ) {
                    if (isCur) {
                        ColorCheckMiniIcon(if (isLight) Color(0xFF141418) else Color.White, Modifier.size(14.dp))
                    }
                }
            }
        }

        // Temperature Card (Cool · 8432K + HSB toggle + spectrum bar + Cool—●—Warm shift slider, matches 121902!)
        val warmFactor = remember(hue) {
            val dWarm = min(kotlin.math.abs(hue - 30f), 360f - kotlin.math.abs(hue - 30f))
            (1f - (dWarm / 180f)).coerceIn(0f, 1f)
        }
        val kelvin = remember(warmFactor) { (9600 - warmFactor * 6800).roundToInt() }
        val isWarmColor = warmFactor >= 0.5f
        var showHsbSliders by remember { mutableStateOf(false) }
        var tempShift by remember { mutableFloatStateOf(0f) }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.surfaceMuted.copy(alpha = 0.72f))
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Temperature", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        "${if (isWarmColor) "Warm" else "Cool"} · ${kelvin}K",
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        color = if (isWarmColor) Color(0xFFEA580C) else Color(0xFF0284C7),
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (showHsbSliders) palette.accentSoft else palette.panelStrong)
                            .border(1.dp, if (showHsbSliders) palette.accent else palette.border, RoundedCornerShape(8.dp))
                            .clickable { showHsbSliders = !showHsbSliders }
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text("HSB", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = if (showHsbSliders) palette.accent else palette.textPrimary)
                    }
                }
            }

            // Live cool-to-warm spectrum indicator bar
            Canvas(modifier = Modifier.fillMaxWidth().height(12.dp)) {
                val barH = 4.5.dp.toPx()
                val cy = size.height * 0.5f
                drawRoundRect(
                    brush = Brush.horizontalGradient(
                        listOf(Color(0xFF38BDF8), Color(0xFF94A3B8), Color(0xFFF97316)),
                    ),
                    topLeft = Offset(0f, cy - barH * 0.5f),
                    size = Size(size.width, barH),
                    cornerRadius = CornerRadius(barH * 0.5f),
                )
                val kx = (warmFactor.coerceIn(0.04f, 0.96f)) * size.width
                drawCircle(Color.White, radius = 5.dp.toPx(), center = Offset(kx, cy))
                drawCircle(Color(0xFF141418), radius = 5.dp.toPx(), center = Offset(kx, cy), style = Stroke(1.6.dp.toPx()))
            }

            // Cool —●— Warm interactive temperature shift slider
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Cool", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF0284C7))
                Slider(
                    value = tempShift,
                    onValueChange = { next ->
                        val delta = (next - tempShift) * 45f
                        tempShift = next
                        onPickColor(StudioPresets.nudgeColor(activeArgb, dHue = delta))
                    },
                    onValueChangeFinished = { tempShift = 0f },
                    valueRange = -1f..1f,
                    colors = SliderDefaults.colors(
                        thumbColor = Color(0xFF141418),
                        activeTrackColor = Color(0xFFD5D4DA),
                        inactiveTrackColor = Color(0xFFE4E3E8),
                    ),
                    modifier = Modifier.weight(1f).height(26.dp),
                )
                Text("Warm", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFEA580C))
            }

            if (showHsbSliders) {
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("H", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(14.dp))
                    Slider(value = hue, onValueChange = onHueChange, valueRange = 0f..360f, modifier = Modifier.weight(1f).height(24.dp))
                    Text("${hue.roundToInt()}°", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(32.dp))
                }
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("S", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(14.dp))
                    Slider(value = sat, onValueChange = { onSvChange(it, valC) }, valueRange = 0f..1f, modifier = Modifier.weight(1f).height(24.dp))
                    Text("${(sat * 100).roundToInt()}%", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(32.dp))
                }
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("B", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(14.dp))
                    Slider(value = valC, onValueChange = { onSvChange(sat, it) }, valueRange = 0f..1f, modifier = Modifier.weight(1f).height(24.dp))
                    Text("${(valC * 100).roundToInt()}%", fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, modifier = Modifier.width(32.dp))
                }
            }
        }

        // Bottom Curated Palette Strip (Studio | Earth | Ocean | Pastel | Night + Save + 6 swatches, matches 121902!)
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.6f)))
        CuratedPaletteStripBar(
            activeArgb = activeArgb,
            palette = palette,
            onPickColor = onPickColor,
            onSaveCuratedPalette = onSaveCuratedPalette,
        )
    }
}

@Composable
private fun CuratedPaletteStripBar(
    activeArgb: Int,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onSaveCuratedPalette: (SavedPalette) -> Unit,
) {
    var selectedIdx by remember { mutableIntStateOf(1) } // Earth default (matches 121902/121934)
    val activeCurated = CURATED_STUDIO_PALETTES.getOrElse(selectedIdx) { CURATED_STUDIO_PALETTES.first() }

    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CURATED_STUDIO_PALETTES.forEachIndexed { idx, sp ->
                    val sel = idx == selectedIdx
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable { selectedIdx = idx }
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            sp.name,
                            fontSize = 11.5.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textSecondary,
                        )
                    }
                }
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable {
                        onSaveCuratedPalette(
                            SavedPalette(
                                "cur_${System.currentTimeMillis()}",
                                activeCurated.name,
                                activeCurated.colors,
                            ),
                        )
                    }
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                ColorBookmarkPlusIcon(palette.textPrimary, Modifier.size(13.dp))
                Text("Save", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            activeCurated.colors.forEach { c ->
                val isCur = c == activeArgb
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(30.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(Color(c))
                        .border(if (isCur) 2.dp else 1.dp, if (isCur) palette.accent else palette.border, RoundedCornerShape(9.dp))
                        .clickable { onPickColor(c) },
                )
            }
        }
    }
}

@Composable
private fun ColorNudgePill(
    label: String,
    textColor: Color,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    icon: @Composable () -> Unit,
) {
    Row(
        modifier = modifier
            .height(30.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(palette.surfaceMuted)
            .border(1.dp, palette.border, RoundedCornerShape(9.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        icon()
        Spacer(Modifier.width(4.dp))
        Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = textColor, maxLines = 1)
    }
}

@Composable
private fun ColorTabIcon(tab: ColorTab, color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (tab) {
            ColorTab.TONES -> {
                val p = w * 0.14f
                drawRoundRect(color, Offset(p, p), Size(w - p * 2f, h - p * 2f), CornerRadius(2.dp.toPx()), style = sw)
                drawLine(color, Offset(w * 0.40f, p), Offset(w * 0.40f, h - p), 1.1.dp.toPx())
                drawLine(color, Offset(w * 0.62f, p), Offset(w * 0.62f, h - p), 1.1.dp.toPx())
                drawLine(color, Offset(p, h * 0.40f), Offset(w - p, h * 0.40f), 1.1.dp.toPx())
                drawLine(color, Offset(p, h * 0.62f), Offset(w - p, h * 0.62f), 1.1.dp.toPx())
            }
            ColorTab.WHEEL -> {
                drawCircle(color, w * 0.38f, Offset(w * 0.5f, h * 0.5f), style = sw)
                drawCircle(color, w * 0.13f, Offset(w * 0.5f, h * 0.5f), style = sw)
            }
            ColorTab.MIX -> {
                drawCircle(color, w * 0.38f, Offset(w * 0.5f, h * 0.5f), style = sw)
                drawCircle(color, w * 0.08f, Offset(w * 0.36f, h * 0.38f))
                drawCircle(color, w * 0.08f, Offset(w * 0.60f, h * 0.36f))
                drawCircle(color, w * 0.08f, Offset(w * 0.34f, h * 0.60f))
            }
            ColorTab.MULTI -> {
                val star = Path().apply {
                    moveTo(w * 0.48f, h * 0.12f); lineTo(w * 0.57f, h * 0.43f); lineTo(w * 0.88f, h * 0.50f)
                    lineTo(w * 0.57f, h * 0.58f); lineTo(w * 0.48f, h * 0.88f); lineTo(w * 0.39f, h * 0.58f)
                    lineTo(w * 0.10f, h * 0.50f); lineTo(w * 0.39f, h * 0.43f); close()
                }
                drawPath(star, color, style = sw)
            }
            ColorTab.PALETTES -> {
                val bm = Path().apply {
                    moveTo(w * 0.24f, h * 0.14f); lineTo(w * 0.76f, h * 0.14f)
                    lineTo(w * 0.76f, h * 0.86f); lineTo(w * 0.50f, h * 0.68f)
                    lineTo(w * 0.24f, h * 0.86f); close()
                }
                drawPath(bm, color, style = sw)
            }
        }
    }
}

@Composable
private fun ColorSheetChevronDownIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply { moveTo(w * 0.20f, h * 0.35f); lineTo(w * 0.50f, h * 0.68f); lineTo(w * 0.80f, h * 0.35f) }
        drawPath(p, color, style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun ColorSheetEyeIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val eye = Path().apply {
            moveTo(w * 0.08f, h * 0.50f)
            quadraticBezierTo(w * 0.50f, h * 0.10f, w * 0.92f, h * 0.50f)
            quadraticBezierTo(w * 0.50f, h * 0.90f, w * 0.08f, h * 0.50f)
            close()
        }
        drawPath(eye, color, style = sw)
        drawCircle(color, w * 0.14f, Offset(w * 0.50f, h * 0.50f), style = sw)
    }
}

@Composable
private fun ColorSwapArrowsIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.20f, h * 0.34f); lineTo(w * 0.80f, h * 0.34f)
            moveTo(w * 0.62f, h * 0.18f); lineTo(w * 0.80f, h * 0.34f); lineTo(w * 0.62f, h * 0.50f)
            moveTo(w * 0.80f, h * 0.68f); lineTo(w * 0.20f, h * 0.68f)
            moveTo(w * 0.38f, h * 0.52f); lineTo(w * 0.20f, h * 0.68f); lineTo(w * 0.38f, h * 0.84f)
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
private fun ColorCheckMiniIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply { moveTo(w * 0.18f, h * 0.52f); lineTo(w * 0.42f, h * 0.76f); lineTo(w * 0.84f, h * 0.26f) }
        drawPath(p, color, style = Stroke(2.0.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun ColorPlusMiniIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = 1.8.dp.toPx()
        drawLine(color, Offset(w * 0.50f, h * 0.18f), Offset(w * 0.50f, h * 0.82f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.18f, h * 0.50f), Offset(w * 0.82f, h * 0.50f), sw, StrokeCap.Round)
    }
}

@Composable
private fun ColorSnowflakeIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val cx = size.width * 0.5f; val cy = size.height * 0.5f; val r = size.minDimension * 0.42f
        val sw = 1.35.dp.toPx()
        for (i in 0 until 3) {
            val a = i * PI / 3.0
            val dx = (cos(a) * r).toFloat(); val dy = (sin(a) * r).toFloat()
            drawLine(color, Offset(cx - dx, cy - dy), Offset(cx + dx, cy + dy), sw, StrokeCap.Round)
        }
    }
}

@Composable
private fun ColorFlameIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.52f, h * 0.10f)
            cubicTo(w * 0.82f, h * 0.38f, w * 0.88f, h * 0.78f, w * 0.50f, h * 0.90f)
            cubicTo(w * 0.14f, h * 0.78f, w * 0.20f, h * 0.42f, w * 0.52f, h * 0.10f)
            close()
        }
        drawPath(p, color, style = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun ColorMoonIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.66f, h * 0.14f)
            cubicTo(w * 0.26f, h * 0.18f, w * 0.18f, h * 0.74f, w * 0.56f, h * 0.86f)
            cubicTo(w * 0.74f, h * 0.90f, w * 0.84f, h * 0.78f, w * 0.86f, h * 0.68f)
            cubicTo(w * 0.54f, h * 0.70f, w * 0.46f, h * 0.34f, w * 0.66f, h * 0.14f)
            close()
        }
        drawPath(p, color, style = Stroke(1.45.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun ColorSunIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val cx = size.width * 0.5f; val cy = size.height * 0.5f
        val r = size.minDimension * 0.20f
        drawCircle(color, r, Offset(cx, cy), style = Stroke(1.4.dp.toPx()))
        for (i in 0 until 8) {
            val a = i * PI / 4.0
            val r1 = size.minDimension * 0.32f; val r2 = size.minDimension * 0.44f
            drawLine(color, Offset(cx + (cos(a) * r1).toFloat(), cy + (sin(a) * r1).toFloat()), Offset(cx + (cos(a) * r2).toFloat(), cy + (sin(a) * r2).toFloat()), 1.3.dp.toPx(), StrokeCap.Round)
        }
    }
}

@Composable
private fun ColorHarmonySparkleIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.45f, h * 0.12f); lineTo(w * 0.54f, h * 0.42f); lineTo(w * 0.84f, h * 0.50f)
            lineTo(w * 0.54f, h * 0.58f); lineTo(w * 0.45f, h * 0.88f); lineTo(w * 0.36f, h * 0.58f)
            lineTo(w * 0.08f, h * 0.50f); lineTo(w * 0.36f, h * 0.42f); close()
        }
        drawPath(p, color, style = Stroke(1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun ColorBookmarkPlusIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val bm = Path().apply {
            moveTo(w * 0.22f, h * 0.14f); lineTo(w * 0.78f, h * 0.14f)
            lineTo(w * 0.78f, h * 0.86f); lineTo(w * 0.50f, h * 0.68f)
            lineTo(w * 0.22f, h * 0.86f); close()
        }
        drawPath(bm, color, style = sw)
        drawLine(color, Offset(w * 0.50f, h * 0.32f), Offset(w * 0.50f, h * 0.52f), 1.3.dp.toPx(), StrokeCap.Round)
        drawLine(color, Offset(w * 0.40f, h * 0.42f), Offset(w * 0.60f, h * 0.42f), 1.3.dp.toPx(), StrokeCap.Round)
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
    val wellHeight = if (compact) 23.dp else 28.dp
    val dishHeight = if (compact) 118.dp else 156.dp

    Column(verticalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 9.dp)) {
        // Compact 5x2 Studio Paint Tube Wells (9 fine-art pigments + Mine, matches 121910)
        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
            for (r in 0 until 2) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    for (c in 0 until 5) {
                        val idx = r * 5 + c
                        val (_, argb) = wells[idx]
                        val sel = mode == "paint" && selectedWellIndex == idx
                        val info = StudioColorNaming.describe(argb)
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(wellHeight)
                                .then(
                                    if (sel) {
                                        Modifier
                                            .border(2.dp, palette.accent, RoundedCornerShape(10.dp))
                                            .padding(2.dp)
                                    } else Modifier,
                                )
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(argb))
                                .border(
                                    width = if (sel) 0.dp else 1.dp,
                                    color = if (sel) Color.Transparent else Color(0x28000000),
                                    shape = RoundedCornerShape(8.dp),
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
                                fontSize = if (idx == 9) 10.sp else 12.sp,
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
                .clip(RoundedCornerShape(16.dp))
                .background(Color(0xFFEFE9DD))
                .border(1.5.dp, Color(0xFFD5CCB9), RoundedCornerShape(16.dp))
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
                    Text("Tap a well, paint & swirl on porcelain", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF665C4E))
                    Text("7-band Kubelka-Munk • Saved automatically", fontSize = 9.5.sp, color = Color(0xFF8E8271))
                }
            } else {
                val mixedHex = remember(mixedPreviewArgb) { String.format("#%06X", mixedPreviewArgb and 0x00FFFFFF) }
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = when (mode) {
                            "paint" -> if (waterDilute) "$selectedWellName · Wet" else selectedWellName
                            "swirl" -> if (waterDilute) "Wet swirl blend" else "Swirl to blend"
                            else -> "Drag to sample"
                        },
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color(0xFF423A30),
                        maxLines = 1,
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(9.dp))
                            .background(Color(0xDDFBF8F2))
                            .border(1.dp, Color(0x28000000), RoundedCornerShape(9.dp))
                            .clickable {
                                onUpdateDish(mixedPreviewArgb)
                                onPickColor(mixedPreviewArgb)
                            }
                            .padding(horizontal = 7.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(11.dp)
                                .clip(CircleShape)
                                .background(Color(mixedPreviewArgb))
                                .border(1.dp, Color(0x33000000), CircleShape),
                        )
                        Text(
                            text = "${mixedInfo.name} · $mixedHex",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF3A332A),
                            maxLines = 1,
                        )
                    }
                }
            }

            // Dual-Ring Comparison Loupe on Porcelain Dish (Top = Live Mixed Pigment, Bottom = Previous Brush Color)
            loupeNorm?.let { (nx, ny) ->
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val lx = (nx.coerceIn(0.14f, 0.86f)) * size.width
                    val ly = ((ny - 0.28f).coerceIn(0.20f, 0.78f)) * size.height
                    val outerR = 17.dp.toPx()
                    val ringW = 6.dp.toPx()
                    val arcInset = outerR - ringW * 0.5f - 1.5.dp.toPx()
                    val arcSize = Size(arcInset * 2f, arcInset * 2f)
                    val arcTopLeft = Offset(lx - arcInset, ly - arcInset)

                    drawCircle(Color(0x40000000), outerR + 1.5.dp.toPx(), Offset(lx, ly + 2.dp.toPx()))
                    drawCircle(Color.White, outerR, Offset(lx, ly))
                    // Top half: live mixed/sampled dish pigment
                    drawArc(
                        color = Color(mixedPreviewArgb),
                        startAngle = 180f,
                        sweepAngle = 180f,
                        useCenter = false,
                        topLeft = arcTopLeft,
                        size = arcSize,
                        style = Stroke(width = ringW),
                    )
                    // Bottom half: current active brush color for instant value/hue comparison
                    drawArc(
                        color = Color(activeArgb),
                        startAngle = 0f,
                        sweepAngle = 180f,
                        useCenter = false,
                        topLeft = arcTopLeft,
                        size = arcSize,
                        style = Stroke(width = ringW),
                    )
                    drawCircle(Color(mixedPreviewArgb), (outerR - ringW - 2.dp.toPx()).coerceAtLeast(4.dp.toPx()), Offset(lx, ly))
                    drawCircle(Color.White, outerR, Offset(lx, ly), style = Stroke(1.8.dp.toPx()))
                }
            }
        }

        // Single Crisp Bottom Bar: [ Paint | Swirl | Pick ]  [💧]  [+]  [↺]
        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.5f)))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                listOf("paint" to "Paint", "swirl" to "Swirl", "pick" to "Pick").forEach { (key, title) ->
                    val sel = mode == key
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable { mode = key },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
                    ) {
                        Text(
                            text = when (key) {
                                "paint" -> "🖌"
                                "swirl" -> "◎"
                                else -> "⌖"
                            },
                            fontSize = 11.sp,
                            color = if (sel) Color.White else palette.textSecondary,
                        )
                        Text(
                            text = title,
                            fontSize = 11.5.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }
            // Water Glaze / Wet Dilute Toggle (💧)
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (waterDilute) Color(0xFF0EA5E9).copy(alpha = 0.18f) else palette.panelStrong)
                    .border(
                        width = if (waterDilute) 1.4.dp else 1.dp,
                        color = if (waterDilute) Color(0xFF0EA5E9) else palette.border,
                        shape = RoundedCornerShape(12.dp),
                    )
                    .clickable { waterDilute = !waterDilute },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "💧",
                    fontSize = 14.sp,
                )
            }
            // Save mixed swatch (+)
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .clickable { onSaveMixedSwatch(mixedPreviewArgb) },
                contentAlignment = Alignment.Center,
            ) {
                ColorPlusMiniIcon(palette.textPrimary, Modifier.size(15.dp))
            }
            // Clear porcelain dish (↺)
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .clickable {
                        pixels.fill(0)
                        dishBitmap.setPixels(pixels, 0, DISH_W, 0, 0, DISH_W, DISH_H)
                        dishRevision++
                        hasPaintOnDish = false
                        loadedPigment = null
                        loupeNorm = null
                        runCatching { if (dishFile.exists()) dishFile.delete() }
                        onUpdateDish(0xFFFAF7F0.toInt())
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text("↺", fontSize = 17.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            }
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
    val safeStops = if (stops.size >= 2) stops else listOf(
        0xFFFF4D5A.toInt(), 0xFFFF9233.toInt(), 0xFFFFD83D.toInt(),
        0xFF3CD463.toInt(), 0xFF36BDF8.toInt(), 0xFF6B6BF5.toInt(), 0xFFD946EF.toInt(),
    )
    val safeIdx = selectedStopIndex.coerceIn(0, safeStops.lastIndex)

    val presets = listOf(
        "Rainbow" to listOf(0xFFFF4D5A.toInt(), 0xFFFF9233.toInt(), 0xFFFFD83D.toInt(), 0xFF3CD463.toInt(), 0xFF36BDF8.toInt(), 0xFF6B6BF5.toInt(), 0xFFD946EF.toInt()),
        "Sunset" to listOf(0xFFFF4D6D.toInt(), 0xFFFF8E53.toInt(), 0xFFFFCF56.toInt(), 0xFFA4508B.toInt()),
        "Ocean" to listOf(0xFF0EA5E9.toInt(), 0xFF2DD4BF.toInt(), 0xFF34D399.toInt(), 0xFF6366F1.toInt()),
        "Aurora" to listOf(0xFF22D3EE.toInt(), 0xFF34D399.toInt(), 0xFF818CF8.toInt(), 0xFFE879F9.toInt()),
        "Pastel" to listOf(0xFFFCA5A5.toInt(), 0xFFFDE68A.toInt(), 0xFFA7F3D0.toInt(), 0xFFBFDBFE.toInt(), 0xFFE9D5FF.toInt()),
    )

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // Rainbow / Multicolor header card with terracotta On / Off button (matches 121918!)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.surfaceMuted.copy(alpha = 0.7f))
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .padding(horizontal = 13.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Rainbow / Multicolor", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Text("Strokes paint through the palette below", fontSize = 11.sp, color = palette.textSecondary)
            }
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (enabled) palette.accent else palette.panelStrong)
                    .border(1.dp, if (enabled) palette.accent else palette.border, RoundedCornerShape(11.dp))
                    .clickable { onUpdateMultiColor(!enabled, mode, safeStops) }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (enabled) "On" else "Off",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (enabled) Color.White else palette.textPrimary,
                )
            }
        }

        // Tall smooth horizontal rainbow gradient bar (30.dp, matches 121918!)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(30.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(
                    Brush.horizontalGradient(
                        colors = safeStops.map { Color(it) },
                    ),
                )
                .border(1.dp, palette.border.copy(alpha = 0.6f), RoundedCornerShape(12.dp)),
        )

        // Presets 3-column grid (Rainbow / Sunset / Ocean / Aurora / Pastel)
        Text("Presets", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
        presets.chunked(3).forEach { rowItems ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                rowItems.forEach { (title, anchors) ->
                    val isSelected = safeStops == anchors
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(13.dp))
                            .background(if (isSelected) Color(0xFFFCEEE9) else palette.panelStrong)
                            .border(
                                width = if (isSelected) 1.4.dp else 1.dp,
                                color = if (isSelected) Color(0xFFF29F85) else palette.border,
                                shape = RoundedCornerShape(13.dp),
                            )
                            .clickable { onUpdateMultiColor(true, mode, anchors) }
                            .padding(horizontal = 9.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(14.dp)
                                .clip(RoundedCornerShape(7.dp))
                                .background(Brush.horizontalGradient(anchors.map { Color(it) })),
                        )
                        Text(
                            title,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = palette.textPrimary,
                            maxLines = 1,
                        )
                    }
                }
                repeat(3 - rowItems.size) { Spacer(Modifier.weight(1f)) }
            }
        }

        // Native C++20 Multi-Color Brush Mode: Gradient (along stroke) | Ribbon (across brush) | Step (cycle per dab)
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text("Stroke Mode", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(38.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                listOf(
                    "Gradient" to NativeEngineBridge.MULTI_MODE_GRADIENT,
                    "Ribbon" to NativeEngineBridge.MULTI_MODE_RIBBON,
                    "Step" to NativeEngineBridge.MULTI_MODE_CYCLE,
                ).forEach { (lbl, m) ->
                    val sel = mode == m
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (sel) palette.accent else Color.Transparent)
                            .clickable { onUpdateMultiColor(true, m, safeStops) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            lbl,
                            fontSize = 11.5.sp,
                            fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (sel) Color.White else palette.textPrimary,
                        )
                    }
                }
            }
        }

        // Colors (N/8) header + Set to Active pill + trash icon (matches 121918!)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Colors (${safeStops.size}/8)", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textSecondary)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(9.dp))
                        .clickable {
                            val next = safeStops.toMutableList()
                            next[safeIdx] = activeArgb
                            onUpdateMultiColor(true, mode, next)
                        }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                ) {
                    Text("Set to Active", fontSize = 11.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(9.dp))
                        .clickable {
                            if (safeStops.size > 2) {
                                val next = safeStops.toMutableList().also { it.removeAt(safeIdx) }
                                selectedStopIndex = (safeIdx - 1).coerceAtLeast(0)
                                onUpdateMultiColor(enabled, mode, next)
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("🗑", fontSize = 12.sp, color = palette.textSecondary)
                }
            }
        }

        // Rounded color-stop squares + dashed '+' tile
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            safeStops.forEachIndexed { idx, c ->
                val sel = idx == safeIdx
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .then(
                            if (sel) {
                                Modifier
                                    .border(2.dp, palette.accent, RoundedCornerShape(11.dp))
                                    .padding(2.dp)
                            } else Modifier,
                        )
                        .clip(RoundedCornerShape(9.dp))
                        .background(Color(c))
                        .border(if (sel) 0.dp else 1.dp, if (sel) Color.Transparent else palette.border, RoundedCornerShape(9.dp))
                        .clickable {
                            selectedStopIndex = idx
                            onPickColor(c)
                        },
                )
            }
            if (safeStops.size < 8) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.panelStrong)
                        .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                        .clickable {
                            val next = safeStops + activeArgb
                            selectedStopIndex = next.lastIndex
                            onUpdateMultiColor(true, mode, next)
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    ColorPlusMiniIcon(palette.textSecondary, Modifier.size(13.dp))
                }
            }
        }
    }
}

/**
 * Palettes Tab matching Screenshot_20261230_121934 verbatim:
 * - Hex input pill with live color dot + [+ Save]
 * - [Swatches · N] terracotta pill + [+ New]
 * - Color Cards · N  |  < 1/4 >  |  [Grid]  |  Edit
 * - 2-column Color Cards grid (6 per page) or compact swatch grid
 * - Bottom Curated Palette Strip (Studio | Earth | Ocean | Pastel | Night) + custom palettes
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
    var hexInput by remember(activeColor) { mutableStateOf(String.format("#%06X", activeColor and 0xFFFFFF)) }
    var currentPage by remember { mutableIntStateOf(0) }
    val pageSize = 6
    val totalPages = max(1, (savedSwatches.size + pageSize - 1) / pageSize)
    val safePage = currentPage.coerceIn(0, totalPages - 1)
    val pageSwatches = remember(savedSwatches, safePage) {
        savedSwatches.drop(safePage * pageSize).take(pageSize)
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // Row 1: Pill Hex input with color dot + [+ Save] (matches 121934!)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .background(Color(activeColor))
                        .border(1.dp, palette.border, CircleShape),
                )
                BasicTextField(
                    value = hexInput,
                    onValueChange = { raw ->
                        val cleaned = raw.uppercase().filter { it in "#0123456789ABCDEF" }.take(7)
                        hexInput = cleaned
                        StudioColorNaming.parseHexOrNull(cleaned)?.let { onPickColor(it) }
                    },
                    singleLine = true,
                    textStyle = TextStyle(
                        color = palette.textPrimary,
                        fontSize = 13.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Medium,
                    ),
                    cursorBrush = SolidColor(palette.accent),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(
                modifier = Modifier
                    .height(40.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(13.dp))
                    .clickable { onToggleSavedSwatch(activeColor) }
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                ColorPlusMiniIcon(palette.textPrimary, Modifier.size(12.dp))
                Text("Save", fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            }
        }

        // Row 2: [Swatches · N] terracotta pill + [+ New] (matches 121934!)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(11.dp))
                    .background(palette.accent)
                    .padding(horizontal = 13.dp, vertical = 7.dp),
            ) {
                Text("Swatches · ${savedSwatches.size}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(11.dp))
                    .background(palette.panelStrong)
                    .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                    .clickable {
                        onSavePalette(
                            SavedPalette(
                                "custom_${System.currentTimeMillis()}",
                                "$colorName Set",
                                listOf(activeColor) + StudioPresets.shadeLightRamp(activeColor).filter { it != activeColor }.take(5),
                            ),
                        )
                    }
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                ColorPlusMiniIcon(palette.textPrimary, Modifier.size(11.dp))
                Text("New", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
            }
        }

        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.6f)))

        // Row 3: Color Cards · N  |  < 1/4 >  |  [⊞ Grid]  |  Edit (matches 121934!)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                "${if (colorCardsView) "Color Cards" else "Swatches"} · ${savedSwatches.size}",
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = palette.textSecondary,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (colorCardsView && totalPages > 1) {
                    Box(
                        modifier = Modifier
                            .size(26.dp)
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.surfaceMuted)
                            .clickable(enabled = safePage > 0) { currentPage = (safePage - 1).coerceAtLeast(0) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("‹", fontSize = 15.sp, color = if (safePage > 0) palette.textPrimary else palette.textSecondary.copy(alpha = 0.4f))
                    }
                    Text("${safePage + 1}/$totalPages", fontSize = 11.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .size(26.dp)
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.surfaceMuted)
                            .clickable(enabled = safePage < totalPages - 1) { currentPage = (safePage + 1).coerceAtMost(totalPages - 1) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("›", fontSize = 15.sp, color = if (safePage < totalPages - 1) palette.textPrimary else palette.textSecondary.copy(alpha = 0.4f))
                    }
                }
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (colorCardsView) Color(0xFFFCEEE9) else palette.surfaceMuted)
                        .border(1.dp, if (colorCardsView) Color(0xFFF29F85) else palette.border, RoundedCornerShape(9.dp))
                        .clickable(onClick = onToggleColorCardsView)
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(if (colorCardsView) "⊞ Grid" else "☰ Cards", fontSize = 11.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
                }
                Text(
                    if (manageSwatches) "Done" else "Edit",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = if (manageSwatches) palette.accent else palette.textPrimary,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { manageSwatches = !manageSwatches }
                        .padding(horizontal = 4.dp, vertical = 3.dp),
                )
            }
        }

        if (colorCardsView) {
            // 2-Column Color Cards Grid (matches 121934!)
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                pageSwatches.chunked(2).forEach { pair ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        pair.forEach { c ->
                            val info = remember(c) { StudioColorNaming.describe(c) }
                            val hex = remember(c) { String.format("#%06X", c and 0xFFFFFF) }
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(13.dp))
                                    .background(palette.surfaceMuted.copy(alpha = 0.65f))
                                    .border(
                                        width = if (c == activeColor) 1.5.dp else 1.dp,
                                        color = if (c == activeColor) palette.accent else palette.border,
                                        shape = RoundedCornerShape(13.dp),
                                    )
                                    .clickable {
                                        if (manageSwatches) onToggleSavedSwatch(c) else onPickColor(c)
                                    }
                                    .padding(horizontal = 9.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(9.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(RoundedCornerShape(7.dp))
                                        .background(Color(c))
                                        .border(1.dp, palette.border, RoundedCornerShape(7.dp)),
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(info.name, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(hex, fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = palette.textSecondary, maxLines = 1)
                                }
                                if (manageSwatches) {
                                    Text("×", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = palette.danger)
                                }
                            }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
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
                                .height(28.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(c))
                                .border(if (c == activeColor) 2.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(8.dp))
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

        Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.border.copy(alpha = 0.6f)))

        // Export Saved Swatches as Adobe .ACO or .JSON
        if (savedSwatches.isNotEmpty()) {
            val exportCtx = LocalContext.current
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Export Swatches",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textSecondary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioChip(
                        label = "↓ .ACO",
                        selected = false,
                        palette = palette,
                        onClick = {
                            StudioPaletteExporter.exportAndShare(
                                context = exportCtx,
                                paletteName = "Atelier Swatches",
                                colors = savedSwatches,
                                asAco = true,
                            )
                        },
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = "↓ .JSON",
                        selected = false,
                        palette = palette,
                        onClick = {
                            StudioPaletteExporter.exportAndShare(
                                context = exportCtx,
                                paletteName = "Atelier Swatches",
                                colors = savedSwatches,
                                asAco = false,
                            )
                        },
                        modifier = Modifier,
                    )
                }
            }
        }

        // Curated Palette Strip (Studio | Earth | Ocean | Pastel | Night + Save + 6 swatches, matches 121934!)
        CuratedPaletteStripBar(
            activeArgb = activeColor,
            palette = palette,
            onPickColor = onPickColor,
            onSaveCuratedPalette = onSavePalette,
        )

        // Custom Saved Palettes
        if (palettes.isNotEmpty()) {
            val palExportCtx = LocalContext.current
            Text("My Palettes", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
            palettes.forEach { sp ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.surfaceMuted.copy(alpha = 0.7f))
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(8.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(sp.name, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = ".ACO",
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.accent,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(6.dp))
                                    .clickable(onClick = {
                                        StudioPaletteExporter.exportAndShare(
                                            context = palExportCtx,
                                            paletteName = sp.name,
                                            colors = sp.colors,
                                            asAco = true,
                                        )
                                    })
                                    .padding(horizontal = 5.dp, vertical = 2.dp),
                            )
                            Text(
                                text = ".JSON",
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.textSecondary,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(6.dp))
                                    .clickable(onClick = {
                                        StudioPaletteExporter.exportAndShare(
                                            context = palExportCtx,
                                            paletteName = sp.name,
                                            colors = sp.colors,
                                            asAco = false,
                                        )
                                    })
                                    .padding(horizontal = 5.dp, vertical = 2.dp),
                            )
                            Text(
                                "+",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.accent,
                                modifier = Modifier.clickable(onClick = {
                                    val nextCols = (sp.colors + activeColor).distinct().take(8)
                                    onSavePalette(sp.copy(colors = nextCols))
                                }),
                            )
                            Text(
                                "×",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.textSecondary,
                                modifier = Modifier.clickable(onClick = { onDeletePalette(sp.id) }),
                            )
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        sp.colors.forEach { c ->
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(24.dp)
                                    .clip(RoundedCornerShape(7.dp))
                                    .background(Color(c))
                                    .border(if (c == activeColor) 2.dp else 1.dp, if (c == activeColor) palette.accent else palette.border, RoundedCornerShape(7.dp))
                                    .clickable(onClick = { onPickColor(c) }),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ColorSpeakerMiniIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val body = Path().apply {
            moveTo(w * 0.14f, h * 0.38f)
            lineTo(w * 0.34f, h * 0.38f)
            lineTo(w * 0.56f, h * 0.18f)
            lineTo(w * 0.56f, h * 0.82f)
            lineTo(w * 0.34f, h * 0.62f)
            lineTo(w * 0.14f, h * 0.62f)
            close()
        }
        drawPath(body, color, style = sw)
        drawArc(
            color = color,
            startAngle = -42f,
            sweepAngle = 84f,
            useCenter = false,
            topLeft = Offset(w * 0.52f, h * 0.32f),
            size = Size(w * 0.22f, h * 0.36f),
            style = sw,
        )
        drawArc(
            color = color,
            startAngle = -45f,
            sweepAngle = 90f,
            useCenter = false,
            topLeft = Offset(w * 0.56f, h * 0.20f),
            size = Size(w * 0.34f, h * 0.60f),
            style = sw,
        )
    }
}

