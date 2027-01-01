package com.ateliertouch.studio

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sin


/**
 * Pure Native Android AudioTrack Procedural Tactile Sound Engine.
 * Synthesizes subtle crisp studio clicks, undo/redo chimes, and brush tap cues off-main-thread.
 */
object StudioAudioEngine {
    enum class Cue { TAP, UNDO, REDO, SNAP, SUCCESS }

    private val executor = Executors.newSingleThreadExecutor()

    fun play(cue: Cue, enabled: Boolean) {
        if (!enabled) return
        executor.execute {
            try {
                val sampleRate = 22050
                val durationMs = when (cue) {
                    Cue.TAP -> 24
                    Cue.SNAP -> 32
                    Cue.UNDO -> 55
                    Cue.REDO -> 55
                    Cue.SUCCESS -> 95
                }
                val numSamples = (sampleRate * durationMs) / 1000
                val pcm = ShortArray(numSamples)
                for (i in 0 until numSamples) {
                    val t = i.toDouble() / sampleRate
                    val env = exp(-t * when (cue) {
                        Cue.TAP -> 140.0
                        Cue.SNAP -> 105.0
                        Cue.UNDO, Cue.REDO -> 58.0
                        Cue.SUCCESS -> 32.0
                    })
                    val sig = when (cue) {
                        Cue.TAP -> sin(2.0 * PI * 980.0 * t) * 0.22
                        Cue.SNAP -> sin(2.0 * PI * 1420.0 * t) * 0.25
                        Cue.UNDO -> sin(2.0 * PI * (560.0 - 180.0 * (i.toDouble() / numSamples)) * t) * 0.28
                        Cue.REDO -> sin(2.0 * PI * (480.0 + 260.0 * (i.toDouble() / numSamples)) * t) * 0.28
                        Cue.SUCCESS -> (sin(2.0 * PI * 660.0 * t) + 0.7 * sin(2.0 * PI * 990.0 * t)) * 0.18
                    }
                    pcm[i] = (sig * env * Short.MAX_VALUE).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                }
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                val fmt = AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
                val track = AudioTrack.Builder()
                    .setAudioAttributes(attrs)
                    .setAudioFormat(fmt)
                    .setBufferSizeInBytes(pcm.size * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                Thread.sleep(durationMs.toLong() + 18L)
                track.stop()
                track.release()
            } catch (_: Throwable) {
                // Non-fatal if device audio focus or track is unavailable
            }
        }
    }
}

/**
 * Floating Layout, Ergonomics & Stylus Preferences Modal.
 */
@Composable
fun FloatingLayoutEditorModal(
    state: StudioUiState,
    palette: StudioPalette,
    onUpdateLayout: (LayoutConfigState) -> Unit,
    onUpdateFingerOffset: (FingerOffsetState) -> Unit,
    onUpdateBarrelAction: (SPenBarrelAction) -> Unit,
    onToggleSingleTouch: () -> Unit,
    onToggleAudio: () -> Unit,
    onTogglePageAssist: () -> Unit,
    onDismiss: () -> Unit,
) {
    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 450.dp)
                .heightIn(max = 580.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            StudioModalHeader(
                title = "Layout & Ergonomics",
                subtitle = "Adaptive form factor, S Pen barrel button, finger offset & docks",
                palette = palette,
                onClose = onDismiss,
            )

            Text("ADAPTIVE WORKSPACE MODE", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AdaptiveLayoutMode.entries.forEach { mode ->
                    StudioChip(
                        label = mode.label,
                        selected = state.layoutConfig.mode == mode,
                        palette = palette,
                        onClick = {
                            val showDesktop = mode == AdaptiveLayoutMode.TABLET || mode == AdaptiveLayoutMode.DESKTOP
                            onUpdateLayout(state.layoutConfig.copy(mode = mode, showDesktopRail = showDesktop))
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            Text("STUDIO RAILS & DOCKS", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(
                    label = if (state.layoutConfig.railOnRight) "Sliders: Right" else "Sliders: Left",
                    selected = state.layoutConfig.railOnRight,
                    palette = palette,
                    onClick = { onUpdateLayout(state.layoutConfig.copy(railOnRight = !state.layoutConfig.railOnRight)) },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Studio Rail",
                    selected = state.layoutConfig.showDesktopRail,
                    palette = palette,
                    onClick = { onUpdateLayout(state.layoutConfig.copy(showDesktopRail = !state.layoutConfig.showDesktopRail)) },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(
                    label = "Quick Brush Strip",
                    selected = state.layoutConfig.showQuickBrushStrip,
                    palette = palette,
                    onClick = { onUpdateLayout(state.layoutConfig.copy(showQuickBrushStrip = !state.layoutConfig.showQuickBrushStrip)) },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "Pencil Case",
                    selected = state.layoutConfig.showPencilCase,
                    palette = palette,
                    onClick = { onUpdateLayout(state.layoutConfig.copy(showPencilCase = !state.layoutConfig.showPencilCase)) },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(
                    label = "Page Assist",
                    selected = state.pageAssist.enabled,
                    palette = palette,
                    onClick = onTogglePageAssist,
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = "1-Touch Pan/Zoom",
                    selected = state.singleTouchCompanion,
                    palette = palette,
                    onClick = onToggleSingleTouch,
                    modifier = Modifier.weight(1f),
                )
            }

            Text("S PEN BARREL BUTTON ACTION", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                SPenBarrelAction.entries.forEach { act ->
                    StudioChip(
                        label = act.label,
                        selected = state.sPenBarrelAction == act,
                        palette = palette,
                        onClick = { onUpdateBarrelAction(act) },
                    )
                }
            }

            Text("FINGER OFFSET (DRAW ABOVE FINGERTIP)", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(0 to "Off", 36 to "36dp", 56 to "56dp", 76 to "76dp").forEach { (dpVal, lbl) ->
                    StudioChip(
                        label = lbl,
                        selected = state.fingerOffset.offsetDp == dpVal,
                        palette = palette,
                        onClick = { onUpdateFingerOffset(state.fingerOffset.copy(offsetDp = dpVal)) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(
                    label = if (state.fingerOffset.leftHanded) "Left-Handed Offset" else "Right-Handed Offset",
                    selected = state.fingerOffset.leftHanded,
                    palette = palette,
                    onClick = { onUpdateFingerOffset(state.fingerOffset.copy(leftHanded = !state.fingerOffset.leftHanded)) },
                    modifier = Modifier.weight(1f),
                )
                StudioChip(
                    label = if (state.audioFeedbackEnabled) "Studio Audio ON" else "Studio Audio OFF",
                    selected = state.audioFeedbackEnabled,
                    palette = palette,
                    onClick = onToggleAudio,
                    modifier = Modifier.weight(1f),
                )
            }

            StudioChip(label = "Done", selected = true, palette = palette, onClick = onDismiss, modifier = Modifier.fillMaxWidth())
        }
    }
}

/**
 * Floating Icon-Only Desktop / Tablet Quick-Access Studio Rail (matches web DesktopStudioRail).
 */
@Composable
fun DesktopStudioRail(
    state: StudioUiState,
    palette: StudioPalette,
    onToolSelect: (ToolMode) -> Unit,
    onOpenModal: (ActiveModal) -> Unit,
    onToggleRuler: () -> Unit,
    onOpenLayers: () -> Unit,
    onOpenColor: () -> Unit,
    onOpenText: () -> Unit,
    onCycleSymmetry: () -> Unit,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    onFitCanvas: () -> Unit,
) {
    val symActive = state.snapshot.symmetryMode != NativeEngineBridge.SYMMETRY_OFF
    val collabActive = state.collabRoom.session.isActive
    val rulerActive = state.precisionDrafting.mode != PrecisionDraftingMode.OFF

    Column(
        modifier = Modifier
            .width(46.dp)
            .shadow(14.dp, RoundedCornerShape(23.dp))
            .clip(RoundedCornerShape(23.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(23.dp))
            .verticalScroll(rememberScrollState())
            .padding(vertical = 8.dp, horizontal = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Section 1: Painting (Brush Studio, Brush Library, Layers + count, Live Color Orb)
        RailIconBtn(
            active = state.activeModal == ActiveModal.BRUSH_STUDIO,
            palette = palette,
            onClick = { onOpenModal(ActiveModal.BRUSH_STUDIO) },
        ) { c -> SlidersGlyph(c, Modifier.size(18.dp)) }

        RailIconBtn(
            active = state.activeModal == ActiveModal.BRUSH_LIBRARY,
            palette = palette,
            onClick = { onOpenModal(ActiveModal.BRUSH_LIBRARY) },
        ) { c -> BrushNibGlyph(c, Modifier.size(18.dp)) }

        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(if (state.showRightDrawer) palette.accentSoft else Color.Transparent)
                .clickable(onClick = onOpenLayers),
            contentAlignment = Alignment.Center,
        ) {
            LayersMiniRailGlyph(if (state.showRightDrawer) palette.accent else palette.textPrimary)
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = (-2).dp, y = 2.dp)
                    .size(15.dp)
                    .clip(CircleShape)
                    .background(if (state.showRightDrawer) palette.accent else palette.textPrimary),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "${state.layers.size}",
                    fontSize = 8.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (state.showRightDrawer) Color.White else palette.panelStrong,
                )
            }
        }

        // Live Color Orb
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(CircleShape)
                .clickable(onClick = onOpenColor),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(24.dp)
                    .shadow(3.dp, CircleShape)
                    .clip(CircleShape)
                    .background(Color.White)
                    .border(1.dp, palette.border, CircleShape)
                    .padding(2.dp)
                    .clip(CircleShape)
                    .background(Color(state.colorArgb)),
            )
        }

        // Subtle divider
        Box(modifier = Modifier.width(20.dp).height(1.dp).background(palette.border))

        // Section 2: Drafting, Live Text, Transform, Symmetry, Live Collab
        RailIconBtn(
            active = rulerActive,
            palette = palette,
            dotColor = if (rulerActive) palette.accent else null,
            onClick = onToggleRuler,
        ) { c -> PenToolGlyph(c, Modifier.size(17.dp)) }

        RailIconBtn(
            active = state.textDraft.active,
            palette = palette,
            onClick = onOpenText,
        ) { c -> TypeGlyph(c, Modifier.size(17.dp)) }

        RailIconBtn(
            active = state.toolMode == ToolMode.TRANSFORM,
            palette = palette,
            onClick = { onToolSelect(if (state.toolMode == ToolMode.TRANSFORM) ToolMode.BRUSH else ToolMode.TRANSFORM) },
        ) { c -> MoveCrossGlyph(c, Modifier.size(17.dp)) }

        RailIconBtn(
            active = symActive,
            palette = palette,
            dotColor = if (symActive) palette.accent else null,
            onClick = onCycleSymmetry,
        ) { c -> SymmetryGlyph(c, Modifier.size(17.dp)) }

        RailIconBtn(
            active = collabActive || state.activeModal == ActiveModal.COLLAB_ROOM,
            palette = palette,
            dotColor = when {
                state.collabRoom.session.isConnected -> Color(0xFF10B981)
                state.collabRoom.session.isReconnecting -> Color(0xFFF59E0B)
                collabActive -> Color(0xFF38BDF8)
                else -> null
            },
            onClick = { onOpenModal(ActiveModal.COLLAB_ROOM) },
        ) { c -> UsersGlyph(c, Modifier.size(17.dp)) }

        // Subtle divider
        Box(modifier = Modifier.width(20.dp).height(1.dp).background(palette.border))

        // Section 3: Hold-Repeat Undo / Redo & Fit Zoom %
        HoldRepeatIconButton(
            enabled = state.snapshot.undoCount > 0,
            onStep = onUndo,
            modifier = Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)),
        ) {
            RailUndoRedoMiniGlyph(
                isRedo = false,
                color = if (state.snapshot.undoCount > 0) palette.textPrimary else palette.textPrimary.copy(alpha = 0.28f),
            )
        }
        HoldRepeatIconButton(
            enabled = state.snapshot.redoCount > 0,
            onStep = onRedo,
            modifier = Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)),
        ) {
            RailUndoRedoMiniGlyph(
                isRedo = true,
                color = if (state.snapshot.redoCount > 0) palette.textPrimary else palette.textPrimary.copy(alpha = 0.28f),
            )
        }
        Column(
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .clickable(onClick = onFitCanvas)
                .padding(vertical = 4.dp, horizontal = 3.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            MaximizeGlyph(palette.textSecondary, Modifier.size(14.dp))
            Text(
                "${(state.viewZoom * 100).roundToInt()}%",
                fontSize = 8.sp,
                fontWeight = FontWeight.Bold,
                color = palette.textSecondary,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun RailIconBtn(
    active: Boolean,
    palette: StudioPalette,
    dotColor: Color? = null,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
) {
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (active) palette.accentSoft else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        icon(if (active) palette.accent else palette.textPrimary)
        if (dotColor != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = (-5).dp, y = 5.dp)
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(dotColor),
            )
        }
    }
}

@Composable
private fun LayersMiniRailGlyph(color: Color) {
    androidx.compose.foundation.Canvas(modifier = Modifier.size(18.dp)) {
        val w = size.width; val h = size.height
        val sw = androidx.compose.ui.graphics.drawscope.Stroke(
            width = 1.65.dp.toPx(),
            cap = androidx.compose.ui.graphics.StrokeCap.Round,
            join = androidx.compose.ui.graphics.StrokeJoin.Round,
        )
        val top = androidx.compose.ui.graphics.Path().apply {
            moveTo(w * 0.50f, h * 0.14f); lineTo(w * 0.88f, h * 0.36f)
            lineTo(w * 0.50f, h * 0.56f); lineTo(w * 0.12f, h * 0.36f); close()
        }
        drawPath(top, color, style = sw)
        val mid = androidx.compose.ui.graphics.Path().apply {
            moveTo(w * 0.14f, h * 0.58f); lineTo(w * 0.50f, h * 0.78f); lineTo(w * 0.86f, h * 0.58f)
        }
        drawPath(mid, color, style = sw)
        val bot = androidx.compose.ui.graphics.Path().apply {
            moveTo(w * 0.14f, h * 0.76f); lineTo(w * 0.50f, h * 0.94f); lineTo(w * 0.86f, h * 0.76f)
        }
        drawPath(bot, color, style = sw)
    }
}

@Composable
private fun RailUndoRedoMiniGlyph(isRedo: Boolean, color: Color) {
    androidx.compose.foundation.Canvas(modifier = Modifier.size(17.dp)) {
        val w = size.width; val h = size.height
        val sw = androidx.compose.ui.graphics.drawscope.Stroke(
            width = 1.75.dp.toPx(),
            cap = androidx.compose.ui.graphics.StrokeCap.Round,
            join = androidx.compose.ui.graphics.StrokeJoin.Round,
        )
        val p = androidx.compose.ui.graphics.Path().apply {
            if (!isRedo) {
                moveTo(w * 0.36f, h * 0.22f); lineTo(w * 0.16f, h * 0.42f); lineTo(w * 0.36f, h * 0.62f)
                moveTo(w * 0.18f, h * 0.42f); lineTo(w * 0.62f, h * 0.42f)
                cubicTo(w * 0.86f, h * 0.42f, w * 0.86f, h * 0.80f, w * 0.58f, h * 0.80f)
            } else {
                moveTo(w * 0.64f, h * 0.22f); lineTo(w * 0.84f, h * 0.42f); lineTo(w * 0.64f, h * 0.62f)
                moveTo(w * 0.82f, h * 0.42f); lineTo(w * 0.38f, h * 0.42f)
                cubicTo(w * 0.14f, h * 0.42f, w * 0.14f, h * 0.80f, w * 0.42f, h * 0.80f)
            }
        }
        drawPath(p, color, style = sw)
    }
}

/**
 * Floating Favorites & Recents Quick Brush Strip Popover (matches web QuickBrushStrip).
 */
@Composable
fun QuickBrushStripBar(
    activeBrushId: String,
    favoriteIds: List<String>,
    recentIds: List<String>,
    palette: StudioPalette,
    onSelectBrush: (String) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onOpenLibrary: () -> Unit,
    onClose: () -> Unit,
) {
    var tab by remember { mutableStateOf("favorites") }
    val starterFallback = remember { listOf("pencil", "ink", "water", "brush", "oil", "airbrush") }
    val activeList = remember(tab, favoriteIds, recentIds) {
        val raw = if (tab == "favorites") {
            favoriteIds.ifEmpty { starterFallback }
        } else {
            recentIds
        }
        raw.map { StudioCatalog.normalizeBrushId(it) }.distinct()
    }

    Column(
        modifier = Modifier
            .widthIn(min = 280.dp, max = 388.dp)
            .shadow(16.dp, RoundedCornerShape(20.dp))
            .clip(RoundedCornerShape(20.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(20.dp))
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Segmented Header Row: Favorites (Star+count) | Recents (Clock) | Library | Close
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.surfaceMuted)
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (tab == "favorites") palette.panelStrong else Color.Transparent)
                        .clickable { tab = "favorites" }
                        .padding(horizontal = 9.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    StarGlyph(
                        filled = tab == "favorites",
                        color = if (tab == "favorites") palette.accent else palette.textSecondary,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        if (favoriteIds.isNotEmpty()) "Favorites (${favoriteIds.size})" else "Favorites",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (tab == "favorites") palette.textPrimary else palette.textSecondary,
                    )
                }
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (tab == "recents") palette.panelStrong else Color.Transparent)
                        .clickable { tab = "recents" }
                        .padding(horizontal = 9.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ClockGlyph(
                        color = if (tab == "recents") palette.accent else palette.textSecondary,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        "Recents",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (tab == "recents") palette.textPrimary else palette.textSecondary,
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.accentSoft)
                        .clickable(onClick = onOpenLibrary)
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    Text("Library", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                }
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(palette.surfaceMuted)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    CloseGlyph(palette.textSecondary, Modifier.size(11.dp))
                }
            }
        }

        // Clean 84dp Webapp-style Tool Cards with WebappToolFamilyGlyph + Star Pin
        if (activeList.isEmpty()) {
            Text(
                text = "Start sketching to build your recent brushes.",
                fontSize = 11.sp,
                color = palette.textSecondary,
                modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
            )
        } else {
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                activeList.forEach { id ->
                    val b = StudioCatalog.getBrush(id)
                    val selected = activeBrushId == b.id
                    val isFav = favoriteIds.any { StudioCatalog.normalizeBrushId(it) == b.id }
                    val strokeColor = if (selected) palette.accent else (if (palette.isDark) Color(0xFFE7E9F0) else Color(0xFF1A1B20))
                    Box(
                        modifier = Modifier
                            .width(84.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (selected) palette.accentSoft else palette.surfaceMuted)
                            .border(
                                width = if (selected) 1.5.dp else 1.dp,
                                color = if (selected) palette.accent else palette.border,
                                shape = RoundedCornerShape(14.dp),
                            )
                            .clickable { onSelectBrush(b.id) }
                            .padding(horizontal = 6.dp, vertical = 7.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .size(20.dp)
                                .clip(CircleShape)
                                .clickable { onToggleFavorite(b.id) },
                            contentAlignment = Alignment.Center,
                        ) {
                            StarGlyph(
                                filled = isFav,
                                color = if (isFav) palette.accent else palette.textSecondary.copy(alpha = 0.50f),
                                modifier = Modifier.size(11.5.dp),
                            )
                        }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            WebappToolFamilyGlyph(
                                family = brushIdToWebappFamily(b.id),
                                active = selected,
                                accentColor = if (selected) palette.accent else null,
                                strokeColor = strokeColor,
                                isDark = palette.isDark,
                                modifier = Modifier.size(width = 19.dp, height = 34.dp),
                            )
                            Text(
                                text = b.shortLabel,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (selected) palette.accent else palette.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Vertical Edge-Hugging Customizable Pencil Case Dock (matches web PencilCaseDock):
 * 44dp vertical floating pill with 6 customizable slots, collapse-to-orb mode,
 * tap-active-to-swap, long-press-to-save current brush into slot, and bottom Swap Previous button.
 */
@Composable
fun PencilCaseDockDrawer(
    activeBrushId: String,
    slots: List<String>,
    prevBrushId: String,
    collapsed: Boolean,
    palette: StudioPalette,
    onSelectSlot: (Int) -> Unit,
    onAssignCurrentToSlot: (Int) -> Unit,
    onSwapPrevious: () -> Unit,
    onToggleCollapsed: () -> Unit,
    onClose: () -> Unit,
) {
    if (collapsed) {
        Box(
            modifier = Modifier
                .size(42.dp)
                .shadow(12.dp, RoundedCornerShape(16.dp))
                .clip(RoundedCornerShape(16.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                .clickable(onClick = onToggleCollapsed),
            contentAlignment = Alignment.Center,
        ) {
            BrushCategoryMiniIcon(brushId = activeBrushId, color = palette.accent, modifier = Modifier.size(19.dp))
        }
        return
    }

    Column(
        modifier = Modifier
            .width(44.dp)
            .shadow(14.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
            .padding(vertical = 6.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // Top collapse button
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onToggleCollapsed),
            contentAlignment = Alignment.Center,
        ) {
            ChevronUpDownGlyph(up = false, color = palette.textSecondary, modifier = Modifier.size(12.dp))
        }

        // 6 Customizable Instrument Slots
        slots.take(6).forEachIndexed { idx, slotBrushId ->
            val isActive = activeBrushId == slotBrushId
            val latestOnSelect by rememberUpdatedState(onSelectSlot)
            val latestOnAssign by rememberUpdatedState(onAssignCurrentToSlot)
            val latestSwap by rememberUpdatedState(onSwapPrevious)
            val latestActive by rememberUpdatedState(isActive)

            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (isActive) palette.accentSoft else Color.Transparent)
                    .border(
                        width = if (isActive) 1.2.dp else 0.dp,
                        color = if (isActive) palette.accent.copy(alpha = 0.55f) else Color.Transparent,
                        shape = RoundedCornerShape(12.dp),
                    )
                    .pointerInput(idx) {
                        detectTapGestures(
                            onTap = {
                                if (latestActive) latestSwap() else latestOnSelect(idx)
                            },
                            onLongPress = {
                                latestOnAssign(idx)
                            },
                        )
                    },
                contentAlignment = Alignment.Center,
            ) {
                BrushCategoryMiniIcon(
                    brushId = slotBrushId,
                    color = if (isActive) palette.accent else palette.textPrimary,
                    modifier = Modifier.size(17.dp),
                )
                if (isActive) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .offset(x = (-2).dp)
                            .width(2.5.dp)
                            .height(12.dp)
                            .clip(CircleShape)
                            .background(palette.accent),
                    )
                }
            }
        }

        Box(modifier = Modifier.width(20.dp).height(1.dp).background(palette.border))

        // Bottom 1-Tap Swap Previous Instrument Button
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(palette.surfaceMuted)
                .clickable(onClick = onSwapPrevious),
            contentAlignment = Alignment.Center,
        ) {
            RepeatSwapGlyph(
                color = if (prevBrushId != activeBrushId) palette.accent else palette.textSecondary,
                modifier = Modifier.size(15.dp),
            )
        }

        // Tiny close X
        Box(
            modifier = Modifier
                .size(22.dp)
                .clip(CircleShape)
                .clickable(onClick = onClose),
            contentAlignment = Alignment.Center,
        ) {
            CloseGlyph(palette.textSecondary.copy(alpha = 0.7f), Modifier.size(10.dp))
        }
    }
}

/**
 * Multi-Page Sketchbook Page Assist Bar with mini page thumbnails and crisp vector actions.
 */
@Composable
fun PageAssistBar(
    state: PageAssistState,
    palette: StudioPalette,
    onSelectPage: (Int) -> Unit,
    onAddPage: () -> Unit,
    onDuplicatePage: () -> Unit,
    onDeletePage: () -> Unit,
    onClose: () -> Unit,
) {
    if (!state.enabled) return
    Row(
        modifier = Modifier
            .shadow(12.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 7.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "PAGES",
            fontSize = 9.sp,
            fontWeight = FontWeight.Bold,
            color = palette.textSecondary,
            modifier = Modifier.padding(end = 2.dp),
        )
        state.pages.forEachIndexed { idx, pg ->
            val sel = idx == state.activeIndex
            Column(
                modifier = Modifier
                    .width(42.dp)
                    .height(34.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (sel) palette.accentSoft else palette.surfaceMuted)
                    .border(if (sel) 1.6.dp else 1.dp, if (sel) palette.accent else palette.border, RoundedCornerShape(9.dp))
                    .clickable { onSelectPage(idx) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = "${idx + 1}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (sel) palette.accent else palette.textPrimary,
                )
                Text(
                    text = pg.label.take(6),
                    fontSize = 7.sp,
                    color = palette.textSecondary,
                    maxLines = 1,
                )
            }
        }
        // Add Page (+)
        Box(
            modifier = Modifier
                .size(32.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.accent)
                .clickable(onClick = onAddPage),
            contentAlignment = Alignment.Center,
        ) {
            PlusGlyph(Color.White, Modifier.size(14.dp))
        }
        // Duplicate Page
        Box(
            modifier = Modifier
                .size(32.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.surfaceMuted)
                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                .clickable(onClick = onDuplicatePage),
            contentAlignment = Alignment.Center,
        ) {
            CopyGlyph(palette.textPrimary, Modifier.size(14.dp))
        }
        // Delete Page
        if (state.pages.size > 1) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                    .clickable(onClick = onDeletePage),
                contentAlignment = Alignment.Center,
            ) {
                TrashGlyph(palette.danger, Modifier.size(14.dp))
            }
        }
        // Close
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .background(palette.surfaceMuted)
                .clickable(onClick = onClose),
            contentAlignment = Alignment.Center,
        ) {
            CloseGlyph(palette.textSecondary, Modifier.size(11.dp))
        }
    }
}

