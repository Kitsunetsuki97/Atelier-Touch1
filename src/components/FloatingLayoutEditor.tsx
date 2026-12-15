import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { Check, LayoutPanelLeft, Magnet, Monitor, Move, RotateCcw, Smartphone, Sparkles, Tablet } from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  FloatingDockAnchor,
  FloatingLayoutConfig,
  FloatingWidgetId,
  FloatingWidgetLayout,
  WorkspaceLayoutMode,
} from '../types/studio';
import { DOCK_ANCHOR_LABELS } from '../utils/floatingLayout';
import { WORKSPACE_MODE_OPTIONS } from '../utils/adaptiveLayout';

interface FloatingLayoutEditorProps {
  open: boolean;
  layout: FloatingLayoutConfig;
  selectedWidget: FloatingWidgetId;
  snapEnabled: boolean;
  workspaceLayoutMode: WorkspaceLayoutMode;
  detectedFormFactorLabel: string;
  desktopStudioRail: boolean;
  onSelectWidget: (id: FloatingWidgetId) => void;
  onUpdateWidget: (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => void;
  onApplyScaleToAll: (scale: number) => void;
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
  { label: 'S', value: 0.85 },
  { label: 'M', value: 1 },
  { label: 'L', value: 1.2 },
];

export const FloatingLayoutEditor: React.FC<FloatingLayoutEditorProps> = ({
  open,
  layout,
  selectedWidget,
  snapEnabled,
  workspaceLayoutMode,
  detectedFormFactorLabel,
  desktopStudioRail,
  onSelectWidget,
  onUpdateWidget,
  onApplyScaleToAll,
  onToggleSnap,
  onChangeWorkspaceMode,
  onToggleDesktopStudioRail,
  onResetLayout,
  onDone,
}) => {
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
  const scalePct = Math.round((active.scale || 1) * 100);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center p-4"
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Arrange, dock, and resize floating controls"
        className="pointer-events-auto w-full max-w-[348px] max-h-[88dvh] flex flex-col rounded-2xl bg-[#18181D]/96 backdrop-blur-2xl border border-white/15 shadow-2xl text-[#F4F4F6] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-tight truncate">
                Adaptive Workspace &amp; Layout
              </div>
              <div className="text-[10.5px] text-[#A8A8B6] leading-tight">
                Active: {detectedFormFactorLabel} · Drag any glowing widget
              </div>
            </div>
          </div>
        </div>

        <div className="p-3.5 space-y-3.5 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* Adaptive Device Profile Switcher (Phone / Tablet / Desktop PWA) */}
          <div className="space-y-2 pb-3 border-b border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#D4D4DE]">Device Layout Mode</span>
              <span className="text-[10.5px] font-mono text-[#E85D3F]">
                {detectedFormFactorLabel}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/30 border border-white/8">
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
                        : 'text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/[0.06]'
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
              className="w-full min-h-[36px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between text-left transition"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#E4E4EC]">
                <LayoutPanelLeft className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Desktop Quick-Access Rail</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                  desktopStudioRail ? 'bg-[#E85D3F] text-white' : 'bg-white/10 text-[#9898A6]'
                }`}
              >
                {desktopStudioRail ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {/* Widget Selector Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/30 border border-white/8">
            {WIDGET_TABS.map((tab) => {
              const isSelected = activeId === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectWidget(tab.id)}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/[0.06]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 3x3 Visual Screen Dock Pad */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#D4D4DE]">Dock Position</span>
              <span className="text-[10.5px] font-mono text-[#E85D3F]">
                {DOCK_ANCHOR_LABELS[active.dock]}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-black/28 border border-white/8">
              {DOCK_GRID.map((cell) => {
                const isActive = active.dock === cell.anchor;
                return (
                  <button
                    key={cell.anchor}
                    type="button"
                    title={cell.title}
                    onClick={() => onUpdateWidget(activeId, { dock: cell.anchor })}
                    className={`min-h-[36px] rounded-lg border text-[11px] font-medium transition active:scale-95 ${
                      isActive
                        ? 'bg-[#E85D3F]/22 border-[#E85D3F] text-white shadow-sm'
                        : 'bg-white/[0.04] border-white/8 text-[#9E9EAE] hover:text-[#F4F4F6] hover:bg-white/[0.09]'
                    }`}
                  >
                    {cell.short}
                  </button>
                );
              })}
            </div>

            {/* Snap-to-Edges Toggle */}
            <button
              type="button"
              onClick={onToggleSnap}
              className="w-full min-h-[36px] px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between text-left transition"
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#E4E4EC]">
                <Magnet className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Snap to Corners &amp; Edges</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                  snapEnabled ? 'bg-[#E85D3F] text-white' : 'bg-white/10 text-[#9898A6]'
                }`}
              >
                {snapEnabled ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {/* Size Control */}
          <div className="space-y-2 pt-2.5 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#D4D4DE]">Button Size</span>
              <div className="flex items-center gap-1">
                {SIZE_PRESETS.map((preset) => {
                  const isMatch = Math.abs(active.scale - preset.value) < 0.03;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdateWidget(activeId, { scale: preset.value })}
                      className={`w-7 h-6 rounded-md text-[10.5px] font-mono font-semibold transition ${
                        isMatch
                          ? 'bg-[#E85D3F] text-white'
                          : 'bg-white/[0.06] text-[#A0A0AE] hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <span className="ml-1 min-w-[36px] text-right text-[11px] font-mono tabular-nums text-[#F4F4F6]">
                  {scalePct}%
                </span>
              </div>
            </div>

            <input
              type="range"
              min={75}
              max={135}
              step={5}
              value={scalePct}
              aria-label="Floating control size percentage"
              onChange={(e) =>
                onUpdateWidget(activeId, { scale: Number(e.target.value) / 100 })
              }
              className="w-full accent-[#E85D3F] cursor-pointer"
            />

            <button
              type="button"
              onClick={() => onApplyScaleToAll(active.scale)}
              className="w-full min-h-[34px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/8 text-[11px] font-medium text-[#D6D6E2] transition active:scale-[0.99]"
            >
              Apply {scalePct}% Size to All Floating Controls
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-white/10 bg-black/20 shrink-0">
          <button
            type="button"
            onClick={onResetLayout}
            className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#D0D0DC] flex items-center gap-1.5 transition active:scale-95"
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
