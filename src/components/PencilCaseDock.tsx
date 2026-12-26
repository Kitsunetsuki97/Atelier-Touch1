import React, { useRef, useState } from 'react';
import {
  Blend,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Eraser,
  Feather,
  Pencil,
  Repeat2,
  Sparkles,
} from 'lucide-react';
import {
  BlendToolMode,
  BrushStampStyle,
  BrushToolType,
  EraserStyle,
  TOOL_DESCRIPTIONS,
} from '../types/studio';

export interface PencilCaseSlot {
  id: string;
  label: string;
  kind: 'brush' | 'custom' | 'blend' | 'eraser';
  brushTool?: BrushToolType;
  customBrushId?: string;
  stampStyle?: BrushStampStyle;
  blendModeType?: BlendToolMode;
  eraserStyle?: EraserStyle;
}

export const PENCIL_CASE_STORAGE_KEY = 'atelier_pencil_case_v1';
export const PENCIL_CASE_COLLAPSED_KEY = 'atelier_pencil_case_collapsed_v1';

export const DEFAULT_PENCIL_CASE_SLOTS: PencilCaseSlot[] = [
  { id: 'slot-graphite', label: 'Pencil', kind: 'brush', brushTool: 'pencil' },
  { id: 'slot-rotring', label: 'Rotring', kind: 'brush', brushTool: 'pen' },
  { id: 'slot-felt', label: 'Felt Pen', kind: 'brush', brushTool: 'marker' },
  { id: 'slot-ink', label: 'Pen Brush', kind: 'brush', brushTool: 'ink' },
  { id: 'slot-paint', label: 'Watercolor', kind: 'brush', brushTool: 'water' },
  { id: 'slot-eraser', label: 'Eraser', kind: 'eraser', eraserStyle: 'hard' },
];

export function loadPencilCaseSlots(): PencilCaseSlot[] {
  if (typeof window === 'undefined') return DEFAULT_PENCIL_CASE_SLOTS;
  try {
    const raw = localStorage.getItem(PENCIL_CASE_STORAGE_KEY);
    if (!raw) return DEFAULT_PENCIL_CASE_SLOTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 6) return DEFAULT_PENCIL_CASE_SLOTS;
    return parsed.map((item, idx) => {
      const fallback = DEFAULT_PENCIL_CASE_SLOTS[idx];
      if (!item || typeof item !== 'object') return fallback;
      const kind = item.kind;
      if (kind !== 'brush' && kind !== 'custom' && kind !== 'blend' && kind !== 'eraser') {
        return fallback;
      }
      return {
        id: typeof item.id === 'string' ? item.id : fallback.id,
        label: typeof item.label === 'string' ? item.label : fallback.label,
        kind,
        brushTool: typeof item.brushTool === 'string' ? item.brushTool : fallback.brushTool,
        customBrushId: typeof item.customBrushId === 'string' ? item.customBrushId : undefined,
        stampStyle: typeof item.stampStyle === 'string' ? item.stampStyle : undefined,
        blendModeType:
          typeof item.blendModeType === 'string' ? item.blendModeType : fallback.blendModeType,
        eraserStyle:
          typeof item.eraserStyle === 'string' ? item.eraserStyle : fallback.eraserStyle,
      };
    });
  } catch {
    return DEFAULT_PENCIL_CASE_SLOTS;
  }
}

export function savePencilCaseSlots(slots: PencilCaseSlot[]): void {
  try {
    localStorage.setItem(PENCIL_CASE_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    return;
  }
}

export function loadPencilCaseCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PENCIL_CASE_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePencilCaseCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(PENCIL_CASE_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    return;
  }
}

function renderSlotIcon(slot: PencilCaseSlot, active: boolean) {
  const cls = `w-[18px] h-[18px] ${active ? 'stroke-[2.2]' : 'stroke-[1.9]'}`;
  if (slot.kind === 'blend') return <Blend className={cls} />;
  if (slot.kind === 'eraser') return <Eraser className={cls} />;
  if (slot.kind === 'custom') return <Sparkles className={cls} />;
  switch (slot.brushTool) {
    case 'pencil':
    case 'crayon':
    case 'charcoal':
    case 'pastel':
      return <Pencil className={cls} />;
    case 'ink':
    case 'pen':
    case 'marker':
      return <Feather className={cls} />;
    case 'water':
    case 'waterSurface':
    case 'oil':
    case 'acrylic':
    case 'gouache':
    case 'brush':
    case 'paletteKnife':
      return <Droplets className={cls} />;
    default:
      return <Sparkles className={cls} />;
  }
}

interface PencilCaseDockProps {
  slots: PencilCaseSlot[];
  activeSlotIndex: number;
  previousSlotIndex: number;
  side: 'left' | 'right';
  visible: boolean;
  collapsed: boolean;
  dockOffsetPx?: number;
  slidersOpen?: boolean;
  onToggleCollapsed: () => void;
  onTapSlot: (index: number) => void;
  onLongPressSlot: (index: number) => void;
  onFlipPreviousSlot: () => void;
}

export const PencilCaseDock: React.FC<PencilCaseDockProps> = ({
  slots,
  activeSlotIndex,
  previousSlotIndex,
  side,
  visible,
  collapsed,
  dockOffsetPx = 0,
  slidersOpen = true,
  onToggleCollapsed,
  onTapSlot,
  onLongPressSlot,
  onFlipPreviousSlot,
}) => {
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);

  if (!visible) return null;

  const edgeInset = dockOffsetPx + (slidersOpen ? 46 : 8);
  const sideStyle: React.CSSProperties =
    side === 'right'
      ? { right: `max(${edgeInset}px, calc(env(safe-area-inset-right, 0px) + ${edgeInset}px))` }
      : { left: `max(${edgeInset}px, calc(env(safe-area-inset-left, 0px) + ${edgeInset}px))` };

  const clearTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setPressedIndex(null);
  };

  if (collapsed) {
    const activeSlot = slots[activeSlotIndex] ?? slots[0];
    return (
      <button
        type="button"
        onClick={onToggleCollapsed}
        style={sideStyle}
        aria-label="Expand Pencil Case"
        title="Expand Pencil Case"
        className="fixed bottom-[86px] z-30 w-10 h-10 rounded-2xl bg-white/98 border border-black/12 shadow-lg flex items-center justify-center text-[#141418] hover:border-[#E85D3F]/60 active:scale-95 transition-transform touch-manipulation"
      >
        <span className="text-[#E85D3F]">{renderSlotIcon(activeSlot, true)}</span>
      </button>
    );
  }

  const previousSlot = slots[previousSlotIndex];
  const prevTitle =
    previousSlot?.label ||
    (previousSlot?.brushTool ? TOOL_DESCRIPTIONS[previousSlot.brushTool]?.label : 'Previous');

  return (
    <aside
      aria-label="Pencil Case"
      style={sideStyle}
      className="fixed bottom-[82px] z-30 w-[44px] py-1 px-1 rounded-2xl bg-white/98 border border-black/12 shadow-[0_6px_20px_rgba(20,20,24,0.16)] flex flex-col items-center gap-1 select-none touch-none"
    >
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-label="Collapse Pencil Case"
        title="Collapse"
        className="w-8 h-5 rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
      >
        {side === 'right' ? (
          <ChevronRight className="w-3.5 h-3.5" />
        ) : (
          <ChevronLeft className="w-3.5 h-3.5" />
        )}
      </button>

      {slots.map((slot, index) => {
        const active = index === activeSlotIndex;
        const pressed = index === pressedIndex;
        return (
          <button
            key={slot.id}
            type="button"
            aria-label={slot.label}
            aria-pressed={active}
            title={active ? `${slot.label} (tap to swap)` : slot.label}
            onPointerDown={() => {
              longPressTriggeredRef.current = false;
              setPressedIndex(index);
              if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current);
              }
              longPressTimerRef.current = window.setTimeout(() => {
                longPressTriggeredRef.current = true;
                setPressedIndex(null);
                if (typeof navigator !== 'undefined' && navigator.vibrate) {
                  try {
                    navigator.vibrate(12);
                  } catch {
                    return;
                  }
                }
                onLongPressSlot(index);
              }, 420);
            }}
            onPointerUp={clearTimer}
            onPointerCancel={clearTimer}
            onPointerLeave={clearTimer}
            onContextMenu={(e) => {
              e.preventDefault();
              clearTimer();
              onLongPressSlot(index);
            }}
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              onTapSlot(index);
            }}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform duration-100 touch-manipulation ${
              active
                ? 'bg-[#E85D3F] text-white shadow-sm shadow-[#E85D3F]/30'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.07]'
            } ${pressed ? 'scale-90' : 'active:scale-95'}`}
          >
            {renderSlotIcon(slot, active)}
          </button>
        );
      })}

      <div className="w-6 h-px bg-black/10 my-0.5" />

      <button
        type="button"
        onClick={onFlipPreviousSlot}
        disabled={previousSlotIndex === activeSlotIndex}
        aria-label={`Flip to ${prevTitle}`}
        title={`Previous: ${prevTitle}`}
        className="w-9 h-8 rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.07] disabled:opacity-35 active:scale-90 transition"
      >
        <Repeat2 className="w-4 h-4" />
      </button>
    </aside>
  );
};
