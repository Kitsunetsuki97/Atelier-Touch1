import { getColorTemperature, hexToHsv, hexToRgb } from './color';

export interface ColorDescription {
  /** Human-readable artistic color name (e.g. "Deep Cobalt Blue", "Warm Terracotta") */
  name: string;
  /** Broad color family for quick recognition (e.g. "Blue", "Red", "Neutral") */
  family: string;
  /** Accessible value & chroma summary (e.g. "Dark · Rich · Cool") */
  toneSummary: string;
  /** Perceptual relative luminance 0..100 */
  luminance: number;
  /** True when dark foreground text provides better contrast than white */
  isLight: boolean;
}

interface NamedReferenceColor {
  name: string;
  family: string;
  hex: string;
}

// Curated artistic studio reference pigments for intuitive, human-friendly Color Naming
const REFERENCE_COLORS: NamedReferenceColor[] = [
  { name: 'Pure White', family: 'White', hex: '#FFFFFF' },
  { name: 'Warm Ivory', family: 'White', hex: '#FAF6EE' },
  { name: 'Cool Snow', family: 'White', hex: '#F1F5F9' },
  { name: 'Light Silver', family: 'Gray', hex: '#CBD5E1' },
  { name: 'Warm Stone', family: 'Gray', hex: '#B8B2A6' },
  { name: 'Medium Gray', family: 'Gray', hex: '#808088' },
  { name: 'Slate Gray', family: 'Gray', hex: '#525866' },
  { name: 'Charcoal', family: 'Gray', hex: '#2B2C32' },
  { name: 'Jet Black', family: 'Black', hex: '#101014' },

  // Reds & Pinks
  { name: 'Crimson Red', family: 'Red', hex: '#DC2626' },
  { name: 'Scarlet Red', family: 'Red', hex: '#EF4444' },
  { name: 'Burgundy Red', family: 'Red', hex: '#7F1D1D' },
  { name: 'Terracotta Red', family: 'Red', hex: '#E85D3F' },
  { name: 'Coral Red', family: 'Red', hex: '#F97066' },
  { name: 'Rose Pink', family: 'Pink', hex: '#EC4899' },
  { name: 'Soft Blush Pink', family: 'Pink', hex: '#F9A8D4' },
  { name: 'Dusty Rose', family: 'Pink', hex: '#C07A86' },
  { name: 'Magenta', family: 'Magenta', hex: '#D946EF' },
  { name: 'Deep Plum', family: 'Magenta', hex: '#701A75' },

  // Oranges & Browns
  { name: 'Tangerine Orange', family: 'Orange', hex: '#F97316' },
  { name: 'Amber Orange', family: 'Orange', hex: '#F59E0B' },
  { name: 'Peach', family: 'Orange', hex: '#FDBA74' },
  { name: 'Burnt Sienna', family: 'Brown', hex: '#9A3412' },
  { name: 'Raw Umber Brown', family: 'Brown', hex: '#6B4423' },
  { name: 'Warm Tan', family: 'Brown', hex: '#C8A27A' },
  { name: 'Sand Beige', family: 'Brown', hex: '#E5D3B3' },
  { name: 'Espresso Brown', family: 'Brown', hex: '#3B2314' },

  // Yellows & Golds
  { name: 'Sunflower Yellow', family: 'Yellow', hex: '#FACC15' },
  { name: 'Lemon Yellow', family: 'Yellow', hex: '#FEF08A' },
  { name: 'Golden Ochre', family: 'Yellow', hex: '#CA8A04' },
  { name: 'Pale Cream', family: 'Yellow', hex: '#FEF9C3' },

  // Greens
  { name: 'Lime Green', family: 'Green', hex: '#84CC16' },
  { name: 'Olive Green', family: 'Green', hex: '#657A2C' },
  { name: 'Emerald Green', family: 'Green', hex: '#10B981' },
  { name: 'Leaf Green', family: 'Green', hex: '#22C55E' },
  { name: 'Forest Green', family: 'Green', hex: '#166534' },
  { name: 'Sage Green', family: 'Green', hex: '#8FA893' },
  { name: 'Mint Green', family: 'Green', hex: '#86EFAC' },

  // Teals & Cyans
  { name: 'Teal', family: 'Teal', hex: '#0D9488' },
  { name: 'Deep Pine Teal', family: 'Teal', hex: '#115E59' },
  { name: 'Turquoise', family: 'Cyan', hex: '#2DD4BF' },
  { name: 'Cyan', family: 'Cyan', hex: '#06B6D4' },
  { name: 'Ice Blue', family: 'Cyan', hex: '#BAE6FD' },

  // Blues
  { name: 'Sky Blue', family: 'Blue', hex: '#38BDF8' },
  { name: 'Cerulean Blue', family: 'Blue', hex: '#0284C7' },
  { name: 'Cobalt Blue', family: 'Blue', hex: '#2563EB' },
  { name: 'Royal Blue', family: 'Blue', hex: '#1D4ED8' },
  { name: 'Navy Blue', family: 'Blue', hex: '#1E3A8A' },
  { name: 'Steel Blue', family: 'Blue', hex: '#64748B' },
  { name: 'Periwinkle Blue', family: 'Blue', hex: '#818CF8' },

  // Purples & Violets
  { name: 'Indigo', family: 'Purple', hex: '#4F46E5' },
  { name: 'Violet Purple', family: 'Purple', hex: '#8B5CF6' },
  { name: 'Lavender Purple', family: 'Purple', hex: '#C4B5FD' },
  { name: 'Deep Aubergine', family: 'Purple', hex: '#3B0764' },
];

const PRECOMPUTED_REFS = REFERENCE_COLORS.map((ref) => ({
  ...ref,
  rgb: hexToRgb(ref.hex),
}));

function getHueFamilyName(hue: number): string {
  const h = ((hue % 360) + 360) % 360;
  if (h < 14 || h >= 346) return 'Red';
  if (h < 38) return 'Orange';
  if (h < 64) return 'Yellow';
  if (h < 88) return 'Yellow-Green';
  if (h < 154) return 'Green';
  if (h < 184) return 'Teal';
  if (h < 204) return 'Cyan';
  if (h < 248) return 'Blue';
  if (h < 276) return 'Indigo';
  if (h < 304) return 'Purple';
  if (h < 328) return 'Magenta';
  return 'Pink';
}

/**
 * Generates an accurate, natural artistic color description for color-blind & low-vision accessibility
 * (Procreate Color Naming / Color Cards).
 */
export function describeColor(hex: string): ColorDescription {
  const rgb = hexToRgb(hex);
  const hsv = hexToHsv(hex);
  const temp = getColorTemperature(hsv);

  // Perceptual luminance (Rec. 709)
  const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
  const luminance = Math.round(lum * 100);
  const isLight = lum > 0.6;

  // Find closest perceptual reference pigment (weighted redmean distance)
  let best = PRECOMPUTED_REFS[0];
  let bestDist = Infinity;
  for (const ref of PRECOMPUTED_REFS) {
    const rMean = (rgb.r + ref.rgb.r) * 0.5;
    const dr = rgb.r - ref.rgb.r;
    const dg = rgb.g - ref.rgb.g;
    const db = rgb.b - ref.rgb.b;
    const dist =
      (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = ref;
    }
  }

  // Value adjective
  let valueWord = 'Mid';
  if (luminance >= 86) valueWord = 'Very Light';
  else if (luminance >= 66) valueWord = 'Light';
  else if (luminance <= 15) valueWord = 'Very Dark';
  else if (luminance <= 34) valueWord = 'Dark';

  // Chroma adjective
  let chromaWord = 'Muted';
  if (hsv.s < 0.09) chromaWord = 'Neutral';
  else if (hsv.s < 0.28) chromaWord = 'Soft';
  else if (hsv.s > 0.72 && hsv.v > 0.45) chromaWord = 'Vivid';
  else if (hsv.s > 0.48) chromaWord = 'Rich';

  // Neutral grayscale handling
  if (hsv.s < 0.08 || hsv.v < 0.08) {
    let neutralName = 'Medium Gray';
    let family = 'Gray';
    if (luminance >= 95) {
      neutralName = 'Pure White';
      family = 'White';
    } else if (luminance >= 82) {
      neutralName = 'Off White';
      family = 'White';
    } else if (luminance >= 62) {
      neutralName = 'Light Gray';
    } else if (luminance <= 10) {
      neutralName = 'Jet Black';
      family = 'Black';
    } else if (luminance <= 24) {
      neutralName = 'Charcoal Gray';
    } else if (luminance <= 42) {
      neutralName = 'Dark Gray';
    }
    return {
      name: neutralName,
      family,
      toneSummary: `${valueWord} · Neutral · ${luminance}% Light`,
      luminance,
      isLight,
    };
  }

  // Use close curated name when clearly matching, otherwise compose precise Hue + Value name
  let finalName = best.name;
  let family = best.family;
  if (bestDist > 2600) {
    const hueFam = getHueFamilyName(hsv.h);
    family = hueFam;
    if (luminance >= 74) {
      finalName = `Pale ${hueFam}`;
    } else if (luminance <= 26) {
      finalName = `Deep ${hueFam}`;
    } else if (hsv.s < 0.34) {
      finalName = `Muted ${hueFam}`;
    } else if (hsv.s > 0.78) {
      finalName = `Bright ${hueFam}`;
    } else {
      finalName = `${temp.label === 'Neutral' ? '' : `${temp.label} `}${hueFam}`.trim();
    }
  }

  return {
    name: finalName,
    family,
    toneSummary: `${valueWord} · ${chromaWord} · ${temp.label}`,
    luminance,
    isLight,
  };
}
