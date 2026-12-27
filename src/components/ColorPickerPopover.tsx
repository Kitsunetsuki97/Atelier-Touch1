import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { PhoneSheetHandle, usePhoneSheet } from './PhoneSheetHandle';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  ArrowLeftRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc,
  Flame,
  Grid3X3,
  LayoutGrid,
  LayoutList,
  Palette,
  Pin,
  Plus,
  Snowflake,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { PaintMixingDish } from './PaintMixingDish';
import {
  clamp,
  getColorTemperature,
  hexToHsv,
  HSV,
  hsvToHex,
  hsvToRgb,
  normalizeHexInput,
  shiftColorTemperature,
} from '../utils/color';
import { describeColor } from '../utils/colorNames';
import { speakAccessibilityText } from '../utils/feedbackAudio';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';
import { MultiColorMode, MultiColorOrientation } from '../types/studio';
import { MULTI_COLOR_PRESETS, RAINBOW_COLORS } from '../utils/storage';

interface ColorPickerPopoverProps {
  open: boolean;
  onClose: () => void;
  modeProfile?: ArtistModeProfile;
  color: string;
  previousColor: string;
  recentColors: string[];
  swatches: string[];
  colorCardsView: boolean;
  spokenFeedback: boolean;
  onToggleColorCardsView: () => void;
  onChangeColor: (hex: string) => void;
  onSwapColors: () => void;
  onAddSwatch: (hex: string) => void;
  onRemoveSwatch: (hex: string) => void;
  multiColorEnabled?: boolean;
  multiColorMode?: MultiColorMode;
  multiColorOrientation?: MultiColorOrientation;
  multiColors?: string[];
  onUpdateMultiColor?: (patch: {
    multiColorEnabled?: boolean;
    multiColorMode?: MultiColorMode;
    multiColorOrientation?: MultiColorOrientation;
    multiColors?: string[];
  }) => void;
}

const WHEEL_SIZE = 172;
const CENTER = WHEEL_SIZE / 2;
const TEMP_ARC_R = WHEEL_SIZE / 2 - 4;
const OUTER_R = WHEEL_SIZE / 2 - 11;
const RING_THICKNESS = 18;
const INNER_R = OUTER_R - RING_THICKNESS;
// Inscribed square half-size inside the hue ring with comfortable breathing room
const SQ_HALF = Math.floor((INNER_R - 7) * Math.SQRT1_2);
const SQ_SIZE = SQ_HALF * 2;
const SQ_LEFT = CENTER - SQ_HALF;
const SQ_TOP = CENTER - SQ_HALF;

// Orient wheel so peak Warm (28° amber-vermilion) sits at the top (-90°)
// and peak Cool (208° cerulean-cobalt) sits at the bottom (+90°).
const WHEEL_ROTATION_DEG = -118;

function hueToCanvasAngleRad(hueDeg: number): number {
  return ((hueDeg + WHEEL_ROTATION_DEG) * Math.PI) / 180;
}

function canvasAngleRadToHue(rad: number): number {
  let deg = (rad * 180) / Math.PI - WHEEL_ROTATION_DEG;
  deg = ((deg % 360) + 360) % 360;
  return deg;
}

type PickerTab = 'quick' | 'wheel' | 'mix' | 'rainbow' | 'saved';
type HarmonyRule = 'comp' | 'analog' | 'triad' | 'split';

const PICKER_TAB_KEY = 'atelier_color_picker_tab_v1';

function computeHarmonies(hex: string, rule: HarmonyRule): { label: string; hex: string }[] {
  const base = hexToHsv(hex);
  const sat = base.s < 0.14 ? 0.58 : base.s;
  const val = base.v < 0.2 ? 0.65 : base.v;
  const rot = (deg: number, s = sat, v = val) =>
    hsvToHex({
      h: (base.h + deg + 360) % 360,
      s: clamp(s, 0.08, 1),
      v: clamp(v, 0.14, 0.99),
    });

  if (rule === 'comp') {
    return [
      { label: 'Tint', hex: rot(0, sat * 0.48, Math.min(0.98, val + 0.18)) },
      { label: 'Active', hex: hex.toUpperCase() },
      { label: 'Shade', hex: rot(12, Math.min(1, sat + 0.1), val * 0.62) },
      { label: 'Complement', hex: rot(180) },
      { label: 'Soft Comp', hex: rot(180, sat * 0.52, Math.min(0.96, val + 0.12)) },
    ];
  }
  if (rule === 'analog') {
    return [
      { label: '-45°', hex: rot(-45) },
      { label: '-22°', hex: rot(-22) },
      { label: 'Active', hex: hex.toUpperCase() },
      { label: '+22°', hex: rot(22) },
      { label: '+45°', hex: rot(45) },
    ];
  }
  if (rule === 'triad') {
    return [
      { label: 'Active', hex: hex.toUpperCase() },
      { label: 'Triad A', hex: rot(120) },
      { label: 'Triad A Soft', hex: rot(120, sat * 0.55, Math.min(0.96, val + 0.12)) },
      { label: 'Triad B', hex: rot(240) },
      { label: 'Triad B Soft', hex: rot(240, sat * 0.55, Math.min(0.96, val + 0.12)) },
    ];
  }
  return [
    { label: 'Active', hex: hex.toUpperCase() },
    { label: 'Split A', hex: rot(150) },
    { label: 'Split A Light', hex: rot(150, sat * 0.5, Math.min(0.97, val + 0.15)) },
    { label: 'Split B', hex: rot(210) },
    { label: 'Split B Light', hex: rot(210, sat * 0.5, Math.min(0.97, val + 0.15)) },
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

const QUICK_TONE_ROWS: { label: string; s: number; v: number }[] = [
  { label: 'Tint', s: 0.28, v: 0.99 },
  { label: 'Bright', s: 0.68, v: 0.98 },
  { label: 'Core', s: 0.88, v: 0.88 },
  { label: 'Muted', s: 0.44, v: 0.66 },
  { label: 'Deep', s: 0.82, v: 0.44 },
];

const QUICK_HUE_MATRIX: { hex: string; label: string }[][] = QUICK_TONE_ROWS.map((row) =>
  QUICK_HUE_DEGREES.map((hue) => ({
    hex: hsvToHex({ h: hue.h, s: row.s, v: row.v }),
    label: `${row.label} ${hue.name}`,
  }))
);

const QUICK_NEUTRALS: { hex: string; label: string }[] = [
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

const QUICK_EARTH_SKIN: { hex: string; label: string }[] = [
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

const CURRENT_HUE_TONE_STEPS: { label: string; s: number; v: number }[] = [
  { label: 'Highlight', s: 0.14, v: 0.99 },
  { label: 'Pastel', s: 0.34, v: 0.98 },
  { label: 'Light', s: 0.58, v: 0.96 },
  { label: 'Vivid', s: 0.88, v: 0.92 },
  { label: 'Muted', s: 0.45, v: 0.7 },
  { label: 'Shade', s: 0.78, v: 0.56 },
  { label: 'Shadow', s: 0.84, v: 0.3 },
];

const CURATED_PALETTE_KEY = 'atelier_curated_palette_v1';

const CURATED_PALETTES: {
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

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  open,
  onClose,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  color,
  previousColor,
  recentColors,
  swatches,
  colorCardsView,
  spokenFeedback,
  onToggleColorCardsView,
  onChangeColor,
  onSwapColors,
  onAddSwatch,
  onRemoveSwatch,
  multiColorEnabled = false,
  multiColorMode = 'gradient',
  multiColorOrientation = 'horizontal',
  multiColors = RAINBOW_COLORS,
  onUpdateMultiColor,
}) => {
  const [pickerTab, setPickerTab] = useState<PickerTab>(() => {
    try {
      const saved = localStorage.getItem(PICKER_TAB_KEY);
      if (
        saved === 'wheel' ||
        saved === 'quick' ||
        saved === 'mix' ||
        saved === 'rainbow' ||
        saved === 'saved'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'quick';
  });
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(color));
  const [hexDraft, setHexDraft] = useState<string>(color);
  const [editingSwatches, setEditingSwatches] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [harmonyRule, setHarmonyRule] = useState<HarmonyRule>('comp');
  const [swatchPage, setSwatchPage] = useState(0);
  const [selectedStopIdx, setSelectedStopIdx] = useState(0);
  const [activePaletteId, setActivePaletteId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(CURATED_PALETTE_KEY);
      if (saved && CURATED_PALETTES.some((p) => p.id === saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return CURATED_PALETTES[0].id;
  });
  const activeCuratedPalette =
    CURATED_PALETTES.find((p) => p.id === activePaletteId) ?? CURATED_PALETTES[0];
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-40' });
  const phoneSheet = usePhoneSheet(open, onClose);

  const selectAndExit = (hex: string, nextHsv?: HSV) => {
    if (nextHsv) {
      setHsv(nextHsv);
    } else {
      setHsv(hexToHsv(hex));
    }
    onChangeColor(hex);
    if (!keepOpen) {
      onClose();
    }
  };

  const selectPickerTab = (next: PickerTab) => {
    setPickerTab(next);
    try {
      localStorage.setItem(PICKER_TAB_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  // Temperature shift slider state (resets to 0 on release, nudging smoothly from base HSV)
  const [tempShift, setTempShift] = useState<number>(0);
  const tempBaseHsvRef = useRef<HSV | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelActivePointersRef = useRef<Set<number>>(new Set());
  const wheelPointerIdRef = useRef<number | null>(null);
  const ringCacheRef = useRef<HTMLCanvasElement | null>(null);
  const dragModeRef = useRef<'none' | 'ring' | 'square'>('none');

  // Keep local HSV in sync when parent color changes externally (e.g. swatch tap)
  useEffect(() => {
    setHexDraft(color.toUpperCase());
    if (tempBaseHsvRef.current) return; // Don't overwrite mid-temperature-drag
    const currentHex = hsvToHex(hsv);
    if (currentHex.toUpperCase() !== color.toUpperCase()) {
      setHsv(hexToHsv(color));
    }
  }, [color]);

  // Ensure active tab stays allowed when Artist Mode or Clean Mode changes
  useEffect(() => {
    if (
      (!modeProfile.showPaintMixer && pickerTab === 'mix') ||
      (!modeProfile.showMultiColorTab && pickerTab === 'rainbow')
    ) {
      setPickerTab('quick');
    }
  }, [modeProfile.showPaintMixer, modeProfile.showMultiColorTab, pickerTab]);

  // Reset pagination cleanly when swatch list or card view mode changes
  const pageSize = colorCardsView ? 6 : 17;
  const totalSwatchPages = Math.max(1, Math.ceil(swatches.length / pageSize));
  useEffect(() => {
    if (swatchPage >= totalSwatchPages) {
      setSwatchPage(Math.max(0, totalSwatchPages - 1));
    }
  }, [swatchPage, totalSwatchPages]);

  // Allow instant Escape key dismissal when the color picker is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Pre-render the temperature-oriented hue ring + subtle Warm/Cool perimeter arcs once
  const ensureRingCache = useCallback(() => {
    if (ringCacheRef.current) return ringCacheRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const off = document.createElement('canvas');
    off.width = Math.round(WHEEL_SIZE * dpr);
    off.height = Math.round(WHEEL_SIZE * dpr);
    const ctx = off.getContext('2d');
    if (!ctx) return off;

    const w = off.width;
    const h = off.height;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const cx = w / 2;
    const cy = h / 2;
    const outerR = OUTER_R * dpr;
    const innerR = INNER_R * dpr;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist >= innerR - 1 && dist <= outerR + 1) {
          let alpha = 1;
          if (dist < innerR) alpha = clamp(dist - (innerR - 1), 0, 1);
          else if (dist > outerR) alpha = clamp(outerR + 1 - dist, 0, 1);

          const hue = canvasAngleRadToHue(Math.atan2(dy, dx));
          const rgb = hsvToRgb({ h: hue, s: 1, v: 1 });
          const idx = (y * w + x) * 4;
          data[idx] = rgb.r;
          data[idx + 1] = rgb.g;
          data[idx + 2] = rgb.b;
          data[idx + 3] = Math.round(alpha * 255);
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw crisp Warm (top) and Cool (bottom) temperature indicator arcs outside the hue ring
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;

    const warmGrad = ctx.createLinearGradient(CENTER - TEMP_ARC_R, 0, CENTER + TEMP_ARC_R, 0);
    warmGrad.addColorStop(0, 'rgba(232, 93, 63, 0.25)');
    warmGrad.addColorStop(0.5, 'rgba(245, 134, 62, 0.92)');
    warmGrad.addColorStop(1, 'rgba(242, 198, 72, 0.25)');
    ctx.strokeStyle = warmGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, TEMP_ARC_R, (-158 * Math.PI) / 180, (-22 * Math.PI) / 180);
    ctx.stroke();

    const coolGrad = ctx.createLinearGradient(CENTER - TEMP_ARC_R, 0, CENTER + TEMP_ARC_R, 0);
    coolGrad.addColorStop(0, 'rgba(130, 96, 224, 0.25)');
    coolGrad.addColorStop(0.5, 'rgba(56, 152, 232, 0.92)');
    coolGrad.addColorStop(1, 'rgba(56, 198, 178, 0.25)');
    ctx.strokeStyle = coolGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, TEMP_ARC_R, (22 * Math.PI) / 180, (158 * Math.PI) / 180);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(20, 20, 24, 0.22)';
    ctx.lineWidth = 1.5;
    for (const deg of [0, 180]) {
      const rad = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(CENTER + Math.cos(rad) * (OUTER_R + 2), CENTER + Math.sin(rad) * (OUTER_R + 2));
      ctx.lineTo(
        CENTER + Math.cos(rad) * (TEMP_ARC_R + 1),
        CENTER + Math.sin(rad) * (TEMP_ARC_R + 1)
      );
      ctx.stroke();
    }

    ctx.restore();

    ringCacheRef.current = off;
    return off;
  }, []);

  const tempInfo = getColorTemperature(hsv);

  // Draw wheel + ambient temperature glow + SV square + active reticles
  useEffect(() => {
    if (!open || pickerTab !== 'wheel') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(WHEEL_SIZE * dpr);
    if (canvas.width !== targetW) {
      canvas.width = targetW;
      canvas.height = targetW;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(dpr, dpr);
    const glowIntensity = Math.abs(tempInfo.score) * 0.22;
    if (glowIntensity > 0.015) {
      const glowGrad = ctx.createRadialGradient(CENTER, CENTER, SQ_HALF * 0.5, CENTER, CENTER, INNER_R);
      const glowColor =
        tempInfo.score > 0
          ? `rgba(242, 118, 58, ${glowIntensity})`
          : `rgba(56, 152, 232, ${glowIntensity})`;
      glowGrad.addColorStop(0, glowColor);
      glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, INNER_R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const ring = ensureRingCache();
    ctx.drawImage(ring, 0, 0, canvas.width, canvas.height);

    ctx.scale(dpr, dpr);

    const pureHueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(SQ_LEFT, SQ_TOP, SQ_SIZE, SQ_SIZE, 6);
    ctx.clip();

    ctx.fillStyle = pureHueHex;
    ctx.fillRect(SQ_LEFT, SQ_TOP, SQ_SIZE, SQ_SIZE);

    const satGrad = ctx.createLinearGradient(SQ_LEFT, SQ_TOP, SQ_LEFT + SQ_SIZE, SQ_TOP);
    satGrad.addColorStop(0, '#FFFFFF');
    satGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = satGrad;
    ctx.fillRect(SQ_LEFT, SQ_TOP, SQ_SIZE, SQ_SIZE);

    const valGrad = ctx.createLinearGradient(SQ_LEFT, SQ_TOP, SQ_LEFT, SQ_TOP + SQ_SIZE);
    valGrad.addColorStop(0, 'rgba(0,0,0,0)');
    valGrad.addColorStop(1, '#000000');
    ctx.fillStyle = valGrad;
    ctx.fillRect(SQ_LEFT, SQ_TOP, SQ_SIZE, SQ_SIZE);
    ctx.restore();

    ctx.strokeStyle =
      tempInfo.label === 'Warm'
        ? 'rgba(232, 93, 63, 0.45)'
        : tempInfo.label === 'Cool'
        ? 'rgba(14, 165, 233, 0.45)'
        : 'rgba(20, 20, 24, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(SQ_LEFT + 0.5, SQ_TOP + 0.5, SQ_SIZE - 1, SQ_SIZE - 1, 6);
    ctx.stroke();

    const rad = hueToCanvasAngleRad(hsv.h);
    const ringMidR = (OUTER_R + INNER_R) / 2;
    const hx = CENTER + Math.cos(rad) * ringMidR;
    const hy = CENTER + Math.sin(rad) * ringMidR;

    ctx.beginPath();
    ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fillStyle = pureHueHex;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.stroke();

    const sx = SQ_LEFT + hsv.s * SQ_SIZE;
    const sy = SQ_TOP + (1 - hsv.v) * SQ_SIZE;
    ctx.beginPath();
    ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = hsvToHex(hsv);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.stroke();

    ctx.restore();
  }, [open, pickerTab, hsv, tempInfo.label, tempInfo.score, ensureRingCache]);

  const updateFromPointer = (clientX: number, clientY: number, initial: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * WHEEL_SIZE;
    const y = ((clientY - rect.top) / rect.height) * WHEEL_SIZE;

    if (initial) {
      const dx = x - CENTER;
      const dy = y - CENTER;
      const dist = Math.hypot(dx, dy);
      if (dist >= INNER_R - 6 && dist <= OUTER_R + 12) {
        dragModeRef.current = 'ring';
      } else if (
        x >= SQ_LEFT - 8 &&
        x <= SQ_LEFT + SQ_SIZE + 8 &&
        y >= SQ_TOP - 8 &&
        y <= SQ_TOP + SQ_SIZE + 8
      ) {
        dragModeRef.current = 'square';
      } else {
        dragModeRef.current = 'none';
      }
    }

    if (dragModeRef.current === 'ring') {
      const hue = canvasAngleRadToHue(Math.atan2(y - CENTER, x - CENTER));
      const next: HSV = { h: hue, s: hsv.s, v: hsv.v };
      setHsv(next);
      onChangeColor(hsvToHex(next));
    } else if (dragModeRef.current === 'square') {
      const s = clamp((x - SQ_LEFT) / SQ_SIZE, 0, 1);
      const v = clamp(1 - (y - SQ_TOP) / SQ_SIZE, 0, 1);
      const next: HSV = { h: hsv.h, s, v };
      setHsv(next);
      onChangeColor(hsvToHex(next));
    }
  };

  const handleTemperatureShift = (value: number) => {
    if (!tempBaseHsvRef.current) {
      tempBaseHsvRef.current = hsv;
    }
    setTempShift(value);
    const shifted = shiftColorTemperature(tempBaseHsvRef.current, value);
    setHsv(shifted);
    onChangeColor(hsvToHex(shifted));
  };

  const commitTemperatureShift = () => {
    tempBaseHsvRef.current = null;
    setTempShift(0);
  };

  const harmonies = useMemo(() => computeHarmonies(color, harmonyRule), [color, harmonyRule]);
  const isAlreadySaved = swatches.some((s) => s.toUpperCase() === color.toUpperCase());
  const colorDesc = describeColor(color);
  const tempMarkerPct = clamp(((tempInfo.score + 1) / 2) * 100, 4, 96);
  const visibleSwatches = swatches.slice(swatchPage * pageSize, (swatchPage + 1) * pageSize);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(10px,env(safe-area-inset-top,0px))] sm:items-start sm:justify-end sm:p-4 sm:pt-16 bg-transparent"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        {...fadeProps}
        role="dialog"
        aria-label="Color Picker"
        style={phoneSheet.sheetDragStyle}
        className={`w-full sm:w-[324px] ${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(84dvh,720px)] max-h-[min(84dvh,720px)]'
            : 'max-h-[min(52dvh,440px)]'
        } sm:h-auto sm:max-h-[min(var(--studio-panel-max-h,76dvh),560px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-t-3xl rounded-b-none sm:rounded-2xl pb-[max(6px,env(safe-area-inset-bottom,0px))] sm:pb-0 bg-white/98 border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.16)] sm:shadow-2xl flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass || fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white/98" />

        {/* Clean Single-Row Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center rounded-xl overflow-hidden border border-black/15 h-8 shadow-[inset_0_1px_2px_rgba(255,255,255,0.2)]">
                <button
                  type="button"
                  onClick={onSwapColors}
                  title={`Previous color: ${describeColor(previousColor).name} (tap to swap)`}
                  aria-label={`Swap to previous color ${describeColor(previousColor).name}`}
                  className="w-6 h-full transition active:opacity-80"
                  style={{ backgroundColor: previousColor }}
                />
                <div className="w-7 h-full" style={{ backgroundColor: color }} />
              </div>
              <button
                type="button"
                onClick={onSwapColors}
                aria-label="Swap current and previous color"
                title="Swap colors (X)"
                className="w-8 h-8 rounded-xl bg-black/[0.04] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition active:scale-90"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="min-w-0">
              <h2 className="text-[12.5px] font-semibold tracking-tight text-[#141418] truncate">
                {colorDesc.name}
              </h2>
              <p className="hidden sm:block text-[10px] text-[#646472] truncate">
                {colorDesc.toneSummary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(spokenFeedback || colorCardsView) && (
              <button
                type="button"
                onClick={() =>
                  speakAccessibilityText(`${colorDesc.name}. ${colorDesc.toneSummary}`, true)
                }
                aria-label={`Speak color name ${colorDesc.name}`}
                title="Speak color name"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] transition"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!isAlreadySaved) onAddSwatch(color);
              }}
              disabled={isAlreadySaved}
              aria-label={isAlreadySaved ? 'Color already saved in swatches' : 'Save color to swatches'}
              title={isAlreadySaved ? 'Saved in swatches' : 'Save swatch'}
              className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-xl transition active:scale-90 ${
                isAlreadySaved
                  ? 'text-[#E85D3F] bg-[#E85D3F]/10'
                  : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08]'
              }`}
            >
              {isAlreadySaved ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setKeepOpen((v) => !v)}
              aria-pressed={keepOpen}
              aria-label={keepOpen ? 'Unpin color picker (auto-close on pick)' : 'Pin color picker open'}
              title={keepOpen ? 'Pinned open — tap to auto-close on color pick' : 'Pin open to pick multiple colors'}
              className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-xl transition ${
                keepOpen
                  ? 'bg-[#E85D3F]/15 text-[#C84023] border border-[#E85D3F]/45'
                  : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08]'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Done picking color"
              className="h-8 px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11.5px] font-semibold flex items-center gap-1 transition active:scale-95"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>

        {/* Clean Tab Switcher: Tones | Wheel | [Mix] | [Rainbow] | Saved */}
        <div className="px-3.5 py-2 border-b border-black/10 shrink-0">
          {(() => {
            const tabCount =
              3 +
              (modeProfile.showPaintMixer ? 1 : 0) +
              (modeProfile.showMultiColorTab ? 1 : 0);
            const gridCols =
              tabCount === 5 ? 'grid-cols-5' : tabCount === 4 ? 'grid-cols-4' : 'grid-cols-3';
            return (
          <div className={`grid gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10 ${gridCols}`}>
            <button
              type="button"
              onClick={() => selectPickerTab('quick')}
              aria-pressed={pickerTab === 'quick'}
              className={`min-h-[32px] sm:min-h-[38px] rounded-lg text-[10.5px] font-semibold flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 transition whitespace-nowrap ${
                pickerTab === 'quick'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
              <span>Tones</span>
            </button>
            <button
              type="button"
              onClick={() => selectPickerTab('wheel')}
              aria-pressed={pickerTab === 'wheel'}
              className={`min-h-[32px] sm:min-h-[38px] rounded-lg text-[10.5px] font-semibold flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 transition whitespace-nowrap ${
                pickerTab === 'wheel'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Disc className="w-3.5 h-3.5 shrink-0" />
              <span>Wheel</span>
            </button>
            {modeProfile.showPaintMixer && (
              <button
                type="button"
                onClick={() => selectPickerTab('mix')}
                aria-pressed={pickerTab === 'mix'}
                className={`min-h-[32px] sm:min-h-[38px] rounded-lg text-[10.5px] font-semibold flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 transition whitespace-nowrap ${
                  pickerTab === 'mix'
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <Palette className="w-3.5 h-3.5 shrink-0" />
                <span>Mix</span>
              </button>
            )}
            {modeProfile.showMultiColorTab && (
              <button
                type="button"
                onClick={() => selectPickerTab('rainbow')}
                aria-pressed={pickerTab === 'rainbow'}
                aria-label="Rainbow and multicolor brush"
                className={`relative min-h-[32px] sm:min-h-[38px] rounded-lg text-[10.5px] font-semibold flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 transition whitespace-nowrap ${
                  pickerTab === 'rainbow'
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[380px]:inline">Multi</span>
                {multiColorEnabled && pickerTab !== 'rainbow' && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full border border-white"
                    style={{
                      background:
                        'linear-gradient(135deg, #FF4D4D, #FFD93D, #4CD964, #38BDF8, #D946EF)',
                    }}
                  />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => selectPickerTab('saved')}
              aria-pressed={pickerTab === 'saved'}
              className={`min-h-[32px] sm:min-h-[38px] rounded-lg text-[10.5px] font-semibold flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 transition whitespace-nowrap ${
                pickerTab === 'saved'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span>Saved</span>
            </button>
          </div>
            );
          })()}
        </div>

        {/* Scrollable Active Tab View (Curated Palettes placed cleanly inside scroll so Wheel & Tones fit immediately in half-sheet) */}
        <div className="px-3 py-2 flex-1 min-h-0 overflow-y-auto">
          {pickerTab === 'rainbow' ? (
            <div className="space-y-2.5">
              {/* Master Rainbow / Multicolor Toggle */}
              <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#F6F7F9] border border-black/10">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-semibold text-[#141418]">
                    Rainbow / Multicolor
                  </div>
                  <div className="text-[10px] text-[#52525E]">
                    {multiColorEnabled
                      ? 'Strokes paint through the palette below'
                      : 'Off — painting with single active color'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMultiColor?.({ multiColorEnabled: !multiColorEnabled })
                  }
                  aria-pressed={multiColorEnabled}
                  className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold transition shrink-0 ${
                    multiColorEnabled
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'bg-black/[0.08] hover:bg-black/[0.14] text-[#141418]'
                  }`}
                >
                  {multiColorEnabled ? 'On' : 'Off'}
                </button>
              </div>

              {/* Live Gradient Preview Bar */}
              <div
                className="h-7 rounded-xl border border-black/12 shadow-inner transition-opacity"
                style={{
                  opacity: multiColorEnabled ? 1 : 0.45,
                  background: `linear-gradient(${
                    multiColorOrientation === 'horizontal' ? '90deg' : '180deg'
                  }, ${(multiColors.length >= 2 ? multiColors : RAINBOW_COLORS).join(', ')})`,
                }}
              />

              {/* Quick Presets */}
              <div className="space-y-1">
                <div className="text-[10.5px] font-medium text-[#52525E]">Presets</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {MULTI_COLOR_PRESETS.map((preset) => {
                    const isMatch =
                      multiColors.length === preset.colors.length &&
                      preset.colors.every((c, idx) => c.toUpperCase() === multiColors[idx]?.toUpperCase());
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateMultiColor?.({
                            multiColorEnabled: true,
                            multiColors: [...preset.colors],
                          })
                        }
                        className={`p-1.5 rounded-xl border text-left transition active:scale-[0.98] ${
                          isMatch && multiColorEnabled
                            ? 'bg-[#E85D3F]/12 border-[#E85D3F]/70'
                            : 'bg-[#F6F7F9] border-black/10 hover:border-black/25'
                        }`}
                      >
                        <div
                          className="h-3.5 rounded-md border border-black/10 mb-1"
                          style={{
                            background: `linear-gradient(90deg, ${preset.colors.join(', ')})`,
                          }}
                        />
                        <div className="text-[10px] font-semibold text-[#141418] truncate">
                          {preset.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Blend Style & Direction */}
              <div className="grid grid-cols-2 gap-1.5">
                <div className="space-y-1">
                  <div className="text-[10px] font-medium text-[#52525E]">Blend Style</div>
                  <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EEF0F4] border border-black/10">
                    {(
                      [
                        { id: 'gradient', label: 'Soft' },
                        { id: 'ribbon', label: 'Bands' },
                        { id: 'cycle', label: 'Step' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          onUpdateMultiColor?.({
                            multiColorEnabled: true,
                            multiColorMode: m.id,
                          })
                        }
                        className={`min-h-[28px] rounded-md text-[10px] font-semibold transition ${
                          multiColorMode === m.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-medium text-[#52525E]">Direction</div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#EEF0F4] border border-black/10">
                    {(
                      [
                        { id: 'horizontal', label: 'Along' },
                        { id: 'vertical', label: 'Across' },
                      ] as const
                    ).map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          onUpdateMultiColor?.({
                            multiColorEnabled: true,
                            multiColorOrientation: o.id,
                          })
                        }
                        className={`min-h-[28px] rounded-md text-[10px] font-semibold transition ${
                          multiColorOrientation === o.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Editable Palette Stops */}
              <div className="space-y-1.5 pt-1 border-t border-black/10">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-medium text-[#52525E]">
                    Colors ({multiColors.length}/8)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const safeIdx = Math.min(selectedStopIdx, multiColors.length - 1);
                        const next = [...multiColors];
                        next[safeIdx] = color.toUpperCase();
                        onUpdateMultiColor?.({ multiColorEnabled: true, multiColors: next });
                      }}
                      title="Replace selected stop with current color"
                      className="h-6 px-2 rounded-md bg-black/[0.06] hover:bg-black/[0.12] text-[10px] font-medium text-[#141418] transition"
                    >
                      Set to Active
                    </button>
                    {multiColors.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          const safeIdx = Math.min(selectedStopIdx, multiColors.length - 1);
                          const next = multiColors.filter((_, i) => i !== safeIdx);
                          setSelectedStopIdx(Math.max(0, safeIdx - 1));
                          onUpdateMultiColor?.({ multiColors: next });
                        }}
                        title="Remove selected color stop"
                        aria-label="Remove selected color stop"
                        className="h-6 w-6 rounded-md bg-black/[0.06] hover:bg-red-500/15 text-[#52525E] hover:text-[#DC2626] flex items-center justify-center transition"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {multiColors.map((hex, idx) => {
                    const active = idx === Math.min(selectedStopIdx, multiColors.length - 1);
                    return (
                      <button
                        key={`${hex}-${idx}`}
                        type="button"
                        onClick={() => setSelectedStopIdx(idx)}
                        aria-label={`Color stop ${idx + 1}: ${hex}`}
                        className={`w-7 h-7 rounded-lg border transition active:scale-95 ${
                          active
                            ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-white border-black/30'
                            : 'border-black/15 hover:border-black/40'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  {multiColors.length < 8 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...multiColors, color.toUpperCase()];
                        setSelectedStopIdx(next.length - 1);
                        onUpdateMultiColor?.({ multiColorEnabled: true, multiColors: next });
                      }}
                      title="Add current color"
                      aria-label="Add current color to multicolor palette"
                      className="w-7 h-7 rounded-lg border border-dashed border-black/25 hover:border-black/50 flex items-center justify-center text-[#52525E] hover:text-[#141418] transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : null}
          {pickerTab === 'mix' && modeProfile.showPaintMixer ? (
            <PaintMixingDish
              activeColor={color}
              isColorSaved={isAlreadySaved}
              onSaveSwatch={onAddSwatch}
              onSelectColor={(hex, allowAutoClose) => {
                setHsv(hexToHsv(hex));
                onChangeColor(hex);
                if (allowAutoClose && !keepOpen) {
                  onClose();
                }
              }}
            />
          ) : pickerTab === 'quick' ? (
            /* Quick Color Picker: Active Hue Ramp + Spectrum Grid + Neutrals + Skin/Earth */
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#52525E]">Active Hue</span>
                  <span className="text-[10px] font-mono tabular-nums text-[#646472]">
                    {Math.round(hsv.h)}°
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {CURRENT_HUE_TONE_STEPS.map((step) => {
                    const hex = hsvToHex({ h: hsv.h, s: step.s, v: step.v });
                    const isCurrent = hex.toUpperCase() === color.toUpperCase();
                    const info = describeColor(hex);
                    return (
                      <button
                        key={step.label}
                        type="button"
                        onClick={() => {
                          selectAndExit(hex, { h: hsv.h, s: step.s, v: step.v });
                        }}
                        title={`${step.label} · ${info.name} (${hex})`}
                        aria-label={`Select ${step.label} tone (${info.name})`}
                        className={`h-7 rounded-lg border flex items-center justify-center transition active:scale-90 ${
                          isCurrent
                            ? 'ring-2 ring-[#141418] ring-offset-1 ring-offset-white border-[#141418]'
                            : 'border-black/12 hover:border-black/35'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {isCurrent && (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#52525E]">Hues &amp; Tones</span>
                  <span className="text-[10px] text-[#646472]">Tint · Vivid · Muted · Deep</span>
                </div>
                <div className="rounded-xl overflow-hidden border border-black/10 bg-[#F3F4F6] p-1 space-y-1">
                  {QUICK_HUE_MATRIX.map((row, rowIdx) => (
                    <div key={QUICK_TONE_ROWS[rowIdx].label} className="grid grid-cols-10 gap-1">
                      {row.map((cell) => {
                        const isCurrent = cell.hex.toUpperCase() === color.toUpperCase();
                        const info = describeColor(cell.hex);
                        return (
                          <button
                            key={cell.hex}
                            type="button"
                            onClick={() => selectAndExit(cell.hex)}
                            title={`${cell.label} (${cell.hex})`}
                            aria-label={`Select ${cell.label}`}
                            className={`aspect-square rounded-[5px] flex items-center justify-center transition active:scale-90 ${
                              isCurrent
                                ? 'ring-2 ring-[#141418] ring-offset-1 ring-offset-[#F3F4F6] z-10'
                                : 'hover:scale-110 hover:z-10'
                            }`}
                            style={{ backgroundColor: cell.hex }}
                          >
                            {isCurrent && (
                              <Check
                                className="w-3 h-3"
                                style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#52525E]">Neutrals</span>
                  <span className="text-[10px] text-[#646472]">White to Ink</span>
                </div>
                <div className="grid grid-cols-10 gap-1">
                  {QUICK_NEUTRALS.map((cell) => {
                    const isCurrent = cell.hex.toUpperCase() === color.toUpperCase();
                    const info = describeColor(cell.hex);
                    return (
                      <button
                        key={cell.hex}
                        type="button"
                        onClick={() => selectAndExit(cell.hex)}
                        title={`${cell.label} (${cell.hex})`}
                        aria-label={`Select ${cell.label}`}
                        className={`aspect-square rounded-[6px] border flex items-center justify-center transition active:scale-90 ${
                          isCurrent
                            ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-white border-[#E85D3F]'
                            : 'border-black/15 hover:border-black/40'
                        }`}
                        style={{ backgroundColor: cell.hex }}
                      >
                        {isCurrent && (
                          <Check
                            className="w-3 h-3"
                            style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#52525E]">Skin &amp; Earth</span>
                  <span className="text-[10px] text-[#646472]">Warm naturals</span>
                </div>
                <div className="grid grid-cols-10 gap-1">
                  {QUICK_EARTH_SKIN.map((cell) => {
                    const isCurrent = cell.hex.toUpperCase() === color.toUpperCase();
                    const info = describeColor(cell.hex);
                    return (
                      <button
                        key={cell.hex}
                        type="button"
                        onClick={() => selectAndExit(cell.hex)}
                        title={`${cell.label} (${cell.hex})`}
                        aria-label={`Select ${cell.label}`}
                        className={`aspect-square rounded-[6px] border flex items-center justify-center transition active:scale-90 ${
                          isCurrent
                            ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-white border-[#E85D3F]'
                            : 'border-black/12 hover:border-black/40'
                        }`}
                        style={{ backgroundColor: cell.hex }}
                      >
                        {isCurrent && (
                          <Check
                            className="w-3 h-3"
                            style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : pickerTab === 'wheel' ? (
            /* Temperature-Oriented HSV Color Wheel + Live Color Harmonies */
            <div className="space-y-2">
              <div className="flex flex-col items-center">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#C2410C]">
                  <Flame className="w-3 h-3" />
                  <span>Warm</span>
                </div>

                <canvas
                  ref={canvasRef}
                  style={{ width: WHEEL_SIZE, height: WHEEL_SIZE, touchAction: 'none' }}
                  className="cursor-crosshair select-none"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    wheelActivePointersRef.current.add(e.pointerId);
                    // Only register a single finger/pen on the color wheel; ignore multi-touch
                    if (wheelActivePointersRef.current.size > 1) {
                      wheelPointerIdRef.current = null;
                      dragModeRef.current = 'none';
                      return;
                    }
                    wheelPointerIdRef.current = e.pointerId;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore capture errors
                    }
                    updateFromPointer(e.clientX, e.clientY, true);
                  }}
                  onPointerMove={(e) => {
                    if (
                      wheelActivePointersRef.current.size !== 1 ||
                      wheelPointerIdRef.current !== e.pointerId
                    ) {
                      return;
                    }
                    if (dragModeRef.current !== 'none') {
                      updateFromPointer(e.clientX, e.clientY, false);
                    }
                  }}
                  onPointerUp={(e) => {
                    wheelActivePointersRef.current.delete(e.pointerId);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore
                    }
                    if (wheelPointerIdRef.current !== e.pointerId) return;
                    wheelPointerIdRef.current = null;
                    const finishedMode = dragModeRef.current;
                    dragModeRef.current = 'none';
                    if (finishedMode === 'square' && !keepOpen) {
                      onClose();
                    }
                  }}
                  onPointerCancel={(e) => {
                    wheelActivePointersRef.current.delete(e.pointerId);
                    if (wheelPointerIdRef.current === e.pointerId) {
                      wheelPointerIdRef.current = null;
                      dragModeRef.current = 'none';
                    }
                  }}
                />

                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#0369A1]">
                  <Snowflake className="w-3 h-3" />
                  <span>Cool</span>
                </div>
              </div>

              {modeProfile.showColorHarmonies && (
                <>
                  {/* Compact Temperature Meter & Cool <-> Warm Shift Control */}
                  <div className="space-y-1.5 rounded-xl bg-[#F3F4F6] border border-black/10 px-2.5 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#52525E]">Temperature</span>
                      <span
                        className="font-mono tabular-nums font-medium"
                        style={{ color: tempInfo.indicatorHex }}
                      >
                        {tempInfo.label} · {tempInfo.kelvin}K
                      </span>
                    </div>

                    <div className="relative h-1.5 rounded-full bg-gradient-to-r from-[#3898E8] via-[#A1A1AE] to-[#F26B3A]">
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border border-[#141418] shadow"
                        style={{ left: `${tempMarkerPct}%` }}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-[#0369A1] shrink-0">Cool</span>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={Math.round(tempShift * 100)}
                        onChange={(e) => handleTemperatureShift(Number(e.target.value) / 100)}
                        onPointerUp={commitTemperatureShift}
                        onPointerCancel={commitTemperatureShift}
                        aria-label="Shift color temperature cooler or warmer"
                        className="flex-1 studio-slider h-5"
                      />
                      <span className="text-[10px] font-semibold text-[#C2410C] shrink-0">Warm</span>
                    </div>
                  </div>

                  {/* Live Color Harmonies */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 text-[11px] font-medium text-[#52525E]">
                        <Sparkles className="w-3 h-3 text-[#E85D3F]" />
                        <span>Harmonies</span>
                      </div>
                      <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F3F4F6] border border-black/10">
                        {(
                          [
                            { id: 'comp', label: 'Comp' },
                            { id: 'analog', label: 'Analog' },
                            { id: 'triad', label: 'Triad' },
                            { id: 'split', label: 'Split' },
                          ] as const
                        ).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setHarmonyRule(r.id)}
                            className={`px-1.5 h-6 rounded-md text-[10px] font-medium transition whitespace-nowrap ${
                              harmonyRule === r.id
                                ? 'bg-[#E85D3F] text-white'
                                : 'text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {harmonies.map((item) => {
                        const isCurrent = item.hex.toUpperCase() === color.toUpperCase();
                        const info = describeColor(item.hex);
                        return (
                          <button
                            key={`${item.label}-${item.hex}`}
                            type="button"
                            onClick={() => selectAndExit(item.hex)}
                            title={`${item.label} · ${info.name} (${item.hex})`}
                            aria-label={`Select ${item.label} harmony color ${info.name}`}
                            className={`h-8 rounded-lg border flex items-center justify-center transition active:scale-90 ${
                              isCurrent
                                ? 'ring-2 ring-[#141418] ring-offset-1 ring-offset-white border-[#141418]'
                                : 'border-black/15 hover:border-black/40'
                            }`}
                            style={{ backgroundColor: item.hex }}
                          >
                            {isCurrent && (
                              <Check
                                className="w-3.5 h-3.5"
                                style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Saved Tab: [Hex Input] + Recent Colors + Saved Swatches / Named Color Cards (Zero-Scroll) */
            <div className="space-y-3">
              {/* Hex input + Save Swatch button */}
              <div className="w-full flex items-center gap-2">
                {modeProfile.showHexInput ? (
                  <div className="flex-1 flex items-center gap-2 rounded-xl bg-[#F3F4F6] border border-black/10 px-3 h-9">
                    <span
                      className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <input
                      type="text"
                      value={hexDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setHexDraft(val);
                        const normalized = normalizeHexInput(val);
                        if (normalized) onChangeColor(normalized);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const normalized = normalizeHexInput(hexDraft);
                          if (normalized) {
                            selectAndExit(normalized);
                          } else {
                            onClose();
                          }
                        }
                      }}
                      onBlur={() => setHexDraft(color.toUpperCase())}
                      maxLength={7}
                      aria-label="Hex color code"
                      className="w-full bg-transparent text-xs font-mono uppercase tracking-wider text-[#141418] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="flex-1 flex items-center gap-2 rounded-xl bg-[#F3F4F6] border border-black/10 px-3 h-9 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-xs font-medium text-[#141418] truncate">
                      {colorDesc.name}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onAddSwatch(color)}
                  disabled={isAlreadySaved}
                  className="h-9 px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.11] active:scale-95 disabled:opacity-45 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  {isAlreadySaved ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#E85D3F]" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Save
                    </>
                  )}
                </button>
              </div>

              {/* Recent Colors Strip */}
              {recentColors.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-medium text-[#52525E]">Recent</span>
                    <span className="text-[10px] text-[#646472]">Tap to reuse</span>
                  </div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {recentColors.slice(0, 8).map((rc) => {
                      const isCurrent = rc.toUpperCase() === color.toUpperCase();
                      const info = describeColor(rc);
                      return (
                        <button
                          key={rc}
                          type="button"
                          onClick={() => selectAndExit(rc)}
                          title={`${info.name} (${rc.toUpperCase()})`}
                          aria-label={`Select recent color ${info.name}`}
                          className={`w-full aspect-square rounded-lg border transition active:scale-90 ${
                            isCurrent
                              ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-white border-black/30'
                              : 'border-black/15 hover:border-black/40'
                          }`}
                          style={{ backgroundColor: rc }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Saved Swatches / Accessible Color Cards */}
              <div className="pt-2 border-t border-black/10">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[#52525E]">
                    {colorCardsView ? 'Color Cards' : 'Swatches'} · {swatches.length}
                  </span>
                  <div className="flex items-center gap-1">
                    {totalSwatchPages > 1 && (
                      <div className="flex items-center gap-0.5 mr-1">
                        <button
                          type="button"
                          onClick={() => setSwatchPage((p) => Math.max(0, p - 1))}
                          disabled={swatchPage === 0}
                          aria-label="Previous swatches page"
                          className="w-7 h-7 rounded-lg bg-black/[0.04] hover:bg-black/[0.1] disabled:opacity-30 text-[#52525E] flex items-center justify-center transition"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[10px] font-mono tabular-nums text-[#52525E] px-1">
                          {swatchPage + 1}/{totalSwatchPages}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSwatchPage((p) => Math.min(totalSwatchPages - 1, p + 1))}
                          disabled={swatchPage >= totalSwatchPages - 1}
                          aria-label="Next swatches page"
                          className="w-7 h-7 rounded-lg bg-black/[0.04] hover:bg-black/[0.1] disabled:opacity-30 text-[#52525E] flex items-center justify-center transition"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onToggleColorCardsView}
                      aria-pressed={colorCardsView}
                      title={
                        colorCardsView
                          ? 'Switch to Compact Swatch Grid'
                          : 'Switch to Accessible Named Color Cards'
                      }
                      className={`min-h-[30px] px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition whitespace-nowrap ${
                        colorCardsView
                          ? 'bg-[#E85D3F]/14 text-[#141418] border border-[#E85D3F]/50'
                          : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                      }`}
                    >
                      {colorCardsView ? (
                        <>
                          <LayoutGrid className="w-3.5 h-3.5" />
                          <span>Grid</span>
                        </>
                      ) : (
                        <>
                          <LayoutList className="w-3.5 h-3.5" />
                          <span>Cards</span>
                        </>
                      )}
                    </button>
                    {swatches.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditingSwatches((v) => !v)}
                        className="min-h-[30px] text-xs font-medium text-[#52525E] hover:text-[#141418] px-2 rounded-lg transition"
                      >
                        {editingSwatches ? 'Done' : 'Edit'}
                      </button>
                    )}
                  </div>
                </div>

                {colorCardsView ? (
                  /* Accessible Named Color Cards in 2-Column Zero-Scroll Grid */
                  <div className="grid grid-cols-2 gap-1.5">
                    {visibleSwatches.map((swatch) => {
                      const isSelected = swatch.toUpperCase() === color.toUpperCase();
                      const info = describeColor(swatch);
                      return (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => {
                            if (editingSwatches) {
                              onRemoveSwatch(swatch);
                            } else {
                              selectAndExit(swatch);
                            }
                          }}
                          aria-label={
                            editingSwatches
                              ? `Remove ${info.name} (${swatch})`
                              : `Select ${info.name}, ${info.toneSummary}`
                          }
                          className={`min-h-[44px] px-2 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 text-left transition active:scale-[0.98] ${
                            isSelected && !editingSwatches
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65'
                              : 'bg-[#F3F4F6] hover:bg-[#ECEEF2] border-black/10'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-6 h-6 rounded-md border border-black/15 shrink-0 flex items-center justify-center"
                              style={{
                                backgroundColor: swatch,
                                color: info.isLight ? '#141418' : '#FFFFFF',
                              }}
                            >
                              {isSelected && !editingSwatches ? (
                                <Check className="w-3 h-3" />
                              ) : null}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-[#141418] truncate">
                                {info.name}
                              </div>
                              <div className="text-[9.5px] text-[#52525E] truncate">
                                {swatch.toUpperCase()}
                              </div>
                            </div>
                          </div>
                          {editingSwatches && (
                            <Trash2 className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-6 gap-1.5">
                    {visibleSwatches.map((swatch) => {
                      const isSelected = swatch.toUpperCase() === color.toUpperCase();
                      const info = describeColor(swatch);
                      return (
                        <div key={swatch} className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              if (editingSwatches) {
                                onRemoveSwatch(swatch);
                              } else {
                                selectAndExit(swatch);
                              }
                            }}
                            title={`${info.name} (${swatch.toUpperCase()})`}
                            aria-label={
                              editingSwatches
                                ? `Remove ${info.name} (${swatch})`
                                : `Select ${info.name} (${swatch})`
                            }
                            className={`w-full aspect-square min-h-[40px] rounded-xl border transition active:scale-95 ${
                              isSelected && !editingSwatches
                                ? 'ring-2 ring-[#E85D3F] ring-offset-2 ring-offset-white border-black/30'
                                : 'border-black/15 hover:border-black/40'
                            }`}
                            style={{ backgroundColor: swatch }}
                          />
                          {editingSwatches && (
                            <span className="pointer-events-none absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-black/20 shadow-sm flex items-center justify-center text-[#E85D3F]">
                              <Trash2 className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      );
                    })}

                    {!editingSwatches && (
                      <button
                        type="button"
                        onClick={() => onAddSwatch(color)}
                        aria-label="Save current color to swatches"
                        title="Save current color"
                        className="w-full aspect-square min-h-[40px] rounded-xl border border-dashed border-black/25 hover:border-black/50 flex items-center justify-center text-[#52525E] hover:text-[#141418] active:scale-95 transition"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Curated Studio Palettes — neatly inside scroll area so Wheel/Tones stay immediately visible */}
          {pickerTab !== 'rainbow' && pickerTab !== 'mix' && (
            <div className="mt-3 pt-2.5 border-t border-black/10">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar mb-1.5">
                {CURATED_PALETTES.map((pal) => {
                  const isActive = pal.id === activeCuratedPalette.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => {
                        setActivePaletteId(pal.id);
                        try {
                          localStorage.setItem(CURATED_PALETTE_KEY, pal.id);
                        } catch {
                          // Ignore storage errors
                        }
                      }}
                      aria-pressed={isActive}
                      className={`px-2 h-6 rounded-md text-[10px] font-medium shrink-0 transition whitespace-nowrap ${
                        isActive
                          ? 'bg-[#E85D3F] text-white'
                          : 'text-[#52525E] hover:bg-black/[0.06] hover:text-[#141418]'
                      }`}
                    >
                      {pal.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {activeCuratedPalette.colors.map((swatch) => {
                  const isCurrent = swatch.hex.toUpperCase() === color.toUpperCase();
                  const info = describeColor(swatch.hex);
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => selectAndExit(swatch.hex)}
                      title={`${activeCuratedPalette.label} · ${swatch.name} (${swatch.hex})`}
                      aria-label={`Select ${swatch.name} from ${activeCuratedPalette.label} palette`}
                      className={`h-7 rounded-lg border flex items-center justify-center transition active:scale-90 ${
                        isCurrent
                          ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-white border-black/25'
                          : 'border-black/15 hover:border-black/40'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {isCurrent && (
                        <Check
                          className="w-3.5 h-3.5"
                          style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
