import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  Compass,
  Grid3X3,
  Magnet,
  Move,
  Ruler,
  Shapes,
  X,
} from 'lucide-react';
import {
  PERSPECTIVE_LABELS,
  PerspectiveGuideState,
  PerspectiveMode,
  RulerConfig,
  RulerUnit,
  SYMMETRY_LABELS,
  SymmetryMode,
} from '../types/studio';

interface CanvasActionsPopoverProps {
  open: boolean;
  onClose: () => void;
  ruler: RulerConfig;
  symmetry: SymmetryMode;
  perspective: PerspectiveGuideState;
  showGrid: boolean;
  quickShapeEnabled: boolean;
  onUpdateRuler: (partial: Partial<RulerConfig>) => void;
  onResetRulerCenter: () => void;
  onChangeSymmetry: (mode: SymmetryMode) => void;
  onUpdatePerspective: (partial: Partial<PerspectiveGuideState>) => void;
  onResetPerspectivePoints: () => void;
  onToggleGrid: () => void;
  onToggleQuickShape: () => void;
}

type GuideTab = 'ruler' | 'guides';

const SYMMETRY_MODES: { mode: SymmetryMode; short: string; desc: string }[] = [
  { mode: 'off', short: 'Off', desc: 'Draw freely' },
  { mode: 'vertical', short: 'Vertical', desc: 'Mirror left & right' },
  { mode: 'horizontal', short: 'Horizontal', desc: 'Mirror top & bottom' },
  { mode: 'quadrant', short: '4× Quad', desc: 'Mirror both center axes' },
  { mode: 'radial', short: '8× Radial', desc: 'Circular mandala symmetry' },
];

const PERSPECTIVE_MODES: PerspectiveMode[] = ['off', '1pt', '2pt', '3pt', 'isometric'];
const RULER_UNITS: { id: RulerUnit; label: string }[] = [
  { id: 'heads', label: 'Heads' },
  { id: '%', label: '%' },
  { id: 'px', label: 'px' },
  { id: 'in', label: 'in' },
  { id: 'cm', label: 'cm' },
];
const RULER_DIVISIONS = [2, 3, 4, 5, 6, 8, 10];

export const CanvasActionsPopover: React.FC<CanvasActionsPopoverProps> = ({
  open,
  onClose,
  ruler,
  symmetry,
  perspective,
  showGrid,
  quickShapeEnabled,
  onUpdateRuler,
  onResetRulerCenter,
  onChangeSymmetry,
  onUpdatePerspective,
  onResetPerspectivePoints,
  onToggleGrid,
  onToggleQuickShape,
}) => {
  const [tab, setTab] = useState<GuideTab>('guides');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const rulerOn = ruler.showProportionBar || ruler.showEdgeRulers;
  const guidesOn = symmetry !== 'off' || perspective.mode !== 'off' || showGrid;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16 bg-black/10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        role="dialog"
        aria-label="Guides and ruler settings"
        className="w-full max-w-[356px] sm:w-[320px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col max-h-[56dvh] sm:max-h-[64dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F6]">
              Guides &amp; Ruler
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close guides and ruler panel"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Focused 2-Tab Bar: Guides | Ruler */}
        <div className="px-4 py-2 border-b border-white/8">
          <div
            role="tablist"
            aria-label="Guides and ruler tabs"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#121215] border border-white/8"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'guides'}
              onClick={() => setTab('guides')}
              className={`min-h-[44px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                tab === 'guides'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Guides{guidesOn ? ' · On' : ''}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ruler'}
              onClick={() => setTab('ruler')}
              className={`min-h-[44px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                tab === 'ruler'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>Ruler{rulerOn ? ' · On' : ''}</span>
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* TAB 1: PROPORTION RULER & SCALE */}
          {tab === 'ruler' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F4F4F6]">
                  Proportion Scale &amp; Rulers
                </span>
                {ruler.showProportionBar && (
                  <button
                    type="button"
                    onClick={onResetRulerCenter}
                    className="text-[11px] text-[#9898A6] hover:text-[#F4F4F6]"
                  >
                    Center Ruler
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRuler({
                      showProportionBar: !ruler.showProportionBar,
                      snapToRuler: ruler.showProportionBar ? false : ruler.snapToRuler,
                    })
                  }
                  className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition ${
                    ruler.showProportionBar
                      ? 'bg-[#E85D3F]/20 border-[#E85D3F]/65 text-[#F4F4F6]'
                      : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#F4F4F6]">Proportion Bar</div>
                  <div className="text-[10px] text-[#9898A6]">
                    {ruler.showProportionBar ? 'On · drag to measure' : 'Movable scale & caliper'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateRuler({ showEdgeRulers: !ruler.showEdgeRulers })}
                  className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition ${
                    ruler.showEdgeRulers
                      ? 'bg-[#E85D3F]/20 border-[#E85D3F]/65 text-[#F4F4F6]'
                      : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#F4F4F6]">Edge Rulers</div>
                  <div className="text-[10px] text-[#9898A6]">
                    {ruler.showEdgeRulers ? 'On · top & left scale' : 'Top & left canvas scale'}
                  </div>
                </button>
              </div>

              <div className="space-y-2.5 rounded-xl bg-white/[0.03] border border-white/8 p-3">
                <div>
                  <div className="text-[11px] text-[#9898A6] mb-1">Scale Unit</div>
                  <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#121215]">
                    {RULER_UNITS.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => onUpdateRuler({ unit: u.id })}
                        className={`min-h-[34px] rounded-md text-[11px] font-mono font-medium transition ${
                          ruler.unit === u.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {u.label}
                      </button>
                    ))}
                  </div>
                </div>

                {ruler.unit === 'heads' && (
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#9898A6]">Figure Proportion (Heads / Canvas)</span>
                      <span className="font-mono tabular-nums text-[#E85D3F]">
                        {ruler.headsPerCanvas} heads
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={12}
                      step={1}
                      value={ruler.headsPerCanvas}
                      onChange={(e) => onUpdateRuler({ headsPerCanvas: Number(e.target.value) })}
                      aria-label="Heads per canvas height"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                )}

                <div>
                  <div className="text-[11px] text-[#9898A6] mb-1">Equal Divisions</div>
                  <div className="grid grid-cols-7 gap-1">
                    {RULER_DIVISIONS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onUpdateRuler({ divisions: d })}
                        className={`min-h-[34px] rounded-lg text-[11px] font-mono transition ${
                          ruler.divisions === d
                            ? 'bg-[#E85D3F] text-white font-semibold'
                            : 'bg-white/[0.05] text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdateRuler({ showGoldenRatio: !ruler.showGoldenRatio })}
                    className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition ${
                      ruler.showGoldenRatio
                        ? 'bg-amber-400/18 border-amber-400/55 text-amber-200'
                        : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                    }`}
                  >
                    Golden Ratio φ
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateRuler({
                        showProportionBar: true,
                        snapToRuler: !ruler.snapToRuler,
                      })
                    }
                    className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition ${
                      ruler.snapToRuler
                        ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                        : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Magnet className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Snap Edge</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PERSPECTIVE, SYMMETRY, GRID & AUTO-SHAPE */}
          {tab === 'guides' && (
            <div className="space-y-4">
              {/* Perspective */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F4F4F6]">Perspective Guides</span>
                  {perspective.mode !== 'off' && (
                    <button
                      type="button"
                      onClick={onResetPerspectivePoints}
                      className="text-[11px] text-[#9898A6] hover:text-[#F4F4F6]"
                    >
                      Reset VPs
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#121215] border border-white/8">
                  {PERSPECTIVE_MODES.map((pm) => {
                    const active = perspective.mode === pm;
                    const shortLabel =
                      pm === 'off'
                        ? 'Off'
                        : pm === '1pt'
                        ? '1-Pt'
                        : pm === '2pt'
                        ? '2-Pt'
                        : pm === '3pt'
                        ? '3-Pt'
                        : 'Iso';
                    return (
                      <button
                        key={pm}
                        type="button"
                        onClick={() =>
                          onUpdatePerspective({
                            mode: pm,
                            editingPoints: pm === 'off' ? false : perspective.editingPoints,
                          })
                        }
                        title={PERSPECTIVE_LABELS[pm]}
                        className={`min-h-[38px] rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                          active
                            ? 'bg-[#E85D3F] text-white shadow-sm'
                            : 'text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>

                {perspective.mode !== 'off' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePerspective({ snapAssist: !perspective.snapAssist })
                      }
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        perspective.snapAssist
                          ? 'bg-[#E85D3F]/20 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <Magnet className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Snap Lines</span>
                    </button>

                    {perspective.mode !== 'isometric' && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdatePerspective({ editingPoints: !perspective.editingPoints });
                          if (!perspective.editingPoints) onClose();
                        }}
                        className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                          perspective.editingPoints
                            ? 'bg-[#3898E8]/22 border-[#3898E8]/70 text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Move className="w-3.5 h-3.5 text-[#3898E8]" />
                        <span>Move VPs</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Symmetry */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F4F4F6]">Symmetry Mirror</span>
                  <span className="text-[11px] text-[#9898A6]">{SYMMETRY_LABELS[symmetry]}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SYMMETRY_MODES.map(({ mode, short, desc }) => {
                    const active = symmetry === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeSymmetry(mode)}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition ${
                          mode === 'radial' ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[#E85D3F]/18 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#F4F4F6]">{short}</div>
                        <div className="text-[10.5px] text-[#9898A6] leading-tight">{desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Grid & QuickShape */}
              <div className="pt-3 border-t border-white/8 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onToggleGrid}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                    showGrid
                      ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                      : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Grid3X3 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-medium text-[#F4F4F6]">Grid</span>
                  </span>
                  <span className="font-mono text-[11px]">{showGrid ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleQuickShape}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                    quickShapeEnabled
                      ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                      : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Shapes className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-medium text-[#F4F4F6]">Shapes</span>
                  </span>
                  <span className="font-mono text-[11px]">{quickShapeEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>
          )}

        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
