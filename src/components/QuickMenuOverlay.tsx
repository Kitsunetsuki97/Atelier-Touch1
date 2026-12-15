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
  Eraser,
  FlipHorizontal2,
  Layers,
  Maximize2,
  Plus,
  Scissors,
  X,
} from 'lucide-react';
import { clamp } from '../utils/color';

interface QuickMenuOverlayProps {
  open: boolean;
  anchor: { x: number; y: number } | null;
  hasClipboard: boolean;
  onClose: () => void;
  onFlipHorizontal: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onNewLayer: () => void;
  onClearLayer: () => void;
  onFitCanvas: () => void;
}

export const QuickMenuOverlay: React.FC<QuickMenuOverlayProps> = ({
  open,
  anchor,
  hasClipboard,
  onClose,
  onFlipHorizontal,
  onCopy,
  onPaste,
  onNewLayer,
  onClearLayer,
  onFitCanvas,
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
  const cx = clamp(anchor ? anchor.x : vw / 2, 148, vw - 148);
  const cy = clamp(anchor ? anchor.y : vh / 2, 138, vh - 138);

  const slots = [
    {
      label: 'Flip Canvas',
      icon: FlipHorizontal2,
      angleDeg: -90,
      disabled: false,
      action: onFlipHorizontal,
    },
    {
      label: 'Copy',
      icon: ClipboardCopy,
      angleDeg: -30,
      disabled: false,
      action: onCopy,
    },
    {
      label: 'Paste',
      icon: Clipboard,
      angleDeg: 30,
      disabled: !hasClipboard,
      action: onPaste,
    },
    {
      label: 'New Layer',
      icon: Plus,
      angleDeg: 90,
      disabled: false,
      action: onNewLayer,
    },
    {
      label: 'Clear Layer',
      icon: Eraser,
      angleDeg: 150,
      disabled: false,
      action: onClearLayer,
    },
    {
      label: 'Fit Screen',
      icon: Maximize2,
      angleDeg: 210,
      disabled: false,
      action: onFitCanvas,
    },
  ];

  const radius = 94;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1, transition: PANEL_ENTER_TRANSITION }}
        exit={{ opacity: 0, scale: 0.9, transition: PANEL_EXIT_TRANSITION }}
        role="dialog"
        aria-label="QuickMenu radial shortcuts"
        className="fixed"
        style={{ left: cx, top: cy }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Center Close Disc */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QuickMenu"
          className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-[#1C1C21]/95 border border-white/15 shadow-2xl flex items-center justify-center text-[#9898A6] hover:text-[#F4F4F6] active:scale-95 transition"
        >
          <X className="w-4 h-4" />
        </button>

        {/* 6 Radial Action Slots */}
        {slots.map((slot) => {
          const rad = (slot.angleDeg * Math.PI) / 180;
          const sx = Math.cos(rad) * radius;
          const sy = Math.sin(rad) * radius;
          const Icon = slot.icon;
          return (
            <button
              key={slot.label}
              type="button"
              disabled={slot.disabled}
              onClick={() => {
                slot.action();
                onClose();
              }}
              style={{ transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy}px))` }}
              className="absolute min-w-[96px] min-h-[44px] px-3 py-2 rounded-2xl bg-[#1C1C21]/96 hover:bg-[#E85D3F] disabled:opacity-35 border border-white/12 shadow-2xl flex items-center justify-center gap-1.5 text-xs font-medium text-[#F4F4F6] hover:text-white transition whitespace-nowrap"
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Copy and Paste menu"
        className="w-full max-w-sm rounded-2xl bg-[#1C1C21]/96 backdrop-blur-xl border border-white/12 shadow-2xl p-3 space-y-2.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-1">
          <div>
            <div className="text-xs font-semibold text-[#F4F4F6]">Copy &amp; Paste</div>
            <div className="text-[10.5px] text-[#A8A8B6]">
              {hasSelection ? 'Operating on active selection' : 'Operating on active layer'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Copy and Paste menu"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/10"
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
                className="min-h-[54px] px-2 py-2 rounded-xl bg-white/[0.05] hover:bg-[#E85D3F] disabled:opacity-35 border border-white/8 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#F4F4F6] hover:text-white transition active:scale-95"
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
