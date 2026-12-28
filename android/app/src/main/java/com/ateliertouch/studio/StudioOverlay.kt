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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

enum class DockSlot(
    val label: String,
    val brushMode: Int,
    val defaultHardness: Float,
    val defaultSpacing: Float,
    val defaultSize: Float,
    val defaultOpacity: Float,
) {
    INK("Ink", NativeEngineBridge.BRUSH_PAINT, 0.94f, 0.10f, 8f, 1.0f),
    BRUSH("Brush", NativeEngineBridge.BRUSH_PAINT, 0.35f, 0.12f, 28f, 0.72f),
    PIGMENT("KM", NativeEngineBridge.BRUSH_PIGMENT_KM, 0.45f, 0.12f, 34f, 0.85f),
    SMUDGE("Smudge", NativeEngineBridge.BRUSH_SMUDGE, 0.25f, 0.10f, 36f, 0.75f),
    ERASER("Erase", NativeEngineBridge.BRUSH_ERASER, 0.82f, 0.10f, 30f, 1.0f),
}

data class StudioUiState(
    val activeSlot: DockSlot = DockSlot.INK,
    val activeColorArgb: Int = 0xFF1A1A1E.toInt(),
    val brushSize: Float = 8f,
    val brushOpacity: Float = 1.0f,
    val showLayersDrawer: Boolean = false,
    val showColorPicker: Boolean = false,
    val showBrushTuning: Boolean = false,
    val snapshot: EngineSnapshot = EngineSnapshot(),
    val layers: List<LayerUiInfo> = emptyList(),
    val brushFileCount: Int = 0,
    val exportStatus: String = "",
)

private val BgPanel = Color(0xE81C1C21)
private val BgPanelSolid = Color(0xFF1C1C21)
private val BgChip = Color(0xFF282830)
private val BorderSubtle = Color(0xFF34343F)
private val AccentColor = Color(0xFFE85D3F)
private val TextPrimary = Color(0xFFF3F3F5)
private val TextMuted = Color(0xFFA0A0AD)

private val QuickToneSwatches = listOf(
    0xFF141418.toInt(), // Carbon Ink
    0xFF3E3A36.toInt(), // Warm Graphite
    0xFF7C4D3B.toInt(), // Burnt Umber
    0xFFC94A38.toInt(), // Vermilion
    0xFFE29D3B.toInt(), // Yellow Ochre
    0xFF3F7D58.toInt(), // Viridian
    0xFF2E5C8A.toInt(), // Ultramarine
    0xFFF4EFE6.toInt(), // Titanium White
)

private val PaperPresets = listOf(
    NativeEngineBridge.PAPER_SMOOTH to "Smooth",
    NativeEngineBridge.PAPER_COLD_PRESS to "Cold Press",
    NativeEngineBridge.PAPER_HOT_PRESS to "Hot Press",
    NativeEngineBridge.PAPER_CHARCOAL to "Charcoal",
)

@Composable
fun StudioOverlay(
    state: StudioUiState,
    onSelectSlot: (DockSlot) -> Unit,
    onColorChanged: (Int) -> Unit,
    onSizeChanged: (Float) -> Unit,
    onOpacityChanged: (Float) -> Unit,
    onToggleBrushTuning: () -> Unit,
    onToggleColorPicker: () -> Unit,
    onToggleLayersDrawer: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onResetView: () -> Unit,
    onSelectLayer: (Int) -> Unit,
    onAddLayer: () -> Unit,
    onToggleLayerVisible: (Int, Boolean) -> Unit,
    onLayerOpacityChanged: (Int, Float) -> Unit,
    onClearLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onSelectPaper: (Int) -> Unit,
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
        // Top-left Undo / Redo & Fit cluster
        Row(
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(14.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
                .padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            IconButtonBox(
                enabled = state.snapshot.undoCount > 0,
                onClick = onUndo,
            ) {
                UndoArrowIcon(enabled = state.snapshot.undoCount > 0)
            }
            IconButtonBox(
                enabled = state.snapshot.redoCount > 0,
                onClick = onRedo,
            ) {
                RedoArrowIcon(enabled = state.snapshot.redoCount > 0)
            }
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(22.dp)
                    .background(BorderSubtle),
            )
            Text(
                text = "FIT",
                color = TextMuted,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onResetView)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
            )
        }

        // Top-right floating Layers button
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(14.dp)
                .size(46.dp)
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
                    .padding(4.dp)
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

        // Bottom-left floating Colors button
        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 14.dp, bottom = 18.dp)
                .size(48.dp)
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
                    .size(32.dp)
                    .clip(CircleShape)
                    .background(Color(state.activeColorArgb))
                    .border(1.5.dp, Color.White.copy(alpha = 0.6f), CircleShape),
            )
        }

        // Brush tuning popover (size & opacity) above dock
        AnimatedVisibility(
            visible = state.showBrushTuning && !state.showColorPicker,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 86.dp),
        ) {
            Column(
                modifier = Modifier
                    .width(260.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(BgPanel)
                    .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Size", color = TextMuted, fontSize = 12.sp)
                    Text("${state.brushSize.toInt()} px", color = TextPrimary, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                }
                Slider(
                    value = state.brushSize,
                    onValueChange = onSizeChanged,
                    valueRange = 1f..160f,
                    colors = SliderDefaults.colors(
                        thumbColor = AccentColor,
                        activeTrackColor = AccentColor,
                        inactiveTrackColor = BgChip,
                    ),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Opacity", color = TextMuted, fontSize = 12.sp)
                    Text("${(state.brushOpacity * 100).toInt()}%", color = TextPrimary, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
                }
                Slider(
                    value = state.brushOpacity,
                    onValueChange = onOpacityChanged,
                    valueRange = 0.05f..1.0f,
                    colors = SliderDefaults.colors(
                        thumbColor = AccentColor,
                        activeTrackColor = AccentColor,
                        inactiveTrackColor = BgChip,
                    ),
                )
            }
        }

        // 5-slot bottom dock
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 16.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(BgPanel)
                .border(1.dp, BorderSubtle, RoundedCornerShape(22.dp))
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            DockSlot.entries.forEach { slot ->
                val selected = slot == state.activeSlot
                Column(
                    modifier = Modifier
                        .width(50.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (selected) AccentColor.copy(alpha = 0.22f) else Color.Transparent)
                        .border(
                            width = if (selected) 1.dp else 0.dp,
                            color = if (selected) AccentColor else Color.Transparent,
                            shape = RoundedCornerShape(14.dp),
                        )
                        .clickable {
                            if (selected) onToggleBrushTuning() else onSelectSlot(slot)
                        }
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    DockSlotIcon(slot = slot, tint = if (selected) AccentColor else TextPrimary)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = slot.label,
                        color = if (selected) AccentColor else TextMuted,
                        fontSize = 10.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }

        // Floating Quick Tones / Color Wheel picker
        AnimatedVisibility(
            visible = state.showColorPicker,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 14.dp, bottom = 78.dp),
        ) {
            ColorWheelPopover(
                colorArgb = state.activeColorArgb,
                onColorChanged = onColorChanged,
                onClose = onToggleColorPicker,
            )
        }

        // Right-side Layers & Paper drawer
        AnimatedVisibility(
            visible = state.showLayersDrawer,
            enter = slideInHorizontally { it } + fadeIn(),
            exit = slideOutHorizontally { it } + fadeOut(),
            modifier = Modifier.align(Alignment.CenterEnd),
        ) {
            LayersPaperDrawer(
                state = state,
                onClose = onToggleLayersDrawer,
                onSelectLayer = onSelectLayer,
                onAddLayer = onAddLayer,
                onToggleLayerVisible = onToggleLayerVisible,
                onLayerOpacityChanged = onLayerOpacityChanged,
                onClearLayer = onClearLayer,
                onDeleteLayer = onDeleteLayer,
                onSelectPaper = onSelectPaper,
                onSelectCanvasSize = onSelectCanvasSize,
                onRescanBrushes = onRescanBrushes,
                onSaveToGallery = onSaveToGallery,
                onShareArtwork = onShareArtwork,
            )
        }
    }
}

@Composable
private fun ColorWheelPopover(
    colorArgb: Int,
    onColorChanged: (Int) -> Unit,
    onClose: () -> Unit,
) {
    val hsv = remember(colorArgb) {
        FloatArray(3).also { android.graphics.Color.colorToHSV(colorArgb, it) }
    }
    var hue by remember { mutableFloatStateOf(hsv[0]) }
    var sat by remember { mutableFloatStateOf(hsv[1]) }
    var value by remember { mutableFloatStateOf(hsv[2]) }

    Column(
        modifier = Modifier
            .width(248.dp)
            .clip(RoundedCornerShape(18.dp))
            .background(BgPanelSolid)
            .border(1.dp, BorderSubtle, RoundedCornerShape(18.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Quick Tones", color = TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Text(
                text = String.format("#%06X", 0xFFFFFF and colorArgb),
                color = TextMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
            )
        }

        // Interactive HSV Wheel + SV selector
        Box(
            modifier = Modifier
                .size(196.dp)
                .align(Alignment.CenterHorizontally)
                .pointerInput(Unit) {
                    detectTapGestures { pos ->
                        updateHsvFromWheel(pos, size.width.toFloat(), size.height.toFloat(), hue, sat, value) { nh, ns, nv ->
                            hue = nh; sat = ns; value = nv
                            onColorChanged(android.graphics.Color.HSVToColor(floatArrayOf(nh, ns, nv)))
                        }
                    }
                }
                .pointerInput(Unit) {
                    detectDragGestures { change, _ ->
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

                // Hue ring
                val ringColors = (0..360 step 30).map { deg ->
                    Color(android.graphics.Color.HSVToColor(floatArrayOf(deg.toFloat(), 1f, 1f)))
                }
                drawCircle(
                    brush = Brush.sweepGradient(ringColors, Offset(cx, cy)),
                    radius = outerR - strokeW * 0.5f,
                    center = Offset(cx, cy),
                    style = Stroke(width = strokeW),
                )

                // Hue indicator
                val hueRad = hue * (PI / 180.0)
                val hx = cx + (outerR - strokeW * 0.5f) * cos(hueRad).toFloat()
                val hy = cy + (outerR - strokeW * 0.5f) * sin(hueRad).toFloat()
                drawCircle(Color.White, radius = 7.dp.toPx(), center = Offset(hx, hy), style = Stroke(2.dp.toPx()))

                // Inner SV square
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
                drawCircle(Color.White, radius = 6.dp.toPx(), center = Offset(sx, sy), style = Stroke(2.dp.toPx()))
            }
        }

        // Quick Tones palette row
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
                            color = if (active) AccentColor else Color.White.copy(alpha = 0.28f),
                            shape = CircleShape,
                        )
                        .clickable {
                            val next = FloatArray(3)
                            android.graphics.Color.colorToHSV(swatch, next)
                            hue = next[0]; sat = next[1]; value = next[2]
                            onColorChanged(swatch)
                        },
                )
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
private fun LayersPaperDrawer(
    state: StudioUiState,
    onClose: () -> Unit,
    onSelectLayer: (Int) -> Unit,
    onAddLayer: () -> Unit,
    onToggleLayerVisible: (Int, Boolean) -> Unit,
    onLayerOpacityChanged: (Int, Float) -> Unit,
    onClearLayer: (Int) -> Unit,
    onDeleteLayer: (Int) -> Unit,
    onSelectPaper: (Int) -> Unit,
    onSelectCanvasSize: (Int, Int) -> Unit,
    onRescanBrushes: () -> Unit,
    onSaveToGallery: () -> Unit,
    onShareArtwork: () -> Unit,
) {
    val activeLayer = state.layers.firstOrNull { it.id == state.snapshot.activeLayerId }

    Column(
        modifier = Modifier
            .width(292.dp)
            .fillMaxHeight()
            .background(BgPanelSolid)
            .border(1.dp, BorderSubtle)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Layers & Paper", color = TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "+ Layer",
                    color = AccentColor,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(AccentColor.copy(alpha = 0.16f))
                        .clickable(onClick = onAddLayer)
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                )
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
        }

        // Layer list
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            items(state.layers.reversed(), key = { it.id }) { layer ->
                val selected = layer.id == state.snapshot.activeLayerId
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (selected) AccentColor.copy(alpha = 0.2f) else BgChip)
                        .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(12.dp))
                        .clickable { onSelectLayer(layer.id) }
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            text = "Layer ${layer.id}",
                            color = TextPrimary,
                            fontSize = 13.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        )
                        Text(
                            text = "${(layer.opacity * 100).toInt()}% • ${layer.allocatedTiles} tiles",
                            color = TextMuted,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = if (layer.visible) "ON" else "OFF",
                            color = if (layer.visible) TextPrimary else TextMuted,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(if (layer.visible) AccentColor.copy(alpha = 0.3f) else Color.Black.copy(alpha = 0.3f))
                                .clickable { onToggleLayerVisible(layer.id, !layer.visible) }
                                .padding(horizontal = 6.dp, vertical = 4.dp),
                        )
                        Text(
                            text = "CLR",
                            color = TextMuted,
                            fontSize = 10.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { onClearLayer(layer.id) }
                                .padding(horizontal = 4.dp, vertical = 4.dp),
                        )
                        if (state.layers.size > 1) {
                            Text(
                                text = "DEL",
                                color = Color(0xFFFF7A6A),
                                fontSize = 10.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable { onDeleteLayer(layer.id) }
                                    .padding(horizontal = 4.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }

        // Active layer opacity
        if (activeLayer != null) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Layer ${activeLayer.id} Opacity", color = TextMuted, fontSize = 11.sp)
                Text("${(activeLayer.opacity * 100).toInt()}%", color = TextPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
            }
            Slider(
                value = activeLayer.opacity,
                onValueChange = { onLayerOpacityChanged(activeLayer.id, it) },
                valueRange = 0f..1f,
                colors = SliderDefaults.colors(
                    thumbColor = AccentColor,
                    activeTrackColor = AccentColor,
                    inactiveTrackColor = BgChip,
                ),
            )
        }

        HorizontalDivider(color = BorderSubtle)

        // Paper grain preset selector
        Text("Paper Stock", color = TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            PaperPresets.forEach { (preset, label) ->
                val selected = state.snapshot.paperPreset == preset
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (selected) AccentColor.copy(alpha = 0.25f) else BgChip)
                        .border(1.dp, if (selected) AccentColor else Color.Transparent, RoundedCornerShape(8.dp))
                        .clickable { onSelectPaper(preset) }
                        .padding(vertical = 7.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(label, color = if (selected) AccentColor else TextPrimary, fontSize = 10.sp)
                }
            }
        }

        // High-res print canvas selector (300 DPI)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val isA4 = state.snapshot.canvasWidth == 2480 && state.snapshot.canvasHeight == 3508
            val isLetter = state.snapshot.canvasWidth == 2550 && state.snapshot.canvasHeight == 3300
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (isA4) AccentColor.copy(alpha = 0.22f) else BgChip)
                    .border(1.dp, if (isA4) AccentColor else Color.Transparent, RoundedCornerShape(8.dp))
                    .clickable { onSelectCanvasSize(2480, 3508) }
                    .padding(vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("A4 2480×3508", color = TextPrimary, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (isLetter) AccentColor.copy(alpha = 0.22f) else BgChip)
                    .border(1.dp, if (isLetter) AccentColor else Color.Transparent, RoundedCornerShape(8.dp))
                    .clickable { onSelectCanvasSize(2550, 3300) }
                    .padding(vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("Letter 2550×3300", color = TextPrimary, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
            }
        }

        // Brush watch folder row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(BgChip)
                .clickable(onClick = onRescanBrushes)
                .padding(horizontal = 10.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Brush Folder (${state.brushFileCount})", color = TextPrimary, fontSize = 11.sp)
            Text("Rescan", color = AccentColor, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }

        // Export / Share
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Button(
                onClick = onSaveToGallery,
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = BgChip),
                shape = RoundedCornerShape(10.dp),
            ) {
                Text("Save PNG", color = TextPrimary, fontSize = 12.sp)
            }
            Button(
                onClick = onShareArtwork,
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(containerColor = AccentColor),
                shape = RoundedCornerShape(10.dp),
            ) {
                Text("Share", color = Color.White, fontSize = 12.sp)
            }
        }

        if (state.exportStatus.isNotEmpty()) {
            Text(state.exportStatus, color = AccentColor, fontSize = 11.sp)
        }
    }
}

@Composable
private fun IconButtonBox(
    enabled: Boolean,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
private fun UndoArrowIcon(enabled: Boolean) {
    val tint = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.4f)
    Canvas(modifier = Modifier.size(18.dp)) {
        val path = Path().apply {
            moveTo(size.width * 0.42f, size.height * 0.25f)
            lineTo(size.width * 0.16f, size.height * 0.45f)
            lineTo(size.width * 0.42f, size.height * 0.65f)
            moveTo(size.width * 0.18f, size.height * 0.45f)
            lineTo(size.width * 0.66f, size.height * 0.45f)
            cubicTo(
                size.width * 0.88f, size.height * 0.45f,
                size.width * 0.88f, size.height * 0.78f,
                size.width * 0.60f, size.height * 0.78f,
            )
        }
        drawPath(path, tint, style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun RedoArrowIcon(enabled: Boolean) {
    val tint = if (enabled) TextPrimary else TextMuted.copy(alpha = 0.4f)
    Canvas(modifier = Modifier.size(18.dp)) {
        val path = Path().apply {
            moveTo(size.width * 0.58f, size.height * 0.25f)
            lineTo(size.width * 0.84f, size.height * 0.45f)
            lineTo(size.width * 0.58f, size.height * 0.65f)
            moveTo(size.width * 0.82f, size.height * 0.45f)
            lineTo(size.width * 0.34f, size.height * 0.45f)
            cubicTo(
                size.width * 0.12f, size.height * 0.45f,
                size.width * 0.12f, size.height * 0.78f,
                size.width * 0.40f, size.height * 0.78f,
            )
        }
        drawPath(path, tint, style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun LayersStackIcon(tint: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val top = Path().apply {
            moveTo(w * 0.5f, h * 0.14f)
            lineTo(w * 0.88f, h * 0.34f)
            lineTo(w * 0.5f, h * 0.54f)
            lineTo(w * 0.12f, h * 0.34f)
            close()
        }
        drawPath(top, tint, style = Stroke(1.8.dp.toPx(), join = StrokeJoin.Round))
        val mid = Path().apply {
            moveTo(w * 0.12f, h * 0.52f)
            lineTo(w * 0.5f, h * 0.72f)
            lineTo(w * 0.88f, h * 0.52f)
        }
        drawPath(mid, tint, style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        val bot = Path().apply {
            moveTo(w * 0.12f, h * 0.68f)
            lineTo(w * 0.5f, h * 0.88f)
            lineTo(w * 0.88f, h * 0.68f)
        }
        drawPath(bot, tint, style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun DockSlotIcon(slot: DockSlot, tint: Color) {
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (slot) {
            DockSlot.INK -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.12f)
                    lineTo(w * 0.78f, h * 0.56f)
                    lineTo(w * 0.64f, h * 0.88f)
                    lineTo(w * 0.36f, h * 0.88f)
                    lineTo(w * 0.22f, h * 0.56f)
                    close()
                }
                drawPath(p, tint, style = stroke)
                drawLine(tint, Offset(w * 0.5f, h * 0.12f), Offset(w * 0.5f, h * 0.50f), 1.4.dp.toPx())
                drawCircle(tint, radius = 1.6.dp.toPx(), center = Offset(w * 0.5f, h * 0.52f))
            }
            DockSlot.BRUSH -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.12f)
                    cubicTo(w * 0.78f, h * 0.38f, w * 0.74f, h * 0.62f, w * 0.5f, h * 0.68f)
                    cubicTo(w * 0.26f, h * 0.62f, w * 0.22f, h * 0.38f, w * 0.5f, h * 0.12f)
                }
                drawPath(p, tint, style = stroke)
                drawLine(tint, Offset(w * 0.5f, h * 0.68f), Offset(w * 0.5f, h * 0.90f), 2.4.dp.toPx(), StrokeCap.Round)
            }
            DockSlot.PIGMENT -> {
                val p = Path().apply {
                    moveTo(w * 0.5f, h * 0.14f)
                    cubicTo(w * 0.82f, h * 0.48f, w * 0.80f, h * 0.86f, w * 0.5f, h * 0.86f)
                    cubicTo(w * 0.20f, h * 0.86f, w * 0.18f, h * 0.48f, w * 0.5f, h * 0.14f)
                }
                drawPath(p, tint, style = stroke)
            }
            DockSlot.SMUDGE -> {
                drawLine(tint, Offset(w * 0.18f, h * 0.72f), Offset(w * 0.82f, h * 0.28f), 2.dp.toPx(), StrokeCap.Round)
                drawLine(tint, Offset(w * 0.28f, h * 0.84f), Offset(w * 0.84f, h * 0.48f), 1.6.dp.toPx(), StrokeCap.Round)
                drawCircle(tint, radius = 2.2.dp.toPx(), center = Offset(w * 0.32f, h * 0.34f), style = stroke)
            }
            DockSlot.ERASER -> {
                drawRoundRect(
                    color = tint,
                    topLeft = Offset(w * 0.22f, h * 0.26f),
                    size = Size(w * 0.56f, h * 0.48f),
                    cornerRadius = CornerRadius(4.dp.toPx(), 4.dp.toPx()),
                    style = stroke,
                )
                drawLine(tint, Offset(w * 0.22f, h * 0.54f), Offset(w * 0.78f, h * 0.54f), 1.5.dp.toPx())
            }
        }
    }
}
