import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  Accessibility,
  BookOpen,
  ChevronDown,
  Clipboard,
  ClipboardCopy,
  Download,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Hand,
  Layers,
  MousePointer2,
  PenTool,
  Scissors,
  Sliders,
  Sparkles,
  Vibrate,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AccessibilityTextScale,
  InterfacePrefs,
  ModifyButtonAction,
  SPenButtonAction,
  SPenPalmMode,
  TouchHoldAction,
} from '../types/studio';
import {
  playStudioCue,
  speakAccessibilityText,
  stopAccessibilitySpeech,
} from '../utils/feedbackAudio';
import { triggerSPenHaptic } from '../utils/sPenUtils';
import { SPenPressureCurveEditor } from './SPenPressureCurveEditor';

interface ActionsPopoverProps {
  open: boolean;
  initialTab?: ActionsTab;
  onClose: () => void;
  canvasSize: { width: number; height: number };
  layersCount: number;
  hasClipboard: boolean;
  hasSelection: boolean;
  mirrorView: boolean;
  pageAssistEnabled?: boolean;
  fingerPointerEnabled: boolean;
  prefs: InterfacePrefs;
  onCut: () => void;
  onCopy: () => void;
  onCopyCanvas: () => void;
  onPaste: () => void;
  onOpenFingerOffset: () => void;
  onOpenLayoutEditor: () => void;
  onFlipHorizontal: () => void;
  onFlipVertical: () => void;
  onToggleMirrorView: () => void;
  onTogglePageAssist?: () => void;
  onQuickExportPng: () => void;
  onOpenExportModal: () => void;
  onUpscaleCanvas2x: () => void;
  onUpdatePrefs: (partial: Partial<InterfacePrefs>) => void;
}

export type ActionsTab = 'canvas' | 'prefs' | 'spen' | 'access';

const QUICK_ACTION_OPTIONS: { id: Exclude<ModifyButtonAction, 'clear-layer'>; label: string }[] = [
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'eyedropper', label: 'Eyedropper' },
  { id: 'copypaste', label: 'Copy/Paste' },
];

const SPEN_PALM_OPTIONS: { id: SPenPalmMode; label: string; sub: string }[] = [
  { id: 'off', label: 'Pen + Finger', sub: 'Both draw' },
  { id: 'palm-reject', label: 'Palm Reject', sub: 'S Pen only' },
  { id: 'finger-pan', label: 'Finger Pan', sub: '1-finger move' },
];

const SPEN_BUTTON_OPTIONS: { id: SPenButtonAction; label: string }[] = [
  { id: 'hold-eraser', label: 'Hold to Erase' },
  { id: 'toggle-eraser', label: 'Switch Eraser' },
  { id: 'eyedropper', label: 'Eyedropper' },
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'undo', label: 'Undo' },
  { id: 'color-picker', label: 'Color Picker' },
  { id: 'off', label: 'Off' },
];

const SPEN_DOUBLE_PRESS_OPTIONS: {
  id: Exclude<SPenButtonAction, 'hold-eraser'>;
  label: string;
}[] = [
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'toggle-eraser', label: 'Eraser' },
  { id: 'undo', label: 'Undo' },
  { id: 'eyedropper', label: 'Dropper' },
  { id: 'color-picker', label: 'Colors' },
  { id: 'off', label: 'Off' },
];

export const ActionsPopover: React.FC<ActionsPopoverProps> = ({
  open,
  initialTab,
  onClose,
  canvasSize,
  layersCount,
  hasClipboard,
  hasSelection,
  mirrorView,
  pageAssistEnabled = false,
  fingerPointerEnabled,
  prefs,
  onCut,
  onCopy,
  onCopyCanvas,
  onPaste,
  onOpenFingerOffset,
  onOpenLayoutEditor,
  onFlipHorizontal,
  onFlipVertical,
  onToggleMirrorView,
  onTogglePageAssist,
  onQuickExportPng,
  onOpenExportModal,
  onUpscaleCanvas2x,
  onUpdatePrefs,
}) => {
  const [tab, setTab] = useState<ActionsTab>(initialTab ?? 'canvas');
  const [canvasFlipOpen, setCanvasFlipOpen] = useState(false);
  const [gesturesExpanded, setGesturesExpanded] = useState(false);

  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
    }
    if (!open) {
      setCanvasFlipOpen(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const canUpscale = canvasSize.width < 3200 && canvasSize.height < 3200;
  const effectiveQuickAction: Exclude<ModifyButtonAction, 'clear-layer'> =
    prefs.modifyAction === 'clear-layer' ? 'quickmenu' : prefs.modifyAction;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-start sm:p-4 sm:pt-16 bg-black/10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-left')}
        role="dialog"
        aria-label="Studio settings and canvas actions"
        className="w-full max-w-[356px] sm:w-[324px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col max-h-[58dvh] sm:max-h-[66dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F6]">Studio Settings</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Streamlined 4-Tab Bar: Canvas | Prefs | S Pen | Access */}
        <div className="px-3.5 py-2 border-b border-white/8">
          <div
            role="tablist"
            aria-label="Studio settings categories"
            className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#121215] border border-white/8"
          >
            {(
              [
                { id: 'canvas', label: 'Canvas', icon: Frame },
                { id: 'prefs', label: 'Prefs', icon: Sliders },
                { id: 'spen', label: 'S Pen', icon: PenTool },
                { id: 'access', label: 'Access', icon: Accessibility },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`min-h-[44px] px-1.5 rounded-lg text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 transition whitespace-nowrap ${
                    active
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* CANVAS TAB: Flip, Mirror View, Clipboard, Export & Resolution */}
          {tab === 'canvas' && (
            <div className="space-y-4">
              {/* Flip & Mirror Check */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#F4F4F6]">Flip &amp; View</div>

                {/* Single Unified Flip Canvas Button */}
                <div className="rounded-xl bg-white/[0.04] border border-white/8 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCanvasFlipOpen((prev) => !prev)}
                    aria-expanded={canvasFlipOpen}
                    className="w-full min-h-[48px] px-3.5 hover:bg-white/[0.06] text-xs font-medium text-[#F4F4F6] flex items-center justify-between transition"
                  >
                    <span className="flex items-center gap-2.5">
                      <FlipHorizontal2 className="w-4 h-4 text-[#E85D3F]" />
                      <span>Flip Canvas</span>
                    </span>
                    <span className="flex items-center gap-1 text-[11px] text-[#A8A8B6]">
                      <span>{canvasFlipOpen ? 'Choose' : 'H / V'}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          canvasFlipOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {canvasFlipOpen && (
                    <div className="px-2.5 pb-2.5 pt-1 border-t border-white/8 grid grid-cols-2 gap-1.5 bg-[#121215]/70">
                      <button
                        type="button"
                        onClick={() => {
                          onFlipHorizontal();
                          setCanvasFlipOpen(false);
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition active:scale-95"
                      >
                        <FlipHorizontal2 className="w-4 h-4 text-[#E85D3F]" />
                        <span>Left / Right</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onFlipVertical();
                          setCanvasFlipOpen(false);
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition active:scale-95"
                      >
                        <FlipVertical2 className="w-4 h-4 text-[#E85D3F]" />
                        <span>Up / Down</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Mirror View (non-destructive check) */}
                <button
                  type="button"
                  aria-pressed={mirrorView}
                  onClick={onToggleMirrorView}
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6]">Mirror View</div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Flip preview horizontally to check proportions without editing pixels
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold shrink-0 ${
                      mirrorView ? 'bg-[#E85D3F] text-white' : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {mirrorView ? 'On' : 'Off'}
                  </span>
                </button>

                {/* Page Assist (multi-page sketchbook / storyboard bar) */}
                {onTogglePageAssist && (
                  <button
                    type="button"
                    aria-pressed={pageAssistEnabled}
                    onClick={() => {
                      onTogglePageAssist();
                      if (!pageAssistEnabled) onClose();
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                        <span>Page Assist</span>
                      </div>
                      <div className="text-[10.5px] text-[#A8A8B6]">
                        Turn layers into multi-page sketchbook, comic, or storyboard spreads
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold shrink-0 ${
                        pageAssistEnabled
                          ? 'bg-[#E85D3F] text-white'
                          : 'bg-white/10 text-[#A8A8B6]'
                      }`}
                    >
                      {pageAssistEnabled ? 'On' : 'Off'}
                    </span>
                  </button>
                )}
              </div>

              {/* Clipboard */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F4F4F6]">Clipboard</span>
                  <span className="text-[11px] text-[#A8A8B6]">
                    {hasSelection ? 'Targets Selection' : 'Targets Active Layer'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onCut();
                      onClose();
                    }}
                    className="min-h-[46px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center gap-2 transition active:scale-95"
                  >
                    <Scissors className="w-4 h-4 text-[#E85D3F]" />
                    <span>Cut</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onCopy();
                      onClose();
                    }}
                    className="min-h-[46px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center gap-2 transition active:scale-95"
                  >
                    <ClipboardCopy className="w-4 h-4 text-[#E85D3F]" />
                    <span>Copy</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onCopyCanvas();
                      onClose();
                    }}
                    className="min-h-[46px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center gap-2 transition active:scale-95"
                  >
                    <Layers className="w-4 h-4 text-[#A8A8B6]" />
                    <span>Copy Canvas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onPaste();
                      onClose();
                    }}
                    disabled={!hasClipboard}
                    className="min-h-[46px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-35 border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center gap-2 transition active:scale-95"
                  >
                    <Clipboard className="w-4 h-4 text-[#E85D3F]" />
                    <span>Paste</span>
                  </button>
                </div>
              </div>

              {/* Export & New Canvas */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="text-xs font-semibold text-[#F4F4F6]">Export &amp; Resolution</div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExportModal();
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-between transition"
                >
                  <span>Export Formats &amp; New Canvas Size</span>
                  <span className="text-[11px] text-[#E85D3F] font-medium">Open</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onQuickExportPng();
                    onClose();
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
                >
                  <Download className="w-4 h-4" />
                  <span>Save High-Res PNG</span>
                </button>

                {canUpscale && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpscaleCanvas2x();
                      onClose();
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-between transition"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#E85D3F]" />
                      <span>Upscale Resolution 2× HD</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#A8A8B6]">
                      {canvasSize.width}px
                    </span>
                  </button>
                )}
              </div>

              {/* Canvas Info Metadata */}
              <div className="pt-2 border-t border-white/8 flex items-center justify-between text-[11px] text-[#A8A8B6] font-mono tabular-nums">
                <span>
                  {canvasSize.width} × {canvasSize.height} px
                </span>
                <span>{layersCount} / 12 layers</span>
              </div>
            </div>
          )}

          {/* PREFS & GESTURE CONTROLS TAB */}
          {tab === 'prefs' && (
            <div className="space-y-4">
              {/* Interface Layout Switches */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#F4F4F6]">Interface Layout</div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLayoutEditor();
                  }}
                  className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 flex items-center justify-between gap-2 text-left transition"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F6]">
                      Floating Buttons Layout
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Drag, dock, or resize Layers, Colors &amp; Tool Bar
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#E85D3F]/20 text-[#E85D3F]">
                    Edit
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={prefs.rightHandInterface}
                  onClick={() =>
                    onUpdatePrefs({ rightHandInterface: !prefs.rightHandInterface })
                  }
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F6]">Right-Hand Sidebar</div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Moves Size &amp; Opacity sliders to the right edge
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold ${
                      prefs.rightHandInterface
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.rightHandInterface ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={prefs.autoHideWhileDrawing}
                  onClick={() =>
                    onUpdatePrefs({ autoHideWhileDrawing: !prefs.autoHideWhileDrawing })
                  }
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F6]">
                      Fade Toolbars While Drawing
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Softly dims menus while your brush touches the canvas
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold ${
                      prefs.autoHideWhileDrawing
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.autoHideWhileDrawing ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={prefs.showBrushCursor}
                  onClick={() => onUpdatePrefs({ showBrushCursor: !prefs.showBrushCursor })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F6]">Brush Cursor Outline</div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Show thin size circle while drawing
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold ${
                      prefs.showBrushCursor
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.showBrushCursor ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFingerOffset();
                  }}
                  className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F4F4F6]">Finger Offset Pointer</div>
                    <div className="text-[10.5px] text-[#A8A8B6]">
                      Draw with a visible offset tip ahead of your finger
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold ${
                      fingerPointerEnabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {fingerPointerEnabled ? 'On' : 'Setup'}
                  </span>
                </button>

                {prefs.sidebarYOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ sidebarYOffset: 0 })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 text-[11px] font-medium text-[#A8A8B6] hover:text-[#F4F4F6] transition"
                  >
                    Center Sidebar Vertical Position
                  </button>
                )}
              </div>

              {/* Sidebar Quick Action Customization */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="text-xs font-semibold text-[#F4F4F6]">
                  Sidebar Quick Button
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUICK_ACTION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={effectiveQuickAction === opt.id}
                      onClick={() => onUpdatePrefs({ modifyAction: opt.id })}
                      className={`min-h-[42px] px-2 rounded-xl border text-xs font-medium transition ${
                        effectiveQuickAction === opt.id
                          ? 'bg-[#E85D3F]/20 border-[#E85D3F]/65 text-[#F4F4F6]'
                          : 'bg-white/[0.03] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Touch & Hold + Collapsible Multi-Finger Gestures */}
              <div className="pt-3 border-t border-white/8 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <Hand className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Touch Gestures</span>
                </div>

                {/* Touch and Hold Canvas Gesture Mode */}
                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#F4F4F6]">Touch &amp; Hold Canvas</span>
                    <span className="text-[10.5px] text-[#A8A8B6]">1-finger hold</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'eyedropper', label: 'Eyedropper' },
                        { id: 'shape-hold', label: 'Line / Circle' },
                        { id: 'off', label: 'Off' },
                      ] as { id: TouchHoldAction; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={prefs.touchHoldAction === opt.id}
                        onClick={() => onUpdatePrefs({ touchHoldAction: opt.id })}
                        className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition whitespace-nowrap ${
                          prefs.touchHoldAction === opt.id
                            ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-[#121215] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {prefs.touchHoldAction === 'eyedropper' && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between text-[10.5px] text-[#A8A8B6] mb-1">
                        <span>Eyedropper Hold Delay</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {(prefs.touchHoldDelayMs / 1000).toFixed(2)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={250}
                        max={900}
                        step={50}
                        value={prefs.touchHoldDelayMs}
                        onChange={(e) =>
                          onUpdatePrefs({ touchHoldDelayMs: Number(e.target.value) })
                        }
                        aria-label="Touch and hold eyedropper delay"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  )}
                </div>

                {/* Collapsible Multi-Finger Shortcuts */}
                <div className="rounded-xl bg-white/[0.03] border border-white/8 overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={gesturesExpanded}
                    onClick={() => setGesturesExpanded((v) => !v)}
                    className="w-full min-h-[46px] px-3 flex items-center justify-between text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.05] transition"
                  >
                    <span>Multi-Finger Shortcuts</span>
                    <span className="flex items-center gap-1.5 text-[11px] text-[#A8A8B6]">
                      <span>{gesturesExpanded ? 'Hide' : 'Customize'}</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          gesturesExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {gesturesExpanded && (
                    <div className="px-2 pb-2 pt-1 border-t border-white/8 space-y-1.5">
                      {(
                        [
                          {
                            key: 'rotateWithPinch',
                            label: 'Pinch-Twist to Rotate',
                            desc: 'Twist two fingers while zooming to rotate canvas',
                          },
                          {
                            key: 'quickPinchFit',
                            label: 'Quick-Pinch (Fit / Restore)',
                            desc: 'Fast pinch-in fits screen; reverse restores view',
                          },
                          {
                            key: 'twoFingerUndo',
                            label: 'Two-Finger Tap',
                            desc: 'Undo last stroke',
                          },
                          {
                            key: 'threeFingerRedo',
                            label: 'Three-Finger Tap',
                            desc: 'Redo last stroke',
                          },
                          {
                            key: 'rapidUndoRedoHold',
                            label: 'Hold for Rapid Undo / Redo',
                            desc: 'Hold 2 fingers to undo, 3 fingers to redo',
                          },
                          {
                            key: 'threeFingerSwipeCopyPaste',
                            label: 'Three-Finger Swipe Down',
                            desc: 'Open Copy & Paste menu',
                          },
                          {
                            key: 'threeFingerScrubClear',
                            label: 'Three-Finger Scrub',
                            desc: 'Scrub back & forth to clear active layer',
                          },
                          {
                            key: 'fourFingerFullscreen',
                            label: 'Four-Finger Tap',
                            desc: 'Hide all UI panels (Fullscreen)',
                          },
                        ] as const
                      ).map((g) => {
                        const isOn = prefs[g.key];
                        return (
                          <button
                            key={g.key}
                            type="button"
                            aria-pressed={isOn}
                            onClick={() => onUpdatePrefs({ [g.key]: !isOn })}
                            className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-[#121215]/75 hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#F4F4F6] truncate">
                                {g.label}
                              </div>
                              <div className="text-[10.5px] text-[#A8A8B6] truncate">{g.desc}</div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                                isOn ? 'bg-[#E85D3F] text-white' : 'bg-white/10 text-[#A8A8B6]'
                              }`}
                            >
                              {isOn ? 'On' : 'Off'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SAMSUNG S PEN TAB */}
          {tab === 'spen' && (
            <div className="space-y-4">
              {/* 1. Palm Rejection & S Pen-Only Drawing */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <PenTool className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Galaxy S Pen &amp; Palm Rejection</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SPEN_PALM_OPTIONS.map((opt) => {
                    const active = prefs.sPenOnlyMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdatePrefs({ sPenOnlyMode: opt.id })}
                        className={`min-h-[48px] px-2 py-1.5 rounded-xl border text-center transition flex flex-col items-center justify-center ${
                          active
                            ? 'bg-[#E85D3F]/20 border-[#E85D3F] text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <span className="text-[11px] font-semibold text-[#F4F4F6] whitespace-nowrap">
                          {opt.label}
                        </span>
                        <span className="text-[9.5px] text-[#A8A8B6] whitespace-nowrap">
                          {opt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10.5px] text-[#A8A8B6] leading-snug">
                  Multi-finger gestures (zoom, rotate, undo, redo) always stay active. S Pen
                  automatically bypasses finger offset for pinpoint nib tracking.
                </p>
              </div>

              {/* 2. 4,096-Level Pressure & Interactive Pressure Curve */}
              <div className="pt-3 border-t border-white/8 space-y-3">
                <button
                  type="button"
                  aria-pressed={prefs.sPenPressureEnabled}
                  onClick={() =>
                    onUpdatePrefs({ sPenPressureEnabled: !prefs.sPenPressureEnabled })
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      S Pen Pressure Sensitivity
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Maps 4,096 pressure levels to stroke weight &amp; taper
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.sPenPressureEnabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.sPenPressureEnabled ? 'On' : 'Off'}
                  </span>
                </button>

                <SPenPressureCurveEditor
                  curve={prefs.sPenPressureCurve}
                  disabled={!prefs.sPenPressureEnabled}
                  onChange={(sPenPressureCurve) => onUpdatePrefs({ sPenPressureCurve })}
                />

                {prefs.sPenPressureEnabled && (
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Pressure → Opacity</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#E85D3F]">
                        {Math.round(prefs.sPenPressureOpacity * 100)}%
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#A8A8B6] mb-1.5">
                      Softens stroke opacity when lightly grazing the screen
                    </p>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(prefs.sPenPressureOpacity * 100)}
                      onChange={(e) =>
                        onUpdatePrefs({ sPenPressureOpacity: Number(e.target.value) / 100 })
                      }
                      aria-label="S Pen pressure to opacity strength"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                )}
              </div>

              {/* 3. Tilt Shading, Azimuth & Barrel Roll */}
              <div className="pt-3 border-t border-white/8 space-y-2.5">
                <div className="text-xs font-semibold text-[#F4F4F6]">
                  Tilt Shading &amp; Azimuth
                </div>

                <button
                  type="button"
                  aria-pressed={prefs.sPenTiltEnabled}
                  onClick={() => onUpdatePrefs({ sPenTiltEnabled: !prefs.sPenTiltEnabled })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Tilt Shading
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Tilting S Pen widens Pencil, Charcoal, Crayon &amp; Brush strokes
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.sPenTiltEnabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.sPenTiltEnabled ? 'On' : 'Off'}
                  </span>
                </button>

                {prefs.sPenTiltEnabled && (
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Tilt Shading Strength</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#E85D3F]">
                        {Math.round(prefs.sPenTiltStrength * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round(prefs.sPenTiltStrength * 100)}
                      onChange={(e) =>
                        onUpdatePrefs({ sPenTiltStrength: Number(e.target.value) / 100 })
                      }
                      aria-label="S Pen tilt shading strength"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                )}

                <button
                  type="button"
                  aria-pressed={prefs.sPenAzimuthEnabled}
                  onClick={() =>
                    onUpdatePrefs({ sPenAzimuthEnabled: !prefs.sPenAzimuthEnabled })
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Azimuth &amp; Barrel Roll Angle
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Rotates calligraphy, flat &amp; bristle nibs to match S Pen angle
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.sPenAzimuthEnabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.sPenAzimuthEnabled ? 'On' : 'Off'}
                  </span>
                </button>
              </div>

              {/* 4. Samsung Air View Hover Preview */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <MousePointer2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Samsung Air View Hover</span>
                </div>

                <button
                  type="button"
                  aria-pressed={prefs.sPenHoverPreview}
                  onClick={() => onUpdatePrefs({ sPenHoverPreview: !prefs.sPenHoverPreview })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Hover Brush &amp; Tilt Outline
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Preview size, tilt ellipse &amp; azimuth before touching glass
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.sPenHoverPreview
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.sPenHoverPreview ? 'On' : 'Off'}
                  </span>
                </button>

                {prefs.sPenHoverPreview && (
                  <button
                    type="button"
                    aria-pressed={prefs.sPenHoverColorPreview}
                    onClick={() =>
                      onUpdatePrefs({ sPenHoverColorPreview: !prefs.sPenHoverColorPreview })
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F4F4F6] truncate">
                        Hover Color Footprint Tint
                      </div>
                      <div className="text-[10.5px] text-[#A8A8B6] truncate">
                        Shows active paint color inside the Air View hover ring
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                        prefs.sPenHoverColorPreview
                          ? 'bg-[#E85D3F] text-white'
                          : 'bg-white/10 text-[#A8A8B6]'
                      }`}
                    >
                      {prefs.sPenHoverColorPreview ? 'On' : 'Off'}
                    </span>
                  </button>
                )}
              </div>

              {/* 5. S Pen Side Barrel Button, Double-Press & Haptics */}
              <div className="pt-3 border-t border-white/8 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <Vibrate className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>S Pen Side Button &amp; Haptics</span>
                </div>

                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#F4F4F6]">Side Button Press</span>
                    <span className="text-[10px] text-[#A8A8B6]">Barrel button</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {SPEN_BUTTON_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={prefs.sPenButtonAction === opt.id}
                        onClick={() => onUpdatePrefs({ sPenButtonAction: opt.id })}
                        className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition whitespace-nowrap ${
                          prefs.sPenButtonAction === opt.id
                            ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-[#121215] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#F4F4F6]">
                      Double-Press Button
                    </span>
                    <span className="text-[10px] text-[#A8A8B6]">2× quick tap</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {SPEN_DOUBLE_PRESS_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={prefs.sPenDoublePressAction === opt.id}
                        onClick={() => onUpdatePrefs({ sPenDoublePressAction: opt.id })}
                        className={`min-h-[38px] px-1.5 rounded-lg border text-[10.5px] font-medium transition whitespace-nowrap ${
                          prefs.sPenDoublePressAction === opt.id
                            ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-[#121215] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  aria-pressed={prefs.sPenHaptics}
                  onClick={() => {
                    const next = !prefs.sPenHaptics;
                    onUpdatePrefs({ sPenHaptics: next });
                    if (next) triggerSPenHaptic(true, 16);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Galaxy Haptic Feedback
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Subtle vibration pulse when triggering S Pen shortcuts
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.sPenHaptics
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.sPenHaptics ? 'On' : 'Off'}
                  </span>
                </button>

                <p className="text-[10.5px] text-[#A8A8B6] leading-relaxed px-0.5">
                  Galaxy tip: If pressing the S Pen button opens Samsung Air Command instead,
                  disable &ldquo;Open Air command with Pen button&rdquo; in Android Settings →
                  Advanced features → S Pen.
                </p>
              </div>
            </div>
          )}

          {/* ACCESSIBILITY TAB */}
          {tab === 'access' && (
            <div className="space-y-4">
              {/* 1. Motor & Tremor Assistance */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <Hand className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Motor &amp; Tremor Assist</span>
                </div>

                {/* Single Touch Gestures Companion */}
                <button
                  type="button"
                  aria-pressed={prefs.singleTouchCompanion}
                  onClick={() =>
                    onUpdatePrefs({ singleTouchCompanion: !prefs.singleTouchCompanion })
                  }
                  className={`w-full min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition ${
                    prefs.singleTouchCompanion
                      ? 'bg-[#E85D3F]/16 border-[#E85D3F]/60'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                      Single Touch Companion
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      1-finger window for Move, Zoom, Rotate, Undo &amp; Redo
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.singleTouchCompanion
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.singleTouchCompanion ? 'On' : 'Off'}
                  </span>
                </button>

                {/* Global Stroke Stabilization & Motion Filtering */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/8 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Global Stabilization</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#E85D3F]">
                        {Math.round(prefs.globalStabilization * 100)}%
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#A8A8B6] mb-1.5">
                      Applies steady StreamLine pull across all brushes
                    </p>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(prefs.globalStabilization * 100)}
                      onChange={(e) =>
                        onUpdatePrefs({ globalStabilization: Number(e.target.value) / 100 })
                      }
                      aria-label="Global Stroke Stabilization percentage"
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div className="pt-2 border-t border-white/8">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Motion Filtering</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#E85D3F]">
                        {Math.round(prefs.globalMotionFiltering * 100)}%
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#A8A8B6] mb-1.5">
                      Filters hand tremors and micro-jitter into clean curves
                    </p>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(prefs.globalMotionFiltering * 100)}
                      onChange={(e) =>
                        onUpdatePrefs({ globalMotionFiltering: Number(e.target.value) / 100 })
                      }
                      aria-label="Global Motion Filtering tremor assistance percentage"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Visual & Color Naming Accessibility */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <Eye className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Visual &amp; Color Naming</span>
                </div>

                {/* Color Description Notifications */}
                <button
                  type="button"
                  aria-pressed={prefs.colorNotifications}
                  onClick={() =>
                    onUpdatePrefs({ colorNotifications: !prefs.colorNotifications })
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Color Description Notifications
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Show human color names on Eyedropper &amp; color changes
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.colorNotifications
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.colorNotifications ? 'On' : 'Off'}
                  </span>
                </button>

                {/* Named Color Cards View */}
                <button
                  type="button"
                  aria-pressed={prefs.colorCardsView}
                  onClick={() => onUpdatePrefs({ colorCardsView: !prefs.colorCardsView })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Color Cards Swatches
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Display large named swatch cards in Color Picker
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.colorCardsView
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.colorCardsView ? 'On' : 'Off'}
                  </span>
                </button>

                {/* Dynamic Type / Larger Accessibility Text */}
                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#F4F4F6]">
                      Larger Accessibility Text
                    </span>
                    <span className="text-[10.5px] text-[#A8A8B6]">Dynamic Type</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'default', label: 'Default' },
                        { id: 'large', label: 'Large' },
                        { id: 'xlarge', label: 'Extra Large' },
                      ] as { id: AccessibilityTextScale; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={prefs.textScale === opt.id}
                        onClick={() => onUpdatePrefs({ textScale: opt.id })}
                        className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition whitespace-nowrap ${
                          prefs.textScale === opt.id
                            ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-[#121215] border-white/8 text-[#A8A8B6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* High Contrast Interface */}
                <button
                  type="button"
                  aria-pressed={prefs.highContrastUI}
                  onClick={() => onUpdatePrefs({ highContrastUI: !prefs.highContrastUI })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      High Contrast Interface
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Solid panels, crisp borders &amp; boosted text legibility
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.highContrastUI
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.highContrastUI ? 'On' : 'Off'}
                  </span>
                </button>

                {/* Reduce Motion */}
                <button
                  type="button"
                  aria-pressed={prefs.reduceMotion}
                  onClick={() => onUpdatePrefs({ reduceMotion: !prefs.reduceMotion })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Reduce Motion
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Minimizes UI transitions and motion animations
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.reduceMotion
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.reduceMotion ? 'On' : 'Off'}
                  </span>
                </button>
              </div>

              {/* 3. Hover & Brush Cursor Preview */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <MousePointer2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Hover &amp; Cursor Preview</span>
                </div>

                <button
                  type="button"
                  aria-pressed={prefs.hoverBrushPreview}
                  onClick={() => onUpdatePrefs({ hoverBrushPreview: !prefs.hoverBrushPreview })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Hover Brush Preview
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Preview exact brush size before stylus or mouse contact
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.hoverBrushPreview
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.hoverBrushPreview ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={prefs.highContrastCursor}
                  onClick={() =>
                    onUpdatePrefs({ highContrastCursor: !prefs.highContrastCursor })
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      High-Visibility Brush Cursor
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Bold dual-contrast outline with center target reticle
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.highContrastCursor
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.highContrastCursor ? 'On' : 'Off'}
                  </span>
                </button>
              </div>

              {/* 4. Auditory & Spoken Feedback */}
              <div className="pt-3 border-t border-white/8 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6]">
                  <Volume2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Audio &amp; Voice Feedback</span>
                </div>

                <button
                  type="button"
                  aria-pressed={prefs.feedbackSounds}
                  onClick={() => {
                    const next = !prefs.feedbackSounds;
                    onUpdatePrefs({ feedbackSounds: next });
                    if (next) playStudioCue('action');
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Feedback Sounds
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Subtle audio cues for Undo, Redo, Snap, Fill &amp; Layers
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.feedbackSounds
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.feedbackSounds ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={prefs.spokenFeedback}
                  onClick={() => {
                    const next = !prefs.spokenFeedback;
                    onUpdatePrefs({ spokenFeedback: next });
                    if (next) {
                      speakAccessibilityText('Spoken accessibility feedback enabled', true);
                    } else {
                      stopAccessibilitySpeech();
                    }
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F4F4F6] truncate">
                      Spoken Voice Feedback
                    </div>
                    <div className="text-[10.5px] text-[#A8A8B6] truncate">
                      Announces tools, color names, layers &amp; undo aloud
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                      prefs.spokenFeedback
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-white/10 text-[#A8A8B6]'
                    }`}
                  >
                    {prefs.spokenFeedback ? 'On' : 'Off'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
