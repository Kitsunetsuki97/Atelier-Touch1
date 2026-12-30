package com.ateliertouch.studio

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.*

/**
 * Snaps a canvas-space stroke coordinate onto the active Precision Drafting Tool
 * (Straight Ruler, Protractor Arc, Compass Circle, or French Curve).
 */
fun snapPointToPrecisionTool(
    x: Float,
    y: Float,
    canvasW: Int,
    canvasH: Int,
    tool: PrecisionDraftingState,
): Pair<Float, Float> {
    if (tool.mode == PrecisionDraftingMode.OFF || !tool.snapEnabled) return x to y
    val cw = canvasW.coerceAtLeast(1).toFloat()
    val ch = canvasH.coerceAtLeast(1).toFloat()
    val cx = tool.centerXNorm * cw
    val cy = tool.centerYNorm * ch
    val rad = tool.angleDeg * PI.toFloat() / 180f
    val cosA = cos(rad)
    val sinA = sin(rad)
    val baseRadius = (tool.radiusFrac * min(cw, ch)).coerceAtLeast(24f)

    return when (tool.mode) {
        PrecisionDraftingMode.RULER -> {
            val dx = x - cx
            val dy = y - cy
            val proj = dx * cosA + dy * sinA
            (cx + proj * cosA) to (cy + proj * sinA)
        }
        PrecisionDraftingMode.COMPASS -> {
            val dx = x - cx
            val dy = y - cy
            val dist = hypot(dx, dy).coerceAtLeast(0.001f)
            (cx + dx / dist * baseRadius) to (cy + dy / dist * baseRadius)
        }
        PrecisionDraftingMode.PROTRACTOR -> {
            val dx = x - cx
            val dy = y - cy
            // Transform into tool-local coords so arc spans [-PI, 0] (upper semicircle)
            val lx = dx * cosA + dy * sinA
            val ly = -dx * sinA + dy * cosA
            val theta = atan2(ly, lx).coerceIn(-PI.toFloat(), 0f)
            val sx = baseRadius * cos(theta)
            val sy = baseRadius * sin(theta)
            val wx = cx + sx * cosA - sy * sinA
            val wy = cy + sx * sinA + sy * cosA
            wx to wy
        }
        PrecisionDraftingMode.FRENCH_CURVE -> {
            // Smooth cubic S-spiral curve in local space; find closest parameter t in [-1, 1]
            val dx = x - cx
            val dy = y - cy
            val lx = dx * cosA + dy * sinA
            val ly = -dx * sinA + dy * cosA
            var bestX = lx
            var bestY = ly
            var bestD2 = Float.MAX_VALUE
            val steps = 64
            for (i in 0..steps) {
                val t = -1f + 2f * i / steps
                val px = t * baseRadius * 1.35f
                val py = (sin(t * PI.toFloat() * 0.85f) * 0.52f + 0.18f * t * t - 0.12f) * baseRadius
                val d2 = (px - lx) * (px - lx) + (py - ly) * (py - ly)
                if (d2 < bestD2) {
                    bestD2 = d2
                    bestX = px
                    bestY = py
                }
            }
            val wx = cx + bestX * cosA - bestY * sinA
            val wy = cy + bestX * sinA + bestY * cosA
            wx to wy
        }
        PrecisionDraftingMode.OFF -> x to y
    }
}

/**
 * Interactive on-canvas Transform & Free Distort (4-corner perspective warp) overlay.
 */
@Composable
fun InteractiveTransformOverlay(
    draft: TransformDraftState,
    canvasW: Int,
    canvasH: Int,
    palette: StudioPalette,
    onChange: (TransformDraftState) -> Unit,
    onApply: () -> Unit,
    onCancel: () -> Unit,
) {
    val latestDraft by rememberUpdatedState(draft)
    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val wPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val hPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)
        val boxW = wPx * 0.62f * draft.scaleX.coerceIn(0.2f, 3f)
        val boxH = hPx * 0.46f * draft.scaleY.coerceIn(0.2f, 3f)
        val centerX = wPx * 0.5f + draft.tx * (wPx / canvasW.coerceAtLeast(1))
        val centerY = hPx * 0.48f + draft.ty * (hPx / canvasH.coerceAtLeast(1))
        val rad = draft.rotationDeg * PI.toFloat() / 180f
        val cosR = cos(rad)
        val sinR = sin(rad)

        fun rotCorner(lx: Float, ly: Float, ox: Float, oy: Float): Offset {
            val rx = lx * cosR - ly * sinR
            val ry = lx * sinR + ly * cosR
            return Offset(centerX + rx + ox, centerY + ry + oy)
        }

        val tl = rotCorner(-boxW / 2f, -boxH / 2f, draft.cornerTlX, draft.cornerTlY)
        val tr = rotCorner(boxW / 2f, -boxH / 2f, draft.cornerTrX, draft.cornerTrY)
        val br = rotCorner(boxW / 2f, boxH / 2f, draft.cornerBrX, draft.cornerBrY)
        val bl = rotCorner(-boxW / 2f, boxH / 2f, draft.cornerBlX, draft.cornerBlY)
        val rotHandle = rotCorner(0f, -boxH / 2f - 46f, 0f, 0f)

        // Full-canvas drag area for translation
        Box(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    detectDragGestures { change, dragAmount ->
                        change.consume()
                        val d = latestDraft
                        val scaleXRatio = canvasW.coerceAtLeast(1).toFloat() / wPx
                        val scaleYRatio = canvasH.coerceAtLeast(1).toFloat() / hPx
                        onChange(
                            d.copy(
                                tx = d.tx + dragAmount.x * scaleXRatio,
                                ty = d.ty + dragAmount.y * scaleYRatio,
                            ),
                        )
                    }
                },
        )

        // Bounding quad + grid + rotation stem
        Canvas(modifier = Modifier.fillMaxSize()) {
            val quad = Path().apply {
                moveTo(tl.x, tl.y)
                lineTo(tr.x, tr.y)
                lineTo(br.x, br.y)
                lineTo(bl.x, bl.y)
                close()
            }
            drawPath(quad, color = palette.accent.copy(alpha = 0.09f))
            drawPath(
                quad,
                color = palette.accent,
                style = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f))),
            )
            // Rule of thirds interior guide inside transform quad
            val topMid = Offset((tl.x + tr.x) * 0.5f, (tl.y + tr.y) * 0.5f)
            val botMid = Offset((bl.x + br.x) * 0.5f, (bl.y + br.y) * 0.5f)
            val leftMid = Offset((tl.x + bl.x) * 0.5f, (tl.y + bl.y) * 0.5f)
            val rightMid = Offset((tr.x + br.x) * 0.5f, (tr.y + br.y) * 0.5f)
            drawLine(palette.accent.copy(alpha = 0.35f), topMid, botMid, strokeWidth = 1.dp.toPx())
            drawLine(palette.accent.copy(alpha = 0.35f), leftMid, rightMid, strokeWidth = 1.dp.toPx())
            if (!draft.perspectiveMode) {
                drawLine(palette.accent, topMid, rotHandle, strokeWidth = 2.dp.toPx())
            }
        }

        // 4 Draggable Corner Handles
        val corners = listOf(0 to tl, 1 to tr, 2 to br, 3 to bl)
        corners.forEach { (idx, pos) ->
            Box(
                modifier = Modifier
                    .offset { IntOffset((pos.x - 18.dp.toPx()).roundToInt(), (pos.y - 18.dp.toPx()).roundToInt()) }
                    .size(36.dp)
                    .pointerInput(idx) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            val d = latestDraft
                            if (d.perspectiveMode) {
                                onChange(
                                    when (idx) {
                                        0 -> d.copy(cornerTlX = d.cornerTlX + drag.x, cornerTlY = d.cornerTlY + drag.y)
                                        1 -> d.copy(cornerTrX = d.cornerTrX + drag.x, cornerTrY = d.cornerTrY + drag.y)
                                        2 -> d.copy(cornerBrX = d.cornerBrX + drag.x, cornerBrY = d.cornerBrY + drag.y)
                                        else -> d.copy(cornerBlX = d.cornerBlX + drag.x, cornerBlY = d.cornerBlY + drag.y)
                                    },
                                )
                            } else {
                                val sxSign = if (idx == 1 || idx == 2) 1f else -1f
                                val sySign = if (idx == 2 || idx == 3) 1f else -1f
                                val dsx = (drag.x * sxSign) / (wPx * 0.35f)
                                val dsy = (drag.y * sySign) / (hPx * 0.28f)
                                onChange(
                                    d.copy(
                                        scaleX = (d.scaleX + dsx).coerceIn(0.2f, 3.0f),
                                        scaleY = (d.scaleY + dsy).coerceIn(0.2f, 3.0f),
                                    ),
                                )
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(16.dp)
                        .shadow(4.dp, CircleShape)
                        .clip(CircleShape)
                        .background(if (draft.perspectiveMode) Color(0xFF0EA5E9) else Color.White)
                        .border(2.5.dp, palette.accent, CircleShape),
                )
            }
        }

        // Rotation Knob (when in Affine mode)
        if (!draft.perspectiveMode) {
            Box(
                modifier = Modifier
                    .offset { IntOffset((rotHandle.x - 18.dp.toPx()).roundToInt(), (rotHandle.y - 18.dp.toPx()).roundToInt()) }
                    .size(36.dp)
                    .pointerInput(Unit) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            val d = latestDraft
                            onChange(d.copy(rotationDeg = ((d.rotationDeg + drag.x * 0.45f) % 360f)))
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .shadow(4.dp, CircleShape)
                        .clip(CircleShape)
                        .background(palette.accent)
                        .border(2.dp, Color.White, CircleShape),
                )
            }
        }

        // Floating Transform Action Pill
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 96.dp)
                .shadow(12.dp, RoundedCornerShape(18.dp))
                .clip(RoundedCornerShape(18.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                .padding(horizontal = 10.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StudioChip(
                label = "Affine",
                selected = !draft.perspectiveMode,
                palette = palette,
                onClick = { onChange(draft.copy(perspectiveMode = false)) },
            )
            StudioChip(
                label = "Distort",
                selected = draft.perspectiveMode,
                palette = palette,
                onClick = { onChange(draft.copy(perspectiveMode = true)) },
            )
            StudioChip(
                label = "Reset",
                selected = false,
                palette = palette,
                onClick = {
                    onChange(TransformDraftState(active = true, perspectiveMode = draft.perspectiveMode))
                },
            )
            StudioChip(
                label = "Cancel",
                selected = false,
                palette = palette,
                onClick = onCancel,
            )
            StudioChip(
                label = "Apply",
                selected = true,
                palette = palette,
                onClick = onApply,
            )
        }
    }
}

/**
 * Interactive Precision Drafting Overlay (Straight Ruler, Protractor Arc, Compass Circle, French Curve).
 */
@Composable
fun PrecisionDraftingOverlay(
    state: PrecisionDraftingState,
    palette: StudioPalette,
    onChange: (PrecisionDraftingState) -> Unit,
    onClose: () -> Unit,
) {
    if (state.mode == PrecisionDraftingMode.OFF) return
    val latest by rememberUpdatedState(state)
    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val wPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val hPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)
        val cx = state.centerXNorm * wPx
        val cy = state.centerYNorm * hPx
        val rad = state.angleDeg * PI.toFloat() / 180f
        val cosA = cos(rad)
        val sinA = sin(rad)
        val radiusPx = (state.radiusFrac * min(wPx, hPx)).coerceAtLeast(48f)

        Canvas(modifier = Modifier.fillMaxSize()) {
            val guideColor = palette.accent
            val guideSoft = palette.accent.copy(alpha = 0.22f)
            when (state.mode) {
                PrecisionDraftingMode.RULER -> {
                    val halfLen = hypot(wPx, hPx) * 0.65f
                    val p0 = Offset(cx - cosA * halfLen, cy - sinA * halfLen)
                    val p1 = Offset(cx + cosA * halfLen, cy + sinA * halfLen)
                    // Translucent ruler body
                    drawLine(guideSoft, p0, p1, strokeWidth = 28.dp.toPx())
                    // Snapping edge line
                    drawLine(guideColor, p0, p1, strokeWidth = 2.dp.toPx())
                    // Tick marks along ruler
                    val nx = -sinA
                    val ny = cosA
                    var d = -480f
                    while (d <= 480f) {
                        val major = (d.roundToInt() % 80 == 0)
                        val tick = if (major) 14.dp.toPx() else 7.dp.toPx()
                        val bx = cx + cosA * d
                        val by = cy + sinA * d
                        drawLine(
                            guideColor.copy(alpha = if (major) 0.85f else 0.45f),
                            Offset(bx, by),
                            Offset(bx + nx * tick, by + ny * tick),
                            strokeWidth = 1.2.dp.toPx(),
                        )
                        d += 20f
                    }
                }
                PrecisionDraftingMode.COMPASS -> {
                    drawCircle(guideSoft, radius = radiusPx, center = Offset(cx, cy), style = Stroke(width = 12.dp.toPx()))
                    drawCircle(guideColor, radius = radiusPx, center = Offset(cx, cy), style = Stroke(width = 2.dp.toPx()))
                    drawLine(
                        guideColor.copy(alpha = 0.45f),
                        Offset(cx, cy),
                        Offset(cx + cosA * radiusPx, cy + sinA * radiusPx),
                        strokeWidth = 1.5.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 6f)),
                    )
                }
                PrecisionDraftingMode.PROTRACTOR -> {
                    val arcPath = Path()
                    val steps = 48
                    for (i in 0..steps) {
                        val theta = -PI.toFloat() + PI.toFloat() * i / steps
                        val lx = radiusPx * cos(theta)
                        val ly = radiusPx * sin(theta)
                        val wx = cx + lx * cosA - ly * sinA
                        val wy = cy + lx * sinA + ly * cosA
                        if (i == 0) arcPath.moveTo(wx, wy) else arcPath.lineTo(wx, wy)
                    }
                    drawPath(arcPath, color = guideSoft, style = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round))
                    drawPath(arcPath, color = guideColor, style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round))
                    val pL = Offset(cx - cosA * radiusPx, cy - sinA * radiusPx)
                    val pR = Offset(cx + cosA * radiusPx, cy + sinA * radiusPx)
                    drawLine(guideColor.copy(alpha = 0.45f), pL, pR, strokeWidth = 1.5.dp.toPx())
                }
                PrecisionDraftingMode.FRENCH_CURVE -> {
                    val curve = Path()
                    val steps = 64
                    for (i in 0..steps) {
                        val t = -1f + 2f * i / steps
                        val lx = t * radiusPx * 1.35f
                        val ly = (sin(t * PI.toFloat() * 0.85f) * 0.52f + 0.18f * t * t - 0.12f) * radiusPx
                        val wx = cx + lx * cosA - ly * sinA
                        val wy = cy + lx * sinA + ly * cosA
                        if (i == 0) curve.moveTo(wx, wy) else curve.lineTo(wx, wy)
                    }
                    drawPath(curve, color = guideSoft, style = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round))
                    drawPath(curve, color = guideColor, style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round))
                }
                PrecisionDraftingMode.OFF -> {}
            }
        }

        // Draggable Center Handle (moves tool)
        Box(
            modifier = Modifier
                .offset { IntOffset((cx - 22.dp.toPx()).roundToInt(), (cy - 22.dp.toPx()).roundToInt()) }
                .size(44.dp)
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        val s = latest
                        onChange(
                            s.copy(
                                centerXNorm = (s.centerXNorm + drag.x / wPx).coerceIn(0.05f, 0.95f),
                                centerYNorm = (s.centerYNorm + drag.y / hPx).coerceIn(0.08f, 0.92f),
                            ),
                        )
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .shadow(4.dp, CircleShape)
                    .clip(CircleShape)
                    .background(palette.panelStrong)
                    .border(2.5.dp, palette.accent, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Box(modifier = Modifier.size(6.dp).clip(CircleShape).background(palette.accent))
            }
        }

        // Draggable Angle / Radius Rim Handle
        val rimDist = if (state.mode == PrecisionDraftingMode.RULER) 140f else radiusPx
        val rx = cx + cosA * rimDist
        val ry = cy + sinA * rimDist
        Box(
            modifier = Modifier
                .offset { IntOffset((rx - 20.dp.toPx()).roundToInt(), (ry - 20.dp.toPx()).roundToInt()) }
                .size(40.dp)
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        val s = latest
                        val curX = s.centerXNorm * wPx + cos(s.angleDeg * PI.toFloat() / 180f) * rimDist + drag.x
                        val curY = s.centerYNorm * hPx + sin(s.angleDeg * PI.toFloat() / 180f) * rimDist + drag.y
                        val dx = curX - s.centerXNorm * wPx
                        val dy = curY - s.centerYNorm * hPx
                        val newDeg = atan2(dy, dx) * 180f / PI.toFloat()
                        val newRadius = (hypot(dx, dy) / min(wPx, hPx)).coerceIn(0.08f, 0.48f)
                        onChange(
                            s.copy(
                                angleDeg = newDeg,
                                radiusFrac = if (s.mode == PrecisionDraftingMode.RULER) s.radiusFrac else newRadius,
                            ),
                        )
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(18.dp)
                    .shadow(4.dp, CircleShape)
                    .clip(CircleShape)
                    .background(palette.accent)
                    .border(2.dp, Color.White, CircleShape),
            )
        }

        // Compact Top Drafting Strip
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 64.dp)
                .shadow(10.dp, RoundedCornerShape(16.dp))
                .clip(RoundedCornerShape(16.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            listOf(
                PrecisionDraftingMode.RULER,
                PrecisionDraftingMode.PROTRACTOR,
                PrecisionDraftingMode.COMPASS,
                PrecisionDraftingMode.FRENCH_CURVE,
            ).forEach { m ->
                StudioChip(
                    label = m.label,
                    selected = state.mode == m,
                    palette = palette,
                    onClick = { onChange(state.copy(mode = m)) },
                )
            }
            StudioChip(
                label = if (state.snapEnabled) "Snap ON" else "Snap OFF",
                selected = state.snapEnabled,
                palette = palette,
                onClick = { onChange(state.copy(snapEnabled = !state.snapEnabled)) },
            )
            StudioChip(
                label = "15°",
                selected = kotlin.math.abs(state.angleDeg % 15f) < 0.5f,
                palette = palette,
                onClick = {
                    val snapped = ((state.angleDeg / 15f).roundToInt() * 15f).let { deg ->
                        if (kotlin.math.abs(deg - state.angleDeg) < 0.5f) 0f else deg
                    }
                    onChange(state.copy(angleDeg = snapped))
                },
            )
            val metricLabel = if (state.mode == PrecisionDraftingMode.COMPASS || state.mode == PrecisionDraftingMode.PROTRACTOR) {
                "${state.angleDeg.roundToInt()}° · R${radiusPx.roundToInt()}"
            } else {
                "${state.angleDeg.roundToInt()}°"
            }
            Text(
                text = metricLabel,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textSecondary,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
            StudioChip(label = "Hide", selected = false, palette = palette, onClick = onClose)
        }
    }
}

/**
 * Interactive Perspective Vanishing-Point & Horizon Handles directly on canvas.
 */
@Composable
fun InteractivePerspectiveOverlay(
    mode: Int,
    horizonY: Float,
    vp1x: Float,
    vp1y: Float,
    vp2x: Float,
    vp2y: Float,
    vp3x: Float,
    vp3y: Float,
    palette: StudioPalette,
    onUpdate: (Float, Float, Float, Float, Float, Float, Float) -> Unit,
) {
    if (mode == NativeEngineBridge.PERSPECTIVE_OFF || mode == NativeEngineBridge.PERSPECTIVE_ISOMETRIC) return
    val stateTuple by rememberUpdatedState(listOf(horizonY, vp1x, vp1y, vp2x, vp2y, vp3x, vp3y))
    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val wPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val hPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)

        // Subtle horizon indicator line
        Canvas(modifier = Modifier.fillMaxSize()) {
            val hy = horizonY * hPx
            drawLine(
                color = Color(0xAA0EA5E9),
                start = Offset(0f, hy),
                end = Offset(wPx, hy),
                strokeWidth = 1.5.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f)),
            )
        }

        @Composable
        fun vpHandle(label: String, xNorm: Float, yNorm: Float, color: Color, onDrag: (Float, Float) -> Unit) {
            val px = xNorm * wPx
            val py = yNorm * hPx
            Box(
                modifier = Modifier
                    .offset { IntOffset((px - 22.dp.toPx()).roundToInt(), (py - 22.dp.toPx()).roundToInt()) }
                    .size(44.dp)
                    .pointerInput(label) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onDrag(drag.x / wPx, drag.y / hPx)
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .shadow(4.dp, CircleShape)
                        .clip(CircleShape)
                        .background(color)
                        .border(2.dp, Color.White, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(label, fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color.White)
                }
            }
        }

        vpHandle("VP1", vp1x, vp1y, Color(0xFF0EA5E9)) { dx, dy ->
            val v = stateTuple
            val ny = (v[2] + dy).coerceIn(0.05f, 0.95f)
            onUpdate(ny, (v[1] + dx).coerceIn(0.02f, 0.98f), ny, v[3], ny, v[5], v[6])
        }
        if (mode >= NativeEngineBridge.PERSPECTIVE_2PT) {
            vpHandle("VP2", vp2x, vp2y, Color(0xFFE85D3F)) { dx, dy ->
                val v = stateTuple
                val ny = (v[4] + dy).coerceIn(0.05f, 0.95f)
                onUpdate(ny, v[1], ny, (v[3] + dx).coerceIn(0.02f, 0.98f), ny, v[5], v[6])
            }
        }
        if (mode >= NativeEngineBridge.PERSPECTIVE_3PT) {
            vpHandle("VP3", vp3x, vp3y, Color(0xFF10B981)) { dx, dy ->
                val v = stateTuple
                onUpdate(v[0], v[1], v[2], v[3], v[4], (v[5] + dx).coerceIn(0.05f, 0.95f), (v[6] + dy).coerceIn(0.05f, 0.98f))
            }
        }
    }
}

/**
 * Live Liquify brush ring overlay.
 */
@Composable
fun LiquifyBrushRingOverlay(
    active: Boolean,
    x: Float,
    y: Float,
    radiusPx: Float,
    mode: Int,
    palette: StudioPalette,
) {
    if (!active) return
    val ringColor = when (mode) {
        NativeEngineBridge.LIQUIFY_PINCH -> Color(0xFF8B5CF6)
        NativeEngineBridge.LIQUIFY_BLOAT -> Color(0xFF10B981)
        NativeEngineBridge.LIQUIFY_TWIRL_CW, NativeEngineBridge.LIQUIFY_TWIRL_CCW -> Color(0xFF0EA5E9)
        else -> palette.accent
    }
    Canvas(modifier = Modifier.fillMaxSize()) {
        val r = radiusPx.coerceIn(18f, 320f)
        drawCircle(ringColor.copy(alpha = 0.14f), radius = r, center = Offset(x, y))
        drawCircle(
            ringColor,
            radius = r,
            center = Offset(x, y),
            style = Stroke(width = 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 6f))),
        )
        drawCircle(ringColor, radius = 3.dp.toPx(), center = Offset(x, y))
    }
}

/**
 * Interactive On-Canvas Typography Overlay — drag, scale, rotate & edit text live before stamping.
 */
@Composable
fun InteractiveTextOverlay(
    draft: TextDraftState,
    colorArgb: Int,
    palette: StudioPalette,
    onChange: (TextDraftState) -> Unit,
    onStamp: () -> Unit,
    onCancel: () -> Unit,
) {
    if (!draft.active) return
    val latest by rememberUpdatedState(draft)
    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val wPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val hPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)
        val px = draft.xNorm * wPx
        val py = draft.yNorm * hPx

        // Draggable live text box
        Box(
            modifier = Modifier
                .offset { IntOffset((px - 110.dp.toPx()).roundToInt(), (py - 40.dp.toPx()).roundToInt()) }
                .graphicsLayer(rotationZ = draft.rotationDeg)
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        val d = latest
                        onChange(
                            d.copy(
                                xNorm = (d.xNorm + drag.x / wPx).coerceIn(0.08f, 0.92f),
                                yNorm = (d.yNorm + drag.y / hPx).coerceIn(0.1f, 0.88f),
                            ),
                        )
                    }
                }
                .clip(RoundedCornerShape(10.dp))
                .background(palette.panelBg.copy(alpha = 0.35f))
                .border(1.5.dp, palette.accent, RoundedCornerShape(10.dp))
                .padding(horizontal = 14.dp, vertical = 8.dp),
        ) {
            Text(
                text = draft.text.ifBlank { "Type text..." },
                fontSize = (draft.sizePx * 0.28f).coerceIn(14f, 64f).sp,
                fontWeight = if (draft.bold) FontWeight.Bold else FontWeight.Normal,
                fontStyle = if (draft.italic) FontStyle.Italic else FontStyle.Normal,
                color = Color(colorArgb),
            )
        }

        // Bottom live typography control card
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = 14.dp, vertical = 92.dp)
                .widthIn(max = 420.dp)
                .shadow(14.dp, RoundedCornerShape(18.dp))
                .clip(RoundedCornerShape(18.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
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
                        value = draft.text,
                        onValueChange = { onChange(draft.copy(text = it)) },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                StudioChip(label = "Cancel", selected = false, palette = palette, onClick = onCancel)
                StudioChip(label = "Stamp", selected = true, palette = palette, onClick = onStamp)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(label = "Bold", selected = draft.bold, palette = palette, onClick = { onChange(draft.copy(bold = !draft.bold)) })
                StudioChip(label = "Italic", selected = draft.italic, palette = palette, onClick = { onChange(draft.copy(italic = !draft.italic)) })
                StudioChip(label = "Outline", selected = draft.outline, palette = palette, onClick = { onChange(draft.copy(outline = !draft.outline)) })
                StudioChip(label = "New Layer", selected = draft.newLayer, palette = palette, onClick = { onChange(draft.copy(newLayer = !draft.newLayer)) })
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(modifier = Modifier.weight(1f)) {
                    LabeledSlider(
                        label = "Size",
                        valueText = "${draft.sizePx.roundToInt()}px",
                        value = draft.sizePx,
                        range = 28f..320f,
                        palette = palette,
                        onValueChange = { onChange(draft.copy(sizePx = it)) },
                    )
                }
                Box(modifier = Modifier.weight(1f)) {
                    LabeledSlider(
                        label = "Rotate",
                        valueText = "${draft.rotationDeg.roundToInt()}°",
                        value = draft.rotationDeg,
                        range = -180f..180f,
                        palette = palette,
                        onValueChange = { onChange(draft.copy(rotationDeg = it)) },
                    )
                }
            }
        }
    }
}

/**
 * Samsung S Pen live hover cursor reticle + barrel button badge.
 */
@Composable
fun HoverCursorOverlay(
    active: Boolean,
    x: Float,
    y: Float,
    brushSizePx: Float,
    zoom: Float,
    barrelHeld: Boolean,
    barrelAction: SPenBarrelAction,
    palette: StudioPalette,
) {
    if (!active) return
    Canvas(modifier = Modifier.fillMaxSize()) {
        val r = (brushSizePx * 0.5f * zoom).coerceIn(6f, 220f)
        val strokeColor = if (barrelHeld) Color(0xFFEF4444) else palette.textPrimary.copy(alpha = 0.78f)
        drawCircle(Color.White.copy(alpha = 0.75f), radius = r + 1.dp.toPx(), center = Offset(x, y), style = Stroke(width = 2.dp.toPx()))
        drawCircle(strokeColor, radius = r, center = Offset(x, y), style = Stroke(width = 1.4.dp.toPx()))
        drawLine(strokeColor, Offset(x - 5f, y), Offset(x + 5f, y), strokeWidth = 1.2f)
        drawLine(strokeColor, Offset(x, y - 5f), Offset(x, y + 5f), strokeWidth = 1.2f)
    }
    if (barrelHeld) {
        Box(
            modifier = Modifier
                .offset { IntOffset((x + 16.dp.toPx()).roundToInt(), (y - 34.dp.toPx()).roundToInt()) }
                .clip(RoundedCornerShape(8.dp))
                .background(Color(0xE0141418))
                .padding(horizontal = 8.dp, vertical = 3.dp),
        ) {
            Text(barrelAction.label, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
        }
    }
}

/**
 * Finger Offset precision crosshair showing where ink lands above the fingertip.
 */
@Composable
fun FingerOffsetOverlay(
    active: Boolean,
    touchX: Float,
    touchY: Float,
    offset: FingerOffsetState,
    palette: StudioPalette,
) {
    if (!active || offset.offsetDp <= 0) return
    val density = LocalDensity.current
    val offPx = with(density) { offset.offsetDp.dp.toPx() }
    val tipX = touchX + (if (offset.leftHanded) offPx * 0.45f else -offPx * 0.45f)
    val tipY = touchY - offPx
    Canvas(modifier = Modifier.fillMaxSize()) {
        drawLine(
            palette.accent.copy(alpha = 0.55f),
            Offset(touchX, touchY),
            Offset(tipX, tipY),
            strokeWidth = 1.5.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 5f)),
        )
        drawCircle(palette.accent, radius = 8.dp.toPx(), center = Offset(tipX, tipY), style = Stroke(width = 2.dp.toPx()))
        drawCircle(Color.White, radius = 2.5.dp.toPx(), center = Offset(tipX, tipY))
    }
}

/**
 * Draggable, Collapsible Single-Touch Companion Card (matches web SingleTouchCompanion):
 * 222dp floating accessibility card (144dp when collapsed) with hold-repeat Undo/Redo,
 * 1-finger Move/Pan mode toggle, Zoom/Fit/Rotate rows, Eyedropper, Paste, Quick Menu & Clean UI.
 */
@Composable
fun SingleTouchCompanionBar(
    visible: Boolean,
    panModeActive: Boolean,
    collapsed: Boolean,
    offsetX: Float,
    offsetY: Float,
    zoom: Float,
    rotationDeg: Float,
    canUndo: Boolean,
    canRedo: Boolean,
    hasClipboard: Boolean,
    cleanMode: Boolean,
    palette: StudioPalette,
    onMoveCard: (Float, Float) -> Unit,
    onToggleCollapsed: () -> Unit,
    onTogglePanMode: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onZoomFactor: (Float) -> Unit,
    onRotateDeltaDeg: (Float) -> Unit,
    onResetRotation: () -> Unit,
    onResetView: () -> Unit,
    onEyedropper: () -> Unit,
    onPaste: () -> Unit,
    onQuickMenu: () -> Unit,
    onToggleCleanMode: () -> Unit,
    onClose: () -> Unit,
) {
    if (!visible) return
    val latestMove by rememberUpdatedState(onMoveCard)
    Column(
        modifier = Modifier
            .offset { IntOffset(offsetX.roundToInt(), offsetY.roundToInt()) }
            .width(if (collapsed) 146.dp else 224.dp)
            .shadow(16.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Draggable Header Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(palette.surfaceMuted)
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        latestMove(drag.x, drag.y)
                    }
                }
                .padding(horizontal = 8.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                GripDotsGlyph(palette.textSecondary, Modifier.size(width = 14.dp, height = 9.dp))
                Text(
                    "Single Touch",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    maxLines = 1,
                )
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onToggleCollapsed),
                    contentAlignment = Alignment.Center,
                ) {
                    ChevronUpDownGlyph(up = !collapsed, color = palette.textSecondary, modifier = Modifier.size(11.dp))
                }
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    CloseGlyph(palette.textSecondary, Modifier.size(10.dp))
                }
            }
        }

        if (!collapsed) {
            // Row 1: Hold-Repeat Undo · Hold-Repeat Redo · 1-Finger Move/Pan Mode
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                HoldRepeatIconButton(
                    enabled = canUndo,
                    onStep = onUndo,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                        .padding(vertical = 7.dp),
                ) {
                    Text(
                        "Undo",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (canUndo) palette.textPrimary else palette.textSecondary.copy(alpha = 0.45f),
                    )
                }
                HoldRepeatIconButton(
                    enabled = canRedo,
                    onStep = onRedo,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(11.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(11.dp))
                        .padding(vertical = 7.dp),
                ) {
                    Text(
                        "Redo",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (canRedo) palette.textPrimary else palette.textSecondary.copy(alpha = 0.45f),
                    )
                }
                Row(
                    modifier = Modifier
                        .weight(1.1f)
                        .clip(RoundedCornerShape(11.dp))
                        .background(if (panModeActive) palette.accent else palette.surfaceMuted)
                        .border(1.dp, if (panModeActive) palette.accent else palette.border, RoundedCornerShape(11.dp))
                        .clickable(onClick = onTogglePanMode)
                        .padding(vertical = 7.dp, horizontal = 4.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MoveCrossGlyph(if (panModeActive) Color.White else palette.textPrimary, Modifier.size(12.dp))
                    Spacer(Modifier.width(3.dp))
                    Text(
                        "Move",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (panModeActive) Color.White else palette.textPrimary,
                    )
                }
            }

            // Row 2: Zoom Out · Fit (zoom%) · Zoom In
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                CompanionMiniTile(palette, Modifier.weight(1f), onClick = { onZoomFactor(0.84f) }) {
                    ZoomGlyph(zoomIn = false, color = palette.textPrimary, modifier = Modifier.size(14.dp))
                }
                CompanionMiniTile(palette, Modifier.weight(1.2f), onClick = onResetView) {
                    Text("${(zoom * 100).roundToInt()}%", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                }
                CompanionMiniTile(palette, Modifier.weight(1f), onClick = { onZoomFactor(1.18f) }) {
                    ZoomGlyph(zoomIn = true, color = palette.textPrimary, modifier = Modifier.size(14.dp))
                }
            }

            // Row 3: Rotate -15° · Reset 0° · Rotate +15°
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                CompanionMiniTile(palette, Modifier.weight(1f), onClick = { onRotateDeltaDeg(-15f) }) {
                    RotateStepGlyph(clockwise = false, color = palette.textPrimary, modifier = Modifier.size(14.dp))
                }
                CompanionMiniTile(palette, Modifier.weight(1.2f), onClick = onResetRotation) {
                    Text("${rotationDeg.roundToInt()}°", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
                }
                CompanionMiniTile(palette, Modifier.weight(1f), onClick = { onRotateDeltaDeg(15f) }) {
                    RotateStepGlyph(clockwise = true, color = palette.textPrimary, modifier = Modifier.size(14.dp))
                }
            }

            // Row 4: Eyedrop · Paste · Quick · Clean UI
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                CompanionLabelTile("Pick", false, palette, Modifier.weight(1f), onEyedropper)
                CompanionLabelTile("Paste", hasClipboard, palette, Modifier.weight(1f), onPaste)
                CompanionLabelTile("Quick", false, palette, Modifier.weight(1f), onQuickMenu)
                CompanionLabelTile("Clean", cleanMode, palette, Modifier.weight(1f), onToggleCleanMode)
            }
        }
    }
}

@Composable
private fun CompanionMiniTile(
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(palette.surfaceMuted)
            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 7.dp),
        contentAlignment = Alignment.Center,
        content = content,
    )
}

@Composable
private fun CompanionLabelTile(
    label: String,
    active: Boolean,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) palette.accentSoft else palette.surfaceMuted)
            .border(1.dp, if (active) palette.accent.copy(alpha = 0.5f) else palette.border, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (active) palette.accent else palette.textPrimary,
            maxLines = 1,
        )
    }
}


/**
 * Live Multiplayer Collaborator Cursors Overlay.
 */
@Composable
fun CollabPeerCursorsOverlay(
    participants: List<CollabParticipant>,
    canvasW: Int,
    canvasH: Int,
    viewportW: Int,
    viewportH: Int,
) {
    if (participants.isEmpty()) return
    val cw = canvasW.coerceAtLeast(1).toFloat()
    val ch = canvasH.coerceAtLeast(1).toFloat()
    val vw = viewportW.coerceAtLeast(1).toFloat()
    val vh = viewportH.coerceAtLeast(1).toFloat()
    Box(modifier = Modifier.fillMaxSize()) {
        participants.filter { it.active && it.cursorX >= 0f && it.cursorY >= 0f }.forEach { peer ->
            val sx = (peer.cursorX / cw) * vw
            val sy = (peer.cursorY / ch) * vh
            val peerColor = Color(peer.colorArgb)
            Row(
                modifier = Modifier
                    .offset { IntOffset(sx.roundToInt(), sy.roundToInt()) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(12.dp)
                        .shadow(3.dp, CircleShape)
                        .clip(CircleShape)
                        .background(peerColor)
                        .border(2.dp, Color.White, CircleShape),
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(peerColor)
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(peer.name.take(14), fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color.White)
                }
            }
        }
    }
}
