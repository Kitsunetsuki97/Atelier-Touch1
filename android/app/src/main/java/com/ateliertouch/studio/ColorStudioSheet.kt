package com.ateliertouch.studio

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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.hypot

/**
 * Compact edge-hugging v0.6 Color Studio:
 * Full non-truncated color names, Shade & Light Ramp, micro-nudges, Recent Colors,
 * and 5 tabs: Tones | Wheel | Mix (Porcelain Mixing Dish) | Multi | Palettes.
 */
@Composable
fun ColorStudioSheet(
    state: StudioUiState,
    palette: StudioPalette,
    onSelectTab: (ColorTab) -> Unit,
    onPickColor: (Int) -> Unit,
    onMixPigmentKM: (Int, Int, Float) -> Int,
    onSavePalette: (SavedPalette) -> Unit,
    onUpdateDishColor: (Int) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val hsv = remember(state.colorArgb) {
        FloatArray(3).also { AndroidColor.colorToHSV(state.colorArgb, it) }
    }
    var hue by remember { mutableFloatStateOf(hsv[0]) }
    var sat by remember { mutableFloatStateOf(hsv[1]) }
    var valC by remember { mutableFloatStateOf(hsv[2]) }

    LaunchedEffect(state.colorArgb) {
        val next = FloatArray(3)
        AndroidColor.colorToHSV(state.colorArgb, next)
        hue = next[0]; sat = next[1]; valC = next[2]
    }

    val colorName = remember(state.colorArgb) { StudioPresets.colorName(state.colorArgb) }
    val ramp = remember(state.colorArgb) { StudioPresets.shadeLightRamp(state.colorArgb) }
    val hexText = remember(state.colorArgb) { String.format("#%06X", state.colorArgb and 0xFFFFFF) }

    Column(
        modifier = modifier
            .width(304.dp)
            .heightIn(max = 510.dp)
            .shadow(18.dp, RoundedCornerShape(22.dp))
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Two-tier header: Full Color Name (no truncation) + Active Swatch + Done
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color(state.colorArgb))
                    .border(1.5.dp, palette.border, CircleShape),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = colorName,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Visible,
                )
                Text(hexText, fontSize = 10.sp, color = palette.textSecondary)
            }
            StudioChip("Done", true, palette, onClose)
        }

        // Always-reachable 7-step Shade & Light Ramp (cool shadow -> warm light)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(22.dp)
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
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            StudioChip("Cool", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = -10f)) }, Modifier.weight(1f))
            StudioChip("Warm", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dHue = 10f)) }, Modifier.weight(1f))
            StudioChip("Dark", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = -0.10f)) }, Modifier.weight(1f))
            StudioChip("Light", false, palette, { onPickColor(StudioPresets.nudgeColor(state.colorArgb, dVal = 0.10f)) }, Modifier.weight(1f))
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
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (sel) palette.panelStrong else Color.Transparent)
                        .clickable { onSelectTab(tab) }
                        .padding(vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = tab.label,
                        fontSize = 10.sp,
                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                        color = if (sel) palette.accent else palette.textSecondary,
                        maxLines = 1,
                    )
                }
            }
        }

        // Tab Body
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState()),
        ) {
            when (state.colorTab) {
                ColorTab.TONES -> QuickTonesTabContent(palette, onPickColor)
                ColorTab.WHEEL -> WheelTabContent(
                    hue = hue,
                    sat = sat,
                    valC = valC,
                    palette = palette,
                    onHueChange = { h ->
                        hue = h
                        onPickColor(AndroidColor.HSVToColor(floatArrayOf(h, sat, valC)))
                    },
                    onSvChange = { s, v ->
                        sat = s; valC = v
                        onPickColor(AndroidColor.HSVToColor(floatArrayOf(hue, s, v)))
                    },
                    onPickColor = onPickColor,
                    onSaveHarmonyPalette = {
                        val harmony = listOf(0f, 30f, -30f, 150f, 180f, 210f).map { dh ->
                            AndroidColor.HSVToColor(floatArrayOf((hue + dh + 360f) % 360f, sat, valC))
                        }
                        onSavePalette(SavedPalette("h_${System.currentTimeMillis()}", "$colorName Harmony", harmony))
                    },
                )
                ColorTab.MIX -> PorcelainMixingDishContent(
                    activeArgb = state.colorArgb,
                    dishArgb = state.dishMixedArgb,
                    palette = palette,
                    onMixKM = onMixPigmentKM,
                    onUpdateDish = onUpdateDishColor,
                    onPickColor = onPickColor,
                )
                ColorTab.MULTI -> MultiToneTabContent(hue, sat, valC, palette, onPickColor)
                ColorTab.PALETTES -> PalettesTabContent(
                    palettes = state.savedPalettes,
                    activeColor = state.colorArgb,
                    hue = hue,
                    sat = sat,
                    valC = valC,
                    colorName = colorName,
                    palette = palette,
                    onPickColor = onPickColor,
                    onSavePalette = onSavePalette,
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
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(Color(c))
                        .border(if (c == state.colorArgb) 2.dp else 1.dp, if (c == state.colorArgb) palette.accent else palette.border, CircleShape)
                        .clickable { onPickColor(c) },
                )
            }
        }
    }
}

@Composable
private fun QuickTonesTabContent(palette: StudioPalette, onPickColor: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // 50-swatch 10x5 matrix
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .border(1.dp, palette.border, RoundedCornerShape(10.dp)),
        ) {
            for (r in 0 until 5) {
                Row(modifier = Modifier.fillMaxWidth().height(26.dp)) {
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
            modifier = Modifier.fillMaxWidth().height(22.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
        ) {
            StudioPresets.GRAYSCALE_BAR.forEach { argb ->
                Box(Modifier.weight(1f).fillMaxHeight().background(Color(argb)).clickable { onPickColor(argb) })
            }
        }
        Text("Skin & Earth", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
        Row(
            modifier = Modifier.fillMaxWidth().height(22.dp).clip(RoundedCornerShape(6.dp)).border(1.dp, palette.border, RoundedCornerShape(6.dp)),
        ) {
            StudioPresets.SKIN_EARTH_BAR.forEach { argb ->
                Box(Modifier.weight(1f).fillMaxHeight().background(Color(argb)).clickable { onPickColor(argb) })
            }
        }
    }
}

@Composable
private fun WheelTabContent(
    hue: Float,
    sat: Float,
    valC: Float,
    palette: StudioPalette,
    onHueChange: (Float) -> Unit,
    onSvChange: (Float, Float) -> Unit,
    onPickColor: (Int) -> Unit,
    onSaveHarmonyPalette: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(142.dp)
                .clip(RoundedCornerShape(12.dp))
                .pointerInput(hue) {
                    detectTapGestures { p ->
                        onSvChange((p.x / size.width).coerceIn(0f, 1f), (1f - p.y / size.height).coerceIn(0f, 1f))
                    }
                }
                .pointerInput(hue) {
                    detectDragGestures { ch, _ ->
                        ch.consume()
                        onSvChange((ch.position.x / size.width).coerceIn(0f, 1f), (1f - ch.position.y / size.height).coerceIn(0f, 1f))
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val base = Color(AndroidColor.HSVToColor(floatArrayOf(hue, 1f, 1f)))
                drawRect(Brush.horizontalGradient(listOf(Color.White, base)))
                drawRect(Brush.verticalGradient(listOf(Color.Transparent, Color.Black)))
                val cx = sat * size.width
                val cy = (1f - valC) * size.height
                drawCircle(Color.White, 8.dp.toPx(), Offset(cx, cy), style = Stroke(2.5.dp.toPx()))
                drawCircle(Color.Black.copy(alpha = 0.45f), 9.dp.toPx(), Offset(cx, cy), style = Stroke(1.dp.toPx()))
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(18.dp)
                .clip(RoundedCornerShape(9.dp))
                .pointerInput(sat, valC) {
                    detectTapGestures { p -> onHueChange(((p.x / size.width) * 360f).coerceIn(0f, 360f)) }
                }
                .pointerInput(sat, valC) {
                    detectDragGestures { ch, _ ->
                        ch.consume()
                        onHueChange(((ch.position.x / size.width) * 360f).coerceIn(0f, 360f))
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                drawRect(Brush.horizontalGradient(listOf(Color.Red, Color.Yellow, Color.Green, Color.Cyan, Color.Blue, Color.Magenta, Color.Red)))
                val tx = (hue / 360f) * size.width
                drawCircle(Color.White, 8.dp.toPx(), Offset(tx, size.height / 2f), style = Stroke(2.dp.toPx()))
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Color Harmonies", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
            Text(
                "+ Save Set",
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent,
                modifier = Modifier.clickable(onClick = onSaveHarmonyPalette),
            )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            listOf(-30f, 30f, 120f, 180f, 240f).forEach { dh ->
                val c = AndroidColor.HSVToColor(floatArrayOf((hue + dh + 360f) % 360f, sat, valC))
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(22.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(c))
                        .border(1.dp, palette.border, RoundedCornerShape(6.dp))
                        .clickable { onPickColor(c) },
                )
            }
        }
    }
}

@Composable
private fun PorcelainMixingDishContent(
    activeArgb: Int,
    dishArgb: Int,
    palette: StudioPalette,
    onMixKM: (Int, Int, Float) -> Int,
    onUpdateDish: (Int) -> Unit,
    onPickColor: (Int) -> Unit,
) {
    var mode by remember { mutableStateOf("paint") } // paint | swirl | pick
    val wells = remember(activeArgb) {
        listOf("Mine" to activeArgb) + StudioPresets.DISH_STUDIO_PIGMENTS
    }

    // Light-protected porcelain surface even in dark mode
    Column(verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        // 5x2 studio pigment wells
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            for (r in 0 until 2) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    for (c in 0 until 5) {
                        val (name, argb) = wells[r * 5 + c]
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable {
                                    val next = onMixKM(dishArgb, argb, if (mode == "swirl") 0.50f else 0.35f)
                                    onUpdateDish(next)
                                },
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(Color(argb))
                                    .border(1.dp, Color(0x33000000), CircleShape),
                            )
                            Text(
                                text = if (r == 0 && c == 0) "Mine" else name.split(" ").last(),
                                fontSize = 8.sp,
                                color = palette.textSecondary,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }

        // Glazed Porcelain Dish (Kubelka-Munk pigment mixing)
        Box(
            modifier = Modifier
                .size(116.dp)
                .shadow(6.dp, CircleShape)
                .clip(CircleShape)
                .background(Color(0xFFFAF9F6))
                .border(2.dp, Color(0xFFDAD6CE), CircleShape)
                .pointerInput(dishArgb, activeArgb, mode) {
                    detectTapGestures {
                        if (mode == "pick") onPickColor(dishArgb)
                        else {
                            val next = onMixKM(dishArgb, activeArgb, 0.42f)
                            onUpdateDish(next)
                        }
                    }
                }
                .pointerInput(dishArgb, activeArgb, mode) {
                    detectDragGestures { ch, _ ->
                        ch.consume()
                        if (mode == "swirl" || mode == "paint") {
                            val dist = hypot(ch.position.x - size.width * 0.5f, ch.position.y - size.height * 0.5f)
                            val t = (dist / (size.width * 0.5f)).coerceIn(0.08f, 0.32f)
                            onUpdateDish(onMixKM(dishArgb, activeArgb, t))
                        } else {
                            onPickColor(dishArgb)
                        }
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(72.dp)
                    .clip(CircleShape)
                    .background(
                        Brush.radialGradient(
                            colors = listOf(Color(dishArgb), Color(onMixKM(dishArgb, activeArgb, 0.3f))),
                        )
                    )
                    .border(1.dp, Color(0x22000000), CircleShape),
            )
        }

        // Paint | Swirl | Pick + Save / Clear
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            StudioChip("Paint", mode == "paint", palette, { mode = "paint" }, Modifier.weight(1f))
            StudioChip("Swirl", mode == "swirl", palette, { mode = "swirl" }, Modifier.weight(1f))
            StudioChip("Pick", mode == "pick", palette, { mode = "pick" }, Modifier.weight(1f))
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            StudioChip("Clear", false, palette, { onUpdateDish(0xFFFAF7F0.toInt()) }, Modifier.weight(1f))
            StudioChip("Use Mixed", true, palette, { onPickColor(dishArgb) }, Modifier.weight(1.3f))
        }
    }
}

@Composable
private fun MultiToneTabContent(
    hue: Float,
    sat: Float,
    valC: Float,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
) {
    val sets = listOf(
        "Sunset Ribbon" to listOf(0xFF1C1033.toInt(), 0xFF9D2B5C.toInt(), 0xFFF27D3B.toInt(), 0xFFFFE8A3.toInt()),
        "Ocean Wash" to listOf(0xFF0A1926.toInt(), 0xFF16536E.toInt(), 0xFF4F9EB8.toInt(), 0xFFE3F2F8.toInt()),
        "Forest Canopy" to listOf(0xFF1C2B22.toInt(), 0xFF3E6B47.toInt(), 0xFF8AB571.toInt(), 0xFFF2EEDB.toInt()),
        "Active Analogous" to listOf(-40f, -15f, 15f, 40f).map { dh ->
            AndroidColor.HSVToColor(floatArrayOf((hue + dh + 360f) % 360f, sat, valC))
        },
    )
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        sets.forEach { (title, cols) ->
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textSecondary)
                Row(
                    modifier = Modifier.fillMaxWidth().height(26.dp).clip(RoundedCornerShape(8.dp)).border(1.dp, palette.border, RoundedCornerShape(8.dp)),
                ) {
                    cols.forEach { c ->
                        Box(Modifier.weight(1f).fillMaxHeight().background(Color(c)).clickable { onPickColor(c) })
                    }
                }
            }
        }
    }
}

@Composable
private fun PalettesTabContent(
    palettes: List<SavedPalette>,
    activeColor: Int,
    hue: Float,
    sat: Float,
    valC: Float,
    colorName: String,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onSavePalette: (SavedPalette) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        StudioChip("From Harmony", true, palette, {
            val cols = listOf(0f, 30f, -30f, 120f, 180f, 240f).map { dh ->
                AndroidColor.HSVToColor(floatArrayOf((hue + dh + 360f) % 360f, sat, valC))
            }
            onSavePalette(SavedPalette("pal_${System.currentTimeMillis()}", "$colorName Set", cols))
        }, Modifier.fillMaxWidth())

        palettes.forEach { sp ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .padding(7.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(sp.name, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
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
    }
}
