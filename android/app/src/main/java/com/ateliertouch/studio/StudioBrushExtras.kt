package com.ateliertouch.studio

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import kotlin.math.*

private data class TestPadDab(
    val x: Float,
    val y: Float,
    val radius: Float,
    val roundness: Float,
    val angleDeg: Float,
    val hardness: Float,
    val alpha: Float,
    val color: Color,
)

private fun shiftColorHue(argb: Int, hueDeltaDeg: Float): Color {
    if (abs(hueDeltaDeg) < 0.5f) return Color(argb)
    val hsv = FloatArray(3)
    android.graphics.Color.colorToHSV(argb, hsv)
    hsv[0] = ((hsv[0] + hueDeltaDeg) % 360f + 360f) % 360f
    val shifted = android.graphics.Color.HSVToColor(255, hsv)
    return Color(shifted)
}

/**
 * Live Pressure-Sensitive Brush Test Pad embedded inside BrushStudioModal.
 * Renders real nib roundness, nib angle + jitter, soft hardness falloff, spacing, scatter,
 * size/opacity/hue jitter, entry taper, and dash style directly as sliders are adjusted.
 */
@Composable
fun BrushStudioTestPad(
    tuning: BrushTuningState,
    colorArgb: Int,
    palette: StudioPalette,
) {
    val dabs = remember { mutableStateListOf<TestPadDab>() }
    val latestTuning by rememberUpdatedState(tuning)
    val latestColor by rememberUpdatedState(colorArgb)
    val isEraser = tuning.brushId == "eraser"

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (palette.isDark) Color(0xFF14161D) else Color(0xFFFDFCFB))
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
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
                    "LIVE BRUSH PAD",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textSecondary,
                )
                Text(
                    "${tuning.size.roundToInt()}px · ${(tuning.opacity * 100f).roundToInt()}%",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.accent,
                )
            }
            StudioChip(
                label = "Clear",
                selected = false,
                palette = palette,
                onClick = { dabs.clear() },
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(114.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (palette.isDark) Color(0xFF1D202A) else Color.White)
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        var prev = down.position
                        var strokeDist = 0f
                        var dashAccum = 0f
                        var rng = (System.nanoTime().toInt() xor 0x5EED1234)
                        if (rng == 0) rng = 0x5EED1234
                        fun nextRand(): Float {
                            rng = rng xor (rng shl 13)
                            rng = rng xor (rng ushr 17)
                            rng = rng xor (rng shl 5)
                            return ((rng and 0x7FFFFFFF).toFloat() / Int.MAX_VALUE.toFloat())
                        }
                        fun stampLine(a: Offset, b: Offset, pressure: Float) {
                            val t = latestTuning
                            val p = if (pressure > 0.02f) pressure.coerceIn(0.08f, 1.0f) else 0.78f
                            val segDx = b.x - a.x
                            val segDy = b.y - a.y
                            val dist = hypot(segDx, segDy)
                            val strokeAngleDeg = if (dist > 0.5f) (atan2(segDy, segDx) * 180f / PI.toFloat()) else 0f
                            val baseR = (t.size * 0.30f * (0.32f + 0.68f * p)).coerceIn(2.0f, 30f)
                            val step = (baseR * 2f * t.spacing.coerceIn(0.05f, 1.1f)).coerceAtLeast(1.6f)
                            val count = max(1, (dist / step).toInt())
                            val baseArgb = if (t.brushId == "eraser") {
                                if (palette.isDark) 0xFF1D202A.toInt() else 0xFFFFFFFF.toInt()
                            } else {
                                latestColor
                            }
                            for (i in 0..count) {
                                val u = i.toFloat() / count
                                strokeDist += if (count > 0) dist / count else 0f
                                dashAccum += if (count > 0) dist / count else 0f
                                // Respect dashed / dotted stroke styles
                                if (t.dashStyle == 1) {
                                    val cycle = (baseR * 5.0f).coerceAtLeast(16f)
                                    if ((dashAccum % cycle) > cycle * 0.58f) continue
                                } else if (t.dashStyle == 2) {
                                    val cycle = (baseR * 3.0f).coerceAtLeast(10f)
                                    if ((dashAccum % cycle) > cycle * 0.30f) continue
                                }
                                // Smooth entry taper
                                val taperDist = (t.taper * 46f).coerceAtLeast(1f)
                                val taperMul = if (t.taper > 0.02f) {
                                    val x = (strokeDist / taperDist).coerceIn(0.18f, 1f)
                                    x * x * (3f - 2f * x)
                                } else 1f
                                val sizeJit = 1f - t.sizeJitter * 0.72f * nextRand()
                                val dabR = (baseR * taperMul * sizeJit).coerceIn(1.2f, 32f)
                                val jx = (nextRand() - 0.5f) * t.scatter * baseR * 2.4f
                                val jy = (nextRand() - 0.5f) * t.scatter * baseR * 2.4f
                                val grainMod = 1f - t.grainAmount * 0.42f * nextRand()
                                val opJit = 1f - t.opacityJitter * 0.70f * nextRand()
                                val alpha = (t.opacity * t.flow * (0.35f + 0.65f * p) * grainMod * opJit).coerceIn(0.05f, 1f)
                                val angJit = (nextRand() - 0.5f) * t.angleJitter * 360f
                                val dabAngle = t.angleDeg + angJit + if (t.roundness < 0.75f) strokeAngleDeg * 0.25f else 0f
                                val hueDelta = (nextRand() - 0.5f) * t.hueJitter * 180f
                                val dabColor = if (t.brushId == "eraser") Color(baseArgb) else shiftColorHue(baseArgb, hueDelta)
                                dabs.add(
                                    TestPadDab(
                                        x = a.x + segDx * u + jx,
                                        y = a.y + segDy * u + jy,
                                        radius = dabR,
                                        roundness = t.roundness.coerceIn(0.15f, 1f),
                                        angleDeg = dabAngle,
                                        hardness = t.hardness.coerceIn(0.05f, 1f),
                                        alpha = alpha,
                                        color = dabColor,
                                    ),
                                )
                                if (dabs.size > 1800) dabs.removeAt(0)
                            }
                        }
                        stampLine(prev, prev, down.pressure)
                        while (true) {
                            val ev = awaitPointerEvent()
                            val change = ev.changes.firstOrNull() ?: break
                            if (!change.pressed) break
                            change.consume()
                            stampLine(prev, change.position, change.pressure)
                            prev = change.position
                        }
                    }
                },
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                // Subtle sketchbook dot grid + baseline guide
                val dotColor = palette.border.copy(alpha = 0.65f)
                val gridStep = 18.dp.toPx()
                var gx = gridStep
                while (gx < size.width) {
                    var gy = gridStep
                    while (gy < size.height) {
                        drawCircle(dotColor, radius = 1f, center = Offset(gx, gy))
                        gy += gridStep
                    }
                    gx += gridStep
                }
                drawLine(
                    color = palette.border.copy(alpha = 0.75f),
                    start = Offset(12f, size.height * 0.5f),
                    end = Offset(size.width - 12f, size.height * 0.5f),
                    strokeWidth = 1f,
                )
                dabs.forEach { d ->
                    val rx = d.radius
                    val ry = (d.radius * d.roundness).coerceAtLeast(1f)
                    withTransform({
                        translate(left = d.x, top = d.y)
                        rotate(degrees = d.angleDeg, pivot = Offset.Zero)
                        scale(scaleX = 1f, scaleY = ry / rx.coerceAtLeast(0.5f), pivot = Offset.Zero)
                    }) {
                        if (d.hardness < 0.85f) {
                            val softBrush = androidx.compose.ui.graphics.Brush.radialGradient(
                                0.0f to d.color.copy(alpha = d.alpha),
                                d.hardness.coerceIn(0.08f, 0.84f) to d.color.copy(alpha = d.alpha * 0.82f),
                                1.0f to d.color.copy(alpha = 0f),
                                center = Offset.Zero,
                                radius = rx.coerceAtLeast(1.5f),
                            )
                            drawCircle(brush = softBrush, radius = rx, center = Offset.Zero)
                        } else {
                            drawCircle(color = d.color.copy(alpha = d.alpha), radius = rx, center = Offset.Zero)
                        }
                    }
                }
            }
            if (dabs.isEmpty()) {
                val previewTint = if (isEraser || tuning.brushId == "clear_water" || tuning.brushId == "water_lift") {
                    null
                } else {
                    Color(colorArgb)
                }
                RealisticBrushStrokePreview(
                    spec = tuningToPreviewSpec(tuning),
                    isDark = palette.isDark,
                    accentColor = previewTint,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 18.dp, vertical = 22.dp),
                )
                Text(
                    if (isEraser) "Draw here to test eraser" else "Sketch here to test live edits",
                    fontSize = 9.5.sp,
                    color = palette.textSecondary.copy(alpha = 0.72f),
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 5.dp),
                )
            }
        }
    }
}

/**
 * Procedural 96x96 Tip & Grain Alpha Generators + Bitmap preview builder.
 */
object ProceduralTipGrainFactory {
    val TIP_PRESETS = listOf(
        "Soft Round", "Hard Disc", "Bristle Rake", "Calligraphy Nib",
        "Stipple Cloud", "Star Stamp", "Square Chalk",
    )
    val GRAIN_PRESETS = listOf(
        "Cold Press", "Canvas Weave", "Charcoal Laid", "Fine Stipple",
        "Crosshatch", "Organic Stone",
    )
    val BUNDLED_TIP_ASSETS: List<Pair<String, String>> = listOf(
        "Charcoal Chunk" to "textures/tips/charcoal-chunk.png",
        "Flat Bristle" to "textures/tips/flat-bristle.png",
        "Watercolor Bloom" to "textures/tips/watercolor-bloom.png",
    )
    val BUNDLED_GRAIN_ASSETS: List<Pair<String, String>> = listOf(
        "Cold Press Rag" to "textures/papers/cold-press-watercolor.png",
        "Fine Sketchbook" to "textures/papers/fine-sketchbook.png",
        "Laid Charcoal" to "textures/papers/laid-charcoal-paper.png",
        "Linen Weave" to "textures/papers/linen-canvas-weave.png",
        "Rough Cotton" to "textures/papers/rough-cotton-rag.png",
    )

    fun loadBundledAssetAlpha(context: Context, assetPath: String, targetSize: Int = 96): ByteArray? {
        return try {
            context.assets.open(assetPath).use { stream ->
                val bmp = BitmapFactory.decodeStream(stream) ?: return null
                val alpha = extractAlphaFromBitmap(bmp, targetSize)
                bmp.recycle()
                alpha
            }
        } catch (_: Throwable) {
            null
        }
    }

    fun generateTipAlpha(presetIndex: Int, size: Int = 96): ByteArray {
        val out = ByteArray(size * size)
        val half = size * 0.5f
        for (y in 0 until size) {
            for (x in 0 until size) {
                val nx = (x + 0.5f - half) / half
                val ny = (y + 0.5f - half) / half
                val r = hypot(nx, ny)
                val v = when (presetIndex) {
                    0 -> (1f - r).coerceIn(0f, 1f).pow(1.6f)
                    1 -> if (r < 0.88f) 1f else ((0.96f - r) / 0.08f).coerceIn(0f, 1f)
                    2 -> {
                        if (r > 0.95f) 0f else {
                            val strands = 0.5f + 0.5f * sin(ny * 26f + sin(nx * 9f) * 1.2f)
                            ((1f - r) * strands).coerceIn(0f, 1f)
                        }
                    }
                    3 -> {
                        val rx = nx * 0.707f - ny * 0.707f
                        val ry = nx * 0.707f + ny * 0.707f
                        val d = max(abs(rx) / 0.92f, abs(ry) / 0.24f)
                        ((1f - d) * 4f).coerceIn(0f, 1f)
                    }
                    4 -> {
                        if (r > 0.96f) 0f else {
                            val h = ((x * 73856093 xor y * 19349663) and 0xFF) / 255f
                            if (h > 0.42f + r * 0.48f) (1f - r * 0.6f) else 0f
                        }
                    }
                    5 -> {
                        val ang = atan2(ny, nx)
                        val starR = 0.45f + 0.42f * cos(ang * 5f)
                        ((starR - r) * 6f).coerceIn(0f, 1f)
                    }
                    else -> {
                        val d = max(abs(nx), abs(ny))
                        val noise = (((x * 374761393 xor y * 668265263) and 0xFF) / 255f)
                        if (d > 0.9f) 0f else ((1f - d * 0.3f) * (0.45f + 0.55f * noise)).coerceIn(0f, 1f)
                    }
                }
                out[y * size + x] = (v.coerceIn(0f, 1f) * 255f).roundToInt().toByte()
            }
        }
        return out
    }

    fun generateGrainAlpha(presetIndex: Int, size: Int = 96): ByteArray {
        val out = ByteArray(size * size)
        for (y in 0 until size) {
            for (x in 0 until size) {
                val u = x.toFloat() / size
                val v = y.toFloat() / size
                val h = (((x * 1664525 + y * 1013904223) ushr 16) and 0xFF) / 255f
                val g = when (presetIndex) {
                    0 -> 0.55f + 0.25f * sin(u * 25f) * cos(v * 25f) + 0.20f * h
                    1 -> 0.48f + 0.28f * sin(u * 38f) + 0.24f * sin(v * 38f)
                    2 -> 0.50f + 0.35f * sin(v * 52f) + 0.15f * h
                    3 -> 0.35f + 0.65f * h
                    4 -> {
                        val d1 = abs(((x + y) % 12) - 6) / 6f
                        val d2 = abs(((x - y + 120) % 12) - 6) / 6f
                        0.40f + 0.60f * min(d1, d2)
                    }
                    else -> 0.45f + 0.30f * sin((u + v) * 20f) + 0.25f * h
                }
                out[y * size + x] = (g.coerceIn(0.08f, 1f) * 255f).roundToInt().toByte()
            }
        }
        return out
    }

    fun alphaToPreviewBitmap(alpha: ByteArray, size: Int = 96): Bitmap {
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val pixels = IntArray(size * size)
        for (i in pixels.indices) {
            val a = alpha[i].toInt() and 0xFF
            val inv = 255 - a
            pixels[i] = (0xFF shl 24) or (inv shl 16) or (inv shl 8) or inv
        }
        bmp.setPixels(pixels, 0, size, 0, 0, size, size)
        return bmp
    }

    fun extractAlphaFromBitmap(src: Bitmap, targetSize: Int = 96): ByteArray {
        val scaled = Bitmap.createScaledBitmap(src, targetSize, targetSize, true)
        val pixels = IntArray(targetSize * targetSize)
        scaled.getPixels(pixels, 0, targetSize, 0, 0, targetSize, targetSize)
        val out = ByteArray(targetSize * targetSize)
        var hasTransparency = false
        for (p in pixels) {
            if (((p ushr 24) and 0xFF) < 250) {
                hasTransparency = true
                break
            }
        }
        for (i in pixels.indices) {
            val p = pixels[i]
            val a = (p ushr 24) and 0xFF
            val r = (p ushr 16) and 0xFF
            val g = (p ushr 8) and 0xFF
            val b = p and 0xFF
            val luma = (0.299f * r + 0.587f * g + 0.114f * b).roundToInt()
            val value = if (hasTransparency) a else (255 - luma)
            out[i] = value.coerceIn(0, 255).toByte()
        }
        if (scaled != src) scaled.recycle()
        return out
    }
}

/**
 * Tip & Grain Creator Modal — procedural generators + PNG image picker + live C++ upload.
 */
@Composable
fun TipGrainCreatorModal(
    state: StudioUiState,
    palette: StudioPalette,
    onApplyTip: (ByteArray, Int, Int, String) -> Unit,
    onApplyGrain: (ByteArray, Int, Int, String) -> Unit,
    onClearCustom: (Boolean, Boolean) -> Unit,
    onPickTipPng: () -> Unit,
    onPickGrainPng: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    var tab by remember { mutableIntStateOf(0) } // 0 = Tip, 1 = Grain
    var selectedPreset by remember { mutableIntStateOf(0) }
    var selectedAssetIndex by remember { mutableIntStateOf(-1) }
    val bundledAssets = if (tab == 0) ProceduralTipGrainFactory.BUNDLED_TIP_ASSETS else ProceduralTipGrainFactory.BUNDLED_GRAIN_ASSETS
    val previewAlpha = remember(tab, selectedPreset, selectedAssetIndex) {
        if (selectedAssetIndex in bundledAssets.indices) {
            ProceduralTipGrainFactory.loadBundledAssetAlpha(context, bundledAssets[selectedAssetIndex].second)
                ?: if (tab == 0) ProceduralTipGrainFactory.generateTipAlpha(selectedPreset)
                else ProceduralTipGrainFactory.generateGrainAlpha(selectedPreset)
        } else {
            if (tab == 0) ProceduralTipGrainFactory.generateTipAlpha(selectedPreset)
            else ProceduralTipGrainFactory.generateGrainAlpha(selectedPreset)
        }
    }
    val previewBmp = remember(previewAlpha) {
        ProceduralTipGrainFactory.alphaToPreviewBitmap(previewAlpha)
    }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 440.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Tip & Grain Studio",
                subtitle = "Active Tip: ${state.customTipName} • Grain: ${state.customGrainName}",
                palette = palette,
                onClose = onDismiss,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioChip(label = "Brush Tip", selected = tab == 0, palette = palette, onClick = { tab = 0; selectedPreset = 0; selectedAssetIndex = -1 })
                StudioChip(label = "Paper Grain", selected = tab == 1, palette = palette, onClick = { tab = 1; selectedPreset = 0; selectedAssetIndex = -1 })
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Image(
                    bitmap = previewBmp.asImageBitmap(),
                    contentDescription = "Preview",
                    modifier = Modifier
                        .size(96.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp)),
                )
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val names = if (tab == 0) ProceduralTipGrainFactory.TIP_PRESETS else ProceduralTipGrainFactory.GRAIN_PRESETS
                    names.chunked(2).forEachIndexed { rowIdx, pair ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            pair.forEachIndexed { colIdx, label ->
                                val idx = rowIdx * 2 + colIdx
                                StudioChip(
                                    label = label,
                                    selected = selectedAssetIndex < 0 && selectedPreset == idx,
                                    palette = palette,
                                    onClick = { selectedAssetIndex = -1; selectedPreset = idx },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
            Text(
                text = if (tab == 0) "Bundled CC0 Brush Tip Textures" else "Bundled CC0 Paper Textures",
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = palette.textSecondary,
            )
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                bundledAssets.forEachIndexed { idx, (assetLabel, assetPath) ->
                    StudioChip(
                        label = assetLabel,
                        selected = selectedAssetIndex == idx,
                        palette = palette,
                        onClick = {
                            selectedAssetIndex = idx
                            val alpha = ProceduralTipGrainFactory.loadBundledAssetAlpha(context, assetPath)
                            if (alpha != null) {
                                if (tab == 0) onApplyTip(alpha, 96, 96, assetLabel)
                                else onApplyGrain(alpha, 96, 96, assetLabel)
                            }
                        },
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioChip(
                    label = if (tab == 0) "Apply Selected Tip" else "Apply Selected Grain",
                    selected = true,
                    palette = palette,
                    onClick = {
                        val label = if (selectedAssetIndex in bundledAssets.indices) {
                            bundledAssets[selectedAssetIndex].first
                        } else if (tab == 0) {
                            ProceduralTipGrainFactory.TIP_PRESETS[selectedPreset]
                        } else {
                            ProceduralTipGrainFactory.GRAIN_PRESETS[selectedPreset]
                        }
                        if (tab == 0) onApplyTip(previewAlpha, 96, 96, label)
                        else onApplyGrain(previewAlpha, 96, 96, label)
                    },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Import PNG",
                    selected = false,
                    palette = palette,
                    onClick = { if (tab == 0) onPickTipPng() else onPickGrainPng() },
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioChip(
                    label = "Reset Tip",
                    selected = false,
                    palette = palette,
                    onClick = { onClearCustom(true, false) },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Reset Grain",
                    selected = false,
                    palette = palette,
                    onClick = { onClearCustom(false, true) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

/**
 * Binary Adobe Photoshop .ABR v2 & JSON Brush Pack Exporter.
 */
object BrushPackExporter {
    fun buildAbrV2Bytes(brushes: List<BrushCatalogEntry>): ByteArray {
        val baos = ByteArrayOutputStream()
        val dos = DataOutputStream(baos)
        dos.writeShort(2) // ABR version 2
        dos.writeShort(brushes.size.coerceAtMost(64))
        val tipSize = 64
        brushes.take(64).forEachIndexed { idx, b ->
            val tipAlpha = ProceduralTipGrainFactory.generateTipAlpha(idx % ProceduralTipGrainFactory.TIP_PRESETS.size, tipSize)
            val nameChars = b.label.take(32)
            // Brush header payload size: 4 misc + 2 spacing + 1 antialias + 8 short bounds + 16 long bounds + 2 depth + 1 comp + tip pixels + name
            val nameBytesLen = 4 + (nameChars.length + 1) * 2
            val payloadSize = 4 + 2 + nameBytesLen + 1 + 8 + 16 + 2 + 1 + (tipSize * tipSize)
            dos.writeShort(2) // Sampled brush type
            dos.writeInt(payloadSize)
            dos.writeInt(0) // misc
            dos.writeShort((b.defaultSpacing * 100f).roundToInt().coerceIn(1, 1000))
            // Pascal/Unicode name (v2 format)
            dos.writeInt(nameChars.length + 1)
            for (ch in nameChars) dos.writeChar(ch.code)
            dos.writeChar(0)
            dos.writeByte(1) // antialias
            // Bounds short (top, left, bottom, right)
            dos.writeShort(0); dos.writeShort(0); dos.writeShort(tipSize); dos.writeShort(tipSize)
            // Bounds int32 (top, left, bottom, right)
            dos.writeInt(0); dos.writeInt(0); dos.writeInt(tipSize); dos.writeInt(tipSize)
            dos.writeShort(8) // 8-bit depth
            dos.writeByte(0) // raw uncompressed
            dos.write(tipAlpha)
        }
        dos.flush()
        return baos.toByteArray()
    }

    fun buildJsonPack(brushes: List<BrushCatalogEntry>): String {
        val arr = JSONArray()
        brushes.forEach { b ->
            arr.put(
                JSONObject().apply {
                    put("id", b.id)
                    put("name", b.label)
                    put("category", b.category.label)
                    put("size", b.defaultSize)
                    put("opacity", b.defaultOpacity)
                    put("flow", b.defaultFlow)
                    put("hardness", b.defaultHardness)
                    put("spacing", b.defaultSpacing)
                    put("scatter", b.defaultScatter)
                    put("taper", b.defaultTaper)
                    put("grainAmount", b.defaultGrain)
                    put("wetMix", b.defaultWetMix)
                    put("kmMix", b.defaultKmMix)
                },
            )
        }
        return JSONObject().apply {
            put("format", "atelier-brush-pack-v1")
            put("count", brushes.size)
            put("brushes", arr)
        }.toString(2)
    }

    fun exportToFile(context: Context, fileName: String, bytes: ByteArray): File {
        val dir = File(context.getExternalFilesDir(null) ?: context.filesDir, "brush_packs")
        dir.mkdirs()
        val out = File(dir, fileName)
        out.writeBytes(bytes)
        return out
    }
}

/**
 * Dock Family Assignment & Binary .ABR / JSON Brush Pack Export Modal.
 */
@Composable
fun BrushFamilyAssignModal(
    state: StudioUiState,
    palette: StudioPalette,
    onAssignSlot: (Int, String) -> Unit,
    onExportAbr: () -> Unit,
    onExportJson: () -> Unit,
    onDismiss: () -> Unit,
) {
    var selectedSlot by remember { mutableIntStateOf(state.activeDockSlot.coerceIn(0, 4)) }
    val slotLabels = listOf("Slot 1 (Pencil)", "Slot 2 (Pen)", "Slot 3 (Marker)", "Slot 4 (Brush)", "Slot 5 (Eraser)")
    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 460.dp)
                .heightIn(max = 560.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Dock Families & .ABR Export",
                subtitle = "Customize your 5 bottom dock slots or export Photoshop .ABR packs",
                palette = palette,
                onClose = onDismiss,
            )
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                slotLabels.forEachIndexed { idx, label ->
                    StudioChip(
                        label = label,
                        selected = selectedSlot == idx,
                        palette = palette,
                        onClick = { selectedSlot = idx },
                    )
                }
            }
            val currentId = state.dockSlots.getOrElse(selectedSlot) { "pencil" }
            val currentName = StudioCatalog.getBrush(currentId).label
            Text(
                "Assigned to ${slotLabels[selectedSlot]}: $currentName",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.accent,
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioCatalog.ALL_BRUSHES.chunked(2).forEach { pair ->
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        pair.forEach { b ->
                            val selected = b.id == currentId
                            val strokeCol = if (selected) palette.accent else (if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20))
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (selected) palette.accentSoft else palette.surfaceMuted)
                                    .border(
                                        1.dp,
                                        if (selected) palette.accent else palette.border,
                                        RoundedCornerShape(12.dp),
                                    )
                                    .clickable { onAssignSlot(selectedSlot, b.id) }
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                WebappToolFamilyGlyph(
                                    family = brushIdToWebappFamily(b.id),
                                    active = selected,
                                    accentColor = if (selected) palette.accent else null,
                                    strokeColor = strokeCol,
                                    isDark = palette.isDark,
                                    modifier = Modifier.size(width = 14.dp, height = 24.dp),
                                )
                                Text(
                                    text = b.label,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    color = if (selected) palette.accent else palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StudioChip(
                    label = "Export .ABR Pack",
                    selected = true,
                    palette = palette,
                    onClick = onExportAbr,
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Export .JSON Pack",
                    selected = false,
                    palette = palette,
                    onClick = onExportJson,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

private data class CommunityBrushPack(
    val id: String,
    val title: String,
    val author: String,
    val tag: String,
    val description: String,
    val baseBrushId: String,
    val size: Float,
    val opacity: Float,
    val hardness: Float,
    val spacing: Float,
    val scatter: Float,
    val grain: Float,
    val wetMix: Float,
    val tipPresetIndex: Int,
)

private val CURATED_ONLINE_PACKS = listOf(
    CommunityBrushPack("pack_graphite", "Studio Graphite Pro", "Atelier Collective", "Sketch", "Velvety 4B tilt-shaded sketching pencil with toothy rag grain.", "pencil", 22f, 0.88f, 0.52f, 0.10f, 0.04f, 0.58f, 0f, 6),
    CommunityBrushPack("pack_botanical", "Botanical Ink & Foliage", "M. Sato", "Nature", "Organic leaf cluster & ink twig stippler with lively scatter.", "brush", 44f, 0.92f, 0.78f, 0.34f, 0.36f, 0.25f, 0f, 4),
    CommunityBrushPack("pack_gouache", "Painterly Gouache Set", "Atelier Studio", "Paint", "Opaque matte bristle gouache with Kubelka-Munk wet edge mixing.", "acrylic", 48f, 0.95f, 0.62f, 0.14f, 0.05f, 0.42f, 0.38f, 2),
    CommunityBrushPack("pack_manga", "Manga G-Pen & Halftone", "K. Takahashi", "Ink", "Razor-crisp tapered comic inker with zero bleed and high velocity snap.", "ink", 14f, 1.0f, 0.96f, 0.06f, 0f, 0.05f, 0f, 3),
    CommunityBrushPack("pack_clouds", "Atmospheric Clouds & Mist", "L. Moreau", "FX", "Soft volumetric cumulus dabber for luminous sky paintings.", "airbrush", 74f, 0.42f, 0.18f, 0.26f, 0.28f, 0.18f, 0.22f, 0),
    CommunityBrushPack("pack_charcoal", "Vine Charcoal Life Study", "Atelier Studio", "Gesture", "Expressive dry willow charcoal for 60-second figure studies.", "charcoal", 38f, 0.82f, 0.35f, 0.14f, 0.10f, 0.72f, 0f, 6),
)

/**
 * Applies a smooth circular feather to an extracted 96x96 alpha mask so arbitrary online
 * textures paint organically without square borders.
 */
private fun featherTipMask96(raw: ByteArray, size: Int = 96): ByteArray {
    if (raw.size != size * size) return raw
    val out = ByteArray(raw.size)
    val half = size * 0.5f
    for (y in 0 until size) {
        val ny = (y + 0.5f - half) / half
        for (x in 0 until size) {
            val nx = (x + 0.5f - half) / half
            val r = hypot(nx, ny)
            val edge = ((1f - r) / 0.28f).coerceIn(0f, 1f)
            val smooth = edge * edge * (3f - 2f * edge)
            val a = (raw[y * size + x].toInt() and 0xFF)
            out[y * size + x] = (a * smooth).roundToInt().coerceIn(0, 255).toByte()
        }
    }
    return out
}

/**
 * Online Community Brush Browser Modal (Curated Packs + Live Online Brush Tip Search).
 */
@Composable
fun OnlineBrushBrowserModal(
    installedIds: List<String>,
    palette: StudioPalette,
    onInstallAndUse: (String, BrushTuningState, ByteArray, String) -> Unit,
    onDismiss: () -> Unit,
) {
    var modeTab by remember { mutableStateOf("curated") } // "curated" | "online"
    var filterTag by remember { mutableStateOf("All") }
    val tags = listOf("All", "Sketch", "Ink", "Paint", "Nature", "FX", "Gesture")
    val filtered = CURATED_ONLINE_PACKS.filter { filterTag == "All" || it.tag == filterTag }

    val onlinePresets = listOf(
        "Ink Splatter" to "ink splatter silhouette brush texture",
        "Foliage" to "leaf silhouette texture botanical",
        "Watercolor" to "watercolor wash splash texture paper",
        "Chalk / Charcoal" to "charcoal smudge grunge texture",
        "Clouds" to "cloud silhouette soft sky texture",
        "Bristles" to "paint brush stroke bristle texture",
    )
    var onlineQuery by remember { mutableStateOf("ink splatter brush texture") }
    var onlinePresetLabel by remember { mutableStateOf("Ink Splatter") }
    var onlineResults by remember { mutableStateOf<List<OnlineReferenceItem>>(emptyList()) }
    var onlineLoading by remember { mutableStateOf(false) }
    var onlineStatus by remember { mutableStateOf<String?>(null) }
    var installingItemId by remember { mutableStateOf<String?>(null) }
    val thumbBitmaps = remember { mutableStateMapOf<String, Bitmap?>() }

    fun triggerOnlineSearch(q: String) {
        val clean = q.trim().ifBlank { "ink splatter brush texture" }
        onlineLoading = true
        onlineStatus = null
        OnlineReferenceFetcher.searchAsync("commons", "All", clean, 1) { items, err ->
            if (items.isNotEmpty()) {
                onlineResults = items
                onlineLoading = false
                onlineStatus = null
            } else {
                OnlineReferenceFetcher.searchAsync("openverse", "All", clean, 1) { ovItems, ovErr ->
                    onlineResults = ovItems
                    onlineLoading = false
                    onlineStatus = if (ovItems.isEmpty()) (ovErr ?: err ?: "No brush textures found") else null
                }
            }
        }
    }

    LaunchedEffect(modeTab) {
        if (modeTab == "online" && onlineResults.isEmpty() && !onlineLoading) {
            triggerOnlineSearch(onlineQuery)
        }
    }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 460.dp)
                .heightIn(max = 600.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Community Brush Browser",
                subtitle = if (modeTab == "curated") {
                    "1-tap install into your native C++ brush engine"
                } else {
                    "Search Wikimedia & Openverse textures as 96×96 stamp tips"
                },
                palette = palette,
                onClose = onDismiss,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StudioChip(
                    label = "Curated Packs",
                    selected = modeTab == "curated",
                    palette = palette,
                    onClick = { modeTab = "curated" },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Online Stamp Tips",
                    selected = modeTab == "online",
                    palette = palette,
                    onClick = { modeTab = "online" },
                    modifier = Modifier.weight(1f),
                )
            }

            if (modeTab == "curated") {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    tags.forEach { t ->
                        StudioChip(label = t, selected = filterTag == t, palette = palette, onClick = { filterTag = t })
                    }
                }
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    filtered.forEach { pack ->
                        val installed = installedIds.contains(pack.id)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(pack.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Text("by ${pack.author} • ${pack.tag}", fontSize = 10.sp, color = palette.accent, fontWeight = FontWeight.Medium)
                                Text(pack.description, fontSize = 11.sp, color = palette.textSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                            StudioChip(
                                label = if (installed) "Use" else "Install",
                                selected = !installed,
                                palette = palette,
                                onClick = {
                                    val tuning = BrushTuningState(
                                        brushId = pack.baseBrushId,
                                        size = pack.size,
                                        opacity = pack.opacity,
                                        flow = 0.90f,
                                        hardness = pack.hardness,
                                        spacing = pack.spacing,
                                        scatter = pack.scatter,
                                        taper = 0.55f,
                                        grainAmount = pack.grain,
                                        wetMix = pack.wetMix,
                                        kmMix = pack.wetMix > 0.1f,
                                    )
                                    val tip = ProceduralTipGrainFactory.generateTipAlpha(pack.tipPresetIndex)
                                    onInstallAndUse(pack.id, tuning, tip, pack.title)
                                },
                            )
                        }
                    }
                }
            } else {
                // Online Stamp Tip Search
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicTextField(
                        value = onlineQuery,
                        onValueChange = { onlineQuery = it },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp),
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = if (onlineLoading) "..." else "Search",
                        selected = true,
                        palette = palette,
                        onClick = {
                            onlinePresetLabel = ""
                            triggerOnlineSearch(onlineQuery)
                        },
                    )
                }

                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    onlinePresets.forEach { (label, query) ->
                        StudioChip(
                            label = label,
                            selected = onlinePresetLabel == label,
                            palette = palette,
                            onClick = {
                                onlinePresetLabel = label
                                onlineQuery = query
                                triggerOnlineSearch(query)
                            },
                        )
                    }
                }

                if (onlineStatus != null) {
                    Text(onlineStatus ?: "", fontSize = 11.sp, color = palette.textSecondary)
                }

                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (onlineLoading && onlineResults.isEmpty()) {
                        Text(
                            "Searching open-licensed brush textures...",
                            fontSize = 11.sp,
                            color = palette.textSecondary,
                            modifier = Modifier.padding(vertical = 18.dp),
                        )
                    }
                    onlineResults.forEach { item ->
                        val bmp = thumbBitmaps[item.id]
                        LaunchedEffect(item.id) {
                            if (item.thumbUrl.isNotBlank() && !thumbBitmaps.containsKey(item.id)) {
                                OnlineReferenceFetcher.loadThumbAsync(item.thumbUrl) { loaded ->
                                    thumbBitmaps[item.id] = loaded
                                }
                            }
                        }
                        val isInstalling = installingItemId == item.id
                        val isInstalled = installedIds.contains(item.id)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(8.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(54.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(10.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (bmp != null && !bmp.isRecycled) {
                                    Image(
                                        bitmap = bmp.asImageBitmap(),
                                        contentDescription = item.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                } else {
                                    Text("...", fontSize = 10.sp, color = palette.textSecondary)
                                }
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    item.title,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    "${item.sourceLabel} · ${item.license}",
                                    fontSize = 10.sp,
                                    color = palette.accent,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                            StudioChip(
                                label = when {
                                    isInstalling -> "Loading..."
                                    isInstalled -> "Use Tip"
                                    else -> "Use as Tip"
                                },
                                selected = !isInstalled,
                                palette = palette,
                                onClick = {
                                    if (!isInstalling) {
                                        installingItemId = item.id
                                        OnlineReferenceFetcher.loadFullAsync(item) { fullBmp ->
                                            installingItemId = null
                                            if (fullBmp != null && !fullBmp.isRecycled) {
                                                val rawMask = ProceduralTipGrainFactory.extractAlphaFromBitmap(fullBmp, 96)
                                                fullBmp.recycle()
                                                val feathered = featherTipMask96(rawMask, 96)
                                                val tuning = BrushTuningState(
                                                    brushId = "acrylic",
                                                    size = 44f,
                                                    opacity = 0.88f,
                                                    flow = 0.85f,
                                                    hardness = 0.55f,
                                                    spacing = 0.28f,
                                                    scatter = 0.22f,
                                                    taper = 0.35f,
                                                    grainAmount = 0.32f,
                                                    wetMix = 0.12f,
                                                    kmMix = false,
                                                    angleJitter = 0.45f,
                                                    sizeJitter = 0.18f,
                                                )
                                                onInstallAndUse(item.id, tuning, feathered, item.title.take(24))
                                            }
                                        }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Interactive Cubic Bezier Smoothing Curve Editor Modal.
 */
@Composable
fun SmoothingCurveModal(
    state: SmoothingCurveState,
    stabilizerAmount: Float,
    palette: StudioPalette,
    onUpdateCurve: (SmoothingCurveState, Float) -> Unit,
    onDismiss: () -> Unit,
) {
    val latestState by rememberUpdatedState(state)
    val latestStab by rememberUpdatedState(stabilizerAmount)
    val presets = listOf(
        Triple("Raw", SmoothingCurveState(0.15f, 0.08f, 0.35f, 0.22f, "Raw"), 0.05f),
        Triple("Natural", SmoothingCurveState(0.25f, 0.25f, 0.75f, 0.75f, "Natural"), 0.28f),
        Triple("StreamLine", SmoothingCurveState(0.20f, 0.55f, 0.55f, 0.90f, "StreamLine"), 0.55f),
        Triple("Calligraphy", SmoothingCurveState(0.12f, 0.72f, 0.45f, 0.95f, "Calligraphy"), 0.72f),
        Triple("Heavy Rope", SmoothingCurveState(0.10f, 0.85f, 0.35f, 0.98f, "Heavy Rope"), 0.88f),
    )

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 420.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Stroke Smoothing Curve",
                subtitle = "Drag P1 / P2 to shape velocity-adaptive StreamLine stabilization",
                palette = palette,
                onClose = onDismiss,
            )
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                presets.forEach { (name, curve, stab) ->
                    StudioChip(
                        label = name,
                        selected = state.presetName == name,
                        palette = palette,
                        onClick = { onUpdateCurve(curve, stab) },
                    )
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(180.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .pointerInput(Unit) {
                        var activeHandle = 0
                        detectDragGestures(
                            onDragStart = { pos ->
                                val w = size.width.toFloat().coerceAtLeast(1f)
                                val h = size.height.toFloat().coerceAtLeast(1f)
                                val p1 = Offset(latestState.p1x * w, (1f - latestState.p1y) * h)
                                val p2 = Offset(latestState.p2x * w, (1f - latestState.p2y) * h)
                                activeHandle = if ((pos - p1).getDistance() <= (pos - p2).getDistance()) 1 else 2
                            },
                        ) { change, _ ->
                            change.consume()
                            val w = size.width.toFloat().coerceAtLeast(1f)
                            val h = size.height.toFloat().coerceAtLeast(1f)
                            val nx = (change.position.x / w).coerceIn(0.05f, 0.95f)
                            val ny = (1f - change.position.y / h).coerceIn(0.05f, 0.98f)
                            val updated = if (activeHandle == 1) {
                                latestState.copy(p1x = nx, p1y = ny, presetName = "Custom")
                            } else {
                                latestState.copy(p2x = nx, p2y = ny, presetName = "Custom")
                            }
                            val effectiveStab = ((updated.p1y + updated.p2y) * 0.5f).coerceIn(0.02f, 0.95f)
                            onUpdateCurve(updated, effectiveStab)
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val w = size.width
                    val h = size.height
                    for (i in 1..3) {
                        drawLine(palette.border, Offset(w * i / 4f, 0f), Offset(w * i / 4f, h), strokeWidth = 1f)
                        drawLine(palette.border, Offset(0f, h * i / 4f), Offset(w, h * i / 4f), strokeWidth = 1f)
                    }
                    val p0 = Offset(0f, h)
                    val p1 = Offset(state.p1x * w, (1f - state.p1y) * h)
                    val p2 = Offset(state.p2x * w, (1f - state.p2y) * h)
                    val p3 = Offset(w, 0f)
                    drawLine(palette.textSecondary.copy(alpha = 0.4f), p0, p1, strokeWidth = 1.5f)
                    drawLine(palette.textSecondary.copy(alpha = 0.4f), p3, p2, strokeWidth = 1.5f)
                    val path = Path().apply {
                        moveTo(p0.x, p0.y)
                        cubicTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y)
                    }
                    drawPath(path, color = palette.accent, style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round))
                    drawCircle(palette.accent, radius = 8.dp.toPx(), center = p1)
                    drawCircle(Color.White, radius = 3.5.dp.toPx(), center = p1)
                    drawCircle(Color(0xFF0EA5E9), radius = 8.dp.toPx(), center = p2)
                    drawCircle(Color.White, radius = 3.5.dp.toPx(), center = p2)
                }
            }
            LabeledSlider(
                label = "Stabilizer Strength",
                valueText = "${(stabilizerAmount * 100f).roundToInt()}%",
                value = stabilizerAmount,
                range = 0f..0.95f,
                palette = palette,
                onValueChange = { onUpdateCurve(latestState, it) },
            )
            StudioChip(label = "Done", selected = true, palette = palette, onClick = onDismiss, modifier = Modifier.fillMaxWidth())
        }
    }
}
