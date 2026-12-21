import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Camera, Check, Grid2X2, ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react';
import { makeSeamlessTileCanvas } from '../utils/proceduralTextures';
import { saveUserTexture } from '../utils/userBrushStore';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface TipGrainCreatorModalProps {
  open: boolean;
  initialMode: 'tip' | 'grain';
  onClose: () => void;
  onSaveTip: (name: string, dataUrl: string) => void;
  onSaveGrain: (name: string, dataUrl: string) => void;
  onShowToast?: (message: string) => void;
}

const PROCESS_SIZE = 256;

const CreatorSlider: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-[12px]">
      <span className="text-[#141418] font-medium">{label}</span>
      <span className="text-[#52525E] font-mono tabular-nums text-[11px]">{valueLabel}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 rounded-full bg-black/15 accent-[#E85D3F] cursor-pointer"
    />
  </div>
);

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Convert an uploaded photo/scan into a clean grayscale alpha mask with
 * auto-inversion, black/white point leveling, contrast, edge feathering, and
 * optional half-offset seamless cross-fade tiling for paper grains.
 */
function processPhotoCanvas(
  sourceImg: HTMLImageElement,
  opts: {
    mode: 'tip' | 'grain';
    autoInvert: boolean;
    blackPoint: number;
    whitePoint: number;
    contrast: number;
    edgeFeather: number;
    makeSeamless: boolean;
  }
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = PROCESS_SIZE;
  out.height = PROCESS_SIZE;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  // Center-crop square cover draw so tips & tiles preserve crisp proportions
  const sw = sourceImg.naturalWidth;
  const sh = sourceImg.naturalHeight;
  const side = Math.min(sw, sh);
  const sx = Math.floor((sw - side) * 0.5);
  const sy = Math.floor((sh - side) * 0.5);
  ctx.clearRect(0, 0, PROCESS_SIZE, PROCESS_SIZE);
  ctx.drawImage(sourceImg, sx, sy, side, side, 0, 0, PROCESS_SIZE, PROCESS_SIZE);

  const imgData = ctx.getImageData(0, 0, PROCESS_SIZE, PROCESS_SIZE);
  const d = imgData.data;
  const bp = Math.min(opts.blackPoint, opts.whitePoint - 1);
  const wp = Math.max(opts.whitePoint, bp + 1);
  const span = wp - bp;
  const half = PROCESS_SIZE * 0.5;
  const featherPx = Math.max(0, opts.edgeFeather);

  for (let y = 0; y < PROCESS_SIZE; y++) {
    for (let x = 0; x < PROCESS_SIZE; x++) {
      const idx = (y * PROCESS_SIZE + x) * 4;
      const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
      // Level black/white points
      let t = (lum - bp) / span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      // Auto-invert dark marks on white paper into white-on-black alpha
      if (opts.autoInvert) t = 1 - t;
      // Contrast curve centered at 0.5
      t = (t - 0.5) * opts.contrast + 0.5;
      t = t < 0 ? 0 : t > 1 ? 1 : t;

      // Soft circular/edge feather to remove hard photo borders on tips
      if (featherPx > 0.5 && opts.mode === 'tip') {
        const dx = x - half;
        const dy = y - half;
        const dist = Math.hypot(dx, dy);
        const outerR = half - 2;
        const innerR = Math.max(4, outerR - featherPx * 2.2);
        if (dist > innerR) {
          const edgeFactor = 1 - Math.min(1, (dist - innerR) / Math.max(1, outerR - innerR));
          t *= edgeFactor * edgeFactor;
        }
      } else if (featherPx > 0.5 && opts.mode === 'grain') {
        const edgeDist = Math.min(x, y, PROCESS_SIZE - 1 - x, PROCESS_SIZE - 1 - y);
        if (edgeDist < featherPx) {
          const ef = edgeDist / Math.max(1, featherPx);
          t *= ef;
        }
      }

      const v = clampByte(t * 255);
      // White RGB with alpha mask so brushEngine tints tips cleanly & grains use destination-out
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = v;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  if (opts.mode === 'grain' && opts.makeSeamless) {
    return makeSeamlessTileCanvas(out, 0.3);
  }
  return out;
}

export const TipGrainCreatorModal: React.FC<TipGrainCreatorModalProps> = ({
  open,
  initialMode,
  onClose,
  onSaveTip,
  onSaveGrain,
  onShowToast,
}) => {
  const [mode, setMode] = useState<'tip' | 'grain'>(initialMode);
  const [name, setName] = useState('');
  const [autoInvert, setAutoInvert] = useState(true);
  const [blackPoint, setBlackPoint] = useState(24);
  const [whitePoint, setWhitePoint] = useState(228);
  const [contrast, setContrast] = useState(1.25);
  const [edgeFeather, setEdgeFeather] = useState(14);
  const [makeSeamless, setMakeSeamless] = useState(true);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setName(initialMode === 'grain' ? 'My Paper Grain' : 'My Photo Tip');
    setAutoInvert(true);
    setBlackPoint(24);
    setWhitePoint(228);
    setContrast(1.25);
    setEdgeFeather(initialMode === 'grain' ? 0 : 14);
    setMakeSeamless(true);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const redrawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#111115';
    ctx.fillRect(0, 0, w, h);

    if (!loadedImage) {
      processedCanvasRef.current = null;
      return;
    }

    const processed = processPhotoCanvas(loadedImage, {
      mode,
      autoInvert,
      blackPoint,
      whitePoint,
      contrast,
      edgeFeather,
      makeSeamless,
    });
    processedCanvasRef.current = processed;

    if (mode === 'grain') {
      // 2x2 tiled preview to inspect seam continuity
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      ctx.drawImage(processed, 0, 0, halfW, halfH);
      ctx.drawImage(processed, halfW, 0, halfW, halfH);
      ctx.drawImage(processed, 0, halfH, halfW, halfH);
      ctx.drawImage(processed, halfW, halfH, halfW, halfH);
      ctx.strokeStyle = 'rgba(232,93,63,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(halfW, 0);
      ctx.lineTo(halfW, h);
      ctx.moveTo(0, halfH);
      ctx.lineTo(w, halfH);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.drawImage(processed, 16, 16, w - 32, h - 32);
    }
  }, [loadedImage, mode, autoInvert, blackPoint, whitePoint, contrast, edgeFeather, makeSeamless]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(redrawPreview);
    return () => cancelAnimationFrame(id);
  }, [open, redrawPreview]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      setLoadedImage(img);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      if (base) setName(base.slice(0, 32));
    } catch {
      onShowToast?.('Could not read that image');
    }
  };

  const handleReset = () => {
    setAutoInvert(true);
    setBlackPoint(24);
    setWhitePoint(228);
    setContrast(1.25);
    setEdgeFeather(mode === 'grain' ? 0 : 14);
    setMakeSeamless(true);
  };

  const handleSave = async () => {
    const processed = processedCanvasRef.current;
    if (!processed || saving) return;
    setSaving(true);
    try {
      const cleanName =
        name.trim().slice(0, 36) || (mode === 'grain' ? 'Custom Paper Grain' : 'Custom Photo Tip');
      const dataUrl = processed.toDataURL('image/png');
      await saveUserTexture({
        id: `tex-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        kind: mode,
        dataUrl,
        seamless: mode === 'grain' ? makeSeamless : false,
        createdAt: Date.now(),
      });
      if (mode === 'grain') {
        onSaveGrain(cleanName, dataUrl);
      } else {
        onSaveTip(cleanName, dataUrl);
      }
      onClose();
    } catch {
      onShowToast?.('Failed to save texture');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Make Tip or Grain from Image"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[88dvh] rounded-2xl bg-white border border-black/12 shadow-2xl text-[#141418] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">Make Tip / Grain from Image</div>
              <div className="text-[11px] text-[#52525E] truncate">
                Turn a photo of real ink, pencil, or paper into an original brush mask
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close creator"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_280px] overflow-y-auto">
          {/* Preview Column */}
          <div className="p-4 flex flex-col gap-3 border-b md:border-b-0 md:border-r border-black/10">
            <div className="grid grid-cols-2 gap-1.5 bg-[#F3F4F6] p-1 rounded-xl border border-black/8">
              <button
                type="button"
                onClick={() => {
                  setMode('tip');
                  setEdgeFeather(14);
                }}
                className={`min-h-[34px] rounded-lg text-[12px] font-semibold transition ${
                  mode === 'tip'
                    ? 'bg-white text-[#141418] shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Brush Tip
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('grain');
                  setEdgeFeather(0);
                }}
                className={`min-h-[34px] rounded-lg text-[12px] font-semibold transition ${
                  mode === 'grain'
                    ? 'bg-white text-[#141418] shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Paper Grain
              </button>
            </div>

            <div className="relative aspect-square max-h-[310px] w-full mx-auto rounded-xl overflow-hidden border border-black/15 bg-[#111115] flex items-center justify-center">
              <canvas
                ref={previewCanvasRef}
                width={320}
                height={320}
                className="w-full h-full object-contain block"
              />
              {!loadedImage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center text-[#C5C5D2]">
                  <Camera className="w-8 h-8 opacity-75" />
                  <div className="text-[12.5px] font-medium text-white">
                    Upload or photograph a mark on white paper
                  </div>
                  <div className="text-[11px] text-[#9A9AA8]">
                    Dark marks auto-invert into crisp white-on-black alpha masks
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1 min-h-[38px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[12px] font-semibold flex items-center gap-1.5 transition"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Choose Image</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] text-[#52525E]">
                {mode === 'grain'
                  ? '2×2 tiled preview — check seam smoothness'
                  : 'Alpha mask preview (white = opaque ink)'}
              </div>
              {loadedImage && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[32px] px-2.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[11px] font-semibold text-[#141418] flex items-center gap-1 transition"
                >
                  <ImagePlus className="w-3 h-3" />
                  <span>Replace</span>
                </button>
              )}
            </div>
          </div>

          {/* Sliders Column */}
          <div className="p-4 space-y-4 flex flex-col">
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-[#141418] block">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'grain' ? 'Cold-Press Scan' : 'Ink Blot Tip'}
                className="w-full h-9 px-3 rounded-xl bg-[#F3F4F6] border border-black/12 text-[12px] text-[#141418] focus:outline-none focus:border-[#E85D3F]"
              />
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoInvert}
              onClick={() => setAutoInvert((v) => !v)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#ECEEF2] border border-black/10 flex items-center justify-between text-[12px] transition"
            >
              <span className="font-medium text-[#141418]">Auto-Invert Dark-on-White</span>
              <span
                className={`text-[11px] font-semibold ${
                  autoInvert ? 'text-[#E85D3F]' : 'text-[#646472]'
                }`}
              >
                {autoInvert ? 'On' : 'Off'}
              </span>
            </button>

            <CreatorSlider
              label="Black Point"
              valueLabel={`${blackPoint}`}
              min={0}
              max={240}
              step={1}
              value={blackPoint}
              onChange={(v) => setBlackPoint(Math.min(v, whitePoint - 10))}
            />
            <CreatorSlider
              label="White Point"
              valueLabel={`${whitePoint}`}
              min={15}
              max={255}
              step={1}
              value={whitePoint}
              onChange={(v) => setWhitePoint(Math.max(v, blackPoint + 10))}
            />
            <CreatorSlider
              label="Contrast"
              valueLabel={`${contrast.toFixed(2)}×`}
              min={0.3}
              max={3}
              step={0.05}
              value={contrast}
              onChange={setContrast}
            />
            <CreatorSlider
              label="Edge Feather"
              valueLabel={`${edgeFeather} px`}
              min={0}
              max={40}
              step={1}
              value={edgeFeather}
              onChange={setEdgeFeather}
            />

            {mode === 'grain' && (
              <button
                type="button"
                role="switch"
                aria-checked={makeSeamless}
                onClick={() => setMakeSeamless((v) => !v)}
                className={`w-full min-h-[42px] px-3 rounded-xl border flex items-center justify-between text-[12px] transition ${
                  makeSeamless
                    ? 'bg-[#E85D3F]/10 border-[#E85D3F]/60 text-[#141418]'
                    : 'bg-[#F3F4F6] border-black/10 text-[#52525E]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-semibold">
                  <Grid2X2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                  Make Seamless Tile
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    makeSeamless ? 'text-[#E85D3F]' : 'text-[#646472]'
                  }`}
                >
                  {makeSeamless ? 'On' : 'Off'}
                </span>
              </button>
            )}

            <div className="mt-auto pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[38px] px-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[12px] font-medium text-[#52525E] flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                disabled={!loadedImage || saving}
                onClick={handleSave}
                className="min-h-[38px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-45 text-white text-[12px] font-semibold flex items-center gap-1.5 transition"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{mode === 'grain' ? 'Apply Grain' : 'Apply Tip'}</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
