import {
  BrushLibraryCollection,
  BrushSetCollection,
  BrushToolType,
  CustomBrushPreset,
  ToolSettings,
  ToolType,
} from '../types/studio';

export const DEFAULT_STUDIO_LIBRARY_ID = 'lib-studio-default';
export const DEFAULT_CLASSIC_LIBRARY_ID = 'lib-classic-default';

interface CuratedPresetSpec {
  id: string;
  name: string;
  baseTool: BrushToolType;
  overrides?: Partial<ToolSettings>;
}

interface CuratedSetSpec {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  builtInIds?: BrushToolType[];
  presets: CuratedPresetSpec[];
}

const AURORA_COLORS = ['#34D399', '#22D3EE', '#818CF8', '#F472B6'];
const SUNSET_COLORS = ['#FF4D6D', '#FF8E53', '#FFD166', '#9B5DE5'];
const PASTEL_COLORS = ['#FDA4AF', '#FDE68A', '#A7F3D0', '#BFDBFE', '#DDD6FE'];

const STUDIO_LIBRARY_SPECS: CuratedSetSpec[] = [
  {
    id: 'studio-essentials',
    name: 'Artist Essentials',
    subtitle: 'Primary Pencil, Vintage Marker, Flow Airbrush, Fountain Pen, Coarse Watercolor, Tattoo Inker, Synthetic Acrylic/Oil & Color Builder.',
    icon: 'pastel',
    presets: [
      {
        id: 'cb-ess-primary-pencil',
        name: 'Primary Pencil',
        baseTool: 'pencil',
        overrides: {
          size: 4,
          opacity: 0.88,
          stampStyle: 'classic',
          brushFlavor: 'primary-pencil',
          taper: 0.45,
          thinness: 0.48,
          scatterRandomness: 0.14,
          streamline: 0.16,
        },
      },
      {
        id: 'cb-ess-vintage-marker',
        name: 'Vintage Marker',
        baseTool: 'marker',
        overrides: {
          size: 36,
          opacity: 0.9,
          stampStyle: 'classic',
          brushFlavor: 'vintage-marker',
          taper: 0.04,
          thinness: 0.05,
          streamline: 0.34,
        },
      },
      {
        id: 'cb-ess-flow-airbrush',
        name: 'Flow Airbrush',
        baseTool: 'airbrush',
        overrides: {
          size: 64,
          opacity: 0.72,
          stampStyle: 'classic',
          brushFlavor: 'flow-airbrush',
          nozzleMode: 'cone',
          nozzleSpread: 0.68,
          scatterRandomness: 0.04,
        },
      },
      {
        id: 'cb-ess-technical-pen',
        name: 'Technical Pen',
        baseTool: 'pen',
        overrides: {
          size: 2.5,
          opacity: 0.98,
          stampStyle: 'classic',
          brushFlavor: 'technical-pen',
          taper: 0,
          thinness: 0,
          streamline: 0.46,
        },
      },
      {
        id: 'cb-ess-fountain-pen',
        name: 'Fountain Pen',
        baseTool: 'pen',
        overrides: {
          size: 26,
          opacity: 0.44,
          stampStyle: 'classic',
          brushFlavor: 'fountain-pen',
          taper: 0.22,
          thinness: 0.18,
          wetness: 0.35,
          streamline: 0.42,
        },
      },
      {
        id: 'cb-ess-coarse-watercolor',
        name: 'Coarse Watercolor',
        baseTool: 'water',
        overrides: {
          size: 28,
          opacity: 0.76,
          stampStyle: 'classic',
          brushFlavor: 'coarse-watercolor',
          wetness: 0.88,
          taper: 0.36,
          thinness: 0.28,
          scatterRandomness: 0.28,
        },
      },
      {
        id: 'cb-ess-tattoo-inker',
        name: 'Tattoo Inker',
        baseTool: 'ink',
        overrides: {
          size: 16,
          opacity: 0.96,
          stampStyle: 'classic',
          brushFlavor: 'tattoo-inker',
          taper: 0.32,
          thinness: 0.28,
          streamline: 0.44,
        },
      },
      {
        id: 'cb-ess-charcoal-blend',
        name: 'Charcoal Blend',
        baseTool: 'charcoal',
        overrides: {
          size: 32,
          opacity: 0.62,
          stampStyle: 'textured',
          brushFlavor: 'charcoal-blend',
          taper: 0.26,
          thinness: 0.24,
          scatterRandomness: 0.18,
        },
      },
      {
        id: 'cb-ess-chalk-pastel',
        name: 'Chalk Pastel',
        baseTool: 'pastel',
        overrides: {
          size: 54,
          opacity: 0.94,
          stampStyle: 'classic',
          brushFlavor: 'chalk-pastel',
          taper: 0.14,
          thinness: 0.16,
          scatterRandomness: 0.22,
        },
      },
      {
        id: 'cb-ess-synthetic-acrylic',
        name: 'Synthetic Acrylic',
        baseTool: 'acrylic',
        overrides: {
          size: 56,
          opacity: 0.92,
          stampStyle: 'classic',
          brushFlavor: 'synthetic-acrylic',
          wetness: 0.56,
          bristleSpread: 0.26,
          taper: 0.16,
          thinness: 0.18,
        },
      },
      {
        id: 'cb-ess-synthetic-oil',
        name: 'Synthetic Oil',
        baseTool: 'oil',
        overrides: {
          size: 72,
          opacity: 0.84,
          stampStyle: 'classic',
          brushFlavor: 'synthetic-oil',
          wetness: 0.72,
          bristleSpread: 0.34,
          taper: 0.22,
          thinness: 0.24,
        },
      },
      {
        id: 'cb-ess-color-builder',
        name: 'Color Builder',
        baseTool: 'gouache',
        overrides: {
          size: 84,
          opacity: 0.88,
          stampStyle: 'flat',
          brushFlavor: 'color-builder',
          wetness: 0.48,
          taper: 0.24,
          thinness: 0.22,
        },
      },
    ],
  },
  {
    id: 'studio-pencils',
    name: 'Pencils',
    subtitle: 'Light/hard graphite to very soft leads with unique paper textures and tilt shading.',
    icon: 'pencil',
    builtInIds: ['pencil'],
    presets: [
      {
        id: 'cb-st-pencil-2h',
        name: '2H Hard Graphite',
        baseTool: 'pencil',
        overrides: { size: 5, opacity: 0.58, stampStyle: 'classic', taper: 0.72, thinness: 0.75, scatterRandomness: 0.18 },
      },
      {
        id: 'cb-st-pencil-hb',
        name: 'HB Studio Sketch',
        baseTool: 'pencil',
        overrides: { size: 9, opacity: 0.84, stampStyle: 'classic', taper: 0.6, thinness: 0.58, scatterRandomness: 0.32 },
      },
      {
        id: 'cb-st-pencil-6b',
        name: '6B Soft Graphite',
        baseTool: 'pencil',
        overrides: { size: 22, opacity: 0.94, stampStyle: 'flat', taper: 0.42, thinness: 0.36, scatterRandomness: 0.46 },
      },
      {
        id: 'cb-st-pencil-tilt',
        name: 'Tilt Shading Lead',
        baseTool: 'pencil',
        overrides: { size: 32, opacity: 0.72, stampStyle: 'flat', taper: 0.3, thinness: 0.28, scatterRandomness: 0.54 },
      },
      {
        id: 'cb-st-pencil-tooth',
        name: 'Rough Paper Pencil',
        baseTool: 'pencil',
        overrides: { size: 18, opacity: 0.88, stampStyle: 'textured', taper: 0.48, thinness: 0.42, scatterRandomness: 0.62 },
      },
    ],
  },
  {
    id: 'studio-pens',
    name: 'Pens',
    subtitle: 'Ballpoint and fine-tip pens alongside expressive brushpens and worn, broken nibs.',
    icon: 'pen',
    builtInIds: ['pen'],
    presets: [
      {
        id: 'cb-st-pen-ballpoint',
        name: 'Ballpoint Pen',
        baseTool: 'pen',
        overrides: { size: 4.5, opacity: 0.88, stampStyle: 'classic', taper: 0.35, thinness: 0.55, streamline: 0.35 },
      },
      {
        id: 'cb-st-pen-finetip',
        name: 'Fine-Tip Liner',
        baseTool: 'pen',
        overrides: { size: 3, opacity: 1, stampStyle: 'classic', taper: 0.12, thinness: 0.25, streamline: 0.48 },
      },
      {
        id: 'cb-st-pen-brushpen',
        name: 'Expressive Brushpen',
        baseTool: 'ink',
        overrides: { size: 18, opacity: 0.98, stampStyle: 'flat', taper: 0.84, thinness: 0.78, streamline: 0.52 },
      },
      {
        id: 'cb-st-pen-worn',
        name: 'Worn Broken Nib',
        baseTool: 'pen',
        overrides: { size: 11, opacity: 0.9, stampStyle: 'textured', taper: 0.62, thinness: 0.52, scatterRandomness: 0.34 },
      },
    ],
  },
  {
    id: 'studio-inks',
    name: 'Inks',
    subtitle: 'Creative inking effects from pressure-controlled spatter lines to broad sumi-e brushwork.',
    icon: 'ink',
    builtInIds: ['ink'],
    presets: [
      {
        id: 'cb-st-ink-sumie',
        name: 'Broad Sumi-e Brush',
        baseTool: 'ink',
        overrides: { size: 42, opacity: 0.94, stampStyle: 'flat', taper: 0.78, thinness: 0.66, wetness: 0.35, bristleSpread: 0.25 },
      },
      {
        id: 'cb-st-ink-spatter',
        name: 'Spatter Ink Line',
        baseTool: 'splatter',
        overrides: { size: 34, opacity: 0.94, stampStyle: 'textured', scatterRandomness: 0.52, taper: 0.5 },
      },
      {
        id: 'cb-st-ink-dry',
        name: 'Dry Bristle Ink',
        baseTool: 'brush',
        overrides: { size: 28, opacity: 0.92, stampStyle: 'textured', taper: 0.66, thinness: 0.52, wetness: 0.05, bristleSpread: 0.4 },
      },
      {
        id: 'cb-st-ink-bleed',
        name: 'Wet India Ink',
        baseTool: 'water',
        overrides: { size: 22, opacity: 0.92, stampStyle: 'textured', taper: 0.62, thinness: 0.45, wetness: 0.72 },
      },
    ],
  },
  {
    id: 'studio-markers',
    name: 'Markers',
    subtitle: 'Buildable transparent ink that reveals authentic marker fiber grain on every layer.',
    icon: 'marker',
    builtInIds: ['marker'],
    presets: [
      {
        id: 'cb-st-marker-chisel',
        name: 'Broad Chisel Marker',
        baseTool: 'marker',
        overrides: { size: 46, opacity: 0.64, stampStyle: 'classic', taper: 0.14, thinness: 0.16, streamline: 0.35 },
      },
      {
        id: 'cb-st-marker-brush',
        name: 'Fiber Brush Marker',
        baseTool: 'marker',
        overrides: { size: 28, opacity: 0.74, stampStyle: 'flat', taper: 0.68, thinness: 0.58, streamline: 0.42 },
      },
      {
        id: 'cb-st-marker-high',
        name: 'Studio Highlighter',
        baseTool: 'marker',
        overrides: { size: 54, opacity: 0.42, stampStyle: 'textured', taper: 0.08, thinness: 0.1 },
      },
      {
        id: 'cb-st-marker-felt',
        name: 'Fine Felt Marker',
        baseTool: 'marker',
        overrides: { size: 12, opacity: 0.85, stampStyle: 'flat', taper: 0.25, thinness: 0.28, streamline: 0.38 },
      },
    ],
  },
  {
    id: 'studio-pastels',
    name: 'Pastels',
    subtitle: 'Crumbly colorful marks spanning soft chalk pastels, buttery oil pastels, and wax crayons.',
    icon: 'pastel',
    builtInIds: ['pastel', 'crayon'],
    presets: [
      {
        id: 'cb-st-pastel-chalk',
        name: 'Soft Artist Chalk',
        baseTool: 'pastel',
        overrides: { size: 42, opacity: 0.84, stampStyle: 'classic', scatterRandomness: 0.48, colorRandomness: 0.08 },
      },
      {
        id: 'cb-st-pastel-oil',
        name: 'Buttery Oil Pastel',
        baseTool: 'pastel',
        overrides: { size: 36, opacity: 0.96, stampStyle: 'flat', wetness: 0.32, scatterRandomness: 0.3 },
      },
      {
        id: 'cb-st-pastel-velvet',
        name: 'Velvet Pastel Cloud',
        baseTool: 'pastel',
        overrides: { size: 58, opacity: 0.68, stampStyle: 'textured', scatterRandomness: 0.6 },
      },
      {
        id: 'cb-st-pastel-wax',
        name: 'Crumbly Wax Crayon',
        baseTool: 'crayon',
        overrides: { size: 30, opacity: 0.9, stampStyle: 'textured', scatterRandomness: 0.52 },
      },
    ],
  },
  {
    id: 'studio-oils',
    name: 'Oils',
    subtitle: 'Bold painterly strokes that pull, smudge, and blend wet oil pigment on canvas.',
    icon: 'oil',
    builtInIds: ['oil'],
    presets: [
      {
        id: 'cb-st-oil-loaded',
        name: 'Loaded Oil Round',
        baseTool: 'oil',
        overrides: { size: 46, opacity: 0.95, stampStyle: 'classic', wetness: 0.8, bristleSpread: 0.26 },
      },
      {
        id: 'cb-st-oil-turp',
        name: 'Turpentine Glaze Oil',
        baseTool: 'oil',
        overrides: { size: 64, opacity: 0.72, stampStyle: 'classic', wetness: 0.94, bristleSpread: 0.18 },
      },
      {
        id: 'cb-st-oil-dry',
        name: 'Split Dry Hog Bristle',
        baseTool: 'oil',
        overrides: { size: 52, opacity: 0.9, stampStyle: 'textured', wetness: 0.24, bristleSpread: 0.58 },
      },
      {
        id: 'cb-st-oil-knife',
        name: 'Impasto Palette Knife',
        baseTool: 'paletteKnife',
        overrides: { size: 58, opacity: 0.98, stampStyle: 'classic', wetness: 0.55 },
      },
    ],
  },
  {
    id: 'studio-paints',
    name: 'Paints',
    subtitle: 'Assorted wet media textures, flat bristles, fan sweeps, and impasto painting effects.',
    icon: 'paint',
    builtInIds: ['acrylic', 'paletteKnife'],
    presets: [
      {
        id: 'cb-st-paint-flat',
        name: 'Studio Flat Acrylic',
        baseTool: 'acrylic',
        overrides: { size: 48, opacity: 0.96, stampStyle: 'classic', bristleSpread: 0.3, wetness: 0.48 },
      },
      {
        id: 'cb-st-paint-fan',
        name: 'Wide Fan Bristle',
        baseTool: 'acrylic',
        overrides: { size: 68, opacity: 0.88, stampStyle: 'flat', bristleSpread: 0.56, wetness: 0.32 },
      },
      {
        id: 'cb-st-paint-filbert',
        name: 'Painterly Filbert',
        baseTool: 'brush',
        overrides: { size: 42, opacity: 0.94, stampStyle: 'flat', wetness: 0.42, taper: 0.44 },
      },
      {
        id: 'cb-st-paint-scrape',
        name: 'Trowel Ridge Knife',
        baseTool: 'paletteKnife',
        overrides: { size: 54, opacity: 0.96, stampStyle: 'textured', wetness: 0.4 },
      },
    ],
  },
  {
    id: 'studio-gouache',
    name: 'Gouache',
    subtitle: 'Versatile velvety matte pigment spanning translucent washes to dense opaque coverage.',
    icon: 'gouache',
    builtInIds: ['gouache'],
    presets: [
      {
        id: 'cb-st-gouache-flat',
        name: 'Opaque Matte Flat',
        baseTool: 'gouache',
        overrides: { size: 44, opacity: 0.98, stampStyle: 'classic', wetness: 0.36, taper: 0.24 },
      },
      {
        id: 'cb-st-gouache-round',
        name: 'Creamy Poster Round',
        baseTool: 'gouache',
        overrides: { size: 32, opacity: 0.96, stampStyle: 'flat', wetness: 0.44, taper: 0.42 },
      },
      {
        id: 'cb-st-gouache-wash',
        name: 'Diluted Gouache Wash',
        baseTool: 'water',
        overrides: { size: 78, opacity: 0.62, stampStyle: 'flat', wetness: 0.78 },
      },
      {
        id: 'cb-st-gouache-dry',
        name: 'Dry Matte Scrub',
        baseTool: 'gouache',
        overrides: { size: 50, opacity: 0.88, stampStyle: 'textured', wetness: 0.08, scatterRandomness: 0.36 },
      },
    ],
  },
  {
    id: 'studio-watercolors',
    name: 'Watercolors',
    subtitle: 'Wet transparent brushes for washes, pigment layering, wet-on-wet bleeding, and drying edges.',
    icon: 'water',
    builtInIds: ['water'],
    presets: [
      {
        id: 'cb-st-wc-wash',
        name: 'Wet-on-Wet Wash',
        baseTool: 'water',
        overrides: { size: 118, opacity: 0.68, stampStyle: 'classic', wetness: 0.92, bristleSpread: 0.14 },
      },
      {
        id: 'cb-st-wc-glaze',
        name: 'Flat Glaze Ribbon',
        baseTool: 'water',
        overrides: { size: 84, opacity: 0.56, stampStyle: 'flat', wetness: 0.84, taper: 0.18 },
      },
      {
        id: 'cb-st-wc-bloom',
        name: 'Granulated Pigment Bloom',
        baseTool: 'water',
        overrides: { size: 96, opacity: 0.74, stampStyle: 'textured', wetness: 0.95, scatterRandomness: 0.26 },
      },
      {
        id: 'cb-st-wc-detail',
        name: 'Fine Round Sable',
        baseTool: 'water',
        overrides: { size: 28, opacity: 0.78, stampStyle: 'classic', wetness: 0.72, taper: 0.58, thinness: 0.44 },
      },
      {
        id: 'cb-st-wc-flick',
        name: 'Watercolor Flick & Mist',
        baseTool: 'splatter',
        overrides: { size: 72, opacity: 0.66, stampStyle: 'classic', wetness: 0.8, scatterRandomness: 0.64 },
      },
    ],
  },
  {
    id: 'studio-charcoals',
    name: 'Charcoals',
    subtitle: 'Thick charcoal sticks, fine willow charcoal, and velvety carbon shading with tilt grain.',
    icon: 'charcoal',
    builtInIds: ['charcoal'],
    presets: [
      {
        id: 'cb-st-char-compressed',
        name: 'Compressed Stick',
        baseTool: 'charcoal',
        overrides: { size: 38, opacity: 0.94, stampStyle: 'classic', scatterRandomness: 0.44 },
      },
      {
        id: 'cb-st-char-willow',
        name: 'Fine Willow Charcoal',
        baseTool: 'charcoal',
        overrides: { size: 18, opacity: 0.82, stampStyle: 'flat', taper: 0.52, thinness: 0.46, scatterRandomness: 0.36 },
      },
      {
        id: 'cb-st-char-vine',
        name: 'Airy Vine Dust',
        baseTool: 'charcoal',
        overrides: { size: 58, opacity: 0.68, stampStyle: 'textured', scatterRandomness: 0.64 },
      },
      {
        id: 'cb-st-char-block',
        name: 'Broad Carbon Block',
        baseTool: 'charcoal',
        overrides: { size: 72, opacity: 0.88, stampStyle: 'flat', taper: 0.16, scatterRandomness: 0.56 },
      },
    ],
  },
  {
    id: 'studio-basics',
    name: 'Basics',
    subtitle: 'Clean, simple rounded and studio brushes ideal across painting, shading, and everyday work.',
    icon: 'basics',
    builtInIds: ['brush'],
    presets: [
      {
        id: 'cb-st-basic-hard',
        name: 'Hard Round',
        baseTool: 'pen',
        overrides: { size: 24, opacity: 1, stampStyle: 'classic', taper: 0.15, thinness: 0.18, streamline: 0.25 },
      },
      {
        id: 'cb-st-basic-soft',
        name: 'Soft Round',
        baseTool: 'brush',
        overrides: { size: 34, opacity: 0.92, stampStyle: 'classic', taper: 0.45, thinness: 0.36, wetness: 0.18 },
      },
      {
        id: 'cb-st-basic-air',
        name: 'Soft Airbrush',
        baseTool: 'airbrush',
        overrides: { size: 120, opacity: 0.55, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.52 },
      },
      {
        id: 'cb-st-basic-flat',
        name: 'Simple Flat Brush',
        baseTool: 'brush',
        overrides: { size: 36, opacity: 0.96, stampStyle: 'flat', taper: 0.28, thinness: 0.26 },
      },
    ],
  },
  {
    id: 'studio-lettering',
    name: 'Lettering',
    subtitle: 'Sweeping and precise calligraphy brushes tuned with smooth StreamLine stabilization.',
    icon: 'lettering',
    presets: [
      {
        id: 'cb-st-let-monoline',
        name: 'Monoline Script',
        baseTool: 'pen',
        overrides: { size: 12, opacity: 1, stampStyle: 'classic', taper: 0.08, thinness: 0.1, streamline: 0.82, ropeStabilization: 0.22 },
      },
      {
        id: 'cb-st-let-pointed',
        name: 'Pointed Calligraphy Nib',
        baseTool: 'ink',
        overrides: { size: 18, opacity: 1, stampStyle: 'flat', taper: 0.88, thinness: 0.84, streamline: 0.8, ropeStabilization: 0.25 },
      },
      {
        id: 'cb-st-let-chisel',
        name: 'Broad Chisel Ribbon',
        baseTool: 'ink',
        overrides: { size: 28, opacity: 0.98, stampStyle: 'classic', taper: 0.48, thinness: 0.62, streamline: 0.78, ropeStabilization: 0.2 },
      },
      {
        id: 'cb-st-let-bounce',
        name: 'Bouncy Brush Lettering',
        baseTool: 'marker',
        overrides: { size: 26, opacity: 0.92, stampStyle: 'flat', taper: 0.84, thinness: 0.76, streamline: 0.84, ropeStabilization: 0.28 },
      },
      {
        id: 'cb-st-let-chalk',
        name: 'Textured Chalk Script',
        baseTool: 'pastel',
        overrides: { size: 22, opacity: 0.92, stampStyle: 'classic', taper: 0.64, thinness: 0.56, streamline: 0.76 },
      },
    ],
  },
  {
    id: 'studio-comics',
    name: 'Comics',
    subtitle: 'Comic and manga inking pens, crisp G-nibs, crosshatch liners, and dramatic ink flicks.',
    icon: 'comics',
    presets: [
      {
        id: 'cb-st-comic-gpen',
        name: 'Manga G-Pen',
        baseTool: 'ink',
        overrides: { size: 11, opacity: 1, stampStyle: 'textured', taper: 0.86, thinness: 0.82, streamline: 0.48 },
      },
      {
        id: 'cb-st-comic-brush',
        name: 'Comic Inking Brush',
        baseTool: 'ink',
        overrides: { size: 22, opacity: 1, stampStyle: 'flat', taper: 0.82, thinness: 0.76, streamline: 0.44 },
      },
      {
        id: 'cb-st-comic-hatch',
        name: 'Crosshatch Fineliner',
        baseTool: 'pen',
        overrides: { size: 3.5, opacity: 0.96, stampStyle: 'classic', taper: 0.58, thinness: 0.62, streamline: 0.3 },
      },
      {
        id: 'cb-st-comic-grain',
        name: 'Stipple Tone Mist',
        baseTool: 'airbrush',
        overrides: { size: 96, opacity: 0.72, stampStyle: 'flat', nozzleMode: 'mist', nozzleSpread: 0.62, scatterRandomness: 0.55 },
      },
      {
        id: 'cb-st-comic-flick',
        name: 'Action Ink Flick',
        baseTool: 'splatter',
        overrides: { size: 58, opacity: 0.96, stampStyle: 'textured', scatterRandomness: 0.62 },
      },
    ],
  },
  {
    id: 'studio-crosshatching',
    name: 'Crosshatching',
    subtitle: 'Soft pressure-gradual pencils, tapered contour liners, chromatic color pencils, and crisp catchlight nibs for layered crosshatching.',
    icon: 'pencil',
    presets: [
      {
        id: 'cb-st-xhatch-soft-pencil',
        name: 'Soft Hatching Pencil',
        baseTool: 'pencil',
        overrides: {
          size: 7,
          opacity: 0.68,
          stampStyle: 'classic',
          taper: 0.72,
          thinness: 0.65,
          scatterRandomness: 0.22,
          streamline: 0.14,
        },
      },
      {
        id: 'cb-st-xhatch-contour-liner',
        name: 'Contour Crosshatch Liner',
        baseTool: 'pen',
        overrides: {
          size: 3.5,
          opacity: 0.88,
          stampStyle: 'classic',
          taper: 0.78,
          thinness: 0.74,
          streamline: 0.28,
        },
      },
      {
        id: 'cb-st-xhatch-color-pencil',
        name: 'Chromatic Color Pencil',
        baseTool: 'pencil',
        overrides: {
          size: 11,
          opacity: 0.54,
          stampStyle: 'flat',
          taper: 0.56,
          thinness: 0.52,
          scatterRandomness: 0.34,
          colorRandomness: 0.04,
        },
      },
      {
        id: 'cb-st-xhatch-deep-lash',
        name: 'Deep Lash & Pupil Ink',
        baseTool: 'ink',
        overrides: {
          size: 14,
          opacity: 0.96,
          stampStyle: 'textured',
          taper: 0.84,
          thinness: 0.78,
          streamline: 0.36,
        },
      },
      {
        id: 'cb-st-xhatch-catchlight',
        name: 'Crisp Catchlight Gel',
        baseTool: 'pen',
        overrides: {
          size: 9,
          opacity: 1,
          stampStyle: 'classic',
          taper: 0.22,
          thinness: 0.2,
          streamline: 0.4,
        },
      },
    ],
  },
  {
    id: 'studio-design',
    name: 'Design',
    subtitle: 'Clean architectural, drafting, and markup tools for technical illustration and concepting.',
    icon: 'design',
    presets: [
      {
        id: 'cb-st-des-arch',
        name: '0.3 Architectural Liner',
        baseTool: 'pen',
        overrides: { size: 2.5, opacity: 1, stampStyle: 'classic', taper: 0.05, thinness: 0.08, streamline: 0.65, ropeStabilization: 0.18 },
      },
      {
        id: 'cb-st-des-draft',
        name: 'Drafting Pencil 2H',
        baseTool: 'pencil',
        overrides: { size: 4, opacity: 0.7, stampStyle: 'classic', taper: 0.18, thinness: 0.2, streamline: 0.5 },
      },
      {
        id: 'cb-st-des-marker',
        name: 'Render Chisel Marker',
        baseTool: 'marker',
        overrides: { size: 48, opacity: 0.52, stampStyle: 'classic', taper: 0.06, thinness: 0.08, streamline: 0.52 },
      },
      {
        id: 'cb-st-des-air',
        name: 'Soft Form Gradient',
        baseTool: 'airbrush',
        overrides: { size: 150, opacity: 0.44, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.68 },
      },
      {
        id: 'cb-st-des-markup',
        name: 'Markup Highlighter',
        baseTool: 'marker',
        overrides: { size: 38, opacity: 0.38, stampStyle: 'textured', taper: 0.05, streamline: 0.55 },
      },
    ],
  },
  {
    id: 'studio-grunge',
    name: 'Grunge',
    subtitle: 'Gritty, crispy surface textures, dry scumbles, and distressed painterly effects.',
    icon: 'grunge',
    presets: [
      {
        id: 'cb-st-grunge-scumble',
        name: 'Dry Canvas Scumble',
        baseTool: 'brush',
        overrides: { size: 68, opacity: 0.84, stampStyle: 'textured', wetness: 0.04, bristleSpread: 0.62, scatterRandomness: 0.58 },
      },
      {
        id: 'cb-st-grunge-grit',
        name: 'Split Hog Grit',
        baseTool: 'oil',
        overrides: { size: 62, opacity: 0.86, stampStyle: 'textured', wetness: 0.12, bristleSpread: 0.7, scatterRandomness: 0.48 },
      },
      {
        id: 'cb-st-grunge-crumb',
        name: 'Crispy Wax Crumb',
        baseTool: 'crayon',
        overrides: { size: 54, opacity: 0.88, stampStyle: 'textured', scatterRandomness: 0.72 },
      },
      {
        id: 'cb-st-grunge-spatter',
        name: 'Distressed Spatter',
        baseTool: 'splatter',
        overrides: { size: 92, opacity: 0.86, stampStyle: 'classic', scatterRandomness: 0.78 },
      },
      {
        id: 'cb-st-grunge-wood',
        name: 'Dry Brushwood Grain',
        baseTool: 'foliage',
        overrides: { size: 88, opacity: 0.82, stampStyle: 'textured', scatterRandomness: 0.7 },
      },
    ],
  },
  {
    id: 'studio-street',
    name: 'Street Art',
    subtitle: 'Textured, loud spray cans, fat caps, fine nozzle mist, tags, and gravity drips.',
    icon: 'street',
    builtInIds: ['airbrush', 'splatter'],
    presets: [
      {
        id: 'cb-st-street-fatcap',
        name: 'Fat Cap Aerosol',
        baseTool: 'airbrush',
        overrides: { size: 165, opacity: 0.76, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.72, scatterRandomness: 0.46 },
      },
      {
        id: 'cb-st-street-skinny',
        name: 'Skinny Nozzle Mist',
        baseTool: 'airbrush',
        overrides: { size: 48, opacity: 0.82, stampStyle: 'flat', nozzleMode: 'mist', nozzleSpread: 0.35, scatterRandomness: 0.38 },
      },
      {
        id: 'cb-st-street-drip',
        name: 'Gravity Paint Drips',
        baseTool: 'splatter',
        overrides: { size: 84, opacity: 0.94, stampStyle: 'flat', scatterRandomness: 0.56 },
      },
      {
        id: 'cb-st-street-tag',
        name: 'Wide Tag Marker',
        baseTool: 'marker',
        overrides: { size: 56, opacity: 0.92, stampStyle: 'classic', taper: 0.16, thinness: 0.22, streamline: 0.36 },
      },
      {
        id: 'cb-st-street-spatter',
        name: 'Nozzle Spatter Burst',
        baseTool: 'airbrush',
        overrides: { size: 118, opacity: 0.85, stampStyle: 'textured', nozzleMode: 'spatter', nozzleSpread: 0.78, scatterRandomness: 0.72 },
      },
    ],
  },
  {
    id: 'studio-digital',
    name: 'Digital',
    subtitle: 'Clean geometric edges, crisp flats, and crunchy textured digital rendering brushes.',
    icon: 'digital',
    presets: [
      {
        id: 'cb-st-dig-flat',
        name: 'Crisp Digital Flat',
        baseTool: 'gouache',
        overrides: { size: 38, opacity: 1, stampStyle: 'classic', taper: 0.12, thinness: 0.14, wetness: 0.12 },
      },
      {
        id: 'cb-st-dig-chisel',
        name: 'Sharp Block Chisel',
        baseTool: 'ink',
        overrides: { size: 34, opacity: 1, stampStyle: 'classic', taper: 0.08, thinness: 0.1, streamline: 0.45 },
      },
      {
        id: 'cb-st-dig-crunch',
        name: 'Crunchy Textured Brush',
        baseTool: 'acrylic',
        overrides: { size: 46, opacity: 0.94, stampStyle: 'textured', wetness: 0.15, bristleSpread: 0.44, scatterRandomness: 0.48 },
      },
      {
        id: 'cb-st-dig-blade',
        name: 'Graphic Scrape Blade',
        baseTool: 'paletteKnife',
        overrides: { size: 48, opacity: 0.98, stampStyle: 'flat', wetness: 0.18 },
      },
      {
        id: 'cb-st-dig-grad',
        name: 'Clean Gradient Cone',
        baseTool: 'airbrush',
        overrides: { size: 140, opacity: 0.52, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.5 },
      },
    ],
  },
  {
    id: 'studio-creative',
    name: 'Creative',
    subtitle: 'Expressive, color-shifting, luminous, and atmospheric brushes for unusual painterly marks.',
    icon: 'creative',
    builtInIds: ['light', 'clouds', 'smoke', 'hair', 'fur', 'foliage'],
    presets: [
      {
        id: 'cb-st-cre-prism',
        name: 'Prism Ribbon Paint',
        baseTool: 'brush',
        overrides: {
          size: 46,
          opacity: 0.92,
          stampStyle: 'flat',
          multiColorEnabled: true,
          multiColorMode: 'ribbon',
          multiColors: AURORA_COLORS,
          wetness: 0.42,
        },
      },
      {
        id: 'cb-st-cre-sunset',
        name: 'Sunset Color Shift',
        baseTool: 'oil',
        overrides: {
          size: 56,
          opacity: 0.92,
          stampStyle: 'classic',
          multiColorEnabled: true,
          multiColorMode: 'gradient',
          multiColors: SUNSET_COLORS,
          colorRandomness: 0.28,
          wetness: 0.72,
        },
      },
      {
        id: 'cb-st-cre-glow',
        name: 'Luminous Sunbeam',
        baseTool: 'light',
        overrides: { size: 96, opacity: 0.82, stampStyle: 'flat', taper: 0.5 },
      },
      {
        id: 'cb-st-cre-veil',
        name: 'Atmospheric Smoke Veil',
        baseTool: 'smoke',
        overrides: { size: 148, opacity: 0.62, stampStyle: 'flat', scatterRandomness: 0.45 },
      },
    ],
  },
];

const CLASSIC_LIBRARY_SPECS: CuratedSetSpec[] = [
  {
    id: 'classic-sketching',
    name: 'Sketching',
    subtitle: 'Practical drawing and quick studies mimicking graphite pencils, technical pencils, pastels, and artist crayons.',
    icon: 'pencil',
    presets: [
      {
        id: 'cb-cl-sk-hb',
        name: 'HB Pencil',
        baseTool: 'pencil',
        overrides: { size: 8, opacity: 0.85, stampStyle: 'classic', taper: 0.62, thinness: 0.6, scatterRandomness: 0.3 },
      },
      {
        id: 'cb-cl-sk-6b',
        name: '6B Pencil',
        baseTool: 'pencil',
        overrides: { size: 24, opacity: 0.92, stampStyle: 'flat', taper: 0.42, thinness: 0.34, scatterRandomness: 0.46 },
      },
      {
        id: 'cb-cl-sk-tech',
        name: 'Technical Pencil',
        baseTool: 'pencil',
        overrides: { size: 4.5, opacity: 0.82, stampStyle: 'classic', taper: 0.32, thinness: 0.35, streamline: 0.36 },
      },
      {
        id: 'cb-cl-sk-pastel',
        name: 'Soft Pastel',
        baseTool: 'pastel',
        overrides: { size: 44, opacity: 0.82, stampStyle: 'classic', scatterRandomness: 0.48 },
      },
      {
        id: 'cb-cl-sk-crayon',
        name: 'Artist Crayon',
        baseTool: 'crayon',
        overrides: { size: 34, opacity: 0.9, stampStyle: 'classic', scatterRandomness: 0.45 },
      },
    ],
  },
  {
    id: 'classic-drawing',
    name: 'Drawing',
    subtitle: 'Versatile wet and dry rendering brushes ideal for quick studies and expressive life drawing.',
    icon: 'pen',
    presets: [
      {
        id: 'cb-cl-dr-life',
        name: 'Life Drawing Charcoal',
        baseTool: 'charcoal',
        overrides: { size: 28, opacity: 0.88, stampStyle: 'flat', taper: 0.45, scatterRandomness: 0.44 },
      },
      {
        id: 'cb-cl-dr-conte',
        name: 'Conté Wax Stick',
        baseTool: 'crayon',
        overrides: { size: 26, opacity: 0.92, stampStyle: 'flat', taper: 0.28, scatterRandomness: 0.38 },
      },
      {
        id: 'cb-cl-dr-oilpastel',
        name: 'Rich Oil Pastel',
        baseTool: 'pastel',
        overrides: { size: 32, opacity: 0.95, stampStyle: 'flat', wetness: 0.34 },
      },
      {
        id: 'cb-cl-dr-dryink',
        name: 'Dry Study Liner',
        baseTool: 'pen',
        overrides: { size: 9, opacity: 0.92, stampStyle: 'textured', taper: 0.6, scatterRandomness: 0.28 },
      },
      {
        id: 'cb-cl-dr-wash',
        name: 'Tone Study Wash',
        baseTool: 'water',
        overrides: { size: 74, opacity: 0.55, stampStyle: 'classic', wetness: 0.78 },
      },
    ],
  },
  {
    id: 'classic-inking',
    name: 'Inking',
    subtitle: 'Ink-centric styles including sumi-e brushwork, technical pens, markers, gel pens, and dry ink.',
    icon: 'ink',
    presets: [
      {
        id: 'cb-cl-ink-studio',
        name: 'Studio Ink Pen',
        baseTool: 'pen',
        overrides: { size: 10, opacity: 1, stampStyle: 'classic', taper: 0.72, thinness: 0.68, streamline: 0.46 },
      },
      {
        id: 'cb-cl-ink-sumie',
        name: 'Sumi-e Ink Brush',
        baseTool: 'ink',
        overrides: { size: 36, opacity: 0.96, stampStyle: 'flat', taper: 0.8, thinness: 0.72, wetness: 0.32 },
      },
      {
        id: 'cb-cl-ink-tech',
        name: 'Technical Pen',
        baseTool: 'pen',
        overrides: { size: 3.5, opacity: 1, stampStyle: 'classic', taper: 0.08, thinness: 0.12, streamline: 0.5 },
      },
      {
        id: 'cb-cl-ink-gel',
        name: 'Smooth Gel Pen',
        baseTool: 'pen',
        overrides: { size: 7, opacity: 1, stampStyle: 'classic', taper: 0.22, thinness: 0.24, streamline: 0.56 },
      },
      {
        id: 'cb-cl-ink-dry',
        name: 'Dry Ink Brush',
        baseTool: 'brush',
        overrides: { size: 26, opacity: 0.92, stampStyle: 'textured', wetness: 0.04, bristleSpread: 0.45 },
      },
    ],
  },
  {
    id: 'classic-painting',
    name: 'Painting',
    subtitle: 'Realistic and digital painting from acrylic and stucco to aged dry bristles and turpentine oil smear.',
    icon: 'paint',
    presets: [
      {
        id: 'cb-cl-pt-round',
        name: 'Round Paint Brush',
        baseTool: 'brush',
        overrides: { size: 36, opacity: 0.96, stampStyle: 'classic', wetness: 0.32, taper: 0.46 },
      },
      {
        id: 'cb-cl-pt-turp',
        name: 'Turpentine Oil Smear',
        baseTool: 'oil',
        overrides: { size: 54, opacity: 0.88, stampStyle: 'classic', wetness: 0.92, bristleSpread: 0.28 },
      },
      {
        id: 'cb-cl-pt-aged',
        name: 'Aged Dry Bristle',
        baseTool: 'oil',
        overrides: { size: 48, opacity: 0.88, stampStyle: 'textured', wetness: 0.16, bristleSpread: 0.62 },
      },
      {
        id: 'cb-cl-pt-acrylic',
        name: 'Opaque Acrylic Flat',
        baseTool: 'acrylic',
        overrides: { size: 46, opacity: 0.98, stampStyle: 'classic', wetness: 0.44, bristleSpread: 0.3 },
      },
      {
        id: 'cb-cl-pt-stucco',
        name: 'Stucco Impasto Knife',
        baseTool: 'paletteKnife',
        overrides: { size: 56, opacity: 0.98, stampStyle: 'textured', wetness: 0.42 },
      },
    ],
  },
  {
    id: 'classic-artistic',
    name: 'Artistic',
    subtitle: 'Texture-focused brushes from watery to clumpy that build up color and reveal paper grain.',
    icon: 'gouache',
    presets: [
      {
        id: 'cb-cl-art-watery',
        name: 'Watery Paper Wash',
        baseTool: 'water',
        overrides: { size: 96, opacity: 0.66, stampStyle: 'textured', wetness: 0.9, scatterRandomness: 0.25 },
      },
      {
        id: 'cb-cl-art-clumpy',
        name: 'Clumpy Impasto Scrub',
        baseTool: 'acrylic',
        overrides: { size: 54, opacity: 0.94, stampStyle: 'textured', wetness: 0.22, bristleSpread: 0.56, scatterRandomness: 0.44 },
      },
      {
        id: 'cb-cl-art-gouache',
        name: 'Dry Gouache Drag',
        baseTool: 'gouache',
        overrides: { size: 48, opacity: 0.9, stampStyle: 'textured', wetness: 0.1, scatterRandomness: 0.38 },
      },
      {
        id: 'cb-cl-art-pastel',
        name: 'Canvas Tooth Pastel',
        baseTool: 'pastel',
        overrides: { size: 52, opacity: 0.84, stampStyle: 'textured', scatterRandomness: 0.58 },
      },
    ],
  },
  {
    id: 'classic-calligraphy',
    name: 'Calligraphy',
    subtitle: 'StreamLine-enabled calligraphic pens and brushes for smooth, pressure-responsive lettering.',
    icon: 'lettering',
    presets: [
      {
        id: 'cb-cl-cal-mono',
        name: 'Monoline StreamLine',
        baseTool: 'pen',
        overrides: { size: 11, opacity: 1, stampStyle: 'classic', taper: 0.08, streamline: 0.85, ropeStabilization: 0.24 },
      },
      {
        id: 'cb-cl-cal-script',
        name: 'Script Brush Pen',
        baseTool: 'ink',
        overrides: { size: 22, opacity: 1, stampStyle: 'flat', taper: 0.88, thinness: 0.82, streamline: 0.84, ropeStabilization: 0.25 },
      },
      {
        id: 'cb-cl-cal-chisel',
        name: 'Classic Chisel Nib',
        baseTool: 'ink',
        overrides: { size: 26, opacity: 0.98, stampStyle: 'classic', taper: 0.5, thinness: 0.6, streamline: 0.8 },
      },
      {
        id: 'cb-cl-cal-water',
        name: 'Watery Calligraphy',
        baseTool: 'water',
        overrides: { size: 26, opacity: 0.82, stampStyle: 'classic', taper: 0.78, thinness: 0.68, streamline: 0.82, wetness: 0.82 },
      },
      {
        id: 'cb-cl-cal-chalk',
        name: 'Chalk Calligraphy',
        baseTool: 'pastel',
        overrides: { size: 20, opacity: 0.9, stampStyle: 'classic', taper: 0.65, thinness: 0.58, streamline: 0.78 },
      },
    ],
  },
  {
    id: 'classic-airbrushing',
    name: 'Airbrushing',
    subtitle: 'Classic digital airbrushes for laying down pure color and silky smooth gradients fast.',
    icon: 'airbrush',
    presets: [
      {
        id: 'cb-cl-air-soft',
        name: 'Soft Airbrush',
        baseTool: 'airbrush',
        overrides: { size: 150, opacity: 0.52, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.66 },
      },
      {
        id: 'cb-cl-air-medium',
        name: 'Medium Blend Brush',
        baseTool: 'airbrush',
        overrides: { size: 96, opacity: 0.68, stampStyle: 'classic', nozzleMode: 'cone', nozzleSpread: 0.44 },
      },
      {
        id: 'cb-cl-air-hard',
        name: 'Hard Airbrush',
        baseTool: 'brush',
        overrides: { size: 54, opacity: 0.94, stampStyle: 'classic', taper: 0.2, thinness: 0.22, wetness: 0.1 },
      },
      {
        id: 'cb-cl-air-mist',
        name: 'Fine Micro Mist',
        baseTool: 'airbrush',
        overrides: { size: 112, opacity: 0.58, stampStyle: 'flat', nozzleMode: 'mist', nozzleSpread: 0.6 },
      },
    ],
  },
  {
    id: 'classic-textures',
    name: 'Textures',
    subtitle: 'Broad realistic surface washes that lay down paper tooth, canvas weave, and mineral grain fast.',
    icon: 'textures',
    presets: [
      {
        id: 'cb-cl-tex-paper',
        name: 'Cold-Press Paper Grain',
        baseTool: 'water',
        overrides: { size: 145, opacity: 0.56, stampStyle: 'textured', wetness: 0.65, scatterRandomness: 0.42 },
      },
      {
        id: 'cb-cl-tex-canvas',
        name: 'Dry Canvas Tooth',
        baseTool: 'brush',
        overrides: { size: 110, opacity: 0.78, stampStyle: 'textured', wetness: 0.05, bristleSpread: 0.64 },
      },
      {
        id: 'cb-cl-tex-charcoal',
        name: 'Charcoal Dust Surface',
        baseTool: 'charcoal',
        overrides: { size: 120, opacity: 0.62, stampStyle: 'textured', scatterRandomness: 0.7 },
      },
      {
        id: 'cb-cl-tex-chalk',
        name: 'Chalk Grit Texture',
        baseTool: 'pastel',
        overrides: { size: 115, opacity: 0.72, stampStyle: 'textured', scatterRandomness: 0.68 },
      },
    ],
  },
  {
    id: 'classic-abstract',
    name: 'Abstract',
    subtitle: 'Playful Brush Studio presets with color shifting, smoky veils, and chaotic painterly shapes.',
    icon: 'creative',
    presets: [
      {
        id: 'cb-cl-abs-cycle',
        name: 'Chromatic Color Cycle',
        baseTool: 'brush',
        overrides: {
          size: 52,
          opacity: 0.9,
          stampStyle: 'flat',
          multiColorEnabled: true,
          multiColorMode: 'cycle',
          colorRandomness: 0.35,
          scatterRandomness: 0.45,
        },
      },
      {
        id: 'cb-cl-abs-smoke',
        name: 'Smoky Color Drift',
        baseTool: 'smoke',
        overrides: {
          size: 138,
          opacity: 0.66,
          stampStyle: 'flat',
          multiColorEnabled: true,
          multiColorMode: 'gradient',
          multiColors: AURORA_COLORS,
          colorRandomness: 0.25,
        },
      },
      {
        id: 'cb-cl-abs-chaos',
        name: 'Chaotic Paint Flick',
        baseTool: 'splatter',
        overrides: {
          size: 112,
          opacity: 0.9,
          stampStyle: 'textured',
          multiColorEnabled: true,
          multiColorMode: 'cycle',
          multiColors: SUNSET_COLORS,
          scatterRandomness: 0.82,
          colorRandomness: 0.4,
        },
      },
      {
        id: 'cb-cl-abs-pastel',
        name: 'Pastel Dream Ribbon',
        baseTool: 'oil',
        overrides: {
          size: 62,
          opacity: 0.88,
          stampStyle: 'classic',
          multiColorEnabled: true,
          multiColorMode: 'ribbon',
          multiColors: PASTEL_COLORS,
          wetness: 0.78,
        },
      },
    ],
  },
  {
    id: 'classic-charcoals',
    name: 'Charcoals',
    subtitle: 'Realistic charcoal sticks, willow twigs, and dusty vine carbon ideal for portraits and life drawing.',
    icon: 'charcoal',
    presets: [
      {
        id: 'cb-cl-ch-comp',
        name: 'Compressed Charcoal',
        baseTool: 'charcoal',
        overrides: { size: 36, opacity: 0.92, stampStyle: 'classic', scatterRandomness: 0.46 },
      },
      {
        id: 'cb-cl-ch-willow',
        name: 'Willow Charcoal',
        baseTool: 'charcoal',
        overrides: { size: 22, opacity: 0.84, stampStyle: 'flat', taper: 0.48, scatterRandomness: 0.38 },
      },
      {
        id: 'cb-cl-ch-vine',
        name: 'Vine Charcoal Dust',
        baseTool: 'charcoal',
        overrides: { size: 64, opacity: 0.66, stampStyle: 'textured', scatterRandomness: 0.66 },
      },
      {
        id: 'cb-cl-ch-portrait',
        name: 'Soft Portrait Carbon',
        baseTool: 'charcoal',
        overrides: { size: 46, opacity: 0.76, stampStyle: 'classic', taper: 0.35, scatterRandomness: 0.54 },
      },
    ],
  },
  {
    id: 'classic-elements',
    name: 'Elements',
    subtitle: 'Atmospheric effects rendering drifting smoke, painterly clouds, light shafts, and mist.',
    icon: 'elements',
    presets: [
      {
        id: 'cb-cl-el-clouds',
        name: 'Soft Cumulus Clouds',
        baseTool: 'clouds',
        overrides: { size: 190, opacity: 0.74, stampStyle: 'classic', scatterRandomness: 0.54 },
      },
      {
        id: 'cb-cl-el-cirrus',
        name: 'Wispy Cirrus Sky',
        baseTool: 'clouds',
        overrides: { size: 165, opacity: 0.64, stampStyle: 'flat', scatterRandomness: 0.48 },
      },
      {
        id: 'cb-cl-el-smoke',
        name: 'Billowing Smoke',
        baseTool: 'smoke',
        overrides: { size: 145, opacity: 0.68, stampStyle: 'flat', scatterRandomness: 0.52 },
      },
      {
        id: 'cb-cl-el-mist',
        name: 'Drifting Fog Mist',
        baseTool: 'smoke',
        overrides: { size: 175, opacity: 0.5, stampStyle: 'classic', scatterRandomness: 0.42 },
      },
      {
        id: 'cb-cl-el-sun',
        name: 'Sunbeam Shaft',
        baseTool: 'light',
        overrides: { size: 120, opacity: 0.76, stampStyle: 'flat' },
      },
    ],
  },
  {
    id: 'classic-spraypaints',
    name: 'Spraypaints',
    subtitle: 'Convincing spatter, aerosol mist, and grungy spray effects for expressive urban work.',
    icon: 'street',
    presets: [
      {
        id: 'cb-cl-sp-med',
        name: 'Medium Nozzle Spray',
        baseTool: 'airbrush',
        overrides: { size: 125, opacity: 0.72, stampStyle: 'flat', nozzleMode: 'mist', nozzleSpread: 0.58, scatterRandomness: 0.5 },
      },
      {
        id: 'cb-cl-sp-heavy',
        name: 'Heavy Spatter',
        baseTool: 'airbrush',
        overrides: { size: 138, opacity: 0.86, stampStyle: 'textured', nozzleMode: 'spatter', nozzleSpread: 0.75, scatterRandomness: 0.74 },
      },
      {
        id: 'cb-cl-sp-flick',
        name: 'Fine Flick Mist',
        baseTool: 'splatter',
        overrides: { size: 96, opacity: 0.84, stampStyle: 'classic', scatterRandomness: 0.7 },
      },
      {
        id: 'cb-cl-sp-drip',
        name: 'Spray Paint Drips',
        baseTool: 'splatter',
        overrides: { size: 84, opacity: 0.92, stampStyle: 'flat', scatterRandomness: 0.55 },
      },
    ],
  },
  {
    id: 'classic-materials',
    name: 'Materials',
    subtitle: 'Fine concept-art touchups including silky hair, fur coats, stubble grain, and metallic sheen.',
    icon: 'materials',
    presets: [
      {
        id: 'cb-cl-mat-hair',
        name: 'Silky Hair Lock',
        baseTool: 'hair',
        overrides: { size: 46, opacity: 0.92, stampStyle: 'classic', bristleSpread: 0.46, taper: 0.76 },
      },
      {
        id: 'cb-cl-mat-comb',
        name: 'Wide Hair Comb',
        baseTool: 'hair',
        overrides: { size: 68, opacity: 0.88, stampStyle: 'flat', bristleSpread: 0.54, taper: 0.68 },
      },
      {
        id: 'cb-cl-mat-fur',
        name: 'Plush Fur Rake',
        baseTool: 'fur',
        overrides: { size: 88, opacity: 0.9, stampStyle: 'flat', bristleSpread: 0.44, scatterRandomness: 0.5 },
      },
      {
        id: 'cb-cl-mat-stubble',
        name: 'Fine Stubble & Noise',
        baseTool: 'airbrush',
        overrides: { size: 64, opacity: 0.74, stampStyle: 'flat', nozzleMode: 'mist', nozzleSpread: 0.52, scatterRandomness: 0.65 },
      },
      {
        id: 'cb-cl-mat-sheen',
        name: 'Brushed Metal Knife',
        baseTool: 'paletteKnife',
        overrides: { size: 44, opacity: 0.92, stampStyle: 'flat', wetness: 0.35 },
      },
    ],
  },
  {
    id: 'classic-vintage',
    name: 'Vintage',
    subtitle: 'Retro print textures, weathered dry nibs, faded chalk grain, and aged paper washes.',
    icon: 'vintage',
    presets: [
      {
        id: 'cb-cl-vin-ink',
        name: 'Weathered Print Nib',
        baseTool: 'pen',
        overrides: { size: 10, opacity: 0.88, stampStyle: 'textured', taper: 0.52, scatterRandomness: 0.36 },
      },
      {
        id: 'cb-cl-vin-chalk',
        name: 'Retro Chalk Grain',
        baseTool: 'pastel',
        overrides: { size: 48, opacity: 0.78, stampStyle: 'classic', scatterRandomness: 0.56, colorRandomness: 0.12 },
      },
      {
        id: 'cb-cl-vin-wash',
        name: 'Aged Paper Wash',
        baseTool: 'water',
        overrides: { size: 112, opacity: 0.54, stampStyle: 'textured', wetness: 0.78, scatterRandomness: 0.34 },
      },
      {
        id: 'cb-cl-vin-dry',
        name: 'Distressed Press Roller',
        baseTool: 'crayon',
        overrides: { size: 58, opacity: 0.82, stampStyle: 'flat', scatterRandomness: 0.52 },
      },
    ],
  },
  {
    id: 'classic-luminance',
    name: 'Luminance',
    subtitle: 'Vivid radiant light glows, feathered atmospheric sunbeams, and shimmering luminous washes.',
    icon: 'luminance',
    presets: [
      {
        id: 'cb-cl-lum-glow',
        name: 'Soft Radiant Glow',
        baseTool: 'light',
        overrides: { size: 78, opacity: 0.86, stampStyle: 'classic', taper: 0.48 },
      },
      {
        id: 'cb-cl-lum-beam',
        name: 'Atmospheric Sunbeam',
        baseTool: 'light',
        overrides: { size: 118, opacity: 0.74, stampStyle: 'flat', taper: 0.4 },
      },
      {
        id: 'cb-cl-lum-prism',
        name: 'Prism Light Pulse',
        baseTool: 'light',
        overrides: {
          size: 86,
          opacity: 0.84,
          stampStyle: 'classic',
          multiColorEnabled: true,
          multiColorMode: 'gradient',
          multiColors: AURORA_COLORS,
        },
      },
      {
        id: 'cb-cl-lum-nebula',
        name: 'Nebula Shimmer Wash',
        baseTool: 'clouds',
        overrides: {
          size: 168,
          opacity: 0.62,
          stampStyle: 'flat',
          multiColorEnabled: true,
          multiColorMode: 'gradient',
          multiColors: AURORA_COLORS,
        },
      },
    ],
  },
  {
    id: 'classic-industrial',
    name: 'Industrial',
    subtitle: 'Realistic grunge surfaces for concrete, weathered stone, brushed metal, and rusty texture.',
    icon: 'industrial',
    presets: [
      {
        id: 'cb-cl-ind-concrete',
        name: 'Concrete Dry Rub',
        baseTool: 'crayon',
        overrides: { size: 72, opacity: 0.82, stampStyle: 'textured', scatterRandomness: 0.68 },
      },
      {
        id: 'cb-cl-ind-stone',
        name: 'Rough Stone Grit',
        baseTool: 'charcoal',
        overrides: { size: 68, opacity: 0.86, stampStyle: 'textured', scatterRandomness: 0.72 },
      },
      {
        id: 'cb-cl-ind-metal',
        name: 'Scraped Steel Blade',
        baseTool: 'paletteKnife',
        overrides: { size: 62, opacity: 0.94, stampStyle: 'flat', wetness: 0.24 },
      },
      {
        id: 'cb-cl-ind-rust',
        name: 'Weathered Rust Drag',
        baseTool: 'oil',
        overrides: { size: 64, opacity: 0.86, stampStyle: 'textured', wetness: 0.14, bristleSpread: 0.68, colorRandomness: 0.18 },
      },
    ],
  },
  {
    id: 'classic-organic',
    name: 'Organic',
    subtitle: 'Natural painterly foliage, grass, fur, bamboo brushwork, reed ink, and sable strokes.',
    icon: 'organic',
    presets: [
      {
        id: 'cb-cl-org-canopy',
        name: 'Painterly Canopy',
        baseTool: 'foliage',
        overrides: { size: 128, opacity: 0.92, stampStyle: 'classic', scatterRandomness: 0.58, colorRandomness: 0.22 },
      },
      {
        id: 'cb-cl-org-pine',
        name: 'Pine Fan Brush',
        baseTool: 'foliage',
        overrides: { size: 108, opacity: 0.94, stampStyle: 'flat', scatterRandomness: 0.48, colorRandomness: 0.18 },
      },
      {
        id: 'cb-cl-org-bamboo',
        name: 'Bamboo Ink Brush',
        baseTool: 'ink',
        overrides: { size: 32, opacity: 0.96, stampStyle: 'flat', taper: 0.84, thinness: 0.74 },
      },
      {
        id: 'cb-cl-org-reed',
        name: 'Handmade Reed Pen',
        baseTool: 'ink',
        overrides: { size: 14, opacity: 0.94, stampStyle: 'textured', taper: 0.68, thinness: 0.58 },
      },
      {
        id: 'cb-cl-org-sable',
        name: 'Natural Sable Round',
        baseTool: 'brush',
        overrides: { size: 28, opacity: 0.94, stampStyle: 'classic', taper: 0.62, thinness: 0.48, wetness: 0.36 },
      },
      {
        id: 'cb-cl-org-fur',
        name: 'Soft Fur Tuft',
        baseTool: 'fur',
        overrides: { size: 84, opacity: 0.9, stampStyle: 'classic', scatterRandomness: 0.54 },
      },
    ],
  },
  {
    id: 'classic-water',
    name: 'Water',
    subtitle: 'Realistic watercolor washes, wet pigment blooms, splashes, flicks, and organic drips.',
    icon: 'water',
    presets: [
      {
        id: 'cb-cl-wat-wash',
        name: 'Wet Watercolor Wash',
        baseTool: 'water',
        overrides: { size: 124, opacity: 0.68, stampStyle: 'classic', wetness: 0.9, bristleSpread: 0.14 },
      },
      {
        id: 'cb-cl-wat-bloom',
        name: 'Pigment Edge Bloom',
        baseTool: 'water',
        overrides: { size: 96, opacity: 0.72, stampStyle: 'textured', wetness: 0.94 },
      },
      {
        id: 'cb-cl-wat-glaze',
        name: 'Flat Watercolor Glaze',
        baseTool: 'water',
        overrides: { size: 82, opacity: 0.56, stampStyle: 'flat', wetness: 0.84 },
      },
      {
        id: 'cb-cl-wat-splash',
        name: 'Watercolor Splashes',
        baseTool: 'splatter',
        overrides: { size: 108, opacity: 0.72, stampStyle: 'classic', wetness: 0.82, scatterRandomness: 0.72 },
      },
      {
        id: 'cb-cl-wat-drips',
        name: 'Wet Flicks & Drips',
        baseTool: 'splatter',
        overrides: { size: 88, opacity: 0.78, stampStyle: 'flat', wetness: 0.86, scatterRandomness: 0.62 },
      },
    ],
  },
];

function materializeLibrary(
  id: string,
  name: string,
  specs: CuratedSetSpec[],
  defaultToolSettings: Record<ToolType, ToolSettings>,
  createdAt: number
): BrushLibraryCollection {
  const customBrushes: Record<string, CustomBrushPreset> = {};
  const sets: BrushSetCollection[] = specs.map((spec) => {
    const presetIds: string[] = [];
    for (const p of spec.presets) {
      const base = defaultToolSettings[p.baseTool] ?? defaultToolSettings.brush;
      customBrushes[p.id] = {
        id: p.id,
        name: p.name,
        baseTool: p.baseTool,
        settings: {
          ...base,
          ...(p.overrides ?? {}),
          multiColors: [...(p.overrides?.multiColors ?? base.multiColors)],
        },
        createdAt,
      };
      presetIds.push(p.id);
    }
    return {
      id: spec.id,
      name: spec.name,
      subtitle: spec.subtitle,
      icon: spec.icon,
      isDefault: true,
      brushIds: [...(spec.builtInIds ?? []), ...presetIds],
    };
  });

  return {
    id,
    name,
    isDefault: true,
    sets,
    customBrushes,
    createdAt,
  };
}

export function buildStudioBrushLibrary(
  defaultToolSettings: Record<ToolType, ToolSettings>
): BrushLibraryCollection {
  return materializeLibrary(
    DEFAULT_STUDIO_LIBRARY_ID,
    'Studio Library',
    STUDIO_LIBRARY_SPECS,
    defaultToolSettings,
    1
  );
}

export function buildClassicBrushLibrary(
  defaultToolSettings: Record<ToolType, ToolSettings>
): BrushLibraryCollection {
  return materializeLibrary(
    DEFAULT_CLASSIC_LIBRARY_ID,
    'Classic Library',
    CLASSIC_LIBRARY_SPECS,
    defaultToolSettings,
    2
  );
}

export function buildDefaultBrushLibraries(
  defaultToolSettings: Record<ToolType, ToolSettings>
): BrushLibraryCollection[] {
  return [
    buildStudioBrushLibrary(defaultToolSettings),
    buildClassicBrushLibrary(defaultToolSettings),
  ];
}
