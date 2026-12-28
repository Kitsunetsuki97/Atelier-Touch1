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
            panelBg = Color(0xECFFFFFF),
            panelStrong = Color(0xF8FAF8F4),
            surfaceMuted = Color(0x1418181B),
            border = Color(0x1E18181B),
            textPrimary = Color(0xFF1A1A1E),
            textSecondary = Color(0xFF6B6B73),
            accent = Color(0xFFE05D44),
            accentSoft = Color(0x22E05D44),
            danger = Color(0xFFD93838),
            sliderTrack = Color(0x241A1A1E),
            canvasBackdrop = Color(0xFFE9E6DF),
        )
        val Dark = StudioPalette(
            isDark = true,
            panelBg = Color(0xE81C1D24),
            panelStrong = Color(0xF617181E),
            surfaceMuted = Color(0x1FFFFFFF),
            border = Color(0x24FFFFFF),
            textPrimary = Color(0xFFF4F1EA),
            textSecondary = Color(0xFFA0A3B0),
            accent = Color(0xFFE86A4A),
            accentSoft = Color(0x2CE86A4A),
            danger = Color(0xFFEF5350),
            sliderTrack = Color(0x2EFFFFFF),
            canvasBackdrop = Color(0xFF121216),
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
    val spacing: Float = 0.14f,
    val scatter: Float = 0.0f,
    val taper: Float = 0.45f,
    val grainAmount: Float = 0.35f,
    val wetMix: Float = 0.0f,
    val kmMix: Boolean = false,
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
    val colorArgb: Int = 0xFF1A1A1E.toInt(),
    val previousColorArgb: Int = 0xFFE05D44.toInt(),
    val mixSecondArgb: Int = 0xFFE05D44.toInt(),
    val colorTab: ColorTab = ColorTab.WHEEL,
    val savedPalettes: List<SavedPalette> = StudioPresets.defaultPalettes(),
    val dishMixedArgb: Int = 0xFF3E8DB8.toInt(),
    val recentColors: List<Int> = listOf(
        0xFF1A1A1E.toInt(), 0xFFE05D44.toInt(), 0xFF2142A6.toInt(),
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
    val hasClipboard: Boolean = false,
    val showSplash: Boolean = true,
    val proportionGrid: ProportionGridMode = ProportionGridMode.OFF,
    val hapticsEnabled: Boolean = true,
    val canvasRotationDeg: Float = 0f,
    val sPenCurveP1X: Float = 0.25f,
    val sPenCurveP1Y: Float = 0.25f,
    val sPenCurveP2X: Float = 0.75f,
    val sPenCurveP2Y: Float = 0.75f,
    val sPenCurvePreset: String = "Linear",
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
)
