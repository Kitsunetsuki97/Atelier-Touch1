import { clamp, hexToHsv, HSV, hsvToHex, normalizeHexInput, shiftColorTemperature } from './color';

export type HarmonyRule = 'comp' | 'analog' | 'triad' | 'split';

export interface HarmonySwatch {
  label: string;
  hex: string;
  hue: number;
  isBase?: boolean;
}

export interface PainterRampStep {
  id: string;
  label: string;
  hex: string;
  hsv: HSV;
  isCurrent?: boolean;
}

export interface StudioPalette {
  id: string;
  label: string;
  colors: string[];
  isCustom?: boolean;
}

export const CUSTOM_PALETTES_STORAGE_KEY = 'atelier_custom_palettes_v1';
export const ACTIVE_PALETTE_STORAGE_KEY = 'atelier_curated_palette_v1';

/** Shortest angular shift from `hue` toward `targetHue` by `factor` (0..1). */
function shiftHueToward(hue: number, targetHue: number, factor: number): number {
  const diff = ((targetHue - hue + 540) % 360) - 180;
  return (hue + diff * factor + 360) % 360;
}

/**
 * Generates a 7-step perceptual artist shading & lighting ramp from the active HSV color.
 * Shadows gently cool toward deep ultramarine (228°) with slightly richer chroma;
 * lights gently warm toward sunlit gold (48°) with softer chroma — mirroring real studio painting.
 */
export function buildPainterShadeRamp(activeHsv: HSV): PainterRampStep[] {
  const { h, s, v } = activeHsv;
  const isNeutral = s < 0.06;
  const activeHex = hsvToHex(activeHsv);

  const coolHue = isNeutral ? h : shiftHueToward(h, 228, 0.2);
  const deepHue = isNeutral ? h : shiftHueToward(h, 228, 0.12);
  const shadeHue = isNeutral ? h : shiftHueToward(h, 228, 0.06);
  const lightHue = isNeutral ? h : shiftHueToward(h, 48, 0.06);
  const tintHue = isNeutral ? h : shiftHueToward(h, 48, 0.12);
  const hiHue = isNeutral ? h : shiftHueToward(h, 48, 0.18);

  const steps: { id: string; label: string; hsv: HSV; isCurrent?: boolean }[] = [
    {
      id: 'cool-shadow',
      label: 'Cool Shadow',
      hsv: {
        h: coolHue,
        s: isNeutral ? s : clamp(s + 0.14, 0.12, 0.96),
        v: clamp(v * 0.42, 0.1, 0.45),
      },
    },
    {
      id: 'deep-shade',
      label: 'Deep Shade',
      hsv: {
        h: deepHue,
        s: isNeutral ? s : clamp(s + 0.09, 0.1, 0.96),
        v: clamp(v * 0.62, 0.16, 0.66),
      },
    },
    {
      id: 'soft-shade',
      label: 'Soft Shade',
      hsv: {
        h: shadeHue,
        s: isNeutral ? s : clamp(s + 0.04, 0.06, 0.98),
        v: clamp(v * 0.82, 0.22, 0.84),
      },
    },
    {
      id: 'active',
      label: 'Active',
      hsv: { h, s, v },
      isCurrent: true,
    },
    {
      id: 'warm-light',
      label: 'Warm Light',
      hsv: {
        h: lightHue,
        s: isNeutral ? s : clamp(s * 0.8, 0.04, 0.95),
        v: clamp(v + (1 - v) * 0.36, Math.min(0.96, v + 0.08), 0.98),
      },
    },
    {
      id: 'soft-tint',
      label: 'Soft Tint',
      hsv: {
        h: tintHue,
        s: isNeutral ? s : clamp(s * 0.52, 0.03, 0.82),
        v: clamp(v + (1 - v) * 0.66, Math.min(0.98, v + 0.16), 0.99),
      },
    },
    {
      id: 'highlight',
      label: 'Highlight',
      hsv: {
        h: hiHue,
        s: isNeutral ? s : clamp(s * 0.22, 0.02, 0.48),
        v: clamp(Math.max(0.93, v + (1 - v) * 0.86), 0.92, 1),
      },
    },
  ];

  return steps.map((step) => ({
    ...step,
    hex: step.isCurrent ? activeHex : hsvToHex(step.hsv),
  }));
}

/**
 * Painter-friendly 1-tap brightness nudge: darkening enriches saturation slightly,
 * lightening opens value and softens saturation cleanly.
 */
export function nudgePainterValue(hsv: HSV, delta: number): HSV {
  const isNeutral = hsv.s < 0.05;
  const nextV = clamp(hsv.v + delta, 0.05, 1);
  const nextS = isNeutral
    ? hsv.s
    : delta < 0
    ? clamp(hsv.s + Math.abs(delta) * 0.28, 0, 1)
    : clamp(hsv.s - delta * 0.34, 0.03, 1);
  const nextH = isNeutral
    ? hsv.h
    : delta < 0
    ? shiftHueToward(hsv.h, 228, 0.045)
    : shiftHueToward(hsv.h, 48, 0.045);
  return { h: nextH, s: nextS, v: nextV };
}

/** Convenience wrapper for 1-tap Cool/Warm micro-nudges. */
export function nudgePainterTemperature(hsv: HSV, delta: number): HSV {
  return shiftColorTemperature(hsv, delta);
}

/** Computes geometric harmony wheel partner hues (excluding the base hue) for canvas overlay. */
export function getHarmonyWheelOffsets(rule: HarmonyRule): number[] {
  if (rule === 'comp') return [180];
  if (rule === 'analog') return [-30, 30];
  if (rule === 'triad') return [120, 240];
  return [150, 210];
}

export function computeHarmonies(hex: string, rule: HarmonyRule): HarmonySwatch[] {
  const base = hexToHsv(hex);
  const sat = base.s < 0.14 ? 0.58 : base.s;
  const val = base.v < 0.2 ? 0.65 : base.v;
  const rot = (deg: number, s = sat, v = val) => {
    const h = (base.h + deg + 360) % 360;
    return {
      hue: h,
      hex: hsvToHex({
        h,
        s: clamp(s, 0.08, 1),
        v: clamp(v, 0.14, 0.99),
      }),
    };
  };

  if (rule === 'comp') {
    const tint = rot(0, sat * 0.48, Math.min(0.98, val + 0.18));
    const shade = rot(12, Math.min(1, sat + 0.1), val * 0.62);
    const comp = rot(180);
    const softComp = rot(180, sat * 0.52, Math.min(0.96, val + 0.12));
    return [
      { label: 'Tint', ...tint },
      { label: 'Active', hex: hex.toUpperCase(), hue: base.h, isBase: true },
      { label: 'Shade', ...shade },
      { label: 'Complement', ...comp },
      { label: 'Soft Comp', ...softComp },
    ];
  }
  if (rule === 'analog') {
    return [
      { label: '-45°', ...rot(-45) },
      { label: '-22°', ...rot(-22) },
      { label: 'Active', hex: hex.toUpperCase(), hue: base.h, isBase: true },
      { label: '+22°', ...rot(22) },
      { label: '+45°', ...rot(45) },
    ];
  }
  if (rule === 'triad') {
    return [
      { label: 'Active', hex: hex.toUpperCase(), hue: base.h, isBase: true },
      { label: 'Triad A', ...rot(120) },
      { label: 'Triad A Soft', ...rot(120, sat * 0.55, Math.min(0.96, val + 0.12)) },
      { label: 'Triad B', ...rot(240) },
      { label: 'Triad B Soft', ...rot(240, sat * 0.55, Math.min(0.96, val + 0.12)) },
    ];
  }
  return [
    { label: 'Active', hex: hex.toUpperCase(), hue: base.h, isBase: true },
    { label: 'Split A', ...rot(150) },
    { label: 'Split A Light', ...rot(150, sat * 0.5, Math.min(0.97, val + 0.15)) },
    { label: 'Split B', ...rot(210) },
    { label: 'Split B Light', ...rot(210, sat * 0.5, Math.min(0.97, val + 0.15)) },
  ];
}

// 10 curated studio hues across the spectrum × 5 tones (Tint, Bright, Core, Muted, Deep)
const QUICK_HUE_DEGREES = [
  { name: 'Red', h: 2 },
  { name: 'Orange', h: 24 },
  { name: 'Gold', h: 45 },
  { name: 'Lime', h: 86 },
  { name: 'Green', h: 142 },
  { name: 'Teal', h: 180 },
  { name: 'Blue', h: 214 },
  { name: 'Indigo', h: 252 },
  { name: 'Purple', h: 292 },
  { name: 'Rose', h: 336 },
];

export const QUICK_TONE_ROWS: { label: string; s: number; v: number }[] = [
  { label: 'Tint', s: 0.28, v: 0.99 },
  { label: 'Bright', s: 0.68, v: 0.98 },
  { label: 'Core', s: 0.88, v: 0.88 },
  { label: 'Muted', s: 0.44, v: 0.66 },
  { label: 'Deep', s: 0.82, v: 0.44 },
];

export const QUICK_HUE_MATRIX: { hex: string; label: string }[][] = QUICK_TONE_ROWS.map((row) =>
  QUICK_HUE_DEGREES.map((hue) => ({
    hex: hsvToHex({ h: hue.h, s: row.s, v: row.v }),
    label: `${row.label} ${hue.name}`,
  }))
);

export const QUICK_NEUTRALS: { hex: string; label: string }[] = [
  { hex: '#FFFFFF', label: 'Pure White' },
  { hex: '#EAEAEF', label: 'Paper White' },
  { hex: '#D1D1DC', label: 'Light Silver' },
  { hex: '#B0B0BF', label: 'Cool Gray' },
  { hex: '#8C8C9E', label: 'Mid Gray' },
  { hex: '#69697A', label: 'Slate Gray' },
  { hex: '#494956', label: 'Graphite' },
  { hex: '#2F2F38', label: 'Charcoal' },
  { hex: '#1B1B22', label: 'Ink Black' },
  { hex: '#09090B', label: 'Pure Black' },
];

export const QUICK_EARTH_SKIN: { hex: string; label: string }[] = [
  { hex: '#FCE7D6', label: 'Porcelain' },
  { hex: '#F5CCA8', label: 'Warm Peach' },
  { hex: '#E6B187', label: 'Golden Sand' },
  { hex: '#D49463', label: 'Warm Ochre' },
  { hex: '#BD794B', label: 'Caramel' },
  { hex: '#A45E38', label: 'Terracotta' },
  { hex: '#8B4A2B', label: 'Burnt Sienna' },
  { hex: '#6D3A22', label: 'Chestnut' },
  { hex: '#4E2A1B', label: 'Umber' },
  { hex: '#311A12', label: 'Espresso' },
];

export const CURATED_PALETTES: {
  id: string;
  label: string;
  colors: { hex: string; name: string }[];
}[] = [
  {
    id: 'studio',
    label: 'Studio',
    colors: [
      { hex: '#141418', name: 'Ink Black' },
      { hex: '#E85D3F', name: 'Vermilion' },
      { hex: '#F4B942', name: 'Ochre Gold' },
      { hex: '#2A9D8F', name: 'Viridian' },
      { hex: '#2F6DA3', name: 'Cerulean' },
      { hex: '#FAF7F2', name: 'Warm Chalk' },
    ],
  },
  {
    id: 'earth',
    label: 'Earth',
    colors: [
      { hex: '#3D251E', name: 'Espresso' },
      { hex: '#7A422B', name: 'Burnt Sienna' },
      { hex: '#B86A43', name: 'Terracotta' },
      { hex: '#D8A36D', name: 'Raw Ochre' },
      { hex: '#8A8D63', name: 'Moss Olive' },
      { hex: '#F2E8DA', name: 'Linen Cream' },
    ],
  },
  {
    id: 'ocean',
    label: 'Ocean',
    colors: [
      { hex: '#0F2537', name: 'Abyss' },
      { hex: '#1E4E6E', name: 'Deep Sea' },
      { hex: '#2B7A9B', name: 'Harbor Blue' },
      { hex: '#5FB3B8', name: 'Seafoam' },
      { hex: '#BCE0E0', name: 'Mist' },
      { hex: '#F2B880', name: 'Driftwood' },
    ],
  },
  {
    id: 'pastel',
    label: 'Pastel',
    colors: [
      { hex: '#F4A6A6', name: 'Blush' },
      { hex: '#F8D49A', name: 'Apricot' },
      { hex: '#C7E8B5', name: 'Sage Mint' },
      { hex: '#A9D6E5', name: 'Sky Wash' },
      { hex: '#C9B6E4', name: 'Lavender' },
      { hex: '#FFF6F0', name: 'Shell' },
    ],
  },
  {
    id: 'night',
    label: 'Night',
    colors: [
      { hex: '#111428', name: 'Midnight' },
      { hex: '#2B2F5A', name: 'Indigo Dusk' },
      { hex: '#5E4B8B', name: 'Twilight' },
      { hex: '#C95D7A', name: 'Neon Rose' },
      { hex: '#E8A87C', name: 'Amber Glow' },
      { hex: '#DCE3F2', name: 'Moonlight' },
    ],
  },
];

export function loadCustomPalettes(): StudioPalette[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PALETTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned: StudioPalette[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
      const label =
        typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 24) : '';
      const colors: string[] = Array.isArray(item.colors)
        ? Array.from(
            new Set<string>(
              item.colors
                .map((c: unknown) => (typeof c === 'string' ? normalizeHexInput(c) : null))
                .filter((c: string | null): c is string => Boolean(c))
            )
          ).slice(0, 24)
        : [];
      if (id && label) {
        cleaned.push({ id, label, colors, isCustom: true });
      }
    }
    return cleaned.slice(0, 12);
  } catch {
    return [];
  }
}

export function saveCustomPalettes(palettes: StudioPalette[]): void {
  try {
    localStorage.setItem(CUSTOM_PALETTES_STORAGE_KEY, JSON.stringify(palettes.slice(0, 12)));
  } catch {
    // Ignore storage quota errors
  }
}
