import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Check, RotateCcw, X } from 'lucide-react';
import { StabilizerMode, TOOL_DESCRIPTIONS, ToolType } from '../types/studio';
import { computeRopeScreenPx } from '../utils/brushEngine';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface StabilizerPopoverProps {
  open: boolean;
  onClose: () => void;
  activeTool: ToolType;
  streamline: number; // 0 - 1
  ropeStabilization: number; // 0 - 1
  stabilizerMode: StabilizerMode;
  onChangeStreamline: (value: number) => void;
  onChangeRope: (value: number) => void;
  onChangeMode: (mode: StabilizerMode) => void;
  onApplyPreset: (streamline: number, rope: number, label: string) => void;
  onApplyToAllTools: () => void;
  onResetCurrent: () => void;
}

const STABILIZER_PRESETS: {
  id: string;
  label: string;
  desc: string;
  streamline: number;
  rope: number;
}[] = [
  { id: 'off', label: 'Raw', desc: '0% · 0%', streamline: 0, rope: 0 },
  { id: 'sketch', label: 'Sketch', desc: '25% · 0%', streamline: 0.25, rope: 0 },
  { id: 'ink', label: 'Clean Ink', desc: '55% · 35%', streamline: 0.55, rope: 0.35 },
  { id: 'rope', label: 'Heavy Rope', desc: '70% · 75%', streamline: 0.7, rope: 0.75 },
];

export const RopeStabilizerIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.5 17.5C6.5 17.5 7.5 7.5 12.5 8.5C15.2 9.04 16 12.5 17.5 13.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <line
      x1="17.5"
      y1="13.5"
      x2="20.5"
      y2="7.5"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeDasharray="2.2 2.2"
      strokeLinecap="round"
    />
    <circle cx="17.5" cy="13.5" r="2.1" fill="currentColor" />
    <circle cx="20.5" cy="7.5" r="2.1" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const StabilizerPopover: React.FC<StabilizerPopoverProps> = ({
  open,
  onClose,
  activeTool,
  streamline,
  ropeStabilization,
  stabilizerMode,
  onChangeStreamline,
  onChangeRope,
  onChangeMode,
  onApplyPreset,
  onApplyToAllTools,
  onResetCurrent,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark canvas backdrop & grid guide
    ctx.fillStyle = '#15151A';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(14, h * 0.5);
    ctx.lineTo(w - 14, h * 0.5);
    ctx.stroke();

    // Generate deterministic jittery hand input curve
    const startX = 24;
    const endX = w - 26;
    const samples = 110;
    const rawPts: { x: number; y: number }[] = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const baseX = startX + (endX - startX) * t;
      const baseY = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.24);
      const env = Math.sin(t * Math.PI);
      const jitterY =
        (Math.sin(t * Math.PI * 23) * 5.2 +
          Math.sin(t * Math.PI * 41 + 1.1) * 2.8 +
          Math.cos(t * Math.PI * 13 + 0.4) * 2.2) *
        env;
      const jitterX = Math.sin(t * Math.PI * 29 + 0.7) * 2.1 * env;
      rawPts.push({ x: baseX + jitterX, y: baseY + jitterY });
    }

    // 1. Draw raw shaky hand trajectory (subtle dashed reference)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    rawPts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();

    // 2. Simulate exact Rope Pull-String + StreamLine smoothing math
    const ropePx = computeRopeScreenPx(ropeStabilization) * 0.65;
    const s = Math.max(0, Math.min(1, streamline));
    const keepWeight = s <= 0.01 ? 0 : Math.min(0.88, Math.pow(s, 0.88) * 0.86);

    let ropeX = rawPts[0].x;
    let ropeY = rawPts[0].y;
    let nibX = rawPts[0].x;
    let nibY = rawPts[0].y;
    const smoothPts: { x: number; y: number }[] = [{ x: nibX, y: nibY }];

    for (let i = 1; i < rawPts.length; i++) {
      const pt = rawPts[i];
      let targetX = pt.x;
      let targetY = pt.y;

      if (ropePx > 0.5) {
        const dx = pt.x - ropeX;
        const dy = pt.y - ropeY;
        const dist = Math.hypot(dx, dy);
        if (dist <= ropePx) {
          continue;
        }
        const pull = (dist - ropePx) / dist;
        ropeX += dx * pull;
        ropeY += dy * pull;
        targetX = ropeX;
        targetY = ropeY;
      } else {
        ropeX = pt.x;
        ropeY = pt.y;
      }

      if (keepWeight > 0.005) {
        nibX = nibX * keepWeight + targetX * (1 - keepWeight);
        nibY = nibY * keepWeight + targetY * (1 - keepWeight);
      } else {
        nibX = targetX;
        nibY = targetY;
      }
      smoothPts.push({ x: nibX, y: nibY });
    }

    // 3. Draw stabilized silky stroke
    ctx.save();
    ctx.strokeStyle = '#E85D3F';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    smoothPts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();

    // 4. Draw miniature rope pull-string indicator at stroke tip when Rope > 0
    const lastRaw = rawPts[rawPts.length - 1];
    const lastNib = smoothPts[smoothPts.length - 1];
    if (ropePx > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(lastNib.x, lastNib.y, Math.min(26, ropePx), 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(244, 244, 246, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lastNib.x, lastNib.y);
      ctx.lineTo(lastRaw.x, lastRaw.y);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(lastNib.x, lastNib.y, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E85D3F';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(lastRaw.x, lastRaw.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [open, streamline, ropeStabilization]);

  const toolLabel = TOOL_DESCRIPTIONS[activeTool]?.label ?? 'Brush';
  const ropePx = computeRopeScreenPx(ropeStabilization);
  const streamlinePct = Math.round(streamline * 100);
  const ropePct = Math.round(ropeStabilization * 100);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-end sm:justify-end p-3 pb-[calc(76px+env(safe-area-inset-bottom,0px))] sm:p-4 sm:pr-20 sm:pb-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-bottom-right')}
        role="dialog"
        aria-label="Stroke Stabilizer"
        className="w-full max-w-[316px] max-h-[56dvh] overflow-y-auto rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#E85D3F]/18 text-[#E85D3F] flex items-center justify-center shrink-0">
              <RopeStabilizerIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-semibold text-[#F4F4F6] tracking-tight">
                  Stroke Stabilizer
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-medium text-[#A8A8B6] truncate max-w-[110px]">
                  {toolLabel}
                </span>
              </div>
              <p className="text-[10px] text-[#8E8E9E] leading-tight">
                Eliminate freehand jitter &amp; pull smooth curves
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Stroke Stabilizer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/8 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Live Jitter Elimination Preview */}
          <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#15151A]">
            <canvas
              ref={previewCanvasRef}
              width={316}
              height={76}
              className="w-full h-[76px] block"
            />
            <div className="pointer-events-none absolute top-1.5 left-2.5 flex items-center gap-2.5 text-[9.5px] font-medium">
              <span className="flex items-center gap-1 text-[#8E8E9E]">
                <span className="w-2.5 border-t border-dashed border-white/45 inline-block" />
                Raw hand
              </span>
              <span className="flex items-center gap-1 text-[#F4F4F6]">
                <span className="w-2.5 h-[2.5px] rounded-full bg-[#E85D3F] inline-block" />
                Stabilized
              </span>
            </div>
          </div>

          {/* Real-Time Stabilization Mode: Constant vs Fast Strokes */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/8">
            {(
              [
                {
                  id: 'constant' as const,
                  label: 'Constant',
                  desc: 'Steady at all speeds',
                },
                {
                  id: 'fast-strokes' as const,
                  label: 'Fast Strokes',
                  desc: 'Snappy on quick sweeps',
                },
              ]
            ).map((m) => {
              const active = stabilizerMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`py-1.5 px-2 rounded-lg text-left transition ${
                    active
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="text-[11px] font-semibold leading-tight">{m.label}</div>
                  <div
                    className={`text-[9.5px] leading-tight mt-0.5 ${
                      active ? 'text-white/80' : 'text-[#8E8E9E]'
                    }`}
                  >
                    {m.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dedicated StreamLine Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-[#F4F4F6]">StreamLine</span>
                <p className="text-[10px] text-[#8E8E9E] leading-tight">
                  Smooths curve wobble &amp; fluid ink flow
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#E85D3F]">
                {streamlinePct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={streamlinePct}
              onChange={(e) => onChangeStreamline(Number(e.target.value) / 100)}
              aria-label="StreamLine stabilization"
              className="w-full studio-slider h-7"
            />
          </div>

          {/* Dedicated Rope Stabilization Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-[#F4F4F6]">Rope Stabilization</span>
                <p className="text-[10px] text-[#8E8E9E] leading-tight">
                  Pull-string tether absorbs tremor &amp; keeps crisp corners
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#E85D3F]">
                {ropePx > 0 ? `${ropePct}% · ${ropePx}px` : 'Off'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={ropePct}
              onChange={(e) => onChangeRope(Number(e.target.value) / 100)}
              aria-label="Rope pull-string stabilization"
              className="w-full studio-slider h-7"
            />
          </div>

          {/* Quick Presets */}
          <div className="grid grid-cols-4 gap-1.5">
            {STABILIZER_PRESETS.map((preset) => {
              const active =
                Math.abs(streamline - preset.streamline) < 0.03 &&
                Math.abs(ropeStabilization - preset.rope) < 0.03;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.streamline, preset.rope, preset.label)}
                  className={`py-1.5 px-1 rounded-xl border text-center transition active:scale-95 ${
                    active
                      ? 'bg-[#E85D3F]/20 border-[#E85D3F]/70 text-[#F4F4F6]'
                      : 'bg-white/[0.03] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-[10.5px] font-semibold leading-tight">{preset.label}</div>
                  <div className="text-[9px] font-mono text-[#8E8E9E] mt-0.5">{preset.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Footer: Apply to All Brushes & Reset */}
          <div className="flex items-center gap-2 pt-1 border-t border-white/8">
            <button
              type="button"
              onClick={onApplyToAllTools}
              className="flex-1 min-h-[36px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-[11px] font-semibold text-[#F4F4F6] flex items-center justify-center gap-1.5 transition active:scale-95"
            >
              <Check className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Apply to All Brushes</span>
            </button>
            <button
              type="button"
              onClick={onResetCurrent}
              title="Reset stabilizer for this tool"
              className="min-h-[36px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-[11px] font-medium text-[#A8A8B6] hover:text-[#F4F4F6] flex items-center gap-1 transition active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
