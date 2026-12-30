package com.ateliertouch.studio

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sin

// Exact sRGB conversions of web app --rainbow-1..7 OKLCH palette (src/index.css)
private val SPLASH_RAINBOW = listOf(
    Color(0xFFE65345), // oklch(64% 0.21 25)  coral red
    Color(0xFFF18F2D), // oklch(72% 0.19 55)  amber orange
    Color(0xFFE7C836), // oklch(80% 0.17 95)  sun gold
    Color(0xFF42B76E), // oklch(70% 0.17 152) emerald green
    Color(0xFF3AA9CD), // oklch(68% 0.15 220) sky cyan
    Color(0xFF546AE0), // oklch(58% 0.20 272) cobalt indigo
    Color(0xFFC256C2), // oklch(60% 0.20 322) orchid magenta
)

private val SplashEaseOut = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
private val SplashBarEase = CubicBezierEasing(0.25f, 0.85f, 0.35f, 1f)

/**
 * Pure Jetpack Compose animated opening splash screen matching src/components/OpeningSplash.tsx 1:1:
 * Full-bleed 640dp (40rem) 14-arm logarithmic rainbow spiral with radial edge feathering,
 * continuous 14s smooth spin, ambient rainbow aura glow, serif "Atelier Touch" wordmark fade-in,
 * and width-matched rainbow progress bar. Tap anywhere to skip immediately.
 */
@Composable
fun OpeningSplashScreen(
    isDark: Boolean = false,
    onFinished: () -> Unit,
) {
    val elapsedMs = remember { Animatable(0f) }
    val auraAlpha = remember { Animatable(0f) }
    val titleFade = remember { Animatable(0f) }
    val barProgress = remember { Animatable(0f) }
    val exitAlpha = remember { Animatable(1f) }
    var exiting by remember { mutableStateOf(false) }

    // Continuous 14-second smooth 360-degree spin matching CSS .splash-spin
    val infiniteSpin = rememberInfiniteTransition(label = "splashSpin")
    val spinDeg by infiniteSpin.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 14000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "splashSpinDeg",
    )

    val triggerFinish: () -> Unit = {
        if (!exiting) exiting = true
    }

    LaunchedEffect(Unit) {
        launch {
            // Drives staggered per-arm draw-in: 14 * 20ms stagger + 1100ms arm draw = 1380ms
            elapsedMs.animateTo(1450f, tween(durationMillis = 1450, easing = LinearEasing))
        }
        launch {
            delay(80L)
            auraAlpha.animateTo(0.36f, tween(durationMillis = 700, easing = SplashEaseOut))
        }
        launch {
            titleFade.animateTo(1f, tween(durationMillis = 500, easing = SplashEaseOut))
        }
        launch {
            barProgress.animateTo(1f, tween(durationMillis = 1950, easing = SplashBarEase))
        }
        delay(2050L)
        exiting = true
    }

    LaunchedEffect(exiting) {
        if (exiting) {
            exitAlpha.animateTo(0f, tween(durationMillis = 420, easing = SplashEaseOut))
            onFinished()
        }
    }

    val bgColor = if (isDark) Color(0xFF121215) else Color(0xFFFFFFFF)
    val inkColor = if (isDark) Color(0xFFF2F3F7) else Color(0xFF221F1D)
    val trackColor = if (isDark) Color(0x24FFFFFF) else Color(0x1F221F1D)

    val title = remember(inkColor) {
        buildAnnotatedString {
            withStyle(
                SpanStyle(
                    color = inkColor,
                    fontFamily = FontFamily.Serif,
                    fontWeight = FontWeight.Light,
                )
            ) {
                append("Atelier ")
            }
            withStyle(
                SpanStyle(
                    brush = Brush.linearGradient(SPLASH_RAINBOW),
                    fontFamily = FontFamily.Serif,
                    fontStyle = FontStyle.Italic,
                    fontWeight = FontWeight.Normal,
                )
            ) {
                append("Touch ")
            }
        }
    }

    // Precompute unit spiral arm geometry (viewBox 0..600, center 300, inner 138, outer 296, 0.9 turns)
    val spiralPoints = remember {
        val arms = 14
        val segs = 72
        val innerR = 138f
        val outerR = 296f
        val turns = 0.9
        val ratio = (outerR / innerR).toDouble()
        Array(arms) { arm ->
            val startAngle = (arm.toDouble() / arms) * 2.0 * PI
            FloatArray((segs + 1) * 2).also { pts ->
                for (s in 0..segs) {
                    val t = s.toDouble() / segs.toDouble()
                    val angle = startAngle + t * turns * 2.0 * PI
                    val r = innerR * ratio.pow(t)
                    pts[s * 2] = (cos(angle) * r).toFloat()
                    pts[s * 2 + 1] = (sin(angle) * r).toFloat()
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .clipToBounds()
            .graphicsLayer { alpha = exitAlpha.value }
            .background(bgColor)
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
            ) { triggerFinish() },
        contentAlignment = Alignment.Center,
    ) {
        // 1. Soft radial rainbow aura matching CSS .splash-aura (40rem = 640dp)
        Canvas(
            modifier = Modifier
                .requiredSize(640.dp)
                .graphicsLayer { alpha = auraAlpha.value },
        ) {
            val cx = size.width * 0.5f
            val cy = size.height * 0.5f
            val radius = size.minDimension * 0.5f
            drawCircle(
                brush = Brush.radialGradient(
                    0.00f to Color.Transparent,
                    0.34f to Color.Transparent,
                    0.48f to Color(0x38F18F2D),
                    0.60f to Color(0x333AA9CD),
                    0.68f to Color(0x26C256C2),
                    0.74f to Color.Transparent,
                    1.00f to Color.Transparent,
                    center = Offset(cx, cy),
                    radius = radius,
                ),
                radius = radius,
                center = Offset(cx, cy),
            )
        }

        // 2. Full-bleed 640dp (40rem) 14-arm logarithmic rainbow spiral with radial edge feather mask
        Canvas(
            modifier = Modifier
                .requiredSize(640.dp)
                .graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen),
        ) {
            val cx = size.width * 0.5f
            val cy = size.height * 0.5f
            val scale = size.minDimension / 600f
            val segs = 72
            val nowMs = elapsedMs.value
            val strokeStyle = Stroke(
                width = 5f * scale,
                cap = StrokeCap.Round,
                join = StrokeJoin.Round,
            )

            rotate(degrees = spinDeg, pivot = Offset(cx, cy)) {
                for (arm in spiralPoints.indices) {
                    val delayMs = arm * 20f
                    val rawT = ((nowMs - delayMs) / 1100f).coerceIn(0f, 1f)
                    val easedT = SplashEaseOut.transform(rawT)
                    if (easedT <= 0.002f) continue

                    val exactSeg = easedT * segs
                    val wholeSeg = exactSeg.toInt().coerceAtMost(segs)
                    val frac = exactSeg - wholeSeg
                    val pts = spiralPoints[arm]

                    val path = Path()
                    path.moveTo(cx + pts[0] * scale, cy + pts[1] * scale)
                    for (s in 1..wholeSeg) {
                        path.lineTo(cx + pts[s * 2] * scale, cy + pts[s * 2 + 1] * scale)
                    }
                    if (wholeSeg < segs && frac > 0.001f) {
                        val x0 = pts[wholeSeg * 2]
                        val y0 = pts[wholeSeg * 2 + 1]
                        val x1 = pts[(wholeSeg + 1) * 2]
                        val y1 = pts[(wholeSeg + 1) * 2 + 1]
                        path.lineTo(
                            cx + (x0 + (x1 - x0) * frac) * scale,
                            cy + (y0 + (y1 - y0) * frac) * scale,
                        )
                    }

                    drawPath(
                        path = path,
                        color = SPLASH_RAINBOW[arm % SPLASH_RAINBOW.size],
                        style = strokeStyle,
                    )
                }
            }

            // Apply CSS .splash-spiral-mask radial-gradient(circle, #000 50%, #0000 72%)
            val maskRadius = size.minDimension * 0.5f
            drawRect(
                brush = Brush.radialGradient(
                    0.00f to Color.Black,
                    0.70f to Color.Black,
                    0.99f to Color.Transparent,
                    1.00f to Color.Transparent,
                    center = Offset(cx, cy),
                    radius = maskRadius,
                ),
                blendMode = BlendMode.DstIn,
            )
        }

        // 3. Centered wordmark + width-matched rainbow progress bar (.splash-fade)
        val fadeScale = 0.92f + 0.08f * titleFade.value
        Column(
            modifier = Modifier
                .width(IntrinsicSize.Max)
                .graphicsLayer {
                    alpha = titleFade.value
                    scaleX = fadeScale
                    scaleY = fadeScale
                },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = title,
                style = TextStyle(
                    fontSize = 48.sp,
                    lineHeight = 52.sp,
                    letterSpacing = (-1.1).sp,
                ),
                maxLines = 1,
                softWrap = false,
            )
            Spacer(Modifier.height(14.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(3.dp)
                    .clip(RoundedCornerShape(99.dp))
                    .background(trackColor),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(barProgress.value.coerceIn(0.01f, 1f))
                        .height(3.dp)
                        .clip(RoundedCornerShape(99.dp))
                        .background(Brush.horizontalGradient(SPLASH_RAINBOW)),
                )
            }
        }
    }
}

/**
 * Full-screen non-blocking composition & proportion overlay (Rule of Thirds, Golden Ratio,
 * Square Grid, 8-Head Portrait Canon, Diagonal Cross).
 */
@Composable
fun ProportionGridOverlay(
    mode: ProportionGridMode,
    isDark: Boolean,
) {
    if (mode == ProportionGridMode.OFF) return
    val lineColor = if (isDark) Color(0x4DFFFFFF) else Color(0x47E05D44)
    val accentColor = if (isDark) Color(0x88FFE082) else Color(0x88E05D44)

    Canvas(modifier = Modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        val sw = 1.2.dp.toPx()
        when (mode) {
            ProportionGridMode.THIRDS -> {
                for (i in 1..2) {
                    drawLine(lineColor, Offset(w * i / 3f, 0f), Offset(w * i / 3f, h), sw)
                    drawLine(lineColor, Offset(0f, h * i / 3f), Offset(w, h * i / 3f), sw)
                }
            }
            ProportionGridMode.GOLDEN -> {
                val lo = 0.381966f
                val hi = 0.618034f
                drawLine(accentColor, Offset(w * lo, 0f), Offset(w * lo, h), sw)
                drawLine(accentColor, Offset(w * hi, 0f), Offset(w * hi, h), sw)
                drawLine(accentColor, Offset(0f, h * lo), Offset(w, h * lo), sw)
                drawLine(accentColor, Offset(0f, h * hi), Offset(w, h * hi), sw)
            }
            ProportionGridMode.GRID -> {
                val step = 64.dp.toPx()
                var x = step
                while (x < w) {
                    drawLine(lineColor, Offset(x, 0f), Offset(x, h), sw * 0.8f)
                    x += step
                }
                var y = step
                while (y < h) {
                    drawLine(lineColor, Offset(0f, y), Offset(w, y), sw * 0.8f)
                    y += step
                }
            }
            ProportionGridMode.PORTRAIT_8H -> {
                val top = h * 0.12f
                val span = h * 0.76f
                val cx = w * 0.5f
                drawLine(accentColor, Offset(cx, top), Offset(cx, top + span), sw * 1.1f)
                for (i in 0..8) {
                    val y = top + span * (i / 8f)
                    val col = if (i == 0 || i == 1 || i == 4 || i == 8) accentColor else lineColor
                    drawLine(col, Offset(w * 0.18f, y), Offset(w * 0.82f, y), sw)
                }
            }
            ProportionGridMode.DIAGONAL -> {
                drawLine(lineColor, Offset(0f, 0f), Offset(w, h), sw)
                drawLine(lineColor, Offset(w, 0f), Offset(0f, h), sw)
                drawLine(accentColor, Offset(w * 0.5f, 0f), Offset(w * 0.5f, h), sw)
                drawLine(accentColor, Offset(0f, h * 0.5f), Offset(w, h * 0.5f), sw)
            }
            ProportionGridMode.OFF -> Unit
        }
    }
}

/**
 * Floating Gesture / Pose Study Countdown Bar matching src/components/PoseSessionTimerBar.tsx.
 */
@Composable
fun PoseTimerFloatingBar(
    state: StudioUiState,
    palette: StudioPalette,
    onTogglePause: () -> Unit,
    onReset: () -> Unit,
    onSelectDuration: (Int) -> Unit,
    onStop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val total = state.poseTimerTotalSec.coerceAtLeast(1)
    val rem = state.poseTimerRemainingSec.coerceIn(0, total)
    val mins = rem / 60
    val secs = rem % 60
    val frac = rem.toFloat() / total.toFloat()

    Column(
        modifier = modifier
            .shadow(10.dp, RoundedCornerShape(16.dp))
            .clip(RoundedCornerShape(16.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = String.format("%02d:%02d", mins, secs),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = if (rem <= 5) palette.danger else palette.textPrimary,
            )
            StudioChip(
                label = if (state.poseTimerPaused) "Play" else "Pause",
                selected = !state.poseTimerPaused,
                palette = palette,
                onClick = onTogglePause,
            )
            StudioChip(label = "Reset", selected = false, palette = palette, onClick = onReset)
            StudioChip(label = "Stop", selected = false, palette = palette, onClick = onStop)
        }
        Spacer(Modifier.height(5.dp))
        Box(
            modifier = Modifier
                .width(220.dp)
                .height(3.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(palette.sliderTrack),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(frac)
                    .height(3.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(palette.accent),
            )
        }
        Spacer(Modifier.height(5.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            listOf(30 to "30s", 60 to "1m", 120 to "2m", 300 to "5m", 600 to "10m").forEach { (sec, lbl) ->
                StudioChip(
                    label = lbl,
                    selected = state.poseTimerTotalSec == sec,
                    palette = palette,
                    onClick = { onSelectDuration(sec) },
                )
            }
        }
    }
}

/**
 * Interactive S Pen Pressure Curve Editor matching src/components/SPenPressureCurveEditor.tsx.
 * Drag handles P1 & P2 to tune hardware stylus force response and sync gamma to libatelier_native.so.
 */
@Composable
fun SPenPressureCurveModal(
    state: StudioUiState,
    palette: StudioPalette,
    onUpdateCurve: (p1x: Float, p1y: Float, p2x: Float, p2y: Float, presetName: String, gamma: Float) -> Unit,
    onClose: () -> Unit,
) {
    var activeHandle by remember { mutableStateOf<Int?>(null) }

    val presets = remember {
        listOf(
            Triple("Soft", floatArrayOf(0.20f, 0.45f, 0.65f, 0.88f), 0.72f),
            Triple("Linear", floatArrayOf(0.25f, 0.25f, 0.75f, 0.75f), 1.00f),
            Triple("Firm", floatArrayOf(0.42f, 0.16f, 0.78f, 0.56f), 1.38f),
            Triple("Heavy", floatArrayOf(0.58f, 0.08f, 0.86f, 0.44f), 1.85f),
            Triple("S-Curve", floatArrayOf(0.35f, 0.10f, 0.65f, 0.90f), 1.12f),
        )
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("S Pen Pressure Curve", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Text(
                    "Done",
                    color = palette.accent,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clickable { onClose() }.padding(6.dp),
                )
            }
            Text(
                "Drag handles to shape stylus pressure (${state.sPenCurvePreset})",
                fontSize = 11.sp,
                color = palette.textSecondary,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))

            val p1x = state.sPenCurveP1X
            val p1y = state.sPenCurveP1Y
            val p2x = state.sPenCurveP2X
            val p2y = state.sPenCurveP2Y

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (palette.isDark) Color(0xFF14151B) else Color(0xFFF6F6F9))
                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                    .pointerInput(p1x, p1y, p2x, p2y) {
                        detectDragGestures(
                            onDragStart = { pos ->
                                val w = size.width.toFloat().coerceAtLeast(1f)
                                val h = size.height.toFloat().coerceAtLeast(1f)
                                val d1 = hypot(pos.x - p1x * w, pos.y - (1f - p1y) * h)
                                val d2 = hypot(pos.x - p2x * w, pos.y - (1f - p2y) * h)
                                activeHandle = if (d1 <= d2) 1 else 2
                            },
                            onDragEnd = { activeHandle = null },
                            onDragCancel = { activeHandle = null },
                            onDrag = { change, _ ->
                                val w = size.width.toFloat().coerceAtLeast(1f)
                                val h = size.height.toFloat().coerceAtLeast(1f)
                                val nx = (change.position.x / w).coerceIn(0.05f, 0.95f)
                                val ny = (1f - change.position.y / h).coerceIn(0f, 1f)
                                val np1x = if (activeHandle == 1) nx else p1x
                                val np1y = if (activeHandle == 1) ny else p1y
                                val np2x = if (activeHandle == 2) nx else p2x
                                val np2y = if (activeHandle == 2) ny else p2y
                                // Derive approximate perceptual gamma from curve midpoint y
                                val midY = (0.125f * 0f + 0.375f * np1y + 0.375f * np2y + 0.125f * 1f).coerceIn(0.15f, 0.88f)
                                val gamma = (kotlin.math.ln(midY.toDouble()) / kotlin.math.ln(0.5)).toFloat().coerceIn(0.45f, 2.5f)
                                onUpdateCurve(np1x, np1y, np2x, np2y, "Custom", gamma)
                            },
                        )
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize().padding(12.dp)) {
                    val w = size.width
                    val h = size.height
                    for (i in 1..3) {
                        val f = i / 4f
                        drawLine(palette.border, Offset(w * f, 0f), Offset(w * f, h), 1.dp.toPx())
                        drawLine(palette.border, Offset(0f, h * f), Offset(w, h * f), 1.dp.toPx())
                    }
                    // Diagonal reference
                    drawLine(palette.sliderTrack, Offset(0f, h), Offset(w, 0f), 1.2.dp.toPx())

                    val p0 = Offset(0f, h)
                    val c1 = Offset(p1x * w, (1f - p1y) * h)
                    val c2 = Offset(p2x * w, (1f - p2y) * h)
                    val p3 = Offset(w, 0f)

                    drawLine(palette.textSecondary, p0, c1, 1.dp.toPx())
                    drawLine(palette.textSecondary, p3, c2, 1.dp.toPx())

                    val path = Path().apply {
                        moveTo(p0.x, p0.y)
                        cubicTo(c1.x, c1.y, c2.x, c2.y, p3.x, p3.y)
                    }
                    drawPath(path, palette.accent, style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round))

                    drawCircle(Color.White, 9.dp.toPx(), c1)
                    drawCircle(palette.accent, 6.dp.toPx(), c1)
                    drawCircle(Color.White, 9.dp.toPx(), c2)
                    drawCircle(palette.accent, 6.dp.toPx(), c2)
                }
            }

            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                presets.forEach { (name, pts, g) ->
                    StudioChip(
                        label = name,
                        selected = state.sPenCurvePreset == name,
                        palette = palette,
                        onClick = { onUpdateCurve(pts[0], pts[1], pts[2], pts[3], name, g) },
                    )
                }
            }
        }
    }
}

/**
 * Built-in searchable Studio Help & Touch/S Pen Gestures Guide matching HelpGuideModal.tsx.
 */
@Composable
fun StudioHelpGuideModal(
    palette: StudioPalette,
    onClose: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val items = remember {
        listOf(
            "Touch & S Pen" to "2-finger tap to Undo · 3-finger tap to Redo · Pinch to zoom & rotate · Finger blends automatically when S Pen is detected.",
            "Minimalist Dock" to "Tap the active brush icon to open the 63-brush library · Use left rail sliders for Size (2–500 px) and Opacity · Tap ✦ for Brush Studio.",
            "5-Tab Color Studio" to "Switch between Tones, Wheel, Mix (Kubelka-Munk Porcelain Dish), Multi (Harmony), and saved Palettes.",
            "Layers & Blend Modes" to "Supports 12 W3C blend modes (including Hard Light & Exclusion), Alpha Lock, Clipping Masks, Merge, Flatten, and Flip.",
            "QuickShape & Vector Ink" to "Enable QuickShape in Actions to auto-snap lines, arcs, circles, ovals, triangles, squares & polygons. Enable Vector Ink to export standalone .SVG.",
            "Adjustments & Physics" to "Run native C++20 Levels, HSL, Color Balance, monotonic Curves LUTs, Wet-on-Wet Watercolor blooms, and 4-corner Perspective Homography Warp.",
            "Selection & Clipboard" to "Use Rect, Ellipse, Freehand Lasso, or Magic Wand selections with Invert, Fill, Delete, Copy, Cut, and Paste.",
            "PSD & ABR Interchange" to "Import Photoshop .ABR brush packs and multi-layer .PSD files. Save or Share PNG, JPEG, WebP, or PackBits RLE multi-layer .PSD.",
            "Guides, Rulers & Timer" to "Turn on Rule of Thirds, Golden Ratio φ, Square Grid, 8-Head Portrait Canon, Symmetry, Perspective Vanishing Points, and Pose Timer.",
            "B&W Value Check & Text" to "Toggle live GPU B&W Value Check in Actions to inspect lights/shadows, or stamp crisp anti-aliased Text with optional outlines.",
            "Animation & Timelapse" to "Use Animation Assist frames with onion skin playback and record automatic Timelapse previews while painting.",
        )
    }
    val filtered = remember(query) {
        if (query.isBlank()) items
        else items.filter { it.first.contains(query, ignoreCase = true) || it.second.contains(query, ignoreCase = true) }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 22.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
    ) {
        Column(modifier = Modifier.heightIn(max = 520.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Help & Gestures Guide", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Text(
                    "Done",
                    color = palette.accent,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.clickable { onClose() }.padding(6.dp),
                )
            }
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                placeholder = { Text("Search features or gestures…", fontSize = 12.sp) },
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                filtered.forEach { (title, desc) ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.surfaceMuted)
                            .padding(12.dp),
                    ) {
                        Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                        Spacer(Modifier.height(2.dp))
                        Text(desc, fontSize = 11.5.sp, color = palette.textSecondary, lineHeight = 16.sp)
                    }
                }
            }
        }
    }
}

/**
 * Full-screen tap-outside dismiss scrim positioned above the native canvas SurfaceView
 * and directly below floating popovers, dropdowns, and drawers. Consumes the down-press
 * immediately (matching web onPointerDown + stopPropagation) so tapping outside never
 * leaves a stray dot or stroke on the canvas.
 */
@Composable
fun StudioDismissScrim(
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    dimAlpha: Float = 0f,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(if (dimAlpha > 0f) Color.Black.copy(alpha = dimAlpha) else Color.Transparent)
            .pointerInput(onDismiss) {
                detectTapGestures(
                    onPress = {
                        onDismiss()
                    },
                )
            },
    )
}

/**
 * Interactive watch-folder prompt banner matching web BrushWatchPrompt.tsx.
 * Surfaces newly discovered .abr / .brush / .brushset files with one-tap import.
 */
@Composable
fun BrushWatchPromptBanner(
    fileCount: Int,
    palette: StudioPalette,
    onImportAll: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (fileCount <= 0) return
    Row(
        modifier = modifier
            .fillMaxWidth(0.92f)
            .shadow(14.dp, RoundedCornerShape(16.dp))
            .clip(RoundedCornerShape(16.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
            Text(
                text = if (fileCount == 1) "1 Brush Pack Found" else "$fileCount Brush Packs Found",
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
            )
            Text(
                text = "New .abr brushes ready in Watch Folder",
                fontSize = 10.5.sp,
                color = palette.textSecondary,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            StudioChip(
                label = "Later",
                selected = false,
                palette = palette,
                onClick = onDismiss,
                modifier = Modifier,
            )
            StudioChip(
                label = "Import",
                selected = true,
                palette = palette,
                onClick = onImportAll,
                modifier = Modifier,
            )
        }
    }
}

