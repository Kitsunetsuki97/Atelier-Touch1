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
)

enum class ArtistMode(val id: String, val label: String, val tagline: String, val summary: String) {
    BEGINNER("beginner", "Beginner", "Simple Sketchbook", "11 classic sketch & paint brushes, clean clutter-free menus."),
    CASUAL("casual", "Casual", "Everyday Studio", "18 sketch & paint brushes, smoothing, wet mix, blend modes & replay."),
    PRO("pro", "Pro", "Full Illustration", "44 illustration & FX brushes, layers, effects, liquify & animation."),
    ADVANCED("advanced", "Advanced", "Master Engine", "All 61+ texture & pattern brushes, Brush Studio, guides & 2× HD."),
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
    // 61 procedural brushes + 3 studio utilities (eraser, blend, fill handled as tools/utilities)
    val ALL_BRUSHES: List<BrushCatalogEntry> = listOf(
        // --- SKETCH (calibrated to webapp brushes.ts) ---
        BrushCatalogEntry("pencil", "Pencil", "Pencil", BrushCategory.SKETCH, "Porous graphite pencil with warm paper tooth & tilt shading.", NativeEngineBridge.BRUSH_PENCIL, NativeEngineBridge.KERNEL_PENCIL_GRAIN, 12f, 0.90f, 0.56f, 0.075f, 0.05f, 0.28f, 0.78f, 0.72f, defaultRoundness = 0.84f, defaultAngleJitter = 0.75f, defaultSizeJitter = 0.12f, defaultOpacityJitter = 0.14f),
        BrushCatalogEntry("pen", "Rotring", "Rotring", BrushCategory.SKETCH, "Precision technical pen with crisp ink lines.", NativeEngineBridge.BRUSH_ROTRING, NativeEngineBridge.KERNEL_TECHNICAL_INK, 6f, 0.98f, 0.96f, 0.055f, 0f, 0.16f, 1.0f, 0.0f),
        BrushCatalogEntry("ink", "Pen Brush", "Ink", BrushCategory.SKETCH, "Fluid calligraphy brush pen reactive to pressure.", NativeEngineBridge.BRUSH_CALLIGRAPHY, NativeEngineBridge.KERNEL_CALLIGRAPHY_NIB, 18f, 0.98f, 0.90f, 0.06f, 0f, 0.78f, 0.98f, 0.04f, defaultRoundness = 0.34f, defaultAngleDeg = -32f),
        BrushCatalogEntry("marker", "Felt Pen", "Marker", BrushCategory.SKETCH, "Smooth layering alcohol chisel marker.", NativeEngineBridge.BRUSH_MARKER, NativeEngineBridge.KERNEL_CHISEL_MARKER, 28f, 0.62f, 0.84f, 0.08f, 0f, 0.12f, 0.82f, 0.06f, defaultRoundness = 0.42f, defaultAngleDeg = -28f),
        BrushCatalogEntry("charcoal", "Charcoal", "Charcoal", BrushCategory.SKETCH, "Velvety compressed charcoal with dusty shading.", NativeEngineBridge.BRUSH_CHARCOAL, NativeEngineBridge.KERNEL_CHARCOAL_DUST, 32f, 0.82f, 0.44f, 0.095f, 0.06f, 0.32f, 0.76f, 0.78f, defaultRoundness = 0.78f, defaultAngleJitter = 0.85f, defaultSizeJitter = 0.14f, defaultOpacityJitter = 0.18f),
        BrushCatalogEntry("pastel", "Oil Pastel", "Pastel", BrushCategory.SKETCH, "Rich textured oil pastel with buttery tooth.", NativeEngineBridge.BRUSH_PASTEL, NativeEngineBridge.KERNEL_PASTEL_WAX, 28f, 0.86f, 0.56f, 0.09f, 0.04f, 0.24f, 0.84f, 0.72f, defaultRoundness = 0.76f, defaultAngleJitter = 0.55f, defaultSizeJitter = 0.08f),
        BrushCatalogEntry("crayon", "Crayon", "Crayon", BrushCategory.SKETCH, "Waxy paper-tooth dry crayon with organic edges.", NativeEngineBridge.BRUSH_PASTEL, NativeEngineBridge.KERNEL_CRAYON_ROUGH, 24f, 0.86f, 0.60f, 0.095f, 0.05f, 0.24f, 0.82f, 0.80f, defaultRoundness = 0.82f, defaultAngleJitter = 0.65f, defaultSizeJitter = 0.10f),

        // --- PAINT (calibrated to webapp brushes.ts) ---
        BrushCatalogEntry("brush", "Brush", "Brush", BrushCategory.PAINT, "Smooth studio round brush with pressure taper.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_ROUND, 26f, 0.92f, 0.68f, 0.08f, 0f, 0.52f, 0.90f, 0.10f),
        BrushCatalogEntry("water", "Watercolor", "Water", BrushCategory.PAINT, "Luminous wet watercolor wash with live capillary physics.", NativeEngineBridge.BRUSH_WATERCOLOR, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 44f, 0.56f, 0.28f, 0.10f, 0.03f, 0.24f, 0.58f, 0.48f, 0.58f, true, defaultRoundness = 0.88f, defaultAngleJitter = 0.60f),
        BrushCatalogEntry("clear_water", "Clear Water", "H2O", BrushCategory.PAINT, "Pre-wet puddles & reactivate settled watercolor pigment.", NativeEngineBridge.BRUSH_CLEAR_WATER, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 58f, 0.72f, 0.24f, 0.12f, 0.02f, 0.20f, 0.70f, 0.30f, 0.95f, false),
        BrushCatalogEntry("water_lift", "Thirsty Lift", "Lift", BrushCategory.PAINT, "Blot & lift soft highlights off paper peaks.", NativeEngineBridge.BRUSH_WATER_LIFT, NativeEngineBridge.KERNEL_WATERCOLOR_WASH, 40f, 0.65f, 0.30f, 0.12f, 0.02f, 0.25f, 0.65f, 0.55f, 0.45f, false),
        BrushCatalogEntry("oil", "Oil", "Oil", BrushCategory.PAINT, "Wet bristle brush with Kubelka-Munk pigment mixing.", NativeEngineBridge.BRUSH_OIL, NativeEngineBridge.KERNEL_OIL_BRISTLE, 34f, 0.90f, 0.60f, 0.085f, 0.02f, 0.34f, 0.88f, 0.36f, 0.64f, true, defaultRoundness = 0.68f, defaultPaintLoad = 0.86f),
        BrushCatalogEntry("acrylic", "Acrylic", "Acrylic", BrushCategory.PAINT, "Thick opaque acrylic flat with bristle coverage.", NativeEngineBridge.BRUSH_ACRYLIC, NativeEngineBridge.KERNEL_ACRYLIC_FLAT, 32f, 0.95f, 0.78f, 0.085f, 0f, 0.30f, 0.94f, 0.24f, 0.24f, true, defaultRoundness = 0.62f, defaultPaintLoad = 0.92f),
        BrushCatalogEntry("gouache", "Gouache Matte", "Gouache", BrushCategory.PAINT, "Velvety opaque matte flat poster paint.", NativeEngineBridge.BRUSH_ACRYLIC, NativeEngineBridge.KERNEL_GOUACHE_MATTE, 30f, 0.96f, 0.80f, 0.08f, 0f, 0.26f, 0.95f, 0.28f, 0.12f, true, defaultRoundness = 0.74f, defaultPaintLoad = 0.95f),
        BrushCatalogEntry("paletteKnife", "Palette Knife", "Knife", BrushCategory.PAINT, "Sculpted impasto paint slab and steel streaks.", NativeEngineBridge.BRUSH_OIL, NativeEngineBridge.KERNEL_PALETTE_KNIFE, 48f, 0.92f, 0.88f, 0.09f, 0.02f, 0.16f, 0.90f, 0.28f, 0.72f, true, defaultRoundness = 0.36f, defaultPaintLoad = 0.84f),
        BrushCatalogEntry("airbrush", "Airbrush", "Air", BrushCategory.PAINT, "Soft feathered spray cone with fine mist.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_AIRBRUSH_MIST, 64f, 0.45f, 0.06f, 0.08f, 0.04f, 0.16f, 0.40f, 0.04f),

        // --- NATURE ---
        BrushCatalogEntry("grass", "Grass", "Grass", BrushCategory.NATURE, "Organic tapered grass blades along your path.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_GRASS_BLADE, 38f, 0.92f, 0.78f, 0.34f, 0.35f, 0.50f, 0.90f, 0.15f),
        BrushCatalogEntry("leaves", "Leaves", "Leaves", BrushCategory.NATURE, "Botanical single leaves and sprigs.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_LEAF_SPRIG, 40f, 0.90f, 0.82f, 0.45f, 0.38f, 0.25f, 0.90f, 0.18f),
        BrushCatalogEntry("flowers", "Flowers & Petals", "Flowers", BrushCategory.NATURE, "Wild five-petal blossoms and drifting petals.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FLOWER_BLOSSOM, 46f, 0.94f, 0.84f, 0.55f, 0.42f, 0.10f, 0.92f, 0.10f),
        BrushCatalogEntry("foliage", "Foliage Brush", "Foliage", BrushCategory.NATURE, "Impressionist dry-brush leaf masses.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FOLIAGE_CLUSTER, 56f, 0.88f, 0.65f, 0.32f, 0.40f, 0.25f, 0.86f, 0.35f),
        BrushCatalogEntry("bark", "Tree Bark", "Bark", BrushCategory.NATURE, "Jagged interlocking oak bark plates.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_BARK_GRAIN, 44f, 0.90f, 0.70f, 0.20f, 0.08f, 0.20f, 0.85f, 0.55f),
        BrushCatalogEntry("clouds", "Cloud Wash", "Clouds", BrushCategory.NATURE, "Velvety atmospheric sky cloud puffs.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_CLOUD_PUFF, 92f, 0.52f, 0.18f, 0.28f, 0.28f, 0.15f, 0.50f, 0.22f),
        BrushCatalogEntry("rain", "Rain & Mist", "Rain", BrushCategory.NATURE, "Slanted driving rain streaks.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_RAIN_STREAK, 48f, 0.68f, 0.65f, 0.40f, 0.65f, 0.30f, 0.65f, 0.05f),
        BrushCatalogEntry("sand", "Sand & Earth", "Sand", BrushCategory.NATURE, "Fine mineral dune grit and pebbles.", NativeEngineBridge.BRUSH_SPLATTER, NativeEngineBridge.KERNEL_SAND_SPECK, 46f, 0.82f, 0.65f, 0.26f, 0.55f, 0.10f, 0.78f, 0.60f),
        BrushCatalogEntry("snow", "Snow & Frost", "Snow", BrushCategory.NATURE, "Crystalline six-point snowflakes and flurries.", NativeEngineBridge.BRUSH_SPLATTER, NativeEngineBridge.KERNEL_SNOW_CRYSTAL, 40f, 0.90f, 0.78f, 0.48f, 0.70f, 0.05f, 0.88f, 0.10f),
        BrushCatalogEntry("waterSurface", "Water & Ripples", "Ripples", BrushCategory.NATURE, "Shimmering liquid caustic ripples.", NativeEngineBridge.BRUSH_WATERCOLOR, NativeEngineBridge.KERNEL_WATER_RIPPLE, 58f, 0.70f, 0.55f, 0.38f, 0.30f, 0.15f, 0.65f, 0.20f),
        BrushCatalogEntry("hair", "Hair", "Hair", BrushCategory.NATURE, "Flowing multi-strand locks with sheen.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_HAIR_STRAND, 36f, 0.88f, 0.75f, 0.12f, 0.04f, 0.75f, 0.85f, 0.10f),
        BrushCatalogEntry("fur", "Fur", "Fur", BrushCategory.NATURE, "Tapered directional bristle coat strokes.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FUR_TUFT, 38f, 0.86f, 0.68f, 0.18f, 0.18f, 0.65f, 0.82f, 0.28f),
        BrushCatalogEntry("light", "Light", "Light", BrushCategory.NATURE, "Luminous soft glow and sunbeam wash.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_LIGHT_GLOW, 84f, 0.55f, 0.08f, 0.18f, 0.10f, 0.15f, 0.45f, 0.0f),
        BrushCatalogEntry("smoke", "Mist & Smoke", "Smoke", BrushCategory.NATURE, "Translucent billowing vapor wisps.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_SMOKE_WISP, 88f, 0.42f, 0.12f, 0.26f, 0.26f, 0.20f, 0.38f, 0.18f),
        BrushCatalogEntry("splatter", "Paint Splatter", "Splatter", BrushCategory.NATURE, "Organic ink & watercolor brush flicks.", NativeEngineBridge.BRUSH_SPLATTER, NativeEngineBridge.KERNEL_SPLATTER_DROPS, 54f, 0.88f, 0.78f, 0.46f, 0.68f, 0.10f, 0.85f, 0.18f),

        // --- ANIMAL ---
        BrushCatalogEntry("scales", "Scales", "Scales", BrushCategory.ANIMAL, "Overlapping dragon & shimmering fish scales.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FISH_SCALE, 44f, 0.92f, 0.84f, 0.40f, 0.08f, 0.05f, 0.90f, 0.15f),
        BrushCatalogEntry("feathers", "Feathers", "Feather", BrushCategory.ANIMAL, "Soft tapered avian plumes with central quill.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FEATHER_PLUME, 52f, 0.90f, 0.76f, 0.44f, 0.22f, 0.35f, 0.88f, 0.15f),
        BrushCatalogEntry("spots", "Animal Coat", "Spots", BrushCategory.ANIMAL, "Leopard rosettes and wild coat markings.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_SPOTS_ORGANIC, 46f, 0.88f, 0.76f, 0.50f, 0.45f, 0.05f, 0.85f, 0.20f),
        BrushCatalogEntry("skin", "Skin & Pores", "Skin", BrushCategory.ANIMAL, "Subtle portrait skin micro-pores & freckles.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_SKIN_PORE, 40f, 0.48f, 0.55f, 0.28f, 0.45f, 0.10f, 0.45f, 0.42f),

        // --- MATERIAL ---
        BrushCatalogEntry("wood", "Wood Grain", "Wood", BrushCategory.MATERIAL, "Parallel timber fibers and weathered planks.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_WOOD_GRAIN, 52f, 0.88f, 0.74f, 0.22f, 0.05f, 0.15f, 0.85f, 0.42f),
        BrushCatalogEntry("stone", "Stone & Rock", "Stone", BrushCategory.MATERIAL, "Speckled granite grit and slate planes.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_STONE_NOISE, 48f, 0.86f, 0.68f, 0.24f, 0.18f, 0.15f, 0.82f, 0.58f),
        BrushCatalogEntry("fabric", "Woven Fabric", "Fabric", BrushCategory.MATERIAL, "Criss-cross linen warp & weft weave.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FABRIC_WEAVE, 50f, 0.84f, 0.78f, 0.25f, 0.02f, 0.08f, 0.82f, 0.30f),
        BrushCatalogEntry("brick", "Brick & Tile", "Brick", BrushCategory.MATERIAL, "Staggered masonry bricks and mortar lines.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_BRICK_WALL, 56f, 0.92f, 0.86f, 0.32f, 0.02f, 0.05f, 0.90f, 0.25f),
        BrushCatalogEntry("metal", "Brushed Metal", "Metal", BrushCategory.MATERIAL, "Anisotropic brushed steel streaks.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_METAL_BRUSH, 48f, 0.88f, 0.78f, 0.18f, 0.04f, 0.15f, 0.84f, 0.32f),
        BrushCatalogEntry("leather", "Leather", "Leather", BrushCategory.MATERIAL, "Pebbled animal hide full-grain texture.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_LEATHER_PEBBLE, 48f, 0.88f, 0.72f, 0.24f, 0.08f, 0.10f, 0.84f, 0.45f),
        BrushCatalogEntry("tileWork", "Tile & Parquet", "Parquet", BrushCategory.MATERIAL, "Herringbone & mosaic square tile grid.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_TILE_GRID, 56f, 0.90f, 0.86f, 0.32f, 0.02f, 0.05f, 0.88f, 0.15f),
        BrushCatalogEntry("metalPlate", "Metal Plate", "Plate", BrushCategory.MATERIAL, "Industrial tread plate and steel rivets.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_METAL_RIVET, 46f, 0.92f, 0.88f, 0.42f, 0.04f, 0.05f, 0.90f, 0.15f),
        BrushCatalogEntry("quilt", "Quilt & Weave", "Quilt", BrushCategory.MATERIAL, "Tufted diamond quilting and basket weave.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_QUILT_DIAMOND, 52f, 0.88f, 0.82f, 0.30f, 0.02f, 0.05f, 0.85f, 0.22f),

        // --- SHAPES ---
        BrushCatalogEntry("geoShapes", "Solid Shapes", "Solids", BrushCategory.SHAPES, "Crisp filled geometric stamp shapes.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_GEO_POLY, 42f, 0.96f, 0.95f, 0.55f, 0.15f, 0.0f, 0.96f, 0.0f),
        BrushCatalogEntry("outlineShapes", "Outline Shapes", "Rings", BrushCategory.SHAPES, "Clean hollow rings and frame stamps.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_OUTLINE_RING, 46f, 0.94f, 0.92f, 0.58f, 0.12f, 0.0f, 0.94f, 0.0f),
        BrushCatalogEntry("hearts", "Hearts & Gems", "Hearts", BrushCategory.SHAPES, "Symmetric heart and gem stamps.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_HEART_SHAPE, 44f, 0.96f, 0.92f, 0.62f, 0.24f, 0.0f, 0.96f, 0.0f),
        BrushCatalogEntry("arrows", "Arrows", "Arrows", BrushCategory.SHAPES, "Directional arrows aligned with stroke.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_ARROW_SHAPE, 48f, 0.96f, 0.94f, 0.68f, 0.06f, 0.0f, 0.96f, 0.0f),
        BrushCatalogEntry("ribbons", "Ribbons & Swirls", "Ribbon", BrushCategory.SHAPES, "Shaded flowing satin ribbon strip.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_RIBBON_STRIP, 44f, 0.90f, 0.80f, 0.14f, 0.02f, 0.25f, 0.88f, 0.05f),
        BrushCatalogEntry("speechBubble", "Comic Callouts", "Bubble", BrushCategory.SHAPES, "Single-tap comic speech balloon stamps.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_SPEECH_BUBBLE, 96f, 0.98f, 0.95f, 1.0f, 0.0f, 0.0f, 0.98f, 0.0f),

        // --- PATTERNS ---
        BrushCatalogEntry("halftone", "Halftone & Dots", "Halftone", BrushCategory.PATTERNS, "Staggered comic polka dot screen.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_HALFTONE_DOT, 52f, 0.90f, 0.90f, 0.34f, 0.02f, 0.0f, 0.88f, 0.0f),
        BrushCatalogEntry("stripes", "Stripes & Waves", "Stripes", BrushCategory.PATTERNS, "Parallel stripes and wave bands.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_STRIPE_BAND, 48f, 0.90f, 0.88f, 0.26f, 0.0f, 0.0f, 0.88f, 0.0f),
        BrushCatalogEntry("gridPattern", "Grid & Checker", "Grid", BrushCategory.PATTERNS, "Clean intersecting windowpane graph grid.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_GRID_LINES, 56f, 0.86f, 0.90f, 0.34f, 0.0f, 0.0f, 0.85f, 0.0f),
        BrushCatalogEntry("hatch", "Hatch & Deco", "Hatch", BrushCategory.PATTERNS, "Pen-and-ink crosshatching mesh.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_CROSS_HATCH, 50f, 0.84f, 0.86f, 0.26f, 0.04f, 0.15f, 0.82f, 0.12f),
        BrushCatalogEntry("chains", "Chains", "Chains", BrushCategory.PATTERNS, "Interlocking metallic cable chain links.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_CHAIN_LINK, 36f, 0.94f, 0.90f, 0.44f, 0.0f, 0.0f, 0.94f, 0.05f),
        BrushCatalogEntry("fencing", "Fencing & Wire", "Fence", BrushCategory.PATTERNS, "Seamless diamond chain-link wire mesh.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FENCE_MESH, 54f, 0.88f, 0.88f, 0.36f, 0.0f, 0.0f, 0.86f, 0.08f),
        BrushCatalogEntry("rope", "Rope & Stitch", "Rope", BrushCategory.PATTERNS, "Twisted helical 3-strand nautical cord.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_ROPE_TWIST, 30f, 0.94f, 0.86f, 0.28f, 0.0f, 0.08f, 0.92f, 0.15f),
        BrushCatalogEntry("lace", "Mesh & Lace", "Lace", BrushCategory.PATTERNS, "Scalloped decorative lace eyelet mesh.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_LACE_SCALLOP, 50f, 0.88f, 0.84f, 0.38f, 0.0f, 0.0f, 0.86f, 0.05f),

        // --- FX ---
        BrushCatalogEntry("bubbles", "Bubbles", "Bubbles", BrushCategory.FX, "Glossy translucent soap bubble rings.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_BUBBLE_RING, 48f, 0.78f, 0.75f, 0.56f, 0.48f, 0.0f, 0.76f, 0.0f),
        BrushCatalogEntry("sparkles", "Sparkles", "Sparkle", BrushCategory.FX, "Twinkling 4-point diamond glints.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_SPARKLE_STAR, 44f, 0.96f, 0.88f, 0.58f, 0.62f, 0.0f, 0.94f, 0.0f),
        BrushCatalogEntry("stars", "Stars", "Stars", BrushCategory.FX, "Crisp celestial 5-point stars.", NativeEngineBridge.BRUSH_PAINT, NativeEngineBridge.KERNEL_FIVE_POINT_STAR, 40f, 0.96f, 0.92f, 0.60f, 0.62f, 0.0f, 0.95f, 0.0f),
        BrushCatalogEntry("fire", "Fire & Embers", "Fire", BrushCategory.FX, "Licking flame tongues and glowing embers.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_FIRE_FLAME, 62f, 0.76f, 0.32f, 0.24f, 0.24f, 0.25f, 0.72f, 0.12f),
        BrushCatalogEntry("bokeh", "Bokeh & Lens", "Bokeh", BrushCategory.FX, "Creamy photographic light bokeh orbs.", NativeEngineBridge.BRUSH_AIRBRUSH, NativeEngineBridge.KERNEL_BOKEH_DISC, 72f, 0.48f, 0.45f, 0.62f, 0.68f, 0.0f, 0.46f, 0.0f),

        // --- UTILITIES (for dock slot assignment) ---
        BrushCatalogEntry("eraser", "Eraser", "Eraser", BrushCategory.SKETCH, "Clean active-layer eraser.", NativeEngineBridge.BRUSH_ERASER, NativeEngineBridge.KERNEL_ROUND, 36f, 1.0f, 0.86f, 0.08f, 0f, 0.12f, 1.0f, 0.0f, isUtility = true),
        BrushCatalogEntry("blend", "Smudge / Blend", "Blend", BrushCategory.PAINT, "Smudge & diffuse underlying pigment.", NativeEngineBridge.BRUSH_SMUDGE, NativeEngineBridge.KERNEL_ROUND, 38f, 0.72f, 0.32f, 0.09f, 0f, 0.18f, 0.76f, 0.12f, defaultWetMix = 0.8f, defaultKmMix = true, isUtility = true),
    )

    val BRUSH_BY_ID: Map<String, BrushCatalogEntry> = ALL_BRUSHES.associateBy { it.id }

    fun getBrush(id: String): BrushCatalogEntry = BRUSH_BY_ID[id] ?: ALL_BRUSHES.first()

    private val BEGINNER_IDS = setOf("pencil", "pen", "marker", "ink", "pastel", "charcoal", "brush", "water", "clear_water", "water_lift", "acrylic", "oil", "airbrush", "eraser")
    private val CASUAL_IDS = BEGINNER_IDS + setOf("gouache", "hair", "fur", "foliage", "clouds", "light", "blend")
    private val PRO_IDS = CASUAL_IDS + setOf(
        "paletteKnife", "waterSurface", "grass", "leaves", "flowers", "bark", "sand", "snow", "rain",
        "scales", "feathers", "spots", "skin", "smoke", "bubbles", "sparkles", "stars", "fire", "bokeh",
        "splatter", "geoShapes", "outlineShapes", "hearts", "arrows", "ribbons", "speechBubble", "crayon",
    )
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

    // Curated brush sub-variants matching web BRUSH_STAMP_PRESETS families (zero stale args)
    val VARIANTS_BY_BRUSH_ID: Map<String, List<BrushVariantPreset>> = mapOf(
        "pencil" to listOf(
            BrushVariantPreset("pencil_hb", "pencil", "HB Classic", sizeScale = 1.0f, opacity = 0.85f, hardness = 0.68f, grain = 0.52f, taper = 0.55f),
            BrushVariantPreset("pencil_2b", "pencil", "2B Sketch", sizeScale = 1.35f, opacity = 0.90f, hardness = 0.56f, grain = 0.66f, taper = 0.60f),
            BrushVariantPreset("pencil_6b", "pencil", "6B Soft", sizeScale = 1.9f, opacity = 0.94f, hardness = 0.42f, grain = 0.82f, taper = 0.45f),
            BrushVariantPreset("pencil_mech", "pencil", "0.5 Mech", sizeScale = 0.55f, opacity = 0.95f, hardness = 0.88f, grain = 0.20f, taper = 0.25f),
        ),
        "pen" to listOf(
            BrushVariantPreset("pen_03", "pen", "0.3 Technical", sizeScale = 0.75f, opacity = 0.99f, hardness = 0.96f, grain = 0.0f, taper = 0.15f),
            BrushVariantPreset("pen_08", "pen", "0.8 Liner", sizeScale = 1.4f, opacity = 0.98f, hardness = 0.94f, grain = 0.02f, taper = 0.20f),
            BrushVariantPreset("pen_gpen", "pen", "Manga G-Pen", sizeScale = 1.6f, opacity = 0.99f, hardness = 0.92f, grain = 0.03f, taper = 0.78f),
        ),
        "ink" to listOf(
            BrushVariantPreset("ink_sumi", "ink", "Sumi Brush", sizeScale = 1.25f, opacity = 0.96f, hardness = 0.84f, grain = 0.18f, taper = 0.82f),
            BrushVariantPreset("ink_dry", "ink", "Dry Bamboo", sizeScale = 1.5f, opacity = 0.88f, hardness = 0.74f, grain = 0.58f, taper = 0.70f),
            BrushVariantPreset("ink_fine", "ink", "Fine Nib", sizeScale = 0.65f, opacity = 0.98f, hardness = 0.92f, grain = 0.04f, taper = 0.68f),
        ),
        "marker" to listOf(
            BrushVariantPreset("marker_chisel", "marker", "Chisel Broad", sizeScale = 1.2f, opacity = 0.68f, hardness = 0.84f, flow = 0.68f, grain = 0.08f, taper = 0.12f),
            BrushVariantPreset("marker_brush", "marker", "Brush Marker", sizeScale = 1.0f, opacity = 0.74f, hardness = 0.72f, flow = 0.74f, grain = 0.10f, taper = 0.55f),
            BrushVariantPreset("marker_fine", "marker", "Fine Bullet", sizeScale = 0.55f, opacity = 0.82f, hardness = 0.88f, flow = 0.80f, grain = 0.05f, taper = 0.18f),
        ),
        "water" to listOf(
            BrushVariantPreset("water_wash", "water", "Wet Wash", sizeScale = 1.25f, opacity = 0.54f, hardness = 0.26f, flow = 0.52f, grain = 0.52f, defaultWetMix = 0.70f, defaultKmMix = true),
            BrushVariantPreset("water_round", "water", "Mop Round", sizeScale = 1.0f, opacity = 0.64f, hardness = 0.36f, flow = 0.60f, grain = 0.45f, defaultWetMix = 0.55f, defaultKmMix = true),
            BrushVariantPreset("water_dry", "water", "Dry Granulate", sizeScale = 0.9f, opacity = 0.72f, hardness = 0.48f, flow = 0.64f, grain = 0.84f, defaultWetMix = 0.28f, defaultKmMix = true),
        ),
        "oil" to listOf(
            BrushVariantPreset("oil_bristle", "oil", "Filbert Bristle", sizeScale = 1.0f, opacity = 0.88f, hardness = 0.58f, flow = 0.85f, grain = 0.38f, defaultWetMix = 0.62f, defaultKmMix = true),
            BrushVariantPreset("oil_impasto", "oil", "Heavy Impasto", sizeScale = 1.35f, opacity = 0.96f, hardness = 0.72f, flow = 0.94f, grain = 0.54f, defaultWetMix = 0.44f, defaultKmMix = true),
            BrushVariantPreset("oil_glaze", "oil", "Thin Glaze", sizeScale = 1.5f, opacity = 0.45f, hardness = 0.30f, flow = 0.42f, grain = 0.24f, defaultWetMix = 0.78f, defaultKmMix = true),
        ),
        "acrylic" to listOf(
            BrushVariantPreset("acrylic_flat", "acrylic", "Flat Hog", sizeScale = 1.0f, opacity = 0.95f, hardness = 0.78f, flow = 0.95f, grain = 0.26f, defaultWetMix = 0.22f, defaultKmMix = true),
            BrushVariantPreset("acrylic_soft", "acrylic", "Soft Round", sizeScale = 1.15f, opacity = 0.86f, hardness = 0.52f, flow = 0.84f, grain = 0.18f, defaultWetMix = 0.34f, defaultKmMix = true),
        ),
        "charcoal" to listOf(
            BrushVariantPreset("charcoal_vine", "charcoal", "Vine Stick", sizeScale = 1.0f, opacity = 0.74f, hardness = 0.46f, grain = 0.76f, taper = 0.40f),
            BrushVariantPreset("charcoal_comp", "charcoal", "Compressed Block", sizeScale = 1.55f, opacity = 0.88f, hardness = 0.56f, grain = 0.86f, taper = 0.22f),
        ),
        "pastel" to listOf(
            BrushVariantPreset("pastel_soft", "pastel", "Soft Chalk", sizeScale = 1.15f, opacity = 0.78f, hardness = 0.48f, grain = 0.72f, taper = 0.30f),
            BrushVariantPreset("pastel_oil", "pastel", "Buttery Oil", sizeScale = 1.0f, opacity = 0.90f, hardness = 0.62f, grain = 0.62f, defaultWetMix = 0.24f, defaultKmMix = true),
        ),
        "airbrush" to listOf(
            BrushVariantPreset("air_soft", "airbrush", "Soft Cone", sizeScale = 1.2f, opacity = 0.36f, hardness = 0.08f, flow = 0.34f, grain = 0.04f),
            BrushVariantPreset("air_detail", "airbrush", "Detail Mist", sizeScale = 0.55f, opacity = 0.54f, hardness = 0.22f, flow = 0.50f, grain = 0.08f),
        ),
        "eraser" to listOf(
            BrushVariantPreset("eraser_hard", "eraser", "Vinyl Clean", sizeScale = 1.0f, opacity = 1.0f, hardness = 0.90f, flow = 1.0f, grain = 0.0f),
            BrushVariantPreset("eraser_kneaded", "eraser", "Kneaded Soft", sizeScale = 1.35f, opacity = 0.48f, hardness = 0.22f, flow = 0.50f, grain = 0.28f),
        ),
    )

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

    // Exact 6 web app canvas presets (src/types/canvasTypes.ts CANVAS_PRESETS)
    val CANVAS_PRESETS: List<CanvasPresetInfo> = listOf(
        CanvasPresetInfo("portrait-hd", "Portrait", "3:4 · 2400×3200", 2400, 3200, "3:4"),
        CanvasPresetInfo("square-hd", "Square", "1:1 · 2400×2400", 2400, 2400, "1:1"),
        CanvasPresetInfo("landscape-wide", "Landscape", "16:9 · 3200×1800", 3200, 1800, "16:9"),
        CanvasPresetInfo("phone-wallpaper", "Phone Wallpaper", "9:16 · 1440×3200", 1440, 3200, "9:16"),
        CanvasPresetInfo("landscape-hd", "Classic Print", "4:3 · 3200×2400", 3200, 2400, "4:3"),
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
