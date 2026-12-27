import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  LayoutPanelLeft,
  Magnet,
  Maximize2,
  Monitor,
  Move,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  FloatingDockAnchor,
  FloatingLayoutConfig,
  FloatingWidgetId,
  FloatingWidgetLayout,
  ResizableControlId,
  UiElementScales,
  WorkspaceLayoutMode,
} from '../types/studio';
import { DOCK_ANCHOR_LABELS } from '../utils/floatingLayout';
import { WORKSPACE_MODE_OPTIONS } from '../utils/adaptiveLayout';

interface FloatingLayoutEditorProps {
  open: boolean;
  layout: FloatingLayoutConfig;
  uiScales: UiElementScales;
  selectedWidget: FloatingWidgetId;
  snapEnabled: boolean;
  workspaceLayoutMode: WorkspaceLayoutMode;
  detectedFormFactorLabel: string;
  desktopStudioRail: boolean;
  onSelectWidget: (id: FloatingWidgetId) => void;
  onUpdateWidget: (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => void;
  onApplyScaleToTargets: (targets: ResizableControlId[], scale: number) => void;
  onApplyStandardPreset: (preset: 'classic' | 'thumb' | 'left' | 'top') => void;
  onToggleSnap: () => void;
  onChangeWorkspaceMode: (mode: WorkspaceLayoutMode) => void;
  onToggleDesktopStudioRail: () => void;
  onResetLayout: () => void;
  onDone: () => void;
}

const WIDGET_TABS: { id: Exclude<FloatingWidgetId, 'assist'>; label: string }[] = [
  { id: 'layers', label: 'Layers' },
  { id: 'colors', label: 'Colors' },
  { id: 'dock', label: 'Tool Bar' },
];

const RESIZABLE_CONTROLS: { id: ResizableControlId; label: string }[] = [
  { id: 'dock', label: 'Tool Bar' },
  { id: 'sliders', label: 'Sliders' },
  { id: 'colors', label: 'Colors' },
  { id: 'topbar', label: 'Top Bar' },
  { id: 'layers', label: 'Layers' },
];

const ALL_CONTROL_IDS: ResizableControlId[] = RESIZABLE_CONTROLS.map((c) => c.id);

const DOCK_GRID: { anchor: FloatingDockAnchor; short: string; title: string }[] = [
  { anchor: 'top-left', short: 'TL', title: 'Dock Top Left' },
  { anchor: 'top-center', short: 'Top', title: 'Dock Top Center' },
  { anchor: 'top-right', short: 'TR', title: 'Dock Top Right' },
  { anchor: 'left-center', short: 'Left', title: 'Dock Left Edge' },
  { anchor: 'free', short: 'Free', title: 'Free Floating Position' },
  { anchor: 'right-center', short: 'Right', title: 'Dock Right Edge' },
  { anchor: 'bottom-left', short: 'BL', title: 'Dock Bottom Left' },
  { anchor: 'bottom-center', short: 'Bottom', title: 'Dock Bottom Center' },
  { anchor: 'bottom-right', short: 'BR', title: 'Dock Bottom Right' },
];

const SIZE_PRESETS: { label: string; value: number }[] = [
  { label: 'S', value: 0.9 },
  { label: 'M', value: 1.05 },
  { label: 'L', value: 1.25 },
  { label: 'XL', value: 1.45 },
  { label: 'XXL', value: 1.65 },
];

export const FloatingLayoutEditor: React.FC<FloatingLayoutEditorProps> = ({
  open,
  layout,
  uiScales,
  selectedWidget,
  snapEnabled,
  workspaceLayoutMode,
  detectedFormFactorLabel,
  desktopStudioRail,
  onSelectWidget,
  onUpdateWidget,
  onApplyScaleToTargets,
  onApplyStandardPreset,
  onToggleSnap,
  onChangeWorkspaceMode,
  onToggleDesktopStudioRail,
  onResetLayout,
  onDone,
}) => {
  const [selectedSizeTargets, setSelectedSizeTargets] = useState<ResizableControlId[]>(
    () => ALL_CONTROL_IDS
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onDone]);

  const activeId: Exclude<FloatingWidgetId, 'assist'> =
    selectedWidget === 'assist' ? 'layers' : selectedWidget;
  const active = layout[activeId];

  const getScaleForControl = (id: ResizableControlId): number => {
    if (id === 'topbar') return uiScales.topbar || 1;
    if (id === 'sliders') return uiScales.sliders || 1;
    if (id === 'steady') return uiScales.steady || 1;
    return layout[id]?.scale || 1;
  };

  const allSelected = selectedSizeTargets.length === ALL_CONTROL_IDS.length;
  const avgScale =
    selectedSizeTargets.length > 0
      ? selectedSizeTargets.reduce((sum, id) => sum + getScaleForControl(id), 0) /
        selectedSizeTargets.length
      : active.scale || 1;
  const scalePct = Math.round(avgScale * 100);

  const toggleSizeTarget = (id: ResizableControlId) => {
    setSelectedSizeTargets((prev) => {
      // When everything is selected, tapping a single bar focuses just that bar for 1-tap resizing
      if (prev.length === ALL_CONTROL_IDS.length) {
        return [id];
      }
      if (prev.includes(id)) {
        // Keep at least one item selected so the slider is always actionable
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
    if (id === 'layers' || id === 'colors' || id === 'dock') {
      onSelectWidget(id);
    }
  };

  const handleSelectAllOrOne = () => {
    if (allSelected) {
      setSelectedSizeTargets([activeId]);
    } else {
      setSelectedSizeTargets(ALL_CONTROL_IDS);
    }
  };

  const applyScale = (nextScale: number) => {
    const targets = selectedSizeTargets.length > 0 ? selectedSizeTargets : [activeId];
    onApplyScaleToTargets(targets, nextScale);
  };

  const selectionSummary = allSelected
    ? `All ${ALL_CONTROL_IDS.length} selected`
    : selectedSizeTargets.length === 1
    ? `${RESIZABLE_CONTROLS.find((c) => c.id === selectedSizeTargets[0])?.label ?? '1'} only`
    : `${selectedSizeTargets.length} selected`;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center p-3 pl-[max(10px,env(safe-area-inset-left,0px))] pr-[max(10px,env(safe-area-inset-right,0px))] pt-[max(10px,env(safe-area-inset-top,0px))] pb-[max(10px,env(safe-area-inset-bottom,0px))]"
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Arrange, dock, and resize floating controls"
        className="pointer-events-auto w-full max-w-[min(var(--studio-panel-max-w,352px),calc(100vw-20px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[min(var(--studio-panel-max-h,80dvh),620px)] [@media(max-height:500px)]:max-h-[calc(100dvh-20px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-2xl bg-white/98 border border-black/12 shadow-2xl text-[#141418] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-tight truncate text-[#141418]">
                Layout &amp; Control Sizing
              </div>
              <div className="text-[10.5px] text-[#52525E] leading-tight">
                {detectedFormFactorLabel} · Resize one, several, or all
              </div>
            </div>
          </div>
        </div>

        <div className="p-3.5 space-y-3.5 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* Size Everything or Multi-Select */}
          <div className="space-y-2.5 pb-3 border-b border-black/10">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#141418]">
                <Maximize2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Resize Controls</span>
              </span>
              <button
                type="button"
                onClick={handleSelectAllOrOne}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition active:scale-95 ${
                  allSelected
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'bg-[#EEF0F4] text-[#3C3C46] hover:bg-black/[0.08]'
                }`}
              >
                {allSelected ? 'All Selected' : 'Select All'}
              </button>
            </div>

            {/* Multi-select chips for every interactive floating control */}
            <div className="grid grid-cols-3 gap-1.5">
              {RESIZABLE_CONTROLS.map((ctrl) => {
                const checked = selectedSizeTargets.includes(ctrl.id);
                const ctrlPct = Math.round(getScaleForControl(ctrl.id) * 100);
                return (
                  <button
                    key={ctrl.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleSizeTarget(ctrl.id)}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition active:scale-95 flex flex-col justify-center ${
                      checked
                        ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418] shadow-xs'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:bg-black/[0.05]'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-1 w-full">
                      <span className="text-[11.5px] font-semibold leading-tight truncate">
                        {ctrl.label}
                      </span>
                      {checked && <Check className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#52525E] leading-tight">
                      {ctrlPct}%
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Presets + Live Slider */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#52525E]">{selectionSummary}</span>
                <span className="text-[12px] font-mono font-semibold tabular-nums text-[#141418]">
                  {scalePct}%
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1">
                {SIZE_PRESETS.map((preset) => {
                  const isMatch = Math.abs(avgScale - preset.value) < 0.04;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyScale(preset.value)}
                      className={`min-h-[34px] rounded-lg text-[11px] font-mono font-semibold transition active:scale-95 ${
                        isMatch
                          ? 'bg-[#E85D3F] text-white shadow-xs'
                          : 'bg-black/[0.06] text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <input
                type="range"
                min={75}
                max={180}
                step={5}
                value={Math.min(180, Math.max(75, scalePct))}
                aria-label={`Resize ${selectionSummary}`}
                onChange={(e) => applyScale(Number(e.target.value) / 100)}
                className="w-full h-7 accent-[#E85D3F] cursor-pointer"
              />
              <p className="text-[10.5px] text-[#646472] leading-snug">
                Nearby controls auto-shift or lift when enlarged so buttons never crowd or overlap.
              </p>
            </div>
          </div>

          {/* Dock Position (Layers / Colors / Tool Bar) */}
          <div className="space-y-2 pb-3 border-b border-black/10">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#3C3C46]">Dock Position</span>
              <span className="text-[10.5px] font-mono text-[#C84023]">
                {DOCK_ANCHOR_LABELS[active.dock]}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
              {WIDGET_TABS.map((tab) => {
                const isSelected = activeId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectWidget(tab.id)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-semibold transition ${
                      isSelected
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[#EEF0F4] border border-black/10">
              {DOCK_GRID.map((cell) => {
                const isActive = active.dock === cell.anchor;
                return (
                  <button
                    key={cell.anchor}
                    type="button"
                    title={cell.title}
                    onClick={() => {
                      const patch: Partial<FloatingWidgetLayout> = { dock: cell.anchor };
                      if (cell.anchor === 'top-center' || cell.anchor === 'bottom-center') {
                        patch.x = 0.5;
                      } else if (cell.anchor === 'left-center' || cell.anchor === 'right-center') {
                        patch.y = 0.5;
                      }
                      onUpdateWidget(activeId, patch);
                    }}
                    className={`min-h-[34px] rounded-lg border text-[11px] font-medium transition active:scale-95 ${
                      isActive
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#C84023] font-semibold shadow-sm'
                        : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418] hover:bg-black/[0.04]'
                    }`}
                  >
                    {cell.short}
                  </button>
                );
              })}
            </div>

            {/* 1-Tap Standard Layouts */}
            <div className="space-y-1.5 pt-1">
              <span className="text-[10.5px] font-semibold text-[#52525E]">Standard Layouts</span>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'thumb' as const, label: 'Thumb', title: 'Right-hand thumb reach' },
                    { id: 'classic' as const, label: 'Classic', title: 'Layers top-right, colors bottom-right' },
                    { id: 'left' as const, label: 'Left', title: 'Left-handed thumb reach' },
                    { id: 'top' as const, label: 'Top', title: 'Layers top-left, colors top-right' },
                  ]
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.title}
                    onClick={() => onApplyStandardPreset(preset.id)}
                    className="min-h-[34px] px-1 rounded-lg bg-white hover:bg-[#E85D3F]/10 hover:border-[#E85D3F] border border-black/10 text-[10.5px] font-semibold text-[#3C3C46] hover:text-[#C84023] transition active:scale-95"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSnap}
              className="w-full min-h-[34px] px-2.5 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center justify-between text-left transition"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#141418]">
                <Magnet className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Auto-Snap When Dragging</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                  snapEnabled ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.08] text-[#52525E]'
                }`}
              >
                {snapEnabled ? 'On' : 'Off'}
              </span>
            </button>
            {!snapEnabled && (
              <p className="text-[10px] text-[#646472] leading-snug px-0.5">
                Drag locked bars along their edge to position them, or pull away to float freely.
              </p>
            )}
          </div>

          {/* Adaptive Device Profile Switcher (Phone / Tablet / Desktop PWA) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#3C3C46]">Device Layout Mode</span>
              <span className="text-[10.5px] font-mono text-[#C84023]">
                {detectedFormFactorLabel}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
              {WORKSPACE_MODE_OPTIONS.map((opt) => {
                const isSelected = workspaceLayoutMode === opt.id;
                const Icon =
                  opt.id === 'auto'
                    ? Sparkles
                    : opt.id === 'phone'
                    ? Smartphone
                    : opt.id === 'tablet'
                    ? Tablet
                    : Monitor;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.desc}
                    onClick={() => onChangeWorkspaceMode(opt.id)}
                    className={`min-h-[38px] rounded-lg text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 transition ${
                      isSelected
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onToggleDesktopStudioRail}
              className="w-full min-h-[34px] px-2.5 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center justify-between text-left transition"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#141418]">
                <LayoutPanelLeft className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Desktop Quick-Access Rail</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                  desktopStudioRail ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.08] text-[#52525E]'
                }`}
              >
                {desktopStudioRail ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-black/10 bg-[#F6F7F9] shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedSizeTargets(ALL_CONTROL_IDS);
              onResetLayout();
            }}
            className="min-h-[38px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-xs font-medium text-[#3C3C46] flex items-center gap-1.5 transition active:scale-95"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onDone}
            className="min-h-[38px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition active:scale-95"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
