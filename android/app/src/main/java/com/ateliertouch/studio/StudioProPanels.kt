package com.ateliertouch.studio

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Native C++20 Pro Studio Modals:
 *  - Adjustments (Levels, HSL, Color Balance, Curves LUT Presets, Wet-on-Wet Watercolor)
 *  - Perspective Homography Warp (4-corner keystone presets)
 *  - Text Tool Stamp (Font size, Bold/Italic, Outline, New Layer)
 *  - Vector Ink & QuickShape actions
 */
@Composable
fun AdjustmentsStudioModal(
    state: StudioUiState,
    palette: StudioPalette,
    onApplyLevels: (blackPt: Float, gamma: Float, whitePt: Float, outB: Float, outW: Float) -> Unit,
    onApplyHsl: (hueDeg: Float, sat: Float, light: Float) -> Unit,
    onApplyColorBalance: (cr: Float, mg: Float, yb: Float) -> Unit,
    onApplyCurvesPreset: (presetId: Int) -> Unit,
    onWetPaperAll: () -> Unit,
    onDryPaperAll: () -> Unit,
    onApplyWatercolorBloom: () -> Unit,
    onApplyPerspectiveWarp: (topInset: Float, bottomInset: Float, leftTilt: Float) -> Unit,
    onClose: () -> Unit,
) {
    var tab by remember { mutableIntStateOf(0) } // 0=Levels, 1=HSL, 2=ColorBal, 3=Curves, 4=Wet/Warp
    var blackPt by remember { mutableFloatStateOf(0.05f) }
    var gamma by remember { mutableFloatStateOf(1.0f) }
    var whitePt by remember { mutableFloatStateOf(0.95f) }

    var hueDeg by remember { mutableFloatStateOf(0f) }
    var satDelta by remember { mutableFloatStateOf(0f) }
    var lightDelta by remember { mutableFloatStateOf(0f) }

    var cyanRed by remember { mutableFloatStateOf(0f) }
    var magGreen by remember { mutableFloatStateOf(0f) }
    var yelBlue by remember { mutableFloatStateOf(0f) }

    var topInset by remember { mutableFloatStateOf(0.12f) }
    var bottomInset by remember { mutableFloatStateOf(0f) }
    var leftTilt by remember { mutableFloatStateOf(0f) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 18.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(16.dp)
    ) {
        Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Adjustments & Physics",
                    color = palette.textPrimary,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    "Done",
                    color = palette.accent,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { onClose() }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                listOf("Levels", "HSL", "Balance", "Curves", "Wet/Warp").forEachIndexed { idx, label ->
                    val sel = tab == idx
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (sel) palette.accent else palette.surfaceMuted)
                            .clickable { tab = idx }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            color = if (sel) Color.White else palette.textPrimary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                        )
                    }
                }
            }
            Spacer(Modifier.height(14.dp))

            when (tab) {
                0 -> {
                    AdjSlider("Black Point", blackPt, 0f..0.6f, palette) { blackPt = it }
                    AdjSlider("Midtone Gamma", gamma, 0.35f..2.6f, palette) { gamma = it }
                    AdjSlider("White Point", whitePt, 0.4f..1f, palette) { whitePt = it }
                    Spacer(Modifier.height(10.dp))
                    ActionBtn("Apply Levels (C++ LUT)", palette) {
                        onApplyLevels(blackPt, gamma, whitePt, 0f, 1f)
                    }
                }
                1 -> {
                    AdjSlider("Hue Shift (${hueDeg.toInt()}°)", hueDeg, -180f..180f, palette) { hueDeg = it }
                    AdjSlider("Saturation", satDelta, -1f..1f, palette) { satDelta = it }
                    AdjSlider("Lightness", lightDelta, -1f..1f, palette) { lightDelta = it }
                    Spacer(Modifier.height(10.dp))
                    ActionBtn("Apply HSL Shader", palette) {
                        onApplyHsl(hueDeg, satDelta, lightDelta)
                    }
                }
                2 -> {
                    AdjSlider("Cyan ↔ Red", cyanRed, -1f..1f, palette) { cyanRed = it }
                    AdjSlider("Magenta ↔ Green", magGreen, -1f..1f, palette) { magGreen = it }
                    AdjSlider("Yellow ↔ Blue", yelBlue, -1f..1f, palette) { yelBlue = it }
                    Spacer(Modifier.height(10.dp))
                    ActionBtn("Apply Color Balance", palette) {
                        onApplyColorBalance(cyanRed, magGreen, yelBlue)
                    }
                }
                3 -> {
                    Text("Monotonic Cubic Hermite Curves", color = palette.textSecondary, fontSize = 12.sp)
                    Spacer(Modifier.height(8.dp))
                    listOf(
                        1 to "S-Curve Contrast",
                        2 to "Lift Shadows",
                        3 to "Matte Film",
                        4 to "Deep Punch",
                    ).forEach { (id, title) ->
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.surfaceMuted)
                                .clickable { onApplyCurvesPreset(id) }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                        ) {
                            Text(title, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
                else -> {
                    Text("Wet-on-Wet Watercolor Paper", color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        SmallPill(if (state.paperWet) "Paper: WET" else "Wet Paper", state.paperWet, palette, Modifier.weight(1f)) {
                            onWetPaperAll()
                        }
                        SmallPill("Dry Paper", false, palette, Modifier.weight(1f)) {
                            onDryPaperAll()
                        }
                        SmallPill("Bloom", false, palette, Modifier.weight(1f)) {
                            onApplyWatercolorBloom()
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    Text("Perspective 4-Corner Homography Warp", color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    AdjSlider("Top Keystone", topInset, 0f..0.35f, palette) { topInset = it }
                    AdjSlider("Bottom Keystone", bottomInset, 0f..0.35f, palette) { bottomInset = it }
                    AdjSlider("Side Tilt", leftTilt, -0.25f..0.25f, palette) { leftTilt = it }
                    Spacer(Modifier.height(8.dp))
                    ActionBtn("Apply Perspective Warp", palette) {
                        onApplyPerspectiveWarp(topInset, bottomInset, leftTilt)
                    }
                }
            }
        }
    }
}

@Composable
fun TextStampModal(
    palette: StudioPalette,
    defaultColorArgb: Int,
    onStampText: (text: String, sizePx: Float, bold: Boolean, italic: Boolean, outline: Boolean, newLayer: Boolean, colorArgb: Int) -> Unit,
    onClose: () -> Unit,
) {
    var text by remember { mutableStateOf("Atelier Touch") }
    var sizePx by remember { mutableFloatStateOf(120f) }
    var bold by remember { mutableStateOf(true) }
    var italic by remember { mutableStateOf(false) }
    var outline by remember { mutableStateOf(false) }
    var newLayer by remember { mutableStateOf(true) }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 20.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(16.dp)
    ) {
        Column {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Stamp Text", color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    "Cancel",
                    color = palette.textSecondary,
                    fontSize = 13.sp,
                    modifier = Modifier.clickable { onClose() }.padding(6.dp),
                )
            }
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                singleLine = true,
                label = { Text("Text") },
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            AdjSlider("Size (${sizePx.toInt()} px)", sizePx, 28f..320f, palette) { sizePx = it }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                SmallPill("Bold", bold, palette, Modifier.weight(1f)) { bold = !bold }
                SmallPill("Italic", italic, palette, Modifier.weight(1f)) { italic = !italic }
                SmallPill("Outline", outline, palette, Modifier.weight(1f)) { outline = !outline }
                SmallPill(if (newLayer) "New Lyr" else "Active", newLayer, palette, Modifier.weight(1f)) { newLayer = !newLayer }
            }
            Spacer(Modifier.height(14.dp))
            ActionBtn("Stamp onto Canvas", palette) {
                if (text.isNotBlank()) {
                    onStampText(text.trim(), sizePx, bold, italic, outline, newLayer, defaultColorArgb)
                }
                onClose()
            }
        }
    }
}

@Composable
private fun AdjSlider(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    palette: StudioPalette,
    onChange: (Float) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = palette.textSecondary, fontSize = 12.sp)
            Text(String.format("%.2f", value), color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }
        Slider(
            value = value,
            onValueChange = onChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = palette.accent,
                activeTrackColor = palette.accent,
                inactiveTrackColor = palette.sliderTrack,
            ),
        )
    }
}

@Composable
private fun SmallPill(
    label: String,
    active: Boolean,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) palette.accent else palette.surfaceMuted)
            .clickable { onClick() }
            .padding(vertical = 9.dp, horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (active) Color.White else palette.textPrimary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
private fun ActionBtn(
    label: String,
    palette: StudioPalette,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().height(44.dp),
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = palette.accent, contentColor = Color.White),
    ) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    }
}
