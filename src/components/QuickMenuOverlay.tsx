import React, { useEffect } from 'react';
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
  CopyPlus,
  Eye,
  EyeOff,
  Lasso,
  Layers,
  Scissors,
  Wind,
  X,
} from 'lucide-react';
import { clamp } from '../utils/color';
import { RopeStabilizerIcon } from './StabilizerPopover';

interface QuickMenuOverlayProps {
  open: boolean;
  anchor: { x: number; y: number } | null;
  hasClipboard: boolean;
  hasWetPaint: boolean;
  floatingControlsHidden: boolean;
  ropeStabilization: number;
  selectionActive: boolean;
  onClose: () => void;
  onOpenStabilizer: () => void;
  onToggleSelection: () => void;
  onToggleFloatingControlsHidden: () => void;
  onDryPaint: () => void;
  onCopy: () => void;
  onPaste: () => void;
}

export const QuickMenuOverlay: React.FC<QuickMenuOverlayProps> = ({
  open,
  anchor,
  hasClipboard,
  hasWetPaint,
  floatingControlsHidden,
  ropeStabilization,
  selectionActive,
  onClose,
  onOpenStabilizer,
  onToggleSelection,
  onToggleFloatingControlsHidden,
  onDryPaint,
  onCopy,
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

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
  const radius = clamp(Math.round(Math.min(vw, vh) * 0.25), 82, 98);
  const padX = Math.min(vw / 2, radius + 58);
  const padY = Math.min(vh / 2, radius + 42);
  const cx = clamp(anchor ? anchor.x : vw / 2, padX, Math.max(padX, vw - padX));
  const cy = clamp(anchor ? anchor.y : vh / 2, padY, Math.max(padY, vh - padY));

  const ropePct = Math.round((ropeStabilization ?? 0) * 100);
  const ropeActive = ropeStabilization > 0.01;

  const slots = [
    {
      key: 'steady',
      label: ropeActive ? `R${ropePct}%` : 'Steady',
      icon: RopeStabilizerIcon,
      angleDeg: -90,
      disabled: false,
      activeTone: ropeActive ? 'accent' : 'default',
      ariaLabel: ropeActive
        ? `Stroke Stabilizer (${ropePct}% rope active)`
        : 'Open Stroke Stabilizer',
      action: onOpenStabilizer,
    },
    {
      key: 'copy',
      label: 'Copy',
      icon: ClipboardCopy,
      angleDeg: -30,
      disabled: false,
      activeTone: 'default',
      ariaLabel: 'Copy selection or layer',
      action: onCopy,
    },
    {
      key: 'paste',
      label: 'Paste',
      icon: Clipboard,
      angleDeg: 30,
      disabled: !hasClipboard,
      activeTone: 'default',
      ariaLabel: 'Paste from clipboard',
      action: onPaste,
    },
    {
      key: 'dry',
      label: 'Dry Paint',
      icon: Wind,
      angleDeg: 90,
      disabled: !hasWetPaint,
      activeTone: hasWetPaint ? 'sky' : 'default',
      ariaLabel: hasWetPaint ? 'Dry wet paint on canvas' : 'No wet paint to dry',
      action: onDryPaint,
    },
    {
      key: 'hide-ui',
      label: floatingControlsHidden ? 'Show UI' : 'Hide UI',
      icon: floatingControlsHidden ? Eye : EyeOff,
      angleDeg: 150,
      disabled: false,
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
      angleDeg: 210,
      disabled: false,
      activeTone: selectionActive ? 'accent' : 'default',
      ariaLabel: selectionActive ? 'Close Lasso selection tool' : 'Open Lasso selection tool',
      action: onToggleSelection,
    },
  ] as const;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1, transition: PANEL_ENTER_TRANSITION }}
        exit={{ opacity: 0, scale: 0.9, transition: PANEL_EXIT_TRANSITION }}
        role="dialog"
        aria-label="Extras radial quick menu"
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

        {/* 6 Radial Action Slots */}
        {slots.map((slot) => {
          const rad = (slot.angleDeg * Math.PI) / 180;
          const sx = Math.cos(rad) * radius;
          const sy = Math.sin(rad) * radius;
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
              key={slot.key}
              type="button"
              disabled={slot.disabled}
              aria-label={slot.ariaLabel}
              onClick={() => {
                slot.action();
                onClose();
              }}
              style={{ transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy}px))` }}
              className={`absolute min-w-[92px] sm:min-w-[98px] min-h-[44px] px-3 py-2 rounded-2xl disabled:opacity-35 border shadow-xl flex items-center justify-center gap-1.5 text-xs font-medium transition whitespace-nowrap active:scale-95 ${toneClass}`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{slot.label}</span>
            </button>
          );
        })}
      </motion.div>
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Copy and Paste menu"
        className="w-full max-w-sm rounded-2xl bg-white/96 backdrop-blur-xl border border-black/12 shadow-2xl p-3 space-y-2.5"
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
