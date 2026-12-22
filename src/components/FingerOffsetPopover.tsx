import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Crosshair, RotateCcw, X } from 'lucide-react';
import { FingerPointerConfig } from '../types/studio';
import { clamp } from '../utils/color';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface FingerOffsetPopoverProps {
  open: boolean;
  onClose: () => void;
  fingerPointer: FingerPointerConfig;
  brushDiameterPx: number;
  onUpdateFingerPointer: (partial: Partial<FingerPointerConfig>) => void;
}

const PAD_HEIGHT = 236;
const ANCHOR_Y = 176; // Leaves 176px above finger & 60px below at exact 1:1 CSS pixel scale
const MIN_X = -140;
const MAX_X = 140;
const MIN_Y = -168;
const MAX_Y = 50;

const OFFSET_PRESETS: { label: string; x: number; y: number }[] = [
  { label: 'Top-Left', x: -52, y: -64 },
  { label: 'Above', x: 0, y: -68 },
  { label: 'Top-Right', x: 52, y: -64 },
  { label: 'Far Above', x: 0, y: -112 },
  { label: 'Left', x: -76, y: -16 },
  { label: 'Right', x: 76, y: -16 },
];

export const FingerOffsetPopover: React.FC<FingerOffsetPopoverProps> = ({
  open,
  onClose,
  fingerPointer,
  brushDiameterPx,
  onUpdateFingerPointer,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [padWidth, setPadWidth] = useState<number>(320);

  useEffect(() => {
    if (!open) return;
    const el = padRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth;
      if (w > 0) setPadWidth(w);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const anchorX = padWidth * 0.5;
  const clampedOffsetX = clamp(fingerPointer.offsetX, MIN_X, MAX_X);
  const clampedOffsetY = clamp(fingerPointer.offsetY, MIN_Y, MAX_Y);
  const tipX = anchorX + clampedOffsetX;
  const tipY = ANCHOR_Y + clampedOffsetY;
  const previewRingDiameter = Math.max(4, Math.min(140, brushDiameterPx));

  const updateFromPad = (e: React.PointerEvent<HTMLDivElement>) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + ANCHOR_Y;
    // Exact 1:1 screen CSS pixels — zero scaling mismatch with actual drawing
    const maxAllowedX = Math.min(MAX_X, Math.floor(rect.width * 0.5 - 12));
    const dx = Math.round(clamp(e.clientX - cx, -maxAllowedX, maxAllowedX));
    const dy = Math.round(clamp(e.clientY - cy, MIN_Y, MAX_Y));
    onUpdateFingerPointer({ enabled: true, offsetX: dx, offsetY: dy });
  };

  const distance = Math.round(Math.hypot(fingerPointer.offsetX, fingerPointer.offsetY));

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        className="w-full max-w-[356px] sm:w-[320px] rounded-2xl bg-white/96 backdrop-blur-xl border border-black/12 shadow-2xl flex flex-col max-h-[56dvh] sm:max-h-[64dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#141418]">
              Finger Offset Pointer
            </h2>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onUpdateFingerPointer({ offsetX: 0, offsetY: -68 })}
              aria-label="Reset pointer offset"
              title="Reset to default offset"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close offset pointer settings"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* Master On / Off Toggle */}
          <button
            type="button"
            onClick={() => onUpdateFingerPointer({ enabled: !fingerPointer.enabled })}
            aria-pressed={fingerPointer.enabled}
            className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition ${
              fingerPointer.enabled
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
            }`}
          >
            <div className="text-left">
              <div className="text-xs font-semibold text-[#141418]">
                Offset Drawing Tip Ahead of Finger
              </div>
              <div className="text-[11px] text-[#52525E] leading-snug">
                See exact fine lines unobstructed while drawing by touch
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                fingerPointer.enabled
                  ? 'bg-[#E85D3F] text-white'
                  : 'bg-black/[0.08] text-[#52525E]'
              }`}
            >
              {fingerPointer.enabled ? 'On' : 'Off'}
            </span>
          </button>

          {/* True 1:1 Screen-Scale Placement Pad */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#141418]">Drag Tip (1:1 Actual Distance)</span>
              <span className="font-mono tabular-nums text-[#C84023]">
                X {fingerPointer.offsetX > 0 ? `+${fingerPointer.offsetX}` : fingerPointer.offsetX} · Y{' '}
                {fingerPointer.offsetY > 0 ? `+${fingerPointer.offsetY}` : fingerPointer.offsetY} · {distance}px
              </span>
            </div>

            <div
              ref={padRef}
              style={{ height: PAD_HEIGHT }}
              className="relative w-full rounded-xl bg-[#F6F7F9] border border-black/12 overflow-hidden touch-none cursor-crosshair select-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateFromPad(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons > 0 || e.pointerType === 'touch') {
                  updateFromPad(e);
                }
              }}
            >
              {/* Reference axis lines through Finger center */}
              <div
                className="absolute inset-x-0 h-px bg-black/10 pointer-events-none"
                style={{ top: ANCHOR_Y }}
              />
              <div
                className="absolute inset-y-0 w-px bg-black/10 pointer-events-none"
                style={{ left: anchorX }}
              />

              {/* Exact pixel SVG tether line + thin brush size preview ring */}
              <svg
                width={padWidth}
                height={PAD_HEIGHT}
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <line
                  x1={anchorX}
                  y1={ANCHOR_Y}
                  x2={tipX}
                  y2={tipY}
                  stroke="rgba(232, 93, 63, 0.85)"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                />
                {/* Thin Brush Size Circle Preview around tip */}
                <circle
                  cx={tipX}
                  cy={tipY}
                  r={previewRingDiameter / 2}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.9)"
                  strokeWidth="2.2"
                />
                <circle
                  cx={tipX}
                  cy={tipY}
                  r={previewRingDiameter / 2}
                  fill="none"
                  stroke="rgba(20, 20, 24, 0.85)"
                  strokeWidth="1"
                />
                {/* Crisp center crosshair */}
                <line
                  x1={tipX - 5}
                  y1={tipY}
                  x2={tipX + 5}
                  y2={tipY}
                  stroke="#E85D3F"
                  strokeWidth="1"
                />
                <line
                  x1={tipX}
                  y1={tipY - 5}
                  x2={tipX}
                  y2={tipY + 5}
                  stroke="#E85D3F"
                  strokeWidth="1"
                />
                <circle cx={tipX} cy={tipY} r="1.5" fill="var(--ink)" />
              </svg>

              {/* Finger Anchor */}
              <div
                className="absolute w-10 h-10 -ml-5 -mt-5 rounded-full border border-black/25 bg-black/[0.05] flex items-center justify-center text-[10px] font-medium text-[#52525E] pointer-events-none"
                style={{ left: anchorX, top: ANCHOR_Y }}
              >
                Finger
              </div>
            </div>
          </div>

          {/* Exact X & Y Offset Sliders */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-[#141418]">Horizontal Offset (Left / Right)</span>
                <span className="font-mono tabular-nums text-[#C84023]">
                  {fingerPointer.offsetX > 0 ? `+${fingerPointer.offsetX}` : fingerPointer.offsetX} px
                </span>
              </div>
              <input
                type="range"
                min={MIN_X}
                max={MAX_X}
                step={1}
                value={clampedOffsetX}
                onChange={(e) =>
                  onUpdateFingerPointer({ enabled: true, offsetX: Number(e.target.value) })
                }
                aria-label="Horizontal pointer offset"
                className="w-full studio-slider h-7"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-[#141418]">Vertical Offset (Up / Down)</span>
                <span className="font-mono tabular-nums text-[#C84023]">
                  {fingerPointer.offsetY > 0 ? `+${fingerPointer.offsetY}` : fingerPointer.offsetY} px
                </span>
              </div>
              <input
                type="range"
                min={MIN_Y}
                max={MAX_Y}
                step={1}
                value={clampedOffsetY}
                onChange={(e) =>
                  onUpdateFingerPointer({ enabled: true, offsetY: Number(e.target.value) })
                }
                aria-label="Vertical pointer offset"
                className="w-full studio-slider h-7"
              />
            </div>
          </div>

          {/* Quick Ergonomic Presets */}
          <div>
            <div className="text-[11px] font-medium text-[#52525E] mb-1.5">Quick Presets</div>
            <div className="grid grid-cols-3 gap-1.5">
              {OFFSET_PRESETS.map((p) => {
                const isMatch =
                  fingerPointer.offsetX === p.x && fingerPointer.offsetY === p.y;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      onUpdateFingerPointer({ enabled: true, offsetX: p.x, offsetY: p.y })
                    }
                    className={`min-h-[38px] px-2 rounded-xl border text-xs font-medium transition whitespace-nowrap ${
                      isMatch
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#C84023] font-semibold'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
