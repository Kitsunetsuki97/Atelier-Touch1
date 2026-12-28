import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Blend, Check, Paintbrush, Pipette, Plus, RotateCcw } from 'lucide-react';
import { clamp, hexToRgb, RGB, rgbToHex } from '../utils/color';
import { describeColor } from '../utils/colorNames';
import { mixKubelkaMunkRgb } from '../utils/kubelkaMunk';

interface PaintMixingDishProps {
  activeColor: string;
  isColorSaved: boolean;
  onSaveSwatch: (hex: string) => void;
  onSelectColor: (hex: string, allowAutoClose?: boolean) => void;
}

const DISH_W = 300;
const DISH_H = 144;
const KNIFE_RADIUS = 20;
const DISH_STORAGE_KEY = 'atelier_paint_mixing_dish_rgba_v2';

const STUDIO_PIGMENTS: { id: string; name: string; hex: string }[] = [
  { id: 'white', name: 'Titanium White', hex: '#FAF8F2' },
  { id: 'yellow', name: 'Cadmium Yellow', hex: '#F7D12E' },
  { id: 'vermilion', name: 'Vermilion', hex: '#E8542C' },
  { id: 'crimson', name: 'Alizarin Crimson', hex: '#B91C45' },
  { id: 'ultramarine', name: 'Ultramarine Blue', hex: '#1E46B8' },
  { id: 'cerulean', name: 'Cerulean Teal', hex: '#1A9CB8' },
  { id: 'viridian', name: 'Viridian Green', hex: '#19875E' },
  { id: 'umber', name: 'Burnt Umber', hex: '#6B4226' },
  { id: 'black', name: 'Ivory Black', hex: '#1C1B21' },
];

type DishMode = 'paint' | 'swirl' | 'pick';

export const PaintMixingDish: React.FC<PaintMixingDishProps> = ({
  activeColor,
  isColorSaved,
  onSaveSwatch,
  onSelectColor,
}) => {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  const [mode, setMode] = useState<DishMode>('paint');
  const [selectedWellId, setSelectedWellId] = useState<string>('ultramarine');
  const [hasPaintOnDish, setHasPaintOnDish] = useState<boolean>(false);
  const [mixedPreviewHex, setMixedPreviewHex] = useState<string>(activeColor);
  const [loupe, setLoupe] = useState<{ x: number; y: number; hex: string } | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const multiTouchBlockedRef = useRef(false);
  const draggingRef = useRef(false);
  const movedDistRef = useRef(0);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const loadedPigmentRef = useRef<RGB | null>(null);
  const lastEmitMsRef = useRef<number>(0);

  const selectedWellHex = useMemo(() => {
    if (selectedWellId === 'active') return activeColor;
    return STUDIO_PIGMENTS.find((p) => p.id === selectedWellId)?.hex ?? activeColor;
  }, [activeColor, selectedWellId]);

  const selectedWellLabel = useMemo(() => {
    if (selectedWellId === 'active') return 'Current Color';
    return STUDIO_PIGMENTS.find((p) => p.id === selectedWellId)?.name ?? 'Paint';
  }, [selectedWellId]);

  const renderComposite = useCallback(() => {
    const display = displayCanvasRef.current;
    const paint = paintCanvasRef.current;
    if (!display || !paint) return;
    const ctx = display.getContext('2d');
    if (!ctx) return;

    // Warm glazed porcelain well
    const grad = ctx.createRadialGradient(
      DISH_W * 0.45,
      DISH_H * 0.35,
      14,
      DISH_W * 0.5,
      DISH_H * 0.5,
      DISH_W * 0.65
    );
    grad.addColorStop(0, '#FCF9F3');
    grad.addColorStop(0.78, '#F2ECE1');
    grad.addColorStop(1, '#E2D9C9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, DISH_W, DISH_H);

    // Subtle inset porcelain rim highlight
    ctx.save();
    ctx.strokeStyle = 'rgba(138, 124, 104, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(8, 8, DISH_W - 16, DISH_H - 16, 14);
    ctx.stroke();
    ctx.restore();

    ctx.drawImage(paint, 0, 0);
  }, []);

  const persistDish = useCallback(() => {
    const paint = paintCanvasRef.current;
    if (!paint) return;
    try {
      localStorage.setItem(DISH_STORAGE_KEY, paint.toDataURL('image/png'));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const wipeDishClean = useCallback(() => {
    const paint = paintCanvasRef.current;
    if (!paint) return;
    const pCtx = paint.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return;

    activePointerIdRef.current = null;
    draggingRef.current = false;
    lastPtRef.current = null;
    setLoupe(null);

    const img = pCtx.createImageData(DISH_W, DISH_H);
    pCtx.putImageData(img, 0, 0);
    imageDataRef.current = img;
    setHasPaintOnDish(false);
    setMode('paint');
    renderComposite();
    try {
      localStorage.removeItem(DISH_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, [renderComposite]);

  // Initialize offscreen mixing canvas and restore any saved mixes
  useEffect(() => {
    const paint = document.createElement('canvas');
    paint.width = DISH_W;
    paint.height = DISH_H;
    paintCanvasRef.current = paint;
    const pCtx = paint.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return;

    const emptyImg = pCtx.createImageData(DISH_W, DISH_H);
    imageDataRef.current = emptyImg;
    renderComposite();

    try {
      const saved = localStorage.getItem(DISH_STORAGE_KEY);
      if (saved && saved.startsWith('data:image/png')) {
        const imgEl = new Image();
        imgEl.onload = () => {
          pCtx.clearRect(0, 0, DISH_W, DISH_H);
          pCtx.drawImage(imgEl, 0, 0, DISH_W, DISH_H);
          const restored = pCtx.getImageData(0, 0, DISH_W, DISH_H);
          imageDataRef.current = restored;
          let anyAlpha = false;
          for (let i = 3; i < restored.data.length; i += 16) {
            if (restored.data[i] > 20) {
              anyAlpha = true;
              break;
            }
          }
          setHasPaintOnDish(anyAlpha);
          renderComposite();
        };
        imgEl.src = saved;
      }
    } catch {
      // Leave fresh clean porcelain
    }
  }, [renderComposite]);

  const toDishPoint = (clientX: number, clientY: number) => {
    const el = displayCanvasRef.current;
    if (!el) return { x: 0, y: 0, pctX: 50, pctY: 50 };
    const rect = el.getBoundingClientRect();
    const nx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const ny = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    return {
      x: nx * (DISH_W - 1),
      y: ny * (DISH_H - 1),
      pctX: nx * 100,
      pctY: ny * 100,
    };
  };

  /** Samples average wet pigment around (x, y); returns null if tapping clean porcelain. */
  const sampleDishPigment = (x: number, y: number): RGB | null => {
    const img = imageDataRef.current;
    if (!img) return null;
    const data = img.data;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumW = 0;
    const ix = Math.round(x);
    const iy = Math.round(y);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const px = clamp(ix + dx, 0, DISH_W - 1);
        const py = clamp(iy + dy, 0, DISH_H - 1);
        const idx = (py * DISH_W + px) * 4;
        const a = data[idx + 3] / 255;
        if (a > 0.14) {
          sumR += data[idx] * a;
          sumG += data[idx + 1] * a;
          sumB += data[idx + 2] * a;
          sumW += a;
        }
      }
    }
    if (sumW < 0.25) return null;
    return {
      r: Math.round(sumR / sumW),
      g: Math.round(sumG / sumW),
      b: Math.round(sumB / sumW),
    };
  };

  /** Deposits or swirls wet pigment across the porcelain dish using Kubelka-Munk pigment mixing. */
  const applyStrokeSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    isSwirlOnly: boolean,
    pctX: number,
    pctY: number
  ) => {
    const img = imageDataRef.current;
    const paint = paintCanvasRef.current;
    if (!img || !paint) return;
    const pCtx = paint.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return;

    const data = img.data;
    const radius = KNIFE_RADIUS;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const stepLen = Math.max(2.2, radius * 0.2);
    const steps = Math.max(1, Math.ceil(dist / stepLen));
    const angle = dist > 0.5 ? Math.atan2(y1 - y0, x1 - x0) : 0;
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);

    let loaded = loadedPigmentRef.current;

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 1 : s / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;

      const under = sampleDishPigment(cx, cy);
      if (isSwirlOnly) {
        if (!loaded) {
          if (under) loaded = under;
          else continue;
        } else if (under) {
          loaded = mixKubelkaMunkRgb(loaded, under, 0.34);
        }
      } else {
        if (!loaded) loaded = hexToRgb(selectedWellHex);
        if (under) {
          // Creamy pickup so painting a second color over a puddle blends naturally in 1-2 swirls
          loaded = mixKubelkaMunkRgb(loaded, under, 0.22);
        }
      }

      const minX = Math.max(0, Math.floor(cx - radius));
      const maxX = Math.min(DISH_W - 1, Math.ceil(cx + radius));
      const minY = Math.max(0, Math.floor(cy - radius));
      const maxY = Math.min(DISH_H - 1, Math.ceil(cy + radius));

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const nd = Math.hypot(dx, dy) / radius;
          if (nd >= 1) continue;

          const across = dx * perpX + dy * perpY;
          const bristle = 0.84 + 0.16 * Math.sin(across * 1.2);
          const falloff = (1 - nd * nd) * (1 - nd * nd) * bristle;
          const deposit = clamp(falloff * (isSwirlOnly ? 0.64 : 0.78), 0, 0.88);
          if (deposit < 0.015) continue;

          const idx = (y * DISH_W + x) * 4;
          const dstA = data[idx + 3] / 255;

          if (dstA < 0.08) {
            data[idx] = loaded.r;
            data[idx + 1] = loaded.g;
            data[idx + 2] = loaded.b;
            data[idx + 3] = Math.min(255, Math.round(clamp(dstA + deposit * 1.45, 0, 1) * 255));
          } else {
            const dstRgb: RGB = { r: data[idx], g: data[idx + 1], b: data[idx + 2] };
            const mixed = mixKubelkaMunkRgb(dstRgb, loaded, deposit * 0.68);
            data[idx] = mixed.r;
            data[idx + 1] = mixed.g;
            data[idx + 2] = mixed.b;
            data[idx + 3] = Math.min(255, Math.round(clamp(dstA + deposit * 0.95, 0, 1) * 255));
          }
        }
      }
    }

    loadedPigmentRef.current = loaded;
    if (!loaded) return;

    if (!hasPaintOnDish) setHasPaintOnDish(true);
    pCtx.putImageData(img, 0, 0);
    renderComposite();

    const hex = rgbToHex(loaded);
    setMixedPreviewHex(hex);
    setLoupe({ x: pctX, y: pctY, hex });
    const now = performance.now();
    if (now - lastEmitMsRef.current > 45) {
      lastEmitMsRef.current = now;
      onSelectColor(hex, false);
    }
  };

  const finishActiveMixStroke = (shouldPersist: boolean) => {
    const wasDragging = draggingRef.current;
    activePointerIdRef.current = null;
    draggingRef.current = false;
    lastPtRef.current = null;
    setLoupe(null);
    if (wasDragging && loadedPigmentRef.current) {
      const finalHex = rgbToHex(loadedPigmentRef.current);
      setMixedPreviewHex(finalHex);
      onSelectColor(finalHex, false);
      if (shouldPersist && mode !== 'pick' && (mode === 'paint' || movedDistRef.current > 2)) {
        persistDish();
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    // Ignore wide palm contacts
    if (e.pointerType === 'touch' && ((e.width || 0) > 42 || (e.height || 0) > 42)) {
      return;
    }

    activePointersRef.current.add(e.pointerId);

    // Strictly register ONLY one finger for drawing/mixing — if a second finger touches down,
    // end the active stroke cleanly and lock out multi-touch drawing until all fingers lift.
    if (activePointersRef.current.size > 1 || multiTouchBlockedRef.current) {
      multiTouchBlockedRef.current = true;
      finishActiveMixStroke(true);
      return;
    }

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    const pt = toDishPoint(e.clientX, e.clientY);
    draggingRef.current = true;
    movedDistRef.current = 0;
    lastPtRef.current = { x: pt.x, y: pt.y };

    if (mode === 'pick') {
      const sampled = sampleDishPigment(pt.x, pt.y);
      if (sampled) {
        const hex = rgbToHex(sampled);
        loadedPigmentRef.current = sampled;
        setMixedPreviewHex(hex);
        setLoupe({ x: pt.pctX, y: pt.pctY, hex });
        onSelectColor(hex, false);
      }
      return;
    }

    if (mode === 'swirl') {
      const sampled = sampleDishPigment(pt.x, pt.y);
      loadedPigmentRef.current = sampled;
      if (sampled) {
        const hex = rgbToHex(sampled);
        setMixedPreviewHex(hex);
        setLoupe({ x: pt.pctX, y: pt.pctY, hex });
        onSelectColor(hex, false);
      }
      return;
    }

    // Paint mode: load the chosen well color and immediately dab a rich puddle onto the porcelain
    loadedPigmentRef.current = hexToRgb(selectedWellHex);
    applyStrokeSegment(pt.x, pt.y, pt.x + 0.1, pt.y + 0.1, false, pt.pctX, pt.pctY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      !draggingRef.current ||
      multiTouchBlockedRef.current ||
      activePointersRef.current.size !== 1 ||
      activePointerIdRef.current !== e.pointerId
    ) {
      return;
    }
    e.stopPropagation();
    const pt = toDishPoint(e.clientX, e.clientY);
    const prev = lastPtRef.current ?? { x: pt.x, y: pt.y };
    movedDistRef.current += Math.hypot(pt.x - prev.x, pt.y - prev.y);

    if (mode === 'pick') {
      const sampled = sampleDishPigment(pt.x, pt.y);
      if (sampled) {
        const hex = rgbToHex(sampled);
        loadedPigmentRef.current = sampled;
        setMixedPreviewHex(hex);
        setLoupe({ x: pt.pctX, y: pt.pctY, hex });
        onSelectColor(hex, false);
      }
      lastPtRef.current = { x: pt.x, y: pt.y };
      return;
    }

    applyStrokeSegment(prev.x, prev.y, pt.x, pt.y, mode === 'swirl', pt.pctX, pt.pctY);
    lastPtRef.current = { x: pt.x, y: pt.y };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    if (activePointerIdRef.current === e.pointerId) {
      finishActiveMixStroke(true);
    }

    if (activePointersRef.current.size === 0) {
      multiTouchBlockedRef.current = false;
    }
  };

  const mixedInfo = describeColor(mixedPreviewHex);

  return (
    <div className="flex-[0_1_auto] min-h-0 flex flex-col overflow-hidden">
      {/* Upper Workspace: Paint Wells + Flexible Porcelain Mixing Dish */}
      <div className="flex-[0_1_auto] min-h-0 px-3 pt-2 pb-2 [@media(max-height:500px)]:py-1.5 flex flex-col gap-2 [@media(max-height:500px)]:gap-1.5 overflow-hidden">
        {/* Compact 5×2 Studio Paint Wells */}
        <div className="shrink-0 grid grid-cols-5 gap-1">
          {STUDIO_PIGMENTS.map((pigment) => {
            const isSelected = mode === 'paint' && selectedWellId === pigment.id;
            const info = describeColor(pigment.hex);
            return (
              <button
                key={pigment.id}
                type="button"
                onClick={() => {
                  setSelectedWellId(pigment.id);
                  setMode('paint');
                }}
                aria-pressed={isSelected}
                aria-label={`Load ${pigment.name}`}
                title={pigment.name}
                className={`h-7 sm:h-8 [@media(max-height:500px)]:h-6 rounded-lg border flex items-center justify-center shadow-[inset_0_1px_2px_rgba(255,255,255,0.28)] transition active:scale-95 ${
                  isSelected
                    ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-[var(--surface)] border-white scale-[1.03]'
                    : 'border-black/14 hover:border-black/32'
                }`}
                style={{ backgroundColor: pigment.hex }}
              >
                {isSelected && (
                  <Check
                    className="w-3.5 h-3.5 stroke-[2.5]"
                    style={{ color: info.isLight ? '#141418' : '#FFFFFF' }}
                  />
                )}
              </button>
            );
          })}

          {/* 10th Well: Load your current brush color onto the dish */}
          <button
            type="button"
            onClick={() => {
              setSelectedWellId('active');
              setMode('paint');
            }}
            aria-pressed={mode === 'paint' && selectedWellId === 'active'}
            aria-label="Load your current color onto mixing dish"
            title="Your Current Color"
            className={`h-7 sm:h-8 [@media(max-height:500px)]:h-6 rounded-lg border flex items-center justify-center text-[10px] font-semibold tracking-tight shadow-[inset_0_1px_2px_rgba(255,255,255,0.24)] transition active:scale-95 ${
              mode === 'paint' && selectedWellId === 'active'
                ? 'ring-2 ring-[#E85D3F] ring-offset-1 ring-offset-[var(--surface)] border-white scale-[1.03]'
                : 'border-black/18 hover:border-black/40'
            }`}
            style={{
              backgroundColor: activeColor,
              color: describeColor(activeColor).isLight ? '#141418' : '#FFFFFF',
            }}
          >
            {mode === 'paint' && selectedWellId === 'active' ? (
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            ) : (
              <span>Mine</span>
            )}
          </button>
        </div>

        {/* Flexible Glazed Porcelain Mixing Dish (keeps natural height when space allows; shrinks cleanly on short screens) */}
        <div
          data-keep-light=""
          className="relative w-full max-w-[300px] mx-auto h-[144px] [@media(max-height:500px)]:h-[116px] shrink min-h-[76px] rounded-2xl overflow-hidden border border-black/14 shadow-[inset_0_2px_8px_rgba(68,56,40,0.08)] bg-[#EFE9DD]"
        >
          <canvas
            ref={displayCanvasRef}
            width={DISH_W}
            height={DISH_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Porcelain paint mixing dish — tap a paint above, then dab and swirl with one finger"
            className={`w-full h-full block select-none ${
              mode === 'pick' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
            }`}
            style={{ touchAction: 'none' }}
          />

          {/* Subtle Empty-Dish Prompt */}
          {!hasPaintOnDish && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="text-[11.5px] font-semibold text-[#665C4E]">
                Tap a paint above, then mix here
              </span>
              <span className="text-[10px] text-[#8E8271] mt-0.5">
                One finger to paint, swirl, or pick
              </span>
            </div>
          )}

          {/* Floating Live Color Loupe */}
          {loupe && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-[150%] w-10 h-10 rounded-full border-[3px] border-white shadow-[0_8px_22px_rgba(20,20,24,0.28)]"
              style={{
                left: `${clamp(loupe.x, 12, 88)}%`,
                top: `${clamp(loupe.y, 26, 92)}%`,
                backgroundColor: loupe.hex,
              }}
            />
          )}

          {/* Quiet Porcelain Footer Readout */}
          {hasPaintOnDish && (
            <div className="pointer-events-none absolute bottom-1.5 inset-x-2.5 flex items-center justify-between gap-2 text-[10px] text-[#5C5346] font-medium">
              <span className="shrink-0">
                {mode === 'paint'
                  ? selectedWellLabel
                  : mode === 'swirl'
                  ? 'Swirl to blend'
                  : 'Tap to sample'}
              </span>
              <span className="flex items-center justify-end gap-1 min-w-0 flex-1 text-right">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                  style={{ backgroundColor: mixedPreviewHex }}
                />
                <span title={mixedInfo.name} className="leading-tight line-clamp-2 break-words font-medium">
                  {mixedInfo.name}
                </span>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Pinned Bottom Edge Action Bar: Paint | Swirl | Pick + Save + Clear */}
      <div className="shrink-0 px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom,0px))] sm:pb-2.5 [@media(max-height:500px)]:pt-1.5 [@media(max-height:500px)]:pb-[max(6px,env(safe-area-inset-bottom,0px))] border-t border-black/10 bg-[#F6F7F9] flex items-center gap-1.5">
        <div className="flex-1 min-w-0 h-9 grid grid-cols-3 gap-0.5 p-0.5 rounded-xl bg-[#EEF0F4] border border-black/10">
          <button
            type="button"
            onClick={() => setMode('paint')}
            aria-pressed={mode === 'paint'}
            className={`h-full px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap overflow-hidden ${
              mode === 'paint'
                ? 'bg-[#E85D3F] text-white shadow-sm'
                : 'text-[#52525E] hover:text-[#141418]'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5 shrink-0" />
            <span>Paint</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('swirl')}
            aria-pressed={mode === 'swirl'}
            className={`h-full px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap overflow-hidden ${
              mode === 'swirl'
                ? 'bg-[#E85D3F] text-white shadow-sm'
                : 'text-[#52525E] hover:text-[#141418]'
            }`}
          >
            <Blend className="w-3.5 h-3.5 shrink-0" />
            <span>Swirl</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('pick')}
            aria-pressed={mode === 'pick'}
            className={`h-full px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap overflow-hidden ${
              mode === 'pick'
                ? 'bg-[#E85D3F] text-white shadow-sm'
                : 'text-[#52525E] hover:text-[#141418]'
            }`}
          >
            <Pipette className="w-3.5 h-3.5 shrink-0" />
            <span>Pick</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSaveSwatch(activeColor)}
          disabled={isColorSaved}
          aria-label={isColorSaved ? 'Mixed color already saved' : 'Save mixed color to swatches'}
          title={isColorSaved ? 'Saved to swatches' : 'Save mixed color'}
          className={`h-9 w-9 rounded-xl border flex items-center justify-center transition active:scale-95 shrink-0 ${
            isColorSaved
              ? 'bg-[#E85D3F]/16 border-[#E85D3F]/45 text-[#E85D3F]'
              : 'bg-white hover:bg-[#FAFAFC] border-black/10 text-[#141418]'
          }`}
        >
          {isColorSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={wipeDishClean}
          disabled={!hasPaintOnDish}
          aria-label="Clear porcelain mixing dish"
          title="Clear dish"
          className="h-9 w-9 rounded-xl bg-white hover:bg-[#FAFAFC] disabled:opacity-35 border border-black/10 text-[#52525E] hover:text-[#141418] flex items-center justify-center transition active:scale-95 shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
