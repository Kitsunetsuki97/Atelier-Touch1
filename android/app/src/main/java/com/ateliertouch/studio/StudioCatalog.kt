package com.ateliertouch.studio

/**
 * Full v1.0.35 studio catalog: 61+ procedural brushes, artist modes, clean mode,
 * 20 Sketch Spark prompts, 6 gradient map presets, paper stocks, swatches, canvas presets,
 * symmetry modes, and perspective modes.
 */

enum class BrushCategory(val id: String, val label: String) {
    ALL("all", "All"),
    SKETCH("sketch", "Sketch"),
    PAINT("paint", "Paint"),
    NATURE("nature", "Nature"),
    ANIMAL("animal", "Animal"),
    MATERIAL("material", "Material"),
    SHAPES("shapes", "Shapes"),
    PATTERNS("patterns", "Patterns"),
    FX("fx", "FX"),
}

data class BrushCatalogEntry(
    val id: String,
    val label: String,
    val shortLabel: String,
    val category: BrushCategory,
    val desc: String,
    val engineMode: Int,
    val kernelId: Int,
    val defaultSize: Float = 24f,
    val defaultOpacity: Float = 0.90f,
    val defaultHardness: Float = 0.72f,
    val defaultSpacing: Float = 0.16f,
    val defaultScatter: Float = 0.0f,
    val defaultTaper: Float = 0.45f,
    val defaultFlow: Float = 0.90f,
    val defaultGrain: Float = 0.25f,
    val defaultWetMix: Float = 0.0f,
    val defaultKmMix: Boolean = false,
    val isUtility: Boolean = false,
    val defaultRoundness: Float = 1.0f,
    val defaultAngleDeg: Float = 0.0f,
    val defaultAngleJitter: Float = 0.0f,
    val defaultSizeJitter: Float = 0.0f,
    val defaultOpacityJitter: Float = 0.0f,
    val defaultPaintLoad: Float = 1.0f,
    val defaultGranulationDensity: Float = 0.45f,
    val defaultWetEdgeBleedRadius: Float = 0.42f,
)

data class BrushVariantPreset(
    val id: String,
    val parentBrushId: String,
    val label: String,
    val sizeScale: Float = 1.0f,
    val opacity: Float = 0.90f,
    val hardness: Float = 0.70f,
    val spacing: Float? = null,
    val scatter: Float? = null,
    val taper: Float = 0.40f,
    val flow: Float = 0.90f,
    val grain: Float = 0.25f,
    val defaultWetMix: Float = 0.0f,
    val defaultKmMix: Boolean = false,
    val roundness: Float? = null,
    val angleDeg: Float? = null,
    val angleJitter: Float? = null,
    val sizeJitter: Float? = null,
    val opacityJitter: Float? = null,
    val paintLoad: Float? = null,
    val granulationDensity: Float? = null,
    val wetEdgeBleedRadius: Float? = null,
    val glyphKind: String = "mediumCircle",
    val previewShape: String = "sCurve",
)

data class StudioBrushFamily(
    val id: String,
    val title: String,
    val iconKind: String,
    val defaultPresetId: String,
    val presets: List<BrushVariantPreset>,
)

enum class ArtistMode(val id: String, val label: String, val tagline: String, val summary: String) {
    BEGINNER("beginner", "Beginner", "Simple Sketchbook", "Core sketch & paint brushes with calm, clutter-free menus."),
    CASUAL("casual", "Casual", "Everyday Studio", "Full classic brush set, smoothing, wet mix, blend modes & replay."),
    PRO("pro", "Pro", "Full Illustration", "Complete brush studio, layers, live effects, liquify & animation."),
    ADVANCED("advanced", "Advanced", "Master Engine", "Every studio brush, custom tips, guides, S Pen curves & 2× HD."),
}

data class ArtistModeProfile(
    val mode: ArtistMode,
    val allowedBrushIds: Set<String>,
    val showBlendUtility: Boolean,
    val showSelection: Boolean,
    val showSmoothing: Boolean,
    val showBrushStudio: Boolean,
    val showBlendModes: Boolean,
    val showAlphaLockClip: Boolean,
    val showLayerMerge: Boolean,
    val showPaperTextures: Boolean,
    val showEffects: Boolean,
    val showColorHarmonies: Boolean,
    val showPaintMixer: Boolean,
    val showHexInput: Boolean,
    val showPrecisionShapes: Boolean,
    val showLiquify: Boolean,
    val showTimelapse: Boolean,
    val showAnimationAssist: Boolean,
    val showQuickMenu: Boolean,
    val showCanvasUpscale: Boolean,
    val showSPenControls: Boolean,
)

data class SketchPromptCategory(val id: String, val label: String)

data class SketchPromptCard(
    val id: String,
    val category: String,
    val title: String,
    val prompt: String,
    val tip: String,
    val paletteName: String,
    val palette: List<Int>,
    val suggestedMinutes: Int,
)

data class GradientPresetInfo(
    val id: Int,
    val key: String,
    val label: String,
    val stops: List<Int>,
)

data class PaperStockInfo(val id: Int, val label: String, val subtitle: String)

data class CanvasBgSwatch(
    val argb: Int,
    val label: String,
    val isTransparent: Boolean = false,
)

data class CanvasPresetInfo(
    val id: String,
    val label: String,
    val subtitle: String,
    val width: Int,
    val height: Int,
    val ratio: String = "",
)

data class EffectDescriptor(
    val kind: Int,
    val label: String,
    val description: String,
    val hasP0: Boolean = false,
    val p0Label: String = "",
    val p0Min: Float = 0f,
    val p0Max: Float = 1f,
    val p0Default: Float = 0.5f,
    val hasP1: Boolean = false,
    val p1Label: String = "",
    val p1Min: Float = 0f,
    val p1Max: Float = 1f,
    val p1Default: Float = 0.5f,
    val hasP2: Boolean = false,
    val p2Label: String = "",
    val p2Min: Float = 0f,
    val p2Max: Float = 1f,
    val p2Default: Float = 0.5f,
    val hasP3: Boolean = false,
    val p3Label: String = "",
    val p3Min: Float = 0f,
    val p3Max: Float = 1f,
    val p3Default: Float = 0f,
    val usesGradientPreset: Boolean = false,
)

object StudioCatalog {
    // Curated core studio brushes matching the webapp's 8 authentic drawing & painting families + Smudge & Eraser
    val ALL_BRUSHES: List<BrushCatalogEntry> = listOf(
        // --- SKETCH & DRAWING ---
        BrushCatalogEntry("pencil", "Pencil", "Pencil", BrushCategory.SKETCH, "Porous graphite pencil with warm paper tooth & tilt shading.", NativeEngineBridge.BRUSH_PENCIL, NativeEngineBridge.KERNEL_PENCIL_GRAIN, 12f, 0.90f, 0.52f, 0.058f, 0.03f, 0.28f, 0.82f, 0.70f, defaultRoundness = 0.84f, defaultAngleJitter = 0.52f, defaultSizeJitter = 0.08f, defaultOpacityJitter = 0.10f),
        BrushCatalogEntry("pen", "Technical Pen", "Fineliner", BrushCategory.SKETCH, "Precision technical fineliner with crisp monoline ink.", NativeEngineBridge.BRUSH_ROTRING, NativeEngineBridge.KERNEL_TECHNICAL_INK, 4.5f, 0.99f, 0.96f, 0.028f, 0f, 0.08f, 1.0f, 0.0f),
        BrushCatalogEntry("charcoal", "Charcoal", "Charcoal", BrushCategory.SKETCH, "Fractured vine charcoal stick with velvety dusty shading.", NativeEngineBridge.BRUSH_CHARCOAL, NativeEngineBridge.KERNEL_CHARCOAL_DUST, 30f, 0.82f, 0.50f, 0.062f, 0.04f, 0.24f, 0.78f, 0.68f, defaultRoundness = 0.82f, defaultAngleJitter = 0.55f, defaultSizeJitter = 0.10f, defaultOpacityJitter = 0.12f),
        BrushCatalogEntry("pastel", "Pastel", "Pastel", BrushCategory.SKETCH, "Soft chalk & creamy oil pastel with organic paper tooth.", NativeEngineBridge.BRUSH_PASTEL, NativeEngineBridge.KERNEL_PASTEL_WAX, 30f, 0.88f, 0.56f, 0.058f, 0.03f, 0.18f, 0.86f, 0.62f, defaultRoundness = 0.84f, defaultAngleJitter = 0.30f, defaultSizeJitter = 0.08f),
        BrushCatalogEntry("crayon", "Conté Crayon", "Crayon", BrushCategory.SKETCH, "Waxy paper-tooth Conté crayon with warm textured catch.", NativeEngineBridge.BRUSH_PASTEL, NativeEngineBridge.KERNEL_CRAYON_ROUGH, 24f, 0.88f, 0.64f, 0.056f, 0.03f, 0.18f, 0.84f, 0.68f, defaultRoundness = 0.84f, defaultAngleJitter = 0.42f, defaultSizeJitter = 0.08f),
        BrushCatalogEntry("ink", "Ink Pen", "Ink", BrushCategory.SKETCH, "Expressive manga dip pen, sable brush pen & calligraphy nib.", NativeEngineBridge.BRUSH_CALLIGRAPHY, NativeEngineBridge.KERNEL_CALLIGRAPHY_NIB, 20f, 0.99f, 0.96f, 0.026f, 0f, 0.80f, 0.99f, 0.0f, defaultRoundness = 0.94f, defaultAngleDeg = 0f),
        BrushCatalogEntry("marker", "Marker", "Marker", BrushCategory.SKETCH, "Smooth layering alcohol chisel & bullet marker.", NativeEngineBridge.BRUSH_MARKER, NativeEngineBridge.KERNEL_CHISEL_MARKER, 32f, 0.66f, 0.88f, 0.042f, 0f, 0.06f, 0.84f, 0.06f, defaultRoundness = 0.44f, defaultAngleDeg = -34f),

        // --- PAINTING & WATERCOLOR ---
        BrushCatalogEntry("brush", "Round Brush", "Brush", BrushCategory.PAINT, "Loaded studio painterly round brush with silky pressure taper.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_ROUND, 28f, 0.96f, 0.78f, 0.044f, 0f, 0.44f, 0.92f, 0.04f, defaultRoundness = 0.96f),
        BrushCatalogEntry("acrylic", "Acrylic", "Acrylic", BrushCategory.PAINT, "Opaque hog-bristle acrylic flat with crisp parallel tracks.", NativeEngineBridge.BRUSH_ACRYLIC, NativeEngineBridge.KERNEL_ACRYLIC_FLAT, 38f, 0.97f, 0.84f, 0.044f, 0f, 0.14f, 0.95f, 0.24f, 0.26f, true, defaultRoundness = 0.68f, defaultPaintLoad = 0.95f),
        BrushCatalogEntry("oil", "Oil Paint", "Oil", BrushCategory.PAINT, "Domed filbert bristle brush with Kubelka-Munk pigment mixing.", NativeEngineBridge.BRUSH_OIL, NativeEngineBridge.KERNEL_OIL_BRISTLE, 38f, 0.96f, 0.78f, 0.046f, 0.01f, 0.18f, 0.94f, 0.28f, 0.72f, true, defaultRoundness = 0.76f, defaultPaintLoad = 0.94f),
        BrushCatalogEntry("paletteKnife", "Palette Knife", "Knife", BrushCategory.PAINT, "Beveled steel trowel blade with impasto ridges and scrapes.", NativeEngineBridge.BRUSH_OIL, NativeEngineBridge.KERNEL_PALETTE_KNIFE, 48f, 0.97f, 0.94f, 0.036f, 0f, 0.08f, 0.94f, 0.24f, 0.68f, true, defaultRoundness = 0.38f, defaultPaintLoad = 0.92f),
        BrushCatalogEntry("water", "Watercolor", "Water", BrushCategory.PAINT, "Luminous wet watercolor wash with live capillary blooms.", NativeEngineBridge.BRUSH_WATERCOLOR, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 48f, 0.56f, 0.32f, 0.082f, 0.02f, 0.18f, 0.60f, 0.42f, 0.62f, true, defaultRoundness = 0.92f, defaultAngleJitter = 0.85f, defaultGranulationDensity = 0.50f, defaultWetEdgeBleedRadius = 0.56f),
        BrushCatalogEntry("clear_water", "Clear Water", "H2O", BrushCategory.PAINT, "Pre-wet puddles & reactivate settled watercolor pigment.", NativeEngineBridge.BRUSH_CLEAR_WATER, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 64f, 0.72f, 0.26f, 0.082f, 0.01f, 0.14f, 0.72f, 0.26f, 0.96f, false, defaultRoundness = 0.96f, defaultAngleJitter = 0.90f),
        BrushCatalogEntry("water_lift", "Water Lift", "Lift", BrushCategory.PAINT, "Blot & lift soft highlights off paper peaks.", NativeEngineBridge.BRUSH_WATER_LIFT, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 44f, 0.56f, 0.24f, 0.076f, 0.01f, 0.22f, 0.56f, 0.40f, 0.54f, false, defaultRoundness = 0.94f, defaultAngleJitter = 0.85f),
        BrushCatalogEntry("airbrush", "Airbrush", "Airbrush", BrushCategory.PAINT, "Silky feathered spray cone for seamless atmospheric gradients.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_AIRBRUSH_MIST, 76f, 0.52f, 0.08f, 0.075f, 0.0f, 0.14f, 0.44f, 0.0f),
        BrushCatalogEntry("splatter", "Splatter", "Splatter", BrushCategory.PAINT, "Organic multi-droplet ink & watercolor flicks.", NativeEngineBridge.BRUSH_SPLATTER, NativeEngineBridge.KERNEL_SPLATTER_DROPS, 48f, 0.92f, 0.88f, 0.56f, 0.68f, 0.0f, 0.90f, 0.04f, defaultAngleJitter = 1.0f, defaultSizeJitter = 0.55f, defaultOpacityJitter = 0.26f),

        // --- UTILITIES ---
        BrushCatalogEntry("blend", "Smudge", "Smudge", BrushCategory.PAINT, "Silky smudge & pigment blender.", NativeEngineBridge.BRUSH_SMUDGE, NativeEngineBridge.KERNEL_ROUND, 40f, 0.74f, 0.30f, 0.065f, 0f, 0.14f, 0.78f, 0.08f, defaultWetMix = 0.78f, defaultKmMix = true, isUtility = true),
        BrushCatalogEntry("eraser", "Eraser", "Eraser", BrushCategory.SKETCH, "Clean anti-aliased active-layer eraser.", NativeEngineBridge.BRUSH_ERASER, NativeEngineBridge.KERNEL_ROUND, 36f, 1.0f, 0.88f, 0.055f, 0f, 0.08f, 1.0f, 0.0f, isUtility = true),
    )

    val BRUSH_BY_ID: Map<String, BrushCatalogEntry> = ALL_BRUSHES.associateBy { it.id }

    private val LEGACY_BRUSH_ALIASES: Map<String, String> = mapOf(
        "rotring" to "pen",
        "watercolor" to "water",
        "waterSurface" to "water",
        "oil_paint" to "oil",
        "calligraphy" to "ink",
        "gouache" to "acrylic",
        "pencil_4b" to "pencil",
        "charcoal_vine" to "charcoal",
        "cloud_brush" to "airbrush",
        "clouds" to "airbrush",
        "smoke" to "airbrush",
        "light" to "airbrush",
        "fire" to "airbrush",
        "bokeh" to "airbrush",
        "bubbles" to "airbrush",
        "sparkles" to "airbrush",
        "foliage" to "brush",
        "grass" to "brush",
        "leaves" to "brush",
        "flowers" to "brush",
        "bark" to "brush",
        "hair" to "brush",
        "fur" to "brush",
        "feathers" to "brush",
        "scales" to "brush",
        "spots" to "brush",
        "skin" to "airbrush",
        "sand" to "splatter",
        "snow" to "splatter",
        "rain" to "splatter",
    )

    fun normalizeBrushId(rawId: String): String {
        val trimmed = rawId.trim()
        if (BRUSH_BY_ID.containsKey(trimmed)) return trimmed
        return LEGACY_BRUSH_ALIASES[trimmed] ?: "pencil"
    }

    fun getBrush(id: String): BrushCatalogEntry =
        BRUSH_BY_ID[id] ?: BRUSH_BY_ID[LEGACY_BRUSH_ALIASES[id]] ?: ALL_BRUSHES.first()

    private val BEGINNER_IDS = setOf(
        "pencil", "pen", "charcoal", "pastel", "crayon", "ink", "marker",
        "brush", "acrylic", "oil", "water", "clear_water", "water_lift", "airbrush", "eraser",
    )
    private val CASUAL_IDS = BEGINNER_IDS + setOf("paletteKnife", "splatter", "blend")
    private val PRO_IDS = ALL_BRUSHES.map { it.id }.toSet()
    private val ADVANCED_IDS = ALL_BRUSHES.map { it.id }.toSet()

    fun getModeProfile(mode: ArtistMode, cleanMode: Boolean): ArtistModeProfile {
        val base = when (mode) {
            ArtistMode.BEGINNER -> ArtistModeProfile(
                mode, BEGINNER_IDS, showBlendUtility = false, showSelection = false,
                showSmoothing = false, showBrushStudio = false, showBlendModes = false,
                showAlphaLockClip = false, showLayerMerge = false, showPaperTextures = false,
                showEffects = false, showColorHarmonies = false, showPaintMixer = false,
                showHexInput = false, showPrecisionShapes = false, showLiquify = false,
                showTimelapse = false, showAnimationAssist = false, showQuickMenu = false,
                showCanvasUpscale = false, showSPenControls = false,
            )
            ArtistMode.CASUAL -> ArtistModeProfile(
                mode, CASUAL_IDS, showBlendUtility = true, showSelection = true,
                showSmoothing = true, showBrushStudio = false, showBlendModes = true,
                showAlphaLockClip = true, showLayerMerge = true, showPaperTextures = true,
                showEffects = true, showColorHarmonies = true, showPaintMixer = true,
                showHexInput = false, showPrecisionShapes = true, showLiquify = false,
                showTimelapse = true, showAnimationAssist = false, showQuickMenu = true,
                showCanvasUpscale = false, showSPenControls = true,
            )
            ArtistMode.PRO -> ArtistModeProfile(
                mode, PRO_IDS, showBlendUtility = true, showSelection = true,
                showSmoothing = true, showBrushStudio = true, showBlendModes = true,
                showAlphaLockClip = true, showLayerMerge = true, showPaperTextures = true,
                showEffects = true, showColorHarmonies = true, showPaintMixer = true,
                showHexInput = true, showPrecisionShapes = true, showLiquify = true,
                showTimelapse = true, showAnimationAssist = true, showQuickMenu = true,
                showCanvasUpscale = false, showSPenControls = true,
            )
            ArtistMode.ADVANCED -> ArtistModeProfile(
                mode, ADVANCED_IDS, showBlendUtility = true, showSelection = true,
                showSmoothing = true, showBrushStudio = true, showBlendModes = true,
                showAlphaLockClip = true, showLayerMerge = true, showPaperTextures = true,
                showEffects = true, showColorHarmonies = true, showPaintMixer = true,
                showHexInput = true, showPrecisionShapes = true, showLiquify = true,
                showTimelapse = true, showAnimationAssist = true, showQuickMenu = true,
                showCanvasUpscale = true, showSPenControls = true,
            )
        }
        if (!cleanMode) return base
        val cleanBrushes = BEGINNER_IDS + if (base.showBlendUtility) setOf("blend") else emptySet()
        return base.copy(
            allowedBrushIds = cleanBrushes,
            showSmoothing = false,
            showBrushStudio = false,
            showAlphaLockClip = false,
            showEffects = false,
            showColorHarmonies = false,
            showPaintMixer = false,
            showHexInput = false,
            showPrecisionShapes = false,
            showLiquify = false,
            showTimelapse = false,
            showAnimationAssist = false,
            showCanvasUpscale = false,
        )
    }

    val DEFAULT_DOCK_SLOTS = listOf("pencil", "pen", "marker", "eraser", "blend")

    // Exact 8 non-overlapping curated families matching webapp SKETCHES_STROKE_FAMILIES
    val STUDIO_FAMILIES: List<StudioBrushFamily> = listOf(
        StudioBrushFamily(
            id = "pencils",
            title = "Pencils",
            iconKind = "pencil",
            defaultPresetId = "pencil_fluffy",
            presets = listOf(
                BrushVariantPreset("pencil_fluffy", "pencil", "Fluffy Pencil", sizeScale = 1.0f, opacity = 0.88f, hardness = 0.44f, spacing = 0.068f, scatter = 0.05f, grain = 0.72f, taper = 0.28f, roundness = 0.84f, angleJitter = 0.80f, glyphKind = "hatchedCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_mech", "pencil", "0.5 Mech Lead", sizeScale = 0.28f, opacity = 0.92f, hardness = 0.88f, spacing = 0.048f, scatter = 0.0f, grain = 0.26f, taper = 0.14f, roundness = 0.98f, angleJitter = 0.12f, glyphKind = "filledDot", previewShape = "sCurve"),
                BrushVariantPreset("pencil_2h", "pencil", "2H Hard Lead", sizeScale = 0.40f, opacity = 0.62f, hardness = 0.84f, spacing = 0.052f, scatter = 0.0f, grain = 0.44f, taper = 0.24f, roundness = 0.94f, angleJitter = 0.28f, glyphKind = "smallCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_hb", "pencil", "HB Classic", sizeScale = 0.56f, opacity = 0.86f, hardness = 0.74f, spacing = 0.054f, scatter = 0.0f, grain = 0.58f, taper = 0.28f, roundness = 0.90f, angleJitter = 0.45f, glyphKind = "mediumCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_2b", "pencil", "2B Sketch", sizeScale = 0.90f, opacity = 0.92f, hardness = 0.62f, spacing = 0.056f, scatter = 0.0f, grain = 0.64f, taper = 0.26f, roundness = 0.84f, angleJitter = 0.55f, glyphKind = "mediumCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_4b", "pencil", "4B Soft", sizeScale = 1.25f, opacity = 0.90f, hardness = 0.52f, spacing = 0.058f, scatter = 0.02f, grain = 0.70f, taper = 0.24f, roundness = 0.80f, angleJitter = 0.62f, glyphKind = "largeCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_6b", "pencil", "6B Shading", sizeScale = 1.70f, opacity = 0.86f, hardness = 0.42f, spacing = 0.062f, scatter = 0.03f, grain = 0.76f, taper = 0.20f, roundness = 0.72f, angleJitter = 0.68f, glyphKind = "scallopedCircle", previewShape = "sCurve"),
                BrushVariantPreset("pencil_flat", "pencil", "Flat Shader", sizeScale = 1.60f, opacity = 0.80f, hardness = 0.64f, spacing = 0.050f, scatter = 0.01f, grain = 0.68f, taper = 0.14f, roundness = 0.34f, angleDeg = -32f, glyphKind = "broadChisel", previewShape = "flatChisel"),
            ),
        ),
        StudioBrushFamily(
            id = "sketching",
            title = "Sketching",
            iconKind = "rotring",
            defaultPresetId = "pen_03",
            presets = listOf(
                BrushVariantPreset("pen_03", "pen", "Technical 0.3", sizeScale = 0.72f, opacity = 0.99f, hardness = 0.96f, spacing = 0.032f, grain = 0.0f, taper = 0.06f, roundness = 1.0f, glyphKind = "filledDot", previewShape = "sCurve"),
                BrushVariantPreset("pen_08", "pen", "Sketch Fineliner", sizeScale = 1.35f, opacity = 0.98f, hardness = 0.92f, spacing = 0.036f, grain = 0.08f, taper = 0.14f, roundness = 1.0f, glyphKind = "smallCircle", previewShape = "sCurve"),
                BrushVariantPreset("pen_ballpoint", "pen", "Ballpoint Pen", sizeScale = 1.05f, opacity = 0.84f, hardness = 0.86f, spacing = 0.042f, grain = 0.22f, taper = 0.32f, roundness = 0.96f, glyphKind = "mediumCircle", previewShape = "doubleTaper"),
                BrushVariantPreset("sketch_charcoal", "charcoal", "Gesture Charcoal", sizeScale = 0.80f, opacity = 0.84f, hardness = 0.54f, spacing = 0.056f, grain = 0.72f, taper = 0.28f, roundness = 0.80f, angleJitter = 0.58f, glyphKind = "chamferSquare", previewShape = "charcoal"),
            ),
        ),
        StudioBrushFamily(
            id = "pastels",
            title = "Pastels",
            iconKind = "pastel",
            defaultPresetId = "pastel_soft",
            presets = listOf(
                BrushVariantPreset("pastel_soft", "pastel", "Soft Pastel", sizeScale = 1.35f, opacity = 0.82f, hardness = 0.42f, spacing = 0.060f, scatter = 0.04f, grain = 0.68f, taper = 0.16f, roundness = 0.94f, angleJitter = 0.24f, glyphKind = "largeCircle", previewShape = "pastel"),
                BrushVariantPreset("pastel_oil", "pastel", "Oil Pastel", sizeScale = 1.05f, opacity = 0.96f, hardness = 0.80f, spacing = 0.054f, grain = 0.52f, taper = 0.10f, defaultWetMix = 0.16f, defaultKmMix = true, roundness = 0.86f, angleJitter = 0.28f, glyphKind = "octagon", previewShape = "pastel"),
                BrushVariantPreset("charcoal_vine", "charcoal", "Vine Charcoal", sizeScale = 1.15f, opacity = 0.84f, hardness = 0.48f, spacing = 0.062f, scatter = 0.05f, grain = 0.74f, taper = 0.22f, roundness = 0.84f, angleJitter = 0.55f, glyphKind = "scallopedCircle", previewShape = "charcoal"),
                BrushVariantPreset("pastel_conte", "crayon", "Conté Crayon", sizeScale = 0.95f, opacity = 0.90f, hardness = 0.78f, spacing = 0.052f, grain = 0.62f, taper = 0.12f, roundness = 0.48f, angleDeg = -28f, glyphKind = "smallChisel", previewShape = "flatChisel"),
            ),
        ),
        StudioBrushFamily(
            id = "inking",
            title = "Inking",
            iconKind = "ink",
            defaultPresetId = "ink_gpen",
            presets = listOf(
                BrushVariantPreset("ink_gpen", "ink", "G-Pen Dip", sizeScale = 0.78f, opacity = 1.0f, hardness = 0.97f, spacing = 0.024f, grain = 0.0f, taper = 0.82f, roundness = 0.96f, glyphKind = "taperedDrop", previewShape = "doubleTaper"),
                BrushVariantPreset("ink_brush", "ink", "Brush Pen", sizeScale = 1.15f, opacity = 1.0f, hardness = 0.95f, spacing = 0.026f, grain = 0.0f, taper = 0.86f, roundness = 0.94f, glyphKind = "wideDrop", previewShape = "doubleTaper"),
                BrushVariantPreset("ink_calligraphy", "ink", "Calligraphy Nib", sizeScale = 1.25f, opacity = 1.0f, hardness = 0.97f, spacing = 0.024f, grain = 0.0f, taper = 0.24f, roundness = 0.28f, angleDeg = -38f, glyphKind = "broadChisel", previewShape = "flatChisel"),
                BrushVariantPreset("ink_sumi", "ink", "Dry Sumi", sizeScale = 1.40f, opacity = 0.94f, hardness = 0.82f, spacing = 0.044f, grain = 0.58f, taper = 0.76f, roundness = 0.88f, glyphKind = "diagonalHatch", previewShape = "dryBrush"),
            ),
        ),
        StudioBrushFamily(
            id = "markers",
            title = "Markers",
            iconKind = "marker",
            defaultPresetId = "marker_chisel",
            presets = listOf(
                BrushVariantPreset("marker_chisel", "marker", "Chisel Marker", sizeScale = 1.15f, opacity = 0.66f, hardness = 0.92f, spacing = 0.036f, flow = 0.82f, grain = 0.06f, taper = 0.04f, roundness = 0.36f, angleDeg = -34f, glyphKind = "broadChisel", previewShape = "markerChisel"),
                BrushVariantPreset("marker_bullet", "marker", "Bullet Marker", sizeScale = 0.78f, opacity = 0.78f, hardness = 0.88f, spacing = 0.040f, flow = 0.86f, grain = 0.04f, taper = 0.08f, roundness = 0.96f, angleDeg = 0f, glyphKind = "mediumCircle", previewShape = "markerBullet"),
                BrushVariantPreset("marker_highlight", "marker", "Highlighter", sizeScale = 1.70f, opacity = 0.34f, hardness = 0.94f, spacing = 0.038f, flow = 0.72f, grain = 0.0f, taper = 0.0f, roundness = 0.32f, angleDeg = -16f, glyphKind = "smallChisel", previewShape = "markerChisel"),
            ),
        ),
        StudioBrushFamily(
            id = "painting",
            title = "Painting",
            iconKind = "paint",
            defaultPresetId = "paint_round",
            presets = listOf(
                BrushVariantPreset("paint_round", "brush", "Round Brush", sizeScale = 1.0f, opacity = 0.96f, hardness = 0.80f, spacing = 0.042f, flow = 0.92f, grain = 0.06f, taper = 0.44f, defaultWetMix = 0.22f, defaultKmMix = true, roundness = 0.96f, glyphKind = "largeCircle", previewShape = "doubleTaper"),
                BrushVariantPreset("acrylic_flat", "acrylic", "Flat Acrylic", sizeScale = 1.12f, opacity = 0.98f, hardness = 0.88f, spacing = 0.044f, flow = 0.95f, grain = 0.28f, taper = 0.12f, defaultWetMix = 0.26f, defaultKmMix = true, roundness = 0.68f, paintLoad = 0.95f, glyphKind = "squareBox", previewShape = "bristle"),
                BrushVariantPreset("oil_bristle", "oil", "Oil Filbert", sizeScale = 1.10f, opacity = 0.96f, hardness = 0.80f, spacing = 0.046f, flow = 0.93f, grain = 0.26f, taper = 0.18f, defaultWetMix = 0.74f, defaultKmMix = true, roundness = 0.82f, paintLoad = 0.94f, glyphKind = "leafEye", previewShape = "bristle"),
                BrushVariantPreset("oil_impasto", "oil", "Impasto Bristle", sizeScale = 1.35f, opacity = 0.99f, hardness = 0.88f, spacing = 0.042f, flow = 0.97f, grain = 0.34f, taper = 0.14f, defaultWetMix = 0.80f, defaultKmMix = true, roundness = 0.66f, paintLoad = 0.98f, glyphKind = "doubleSquares", previewShape = "bristle"),
                BrushVariantPreset("oil_glaze", "oil", "Oil Glaze", sizeScale = 1.45f, opacity = 0.44f, hardness = 0.60f, spacing = 0.048f, flow = 0.48f, grain = 0.22f, taper = 0.22f, defaultWetMix = 0.60f, defaultKmMix = true, roundness = 0.92f, paintLoad = 0.86f, glyphKind = "leafEye", previewShape = "fade"),
                BrushVariantPreset("acrylic_dry", "acrylic", "Dry Brush", sizeScale = 1.25f, opacity = 0.92f, hardness = 0.90f, spacing = 0.052f, flow = 0.82f, grain = 0.60f, taper = 0.18f, defaultWetMix = 0.04f, defaultKmMix = true, roundness = 0.74f, paintLoad = 0.48f, glyphKind = "diagonalHatch", previewShape = "dryBrush"),
                BrushVariantPreset("paint_knife", "paletteKnife", "Palette Knife", sizeScale = 1.05f, opacity = 0.98f, hardness = 0.95f, spacing = 0.032f, flow = 0.95f, grain = 0.24f, taper = 0.06f, defaultWetMix = 0.56f, defaultKmMix = true, roundness = 0.36f, angleDeg = 14f, paintLoad = 0.94f, glyphKind = "wedgeTriangle", previewShape = "paletteKnife"),
            ),
        ),
        StudioBrushFamily(
            id = "watercolor",
            title = "Watercolor",
            iconKind = "water",
            defaultPresetId = "water_wash",
            presets = listOf(
                BrushVariantPreset("water_clear", "clear_water", "Clear Water", sizeScale = 1.08f, opacity = 0.74f, hardness = 0.24f, spacing = 0.072f, flow = 0.74f, grain = 0.24f, taper = 0.14f, defaultWetMix = 0.96f, defaultKmMix = false, roundness = 0.96f, angleJitter = 1.0f, glyphKind = "tallDroplet", previewShape = "clearWater"),
                BrushVariantPreset("water_lift_soft", "water_lift", "Water Lift", sizeScale = 1.0f, opacity = 0.56f, hardness = 0.24f, spacing = 0.072f, flow = 0.54f, grain = 0.36f, taper = 0.22f, defaultWetMix = 0.74f, defaultKmMix = false, roundness = 0.94f, angleJitter = 0.95f, glyphKind = "tallDroplet", previewShape = "waterLift"),
                BrushVariantPreset("water_wash", "water", "Wet Wash", sizeScale = 1.16f, opacity = 0.58f, hardness = 0.36f, spacing = 0.066f, flow = 0.62f, grain = 0.40f, taper = 0.20f, defaultWetMix = 0.86f, defaultKmMix = true, roundness = 0.94f, angleJitter = 0.90f, granulationDensity = 0.44f, wetEdgeBleedRadius = 0.56f, glyphKind = "droplet", previewShape = "watercolorWash"),
                BrushVariantPreset("water_bloom", "water", "Soft Bloom", sizeScale = 1.58f, opacity = 0.46f, hardness = 0.14f, spacing = 0.074f, flow = 0.54f, grain = 0.30f, taper = 0.16f, defaultWetMix = 0.96f, defaultKmMix = true, roundness = 0.96f, angleJitter = 1.0f, granulationDensity = 0.34f, wetEdgeBleedRadius = 0.90f, glyphKind = "tallDroplet", previewShape = "watercolorBloom"),
                BrushVariantPreset("water_gran", "water", "Granulation", sizeScale = 1.04f, opacity = 0.66f, hardness = 0.38f, spacing = 0.064f, flow = 0.68f, grain = 0.88f, taper = 0.18f, defaultWetMix = 0.86f, defaultKmMix = true, roundness = 0.90f, angleJitter = 0.95f, granulationDensity = 0.92f, wetEdgeBleedRadius = 0.62f, glyphKind = "dottedCluster", previewShape = "watercolorGran"),
                BrushVariantPreset("water_liner", "water", "Detail Liner", sizeScale = 0.36f, opacity = 0.86f, hardness = 0.78f, spacing = 0.042f, flow = 0.84f, grain = 0.18f, taper = 0.58f, defaultWetMix = 0.42f, defaultKmMix = true, roundness = 0.96f, granulationDensity = 0.18f, wetEdgeBleedRadius = 0.18f, glyphKind = "wideDropRight", previewShape = "watercolorLiner"),
            ),
        ),
        StudioBrushFamily(
            id = "airbrush",
            title = "Airbrush",
            iconKind = "airbrush",
            defaultPresetId = "air_soft",
            presets = listOf(
                BrushVariantPreset("air_soft", "airbrush", "Soft Airbrush", sizeScale = 1.12f, opacity = 0.58f, hardness = 0.08f, spacing = 0.075f, flow = 0.44f, grain = 0.0f, taper = 0.14f, glyphKind = "mediumCircle", previewShape = "fade"),
                BrushVariantPreset("air_grain", "airbrush", "Grain Spray", sizeScale = 1.0f, opacity = 0.74f, hardness = 0.32f, spacing = 0.11f, scatter = 0.16f, flow = 0.54f, grain = 0.46f, taper = 0.12f, angleJitter = 1.0f, sizeJitter = 0.24f, glyphKind = "stippleDots", previewShape = "fade"),
                BrushVariantPreset("air_splatter", "splatter", "Splatter", sizeScale = 0.96f, opacity = 0.92f, hardness = 0.90f, spacing = 0.56f, scatter = 0.78f, flow = 0.90f, grain = 0.0f, taper = 0.0f, angleJitter = 1.0f, sizeJitter = 0.72f, opacityJitter = 0.30f, glyphKind = "softStar", previewShape = "stipple"),
            ),
        ),
    )

    val SMUDGE_PRESETS: List<BrushVariantPreset> = listOf(
        BrushVariantPreset("blend_smudge", "blend", "Smudge", sizeScale = 1.0f, opacity = 0.74f, hardness = 0.30f, spacing = 0.065f, flow = 0.78f, grain = 0.08f, taper = 0.14f, defaultWetMix = 0.78f, defaultKmMix = true, glyphKind = "droplet", previewShape = "smudge"),
        BrushVariantPreset("blend_soften", "blend", "Soften Blur", sizeScale = 1.25f, opacity = 0.52f, hardness = 0.10f, spacing = 0.072f, flow = 0.58f, grain = 0.0f, taper = 0.12f, defaultWetMix = 0.55f, defaultKmMix = true, glyphKind = "mediumCircle", previewShape = "smudge"),
        BrushVariantPreset("blend_water", "blend", "Water Blend", sizeScale = 1.35f, opacity = 0.66f, hardness = 0.22f, spacing = 0.078f, flow = 0.68f, grain = 0.26f, taper = 0.16f, defaultWetMix = 0.92f, defaultKmMix = true, glyphKind = "tallDroplet", previewShape = "watercolorWash"),
        BrushVariantPreset("blend_grain", "blend", "Grain Rub", sizeScale = 1.10f, opacity = 0.70f, hardness = 0.42f, spacing = 0.068f, flow = 0.72f, grain = 0.64f, taper = 0.14f, defaultWetMix = 0.62f, defaultKmMix = true, glyphKind = "hatchedCircle", previewShape = "smudge"),
    )

    val ERASER_PRESETS: List<BrushVariantPreset> = listOf(
        BrushVariantPreset("eraser_hard", "eraser", "Hard Clean", sizeScale = 1.0f, opacity = 1.0f, hardness = 0.92f, spacing = 0.048f, flow = 1.0f, grain = 0.0f, taper = 0.08f, glyphKind = "squareBox", previewShape = "eraser"),
        BrushVariantPreset("eraser_soft", "eraser", "Soft Airbrush", sizeScale = 1.30f, opacity = 0.78f, hardness = 0.12f, spacing = 0.065f, flow = 0.76f, grain = 0.0f, taper = 0.12f, glyphKind = "mediumCircle", previewShape = "eraser"),
        BrushVariantPreset("eraser_kneaded", "eraser", "Kneaded Rubber", sizeScale = 1.40f, opacity = 0.48f, hardness = 0.24f, spacing = 0.065f, flow = 0.50f, grain = 0.28f, taper = 0.16f, glyphKind = "scallopedCircle", previewShape = "eraser"),
        BrushVariantPreset("eraser_grain", "eraser", "Textured Grain", sizeScale = 1.15f, opacity = 0.86f, hardness = 0.52f, spacing = 0.060f, flow = 0.84f, grain = 0.66f, taper = 0.12f, glyphKind = "hatchedCircle", previewShape = "eraser"),
    )

    val ALL_PRESETS: List<BrushVariantPreset> = STUDIO_FAMILIES.flatMap { it.presets } + SMUDGE_PRESETS + ERASER_PRESETS

    val PRESET_BY_ID: Map<String, BrushVariantPreset> = ALL_PRESETS.associateBy { it.id }

    fun getPreset(id: String?): BrushVariantPreset? = if (id.isNullOrBlank()) null else PRESET_BY_ID[id]

    // Derived per-brush map so existing callers of VARIANTS_BY_BRUSH_ID / variantsFor keep working cleanly
    val VARIANTS_BY_BRUSH_ID: Map<String, List<BrushVariantPreset>> =
        ALL_PRESETS.groupBy { it.parentBrushId }

    fun variantsFor(brushId: String): List<BrushVariantPreset> = VARIANTS_BY_BRUSH_ID[brushId].orEmpty()

    // Exact 6 Gradient Map Presets from src/types/layerTypes.ts
    val GRADIENT_PRESETS: List<GradientPresetInfo> = listOf(
        GradientPresetInfo(0, "sunset", "Sunset Gold", listOf(0xFF1C1033.toInt(), 0xFF9D2B5C.toInt(), 0xFFF27D3B.toInt(), 0xFFFFE8A3.toInt())),
        GradientPresetInfo(1, "cinema", "Teal & Amber", listOf(0xFF0A1926.toInt(), 0xFF16536E.toInt(), 0xFFD97B48.toInt(), 0xFFFCE4B6.toInt())),
        GradientPresetInfo(2, "neon", "Cyber Neon", listOf(0xFF0B0F2E.toInt(), 0xFF5B21B6.toInt(), 0xFFEC4899.toInt(), 0xFF38BDF8.toInt())),
        GradientPresetInfo(3, "noir", "Noir Ink", listOf(0xFF090A0F.toInt(), 0xFF2E3446.toInt(), 0xFF94A3B8.toInt(), 0xFFF8FAFC.toInt())),
        GradientPresetInfo(4, "forest", "Emerald Mist", listOf(0xFF0C1C16.toInt(), 0xFF1B4D3E.toInt(), 0xFF679B74.toInt(), 0xFFE8F3DC.toInt())),
        GradientPresetInfo(5, "sepia", "Warm Sepia", listOf(0xFF1A120B.toInt(), 0xFF5C3A21.toInt(), 0xFFB88454.toInt(), 0xFFF5E6CC.toInt())),
    )

    // 12 Full v1.0.35 Pixel Effects
    val EFFECTS: List<EffectDescriptor> = listOf(
        EffectDescriptor(NativeEngineBridge.EFFECT_INVERT, "Invert", "Invert RGB colors on the active layer."),
        EffectDescriptor(NativeEngineBridge.EFFECT_DARKEN, "Darken", "Deepen midtones and shadows.", true, "Amount", 0.05f, 0.8f, 0.25f),
        EffectDescriptor(NativeEngineBridge.EFFECT_LIGHTEN, "Lighten", "Lift shadows and brighten highlights.", true, "Amount", 0.05f, 0.8f, 0.25f),
        EffectDescriptor(NativeEngineBridge.EFFECT_GRAYSCALE, "Grayscale", "Convert pigment to clean tonal values."),
        EffectDescriptor(NativeEngineBridge.EFFECT_SEPIA, "Sepia", "Apply warm archival sepia tone.", true, "Strength", 0.1f, 1.0f, 0.85f),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_ADJUST, "HSL / Adjust", "Brightness, contrast, saturation & hue.",
            hasP0 = true, p0Label = "Bright", p0Min = -60f, p0Max = 60f, p0Default = 0f,
            hasP1 = true, p1Label = "Contrast", p1Min = -60f, p1Max = 60f, p1Default = 10f,
            hasP2 = true, p2Label = "Sat", p2Min = -100f, p2Max = 100f, p2Default = 12f,
            hasP3 = true, p3Label = "Hue", p3Min = -180f, p3Max = 180f, p3Default = 0f,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_GRADIENT_MAP, "Gradient Map", "Map luminance through a curated ramp.",
            hasP0 = true, p0Label = "Mix", p0Min = 0.1f, p0Max = 1.0f, p0Default = 0.78f,
            usesGradientPreset = true,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_GAUSSIAN_BLUR, "Gaussian Blur", "Fast 3-pass separable blur.",
            hasP0 = true, p0Label = "Radius", p0Min = 1f, p0Max = 28f, p0Default = 6f,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_RELIEF_HQ, "Relief HQ", "3D Sobel Blinn-Phong impasto lighting.",
            hasP0 = true, p0Label = "Depth", p0Min = 2f, p0Max = 24f, p0Default = 10f,
            hasP1 = true, p1Label = "Angle", p1Min = 0f, p1Max = 360f, p1Default = 45f,
            hasP2 = true, p2Label = "Gloss", p2Min = 0f, p2Max = 1f, p2Default = 0.45f,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_OIL_PAINT, "Oil Paint", "O(1) Kuwahara painterly brush filter.",
            hasP0 = true, p0Label = "Radius", p0Min = 2f, p0Max = 10f, p0Default = 4f,
            hasP1 = true, p1Label = "Intensity", p1Min = 0.1f, p1Max = 1f, p1Default = 0.85f,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_OIL_VARNISH, "Oil Varnish", "Golden gallery glaze & canvas grain.",
            hasP0 = true, p0Label = "Warmth", p0Min = 0f, p0Max = 1f, p0Default = 0.55f,
            hasP1 = true, p1Label = "Weave", p1Min = 0f, p1Max = 1f, p1Default = 0.40f,
            hasP2 = true, p2Label = "Impasto", p2Min = 0f, p2Max = 1f, p2Default = 0.35f,
        ),
        EffectDescriptor(
            NativeEngineBridge.EFFECT_SKETCHBOOK_PAPER, "Sketchbook Paper", "Paper tooth, fluffy edge & warmth.",
            hasP0 = true, p0Label = "Tooth", p0Min = 0f, p0Max = 1f, p0Default = 0.65f,
            hasP1 = true, p1Label = "Edge", p1Min = 0f, p1Max = 1f, p1Default = 0.35f,
            hasP2 = true, p2Label = "Warmth", p2Min = 0f, p2Max = 1f, p2Default = 0.50f,
        ),
    )

    // Exact 7 web app paper stocks (src/types/canvasTypes.ts PAPER_TEXTURE_PRESETS)
    val PAPER_STOCKS: List<PaperStockInfo> = listOf(
        PaperStockInfo(NativeEngineBridge.PAPER_SMOOTH, "Plain Smooth", "Zero grain digital surface"),
        PaperStockInfo(NativeEngineBridge.PAPER_SKETCH, "Fine Grain", "Subtle sketch paper tooth"),
        PaperStockInfo(NativeEngineBridge.PAPER_HOT_PRESS, "Hot-Press Cotton", "Silky smooth cotton rag"),
        PaperStockInfo(NativeEngineBridge.PAPER_COLD_PRESS, "Cold-Press Block", "Classic watercolor paper tooth"),
        PaperStockInfo(NativeEngineBridge.PAPER_ROUGH_TORCHON, "Rough Torchon", "Deep granulated watercolor grain"),
        PaperStockInfo(NativeEngineBridge.PAPER_CANVAS_WEAVE, "Linen Canvas", "Interlocking woven canvas threads"),
        PaperStockInfo(NativeEngineBridge.PAPER_LAID_CHARCOAL, "Laid Charcoal", "Classic ribbed charcoal & pastel paper"),
    )

    // Exact 12 web app canvas background presets (src/types/canvasTypes.ts CANVAS_BG_PRESETS)
    val CANVAS_BG_SWATCHES: List<CanvasBgSwatch> = listOf(
        CanvasBgSwatch(0xFFFFFFFF.toInt(), "White"),
        CanvasBgSwatch(0xFFF7F3EA.toInt(), "Warm Paper"),
        CanvasBgSwatch(0xFFE6DEC8.toInt(), "Linen Ground"),
        CanvasBgSwatch(0xFFE4D7C5.toInt(), "Kraft Tan"),
        CanvasBgSwatch(0xFF9C8268.toInt(), "Raw Umber"),
        CanvasBgSwatch(0xFFA36246.toInt(), "Burnt Sienna"),
        CanvasBgSwatch(0xFFE4ECF5.toInt(), "Cool Mist"),
        CanvasBgSwatch(0xFFDCE7DC.toInt(), "Sage"),
        CanvasBgSwatch(0xFF383C47.toInt(), "Slate"),
        CanvasBgSwatch(0xFF18181C.toInt(), "Charcoal"),
        CanvasBgSwatch(0xFF09090B.toInt(), "Midnight"),
        CanvasBgSwatch(0x00000000, "Clear", isTransparent = true),
    )

    val BG_SWATCHES: List<Int> = CANVAS_BG_SWATCHES
        .filter { !it.isTransparent }
        .map { it.argb }

    // Aspect-ratio canvas presets including Square, Portrait, Landscape, and 4K UHD
    val CANVAS_PRESETS: List<CanvasPresetInfo> = listOf(
        CanvasPresetInfo("square-hd", "Square", "1:1 · 2048×2048", 2048, 2048, "1:1"),
        CanvasPresetInfo("portrait-hd", "Portrait", "3:4 · 1536×2048", 1536, 2048, "3:4"),
        CanvasPresetInfo("landscape-hd", "Landscape", "4:3 · 2048×1536", 2048, 1536, "4:3"),
        CanvasPresetInfo("uhd-4k", "4K UHD", "16:9 · 3840×2160", 3840, 2160, "16:9"),
        CanvasPresetInfo("phone-wallpaper", "Phone Wallpaper", "9:16 · 1440×3200", 1440, 3200, "9:16"),
        CanvasPresetInfo("ultra-hd", "Ultra HD Poster", "3:4 · 3000×4000", 3000, 4000, "3:4"),
    )

    val SYMMETRY_LABELS = listOf("Off", "Vertical", "Horizontal", "Quadrant", "Radial 8")
    val PERSPECTIVE_LABELS = listOf("Off", "1-Point", "2-Point", "3-Point", "Isometric")
    val LIQUIFY_LABELS = listOf("Push", "Pinch", "Bloat", "Twirl CW", "Twirl CCW")
    val PRECISION_SHAPE_LABELS = listOf("Line", "Rect", "Ellipse", "Polygon", "Star", "Lin Grad", "Rad Grad")

    // Exact 20 Sketch Spark Prompts from src/utils/sketchPrompts.ts
    val SKETCH_PROMPT_CATEGORIES: List<SketchPromptCategory> = listOf(
        SketchPromptCategory("all", "All"),
        SketchPromptCategory("characters", "Characters"),
        SketchPromptCategory("worlds", "Cozy Worlds"),
        SketchPromptCategory("creatures", "Creatures"),
        SketchPromptCategory("still-life", "Still Life"),
        SketchPromptCategory("gesture", "Gesture"),
    )

    val SKETCH_PROMPTS: List<SketchPromptCard> = listOf(
        SketchPromptCard("midnight-ramen", "worlds", "Midnight Ramen Stall", "A rain-soaked corner ramen cart glowing with warm paper lanterns, steam curling into the cool indigo night and puddles mirroring neon reflections.", "Block in the dark rainy sky first, then carve out the warm lantern glow on a Screen or Add layer.", "Lantern Rain", listOf(0xFF181D36.toInt(), 0xFF2E4068.toInt(), 0xFFE85D3F.toInt(), 0xFFF7B955.toInt(), 0xFFF6EBDC.toInt()), 10),
        SketchPromptCard("teacup-fox", "creatures", "Sleepy Teacup Fox", "A tiny red fox curled up fast asleep inside an oversized hand-painted ceramic teacup, tail tucked over its nose while steam curls past its ears.", "Use big soft shapes for the curled tail and cup rim before adding delicate fur tufts.", "Autumn Ceramic", listOf(0xFF2B262B.toInt(), 0xFFD9643A.toInt(), 0xFFF2A950.toInt(), 0xFF5E8A8C.toInt(), 0xFFF7EFE4.toInt()), 5),
        SketchPromptCard("pocket-greenhouse", "worlds", "Pocket Watch Conservatory", "An antique brass pocket watch hinged open to reveal a miniature lush glass greenhouse overflowing with ferns, tiny mushrooms, and dappled sunlight.", "Sketch the ellipse of the open watch casing cleanly using Shapes, then let leaves spill past the border.", "Sunlit Moss", listOf(0xFF233329.toInt(), 0xFF4A7C59.toInt(), 0xFF99C27B.toInt(), 0xFFC99749.toInt(), 0xFFF4EAD5.toInt()), 10),
        SketchPromptCard("cloud-courier", "characters", "Skyline Courier", "A cheerful messenger wearing oversized flight goggles and a billowing scarf, balancing a stack of tied parcels while leaning into the wind.", "Exaggerate the line of action in the scarf and tilted shoulders to give the pose instant momentum.", "High Altitude", listOf(0xFF1F2D46.toInt(), 0xFF4E82B4.toInt(), 0xFFE5634D.toInt(), 0xFFF3C669.toInt(), 0xFFF5F2EB.toInt()), 5),
        SketchPromptCard("sunlit-citrus", "still-life", "Morning Citrus Table", "Half-peeled blood oranges and a clear glass of water sitting on a linen tablecloth with crisp morning window shadows stretching across the surface.", "Try mixing the warm orange shadow tones with a touch of cool blue using Kubelka-Munk mixing.", "Sicilian Morning", listOf(0xFF2A2429.toInt(), 0xFFC83E37.toInt(), 0xFFF28B30.toInt(), 0xFF7FA9B8.toInt(), 0xFFFAF3E6.toInt()), 5),
        SketchPromptCard("lantern-koi", "creatures", "Starlight Koi Pond", "Two patterned koi gliding slowly beneath floating lily pads and cherry blossom petals, ripples catching silver moonlight.", "Keep the water dark and velvety so a few crisp white ripple arcs read like real reflections.", "Moonlit Pond", listOf(0xFF132030.toInt(), 0xFF234C5E.toInt(), 0xFFE65C3B.toInt(), 0xFFF2B8C6.toInt(), 0xFFF4F1E8.toInt()), 10),
        SketchPromptCard("bookshop-cat", "worlds", "Rainy Window Bookshop", "A cluttered secondhand bookshop window seat piled with leather-bound stacks, a steaming mug, and a tabby cat watching raindrops race down the glass.", "Vary the heights and tilt angles of the book stacks so the silhouette feels lively and lived-in.", "Warm Study", listOf(0xFF261D1C.toInt(), 0xFF6F4132.toInt(), 0xFFC78A47.toInt(), 0xFF6C8A99.toInt(), 0xFFEFE3CE.toInt()), 10),
        SketchPromptCard("botanical-witch", "characters", "Herb Garden Alchemist", "A wide-brimmed sunhat draped in dried lavender and tiny glowing vials, framing a character carefully sketching a sprouting seedling.", "Let the wide hat brim cast a cool soft shadow across the eyes while keeping rim light warm along the shoulders.", "Pressed Lavender", listOf(0xFF2B2233.toInt(), 0xFF7E659C.toInt(), 0xFF5C8A68.toInt(), 0xFFE2A858.toInt(), 0xFFF6EFE6.toInt()), 10),
        SketchPromptCard("expressive-hands", "gesture", "Storytelling Hands", "Draw three quick hand poses on one canvas: holding a warm mug, pinching a paintbrush delicately, and reaching toward floating sparks.", "Start each hand as a simple mitten wedge before dividing the fingers—focus on rhythm over anatomy.", "Sanguine Chalk", listOf(0xFF2B2120.toInt(), 0xFF9E4735.toInt(), 0xFFD47E5B.toInt(), 0xFFE3BA95.toInt(), 0xFFF5ECE0.toInt()), 5),
        SketchPromptCard("retro-camera", "still-life", "Traveler's Film Camera", "A worn vintage rangefinder camera with brassed edges, a woven strap coiled beside a stack of stamped postcards and a compass.", "Use 2-Point Perspective guide lightly for crisp, effortless camera angles.", "Vintage Brass", listOf(0xFF1F2024.toInt(), 0xFF525864.toInt(), 0xFFB98743.toInt(), 0xFFC95642.toInt(), 0xFFEFE8D8.toInt()), 10),
        SketchPromptCard("sweater-red-panda", "creatures", "Knit Sweater Red Panda", "A cheerful red panda wearing a chunky oversized mustard cardigan, clutching a fresh acorn in crisp autumn leaves.", "Contrast the fuzzy soft edge of the fur with clean chunky stitch strokes on the knit sweater.", "Crisp Orchard", listOf(0xFF2D211D.toInt(), 0xFFB8462A.toInt(), 0xFFE3A43B.toInt(), 0xFF5E7C52.toInt(), 0xFFF7EFE2.toInt()), 5),
        SketchPromptCard("dynamic-leap", "gesture", "Mid-Air Silhouette", "Capture a dancer or skateboarder frozen at the very peak of a leap—focus purely on a bold, unmistakable silhouette and flowing clothing.", "Use a large flat brush at 100% opacity to nail the whole silhouette in under 60 seconds, then refine.", "Editorial Ink", listOf(0xFF16181F.toInt(), 0xFF3A4559.toInt(), 0xFFE85D3F.toInt(), 0xFFE9C46A.toInt(), 0xFFF4F1EA.toInt()), 2),
        SketchPromptCard("lighthouse-cove", "worlds", "Golden Hour Lighthouse", "A striped cliffside lighthouse catching the last warm rays of sunset while teal waves foam against jagged basalt rocks below.", "Push the sunset clouds warm coral-gold so the cool deep-teal ocean pops beside them.", "Coastal Dusk", listOf(0xFF182E3A.toInt(), 0xFF3B7A8C.toInt(), 0xFFE86A4A.toInt(), 0xFFF6B86C.toInt(), 0xFFF9F1E4.toInt()), 10),
        SketchPromptCard("mushroom-frog", "creatures", "Umbrella Tree Frog", "A glossy emerald tree frog perched calmly on a mossy twig, sheltering from summer rain underneath a spotted red toadstool cap.", "Add two tiny bright specular highlights on the frog's eyes to bring the whole sketch alive.", "Forest Dew", listOf(0xFF1C2B22.toInt(), 0xFF4F9A57.toInt(), 0xFFD94336.toInt(), 0xFFE9C96B.toInt(), 0xFFF2EFE6.toInt()), 5),
        SketchPromptCard("cafe-pastry", "still-life", "Bakery Corner Treat", "A flaky golden croissant dusted with powdered sugar beside a swirled latte art cup and a tiny brass spoon on a marble cafe table.", "Layer warm ochre, burnt sienna, and pale cream strokes with Gouache or Watercolor.", "Parisian Bakery", listOf(0xFF36241B.toInt(), 0xFF965A34.toInt(), 0xFFD99B52.toInt(), 0xFFC5B8AD.toInt(), 0xFFFBF6EE.toInt()), 5),
        SketchPromptCard("three-expressions", "characters", "Three-Face Expression Sheet", "Sketch the same original character in three bold moods side by side: delighted surprise, mischievous grin, and sleepy midnight yawn.", "Tilt the eyebrows and shoulders along with the mouth—expressions start in the whole head tilt.", "Studio Gouache", listOf(0xFF23202B.toInt(), 0xFF545B82.toInt(), 0xFFE8634B.toInt(), 0xFFF0B665.toInt(), 0xFFF6EFE8.toInt()), 5),
        SketchPromptCard("cloud-whale", "creatures", "Sunset Cloud Whale", "A gentle giant whale swimming gracefully through towering peach-and-violet cumulus clouds above a tiny distant sailboat.", "Keep the whale's belly warm peach from horizon bounce light and its back cool twilight violet.", "Skyward Dream", listOf(0xFF232142.toInt(), 0xFF5A558A.toInt(), 0xFFD87570.toInt(), 0xFFF7B787.toInt(), 0xFFFDF3E7.toInt()), 10),
        SketchPromptCard("shape-warmups", "gesture", "5-Shape Character Remix", "Drop three big loose colored blobs onto the canvas first, then ink playful characters directly inside those silhouettes.", "Don't erase the blobs—let unexpected proportions guide you into fresh designs.", "Playful Risograph", listOf(0xFF1D2233.toInt(), 0xFF2E7D8C.toInt(), 0xFFE85D3F.toInt(), 0xFFF2C14E.toInt(), 0xFFF7F3EA.toInt()), 2),
        SketchPromptCard("terracotta-shelf", "still-life", "Sunroom Plant Shelf", "A sunlit wooden shelf crowded with patterned terracotta pots, trailing vines, a watering can, and warm diagonal window light.", "Group leaves into light, midtone, and deep-shadow clusters instead of outlining every leaf.", "Sunroom Clay", listOf(0xFF263327.toInt(), 0xFF547D55.toInt(), 0xFFC76542.toInt(), 0xFFDF9D6B.toInt(), 0xFFF5ECDF.toInt()), 10),
        SketchPromptCard("winter-musician", "characters", "Street Corner Cellist", "A bundled-up musician in a long wool coat and beret playing a glowing warm-wood cello beneath a snow-dusted streetlamp.", "Contrast the cold blue-gray snow shadows against the rich amber varnish of the cello.", "Snow & Amber", listOf(0xFF1B2436.toInt(), 0xFF56708F.toInt(), 0xFFB65E32.toInt(), 0xFFE8B15E.toInt(), 0xFFF2F4F8.toInt()), 10),
    )
}
