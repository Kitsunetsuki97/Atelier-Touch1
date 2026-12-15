import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  ArrowLeftRight,
  Check,
  Disc,
  Flame,
  Grid3X3,
  LayoutGrid,
  LayoutList,
  Pin,
  Plus,
  Snowflake,
  Trash2,
  Volume2,
} from 'lucide-react';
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

interface ColorPickerPopoverProps {
  open: boolean;
  onClose: () => void;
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
}

const WHEEL_SIZE = 196;
const CENTER = WHEEL_SIZE / 2;
const TEMP_ARC_R = WHEEL_SIZE / 2 - 4;
const OUTER_R = WHEEL_SIZE / 2 - 12;
const RING_THICKNESS = 20;
const INNER_R = OUTER_R - RING_THICKNESS;
// Inscribed square half-size inside the hue ring with comfortable breathing room
const SQ_HALF = Math.floor((INNER_R - 8) * Math.SQRT1_2);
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

type PickerTab = 'quick' | 'wheel';
const PICKER_TAB_KEY = 'atelier_color_picker_tab_v1';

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

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  open,
  onClose,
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
}) => {
  const [pickerTab, setPickerTab] = useState<PickerTab>(() => {
    try {
      const saved = localStorage.getItem(PICKER_TAB_KEY);
      if (saved === 'wheel' || saved === 'quick') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'quick';
  });
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(color));
  const [hexDraft, setHexDraft] = useState<string>(color);
  const [editingSwatches, setEditingSwatches] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);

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

    // Warm hemisphere arc (top: -158° to -22°)
    const warmGrad = ctx.createLinearGradient(CENTER - TEMP_ARC_R, 0, CENTER + TEMP_ARC_R, 0);
    warmGrad.addColorStop(0, 'rgba(232, 93, 63, 0.25)');
    warmGrad.addColorStop(0.5, 'rgba(245, 134, 62, 0.92)');
    warmGrad.addColorStop(1, 'rgba(242, 198, 72, 0.25)');
    ctx.strokeStyle = warmGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, TEMP_ARC_R, (-158 * Math.PI) / 180, (-22 * Math.PI) / 180);
    ctx.stroke();

    // Cool hemisphere arc (bottom: 22° to 158°)
    const coolGrad = ctx.createLinearGradient(CENTER - TEMP_ARC_R, 0, CENTER + TEMP_ARC_R, 0);
    coolGrad.addColorStop(0, 'rgba(130, 96, 224, 0.25)');
    coolGrad.addColorStop(0.5, 'rgba(56, 152, 232, 0.92)');
    coolGrad.addColorStop(1, 'rgba(56, 198, 178, 0.25)');
    ctx.strokeStyle = coolGrad;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, TEMP_ARC_R, (22 * Math.PI) / 180, (158 * Math.PI) / 180);
    ctx.stroke();

    // Subtle neutral horizon tick marks on left and right equator (0° and 180°)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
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

    // Subtle internal ambient wash inside the ring reflecting current color temperature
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

    // Draw cached temperature-oriented hue ring
    const ring = ensureRingCache();
    ctx.drawImage(ring, 0, 0, canvas.width, canvas.height);

    ctx.scale(dpr, dpr);

    // Draw SV square for current hue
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

    // Subtle border around SV square tinted gently by temperature
    ctx.strokeStyle =
      tempInfo.label === 'Warm'
        ? 'rgba(245, 140, 72, 0.35)'
        : tempInfo.label === 'Cool'
        ? 'rgba(84, 168, 240, 0.35)'
        : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(SQ_LEFT + 0.5, SQ_TOP + 0.5, SQ_SIZE - 1, SQ_SIZE - 1, 6);
    ctx.stroke();

    // Hue ring handle
    const rad = hueToCanvasAngleRad(hsv.h);
    const ringMidR = (OUTER_R + INNER_R) / 2;
    const hx = CENTER + Math.cos(rad) * ringMidR;
    const hy = CENTER + Math.sin(rad) * ringMidR;

    ctx.beginPath();
    ctx.arc(hx, hy, 10, 0, Math.PI * 2);
    ctx.fillStyle = pureHueHex;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.stroke();

    // SV square handle
    const sx = SQ_LEFT + hsv.s * SQ_SIZE;
    const sy = SQ_TOP + (1 - hsv.v) * SQ_SIZE;
    ctx.beginPath();
    ctx.arc(sx, sy, 9, 0, Math.PI * 2);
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

  const isAlreadySaved = swatches.some((s) => s.toUpperCase() === color.toUpperCase());
  const colorDesc = describeColor(color);
  // Position of the live temperature marker along the Cool (-1) -> Warm (+1) meter
  const tempMarkerPct = clamp(((tempInfo.score + 1) / 2) * 100, 4, 96);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center pb-2.5 px-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        role="dialog"
        aria-label="Color Picker"
        className="w-full max-w-[348px] sm:w-[296px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col max-h-[56dvh] sm:max-h-[64dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Compact handle on mobile */}
        <div className="sm:hidden pt-1.5 pb-0.5 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header with Color Naming, Pin toggle & Instant Done/Close */}
        <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-center rounded-lg overflow-hidden border border-white/15 h-7">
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
                className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/12 text-[#9898A6] hover:text-[#F4F4F6] flex items-center justify-center transition active:scale-90"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="min-w-0">
              <h2 className="text-[11.5px] font-semibold tracking-tight text-[#F4F4F6] truncate">
                {colorDesc.name}
              </h2>
              <p className="text-[9.5px] text-[#9898A6] truncate">{colorDesc.toneSummary}</p>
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
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setKeepOpen((v) => !v)}
              aria-pressed={keepOpen}
              aria-label={keepOpen ? 'Unpin color picker (auto-close on pick)' : 'Pin color picker open'}
              title={keepOpen ? 'Pinned open — tap to auto-close on color pick' : 'Pin open to pick multiple colors'}
              className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition ${
                keepOpen
                  ? 'bg-[#E85D3F]/22 text-[#E85D3F] border border-[#E85D3F]/45'
                  : 'text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Done picking color"
              className="min-h-[34px] px-2.5 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher: Quick Palette (Set Hues & Tones) vs Wheel */}
        <div className="px-3 pt-2 pb-1.5 border-b border-white/8 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-white/[0.04] border border-white/8">
            <button
              type="button"
              onClick={() => selectPickerTab('quick')}
              aria-pressed={pickerTab === 'quick'}
              className={`min-h-[32px] rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                pickerTab === 'quick'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Quick Tones</span>
            </button>
            <button
              type="button"
              onClick={() => selectPickerTab('wheel')}
              aria-pressed={pickerTab === 'wheel'}
              className={`min-h-[32px] rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                pickerTab === 'wheel'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Color Wheel</span>
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-3 py-2.5 space-y-2.5" style={{ touchAction: 'pan-y' }}>
          {pickerTab === 'quick' ? (
            /* Quick Color Picker: Curated Set Hues & Tones Matrix + Neutrals + Earth/Skin + Live Hue Ramp */
            <div className="space-y-3">
              {/* Live Tones of Active Hue */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-[#9898A6]">
                    Tones of Active Hue
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#70707E]">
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
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-[#1C1C21] border-white'
                            : 'border-white/12 hover:border-white/45'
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

              {/* Set Hues × Tones Spectrum Grid */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#9898A6]">
                    Hues &amp; Tones
                  </span>
                  <span className="text-[10px] text-[#70707E]">Tint · Vivid · Muted · Deep</span>
                </div>
                <div className="rounded-xl overflow-hidden border border-white/10 bg-[#141418] p-1 space-y-1">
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
                                ? 'ring-2 ring-white ring-offset-1 ring-offset-[#141418] z-10'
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

              {/* Neutrals & Grays */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#9898A6]">Neutrals</span>
                  <span className="text-[10px] text-[#70707E]">White to Ink</span>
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
                            ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-[#1C1C21] border-white'
                            : 'border-white/15 hover:border-white/45'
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

              {/* Earth & Skin Tones */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-medium text-[#9898A6]">Skin &amp; Earth</span>
                  <span className="text-[10px] text-[#70707E]">Warm naturals</span>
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
                            ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-[#1C1C21] border-white'
                            : 'border-white/12 hover:border-white/45'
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
          ) : (
            /* Temperature-Oriented HSV Color Wheel */
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#F29A52] mb-0.5">
                <Flame className="w-3 h-3" />
                <span>Warm</span>
              </div>

              <canvas
                ref={canvasRef}
                style={{ width: WHEEL_SIZE, height: WHEEL_SIZE, touchAction: 'none' }}
                className="cursor-crosshair select-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateFromPointer(e.clientX, e.clientY, true);
                }}
                onPointerMove={(e) => {
                  if (dragModeRef.current !== 'none') {
                    updateFromPointer(e.clientX, e.clientY, false);
                  }
                }}
                onPointerUp={() => {
                  const finishedMode = dragModeRef.current;
                  dragModeRef.current = 'none';
                  if (finishedMode === 'square' && !keepOpen) {
                    onClose();
                  }
                }}
                onPointerCancel={() => {
                  dragModeRef.current = 'none';
                }}
              />

              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5BAEEB] mt-0.5">
                <Snowflake className="w-3 h-3" />
                <span>Cool</span>
              </div>

              {/* Live Temperature Meter & Interactive Cool <-> Warm Shift Control */}
              <div className="mt-3 w-full space-y-2 rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9898A6]">Temperature</span>
                  <span
                    className="font-mono tabular-nums font-medium"
                    style={{ color: tempInfo.indicatorHex }}
                  >
                    {tempInfo.label} · {tempInfo.kelvin}K
                  </span>
                </div>

                {/* Current temperature spectrum position bar */}
                <div className="relative h-1.5 rounded-full bg-gradient-to-r from-[#3898E8] via-[#A1A1AE] to-[#F26B3A]">
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white border border-[#121215] shadow"
                    style={{ left: `${tempMarkerPct}%` }}
                  />
                </div>

                {/* Interactive Warm / Cool nudge slider */}
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[10px] font-medium text-[#5BAEEB] shrink-0">Cooler</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={Math.round(tempShift * 100)}
                    onChange={(e) => handleTemperatureShift(Number(e.target.value) / 100)}
                    onPointerUp={commitTemperatureShift}
                    onPointerCancel={commitTemperatureShift}
                    aria-label="Shift color temperature cooler or warmer"
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="text-[10px] font-medium text-[#F29A52] shrink-0">Warmer</span>
                </div>
              </div>
            </div>
          )}

          {/* Hex input + Save Swatch button */}
          <div className="w-full flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/[0.05] border border-white/10 px-3 h-9">
                <span
                  className="w-4 h-4 rounded-full border border-white/25 shrink-0"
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
                  className="w-full bg-transparent text-xs font-mono uppercase tracking-wider text-[#F4F4F6] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => onAddSwatch(color)}
                disabled={isAlreadySaved}
                className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 active:scale-95 disabled:opacity-45 text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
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
            <div className="pt-2 border-t border-white/8">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-[#9898A6]">Recent</span>
                <span className="text-[10px] text-[#70707E]">Auto-saved picks</span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {recentColors.map((rc) => {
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
                          ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-[#1C1C21] border-white/50'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                      style={{ backgroundColor: rc }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Saved Custom Color Swatches / Procreate Accessible Color Cards */}
          <div className="pt-2 border-t border-white/8">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-medium text-[#9898A6]">
                {colorCardsView ? 'Color Cards' : 'Saved Swatches'} · {swatches.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleColorCardsView}
                  aria-pressed={colorCardsView}
                  title={
                    colorCardsView
                      ? 'Switch to Compact Swatch Grid'
                      : 'Switch to Accessible Named Color Cards'
                  }
                  className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition whitespace-nowrap ${
                    colorCardsView
                      ? 'bg-[#E85D3F]/22 text-[#F4F4F6] border border-[#E85D3F]/50'
                      : 'text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/8'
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
                    className="min-h-[32px] text-xs font-medium text-[#9898A6] hover:text-[#F4F4F6] px-2 rounded-lg transition"
                  >
                    {editingSwatches ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
            </div>

            {colorCardsView ? (
              /* Procreate Accessible Color Cards: Named Swatch Cards for Color-Blind & Low-Vision Artists */
              <div className="space-y-1.5">
                {swatches.map((swatch) => {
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
                      className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2.5 text-left transition active:scale-[0.99] ${
                        isSelected && !editingSwatches
                          ? 'bg-[#E85D3F]/16 border-[#E85D3F]/70'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg border border-white/25 shrink-0 flex items-center justify-center text-[10px] font-bold"
                          style={{
                            backgroundColor: swatch,
                            color: info.isLight ? '#141418' : '#FFFFFF',
                          }}
                        >
                          {isSelected && !editingSwatches ? <Check className="w-3.5 h-3.5" /> : null}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                            {info.name}
                          </div>
                          <div className="text-[10px] text-[#9898A6] truncate">
                            {info.toneSummary}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono tabular-nums text-[#9898A6]">
                          {swatch.toUpperCase()}
                        </span>
                        {editingSwatches && <Trash2 className="w-3.5 h-3.5 text-[#E85D3F]" />}
                      </div>
                    </button>
                  );
                })}

                {!editingSwatches && (
                  <button
                    type="button"
                    onClick={() => onAddSwatch(color)}
                    aria-label={`Save ${colorDesc.name} to Color Cards`}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-dashed border-white/25 hover:border-white/50 flex items-center justify-center gap-1.5 text-xs font-medium text-[#9898A6] hover:text-[#F4F4F6] active:scale-[0.99] transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Save {colorDesc.name} Card</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-6 gap-1.5">
                {swatches.map((swatch) => {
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
                        className={`w-full aspect-square min-h-[42px] rounded-xl border transition active:scale-95 ${
                          isSelected && !editingSwatches
                            ? 'ring-2 ring-[#E85D3F] ring-offset-2 ring-offset-[#1C1C21] border-white/40'
                            : 'border-white/15 hover:border-white/35'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                      {editingSwatches && (
                        <span className="pointer-events-none absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#121215] border border-white/25 flex items-center justify-center text-[#E85D3F]">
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
                    className="w-full aspect-square min-h-[42px] rounded-xl border border-dashed border-white/25 hover:border-white/50 flex items-center justify-center text-[#9898A6] hover:text-[#F4F4F6] active:scale-95 transition"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
