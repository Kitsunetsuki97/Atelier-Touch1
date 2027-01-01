package com.ateliertouch.studio

import android.graphics.Bitmap
import androidx.compose.ui.graphics.Color

enum class ToolMode {
    BRUSH,
    FILL,
    EYEDROPPER,
    SHAPE,
    LIQUIFY,
    SELECT_RECT,
    SELECT_ELLIPSE,
    SELECT_LASSO,
    SELECT_WAND,
    TRANSFORM,
}

enum class DrawerTab {
    LAYERS,
    PAPER,
    CANVAS,
    EXPORT,
}

enum class ActiveModal {
    NONE,
    BRUSH_LIBRARY,
    BRUSH_STUDIO,
    EFFECTS,
    GALLERY,
    SKETCH_SPARK,
    ACTIONS,
    QUICK_MENU,
    TIMELAPSE,
    GUIDES,
    ADJUSTMENTS,
    TEXT_TOOL,
    SPEN_CURVE,
    HELP_GUIDE,
    UPDATE,
    FEEDBACK,
    TIP_GRAIN,
    BRUSH_FAMILY,
    ONLINE_BRUSHES,
    SMOOTHING_CURVE,
    LAYOUT_EDITOR,
    ONLINE_POSES,
    CLOUD_SYNC,
    COLLAB_ROOM,
}

enum class ProportionGridMode(val label: String) {
    OFF("Off"),
    THIRDS("Thirds"),
    GOLDEN("Golden φ"),
    GRID("Grid"),
    PORTRAIT_8H("8-Head"),
    DIAGONAL("Diagonal"),
}

enum class StudioThemeMode {
    LIGHT,
    DARK,
}

enum class ExportFormat(val label: String, val ext: String, val mime: String) {
    PNG("PNG", "png", "image/png"),
    JPEG("JPEG", "jpg", "image/jpeg"),
    WEBP("WebP", "webp", "image/webp"),
    PSD("PSD", "psd", "application/octet-stream"),
}

enum class ColorTab(val label: String) {
    TONES("Tones"),
    WHEEL("Wheel"),
    MIX("Mix"),
    MULTI("Multi"),
    PALETTES("Palettes"),
}

data class StudioPalette(
    val isDark: Boolean,
    val panelBg: Color,
    val panelStrong: Color,
    val surfaceMuted: Color,
    val border: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val accent: Color,
    val accentSoft: Color,
    val danger: Color,
    val sliderTrack: Color,
    val canvasBackdrop: Color,
) {
    companion object {
        val Light = StudioPalette(
            isDark = false,
            panelBg = Color(0xF7FFFFFF),
            panelStrong = Color(0xFFFFFFFF),
            surfaceMuted = Color(0xFFF5F6F8),
            border = Color(0x16141418),
            textPrimary = Color(0xFF141418),
            textSecondary = Color(0xFF52525E),
            accent = Color(0xFFE85D3F),
            accentSoft = Color(0x1FE85D3F),
            danger = Color(0xFFD93838),
            sliderTrack = Color(0x1F141418),
            canvasBackdrop = Color(0xFFECEEF2),
        )
        val Dark = StudioPalette(
            isDark = true,
            panelBg = Color(0xF21B1D24),
            panelStrong = Color(0xFA1B1D24),
            surfaceMuted = Color(0xFF252833),
            border = Color(0x1FFFFFFF),
            textPrimary = Color(0xFFF5F6F8),
            textSecondary = Color(0xFFA0A5B5),
            accent = Color(0xFFE85D3F),
            accentSoft = Color(0x2AE85D3F),
            danger = Color(0xFFEF5350),
            sliderTrack = Color(0x2EFFFFFF),
            canvasBackdrop = Color(0xFF121215),
        )

        fun of(mode: StudioThemeMode): StudioPalette =
            if (mode == StudioThemeMode.LIGHT) Light else Dark
    }
}

data class BrushTuningState(
    val brushId: String = "pencil",
    val size: Float = 16f,
    val opacity: Float = 0.90f,
    val flow: Float = 0.88f,
    val hardness: Float = 0.68f,
    val spacing: Float = 0.08f,
    val scatter: Float = 0.0f,
    val taper: Float = 0.45f,
    val grainAmount: Float = 0.55f,
    val wetMix: Float = 0.0f,
    val kmMix: Boolean = false,
    val roundness: Float = 1.0f,
    val angleDeg: Float = 0.0f,
    val angleJitter: Float = 0.0f,
    val sizeJitter: Float = 0.0f,
    val opacityJitter: Float = 0.0f,
    val hueJitter: Float = 0.0f,
    val paintLoad: Float = 1.0f,
    val dashStyle: Int = 0,
    val granulationDensity: Float = 0.45f,
    val wetEdgeBleedRadius: Float = 0.42f,
)

data class ProjectEntry(
    val id: String,
    val title: String,
    val width: Int,
    val height: Int,
    val updatedAtMs: Long,
    val thumbPath: String?,
)

data class AnimFrameInfo(
    val index: Int,
    val layerId: Int,
    val label: String,
)

data class ReferenceState(
    val visible: Boolean = false,
    val traceMode: Boolean = false,
    val bitmap: Bitmap? = null,
    val opacity: Float = 0.92f,
    val flipX: Boolean = false,
    val grayscale: Boolean = false,
    val offsetX: Float = 24f,
    val offsetY: Float = 110f,
    val scale: Float = 1.0f,
    val rotationDeg: Float = 0f,
    val traceLocked: Boolean = true,
    val traceOffsetX: Float = 0f,
    val traceOffsetY: Float = 0f,
    val traceScale: Float = 1.0f,
    val windowExpanded: Boolean = false,
    val title: String = "Reference",
    val sourceLabel: String = "",
)

data class PrecisionShapeState(
    val kind: Int = NativeEngineBridge.PRECISION_RECT,
    val strokeEnabled: Boolean = true,
    val fillEnabled: Boolean = false,
    val fillArgb: Int = 0xFFE85D3F.toInt(),
    val cornerRadius: Float = 0f,
    val polygonSides: Int = 6,
)

data class TransformDraftState(
    val active: Boolean = false,
    val tx: Float = 0f,
    val ty: Float = 0f,
    val scaleX: Float = 1f,
    val scaleY: Float = 1f,
    val rotationDeg: Float = 0f,
    val perspectiveMode: Boolean = false,
    val cornerTlX: Float = 0f,
    val cornerTlY: Float = 0f,
    val cornerTrX: Float = 0f,
    val cornerTrY: Float = 0f,
    val cornerBrX: Float = 0f,
    val cornerBrY: Float = 0f,
    val cornerBlX: Float = 0f,
    val cornerBlY: Float = 0f,
)

enum class PrecisionDraftingMode(val label: String) {
    OFF("Off"),
    RULER("Ruler"),
    PROTRACTOR("Arc"),
    COMPASS("Compass"),
    FRENCH_CURVE("French Curve"),
}

data class PrecisionDraftingState(
    val mode: PrecisionDraftingMode = PrecisionDraftingMode.OFF,
    val centerXNorm: Float = 0.5f,
    val centerYNorm: Float = 0.5f,
    val angleDeg: Float = 0f,
    val radiusFrac: Float = 0.24f,
    val snapEnabled: Boolean = true,
)

data class TextDraftState(
    val active: Boolean = false,
    val text: String = "Atelier",
    val xNorm: Float = 0.5f,
    val yNorm: Float = 0.45f,
    val sizePx: Float = 120f,
    val rotationDeg: Float = 0f,
    val bold: Boolean = true,
    val italic: Boolean = false,
    val outline: Boolean = false,
    val newLayer: Boolean = true,
)

enum class SPenBarrelAction(val label: String) {
    ERASE("Hold to Erase"),
    EYEDROPPER("Eyedropper"),
    UNDO("Quick Undo"),
    QUICK_MENU("Quick Menu"),
}

enum class AdaptiveLayoutMode(val label: String) {
    AUTO("Auto"),
    PHONE("Phone"),
    TABLET("Tablet"),
    DESKTOP("Desktop"),
}

enum class UiScaleMode(val label: String, val scale: Float) {
    AUTO("Auto", 1.0f),
    COMPACT("Compact", 0.88f),
    BALANCED("Balanced", 1.0f),
    LARGE("Large", 1.14f),
}

enum class SideExtrasAction(val label: String) {
    QUICK_MENU("QuickMenu"),
    EYEDROPPER("Dropper"),
    COPY_PASTE("Copy/Paste"),
}

enum class PaperDisplayTint(val label: String, val overlayArgb: Long) {
    WHITE("White", 0x00000000L),
    CREAM("Cream", 0x1AF6E4B8L),
    SEPIA("Sepia", 0x24D8B580L),
    COOL("Cool", 0x16B4D2EAL),
    SLATE("Slate", 0x207D8B9EL),
}

data class FingerOffsetState(
    val offsetDp: Int = 0, // 0, 36, 56, 76
    val leftHanded: Boolean = false,
)

data class LayoutConfigState(
    val mode: AdaptiveLayoutMode = AdaptiveLayoutMode.AUTO,
    val railOnRight: Boolean = false,
    val showDesktopRail: Boolean = false,
    val showQuickBrushStrip: Boolean = false,
    val showPencilCase: Boolean = false,
)

data class SmoothingCurveState(
    val p1x: Float = 0.25f,
    val p1y: Float = 0.25f,
    val p2x: Float = 0.75f,
    val p2y: Float = 0.75f,
    val presetName: String = "Natural",
)

data class SketchPageInfo(
    val id: String,
    val label: String,
    val thumbPath: String? = null,
)

data class PageAssistState(
    val enabled: Boolean = false,
    val pages: List<SketchPageInfo> = listOf(SketchPageInfo("page_1", "Page 1")),
    val activeIndex: Int = 0,
)

data class VideoInspirationState(
    val visible: Boolean = false,
    val minimized: Boolean = false,
    val uriString: String? = null,
    val title: String = "Study Clip",
    val opacity: Float = 0.94f,
    val offsetX: Float = 24f,
    val offsetY: Float = 140f,
)

data class CloudArtworkRecord(
    val id: String,
    val title: String,
    val width: Int,
    val height: Int,
    val updatedAt: String,
    val thumbnailDataUrl: String? = null,
)

data class CloudSyncState(
    val signedInEmail: String? = null,
    val uid: String? = null,
    val idToken: String? = null,
    val syncing: Boolean = false,
    val statusMessage: String = "Sign in to sync artworks with Atelier Cloud",
    val cloudArtworks: List<CloudArtworkRecord> = emptyList(),
)

data class CollabParticipant(
    val peerId: String,
    val name: String,
    val colorArgb: Int,
    val cursorX: Float = -1f,
    val cursorY: Float = -1f,
    val active: Boolean = false,
    val drawing: Boolean = false,
)

data class CollabChatMessage(
    val sender: String,
    val text: String,
    val timestampMs: Long,
    val colorArgb: Int = 0xFFE85D3F.toInt(),
    val isSelf: Boolean = false,
)

data class CollabPingPulse(
    val id: Long,
    val sender: String,
    val colorArgb: Int,
    val x: Float,
    val y: Float,
    val createdAtMs: Long = System.currentTimeMillis(),
)

data class CollabRoomState(
    val connected: Boolean = false,
    val connecting: Boolean = false,
    val serverUrl: String = RoomCodeRepository.DEFAULT_RELAY_URL,
    val roomCode: String = "",
    val selfName: String = "Artist",
    val selfColorArgb: Int = 0xFFE85D3F.toInt(),
    val showRemoteCursors: Boolean = true,
    val broadcastMyStrokes: Boolean = true,
    val receiveRemoteStrokes: Boolean = true,
    val muteChatToasts: Boolean = false,
    val roomLocked: Boolean = false,
    val maxSeats: Int = RoomCodeRepository.MAX_PEERS,
    val unreadCount: Int = 0,
    val latencyMs: Int = -1,
    val activePing: CollabPingPulse? = null,
    val participants: List<CollabParticipant> = emptyList(),
    val messages: List<CollabChatMessage> = emptyList(),
    val statusNote: String = "Host a 6-character code or enter your partner's code",
    val session: RoomCodeSession = RoomCodeSession(),
)

data class StudioUiState(
    val snapshot: EngineSnapshot = EngineSnapshot(),
    val layers: List<LayerUiInfo> = emptyList(),
    val themeMode: StudioThemeMode = StudioThemeMode.LIGHT,
    val artistMode: ArtistMode = ArtistMode.ADVANCED,
    val cleanMode: Boolean = false,
    val toolMode: ToolMode = ToolMode.BRUSH,
    val dockSlots: List<String> = StudioCatalog.DEFAULT_DOCK_SLOTS,
    val activeDockSlot: Int = 0,
    val activeBrush: BrushTuningState = BrushTuningState(),
    val colorArgb: Int = 0xFF141418.toInt(),
    val previousColorArgb: Int = 0xFFE85D3F.toInt(),
    val mixSecondArgb: Int = 0xFFE85D3F.toInt(),
    val colorTab: ColorTab = ColorTab.WHEEL,
    val savedPalettes: List<SavedPalette> = StudioPresets.defaultPalettes(),
    val dishMixedArgb: Int = 0xFF3E8DB8.toInt(),
    val recentColors: List<Int> = listOf(
        0xFF141418.toInt(), 0xFFE85D3F.toInt(), 0xFF2142A6.toInt(),
        0xFFF2C12E.toInt(), 0xFF2D7D5B.toInt(), 0xFF6E2C59.toInt(),
    ),
    val fillTolerance: Float = 0.18f,
    val precisionShape: PrecisionShapeState = PrecisionShapeState(),
    val liquifyMode: Int = NativeEngineBridge.LIQUIFY_PUSH,
    val liquifyRadius: Float = 140f,
    val liquifyStrength: Float = 0.65f,
    val perspectiveMode: Int = NativeEngineBridge.PERSPECTIVE_OFF,
    val perspectiveHorizonY: Float = 0.45f,
    val hasSelection: Boolean = false,
    val selectionInverted: Boolean = false,
    val transformDraft: TransformDraftState = TransformDraftState(),
    val viewFlipX: Boolean = false,
    val lockRotation: Boolean = false,
    val lockZoom: Boolean = false,
    val fingerBlendsWithStylus: Boolean = true,
    val valueCheckBW: Boolean = false,
    val showRulers: Boolean = false,
    val showSliders: Boolean = true,
    val dockCollapsed: Boolean = false,
    val showTopMenuDrop: Boolean = false,
    val showColorPopover: Boolean = false,
    val showRightDrawer: Boolean = false,
    val drawerTab: DrawerTab = DrawerTab.LAYERS,
    val activeModal: ActiveModal = ActiveModal.NONE,
    val toastMessage: String? = null,
    val loupeColorArgb: Int? = null,
    val loupeScreenX: Float = 0f,
    val loupeScreenY: Float = 0f,
    val brushFolderCount: Int = 0,
    val abi: String = "arm64-v8a",
    val projects: List<ProjectEntry> = emptyList(),
    val currentProjectTitle: String = "Untitled Sketch",
    val animEnabled: Boolean = false,
    val animPlaying: Boolean = false,
    val animFps: Int = 8,
    val animOnionSkin: Float = 0.35f,
    val animActiveFrame: Int = 0,
    val animFrames: List<AnimFrameInfo> = emptyList(),
    val reference: ReferenceState = ReferenceState(),
    val timelapseFrames: List<Bitmap> = emptyList(),
    val exportFormat: ExportFormat = ExportFormat.PNG,
    val abrImportedCount: Int = 0,
    val vectorInkEnabled: Boolean = false,
    val vectorStrokeCount: Int = 0,
    val quickShapeEnabled: Boolean = false,
    val paperWet: Boolean = false,
    val watercolorFlowPaused: Boolean = false,
    val watercolorFlowActive: Boolean = false,
    val hasClipboard: Boolean = false,
    val showSplash: Boolean = true,
    val proportionGrid: ProportionGridMode = ProportionGridMode.OFF,
    val hapticsEnabled: Boolean = true,
    val canvasRotationDeg: Float = 0f,
    val sPenCurveP1X: Float = 0.36f,
    val sPenCurveP1Y: Float = 0.18f,
    val sPenCurveP2X: Float = 0.64f,
    val sPenCurveP2Y: Float = 0.82f,
    val sPenCurvePreset: String = "Natural",
    val poseTimerActive: Boolean = false,
    val poseTimerPaused: Boolean = false,
    val poseTimerTotalSec: Int = 60,
    val poseTimerRemainingSec: Int = 60,
    // In-App Updater & Feedback
    val appVersionName: String = "2.0",
    val appVersionCode: Int = 1,
    val githubRepo: String = DEFAULT_GITHUB_REPO,
    val updateStatus: UpdateCheckStatus = UpdateCheckStatus.IDLE,
    val updateMessage: String = "",
    val updateChecking: Boolean = false,
    val updateDownloading: Boolean = false,
    val updateDownloadProgress: Float = 0f,
    val availableUpdate: AppUpdateInfo? = null,
    val updateBannerDismissed: Boolean = false,
    val feedbackHistory: List<LocalFeedbackEntry> = emptyList(),
    val feedbackCaptureBitmap: Bitmap? = null,
    // Interactive Overlays, Stylus, Workspace, Media, Cloud & Live Collab
    val precisionDrafting: PrecisionDraftingState = PrecisionDraftingState(),
    val textDraft: TextDraftState = TextDraftState(),
    val perspectiveVp1X: Float = 0.5f,
    val perspectiveVp1Y: Float = 0.45f,
    val perspectiveVp2X: Float = 0.88f,
    val perspectiveVp2Y: Float = 0.45f,
    val perspectiveVp3X: Float = 0.5f,
    val perspectiveVp3Y: Float = 0.92f,
    val liquifyCursorX: Float = 0f,
    val liquifyCursorY: Float = 0f,
    val liquifyCursorActive: Boolean = false,
    val sPenBarrelAction: SPenBarrelAction = SPenBarrelAction.ERASE,
    val sPenBarrelHeld: Boolean = false,
    val hoverActive: Boolean = false,
    val hoverX: Float = 0f,
    val hoverY: Float = 0f,
    val hoverTilt: Float = 0f,
    val hoverAzimuth: Float = 0f,
    val selectionOutlineKind: Int = 0, // 0=none, 1=rect, 2=ellipse, 3=lasso
    val selectionOutlineCanvasPts: List<Float> = emptyList(),
    val selectionDragging: Boolean = false,
    val quickShapeSnappedBadge: String? = null,
    val fingerOffset: FingerOffsetState = FingerOffsetState(),
    val fingerTouchActive: Boolean = false,
    val fingerTouchX: Float = 0f,
    val fingerTouchY: Float = 0f,
    val singleTouchCompanion: Boolean = false,
    val layoutConfig: LayoutConfigState = LayoutConfigState(),
    val smoothingCurve: SmoothingCurveState = SmoothingCurveState(),
    val pageAssist: PageAssistState = PageAssistState(),
    val videoInspiration: VideoInspirationState = VideoInspirationState(),
    val audioFeedbackEnabled: Boolean = true,
    val customTipActive: Boolean = false,
    val customGrainActive: Boolean = false,
    val customTipName: String = "Default",
    val customGrainName: String = "Default",
    val customBrushIds: List<String> = emptyList(),
    val cloudSync: CloudSyncState = CloudSyncState(),
    val collabRoom: CollabRoomState = CollabRoomState(),
    val mp4Exporting: Boolean = false,
    val mp4ExportProgress: Float = 0f,
    val viewZoom: Float = 1f,
    val viewPanX: Float = 0f,
    val viewPanY: Float = 0f,
    val viewportW: Int = 1080,
    val viewportH: Int = 2400,
    // Toolbar Parity State (Top Bar, Slider Memory Notches, Quick Colors/Ramp, Brush Strip, Pencil Case, Single-Touch)
    val topBarCollapsed: Boolean = false,
    val showQuickColors: Boolean = false,
    val showValueRamp: Boolean = false,
    val sliderRailOffsetYDp: Float = 0f,
    val savedSizeNotches: List<Float> = listOf(8f, 24f, 64f),
    val savedOpacityNotches: List<Float> = listOf(0.25f, 0.50f, 0.85f),
    val favoriteBrushIds: List<String> = listOf("pencil", "pen", "marker", "water", "oil", "eraser"),
    val recentBrushIds: List<String> = listOf("pencil", "pen", "marker", "water", "eraser"),
    val pencilCaseSlots: List<String> = listOf("pencil", "pen", "marker", "ink", "water", "eraser"),
    val pencilCasePrevBrushId: String = "eraser",
    val pencilCaseCollapsed: Boolean = false,
    val singleTouchPanMode: Boolean = false,
    val singleTouchCollapsed: Boolean = false,
    val singleTouchOffsetX: Float = 16f,
    val singleTouchOffsetY: Float = 116f,
    // Dec 28 v0.6 Color Studio, Brush Dynamics & Performance Overhaul State
    val multiColorEnabled: Boolean = false,
    val multiColorMode: Int = NativeEngineBridge.MULTI_MODE_GRADIENT,
    val multiColorStops: List<Int> = listOf(0xFF1E46B8.toInt(), 0xFFF7D12E.toInt(), 0xFFE85D3F.toInt()),
    val eraserStyle: Int = NativeEngineBridge.ERASER_HARD_CLEAN,
    val blendSubMode: Int = NativeEngineBridge.BLEND_SUB_SMUDGE,
    val bristleSpread: Float = 0.0f,
    val sampleAllLayers: Boolean = false,
    val savedSwatches: List<Int> = listOf(
        0xFF141418.toInt(), 0xFFE85D3F.toInt(), 0xFFF2C12E.toInt(), 0xFF2142A6.toInt(),
        0xFF2D7D5B.toInt(), 0xFF6E2C59.toInt(), 0xFFFAF8F2.toInt(), 0xFF6B4226.toInt(),
    ),
    val colorCardsView: Boolean = false,
    val showToolDynamicsPopover: Boolean = false,
    val uiScaleMode: UiScaleMode = UiScaleMode.AUTO,
    val uiScaleFactor: Float = 1.0f,
    val customBrushPresets: List<Pair<String, BrushTuningState>> = emptyList(),
    // Phase 2 Parity: per-brush tuning & notch memory, wet strip collapse, persisted harmony/dish, multi-tip ABR & watch folder
    val activeVariantId: String? = null,
    val perBrushTuning: Map<String, BrushTuningState> = emptyMap(),
    val perBrushSizeNotches: Map<String, List<Float>> = emptyMap(),
    val perBrushOpacityNotches: Map<String, List<Float>> = emptyMap(),
    val wetStripCollapsed: Boolean = false,
    val persistedHarmonyKind: String = "COMPLEMENTARY",
    val dishWellsArgb: List<Int> = listOf(
        0xFFE85D3F.toInt(), 0xFFF2C12E.toInt(), 0xFF2142A6.toInt(),
        0xFF2D7D5B.toInt(), 0xFFFAF8F2.toInt(),
    ),
    val importedAbrBrushes: List<ImportedAbrBrush> = emptyList(),
    val activeImportedAbrId: String? = null,
    val pendingWatchFiles: List<String> = emptyList(),
    val watchPromptDismissed: Boolean = false,
    val recoveredSessionBanner: Boolean = false,
    // Intuitive Webapp Interaction Parity State
    val fullscreenUiHidden: Boolean = false,
    val isActivelyDrawing: Boolean = false,
    val fadeWhileDrawing: Boolean = true,
    val brushOutlineEnabled: Boolean = true,
    val sideExtrasAction: SideExtrasAction = SideExtrasAction.QUICK_MENU,
    val paperDisplayTint: PaperDisplayTint = PaperDisplayTint.WHITE,
)

data class ImportedAbrBrush(
    val id: String,
    val packName: String,
    val tipIndex: Int,
    val label: String,
    val filePath: String,
)


