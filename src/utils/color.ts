export interface RGB {
  r: number; // 0-255
  g: number; // 0-255
  b: number; // 0-255
}

export interface HSV {
  h: number; // 0-360
  s: number; // 0-1
  v: number; // 0-1
}

export const DEFAULT_SWATCHES: string[] = [
  '#141418',
  '#FFFFFF',
  '#E85D3F',
  '#F4A236',
  '#E9D448',
  '#3FA36D',
  '#2E7BB4',
  '#474CA6',
  '#9E4784',
  '#8C5A3C',
  '#D98A7C',
  '#7A8B99',
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const hexRgbCache = new Map<string, RGB>();
const MAX_HEX_RGB_CACHE = 512;

export function hexToRgb(hex: string): RGB {
  const hit = hexRgbCache.get(hex);
  if (hit) {
    hexRgbCache.delete(hex);
    hexRgbCache.set(hex, hit);
    return hit;
  }

  const clean = hex.replace('#', '').trim();
  let rgb: RGB;
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    rgb = { r: r || 0, g: g || 0, b: b || 0 };
  } else {
    const num = parseInt(clean.slice(0, 6), 16);
    rgb = Number.isNaN(num)
      ? { r: 20, g: 20, b: 24 }
      : { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  if (hexRgbCache.size >= MAX_HEX_RGB_CACHE) {
    const oldest = hexRgbCache.keys().next().value;
    if (oldest !== undefined) hexRgbCache.delete(oldest);
  }
  hexRgbCache.set(hex, rgb);
  return rgb;
}

export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0,
    g1 = 0,
    b1 = 0;

  if (hh < 60) {
    r1 = c;
    g1 = x;
  } else if (hh < 120) {
    r1 = x;
    g1 = c;
  } else if (hh < 180) {
    g1 = c;
    b1 = x;
  } else if (hh < 240) {
    g1 = x;
    b1 = c;
  } else if (hh < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

export function hexToHsv(hex: string): HSV {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: HSV): string {
  return rgbToHex(hsvToRgb(hsv));
}

export function normalizeHexInput(value: string): string | null {
  const cleaned = value.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`.toUpperCase();
  }
  return null;
}

export interface ColorTemperatureInfo {
  /** Normalized temperature score from -1 (deep cool) to +1 (peak warm) */
  score: number;
  /** Human label: 'Warm' | 'Cool' | 'Neutral' */
  label: 'Warm' | 'Cool' | 'Neutral';
  /** Approximate artistic Kelvin feel (2400K warm firelight -> 10000K cool sky) */
  kelvin: number;
  /** Subtle accent hex representing current temperature bias */
  indicatorHex: string;
}

/**
 * Computes perceptual artistic color temperature from HSV.
 * Peak warmth sits around 28° (vermilion/amber-orange); peak coolness sits at 208° (cerulean/cobalt).
 * Low saturation or near-black colors attenuate naturally toward Neutral.
 */
export function getColorTemperature(hsv: HSV): ColorTemperatureInfo {
  const warmPoleDeg = 28;
  const rad = ((hsv.h - warmPoleDeg) * Math.PI) / 180;
  const hueBias = Math.cos(rad); // +1 at 28° (warm), -1 at 208° (cool)

  // Chroma strength: grays and near-blacks read as neutral temperature
  const chromaWeight = clamp(hsv.s * Math.sqrt(hsv.v), 0, 1);
  const score = clamp(hueBias * chromaWeight, -1, 1);

  // Map score [-1..+1] to artistic Kelvin feel: warm ~2400K, neutral ~5500K, cool ~9800K
  const kelvin =
    score >= 0
      ? Math.round(5500 - score * 3100)
      : Math.round(5500 + Math.abs(score) * 4300);

  let label: 'Warm' | 'Cool' | 'Neutral' = 'Neutral';
  let indicatorHex = '#A8A8B3';
  if (score > 0.14) {
    label = 'Warm';
    indicatorHex = score > 0.55 ? '#F26B3A' : '#F2A354';
  } else if (score < -0.14) {
    label = 'Cool';
    indicatorHex = score < -0.55 ? '#3898E8' : '#6DB6EB';
  }

  return { score, label, kelvin, indicatorHex };
}

/**
 * Shifts an HSV color warmer (+delta) or cooler (-delta) smoothly around the color wheel
 * toward the warm pole (28° amber-vermilion) or cool pole (208° cerulean-cobalt).
 */
export function shiftColorTemperature(hsv: HSV, amount: number): HSV {
  const clampedAmt = clamp(amount, -1, 1);
  if (Math.abs(clampedAmt) < 0.001) return hsv;

  const targetHue = clampedAmt > 0 ? 28 : 208;
  const strength = Math.abs(clampedAmt);

  // Shortest angular distance on the 360° hue wheel
  let diff = ((targetHue - hsv.h + 540) % 360) - 180;
  const nextH = (hsv.h + diff * strength * 0.55 + 360) % 360;

  // If color is completely achromatic (gray/white), introduce gentle warm/cool tinting
  const nextS =
    hsv.s < 0.08
      ? clamp(hsv.s + strength * 0.28, 0, 1)
      : clamp(hsv.s + strength * 0.08, 0, 1);

  return {
    h: nextH,
    s: nextS,
    v: hsv.v,
  };
}

