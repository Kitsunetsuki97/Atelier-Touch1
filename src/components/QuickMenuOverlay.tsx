import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AnimatedPopoverBackdrop,
  PANEL_ENTER_TRANSITION,
  PANEL_EXIT_TRANSITION,
  getPanelMotionProps,
} from './PanelMotion';
import {
  Clipboard,
  ClipboardCopy,
  Contrast,
  CopyPlus,
  Droplets,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  Frame,
  ImagePlus,
  Lasso,
  Layers,
  Lock,
  Maximize2,
  Play,
  RotateCw,
  Scissors,
  Shapes,
  Sparkles,
  Type,
  Wand2,
  Wind,
  X,
  ZoomIn,
} from 'lucide-react';
import { clamp } from '../utils/color';
import { RopeStabilizerIcon } from './StabilizerPopover';
import { CanvasSetupTab } from './CanvasSetupPopover';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';

interface QuickMenuOverlayProps {
  open: boolean;
  anchor: { x: number; y: number } | null;
  cleanMode?: boolean;
  modeProfile?: ArtistModeProfile;
  hasClipboard: boolean;
  hasWetPaint: boolean;
  floatingControlsHidden: boolean;
  ropeStabilization: number;
  selectionActive: boolean;
  mirrorView?: boolean;
  lockRotation?: boolean;
  lockZoom?: boolean;
  valueCheckMode?: boolean;
  referenceVisible?: boolean;
  pageAssistEnabled?: boolean;
  animationAssistEnabled?: boolean;
  videosOpen?: boolean;
  sketchSparkActive?: boolean;
  zoomPercent?: number;
  onClose: () => void;
  onOpenStabilizer: () => void;
  onToggleSelection: () => void;
  onToggleFloatingControlsHidden: () => void;
  onDryPaint: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onAddPhotoLayer?: (file: File) => void;
  onOpenCanvasSetup?: (tab: CanvasSetupTab) => void;
  onFitScreen?: () => void;
  onToggleMirrorView?: () => void;
  onToggleLockRotation?: () => void;
  onToggleLockZoom?: () => void;
  onToggleValueCheck?: () => void;
  onTogglePageAssist?: () => void;
  onOpenReference?: () => void;
  onOpenTextTool?: () => void;
  onOpenPrecisionTools?: (
    initialMode?: 'line' | 'curve' | 'rect' | 'ellipse' | 'polygon' | 'gradient'
  ) => void;
  onOpenEffects?: () => void;
  onOpenLiquify?: () => void;
  onOpenSketchSpark?: () => void;
  onToggleVideos?: () => void;
  onOpenTimelapse?: () => void;
  onToggleAnimationAssist?: () => void;
}

type RadialGroup = 'quick' | 'canvas' | 'create' | 'video';

interface RadialSlot {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  disabled?: boolean;
  activeTone?: 'default' | 'accent' | 'sky' | 'dark';
  ariaLabel: string;
  keepOpen?: boolean;
  action: () => void;
}

export const QuickMenuOverlay: React.FC<QuickMenuOverlayProps> = ({
  open,
  anchor,
  cleanMode = false,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  hasClipboard,
  hasWetPaint,
  floatingControlsHidden,
  ropeStabilization,
  selectionActive,
  mirrorView = false,
  lockRotation = false,
  lockZoom = false,
  valueCheckMode = false,
  referenceVisible = false,
  pageAssistEnabled = false,
  animationAssistEnabled = false,
  videosOpen = false,
  sketchSparkActive = false,
  zoomPercent = 100,
  onClose,
  onOpenStabilizer,
  onToggleSelection,
  onToggleFloatingControlsHidden,
  onDryPaint,
  onCopy,
  onPaste,
  onAddPhotoLayer,
  onOpenCanvasSetup,
  onFitScreen,
  onToggleMirrorView,
  onToggleLockRotation,
  onToggleLockZoom,
  onToggleValueCheck,
  onTogglePageAssist,
  onOpenReference,
  onOpenTextTool,
  onOpenPrecisionTools,
  onOpenEffects,
  onOpenLiquify,
  onOpenSketchSpark,
  onToggleVideos,
  onOpenTimelapse,
  onToggleAnimationAssist,
}) => {
  const [group, setGroup] = useState<RadialGroup>('quick');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setGroup('quick');
    }
  }, [open]);

  useEffect(() => {
    if (cleanMode && group === 'video') {
      setGroup('quick');
    }
  }, [cleanMode, group]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 700;

  const ropePct = Math.round((ropeStabilization ?? 0) * 100);
  const ropeActive = ropeStabilization > 0.01;

  const quickSlots: RadialSlot[] = [
    ...(!cleanMode
      ? [
          {
            key: 'steady',
            label: ropeActive ? `R${ropePct}%` : 'Steady',
            icon: RopeStabilizerIcon,
            activeTone: ropeActive ? ('accent' as const) : ('default' as const),
            ariaLabel: ropeActive
              ? `Stroke Stabilizer (${ropePct}% rope active)`
              : 'Open Stroke Stabilizer',
            action: onOpenStabilizer,
          },
        ]
      : []),
    ...(onToggleValueCheck
      ? [
          {
            key: 'value-check',
            label: valueCheckMode ? 'B&W On' : 'B&W',
            icon: Contrast,
            activeTone: valueCheckMode ? ('dark' as const) : ('default' as const),
            ariaLabel: 'Toggle black and white value check',
            action: onToggleValueCheck,
          },
        ]
      : []),
    {
      key: 'copy',
      label: 'Copy',
      icon: ClipboardCopy,
      ariaLabel: 'Copy selection or layer',
      action: onCopy,
    },
    {
      key: 'paste',
      label: 'Paste',
      icon: Clipboard,
      disabled: !hasClipboard,
      ariaLabel: 'Paste from clipboard',
      action: onPaste,
    },
    ...(hasWetPaint
      ? [
          {
            key: 'dry',
            label: 'Dry Paint',
            icon: Wind,
            activeTone: 'sky' as const,
            ariaLabel: 'Dry wet paint on canvas',
            action: onDryPaint,
          },
        ]
      : []),
    {
      key: 'hide-ui',
      label: floatingControlsHidden ? 'Show UI' : 'Hide UI',
      icon: floatingControlsHidden ? Eye : EyeOff,
      activeTone: floatingControlsHidden ? 'dark' : 'default',
      ariaLabel: floatingControlsHidden
        ? 'Show floating toolbars and controls'
        : 'Hide floating buttons except Layers and Colors',
      action: onToggleFloatingControlsHidden,
    },
    {
      key: 'lasso',
      label: 'Lasso',
      icon: Lasso,
      activeTone: selectionActive ? 'accent' : 'default',
      ariaLabel: selectionActive ? 'Close Lasso selection tool' : 'Open Lasso selection tool',
      action: onToggleSelection,
    },
  ];

  const canvasSlots: RadialSlot[] = [
    ...(onOpenCanvasSetup
      ? [
          {
            key: 'canvas',
            label: 'Canvas',
            icon: Frame,
            ariaLabel: 'Canvas & paper setup',
            action: () => onOpenCanvasSetup('paper'),
          },
        ]
      : []),
    ...(onFitScreen
      ? [
          {
            key: 'fit',
            label: `Fit ${zoomPercent}%`,
            icon: Maximize2,
            ariaLabel: 'Fit canvas to screen',
            action: onFitScreen,
          },
        ]
      : []),
    ...(onToggleMirrorView
      ? [
          {
            key: 'mirror',
            label: mirrorView ? 'Mirror On' : 'Mirror',
            icon: FlipHorizontal2,
            activeTone: mirrorView ? ('dark' as const) : ('default' as const),
            ariaLabel: 'Toggle mirror view',
            action: onToggleMirrorView,
          },
        ]
      : []),
    ...(onToggleLockRotation
      ? [
          {
            key: 'lock-rot',
            label: lockRotation ? 'Rot Locked' : 'Lock Rot',
            icon: lockRotation ? Lock : RotateCw,
            activeTone: lockRotation ? ('dark' as const) : ('default' as const),
            ariaLabel: lockRotation ? 'Unlock canvas rotation' : 'Lock canvas rotation',
            action: onToggleLockRotation,
          },
        ]
      : []),
    ...(onToggleLockZoom
      ? [
          {
            key: 'lock-zoom',
            label: lockZoom ? 'Zoom Lock' : 'Lock Zoom',
            icon: lockZoom ? Lock : ZoomIn,
            activeTone: lockZoom ? ('dark' as const) : ('default' as const),
            ariaLabel: lockZoom ? 'Unlock canvas zoom' : 'Lock canvas zoom',
            action: onToggleLockZoom,
          },
        ]
      : []),
    ...(onAddPhotoLayer
      ? [
          {
            key: 'photo',
            label: 'Photo',
            icon: ImagePlus,
            ariaLabel: 'Import photo layer',
            keepOpen: true,
            action: () => {
              photoInputRef.current?.click();
            },
          },
        ]
      : []),
  ];

  const createSlots: RadialSlot[] = [
    ...(onOpenReference
      ? [
          {
            key: 'trace',
            label: 'Trace',
            icon: Layers,
            activeTone: referenceVisible ? ('dark' as const) : ('default' as const),
            ariaLabel: 'Open trace reference',
            action: onOpenReference,
          },
        ]
      : []),
    ...(onOpenTextTool
      ? [
          {
            key: 'text',
            label: 'Text',
            icon: Type,
            ariaLabel: 'Add text layer',
            action: onOpenTextTool,
          },
        ]
      : []),
    ...(onOpenPrecisionTools && modeProfile.showPrecisionShapes
      ? [
          {
            key: 'shapes',
            label: 'Shapes',
            icon: Shapes,
            ariaLabel: 'Precision shapes & lines',
            action: () => onOpenPrecisionTools('line'),
          },
        ]
      : []),
    ...(onOpenEffects && modeProfile.showLayerEffects
      ? [
          {
            key: 'filters',
            label: 'Filters',
            icon: Wand2,
            ariaLabel: 'Layer filters & effects',
            action: onOpenEffects,
          },
        ]
      : []),
    ...(onOpenLiquify && modeProfile.showLiquify
      ? [
          {
            key: 'liquify',
            label: 'Liquify',
            icon: Droplets,
            ariaLabel: 'Liquify warp tool',
            action: onOpenLiquify,
          },
        ]
      : []),
    ...(onOpenSketchSpark
      ? [
          {
            key: 'prompts',
            label: 'Prompts',
            icon: Sparkles,
            activeTone: sketchSparkActive ? ('accent' as const) : ('default' as const),
            ariaLabel: 'Drawing prompts',
            action: onOpenSketchSpark,
          },
        ]
      : []),
  ];

  const videoSlots: RadialSlot[] = [
    ...(onToggleVideos
      ? [
          {
            key: 'videos',
            label: 'Videos',
            icon: Play,
            activeTone: videosOpen ? ('dark' as const) : ('default' as const),
            ariaLabel: 'Toggle video window',
            action: onToggleVideos,
          },
        ]
      : []),
    ...(onOpenTimelapse && modeProfile.showTimelapse
      ? [
          {
            key: 'replay',
            label: 'Replay',
            icon: Film,
            ariaLabel: 'Open timelapse replay',
            action: onOpenTimelapse,
          },
        ]
      : []),
    ...(onToggleAnimationAssist && modeProfile.showAnimationAssist
      ? [
          {
            key: 'animate',
            label: 'Animate',
            icon: Layers,
            activeTone: animationAssistEnabled ? ('accent' as const) : ('default' as const),
            ariaLabel: 'Toggle animation assist',
            action: onToggleAnimationAssist,
          },
        ]
      : []),
  ];

  const groups: { id: RadialGroup; label: string; slots: RadialSlot[] }[] = [
    { id: 'quick', label: 'Quick', slots: quickSlots },
    ...(canvasSlots.length > 0 ? [{ id: 'canvas' as const, label: 'Canvas', slots: canvasSlots }] : []),
    ...(createSlots.length > 0 ? [{ id: 'create' as const, label: 'Create', slots: createSlots }] : []),
    ...(!cleanMode && videoSlots.length > 0
      ? [{ id: 'video' as const, label: 'Video', slots: videoSlots }]
      : []),
  ];

  const activeGroup = groups.find((g) => g.id === group) ?? groups[0];
  const slots = activeGroup.slots;
  const crowdBoost = slots.length >= 7 ? 1.12 : 1;
  const maxSafeRX = Math.max(88, Math.floor(vw * 0.5 - 54));
  const radiusX = clamp(Math.round(vw * 0.305 * crowdBoost), 94, Math.min(130, maxSafeRX));
  const radiusY = clamp(Math.round(Math.min(vw * 0.30, vh * 0.23) * crowdBoost), 94, 132);
  const padY = Math.min(vh / 2, radiusY + 62);
  const cx = vw / 2;
  const cy = clamp(Math.round(vh * 0.44), padY, Math.max(padY, vh - padY - 126));

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/25"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && onAddPhotoLayer) {
            onAddPhotoLayer(file);
            onClose();
          }
          e.target.value = '';
        }}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1, transition: PANEL_ENTER_TRANSITION }}
        exit={{ opacity: 0, scale: 0.9, transition: PANEL_EXIT_TRANSITION }}
        role="dialog"
        aria-label="Special Extras radial bubble menu"
        className="fixed"
        style={{ left: cx, top: cy }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Center Close Disc */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Extras menu"
          className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/96 border border-black/12 shadow-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] active:scale-95 transition"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Focused Separate Floating Bubbles Around Center */}
        {slots.map((slot, idx) => {
          const angleDeg = -90 + (idx * 360) / Math.max(1, slots.length);
          const rad = (angleDeg * Math.PI) / 180;
          const sx = Math.cos(rad) * radiusX;
          const sy = Math.sin(rad) * radiusY;
          const Icon = slot.icon;
          const toneClass =
            slot.activeTone === 'accent'
              ? 'bg-[#E85D3F] border-[#E85D3F] text-white hover:bg-[#d85033]'
              : slot.activeTone === 'sky'
              ? 'bg-sky-50 border-sky-500/60 text-sky-700 hover:bg-sky-500 hover:text-white'
              : slot.activeTone === 'dark'
              ? 'bg-[#141418] border-[#141418] text-white hover:bg-[#2a2a33]'
              : 'bg-white/96 border-black/12 text-[#141418] hover:bg-[#E85D3F] hover:text-white';
          return (
            <button
              key={`${activeGroup.id}-${slot.key}`}
              type="button"
              disabled={slot.disabled}
              aria-label={slot.ariaLabel}
              onClick={() => {
                slot.action();
                if (!slot.keepOpen) onClose();
              }}
              style={{ transform: `translate(calc(-50% + ${sx.toFixed(1)}px), calc(-50% + ${sy.toFixed(1)}px))` }}
              className={`absolute min-w-[82px] sm:min-w-[92px] min-h-[42px] px-2.5 py-2 rounded-2xl disabled:opacity-35 border shadow-xl flex items-center justify-center gap-1.5 text-xs font-medium transition whitespace-nowrap active:scale-95 ${toneClass}`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{slot.label}</span>
            </button>
          );
        })}
      </motion.div>

      {/* Clean Bottom Category Switcher Pills for Separate Bubble Sets */}
      {groups.length > 1 && (
        <div
          className="fixed left-1/2 -translate-x-1/2 flex items-center gap-1 p-1 rounded-full bg-white/98 border border-black/12 shadow-lg"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {groups.map((g) => {
            const active = g.id === activeGroup.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={active}
                onClick={() => setGroup(g.id)}
                className={`h-8 px-3 rounded-full text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-[#141418] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      )}
    </AnimatedPopoverBackdrop>
  );
};

interface CopyPasteMenuOverlayProps {
  open: boolean;
  hasClipboard: boolean;
  hasSelection: boolean;
  onClose: () => void;
  onCut: () => void;
  onCopy: () => void;
  onCopyAll: () => void;
  onDuplicate: () => void;
  onCutAndPaste: () => void;
  onPaste: () => void;
}

export const CopyPasteMenuOverlay: React.FC<CopyPasteMenuOverlayProps> = ({
  open,
  hasClipboard,
  hasSelection,
  onClose,
  onCut,
  onCopy,
  onCopyAll,
  onDuplicate,
  onCutAndPaste,
  onPaste,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Copy and Paste menu"
        className="w-full max-w-sm rounded-2xl bg-white/98 border border-black/12 shadow-2xl p-3 space-y-2.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-1">
          <div>
            <div className="text-xs font-semibold text-[#141418]">Copy &amp; Paste</div>
            <div className="text-[10.5px] text-[#52525E]">
              {hasSelection ? 'Operating on active selection' : 'Operating on active layer'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Copy and Paste menu"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'Cut', icon: Scissors, disabled: false, fn: onCut },
            { label: 'Copy', icon: ClipboardCopy, disabled: false, fn: onCopy },
            { label: 'Copy All', icon: Layers, disabled: false, fn: onCopyAll },
            { label: 'Duplicate', icon: CopyPlus, disabled: false, fn: onDuplicate },
            { label: 'Cut & Paste', icon: Scissors, disabled: false, fn: onCutAndPaste },
            { label: 'Paste', icon: Clipboard, disabled: !hasClipboard, fn: onPaste },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  item.fn();
                  onClose();
                }}
                className="min-h-[54px] px-2 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E85D3F] disabled:opacity-35 border border-black/10 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#141418] hover:text-white transition active:scale-95"
              >
                <Icon className="w-4 h-4" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
