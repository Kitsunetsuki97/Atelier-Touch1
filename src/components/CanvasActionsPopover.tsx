import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  Compass,
  FlipHorizontal2,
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
  SymmetryMode,
} from '../types/studio';

interface CanvasActionsPopoverProps {
  open: boolean;
  cleanMode?: boolean;
  onClose: () => void;
  ruler: RulerConfig;
  symmetry: SymmetryMode;
  perspective: PerspectiveGuideState;
  showGrid: boolean;
  mirrorView?: boolean;
  quickShapeEnabled: boolean;
  onUpdateRuler: (partial: Partial<RulerConfig>) => void;
  onResetRulerCenter: () => void;
  onChangeSymmetry: (mode: SymmetryMode) => void;
  onUpdatePerspective: (partial: Partial<PerspectiveGuideState>) => void;
  onResetPerspectivePoints: () => void;
  onToggleGrid: () => void;
  onToggleMirrorView?: () => void;
  onToggleQuickShape: () => void;
}

type GuideTab = 'guides' | 'symmetry' | 'ruler';

const SYMMETRY_MODES: { mode: SymmetryMode; short: string; desc: string }[] = [
  { mode: 'off', short: 'Off', desc: 'Freehand' },
  { mode: 'vertical', short: 'Vertical', desc: 'Left & right' },
  { mode: 'horizontal', short: 'Horizontal', desc: 'Top & bottom' },
  { mode: 'quadrant', short: '4× Quad', desc: 'Both axes' },
  { mode: 'radial', short: '8× Radial', desc: 'Mandala circle' },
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
  cleanMode = false,
  onClose,
  ruler,
  symmetry,
  perspective,
  showGrid,
  mirrorView = false,
  quickShapeEnabled,
  onUpdateRuler,
  onResetRulerCenter,
  onChangeSymmetry,
  onUpdatePerspective,
  onResetPerspectivePoints,
  onToggleGrid,
  onToggleMirrorView,
  onToggleQuickShape,
}) => {
  const [tab, setTab] = useState<GuideTab>('guides');
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const guidesOn = perspective.mode !== 'off' || showGrid || mirrorView;
  const symmetryOn = symmetry !== 'off';
  const rulerOn = ruler.showProportionBar || ruler.showEdgeRulers;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(8px,env(safe-area-inset-top,0px))] sm:items-start sm:justify-end sm:p-4 sm:pt-16 bg-black/15 sm:bg-transparent"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        {...fadeProps}
        role="dialog"
        aria-label={cleanMode ? 'Symmetry and grid settings' : 'Guides and ruler settings'}
        className={`w-full sm:w-[320px] max-h-[min(var(--studio-panel-max-h,76dvh),540px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-t-3xl rounded-b-none sm:rounded-3xl pb-[max(10px,env(safe-area-inset-bottom,0px))] sm:pb-0 bg-white/98 border border-b-0 sm:border-b border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-black/10">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#141418]">
              {cleanMode ? 'Symmetry & Grid' : 'Guides & Ruler'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close guides and ruler panel"
            className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {cleanMode ? (
          <div className="p-3.5 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { mode: 'off' as const, label: 'Off', desc: 'Freehand' },
                  { mode: 'vertical' as const, label: 'Mirror', desc: 'Left / right' },
                  { mode: 'radial' as const, label: 'Radial', desc: 'Mandala' },
                ]
              ).map(({ mode, label, desc }) => {
                const active = symmetry === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeSymmetry(mode)}
                    className={`min-h-[60px] px-2 py-2.5 rounded-2xl border text-center transition active:scale-[0.97] ${
                      active
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#141418]">{label}</div>
                    <div className="text-[10px] text-[#646472] mt-0.5 leading-tight">{desc}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={showGrid}
              onClick={onToggleGrid}
              className={`w-full min-h-[50px] px-3.5 rounded-2xl border flex items-center justify-between gap-2 transition active:scale-[0.98] ${
                showGrid
                  ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                  : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Grid3X3 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                <span className="text-[12.5px] font-semibold text-[#141418]">Grid Overlay</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  showGrid ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.08] text-[#52525E]'
                }`}
              >
                {showGrid ? 'On' : 'Off'}
              </span>
            </button>

            {onToggleMirrorView && (
              <button
                type="button"
                aria-pressed={mirrorView}
                onClick={onToggleMirrorView}
                className={`w-full min-h-[50px] px-3.5 rounded-2xl border flex items-center justify-between gap-2 transition active:scale-[0.98] ${
                  mirrorView
                    ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                    : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FlipHorizontal2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                  <span className="text-left">
                    <span className="block text-[12.5px] font-semibold text-[#141418] leading-tight">
                      Mirror Canvas
                    </span>
                    <span className="block text-[10.5px] text-[#646472] leading-tight">
                      Flip view to check proportions
                    </span>
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    mirrorView ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.08] text-[#52525E]'
                  }`}
                >
                  {mirrorView ? 'Flipped' : 'Normal'}
                </span>
              </button>
            )}
          </div>
        ) : (
        <>
        {/* Clean 3-Tab Switcher: Guides | Symmetry | Ruler (Zero Scroll) */}
        <div className="px-3.5 pt-2.5 pb-1">
          <div
            role="tablist"
            aria-label="Guides and ruler tabs"
            className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10"
          >
            {(
              [
                { id: 'guides' as const, label: 'Guides', icon: Compass, active: guidesOn },
                { id: 'symmetry' as const, label: 'Symmetry', icon: FlipHorizontal2, active: symmetryOn },
                { id: 'ruler' as const, label: 'Ruler', icon: Ruler, active: rulerOn },
              ]
            ).map((t) => {
              const Icon = t.icon;
              const selected = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(t.id)}
                  className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                    selected
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                  {t.active && !selected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E85D3F]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3.5 space-y-3 flex-1 min-h-0 overflow-y-auto">
          {/* TAB 1: PERSPECTIVE, GRID & AUTO-SHAPE */}
          {tab === 'guides' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#141418]">Perspective</span>
                  {perspective.mode !== 'off' && (
                    <button
                      type="button"
                      onClick={onResetPerspectivePoints}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      Reset VPs
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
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
                        className={`min-h-[40px] rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                          active
                            ? 'bg-[#E85D3F] text-white shadow-sm'
                            : 'text-[#52525E] hover:text-[#141418]'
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
                      className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        perspective.snapAssist
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                          : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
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
                        className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                          perspective.editingPoints
                            ? 'bg-sky-500/15 border-sky-600/60 text-[#141418]'
                            : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        <Move className="w-3.5 h-3.5 text-sky-600" />
                        <span>Move VPs</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Grid & Auto-Shape Toggles */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onToggleGrid}
                  className={`min-h-[48px] px-3 rounded-2xl border flex items-center justify-between gap-2 transition ${
                    showGrid
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Grid3X3 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-medium text-[#141418]">Grid</span>
                  </span>
                  <span className="font-mono text-[11px]">{showGrid ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleQuickShape}
                  title="Hold at end of a stroke to snap lines, smooth arcs, circles, ovals, and polygons. Drag to adjust, or touch a second finger to lock 15° angles and perfect shapes."
                  className={`min-h-[48px] px-3 rounded-2xl border flex items-center justify-between gap-2 transition ${
                    quickShapeEnabled
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Shapes className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-medium text-[#141418]">QuickShape</span>
                  </span>
                  <span className="font-mono text-[11px]">{quickShapeEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>

              {onToggleMirrorView && (
                <button
                  type="button"
                  aria-pressed={mirrorView}
                  onClick={onToggleMirrorView}
                  className={`w-full min-h-[48px] px-3 rounded-2xl border flex items-center justify-between gap-2 transition ${
                    mirrorView
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <FlipHorizontal2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-medium text-[#141418]">Mirror Canvas</span>
                  </span>
                  <span className="font-mono text-[11px]">{mirrorView ? 'On' : 'Off'}</span>
                </button>
              )}
            </>
          )}

          {/* TAB 2: SYMMETRY MIRROR */}
          {tab === 'symmetry' && (
            <div className="grid grid-cols-2 gap-2">
              {SYMMETRY_MODES.map(({ mode, short, desc }) => {
                const active = symmetry === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeSymmetry(mode)}
                    className={`min-h-[52px] px-3 py-2 rounded-2xl border text-left transition active:scale-[0.98] ${
                      mode === 'radial' ? 'col-span-2 flex items-center justify-between' : ''
                    } ${
                      active
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#141418]">{short}</div>
                    <div className="text-[10.5px] text-[#646472] leading-tight">{desc}</div>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 3: PROPORTION RULER & SCALE */}
          {tab === 'ruler' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateRuler({
                      showProportionBar: !ruler.showProportionBar,
                      snapToRuler: ruler.showProportionBar ? false : ruler.snapToRuler,
                    })
                  }
                  className={`min-h-[46px] px-3 rounded-2xl border flex items-center justify-between transition ${
                    ruler.showProportionBar
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span className="text-xs font-semibold text-[#141418]">Scale Bar</span>
                  <span className="font-mono text-[11px]">
                    {ruler.showProportionBar ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateRuler({ showEdgeRulers: !ruler.showEdgeRulers })}
                  className={`min-h-[46px] px-3 rounded-2xl border flex items-center justify-between transition ${
                    ruler.showEdgeRulers
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span className="text-xs font-semibold text-[#141418]">Edge Rulers</span>
                  <span className="font-mono text-[11px]">
                    {ruler.showEdgeRulers ? 'On' : 'Off'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
                {RULER_UNITS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onUpdateRuler({ unit: u.id })}
                    className={`min-h-[36px] rounded-lg text-[11px] font-mono font-medium transition ${
                      ruler.unit === u.id
                        ? 'bg-[#E85D3F] text-white'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>

              {ruler.unit === 'heads' && (
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Heads / Canvas</span>
                    <span className="font-mono tabular-nums text-[#C84023]">
                      {ruler.headsPerCanvas}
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

              <div className="grid grid-cols-7 gap-1">
                {RULER_DIVISIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onUpdateRuler({ divisions: d })}
                    className={`min-h-[36px] rounded-lg text-[11px] font-mono transition ${
                      ruler.divisions === d
                        ? 'bg-[#E85D3F] text-white font-semibold'
                        : 'bg-[#EEF0F4] text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateRuler({ showGoldenRatio: !ruler.showGoldenRatio })}
                  className={`flex-1 min-h-[40px] px-2 rounded-xl border text-[11px] font-medium transition whitespace-nowrap ${
                    ruler.showGoldenRatio
                      ? 'bg-amber-500/16 border-amber-600/50 text-amber-800'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  Golden φ
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateRuler({
                      showProportionBar: true,
                      snapToRuler: !ruler.snapToRuler,
                    })
                  }
                  className={`flex-1 min-h-[40px] px-2 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    ruler.snapToRuler
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <Magnet className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Snap</span>
                </button>

                {ruler.showProportionBar && (
                  <button
                    type="button"
                    onClick={onResetRulerCenter}
                    className="min-h-[40px] px-2.5 rounded-xl bg-black/[0.05] hover:bg-black/[0.1] text-[11px] font-medium text-[#52525E] hover:text-[#141418] whitespace-nowrap"
                  >
                    Center
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        </>
        )}
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
