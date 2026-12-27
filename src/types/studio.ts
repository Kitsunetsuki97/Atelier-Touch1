import type { SparseTilePatch } from '../utils/tiledHistory';
import type { ProceduralTipId, SeamlessGrainId } from '../utils/brushes';

export type BrushToolType =
  | 'pen'
  | 'ink'
  | 'marker'
  | 'pastel'
  | 'brush'
  | 'pencil'
  | 'crayon'
  | 'charcoal'
  | 'oil'
  | 'acrylic'
  | 'gouache'
  | 'paletteKnife'
  | 'airbrush'
  | 'water'
  | 'waterSurface'
  | 'grass'
  | 'leaves'
  | 'flowers'
  | 'clouds'
  | 'bark'
  | 'foliage'
  | 'sand'
  | 'snow'
  | 'rain'
  | 'hair'
  | 'fur'
  | 'scales'
  | 'feathers'
  | 'spots'
  | 'skin'
  | 'wood'
  | 'stone'
  | 'fabric'
  | 'brick'
  | 'metal'
  | 'leather'
  | 'tileWork'
  | 'metalPlate'
  | 'quilt'
  | 'light'
  | 'bubbles'
  | 'sparkles'
  | 'stars'
  | 'smoke'
  | 'fire'
  | 'bokeh'
  | 'splatter'
  | 'geoShapes'
  | 'outlineShapes'
  | 'hearts'
  | 'arrows'
  | 'ribbons'
  | 'speechBubble'
  | 'halftone'
  | 'stripes'
  | 'gridPattern'
  | 'hatch'
  | 'chains'
  | 'fencing'
  | 'rope'
  | 'lace';

export type ToolType = BrushToolType | 'blend' | 'eraser' | 'fill';

export type ArtistMode = 'beginner' | 'casual' | 'pro' | 'advanced';

export type BrushCategory =
  | 'sketch'
  | 'paint'
  | 'nature'
  | 'animal'
  | 'material'
  | 'shapes'
  | 'patterns'
  | 'fx';

export type BrushStampStyle = 'classic' | 'fine' | 'block' | 'flat' | 'textured';

export type BrushFlavor =
  | 'primary-pencil'
  | 'vintage-marker'
  | 'flow-airbrush'
  | 'technical-pen'
  | 'fountain-pen'
  | 'coarse-watercolor'
  | 'tattoo-inker'
  | 'charcoal-blend'
  | 'chalk-pastel'
  | 'synthetic-acrylic'
  | 'synthetic-oil'
  | 'color-builder';

export interface BrushStampPreset {
  id: BrushStampStyle;
  label: string;
  desc: string;
}

export type AirbrushNozzleMode = 'cone' | 'mist' | 'spatter';

export type BlendToolMode = 'smudge' | 'soften' | 'stipple' | 'grain' | 'watercolor';

export type EraserStyle = 'hard' | 'soft' | 'kneaded' | 'textured';

export interface BlendModePreset {
  id: BlendToolMode;
  label: string;
  desc: string;
}

export interface BlendSmoothingCurve {
  x1: number; // 0.04..0.96
  y1: number; // 0..1
  x2: number; // 0.04..0.96
  y2: number; // 0..1
}

export const DEFAULT_BLEND_SMOOTHING_CURVE: BlendSmoothingCurve = {
  x1: 0.35,
  y1: 0.25,
  x2: 0.65,
  y2: 0.85,
};

export const BLEND_SMOOTHING_CURVE_PRESETS: {
  id: string;
  label: string;
  desc: string;
  curve: BlendSmoothingCurve;
}[] = [
  {
    id: 'linear',
    label: 'Linear',
    desc: 'Balanced even transition across the stroke and edge falloff',
    curve: { x1: 0.33, y1: 0.33, x2: 0.67, y2: 0.67 },
  },
  {
    id: 'soft',
    label: 'Soft',
    desc: 'Feathered early blend for airy, gentle shading',
    curve: { x1: 0.18, y1: 0.66, x2: 0.44, y2: 0.94 },
  },
  {
    id: 'scurve',
    label: 'S-Curve',
    desc: 'Velvety smooth roll-off with responsive mid-range control',
    curve: { x1: 0.42, y1: 0.08, x2: 0.58, y2: 0.92 },
  },
  {
    id: 'firm',
    label: 'Firm',
    desc: 'Subtle light blending that ramps strongly under firm pressure',
    curve: { x1: 0.64, y1: 0.12, x2: 0.84, y2: 0.5 },
  },
];

export interface EraserStylePreset {
  id: EraserStyle;
  label: string;
  desc: string;
}

export const BLEND_TOOL_PRESETS: BlendModePreset[] = [
  {
    id: 'smudge',
    label: 'Smudge',
    desc: 'Silky finger-smear that pushes and pulls pigment into smooth tails',
  },
  {
    id: 'soften',
    label: 'Blur',
    desc: 'Softens sharp edges in place with smooth optical Gaussian blur',
  },
  {
    id: 'watercolor',
    label: 'Water Blend',
    desc: 'Dilutes pigment into translucent washes with soft capillary rims',
  },
  {
    id: 'grain',
    label: 'Grain Rub',
    desc: 'Dry tortillon rub that drags pigment across rough paper tooth',
  },
  {
    id: 'stipple',
    label: 'Stipple',
    desc: 'Breaks and scatters pigment into crisp pointillist sponge dots',
  },
];

export const ERASER_STYLE_PRESETS: EraserStylePreset[] = [
  {
    id: 'hard',
    label: 'Hard Clean',
    desc: 'Crisp sharp edge for clean line art & cutouts',
  },
  {
    id: 'soft',
    label: 'Soft Airbrush',
    desc: 'Feathered radial fade for smooth glows & highlights',
  },
  {
    id: 'kneaded',
    label: 'Kneaded Rubber',
    desc: 'Fluffy paper-tooth lift that softens pencil shading without harsh edges',
  },
  {
    id: 'textured',
    label: 'Textured Grain',
    desc: 'Coarse paper-grain lift for natural graphite, pastel & charcoal erasing',
  },
];

export type MultiColorMode = 'gradient' | 'ribbon' | 'cycle';

export type MultiColorOrientation = 'horizontal' | 'vertical';

export type PatternPlacementMode = 'follow' | 'flow' | 'fixed';

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'color-burn'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'difference';

export const BLEND_MODE_LABELS: Record<BlendMode, string> = {
  'source-over': 'Normal',
  multiply: 'Multiply',
  'color-burn': 'Color Burn',
  screen: 'Screen',
  overlay: 'Overlay',
  'soft-light': 'Soft Light',
  darken: 'Darken',
  lighten: 'Lighten',
  'color-dodge': 'Add / Glow',
  difference: 'Invert / Diff',
};

export type SymmetryMode = 'off' | 'vertical' | 'horizontal' | 'quadrant' | 'radial';

export const SYMMETRY_LABELS: Record<SymmetryMode, string> = {
  off: 'Off',
  vertical: 'Vertical Mirror',
  horizontal: 'Horizontal Mirror',
  quadrant: 'Quadrant (4×)',
  radial: 'Radial Mandala (8×)',
};

export type PerspectiveMode = 'off' | '1pt' | '2pt' | '3pt' | 'isometric';

export const PERSPECTIVE_LABELS: Record<PerspectiveMode, string> = {
  off: 'Off',
  '1pt': '1-Point Perspective',
  '2pt': '2-Point Perspective',
  '3pt': '3-Point Perspective',
  isometric: 'Isometric 30°',
};

export interface PerspectivePoint {
  x: number; // normalized 0..1 (can extend slightly outside -0.4..1.4)
  y: number; // normalized 0..1
}

export interface PerspectiveGuideState {
  mode: PerspectiveMode;
  snapAssist: boolean;
  editingPoints: boolean;
  horizonY: number; // normalized 0..1
  vp1: PerspectivePoint;
  vp2: PerspectivePoint;
  vp3: PerspectivePoint;
}

export interface FingerPointerConfig {
  enabled: boolean;
  offsetX: number; // screen CSS px relative to finger (-160 .. 160)
  offsetY: number; // screen CSS px relative to finger (-180 .. 120)
}

export type ReferenceMode = 'compare' | 'trace';
export type ReferenceTracePlacement = 'under' | 'over';

export interface ReferenceImageState {
  id: string;
  name: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  visible: boolean;
  mode: ReferenceMode;
  placement: ReferenceTracePlacement;
  opacity: number; // 0.05 .. 1 (used in trace mode)
  x: number; // canvas px center X (trace mode)
  y: number; // canvas px center Y (trace mode)
  scale: number; // canvas scale relative to natural image size (trace mode)
  rotation: number; // degrees -180..180 (trace mode)
  flipX: boolean;
  grayscale: boolean;
  locked: boolean;
  editingOnCanvas: boolean;
}

export interface SavedReferenceRecord {
  id: string;
  name: string;
  blob: Blob;
  naturalWidth: number;
  naturalHeight: number;
  visible: boolean;
  mode: ReferenceMode;
  placement: ReferenceTracePlacement;
  opacity: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
  grayscale: boolean;
  locked: boolean;
}

export type PoseSourceId = 'all' | 'posemaniacs' | 'openverse' | 'commons' | 'museum';
export type PoseModelGender = 'all' | 'female' | 'male' | 'unisex';
export type PoseModelAttire = 'all' | 'athletic' | 'clothed' | 'costumed' | 'anatomy' | 'sculpture';
export type PoseSubjectFocus =
  | 'full_body'
  | 'action'
  | 'seated'
  | 'portrait'
  | 'hands_feet'
  | 'animals';
export type PoseTimerSeconds = 0 | 30 | 60 | 120 | 300;

export interface PoseModelSettings {
  source: PoseSourceId;
  gender: PoseModelGender;
  attire: PoseModelAttire;
  subject: PoseSubjectFocus;
  query: string;
  timerSeconds: PoseTimerSeconds;
  grayscale: boolean;
  flipX: boolean;
  tracePlacement: ReferenceTracePlacement;
}

export interface OnlinePoseItem {
  id: string;
  title: string;
  sourceId: Exclude<PoseSourceId, 'all'>;
  sourceLabel: string;
  thumbUrl: string;
  imageUrl: string;
  credit: string;
  license: string;
  pageUrl: string;
  width: number;
  height: number;
}

export type RulerUnit = 'px' | '%' | 'heads' | 'in' | 'cm';

export interface RulerConfig {
  showEdgeRulers: boolean;
  showProportionBar: boolean;
  unit: RulerUnit;
  divisions: number; // 2, 3, 4, 5, 6, 8, 10
  showGoldenRatio: boolean;
  snapToRuler: boolean;
  headsPerCanvas: number; // default 8 (classic 8-head figure proportion)
  x1: number; // canvas coordinates
  y1: number;
  x2: number;
  y2: number;
}

export interface ToolInfo {
  id: ToolType;
  label: string;
  shortDesc: string;
  category?: BrushCategory;
}

export const BRUSH_TOOLS: BrushToolType[] = [
  'pencil',
  'pen',
  'marker',
  'ink',
  'pastel',
  'charcoal',
  'water',
  'acrylic',
  'airbrush',
];

export const TOOL_DESCRIPTIONS: Record<ToolType, ToolInfo> = {
  pen: {
    id: 'pen',
    label: 'Rotring',
    category: 'sketch',
    shortDesc: 'Precision technical pen with crisp, speed-responsive ink lines.',
  },
  brush: {
    id: 'brush',
    label: 'Brush',
    category: 'paint',
    shortDesc: 'Smooth studio round brush with responsive pressure taper for painting and shading.',
  },
  pencil: {
    id: 'pencil',
    label: 'Pencil',
    category: 'sketch',
    shortDesc: 'Fine graphite pencil for crisp sketching and tilt-reactive soft shading.',
  },
  crayon: {
    id: 'crayon',
    label: 'Crayon',
    category: 'sketch',
    shortDesc: 'Waxy paper-tooth dry crayon with textured granular strokes and organic edges.',
  },
  charcoal: {
    id: 'charcoal',
    label: 'Charcoal',
    category: 'sketch',
    shortDesc: 'Velvety compressed charcoal with rich dark core and dusty soft shading.',
  },
  oil: {
    id: 'oil',
    label: 'Oil',
    category: 'paint',
    shortDesc: 'Wet painterly bristle brush that picks up and mixes underlying canvas pigment.',
  },
  acrylic: {
    id: 'acrylic',
    label: 'Acrylic',
    category: 'paint',
    shortDesc: 'Thick opaque acrylic paint brush with smooth bristle coverage and pressure taper.',
  },
  airbrush: {
    id: 'airbrush',
    label: 'Airbrush',
    category: 'paint',
    shortDesc: 'Soft feathered spray with adjustable nozzle cone, fine mist, and spatter.',
  },
  ink: {
    id: 'ink',
    label: 'Pen Brush',
    category: 'sketch',
    shortDesc: 'Fluid calligraphy brush pen reactive to pressure and stroke speed.',
  },
  marker: {
    id: 'marker',
    label: 'Felt Pen',
    category: 'sketch',
    shortDesc: 'Smooth felt-tip marker with translucent layering and angled chisel feel.',
  },
  pastel: {
    id: 'pastel',
    label: 'Oil Pastel',
    category: 'sketch',
    shortDesc: 'Rich, textured oil pastel with buttery pigment and paper tooth.',
  },
  gouache: {
    id: 'gouache',
    label: 'Gouache Matte',
    category: 'paint',
    shortDesc: 'Velvety opaque matte flat, creamy poster round, and dry-scrubbed gouache canvas.',
  },
  paletteKnife: {
    id: 'paletteKnife',
    label: 'Palette Knife',
    category: 'paint',
    shortDesc: 'Sculpted impasto paint slab with raised pigment ridges and scraped steel streaks.',
  },
  water: {
    id: 'water',
    label: 'Watercolor',
    category: 'paint',
    shortDesc: 'Luminous wet watercolor wash with soft bleeding edges and cold-press granulation.',
  },
  waterSurface: {
    id: 'waterSurface',
    label: 'Water & Ripples',
    category: 'nature',
    shortDesc: 'Shimmering liquid caustic ripples, lacy ocean seafoam crests, and glossy water droplets.',
  },
  grass: {
    id: 'grass',
    label: 'Grass',
    category: 'nature',
    shortDesc: 'Organic tapered grass blades sprouting along your path with subtle tonal depth.',
  },
  leaves: {
    id: 'leaves',
    label: 'Leaves',
    category: 'nature',
    shortDesc: 'Botanical single leaves and paired sprigs following your curve with natural rotation.',
  },
  flowers: {
    id: 'flowers',
    label: 'Flowers & Petals',
    category: 'nature',
    shortDesc: 'Wild five-petal blossoms, layered garden roses, and softly drifting loose petals.',
  },
  foliage: {
    id: 'foliage',
    label: 'Foliage Brush',
    category: 'nature',
    shortDesc: 'Impressionist dry-brush leaf masses, evergreen fan bristles, and scumbled brushwood.',
  },
  bark: {
    id: 'bark',
    label: 'Tree Bark',
    category: 'nature',
    shortDesc: 'Jagged interlocking oak bark plates, peeling birch lenticels, and crevice-tucked moss.',
  },
  clouds: {
    id: 'clouds',
    label: 'Cloud Wash',
    category: 'nature',
    shortDesc: 'Velvety atmospheric sky washes with sunlit upper highlights and soft paper grain.',
  },
  rain: {
    id: 'rain',
    label: 'Rain & Mist',
    category: 'nature',
    shortDesc: 'Slanted driving rain streaks, rippling puddle splash rings, and soft atmospheric drizzle.',
  },
  sand: {
    id: 'sand',
    label: 'Sand & Earth',
    category: 'nature',
    shortDesc: 'Fine mineral dune grit, scattered pebbles, and organic earthy ground speckles.',
  },
  snow: {
    id: 'snow',
    label: 'Snow & Frost',
    category: 'nature',
    shortDesc: 'Crystalline snowflakes, soft drifting winter flurries, and icy frost dust.',
  },
  hair: {
    id: 'hair',
    label: 'Hair',
    category: 'nature',
    shortDesc: 'Flowing multi-strand locks that follow your stroke with natural highlight sheen.',
  },
  fur: {
    id: 'fur',
    label: 'Fur',
    category: 'nature',
    shortDesc: 'Tapered directional bristle strokes for natural animal coats and plush fur.',
  },
  scales: {
    id: 'scales',
    label: 'Scales',
    category: 'animal',
    shortDesc: 'Overlapping reptile, dragon, and shimmering fish scales with beveled rim highlights.',
  },
  feathers: {
    id: 'feathers',
    label: 'Feathers',
    category: 'animal',
    shortDesc: 'Soft tapered avian plumes with central quill spine and parted fine barbs.',
  },
  spots: {
    id: 'spots',
    label: 'Animal Coat',
    category: 'animal',
    shortDesc: 'Organic leopard rosettes, tiger stripes, and natural wild coat markings.',
  },
  skin: {
    id: 'skin',
    label: 'Skin & Pores',
    category: 'animal',
    shortDesc: 'Subtle portrait skin micro-pores and natural scattered freckles.',
  },
  wood: {
    id: 'wood',
    label: 'Wood Grain',
    category: 'material',
    shortDesc: 'Parallel timber fibers, swirling wood knots, and weathered plank striations.',
  },
  stone: {
    id: 'stone',
    label: 'Stone & Rock',
    category: 'material',
    shortDesc: 'Speckled granite grit, chiseled slate planes, and rugged fractured rock facets.',
  },
  fabric: {
    id: 'fabric',
    label: 'Woven Fabric',
    category: 'material',
    shortDesc: 'Criss-cross linen warp & weft weave, diagonal denim twill, and cozy knit stitches.',
  },
  brick: {
    id: 'brick',
    label: 'Brick & Tile',
    category: 'material',
    shortDesc: 'Staggered masonry bricks, rounded cobblestones, and geometric ceramic tiles.',
  },
  metal: {
    id: 'metal',
    label: 'Brushed Metal',
    category: 'material',
    shortDesc: 'Anisotropic brushed steel streaks, hammered dimples, and bright chrome sheen.',
  },
  leather: {
    id: 'leather',
    label: 'Leather',
    category: 'material',
    shortDesc: 'Pebbled animal hide grain, soft velvety suede nap, and aged crackle creases.',
  },
  tileWork: {
    id: 'tileWork',
    label: 'Tile & Parquet',
    category: 'material',
    shortDesc: 'Seamless geometric herringbone, 3D tumbling-block parquet, and square glass mosaic tiles.',
  },
  metalPlate: {
    id: 'metalPlate',
    label: 'Metal Plate',
    category: 'material',
    shortDesc: 'Industrial diamond tread plate, perforated steel grid, and corrugated metal sheets.',
  },
  quilt: {
    id: 'quilt',
    label: 'Quilt & Weave',
    category: 'material',
    shortDesc: 'Tufted diamond quilting, interlocking basket weave, and sharp geometric houndstooth.',
  },
  light: {
    id: 'light',
    label: 'Light',
    category: 'nature',
    shortDesc: 'Luminous soft glow and feathered atmospheric sunbeam washes.',
  },
  bubbles: {
    id: 'bubbles',
    label: 'Bubbles',
    category: 'fx',
    shortDesc: 'Glossy translucent bubbles with iridescent rims and crisp glass highlights.',
  },
  sparkles: {
    id: 'sparkles',
    label: 'Sparkles',
    category: 'fx',
    shortDesc: 'Twinkling 4-point diamond glints and soft stardust shimmer along your stroke.',
  },
  stars: {
    id: 'stars',
    label: 'Stars',
    category: 'fx',
    shortDesc: 'Crisp celestial 5-point stars and scattered multi-size starfield clusters.',
  },
  geoShapes: {
    id: 'geoShapes',
    label: 'Solid Shapes',
    category: 'shapes',
    shortDesc: 'Crisp filled circles, solid squares, and equilateral triangle stamps.',
  },
  outlineShapes: {
    id: 'outlineShapes',
    label: 'Outline Shapes',
    category: 'shapes',
    shortDesc: 'Clean hollow rings, square frames, and geometric triangle outlines.',
  },
  hearts: {
    id: 'hearts',
    label: 'Hearts & Gems',
    category: 'shapes',
    shortDesc: 'Symmetric heart icons and faceted diamond jewel stamps.',
  },
  arrows: {
    id: 'arrows',
    label: 'Arrows',
    category: 'shapes',
    shortDesc: 'Clean directional arrows aligned along the angle of your stroke.',
  },
  ribbons: {
    id: 'ribbons',
    label: 'Ribbons & Swirls',
    category: 'shapes',
    shortDesc: 'Shaded silk ribbon twists, twin festive streamers, and scalloped curly trim.',
  },
  speechBubble: {
    id: 'speechBubble',
    label: 'Comic Callouts',
    category: 'shapes',
    shortDesc: 'Single-tap comic speech bubbles, fluffy thought clouds, and jagged action bursts.',
  },
  halftone: {
    id: 'halftone',
    label: 'Halftone & Dots',
    category: 'patterns',
    shortDesc: 'Seamless staggered polka dot grids and classic graduated comic halftone screens.',
  },
  stripes: {
    id: 'stripes',
    label: 'Stripes & Waves',
    category: 'patterns',
    shortDesc: 'Crisp parallel stripes, bold zigzag chevrons, and Japanese scallop waves.',
  },
  gridPattern: {
    id: 'gridPattern',
    label: 'Grid & Checker',
    category: 'patterns',
    shortDesc: 'Alternating checkerboards, clean graph grids, and classic argyle diamonds.',
  },
  hatch: {
    id: 'hatch',
    label: 'Hatch & Deco',
    category: 'patterns',
    shortDesc: 'Seamless pen-and-ink crosshatching and geometric Art Deco sunburst fans.',
  },
  chains: {
    id: 'chains',
    label: 'Chains',
    category: 'patterns',
    shortDesc: 'Interlocking metallic cable chains, heavy curb links, and precision bead chains.',
  },
  fencing: {
    id: 'fencing',
    label: 'Fencing & Wire',
    category: 'patterns',
    shortDesc: 'Seamless chain-link wire mesh, twisted barbed wire, and wrought-iron picket rails.',
  },
  rope: {
    id: 'rope',
    label: 'Rope & Stitch',
    category: 'patterns',
    shortDesc: 'Twisted nautical rope, interlocking braided cord, and tailored double-stitched seams.',
  },
  lace: {
    id: 'lace',
    label: 'Mesh & Lace',
    category: 'patterns',
    shortDesc: 'Seamless diamond fishnet mesh, hexagonal wire netting, and geometric eyelet lace.',
  },
  smoke: {
    id: 'smoke',
    label: 'Mist & Smoke',
    category: 'nature',
    shortDesc: 'Translucent atmospheric vapor washes and soft billowing painterly haze.',
  },
  fire: {
    id: 'fire',
    label: 'Fire & Embers',
    category: 'fx',
    shortDesc: 'Licking plasma flame tongues, glowing drifting embers, and crackling heat sparks.',
  },
  bokeh: {
    id: 'bokeh',
    label: 'Bokeh & Lens',
    category: 'fx',
    shortDesc: 'Creamy photographic light bokeh orbs, hexagonal lens flares, and luminous rim dust.',
  },
  splatter: {
    id: 'splatter',
    label: 'Paint Splatter',
    category: 'nature',
    shortDesc: 'Natural ink & watercolor brush flicks, fine mist spray, and organic gravity paint runs.',
  },
  blend: {
    id: 'blend',
    label: 'Blend',
    shortDesc: 'Switch between Smudge, Blur, and Water Blend to mix and diffuse paint naturally.',
  },
  eraser: {
    id: 'eraser',
    label: 'Eraser',
    shortDesc: 'Hard Clean, Soft Airbrush, Kneaded Rubber, and Textured Grain erasers on the active layer.',
  },
  fill: {
    id: 'fill',
    label: 'Fill',
    shortDesc: 'Fills enclosed areas cleanly to line edges with adjustable edge tolerance and opacity.',
  },
};

export const BRUSH_STAMP_PRESETS: Record<BrushToolType, BrushStampPreset[]> = {
  pen: [
    { id: 'fine', label: 'Fine Liner', desc: 'Ultra-thin crisp hairline ink tip' },
    { id: 'classic', label: 'Round Nib', desc: 'Bold uniform crisp ink tip' },
    { id: 'flat', label: 'Taper Pen', desc: 'Tapered calligraphic oval ink nib' },
    { id: 'textured', label: 'Stipple Pen', desc: 'Crisp dotted stipple ink trail' },
  ],
  ink: [
    { id: 'classic', label: 'Chisel Nib', desc: 'Sharp 35° calligraphic ink blade' },
    { id: 'flat', label: 'Bamboo Brush', desc: 'Expressive sumi-e tapered swell' },
    { id: 'textured', label: 'Manga G-Pen', desc: 'Razor ink nib with fine tooth' },
  ],
  marker: [
    { id: 'classic', label: 'Chisel Tip', desc: 'Layering alcohol chisel marker' },
    { id: 'flat', label: 'Brush Marker', desc: 'Flexible tapered Copic-style nib' },
    { id: 'textured', label: 'Highlighter', desc: 'Wide luminous translucent band' },
  ],
  pencil: [
    { id: 'fine', label: 'Fine Hairline', desc: 'Ultra-fine crisp graphite tip' },
    { id: 'classic', label: 'Standard Point', desc: 'Balanced graphite core & tooth' },
    { id: 'block', label: 'Flat Lead', desc: 'Thick granular chamfered graphite edge' },
    { id: 'flat', label: 'Soft Shade', desc: 'Broad feathered tapered shading halo' },
    { id: 'textured', label: 'Hatch Shade', desc: 'Parallel diagonal cross-hatching lines' },
  ],
  pastel: [
    { id: 'classic', label: 'Chalk Stick', desc: 'Powdery soft artist chalk grain' },
    { id: 'flat', label: 'Oil Pastel', desc: 'Rich buttery waxy pigment smear' },
    { id: 'textured', label: 'Velvet Blend', desc: 'Airy diffused pastel dust cloud' },
  ],
  crayon: [
    { id: 'classic', label: 'Wax Tip', desc: 'Rounded waxy paper tooth' },
    { id: 'flat', label: 'Broad Rub', desc: 'Wide flat crayon block' },
    { id: 'textured', label: 'Dry Crumb', desc: 'Chalky speckled wax grain' },
  ],
  charcoal: [
    { id: 'classic', label: 'Compressed', desc: 'Velvet dark core & soft halo' },
    { id: 'flat', label: 'Willow Edge', desc: 'Elongated angled charcoal stick' },
    { id: 'textured', label: 'Vine Dust', desc: 'Airy granular powder texture' },
  ],
  brush: [
    { id: 'classic', label: 'Soft Round', desc: 'Smooth sable round with softly feathered edge' },
    { id: 'flat', label: 'Filbert Flat', desc: 'Directional oval painterly wash tip' },
    { id: 'textured', label: 'Dry Bristle', desc: 'Textured canvas-tooth dry bristle drag' },
  ],
  oil: [
    { id: 'classic', label: 'Round Bristle', desc: 'Loaded wet bristle bundle' },
    { id: 'textured', label: 'Split Dry', desc: 'Separated coarse hog hairs' },
  ],
  acrylic: [
    { id: 'classic', label: 'Studio Flat', desc: 'Dense opaque flat bristles' },
    { id: 'flat', label: 'Wide Fan', desc: 'Splayed wide fan streaks' },
    { id: 'textured', label: 'Impasto Dry', desc: 'Broken heavy canvas tooth' },
  ],
  gouache: [
    { id: 'classic', label: 'Opaque Flat', desc: 'Velvety matte chisel gouache' },
    { id: 'flat', label: 'Creamy Round', desc: 'Smooth opaque poster round' },
    { id: 'textured', label: 'Dry Scrub', desc: 'Broken toothy dry matte drag' },
  ],
  paletteKnife: [
    { id: 'classic', label: 'Impasto Blade', desc: 'Thick beveled slab with ridge' },
    { id: 'flat', label: 'Scrape Edge', desc: 'Thin razor-dragged paint streak' },
    { id: 'textured', label: 'Trowel Ridge', desc: 'Rough sculpted heavy ridges' },
  ],
  airbrush: [
    { id: 'classic', label: 'Soft Cone', desc: 'Feathered smooth spray' },
    { id: 'flat', label: 'Fine Mist', desc: 'Ultra-fine micro-dot mist' },
    { id: 'textured', label: 'Spatter', desc: 'Organic scattered droplets' },
  ],
  water: [
    { id: 'classic', label: 'Wet Wash', desc: 'Soft bleeding watercolor wash with cold-press paper grain' },
    { id: 'flat', label: 'Flat Glaze', desc: 'Wide angled translucent watercolor ribbon' },
    { id: 'textured', label: 'Wet Bloom', desc: 'Granulated pigment bloom with subtle capillary drying edge' },
  ],
  waterSurface: [
    { id: 'classic', label: 'Shimmer Ripples', desc: 'Caustic light webs & liquid reflections' },
    { id: 'flat', label: 'Ocean Foam', desc: 'Lacy wave crests & seafoam bubbles' },
    { id: 'textured', label: 'Wet Droplets', desc: 'Glossy 3D refractive water beads' },
  ],
  grass: [
    { id: 'classic', label: 'Meadow', desc: 'Curved upright blades' },
    { id: 'flat', label: 'Lush Fan', desc: 'Dense wide grass clump' },
    { id: 'textured', label: 'Wild Sprigs', desc: 'Loose scattered shoots' },
  ],
  leaves: [
    { id: 'classic', label: 'Single Leaf', desc: 'Pointed botanical leaf' },
    { id: 'flat', label: 'Twin Sprig', desc: 'Paired angled leaf cluster' },
  ],
  flowers: [
    { id: 'classic', label: 'Wild Blossom', desc: '5-petal flower with pollen core' },
    { id: 'flat', label: 'Rose Cluster', desc: 'Layered swirled garden petals' },
    { id: 'textured', label: 'Falling Petals', desc: 'Soft fluttering single petals' },
  ],
  foliage: [
    { id: 'classic', label: 'Painterly Canopy', desc: 'Dry-brush impressionist leaf masses with tonal depth' },
    { id: 'flat', label: 'Pine Brush', desc: 'Fan-bristle evergreen strokes following your path' },
    { id: 'textured', label: 'Dry Brushwood', desc: 'Scumbled canvas-tooth undergrowth & foliage texture' },
  ],
  bark: [
    { id: 'classic', label: 'Rough Oak', desc: 'Jagged bark plates & deep V-fissures' },
    { id: 'flat', label: 'Birch Peel', desc: 'Papery pale bark & dark lenticels' },
    { id: 'textured', label: 'Mossy Bark', desc: 'Cracked dark bark & crevice moss' },
  ],
  clouds: [
    { id: 'classic', label: 'Soft Cumulus', desc: 'Velvety sunlit painterly sky wash' },
    { id: 'flat', label: 'Wispy Cirrus', desc: 'Feathered windswept sky streaks' },
    { id: 'textured', label: 'Storm Wash', desc: 'Dense moody atmospheric cloud bank' },
  ],
  rain: [
    { id: 'classic', label: 'Driving Rain', desc: 'Slanted glistening rain streaks' },
    { id: 'flat', label: 'Splash Rings', desc: 'Rippling puddle rings & droplets' },
    { id: 'textured', label: 'Soft Mist', desc: 'Fine atmospheric drizzle haze' },
  ],
  sand: [
    { id: 'classic', label: 'Fine Dune', desc: 'Silky mineral sand grains' },
    { id: 'flat', label: 'Pebble Grit', desc: 'Coarse stones & gravel mix' },
    { id: 'textured', label: 'Dry Soil', desc: 'Clumped earthy ground speckle' },
  ],
  snow: [
    { id: 'classic', label: 'Soft Flurry', desc: 'Drifting powdery snow dots' },
    { id: 'flat', label: 'Snowflakes', desc: 'Six-point crystal flakes' },
    { id: 'textured', label: 'Frost Dust', desc: 'Icy sparkling rime spray' },
  ],
  hair: [
    { id: 'classic', label: 'Silky Lock', desc: 'Flowing tapered strands' },
    { id: 'flat', label: 'Wide Comb', desc: 'Broad parallel ribbon locks' },
    { id: 'textured', label: 'Flyaway', desc: 'Airy wispy loose fibers' },
  ],
  fur: [
    { id: 'classic', label: 'Soft Tuft', desc: 'Directional fur cluster' },
    { id: 'flat', label: 'Plush Rake', desc: 'Wide layered coat strokes' },
    { id: 'textured', label: 'Fluff Mist', desc: 'Downy micro-fiber scatter' },
  ],
  scales: [
    { id: 'classic', label: 'Dragon Scale', desc: 'Arched armored overlapping plates' },
    { id: 'flat', label: 'Fish Shimmer', desc: 'Rounded iridescent scale row' },
    { id: 'textured', label: 'Diamond Snake', desc: 'Faceted reptilian diamond mesh' },
  ],
  feathers: [
    { id: 'classic', label: 'Soft Plume', desc: 'Tapered feather with quill spine' },
    { id: 'flat', label: 'Wing Quill', desc: 'Sleek angled flight feather' },
    { id: 'textured', label: 'Downy Tuft', desc: 'Airy fluffed plumage barbs' },
  ],
  spots: [
    { id: 'classic', label: 'Leopard Rosette', desc: 'Ringed wildcat coat markings' },
    { id: 'flat', label: 'Tiger Stripe', desc: 'Tapered organic coat bands' },
    { id: 'textured', label: 'Fawn Spots', desc: 'Scattered natural dappled flecks' },
  ],
  skin: [
    { id: 'classic', label: 'Soft Pores', desc: 'Subtle organic portrait micro-pores' },
    { id: 'flat', label: 'Freckles', desc: 'Natural scattered warm freckles' },
  ],
  wood: [
    { id: 'classic', label: 'Oak Plank', desc: 'Parallel warm timber grain' },
    { id: 'flat', label: 'Swirl Knot', desc: 'Curved concentric growth rings' },
    { id: 'textured', label: 'Driftwood', desc: 'Weathered split dry fibers' },
  ],
  stone: [
    { id: 'classic', label: 'Granite Grit', desc: 'Speckled quartz & mineral rock' },
    { id: 'flat', label: 'Slate Facet', desc: 'Chiseled angular rock planes' },
    { id: 'textured', label: 'Cracked Rock', desc: 'Fractured rough boulder fissures' },
  ],
  fabric: [
    { id: 'classic', label: 'Linen Weave', desc: 'Crisp cross-hatched warp & weft' },
    { id: 'flat', label: 'Denim Twill', desc: 'Diagonal ribbed woven threads' },
    { id: 'textured', label: 'Knit Stitch', desc: 'Cozy interlocking V-loops' },
  ],
  brick: [
    { id: 'classic', label: 'Running Brick', desc: 'Staggered rectangular masonry' },
    { id: 'flat', label: 'Cobblestone', desc: 'Rounded fitted street pavers' },
    { id: 'textured', label: 'Hex Tile', desc: 'Geometric honeycomb stonework' },
  ],
  metal: [
    { id: 'classic', label: 'Brushed Steel', desc: 'Fine linear metallic sheen' },
    { id: 'flat', label: 'Chrome Sheen', desc: 'High-contrast specular ribbon' },
    { id: 'textured', label: 'Hammered', desc: 'Planished forged metal dimples' },
  ],
  leather: [
    { id: 'classic', label: 'Pebbled Hide', desc: 'Cellular full-grain leather' },
    { id: 'flat', label: 'Suede Nap', desc: 'Soft brushed matte micro-grain' },
    { id: 'textured', label: 'Worn Crackle', desc: 'Aged creased saddle hide' },
  ],
  tileWork: [
    { id: 'classic', label: 'Herringbone', desc: 'Crisp interlocking 90° tile bond' },
    { id: 'flat', label: '3D Parquet', desc: 'Isometric tumbling-block cubes' },
    { id: 'textured', label: 'Glass Mosaic', desc: 'Geometric glazed square tiles' },
  ],
  metalPlate: [
    { id: 'classic', label: 'Diamond Plate', desc: 'Raised industrial steel tread lugs' },
    { id: 'flat', label: 'Perf Steel', desc: 'Staggered punched metal vent grid' },
    { id: 'textured', label: 'Corrugated', desc: 'Ribbed galvanized metal siding' },
  ],
  quilt: [
    { id: 'classic', label: 'Diamond Quilt', desc: 'Padded stitch lines with tufted buttons' },
    { id: 'flat', label: 'Basket Weave', desc: 'Interlocking woven wicker & carbon blocks' },
    { id: 'textured', label: 'Houndstooth', desc: 'Sharp classic woven fashion checks' },
  ],
  light: [
    { id: 'classic', label: 'Soft Glow', desc: 'Continuous radiant light beam & soft aura' },
    { id: 'flat', label: 'Sunbeam Wash', desc: 'Wide feathered atmospheric light shaft' },
  ],
  bubbles: [
    { id: 'classic', label: 'Soap Orb', desc: 'Glossy iridescent sphere' },
    { id: 'textured', label: 'Micro Foam', desc: 'Fizzy bubble spray' },
  ],
  sparkles: [
    { id: 'classic', label: '4-Pt Glint', desc: 'Classic diamond sparkle' },
    { id: 'flat', label: '8-Pt Burst', desc: 'Radiant multi-ray star' },
    { id: 'textured', label: 'Stardust', desc: 'Shimmering micro-glints' },
  ],
  stars: [
    { id: 'classic', label: '5-Pt Star', desc: 'Classic celestial star' },
    { id: 'textured', label: 'Starfield', desc: 'Scattered multi-size cluster' },
  ],
  geoShapes: [
    { id: 'classic', label: 'Solid Circle', desc: 'Crisp filled circle dot stamp' },
    { id: 'flat', label: 'Solid Square', desc: 'Crisp filled geometric square stamp' },
    { id: 'textured', label: 'Solid Triangle', desc: 'Clean filled equilateral triangle stamp' },
  ],
  outlineShapes: [
    { id: 'classic', label: 'Circle Ring', desc: 'Crisp hollow circular halo outline' },
    { id: 'flat', label: 'Square Frame', desc: 'Hollow geometric box outline' },
    { id: 'textured', label: 'Triangle Frame', desc: 'Crisp hollow triangle outline' },
  ],
  hearts: [
    { id: 'classic', label: 'Classic Heart', desc: 'Symmetric smooth heart icon' },
    { id: 'textured', label: 'Faceted Gem', desc: 'Cut diamond jewel emblem' },
  ],
  arrows: [
    { id: 'classic', label: 'Stroke Arrow', desc: 'Directional arrow aligned with path' },
  ],
  ribbons: [
    { id: 'classic', label: 'Silk Ribbon', desc: 'Shaded 3D flowing satin twist' },
    { id: 'flat', label: 'Double Streamer', desc: 'Twin parallel festive ribbons' },
    { id: 'textured', label: 'Curly Trim', desc: 'Scalloped decorative ribbon edge' },
  ],
  speechBubble: [
    { id: 'classic', label: 'Speech Bubble', desc: 'Single-tap comic dialogue balloon' },
    { id: 'flat', label: 'Thought Cloud', desc: 'Single-tap cloud with trailing dots' },
    { id: 'textured', label: 'Action Burst', desc: 'Single-tap comic impact starburst' },
  ],
  halftone: [
    { id: 'classic', label: 'Polka Dots', desc: 'Even staggered polka dot array' },
    { id: 'flat', label: 'Comic Screen', desc: 'Graduated pop-art halftone dots' },
  ],
  stripes: [
    { id: 'classic', label: 'Parallel Stripes', desc: 'Clean evenly spaced ribbon bands' },
    { id: 'flat', label: 'Chevron Zigzag', desc: 'Bold repeating V-chevron pattern' },
    { id: 'textured', label: 'Scallop Waves', desc: 'Layered overlapping wave arcs' },
  ],
  gridPattern: [
    { id: 'classic', label: 'Checkerboard', desc: 'Alternating 3×3 crisp squares' },
    { id: 'flat', label: 'Graph Grid', desc: 'Clean intersecting windowpane grid' },
    { id: 'textured', label: 'Argyle Lattice', desc: 'Diamond harlequin & cross-stitch' },
  ],
  hatch: [
    { id: 'classic', label: 'Crosshatch', desc: 'Seamless ink-style crosshatch mesh' },
    { id: 'flat', label: 'Art Deco Fan', desc: 'Interlocking geometric sunburst arcs' },
  ],
  chains: [
    { id: 'classic', label: 'Cable Chain', desc: 'Alternating flat & edge-on metal links' },
    { id: 'flat', label: 'Curb Link', desc: 'Heavy beveled interlocking flat links' },
    { id: 'textured', label: 'Bead Chain', desc: 'Linked metallic ball-bead chain' },
  ],
  fencing: [
    { id: 'classic', label: 'Chain-Link', desc: 'Seamless diamond wire mesh fence' },
    { id: 'flat', label: 'Barbed Wire', desc: 'Twisted steel cable with 4-point barbs' },
    { id: 'textured', label: 'Iron Picket', desc: 'Wrought-iron spear posts & crossbars' },
  ],
  rope: [
    { id: 'classic', label: 'Twisted Rope', desc: 'Helical 3-strand nautical cord' },
    { id: 'flat', label: 'Braided Cord', desc: 'Interlocking herringbone plait trim' },
    { id: 'textured', label: 'Stitched Seam', desc: 'Crisp tailored double sewing track' },
  ],
  lace: [
    { id: 'classic', label: 'Fishnet Mesh', desc: 'Seamless knotted diamond netting' },
    { id: 'flat', label: 'Hex Wire', desc: 'Geometric hexagonal grille lattice' },
    { id: 'textured', label: 'Eyelet Lace', desc: 'Scalloped geometric lace doily mesh' },
  ],
  smoke: [
    { id: 'classic', label: 'Soft Mist', desc: 'Translucent drifting atmospheric wash' },
    { id: 'flat', label: 'Heavy Haze', desc: 'Rich layered billowing painterly veil' },
  ],
  fire: [
    { id: 'classic', label: 'Licking Flame', desc: 'Layered glowing plasma flame tongues' },
    { id: 'flat', label: 'Glowing Embers', desc: 'Drifting incandescent fire sparks' },
    { id: 'textured', label: 'Heat Sparks', desc: 'Rising crackling flame wisps & ash' },
  ],
  bokeh: [
    { id: 'classic', label: 'Soft Bokeh', desc: 'Creamy luminous photographic orbs' },
    { id: 'flat', label: 'Hex Flare', desc: 'Crisp 6-sided camera lens flares' },
    { id: 'textured', label: 'Rim Dust', desc: 'Floating backlit glowing dust motes' },
  ],
  splatter: [
    { id: 'classic', label: 'Fine Flick Mist', desc: 'Natural ink & watercolor spray flicks' },
    { id: 'flat', label: 'Gravity Drip', desc: 'Organic wet paint beads with downward runs' },
    { id: 'textured', label: 'Brush Flick', desc: 'Directional ink & paint flick streaks' },
  ],
};

export type StabilizerMode = 'constant' | 'fast-strokes';

export interface ToolSettings {
  size: number;
  minSizePx?: number;
  maxSizePx?: number;
  opacity: number;
  stampStyle?: BrushStampStyle;
  brushFlavor?: BrushFlavor; // specialized artist brush recipe profile
  taper: number; // 0 - 1
  thinness: number; // 0 - 1
  streamline: number; // 0 - 1
  ropeStabilization?: number; // 0 - 1 pull-string / lazy-mouse stabilization
  stabilizerMode?: StabilizerMode; // 'constant' | 'fast-strokes' real-time stabilizer response
  smoothing: number; // 0 - 1
  nozzleSpread: number; // 0.1 - 1
  nozzleMode: AirbrushNozzleMode;
  scatterRandomness: number; // 0 - 1 (randomizes texture/stamp scatter, size, and angle)
  colorRandomness: number; // 0 - 1 (randomizes hue/tone/gradient shift per stamp)
  multiColorEnabled: boolean;
  multiColorMode: MultiColorMode;
  multiColorOrientation?: MultiColorOrientation; // 'horizontal' (back-to-back) | 'vertical' (side-to-side)
  multiColors: string[]; // ordered palette for rainbow / multi-color painting
  blendModeType?: BlendToolMode; // 'smudge' | 'soften' (Blur) | 'watercolor' (Water Blend)
  blendSampleAllLayers?: boolean; // sample across all visible layers while depositing on active layer
  blendPressureEnabled?: boolean; // toggle pressure sensitivity modulation on/off for Smudge/Blend
  blendPressure?: number; // 0 - 1 pressure sensitivity response for Blend/Smudge tool
  blendSmoothingCurve?: BlendSmoothingCurve; // cubic Bezier falloff & transition curve for Smudge/Blend
  eraserStyle?: EraserStyle; // 'hard' | 'soft' | 'kneaded' | 'textured' for Eraser tool
  bristleSpread?: number; // 0 - 1 bristle fanning / spreading under pressure
  wetness?: number; // 0 - 1 dry brush (0) to wet paint mixing & pooling (1)
  mixSpeed?: number; // 0 - 1 how quickly colors start mixing on canvas (defaults to wetness when unset)
  mixDryPaint?: boolean; // when true, picks up & blends dried paint on the active layer as well as wet paint
  pigmentMixing?: boolean; // Kubelka-Munk physically-based spectral pigment mixing (Blue + Yellow = Green)
  fillTolerance?: number; // 0 - 120 flood fill edge match tolerance
  patternPlacement?: PatternPlacementMode; // 'follow' (stroke-aligned) | 'flow' (curve-wrap) | 'fixed' (canvas-locked)
  patternScale?: number; // 0.5 - 2.0 geometric pattern cell scale multiplier
  patternAngle?: number; // -90 - 90 degrees geometric pattern angle offset
  shaderParams?: BrushShaderParams; // Phase 4: Exposed Brush Studio shader & custom .abr tip parameters
}

export function getEffectiveMixSpeed(settings?: Partial<ToolSettings> | null): number {
  if (!settings) return 0;
  const raw =
    typeof settings.mixSpeed === 'number' ? settings.mixSpeed : (settings.wetness ?? 0);
  return Math.max(0, Math.min(1, raw));
}

export function isColorMixingBrush(settings?: Partial<ToolSettings> | null): boolean {
  return getEffectiveMixSpeed(settings) > 0.05;
}

export function getMixSpeedLabel(mixSpeed: number): string {
  if (mixSpeed <= 0.05) return 'Off';
  if (mixSpeed < 0.35) return 'Slow';
  if (mixSpeed < 0.68) return 'Medium';
  if (mixSpeed < 0.9) return 'Fast';
  return 'Instant';
}

export type BrushTipShapeId =
  | 'default'
  | 'round'
  | 'chisel'
  | 'charcoal'
  | 'bristle'
  | 'cloud'
  | 'spatter'
  | 'custom';

export type GrainMode = 'texturized' | 'moving';
export type GrainZoomMode = 'followSize' | 'cropped';
export type DualBrushCombineMode = 'multiply' | 'subtract' | 'colorBurn';
export type NibAngleMode = 'followStroke' | 'fixedAngle';

export interface BrushShaderParams {
  enabled: boolean;
  spacing: number;
  roundness: number;
  angle: number;
  followStrokeAngle: boolean;
  nibAngleMode?: NibAngleMode;
  hardness: number;
  minSize?: number;
  grainDepth: number;
  grainDepthMin?: number;
  grainScale: number;
  grainMode?: GrainMode;
  grainMovement?: number;
  grainZoomMode?: GrainZoomMode;
  grainFollowStrokeAngle?: boolean;
  grainOffsetJitter?: number;
  toothSoftness?: number;
  grainContrast?: number;
  grainBrightness?: number;
  useCanvasPaperGrain?: boolean;
  dualBrushEnabled?: boolean;
  dualTipId?: ProceduralTipId;
  dualTipImageDataUrl?: string;
  dualTipSourceName?: string;
  dualCombineMode?: DualBrushCombineMode;
  dualScale?: number;
  dualSpacing?: number;
  dualScatter?: number;
  sizeJitter: number;
  opacityJitter: number;
  angleJitter: number;
  scatter: number;
  pressureSize: number;
  pressureOpacity: number;
  pressureCurveGamma?: number;
  pressureToOpacityCurve?: [number, number];
  tipShape: BrushTipShapeId;
  tipImageDataUrl?: string;
  grainImageDataUrl?: string;
  tipSourceName?: string;
  proceduralTipId?: ProceduralTipId;
  grainTextureId?: SeamlessGrainId;
  tiltSize?: number;
  tiltAngle?: number;
  velocitySize?: number;
  velocityToSize?: number;
  velocityToDryBreak?: number;
  dwellBleed?: number;
  entryDwell?: number;
  exitDwell?: number;
  dilutionFade?: number;
  wedgeTaper?: number;
  strokeGlazeMode?: boolean;
  clearWaterMode?: boolean;
  waterLiftMode?: boolean;
  impastoDepth?: number;
  fadeRate?: number;
  stippleDotRatio?: number;
  sketchesPatternId?: string;
  /** Optional semantic hint for imported Krita presets (e.g. erasers or pure smudge blenders) */
  kritaPresetRole?: 'paint' | 'eraser' | 'blender' | 'smudge';
}

export const DEFAULT_BRUSH_SHADER_PARAMS: BrushShaderParams = {
  enabled: false,
  spacing: 0.14,
  roundness: 1,
  angle: 0,
  followStrokeAngle: true,
  nibAngleMode: 'followStroke',
  hardness: 0.82,
  grainDepth: 0.12,
  grainDepthMin: 0,
  grainScale: 1,
  grainMode: 'texturized',
  grainMovement: 0.5,
  grainZoomMode: 'cropped',
  grainFollowStrokeAngle: false,
  grainOffsetJitter: 0.45,
  toothSoftness: 0.36,
  grainContrast: 1.2,
  grainBrightness: 0,
  useCanvasPaperGrain: false,
  dualBrushEnabled: false,
  dualCombineMode: 'multiply',
  dualScale: 1.0,
  dualSpacing: 0.2,
  dualScatter: 0.12,
  sizeJitter: 0,
  opacityJitter: 0,
  angleJitter: 0,
  scatter: 0,
  pressureSize: 0.72,
  pressureOpacity: 0.25,
  pressureCurveGamma: 1,
  velocityToSize: 0,
  velocityToDryBreak: 0,
  dwellBleed: 0,
  entryDwell: 0,
  exitDwell: 0,
  dilutionFade: 0,
  wedgeTaper: 0,
  strokeGlazeMode: false,
  clearWaterMode: false,
  waterLiftMode: false,
  impastoDepth: 0,
  tipShape: 'default',
};

export type WorkspaceLayoutMode = 'auto' | 'phone' | 'tablet' | 'desktop';

export interface VectorPoint {
  x: number;
  y: number;
  p: number;
  t?: number;
  color?: string;
  tiltMag?: number;
  azimuth?: number;
  twist?: number;
}

export type VectorOpGeometry =
  | { kind: 'freehand'; points: VectorPoint[] }
  | { kind: 'line'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'arc'; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }
  | { kind: 'circle'; cx: number; cy: number; radius: number }
  | { kind: 'oval'; cx: number; cy: number; rx: number; ry: number; angle: number }
  | { kind: 'polygon'; vertices: { x: number; y: number }[]; closed: boolean };

export interface VectorStrokeOp {
  id: string;
  tool: Exclude<ToolType, 'fill' | 'blend'>;
  color: string;
  settings: ToolSettings;
  symmetry: SymmetryMode;
  alphaLock: boolean;
  rngSeed: number;
  geometry: VectorOpGeometry;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export type AdjustmentType = 'curves' | 'hsl' | 'levels' | 'gradient-map';

export interface CurvePoint {
  x: number; // 0..1 input luminance
  y: number; // 0..1 output luminance
}

export interface AdjustmentConfig {
  type: AdjustmentType;
  curves: {
    channel: 'rgb' | 'r' | 'g' | 'b';
    points: CurvePoint[];
  };
  hsl: {
    hue: number; // -180..180
    saturation: number; // -100..100
    lightness: number; // -100..100
  };
  levels: {
    blackPoint: number; // 0..0.95
    midtones: number; // 0.2..3.0 gamma
    whitePoint: number; // 0.05..1
    outBlack: number; // 0..1
    outWhite: number; // 0..1
  };
  gradientMap: {
    presetId: string;
    stops: string[];
    intensity: number; // 0..1
    reverse: boolean;
  };
}

export const ADJUSTMENT_TYPE_LABELS: Record<AdjustmentType, string> = {
  curves: 'Curves',
  hsl: 'Hue / Sat',
  levels: 'Levels',
  'gradient-map': 'Gradient Map',
};

export const ADJUSTMENT_GRADIENT_PRESETS: { id: string; label: string; stops: string[] }[] = [
  { id: 'sunset', label: 'Sunset Gold', stops: ['#1C1033', '#9D2B5C', '#F27D3B', '#FFE8A3'] },
  { id: 'cinema', label: 'Teal & Amber', stops: ['#0A1926', '#16536E', '#D97B48', '#FCE4B6'] },
  { id: 'neon', label: 'Cyber Neon', stops: ['#0B0F2E', '#5B21B6', '#EC4899', '#38BDF8'] },
  { id: 'noir', label: 'Noir Ink', stops: ['#090A0F', '#2E3446', '#94A3B8', '#F8FAFC'] },
  { id: 'forest', label: 'Emerald Mist', stops: ['#0C1C16', '#1B4D3E', '#679B74', '#E8F3DC'] },
  { id: 'sepia', label: 'Warm Sepia', stops: ['#1A120B', '#5C3A21', '#B88454', '#F5E6CC'] },
];

export const CURVES_PRESETS: { id: string; label: string; points: CurvePoint[] }[] = [
  {
    id: 'linear',
    label: 'Reset',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.75 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 's-curve',
    label: 'S-Curve',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.18 },
      { x: 0.5, y: 0.52 },
      { x: 0.75, y: 0.83 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'matte',
    label: 'Matte Film',
    points: [
      { x: 0, y: 0.09 },
      { x: 0.25, y: 0.24 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.77 },
      { x: 1, y: 0.94 },
    ],
  },
  {
    id: 'lift',
    label: 'Brighten',
    points: [
      { x: 0, y: 0.04 },
      { x: 0.25, y: 0.36 },
      { x: 0.5, y: 0.64 },
      { x: 0.75, y: 0.85 },
      { x: 1, y: 1 },
    ],
  },
];

export function createDefaultAdjustment(type: AdjustmentType = 'curves'): AdjustmentConfig {
  return {
    type,
    curves: {
      channel: 'rgb',
      points:
        type === 'curves'
          ? [
              { x: 0, y: 0 },
              { x: 0.25, y: 0.2 },
              { x: 0.5, y: 0.52 },
              { x: 0.75, y: 0.82 },
              { x: 1, y: 1 },
            ]
          : [
              { x: 0, y: 0 },
              { x: 0.25, y: 0.25 },
              { x: 0.5, y: 0.5 },
              { x: 0.75, y: 0.75 },
              { x: 1, y: 1 },
            ],
    },
    hsl: {
      hue: 0,
      saturation: type === 'hsl' ? 18 : 0,
      lightness: 0,
    },
    levels: {
      blackPoint: type === 'levels' ? 0.04 : 0,
      midtones: 1.0,
      whitePoint: type === 'levels' ? 0.96 : 1,
      outBlack: 0,
      outWhite: 1,
    },
    gradientMap: {
      presetId: ADJUSTMENT_GRADIENT_PRESETS[0].id,
      stops: [...ADJUSTMENT_GRADIENT_PRESETS[0].stops],
      intensity: 0.72,
      reverse: false,
    },
  };
}

export interface LayerGroupMeta {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0 - 1
  blendMode: BlendMode;
  collapsed: boolean;
  maskEnabled: boolean;
  maskInverted?: boolean;
}

export interface VectorInkPoint {
  x: number;
  y: number;
  pressure: number; // 0.05 .. 1.0
}

export interface VectorInkStroke {
  id: string;
  color: string;
  opacity: number; // 0 .. 1
  baseSize: number; // px diameter at full pressure
  taper: number; // 0 .. 1 tip taper
  streamline: number; // 0 .. 1 smoothing factor
  points: VectorInkPoint[];
}

export interface LayerMeta {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0 - 1
  blendMode: BlendMode;
  alphaLock: boolean;
  clipped?: boolean;
  kind?: 'raster' | 'adjustment' | 'vector';
  adjustment?: AdjustmentConfig;
  vectorStrokes?: VectorInkStroke[];
  groupId?: string | null;
}

export interface ViewportTransform {
  x: number; // pan X in CSS px
  y: number; // pan Y in CSS px
  scale: number; // zoom factor (0.08 - 16)
  rotation: number; // canvas rotation in radians
}

export type CanvasBgMode = 'transparent' | (string & {});

export type PaperTextureMode =
  | 'smooth'
  | 'hot-press'
  | 'cold-press'
  | 'rough-watercolor'
  | 'sketch'
  | 'canvas-weave'
  | 'laid-charcoal';

export const PAPER_TEXTURE_PRESETS: {
  id: PaperTextureMode;
  label: string;
  desc: string;
}[] = [
  { id: 'smooth', label: 'Plain Smooth', desc: 'Clean plate board for crisp ink' },
  { id: 'sketch', label: 'Fine Grain', desc: 'Subtle drafting tooth for graphite & pencil' },
  { id: 'hot-press', label: 'Hot-Press Cotton', desc: 'Silky pressed cotton with fine tooth' },
  { id: 'cold-press', label: 'Cold-Press Block', desc: 'Balanced cotton rag watercolor tooth' },
  { id: 'rough-watercolor', label: 'Rough Torchon', desc: 'Deep valleys & dry-brush gaps' },
  { id: 'canvas-weave', label: 'Linen Canvas', desc: 'Woven warp & weft linen threads' },
  { id: 'laid-charcoal', label: 'Laid Charcoal', desc: 'Parallel laid ribs & fine chain lines' },
];

export const CANVAS_BG_PRESETS: { value: CanvasBgMode; label: string }[] = [
  { value: '#FFFFFF', label: 'White' },
  { value: '#F7F3EA', label: 'Warm Paper' },
  { value: '#E6DEC8', label: 'Linen Ground' },
  { value: '#E4D7C5', label: 'Kraft Tan' },
  { value: '#9C8268', label: 'Raw Umber' },
  { value: '#A36246', label: 'Burnt Sienna' },
  { value: '#E4ECF5', label: 'Cool Mist' },
  { value: '#DCE7DC', label: 'Sage' },
  { value: '#383C47', label: 'Slate' },
  { value: '#18181C', label: 'Charcoal' },
  { value: '#09090B', label: 'Midnight' },
  { value: 'transparent', label: 'Clear' },
];

export interface CanvasPreset {
  id: string;
  label: string;
  ratio?: string;
  width: number;
  height: number;
}

// High-resolution pixel canvases for razor-sharp brush painting, blending, and fine detail zoom
export const CANVAS_PRESETS: CanvasPreset[] = [
  { id: 'portrait-hd', label: 'Portrait', ratio: '3:4', width: 2400, height: 3200 },
  { id: 'square-hd', label: 'Square', ratio: '1:1', width: 2400, height: 2400 },
  { id: 'landscape-wide', label: 'Landscape', ratio: '16:9', width: 3200, height: 1800 },
  { id: 'phone-wallpaper', label: 'Phone Wallpaper', ratio: '9:16', width: 1440, height: 3200 },
  { id: 'landscape-hd', label: 'Classic Print', ratio: '4:3', width: 3200, height: 2400 },
  { id: 'ultra-hd', label: 'Ultra HD Poster', ratio: '3:4', width: 3000, height: 4000 },
];

export interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HistoryEntry =
  | {
      type: 'tile-patch';
      patch: SparseTilePatch;
    }
  | {
      type: 'patch';
      layerId: string;
      rect: DirtyRect;
      before: ImageData;
      after: ImageData;
    }
  | {
      type: 'multi-patch';
      patches: {
        layerId: string;
        rect: DirtyRect;
        before: ImageData;
        after: ImageData;
      }[];
    }
  | {
      type: 'layer-add';
      layer: LayerMeta;
      index: number;
      prevActiveId: string;
      keepPrevActive?: boolean;
      imageData?: ImageData;
    }
  | {
      type: 'layer-delete';
      layer: LayerMeta;
      index: number;
      imageData: ImageData;
      prevActiveId: string;
      nextActiveId: string;
    }
  | {
      type: 'layer-merge';
      upperLayer: LayerMeta;
      upperIndex: number;
      upperData: ImageData;
      lowerLayerId: string;
      lowerBefore: ImageData;
      lowerAfter: ImageData;
      prevActiveId: string;
    }
  | {
      type: 'layers-merge';
      beforeLayers: LayerMeta[];
      afterLayers: LayerMeta[];
      removedLayers: { layer: LayerMeta; data: ImageData }[];
      targetLayerId: string;
      targetBefore: ImageData;
      targetAfter: ImageData;
      prevActiveId: string;
      nextActiveId: string;
    }
  | {
      type: 'layer-reorder';
      fromIndex: number;
      toIndex: number;
    }
  | {
      type: 'layer-visibility';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-opacity';
      layerId: string;
      before: number;
      after: number;
    }
  | {
      type: 'layer-blend';
      layerId: string;
      before: BlendMode;
      after: BlendMode;
    }
  | {
      type: 'layer-alphalock';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-clip';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-adjustment';
      layerId: string;
      before: AdjustmentConfig;
      after: AdjustmentConfig;
    }
  | {
      type: 'group-mask-patch';
      groupId: string;
      patch: SparseTilePatch;
    }
  | {
      type: 'vector-strokes';
      layerId: string;
      before: VectorInkStroke[];
      after: VectorInkStroke[];
    };

export interface SavedLayerRecord {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode?: BlendMode;
  alphaLock?: boolean;
  clipped?: boolean;
  kind?: 'raster' | 'adjustment' | 'vector';
  adjustment?: AdjustmentConfig;
  vectorStrokes?: VectorInkStroke[];
  groupId?: string | null;
  blob: Blob;
  vectorOps?: VectorStrokeOp[]; // legacy migration support
}

export interface SavedLayerGroupRecord {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  collapsed: boolean;
  maskEnabled: boolean;
  maskInverted?: boolean;
  maskBlob?: Blob | null;
}

export type SelectionToolMode = 'freehand' | 'rectangle' | 'ellipse';

export type SelectionRegion =
  | { kind: 'freehand'; points: { x: number; y: number }[]; inverted: boolean }
  | { kind: 'rectangle'; x: number; y: number; w: number; h: number; inverted: boolean }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; inverted: boolean };

export type ModifyButtonAction = 'eyedropper' | 'quickmenu' | 'copypaste' | 'clear-layer';
export type TouchHoldAction = 'eyedropper' | 'shape-hold' | 'off';
export type AccessibilityTextScale = 'default' | 'large' | 'xlarge';

export type SPenPalmMode = 'off' | 'palm-reject' | 'finger-pan';
export type SPenButtonAction =
  | 'hold-eraser'
  | 'hold-blend'
  | 'toggle-eraser'
  | 'toggle-blend'
  | 'eyedropper'
  | 'value-check'
  | 'quickmenu'
  | 'undo'
  | 'color-picker'
  | 'off';

export interface SPenPressureCurve {
  x1: number; // 0.05..0.95
  y1: number; // 0..1
  x2: number; // 0.05..0.95
  y2: number; // 0..1
}

export interface SPenInputSample {
  tiltX: number; // degrees -90..90
  tiltY: number; // degrees -90..90
  twist: number; // degrees 0..359
}

export type FloatingWidgetId = 'layers' | 'colors' | 'dock' | 'assist';

export type FloatingDockAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'left-center'
  | 'right-center'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'free';

export interface FloatingWidgetLayout {
  dock: FloatingDockAnchor;
  x: number; // normalized 0..1 when dock === 'free'
  y: number; // normalized 0..1 when dock === 'free'
  scale: number; // 0.75..1.65
}

export type FloatingLayoutConfig = Record<FloatingWidgetId, FloatingWidgetLayout>;

export type ResizableControlId = 'topbar' | 'sliders' | 'layers' | 'colors' | 'dock' | 'steady';

export interface UiElementScales {
  topbar: number; // 0.75..1.65
  sliders: number; // 0.75..1.65
  steady: number; // 0.75..1.65
}

export interface InterfacePrefs {
  rightHandInterface: boolean;
  showBrushCursor: boolean;
  autoHideWhileDrawing: boolean;
  sidebarYOffset: number;
  modifyAction: ModifyButtonAction;
  rotateWithPinch: boolean;
  lockZoom: boolean;
  twoFingerUndo: boolean;
  threeFingerRedo: boolean;
  rapidUndoRedoHold: boolean;
  threeFingerScrubClear: boolean;
  threeFingerSwipeCopyPaste: boolean;
  fourFingerFullscreen: boolean;
  quickPinchFit: boolean;
  touchHoldAction: TouchHoldAction;
  touchHoldDelayMs: number;
  singleTouchCompanion: boolean;
  // Procreate Accessibility suite
  colorNotifications: boolean;
  colorCardsView: boolean;
  feedbackSounds: boolean;
  spokenFeedback: boolean;
  globalStabilization: number; // 0..1 global StreamLine stabilization
  globalMotionFiltering: number; // 0..1 global tremor / jitter motion filtering
  hoverBrushPreview: boolean; // live brush outline preview on stylus/mouse hover
  highContrastCursor: boolean; // high-visibility dual-ring brush cursor + crosshair
  textScale: AccessibilityTextScale; // Dynamic Type / Larger Accessibility Text
  highContrastUI: boolean; // WCAG AAA high-contrast studio UI surfaces & borders
  reduceMotion: boolean; // Reduce UI motion & transitions
  // Samsung S Pen (Procreate Stylus Suite for Galaxy phones & tablets)
  sPenOnlyMode: SPenPalmMode; // 'off' | 'palm-reject' | 'finger-pan'
  sPenFingerBlend: boolean; // 1-finger drag smoothly blends while S Pen draws
  sPenPressureEnabled: boolean;
  sPenPressureOpacity: number; // 0..1 how strongly light S Pen pressure softens opacity
  sPenPressureCurve: SPenPressureCurve; // interactive cubic Bezier pressure curve
  sPenTiltEnabled: boolean; // side-of-nib shading width & grain boost
  sPenTiltStrength: number; // 0..1 tilt shading intensity
  sPenAzimuthEnabled: boolean; // rotate flat/calligraphy brush shape to S Pen compass angle
  sPenHoverPreview: boolean; // Samsung Air View live hover brush outline & tilt reticle
  sPenHoverColorPreview: boolean; // tinted brush footprint preview inside Air View hover ring
  sPenButtonAction: SPenButtonAction; // S Pen side barrel button primary action
  sPenDoublePressAction: Exclude<SPenButtonAction, 'hold-eraser' | 'hold-blend'>; // double-press barrel shortcut
  sPenHaptics: boolean; // subtle Samsung vibration feedback on S Pen button & snap actions
  // Phase 4: Adaptive Workspace Layouts (Android Phone, Tablet & Desktop PWA)
  workspaceLayoutMode?: WorkspaceLayoutMode;
  desktopStudioRail?: boolean;
  autoDeviceScale?: boolean;
  overlayScaleOverride?: number;
  uiScales?: UiElementScales;
  themeMode?: 'system' | 'light' | 'dark';
  nightPaper?: boolean;
  paperTint?: 'white' | 'cream' | 'sepia' | 'cool' | 'slate';
}

export interface GalleryArtworkSummary {
  id: string;
  title: string;
  width: number;
  height: number;
  layerCount: number;
  hasVectorLayers?: boolean;
  hasAdjustmentLayers?: boolean;
  updatedAt: number;
  deletedAt?: number | null;
  thumbnailDataUrl?: string;
}

export interface SavedProjectRecord {
  id: string;
  title?: string;
  width: number;
  height: number;
  background: CanvasBgMode;
  paperTexture?: PaperTextureMode;
  paperTextureStrength?: number;
  activeLayerId: string;
  layers: SavedLayerRecord[];
  layerGroups?: SavedLayerGroupRecord[];
  reference?: SavedReferenceRecord | null;
  thumbnailDataUrl?: string;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface CustomBrushPreset {
  id: string;
  name: string;
  baseTool: BrushToolType;
  settings: ToolSettings;
  createdAt: number;
  sourceKind?: 'builtin' | 'procedural' | 'userImported' | 'userPhoto';
  /** Compact embedded icon thumbnail (e.g. Krita .kpp preset icon) */
  iconDataUrl?: string;
}

export interface BrushSetCollection {
  id: string;
  name: string;
  subtitle?: string;
  icon?: string;
  isDefault?: boolean;
  defaultCategory?: BrushCategory;
  /** Ordered brush identifiers: built-in BrushToolType or custom brush id ('cb-...') */
  brushIds: string[];
}

export interface BrushLibraryCollection {
  id: string;
  name: string;
  isDefault?: boolean;
  sets: BrushSetCollection[];
  customBrushes: Record<string, CustomBrushPreset>;
  createdAt: number;
}

export type BrushLibraryExportPayload =
  | {
      format: 'atelier-brush-v1';
      kind: 'brush';
      brush: CustomBrushPreset;
    }
  | {
      format: 'atelier-brush-v1';
      kind: 'set';
      set: {
        name: string;
        subtitle?: string;
        brushes: CustomBrushPreset[];
      };
    }
  | {
      format: 'atelier-brush-v1';
      kind: 'library';
      library: {
        name: string;
        sets: {
          name: string;
          subtitle?: string;
          brushes: CustomBrushPreset[];
        }[];
      };
    };

/** Hard ceiling across all layer kinds (matches Firestore per-artwork layer rules) */
export const MAX_TOTAL_LAYERS = 64;

/**
 * Resolution-aware pixel layer limit so illustrators aren't bottlenecked at 12 layers
 * while keeping Android WebView GPU/RAM usage predictable.
 * Live Adjustment Layers and Layer Groups do NOT count against this pixel budget.
 */
export function getMaxRasterLayers(width: number, height: number): number {
  const megapixels = (Math.max(1, width) * Math.max(1, height)) / 1_000_000;
  if (megapixels <= 1.6) return 36;
  if (megapixels <= 3.6) return 24;
  return 16;
}

/** Counts pixel-backed layers (raster & vector), excluding live adjustment layers. */
export function countRasterLayers(layers: readonly LayerMeta[]): number {
  let count = 0;
  for (let i = 0; i < layers.length; i++) {
    if (layers[i].kind !== 'adjustment') {
      count += 1;
    }
  }
  return count;
}
