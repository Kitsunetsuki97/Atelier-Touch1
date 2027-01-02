package com.ateliertouch.studio

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Curated 30-swatch Quick Pop Pigment Column matching Atelier Touch web FloatingToolbar.
 */
val QUICK_POP_COLORS: List<Int> = listOf(
    0xFF141418.toInt(), 0xFF3E424B.toInt(), 0xFF7B818E.toInt(), 0xFFD2D6DE.toInt(), 0xFFFAF9F5.toInt(),
    0xFF4B2E1E.toInt(), 0xFF8C4A2F.toInt(), 0xFFD98B5F.toInt(), 0xFFF2C6A0.toInt(), 0xFFFCE7D2.toInt(),
    0xFF8A1C24.toInt(), 0xFFD93838.toInt(), 0xFFE85D3F.toInt(), 0xFFF2994A.toInt(), 0xFFF2C94C.toInt(),
    0xFF1F4E3D.toInt(), 0xFF2D7D5B.toInt(), 0xFF56AB7A.toInt(), 0xFF9CD4A3.toInt(), 0xFF3B9CA8.toInt(),
    0xFF1A2C5B.toInt(), 0xFF2142A6.toInt(), 0xFF3B7DD8.toInt(), 0xFF6FA8EC.toInt(), 0xFFB8D8F8.toInt(),
    0xFF472159.toInt(), 0xFF6E2C8E.toInt(), 0xFFA450B5.toInt(), 0xFFD96B98.toInt(), 0xFFF4B6CE.toInt(),
)

/**
 * Builds a 5-step Painter Value & Temperature Ramp (Deep / Shade / Base / Light / Peak):
 * shadows shift subtly cooler & richer; highlights shift subtly warmer & airier.
 */
fun buildPainterValueRamp(baseArgb: Int): List<Pair<String, Int>> {
    val r = ((baseArgb shr 16) and 0xFF) / 255f
    val g = ((baseArgb shr 8) and 0xFF) / 255f
    val b = (baseArgb and 0xFF) / 255f
    val cMax = max(r, max(g, b))
    val cMin = min(r, min(g, b))
    val delta = cMax - cMin
    val l = (cMax + cMin) * 0.5f
    val s = if (delta < 1e-5f) 0f else delta / (1f - abs(2f * l - 1f))
    val h = when {
        delta < 1e-5f -> 0f
        cMax == r -> 60f * (((g - b) / delta) % 6f)
        cMax == g -> 60f * (((b - r) / delta) + 2f)
        else -> 60f * (((r - g) / delta) + 4f)
    }.let { if (it < 0f) it + 360f else it }

    fun hslToArgb(hDeg: Float, sat: Float, light: Float): Int {
        val hh = ((hDeg % 360f) + 360f) % 360f
        val ss = sat.coerceIn(0f, 1f)
        val ll = light.coerceIn(0f, 1f)
        val c = (1f - abs(2f * ll - 1f)) * ss
        val x = c * (1f - abs(((hh / 60f) % 2f) - 1f))
        val m = ll - c * 0.5f
        val (rr, gg, bb) = when {
            hh < 60f -> Triple(c, x, 0f)
            hh < 120f -> Triple(x, c, 0f)
            hh < 180f -> Triple(0f, c, x)
            hh < 240f -> Triple(0f, x, c)
            hh < 300f -> Triple(x, 0f, c)
            else -> Triple(c, 0f, x)
        }
        val ri = ((rr + m) * 255f).roundToInt().coerceIn(0, 255)
        val gi = ((gg + m) * 255f).roundToInt().coerceIn(0, 255)
        val bi = ((bb + m) * 255f).roundToInt().coerceIn(0, 255)
        return (0xFF shl 24) or (ri shl 16) or (gi shl 8) or bi
    }

    val isWarm = h < 90f || h > 300f
    val shadowHueShift = if (isWarm) -10f else 8f
    val lightHueShift = if (isWarm) 8f else -10f

    return listOf(
        "Deep" to hslToArgb(h + shadowHueShift * 1.4f, (s + 0.08f).coerceAtMost(0.95f), (l - 0.28f).coerceIn(0.06f, 0.90f)),
        "Shade" to hslToArgb(h + shadowHueShift * 0.7f, (s + 0.04f).coerceAtMost(0.95f), (l - 0.14f).coerceIn(0.10f, 0.92f)),
        "Base" to baseArgb,
        "Light" to hslToArgb(h + lightHueShift * 0.7f, (s - 0.05f).coerceAtLeast(0.04f), (l + 0.15f).coerceIn(0.14f, 0.95f)),
        "Peak" to hslToArgb(h + lightHueShift * 1.3f, (s - 0.12f).coerceAtLeast(0.02f), (l + 0.30f).coerceIn(0.22f, 0.98f)),
    )
}

/**
 * Press-and-hold rapid repeat icon button (340ms initial delay, 95ms repeat interval).
 * Used for Undo / Redo in Top Bar and Single-Touch Companion.
 */
@Composable
fun HoldRepeatIconButton(
    enabled: Boolean,
    onStep: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val latestStep by rememberUpdatedState(onStep)
    val latestEnabled by rememberUpdatedState(enabled)
    val scope = rememberCoroutineScope()
    var pressed by remember { mutableStateOf(false) }

    Box(
        modifier = modifier
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    if (!latestEnabled) {
                        waitForUpOrCancellation()
                        return@awaitEachGesture
                    }
                    pressed = true
                    latestStep()
                    val repeatJob = scope.launch {
                        delay(340L)
                        while (latestEnabled) {
                            latestStep()
                            delay(95L)
                        }
                    }
                    waitForUpOrCancellation()
                    repeatJob.cancel()
                    pressed = false
                }
            },
        contentAlignment = Alignment.Center,
        content = content,
    )
}

/**
 * Pullable minimal top-center pill shown when the Top Bar head is retracted.
 * Unified single-gesture handler: pull downward smoothly OR tap to expand with zero gesture conflict.
 */
@Composable
fun CollapsedTopBarPill(
    palette: StudioPalette,
    onExpand: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current.density
    val latestOnExpand by rememberUpdatedState(onExpand)
    var rawPullPx by remember { mutableFloatStateOf(0f) }
    var isDragging by remember { mutableStateOf(false) }
    val animatedOffsetPx by animateFloatAsState(
        targetValue = rawPullPx,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = if (isDragging) Spring.StiffnessHigh else Spring.StiffnessMediumLow,
        ),
        label = "collapsedTopBarPull",
    )
    val pullFraction = (animatedOffsetPx / (36f * density)).coerceIn(0f, 1f)

    Box(
        modifier = modifier
            .displayCutoutPadding()
            .statusBarsPadding()
            .padding(top = 6.dp)
            .graphicsLayer {
                translationY = animatedOffsetPx
            }
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    isDragging = true
                    rawPullPx = 0f
                    val startY = down.position.y
                    var moved = false
                    var latestY = startY
                    while (true) {
                        val ev = awaitPointerEvent()
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ch.pressed) {
                            ch.consume()
                            break
                        }
                        val dy = ch.position.y - startY
                        latestY = ch.position.y
                        if (abs(dy) > 6f * density) moved = true
                        rawPullPx = if (dy >= 0f) {
                            (dy * 0.85f).coerceAtMost(48f * density)
                        } else {
                            (dy * 0.25f).coerceAtLeast(-6f * density)
                        }
                        ch.consume()
                    }
                    val totalDy = latestY - startY
                    isDragging = false
                    rawPullPx = 0f
                    if (!moved || totalDy >= 16f * density) {
                        latestOnExpand()
                    }
                }
            }
            .sizeIn(minWidth = 84.dp, minHeight = 36.dp)
            .padding(horizontal = 24.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .width((44f + pullFraction * 16f).dp)
                .height(6.dp)
                .shadow(4.dp, CircleShape)
                .clip(CircleShape)
                .background(if (palette.isDark) Color(0xE8F5F6F8) else Color(0xDE141418))
                .border(1.dp, if (palette.isDark) Color(0x44000000) else Color(0xCCFFFFFF), CircleShape),
        )
    }
}

/**
 * Compact top-center grip handle nested cleanly beneath the expanded Top Bar head.
 * Unified single-gesture handler: drag upward to glide & retract OR tap cleanly to tuck away.
 */
@Composable
fun TopBarRetractHandle(
    palette: StudioPalette,
    onRetract: () -> Unit,
    onDragOffsetChange: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current.density
    val latestOnRetract by rememberUpdatedState(onRetract)
    val latestOnDragOffsetChange by rememberUpdatedState(onDragOffsetChange)
    var rawDragPx by remember { mutableFloatStateOf(0f) }
    val pullProgress = (-rawDragPx / (48f * density)).coerceIn(0f, 1f)

    Box(
        modifier = modifier
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    rawDragPx = 0f
                    latestOnDragOffsetChange(0f)
                    val startY = down.position.y
                    var moved = false
                    var latestY = startY
                    while (true) {
                        val ev = awaitPointerEvent()
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!ch.pressed) {
                            ch.consume()
                            break
                        }
                        val dy = ch.position.y - startY
                        latestY = ch.position.y
                        if (abs(dy) > 6f * density) moved = true
                        rawDragPx = if (dy <= 0f) {
                            dy.coerceAtLeast(-68f * density)
                        } else {
                            (dy * 0.22f).coerceAtMost(12f * density)
                        }
                        latestOnDragOffsetChange(rawDragPx)
                        ch.consume()
                    }
                    val totalDy = latestY - startY
                    rawDragPx = 0f
                    latestOnDragOffsetChange(0f)
                    if (!moved || totalDy <= -18f * density) {
                        latestOnRetract()
                    }
                }
            }
            .sizeIn(minWidth = 76.dp, minHeight = 28.dp)
            .padding(horizontal = 22.dp, vertical = 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .width((36f + pullProgress * 14f).dp)
                .height(4.5.dp)
                .clip(CircleShape)
                .background(
                    if (palette.isDark) Color(0xAAF5F6F8) else Color(0x88141418),
                )
                .border(
                    0.8.dp,
                    if (palette.isDark) Color(0x33000000) else Color(0xCCFFFFFF),
                    CircleShape,
                ),
        )
    }
}

/**
 * Crisp Eye / Eye-Off icon for the Hide UI (Fullscreen) toggle in the top bar.
 */
@Composable
fun EyeHideGlyph(
    color: Color,
    hidden: Boolean = false,
    modifier: Modifier = Modifier.size(20.dp),
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val sw = (w * 0.095f).coerceAtLeast(1.6f)
        val eyePath = Path().apply {
            moveTo(w * 0.10f, h * 0.50f)
            cubicTo(w * 0.28f, h * 0.20f, w * 0.72f, h * 0.20f, w * 0.90f, h * 0.50f)
            cubicTo(w * 0.72f, h * 0.80f, w * 0.28f, h * 0.80f, w * 0.10f, h * 0.50f)
            close()
        }
        drawPath(
            path = eyePath,
            color = color,
            style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
        drawCircle(
            color = color,
            radius = w * 0.14f,
            center = Offset(w * 0.50f, h * 0.50f),
            style = Stroke(width = sw),
        )
        if (!hidden) {
            // Slash indicating "Tap to hide UI"
            drawLine(
                color = color,
                start = Offset(w * 0.18f, h * 0.82f),
                end = Offset(w * 0.82f, h * 0.18f),
                strokeWidth = sw,
                cap = StrokeCap.Round,
            )
        }
    }
}

/**
 * Center Floating ••• Dropdown Card (308dp frosted studio menu matching web TopFloatingMenu).
 * Primary 4-tile grid (Guides / Export / Paste / Settings) + Inline Quick Export + Studio Tools drawer.
 */
@Composable
fun TopCenterDropdownCard(
    state: StudioUiState,
    palette: StudioPalette,
    onOpenGuides: () -> Unit,
    onQuickExport: (ExportFormat, Boolean, Boolean) -> Unit, // format, share, transparent
    onPaste: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenModal: (ActiveModal) -> Unit,
    onSelectToolMode: (ToolMode) -> Unit,
    onTogglePrecisionDrafting: () -> Unit,
    onOpenInteractiveText: () -> Unit,
    onToggleVideoWindow: () -> Unit,
    onTogglePoseTimer: () -> Unit,
    onCollapseTopBar: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var showQuickExport by remember { mutableStateOf(false) }
    var showStudioDrawer by remember { mutableStateOf(false) }

    val guidesActive = state.snapshot.symmetryMode != NativeEngineBridge.SYMMETRY_OFF ||
        state.perspectiveMode != NativeEngineBridge.PERSPECTIVE_OFF ||
        state.showRulers ||
        state.proportionGrid != ProportionGridMode.OFF ||
        state.precisionDrafting.mode != PrecisionDraftingMode.OFF

    Column(
        modifier = modifier
            .fillMaxWidth(0.86f)
            .widthIn(max = 342.dp)
            .shadow(22.dp, RoundedCornerShape(22.dp))
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Primary 4-Tile Grid Row: Guides · Export · Paste · Settings (matches 121638)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TopMenuTile(
                label = "Guides",
                active = guidesActive,
                darkActive = false,
                enabled = true,
                palette = palette,
                modifier = Modifier.weight(1f),
                onClick = {
                    onDismiss()
                    onOpenGuides()
                },
            ) { c -> CompassGlyph(c, Modifier.size(19.dp)) }

            TopMenuTile(
                label = "Export",
                active = showQuickExport,
                darkActive = true,
                enabled = true,
                palette = palette,
                modifier = Modifier.weight(1f),
                onClick = { showQuickExport = !showQuickExport },
            ) { c -> DownloadGlyph(c, Modifier.size(19.dp)) }

            TopMenuTile(
                label = "Paste",
                active = false,
                darkActive = false,
                enabled = state.hasClipboard,
                palette = palette,
                modifier = Modifier.weight(1f),
                onClick = {
                    if (state.hasClipboard) {
                        onPaste()
                        onDismiss()
                    }
                },
            ) { c -> ClipboardGlyph(c, Modifier.size(19.dp)) }

            TopMenuTile(
                label = "Settings",
                active = false,
                darkActive = false,
                enabled = true,
                palette = palette,
                modifier = Modifier.weight(1f),
                onClick = {
                    onDismiss()
                    onOpenSettings()
                },
            ) { c -> SettingsGearGlyph(c, Modifier.size(19.dp)) }
        }

        // Inline Quick Export Strip matching 121638: [↓ PNG] [⊞ Clear] [↓ JPG]
        AnimatedVisibility(
            visible = showQuickExport,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(0.8.dp)
                        .background(palette.border.copy(alpha = 0.65f)),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    QuickExportPill(
                        label = "PNG",
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        icon = { DownloadGlyph(palette.accent, Modifier.size(13.dp)) },
                    ) {
                        onQuickExport(ExportFormat.PNG, false, false); onDismiss()
                    }
                    QuickExportPill(
                        label = "Clear",
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        icon = {
                            Box(
                                modifier = Modifier
                                    .size(13.dp)
                                    .clip(RoundedCornerShape(3.dp))
                                    .border(1.dp, palette.border, RoundedCornerShape(3.dp)),
                            ) {
                                CheckerboardSwatchCanvas(modifier = Modifier.fillMaxSize(), cellDp = 4f)
                            }
                        },
                    ) {
                        onQuickExport(ExportFormat.PNG, false, true); onDismiss()
                    }
                    QuickExportPill(
                        label = "JPG",
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        icon = { DownloadGlyph(palette.textPrimary, Modifier.size(13.dp)) },
                    ) {
                        onQuickExport(ExportFormat.JPEG, false, false); onDismiss()
                    }
                    QuickExportPill(
                        label = "PSD",
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        icon = { DownloadGlyph(palette.textPrimary, Modifier.size(13.dp)) },
                    ) {
                        onQuickExport(ExportFormat.PSD, false, false); onDismiss()
                    }
                }
            }
        }

        // Subtle Hairline Divider
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(0.8.dp)
                .background(palette.border.copy(alpha = 0.65f)),
        )

        // Collapsible Studio Tools Section Header (matches 121638)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .clickable { showStudioDrawer = !showStudioDrawer }
                .padding(horizontal = 4.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SparkleMiniGlyph(palette.accent, Modifier.size(17.dp))
                Text(
                    "Studio Tools",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    color = palette.textPrimary,
                )
                if (state.collabRoom.session.isActive) {
                    val isReconnecting = state.collabRoom.session.isReconnecting
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (isReconnecting) Color(0x22F59E0B) else Color(0x2210B981))
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                    ) {
                        Text(
                            text = if (isReconnecting) "SYNC" else "LIVE",
                            fontSize = 8.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isReconnecting) Color(0xFFF59E0B) else Color(0xFF10B981),
                        )
                    }
                }
            }
            ChevronUpDownGlyph(up = showStudioDrawer, color = palette.textSecondary, modifier = Modifier.size(14.dp))
        }

        // 2-Column Icon + Label Studio Tools Grid
        AnimatedVisibility(
            visible = showStudioDrawer,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioToolGridBtn("S-Pen & Stylus", "stylus", false, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenModal(ActiveModal.SPEN_CURVE)
                    }
                    StudioToolGridBtn("Touch Gestures", "hand", false, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenSettings()
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioToolGridBtn("Draw Together", "users", state.collabRoom.session.isActive, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenModal(ActiveModal.COLLAB_ROOM)
                    }
                    StudioToolGridBtn("Share Artwork", "share", false, palette, Modifier.weight(1f)) {
                        onQuickExport(ExportFormat.PNG, true, false); onDismiss()
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioToolGridBtn("Cloud Sync", "cloud", state.cloudSync.signedInEmail != null, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenModal(ActiveModal.CLOUD_SYNC)
                    }
                    StudioToolGridBtn("Help & Gestures", "help", false, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenModal(ActiveModal.HELP_GUIDE)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioToolGridBtn("Send Feedback", "feedback", false, palette, Modifier.weight(1f)) {
                        onDismiss(); onOpenModal(ActiveModal.FEEDBACK)
                    }
                    StudioToolGridBtn("Hide Top Bar", "eye", false, palette, Modifier.weight(1f)) {
                        onDismiss(); onCollapseTopBar()
                    }
                }
                if (state.availableUpdate != null) {
                    StudioToolGridBtn("Update Available", "update", true, palette, Modifier.fillMaxWidth()) {
                        onDismiss(); onOpenModal(ActiveModal.UPDATE)
                    }
                }
            }
        }
    }
}

@Composable
private fun TopMenuTile(
    label: String,
    active: Boolean,
    darkActive: Boolean = false,
    enabled: Boolean,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
) {
    val activeBg = if (darkActive) {
        if (palette.isDark) Color(0xFFF5F6F8) else Color(0xFF141418)
    } else {
        palette.accent
    }
    val activeFg = if (darkActive && palette.isDark) Color(0xFF141418) else Color.White
    val inactiveBg = if (palette.isDark) palette.surfaceMuted else Color(0xFFF9FAFB)
    Column(
        modifier = modifier
            .alpha(if (enabled) 1f else 0.45f)
            .clip(RoundedCornerShape(14.dp))
            .background(if (active) activeBg else inactiveBg)
            .border(1.dp, if (active) activeBg else palette.border, RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        icon(if (active) activeFg else palette.textPrimary)
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = if (active) activeFg else palette.textPrimary,
            maxLines = 1,
        )
    }
}

@Composable
private fun QuickExportPill(
    label: String,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    icon: (@Composable () -> Unit)? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(if (palette.isDark) palette.surfaceMuted else Color(0xFFF9FAFB))
            .border(1.dp, palette.border, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 9.dp, horizontal = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        icon?.invoke()
        Text(
            label,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Medium,
            color = palette.textPrimary,
            maxLines = 1,
        )
    }
}

@Composable
private fun StudioToolGridBtn(
    label: String,
    iconKind: String,
    active: Boolean,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(if (active) palette.accentSoft else palette.surfaceMuted)
            .border(
                1.dp,
                if (active) palette.accent.copy(alpha = 0.45f) else palette.border.copy(alpha = 0.85f),
                RoundedCornerShape(14.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        StudioToolMenuIcon(
            kind = iconKind,
            color = if (active) palette.accent else palette.textPrimary.copy(alpha = 0.86f),
        )
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = if (active) palette.accent else palette.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun StudioToolMenuIcon(kind: String, color: Color) {
    Canvas(modifier = Modifier.size(16.dp)) {
        val sw = Stroke(1.45.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        when (kind) {
            "stylus" -> {
                val nib = Path().apply {
                    moveTo(w * 0.16f, h * 0.16f)
                    lineTo(w * 0.78f, h * 0.36f)
                    lineTo(w * 0.86f, h * 0.68f)
                    lineTo(w * 0.68f, h * 0.86f)
                    lineTo(w * 0.36f, h * 0.78f)
                    close()
                }
                drawPath(nib, color, style = sw)
                drawLine(color, Offset(w * 0.16f, h * 0.16f), Offset(w * 0.48f, h * 0.48f), 1.3.dp.toPx(), StrokeCap.Round)
            }
            "hand" -> {
                drawRoundRect(color, Offset(w * 0.22f, h * 0.42f), Size(w * 0.56f, h * 0.44f), CornerRadius(3.5.dp.toPx()), style = sw)
                drawLine(color, Offset(w * 0.34f, h * 0.42f), Offset(w * 0.34f, h * 0.18f), 1.4.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.50f, h * 0.42f), Offset(w * 0.50f, h * 0.14f), 1.4.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.66f, h * 0.42f), Offset(w * 0.66f, h * 0.20f), 1.4.dp.toPx(), StrokeCap.Round)
            }
            "users" -> {
                drawCircle(color, w * 0.16f, Offset(w * 0.38f, h * 0.32f), style = sw)
                drawArc(color, 195f, 150f, false, Offset(w * 0.12f, h * 0.56f), Size(w * 0.52f, h * 0.36f), style = sw)
                drawCircle(color, w * 0.13f, Offset(w * 0.72f, h * 0.36f), style = sw)
                drawArc(color, 210f, 120f, false, Offset(w * 0.52f, h * 0.60f), Size(w * 0.38f, h * 0.32f), style = sw)
            }
            "share" -> {
                drawCircle(color, w * 0.13f, Offset(w * 0.24f, h * 0.50f), style = sw)
                drawCircle(color, w * 0.13f, Offset(w * 0.76f, h * 0.22f), style = sw)
                drawCircle(color, w * 0.13f, Offset(w * 0.76f, h * 0.78f), style = sw)
                drawLine(color, Offset(w * 0.36f, h * 0.44f), Offset(w * 0.64f, h * 0.28f), 1.35.dp.toPx())
                drawLine(color, Offset(w * 0.36f, h * 0.56f), Offset(w * 0.64f, h * 0.72f), 1.35.dp.toPx())
            }
            "cloud" -> {
                val p = Path().apply {
                    moveTo(w * 0.26f, h * 0.74f)
                    lineTo(w * 0.74f, h * 0.74f)
                    cubicTo(w * 0.92f, h * 0.74f, w * 0.92f, h * 0.46f, w * 0.72f, h * 0.44f)
                    cubicTo(w * 0.68f, h * 0.22f, w * 0.36f, h * 0.22f, w * 0.32f, h * 0.46f)
                    cubicTo(w * 0.12f, h * 0.48f, w * 0.12f, h * 0.74f, w * 0.26f, h * 0.74f)
                    close()
                }
                drawPath(p, color, style = sw)
            }
            "help" -> {
                drawCircle(color, w * 0.40f, center, style = sw)
                drawArc(color, 190f, 220f, false, Offset(w * 0.34f, h * 0.26f), Size(w * 0.32f, h * 0.26f), style = sw)
                drawCircle(color, 1.1.dp.toPx(), Offset(w * 0.50f, h * 0.72f))
            }
            "feedback" -> {
                val p = Path().apply {
                    moveTo(w * 0.16f, h * 0.20f)
                    lineTo(w * 0.84f, h * 0.20f)
                    lineTo(w * 0.84f, h * 0.70f)
                    lineTo(w * 0.38f, h * 0.70f)
                    lineTo(w * 0.18f, h * 0.86f)
                    close()
                }
                drawPath(p, color, style = sw)
                drawLine(color, Offset(w * 0.50f, h * 0.34f), Offset(w * 0.50f, h * 0.56f), 1.35.dp.toPx(), StrokeCap.Round)
                drawLine(color, Offset(w * 0.39f, h * 0.45f), Offset(w * 0.61f, h * 0.45f), 1.35.dp.toPx(), StrokeCap.Round)
            }
            "eye" -> {
                val eye = Path().apply {
                    moveTo(w * 0.10f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.16f, w * 0.90f, h * 0.50f)
                    quadraticBezierTo(w * 0.50f, h * 0.84f, w * 0.10f, h * 0.50f)
                }
                drawPath(eye, color, style = sw)
                drawLine(color, Offset(w * 0.18f, h * 0.82f), Offset(w * 0.82f, h * 0.18f), 1.4.dp.toPx(), StrokeCap.Round)
            }
            else -> {
                drawCircle(color, w * 0.38f, center, style = sw)
                drawCircle(color, w * 0.12f, center)
            }
        }
    }
}

/**
 * 30-Swatch Vertical Quick Pop Color Column anchored directly above the bottom-left Color Swatch.
 */
@Composable
fun QuickPopColorColumn(
    activeColorArgb: Int,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onOpenFullPicker: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .width(44.dp)
            .heightIn(max = 264.dp)
            .shadow(14.dp, RoundedCornerShape(22.dp))
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(vertical = 7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Column(
            modifier = Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            QUICK_POP_COLORS.forEach { argb ->
                val selected = (argb and 0x00FFFFFF) == (activeColorArgb and 0x00FFFFFF)
                Box(
                    modifier = Modifier
                        .size(if (selected) 30.dp else 26.dp)
                        .shadow(if (selected) 4.dp else 1.dp, CircleShape)
                        .clip(CircleShape)
                        .background(Color(argb))
                        .border(
                            width = if (selected) 2.5.dp else 1.dp,
                            color = if (selected) palette.accent else Color(0x33000000),
                            shape = CircleShape,
                        )
                        .clickable { onPickColor(argb) },
                )
            }
        }
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onOpenFullPicker),
            contentAlignment = Alignment.Center,
        ) {
            PlusGlyph(palette.textPrimary, Modifier.size(13.dp))
        }
    }
}

/**
 * Hold-to-open 5-Step Painter Value & Temperature Ramp (Deep / Shade / Base / Light / Peak).
 */
@Composable
fun PainterValueRampBar(
    baseColorArgb: Int,
    palette: StudioPalette,
    onPickColor: (Int) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    showFingerBlend: Boolean = false,
    fingerBlends: Boolean = true,
    onToggleFingerBlends: () -> Unit = {},
) {
    val ramp = remember(baseColorArgb) { buildPainterValueRamp(baseColorArgb) }
    Row(
        modifier = modifier
            .shadow(16.dp, RoundedCornerShape(20.dp))
            .clip(RoundedCornerShape(20.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(20.dp))
            .padding(horizontal = 10.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ramp.forEach { (label, argb) ->
            val isBase = label == "Base"
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp),
                modifier = Modifier.clickable {
                    onPickColor(argb)
                    onDismiss()
                },
            ) {
                Box(
                    modifier = Modifier
                        .size(if (isBase) 32.dp else 28.dp)
                        .shadow(3.dp, CircleShape)
                        .clip(CircleShape)
                        .background(Color(argb))
                        .border(
                            if (isBase) 2.2.dp else 1.2.dp,
                            if (isBase) palette.accent else Color.White,
                            CircleShape,
                        ),
                )
                Text(
                    label,
                    fontSize = 8.sp,
                    fontWeight = if (isBase) FontWeight.Bold else FontWeight.Medium,
                    color = if (isBase) palette.accent else palette.textSecondary,
                )
            }
        }
        if (showFingerBlend) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (fingerBlends) palette.accentSoft else palette.surfaceMuted)
                    .clickable(onClick = onToggleFingerBlends)
                    .padding(horizontal = 7.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                BlendMiniGlyph(if (fingerBlends) palette.accent else palette.textSecondary, Modifier.size(12.dp))
                Text(
                    if (fingerBlends) "Blend" else "Draw",
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (fingerBlends) palette.accent else palette.textSecondary,
                )
            }
        }
        Box(
            modifier = Modifier
                .size(24.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onDismiss),
            contentAlignment = Alignment.Center,
        ) {
            CloseGlyph(palette.textSecondary, Modifier.size(11.dp))
        }
    }
}

/**
 * Inline Wet Paint & Stylus Status Pills shown right above the Bottom Pill Dock when using wet media.
 * Context-gated to watercolor/fluid activity and collapsible into a minimal chip so it never blocks canvas work.
 */
@Composable
fun WetPaintStatusRow(
    isWetBrush: Boolean,
    paperWet: Boolean,
    fingerBlends: Boolean,
    palette: StudioPalette,
    onDryPaint: () -> Unit,
    onToggleWetPaper: () -> Unit,
    onToggleFingerBlends: () -> Unit,
    modifier: Modifier = Modifier,
    watercolorFlowActive: Boolean = false,
    watercolorFlowPaused: Boolean = false,
    isClearWaterActive: Boolean = false,
    onToggleFlowPaused: () -> Unit = {},
    onSelectClearWater: () -> Unit = {},
    isWatercolorContext: Boolean = isWetBrush,
    collapsed: Boolean = false,
    onToggleCollapsed: () -> Unit = {},
) {
    val showFluid = isWatercolorContext || paperWet || watercolorFlowActive
    if (!showFluid && !isWetBrush) return

    if (collapsed) {
        Row(
            modifier = modifier
                .shadow(6.dp, RoundedCornerShape(14.dp))
                .clip(RoundedCornerShape(14.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .clickable(onClick = onToggleCollapsed)
                .padding(horizontal = 9.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (watercolorFlowActive || paperWet) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .clip(CircleShape)
                        .background(if (watercolorFlowPaused) Color(0xFFF59E0B) else Color(0xFF0EA5E9)),
                )
            }
            DropletGlyph(if (paperWet || isClearWaterActive) Color(0xFF0EA5E9) else palette.textSecondary, Modifier.size(11.dp))
            Text(
                if (showFluid) "H2O" else if (fingerBlends) "Blend" else "Wet",
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
            )
            ChevronGlyph(direction = "up", color = palette.textSecondary, modifier = Modifier.size(10.dp))
        }
        return
    }

    Row(
        modifier = modifier
            .shadow(8.dp, RoundedCornerShape(16.dp))
            .clip(RoundedCornerShape(16.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 8.dp, vertical = 5.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showFluid) {
            if (watercolorFlowActive || paperWet) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (watercolorFlowPaused) Color(0xFFF59E0B) else Color(0xFF0EA5E9)),
                )
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (paperWet) Color(0x240EA5E9) else palette.surfaceMuted)
                    .clickable(onClick = onToggleWetPaper)
                    .padding(horizontal = 8.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                DropletGlyph(if (paperWet) Color(0xFF0EA5E9) else palette.textSecondary, Modifier.size(12.dp))
                Text(
                    if (paperWet) "Wet" else "Wet Paper",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (paperWet) Color(0xFF0EA5E9) else palette.textPrimary,
                )
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (isClearWaterActive) Color(0x2A0EA5E9) else palette.surfaceMuted)
                    .clickable(onClick = onSelectClearWater)
                    .padding(horizontal = 8.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                DropletGlyph(if (isClearWaterActive) Color(0xFF0EA5E9) else palette.textSecondary, Modifier.size(11.dp))
                Text(
                    "H2O",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (isClearWaterActive) Color(0xFF0EA5E9) else palette.textPrimary,
                )
            }
            if (paperWet || watercolorFlowActive) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (watercolorFlowPaused) Color(0x24F59E0B) else palette.surfaceMuted)
                        .clickable(onClick = onToggleFlowPaused)
                        .padding(horizontal = 8.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        if (watercolorFlowPaused) "Resume" else "Pause",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (watercolorFlowPaused) Color(0xFFD97706) else palette.textPrimary,
                    )
                }
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .clickable(onClick = onDryPaint)
                    .padding(horizontal = 8.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                WindDryGlyph(palette.accent, Modifier.size(12.dp))
                Text("Dry", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
            }
        }
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .background(if (fingerBlends) palette.accentSoft else palette.surfaceMuted)
                .clickable(onClick = onToggleFingerBlends)
                .padding(horizontal = 8.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            BlendMiniGlyph(if (fingerBlends) palette.accent else palette.textSecondary, Modifier.size(12.dp))
            Text(
                if (fingerBlends) "Blend" else "Draw",
                fontSize = 10.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (fingerBlends) palette.accent else palette.textSecondary,
            )
        }
        Box(
            modifier = Modifier
                .size(22.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onToggleCollapsed),
            contentAlignment = Alignment.Center,
        ) {
            ChevronGlyph(direction = "down", color = palette.textSecondary, modifier = Modifier.size(10.dp))
        }
    }
}

// ============================================================================
// Crisp Drawn Vector Icon Kit (Zero Material Icons Dependency, 1.75dp Stroke)
// ============================================================================

@Composable
fun CompassGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawCircle(color, radius = min(w, h) * 0.42f, style = sw)
        val needle = Path().apply {
            moveTo(w * 0.68f, h * 0.32f)
            lineTo(w * 0.56f, h * 0.56f)
            lineTo(w * 0.32f, h * 0.68f)
            lineTo(w * 0.44f, h * 0.44f)
            close()
        }
        drawPath(needle, color, style = sw)
    }
}

@Composable
fun DownloadGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.75.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(color, Offset(w * 0.5f, h * 0.16f), Offset(w * 0.5f, h * 0.66f), strokeWidth = sw.width, cap = StrokeCap.Round)
        val arrow = Path().apply {
            moveTo(w * 0.30f, h * 0.48f); lineTo(w * 0.50f, h * 0.68f); lineTo(w * 0.70f, h * 0.48f)
        }
        drawPath(arrow, color, style = sw)
        val tray = Path().apply {
            moveTo(w * 0.18f, h * 0.66f); lineTo(w * 0.18f, h * 0.84f); lineTo(w * 0.82f, h * 0.84f); lineTo(w * 0.82f, h * 0.66f)
        }
        drawPath(tray, color, style = sw)
    }
}

@Composable
fun ClipboardGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(color, Offset(w * 0.22f, h * 0.22f), Size(w * 0.56f, h * 0.66f), CornerRadius(2.5.dp.toPx()), style = sw)
        drawRoundRect(color, Offset(w * 0.36f, h * 0.12f), Size(w * 0.28f, h * 0.16f), CornerRadius(1.5.dp.toPx()), style = sw)
    }
}

@Composable
fun SettingsGearGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val cx = size.width / 2f; val cy = size.height / 2f
        val rOuter = min(size.width, size.height) * 0.36f
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(color, radius = rOuter * 0.48f, center = Offset(cx, cy), style = sw)
        drawCircle(color, radius = rOuter * 0.86f, center = Offset(cx, cy), style = sw)
        for (i in 0 until 8) {
            val a = i * (PI.toFloat() / 4f)
            drawLine(
                color,
                Offset(cx + cos(a) * rOuter * 0.88f, cy + sin(a) * rOuter * 0.88f),
                Offset(cx + cos(a) * rOuter * 1.18f, cy + sin(a) * rOuter * 1.18f),
                strokeWidth = 1.9.dp.toPx(),
                cap = StrokeCap.Round,
            )
        }
    }
}

@Composable
fun SlidersGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = 1.7.dp.toPx()
        val ys = listOf(0.26f, 0.52f, 0.78f)
        val xs = listOf(0.34f, 0.68f, 0.44f)
        ys.forEachIndexed { idx, yf ->
            val y = h * yf
            drawLine(color, Offset(w * 0.14f, y), Offset(w * 0.86f, y), strokeWidth = sw, cap = StrokeCap.Round)
            drawCircle(color, radius = 2.6.dp.toPx(), center = Offset(w * xs[idx], y))
        }
    }
}

@Composable
fun BrushNibGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.78f, h * 0.16f)
            lineTo(w * 0.40f, h * 0.54f)
            lineTo(w * 0.48f, h * 0.62f)
            lineTo(w * 0.86f, h * 0.24f)
            close()
        }
        drawPath(p, color, style = sw)
        val tip = Path().apply {
            moveTo(w * 0.38f, h * 0.56f)
            cubicTo(w * 0.22f, h * 0.60f, w * 0.20f, h * 0.76f, w * 0.14f, h * 0.84f)
            cubicTo(w * 0.30f, h * 0.86f, w * 0.44f, h * 0.76f, w * 0.46f, h * 0.64f)
            close()
        }
        drawPath(tip, color, style = sw)
    }
}

@Composable
fun PenToolGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val nib = Path().apply {
            moveTo(w * 0.50f, h * 0.14f)
            lineTo(w * 0.80f, h * 0.54f)
            lineTo(w * 0.64f, h * 0.84f)
            lineTo(w * 0.36f, h * 0.84f)
            lineTo(w * 0.20f, h * 0.54f)
            close()
        }
        drawPath(nib, color, style = sw)
        drawLine(color, Offset(w * 0.50f, h * 0.14f), Offset(w * 0.50f, h * 0.50f), strokeWidth = 1.5.dp.toPx())
        drawCircle(color, radius = 2.dp.toPx(), center = Offset(w * 0.50f, h * 0.54f))
    }
}

@Composable
fun TypeGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = 1.8.dp.toPx()
        drawLine(color, Offset(w * 0.20f, h * 0.22f), Offset(w * 0.80f, h * 0.22f), strokeWidth = sw, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.50f, h * 0.22f), Offset(w * 0.50f, h * 0.80f), strokeWidth = sw, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.36f, h * 0.80f), Offset(w * 0.64f, h * 0.80f), strokeWidth = sw, cap = StrokeCap.Round)
    }
}

@Composable
fun MoveCrossGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = 1.7.dp.toPx()
        drawLine(color, Offset(w * 0.50f, h * 0.16f), Offset(w * 0.50f, h * 0.84f), strokeWidth = sw, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.16f, h * 0.50f), Offset(w * 0.84f, h * 0.50f), strokeWidth = sw, cap = StrokeCap.Round)
        val arrows = Path().apply {
            moveTo(w * 0.40f, h * 0.26f); lineTo(w * 0.50f, h * 0.16f); lineTo(w * 0.60f, h * 0.26f)
            moveTo(w * 0.40f, h * 0.74f); lineTo(w * 0.50f, h * 0.84f); lineTo(w * 0.60f, h * 0.74f)
            moveTo(w * 0.26f, h * 0.40f); lineTo(w * 0.16f, h * 0.50f); lineTo(w * 0.26f, h * 0.60f)
            moveTo(w * 0.74f, h * 0.40f); lineTo(w * 0.84f, h * 0.50f); lineTo(w * 0.74f, h * 0.60f)
        }
        drawPath(arrows, color, style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun SymmetryGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(color, Offset(w * 0.50f, h * 0.12f), Offset(w * 0.50f, h * 0.88f), strokeWidth = 1.6.dp.toPx(), cap = StrokeCap.Round)
        val left = Path().apply { moveTo(w * 0.36f, h * 0.26f); lineTo(w * 0.14f, h * 0.74f); lineTo(w * 0.36f, h * 0.74f); close() }
        val right = Path().apply { moveTo(w * 0.64f, h * 0.26f); lineTo(w * 0.86f, h * 0.74f); lineTo(w * 0.64f, h * 0.74f); close() }
        drawPath(left, color, style = sw)
        drawPath(right, color, style = sw)
    }
}

@Composable
fun UsersGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawCircle(color, radius = w * 0.14f, center = Offset(w * 0.38f, h * 0.34f), style = sw)
        val body1 = Path().apply {
            moveTo(w * 0.14f, h * 0.82f)
            cubicTo(w * 0.14f, h * 0.58f, w * 0.62f, h * 0.58f, w * 0.62f, h * 0.82f)
        }
        drawPath(body1, color, style = sw)
        drawCircle(color, radius = w * 0.11f, center = Offset(w * 0.70f, h * 0.38f), style = sw)
        val body2 = Path().apply {
            moveTo(w * 0.66f, h * 0.60f)
            cubicTo(w * 0.80f, h * 0.60f, w * 0.88f, h * 0.68f, w * 0.88f, h * 0.82f)
        }
        drawPath(body2, color, style = sw)
    }
}

@Composable
fun MaximizeGlyph(color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.75.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.18f, h * 0.38f); lineTo(w * 0.18f, h * 0.18f); lineTo(w * 0.38f, h * 0.18f)
            moveTo(w * 0.62f, h * 0.18f); lineTo(w * 0.82f, h * 0.18f); lineTo(w * 0.82f, h * 0.38f)
            moveTo(w * 0.82f, h * 0.62f); lineTo(w * 0.82f, h * 0.82f); lineTo(w * 0.62f, h * 0.82f)
            moveTo(w * 0.38f, h * 0.82f); lineTo(w * 0.18f, h * 0.82f); lineTo(w * 0.18f, h * 0.62f)
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
fun StarGlyph(filled: Boolean, color: Color, modifier: Modifier = Modifier.size(15.dp)) {
    Canvas(modifier = modifier) {
        val cx = size.width / 2f; val cy = size.height / 2f
        val rOut = min(size.width, size.height) * 0.44f
        val rIn = rOut * 0.44f
        val p = Path()
        for (i in 0 until 10) {
            val a = -PI.toFloat() / 2f + i * (PI.toFloat() / 5f)
            val r = if (i % 2 == 0) rOut else rIn
            val x = cx + cos(a) * r
            val y = cy + sin(a) * r
            if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
        }
        p.close()
        if (filled) drawPath(p, color)
        drawPath(p, color, style = Stroke(width = 1.4.dp.toPx(), join = StrokeJoin.Round))
    }
}

@Composable
fun ClockGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val cx = size.width / 2f; val cy = size.height / 2f
        val r = min(size.width, size.height) * 0.42f
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(color, r, Offset(cx, cy), style = sw)
        drawLine(color, Offset(cx, cy), Offset(cx, cy - r * 0.56f), strokeWidth = sw.width, cap = StrokeCap.Round)
        drawLine(color, Offset(cx, cy), Offset(cx + r * 0.45f, cy + r * 0.22f), strokeWidth = sw.width, cap = StrokeCap.Round)
    }
}

@Composable
fun RepeatSwapGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.22f, h * 0.34f); lineTo(w * 0.76f, h * 0.34f)
            moveTo(w * 0.62f, h * 0.20f); lineTo(w * 0.78f, h * 0.34f); lineTo(w * 0.62f, h * 0.48f)
            moveTo(w * 0.78f, h * 0.66f); lineTo(w * 0.24f, h * 0.66f)
            moveTo(w * 0.38f, h * 0.52f); lineTo(w * 0.22f, h * 0.66f); lineTo(w * 0.38f, h * 0.80f)
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
fun PlayGlyph(color: Color, modifier: Modifier = Modifier.size(15.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.28f, h * 0.18f); lineTo(w * 0.82f, h * 0.50f); lineTo(w * 0.28f, h * 0.82f); close()
        }
        drawPath(p, color)
    }
}

@Composable
fun PauseGlyph(color: Color, modifier: Modifier = Modifier.size(15.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        drawRoundRect(color, Offset(w * 0.24f, h * 0.20f), Size(w * 0.18f, h * 0.60f), CornerRadius(1.5.dp.toPx()))
        drawRoundRect(color, Offset(w * 0.58f, h * 0.20f), Size(w * 0.18f, h * 0.60f), CornerRadius(1.5.dp.toPx()))
    }
}

@Composable
fun PlusGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = 1.8.dp.toPx()
        drawLine(color, Offset(w * 0.5f, h * 0.18f), Offset(w * 0.5f, h * 0.82f), strokeWidth = sw, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.18f, h * 0.5f), Offset(w * 0.82f, h * 0.5f), strokeWidth = sw, cap = StrokeCap.Round)
    }
}

@Composable
fun CopyGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(color, Offset(w * 0.34f, h * 0.34f), Size(w * 0.50f, h * 0.50f), CornerRadius(2.dp.toPx()), style = sw)
        val back = Path().apply {
            moveTo(w * 0.28f, h * 0.66f); lineTo(w * 0.16f, h * 0.66f); lineTo(w * 0.16f, h * 0.16f); lineTo(w * 0.66f, h * 0.16f); lineTo(w * 0.66f, h * 0.28f)
        }
        drawPath(back, color, style = sw)
    }
}

@Composable
fun TrashGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(color, Offset(w * 0.18f, h * 0.26f), Offset(w * 0.82f, h * 0.26f), strokeWidth = sw.width, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.38f, h * 0.16f), Offset(w * 0.62f, h * 0.16f), strokeWidth = sw.width, cap = StrokeCap.Round)
        val bin = Path().apply {
            moveTo(w * 0.26f, h * 0.28f); lineTo(w * 0.32f, h * 0.84f); lineTo(w * 0.68f, h * 0.84f); lineTo(w * 0.74f, h * 0.28f)
        }
        drawPath(bin, color, style = sw)
    }
}

@Composable
fun ZoomGlyph(zoomIn: Boolean, color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round)
        val cx = w * 0.44f; val cy = h * 0.44f; val r = w * 0.28f
        drawCircle(color, r, Offset(cx, cy), style = sw)
        drawLine(color, Offset(cx + r * 0.72f, cy + r * 0.72f), Offset(w * 0.86f, h * 0.86f), strokeWidth = 1.9.dp.toPx(), cap = StrokeCap.Round)
        drawLine(color, Offset(cx - r * 0.48f, cy), Offset(cx + r * 0.48f, cy), strokeWidth = 1.5.dp.toPx(), cap = StrokeCap.Round)
        if (zoomIn) {
            drawLine(color, Offset(cx, cy - r * 0.48f), Offset(cx, cy + r * 0.48f), strokeWidth = 1.5.dp.toPx(), cap = StrokeCap.Round)
        }
    }
}

@Composable
fun RotateStepGlyph(clockwise: Boolean, color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawArc(
            color = color,
            startAngle = if (clockwise) -40f else 220f,
            sweepAngle = if (clockwise) 280f else -280f,
            useCenter = false,
            topLeft = Offset(w * 0.18f, h * 0.18f),
            size = Size(w * 0.64f, h * 0.64f),
            style = sw,
        )
        val head = Path().apply {
            if (clockwise) {
                moveTo(w * 0.64f, h * 0.14f); lineTo(w * 0.80f, h * 0.28f); lineTo(w * 0.62f, h * 0.34f)
            } else {
                moveTo(w * 0.36f, h * 0.14f); lineTo(w * 0.20f, h * 0.28f); lineTo(w * 0.38f, h * 0.34f)
            }
        }
        drawPath(head, color, style = sw)
    }
}

@Composable
fun DropletGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.50f, h * 0.12f)
            cubicTo(w * 0.82f, h * 0.48f, w * 0.84f, h * 0.84f, w * 0.50f, h * 0.88f)
            cubicTo(w * 0.16f, h * 0.84f, w * 0.18f, h * 0.48f, w * 0.50f, h * 0.12f)
            close()
        }
        drawPath(p, color, style = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun WindDryGlyph(color: Color, modifier: Modifier = Modifier.size(15.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.14f, h * 0.36f), Offset(w * 0.72f, h * 0.36f), strokeWidth = sw.width, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.22f, h * 0.56f), Offset(w * 0.86f, h * 0.56f), strokeWidth = sw.width, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.14f, h * 0.76f), Offset(w * 0.62f, h * 0.76f), strokeWidth = sw.width, cap = StrokeCap.Round)
    }
}

@Composable
fun PencilMiniGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.18f, h * 0.82f)
            lineTo(w * 0.24f, h * 0.58f)
            lineTo(w * 0.68f, h * 0.14f)
            lineTo(w * 0.86f, h * 0.32f)
            lineTo(w * 0.42f, h * 0.76f)
            close()
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
fun FeatherGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.84f, h * 0.16f)
            cubicTo(w * 0.42f, h * 0.16f, w * 0.22f, h * 0.44f, w * 0.18f, h * 0.82f)
            cubicTo(w * 0.56f, h * 0.78f, w * 0.84f, h * 0.58f, w * 0.84f, h * 0.16f)
            close()
        }
        drawPath(p, color, style = sw)
        drawLine(color, Offset(w * 0.16f, h * 0.84f), Offset(w * 0.68f, h * 0.32f), strokeWidth = 1.4.dp.toPx(), cap = StrokeCap.Round)
    }
}

@Composable
fun EraserMiniGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.65.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            moveTo(w * 0.26f, h * 0.78f)
            lineTo(w * 0.16f, h * 0.62f)
            lineTo(w * 0.56f, h * 0.20f)
            lineTo(w * 0.84f, h * 0.46f)
            lineTo(w * 0.54f, h * 0.78f)
            close()
        }
        drawPath(p, color, style = sw)
        drawLine(color, Offset(w * 0.22f, h * 0.80f), Offset(w * 0.82f, h * 0.80f), strokeWidth = 1.6.dp.toPx(), cap = StrokeCap.Round)
    }
}

@Composable
fun BlendMiniGlyph(color: Color, modifier: Modifier = Modifier.size(16.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.6.dp.toPx())
        drawCircle(color, radius = w * 0.24f, center = Offset(w * 0.38f, h * 0.42f), style = sw)
        drawCircle(color, radius = w * 0.24f, center = Offset(w * 0.62f, h * 0.58f), style = sw)
    }
}

@Composable
fun EyeOffGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.55.dp.toPx(), cap = StrokeCap.Round)
        val arc = Path().apply {
            moveTo(w * 0.12f, h * 0.50f)
            cubicTo(w * 0.32f, h * 0.22f, w * 0.68f, h * 0.22f, w * 0.88f, h * 0.50f)
        }
        drawPath(arc, color, style = sw)
        drawLine(color, Offset(w * 0.16f, h * 0.84f), Offset(w * 0.84f, h * 0.16f), strokeWidth = sw.width, cap = StrokeCap.Round)
    }
}

@Composable
fun GripDotsGlyph(color: Color, modifier: Modifier = Modifier.size(width = 18.dp, height = 10.dp)) {
    Canvas(modifier = modifier) {
        val r = 1.3.dp.toPx()
        val xs = listOf(0.20f, 0.50f, 0.80f)
        val ys = listOf(0.30f, 0.70f)
        ys.forEach { yf -> xs.forEach { xf -> drawCircle(color, r, Offset(size.width * xf, size.height * yf)) } }
    }
}

@Composable
fun ChevronUpDownGlyph(up: Boolean, color: Color, modifier: Modifier = Modifier.size(13.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val sw = Stroke(width = 1.7.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val p = Path().apply {
            if (up) {
                moveTo(w * 0.22f, h * 0.64f); lineTo(w * 0.50f, h * 0.34f); lineTo(w * 0.78f, h * 0.64f)
            } else {
                moveTo(w * 0.22f, h * 0.36f); lineTo(w * 0.50f, h * 0.66f); lineTo(w * 0.78f, h * 0.36f)
            }
        }
        drawPath(p, color, style = sw)
    }
}

@Composable
fun SparkleMiniGlyph(color: Color, modifier: Modifier = Modifier.size(14.dp)) {
    Canvas(modifier = modifier) {
        val w = size.width; val h = size.height
        val p = Path().apply {
            moveTo(w * 0.50f, h * 0.10f)
            lineTo(w * 0.60f, h * 0.40f)
            lineTo(w * 0.90f, h * 0.50f)
            lineTo(w * 0.60f, h * 0.60f)
            lineTo(w * 0.50f, h * 0.90f)
            lineTo(w * 0.40f, h * 0.60f)
            lineTo(w * 0.10f, h * 0.50f)
            lineTo(w * 0.40f, h * 0.40f)
            close()
        }
        drawPath(p, color)
    }
}

/**
 * Draws the appropriate crisp mini vector icon for a given brush ID (used in Pencil Case & Quick Brush Strip).
 */
@Composable
fun BrushCategoryMiniIcon(
    brushId: String,
    color: Color,
    modifier: Modifier = Modifier.size(17.dp),
) {
    when {
        brushId.contains("eraser") -> EraserMiniGlyph(color, modifier)
        brushId.contains("water") || brushId.contains("wash") || brushId.contains("wet") -> DropletGlyph(color, modifier)
        brushId.contains("smudge") || brushId.contains("blend") -> BlendMiniGlyph(color, modifier)
        brushId.contains("rotring") || brushId.contains("ink") || brushId.contains("calligraphy") || brushId.contains("pen") -> FeatherGlyph(color, modifier)
        brushId.contains("pencil") || brushId.contains("charcoal") || brushId.contains("graphite") -> PencilMiniGlyph(color, modifier)
        else -> BrushNibGlyph(color, modifier)
    }
}
