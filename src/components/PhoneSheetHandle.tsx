import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye } from 'lucide-react';

export type PhoneSheetDetent = 'compact' | 'expanded';

export interface PhoneSheetController {
  detent: PhoneSheetDetent;
  isExpanded: boolean;
  peeking: boolean;
  dragOffsetY: number;
  dragging: boolean;
  toggleDetent: () => void;
  setDetent: (next: PhoneSheetDetent) => void;
  startPeek: () => void;
  endPeek: () => void;
  handlePointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  /** Inline transform style for smooth GPU-only vertical drag translation on phone sheets. */
  sheetDragStyle: React.CSSProperties | undefined;
  /** Extra opacity class while peeking through the sheet at the live canvas. */
  peekOpacityClass: string;
}

/**
 * Shared mobile bottom-sheet gesture controller:
 * - Opens in a half-height compact detent (~48-52dvh) so the upper canvas stays unobstructed.
 * - Drag handle down to close (or shrink from expanded -> compact).
 * - Drag handle up (or tap it) to expand for extra scrolling room.
 * - Hold the handle still (240ms) or press-and-hold the Peek eye button to turn the sheet
 *   translucent and inspect the live artwork underneath.
 */
export function usePhoneSheet(
  open: boolean,
  onClose: () => void,
  initialDetent: PhoneSheetDetent = 'compact'
): PhoneSheetController {
  const [detent, setDetent] = useState<PhoneSheetDetent>(initialDetent);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [peeking, setPeeking] = useState(false);

  const dragRef = useRef<{
    pointerId: number | null;
    startY: number;
    startTime: number;
    moved: boolean;
    longPressTimer: number | null;
    triggeredPeek: boolean;
  }>({
    pointerId: null,
    startY: 0,
    startTime: 0,
    moved: false,
    longPressTimer: null,
    triggeredPeek: false,
  });

  const clearLongPress = useCallback(() => {
    if (dragRef.current.longPressTimer !== null) {
      window.clearTimeout(dragRef.current.longPressTimer);
      dragRef.current.longPressTimer = null;
    }
  }, []);

  // Reset to compact half-height every time the popover opens
  useEffect(() => {
    if (open) {
      setDetent(initialDetent);
      setDragOffsetY(0);
      setDragging(false);
      setPeeking(false);
    } else {
      clearLongPress();
      setPeeking(false);
      setDragging(false);
      setDragOffsetY(0);
    }
  }, [open, initialDetent, clearLongPress]);

  // Safety cleanup if window blurs during peek
  useEffect(() => {
    if (!peeking) return;
    const clear = () => setPeeking(false);
    window.addEventListener('pointerup', clear, { passive: true });
    window.addEventListener('pointercancel', clear, { passive: true });
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
      window.removeEventListener('blur', clear);
    };
  }, [peeking]);

  const toggleDetent = useCallback(() => {
    setDetent((prev) => (prev === 'compact' ? 'expanded' : 'compact'));
  }, []);

  const startPeek = useCallback(() => setPeeking(true), []);
  const endPeek = useCallback(() => setPeeking(false), []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      // Ignore secondary clicks or taps on nested buttons (like the explicit peek button)
      if (e.button > 0) return;
      if ((e.target as HTMLElement | null)?.closest('button[data-sheet-action]')) return;
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      clearLongPress();
      dragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startTime: performance.now(),
        moved: false,
        triggeredPeek: false,
        longPressTimer: window.setTimeout(() => {
          if (dragRef.current.pointerId === e.pointerId && !dragRef.current.moved) {
            dragRef.current.triggeredPeek = true;
            setPeeking(true);
          }
        }, 230),
      };
      setDragging(true);
      setDragOffsetY(0);
    },
    [clearLongPress]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (dragRef.current.pointerId !== e.pointerId) return;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dy) > 7) {
        dragRef.current.moved = true;
        clearLongPress();
        if (dragRef.current.triggeredPeek) {
          dragRef.current.triggeredPeek = false;
          setPeeking(false);
        }
      }
      if (!dragRef.current.moved) return;
      // Rubber-band slightly when dragging up, linear when pulling down
      const visualOffset = dy < 0 ? Math.max(-52, dy * 0.45) : Math.min(220, dy);
      setDragOffsetY(visualOffset);
    },
    [clearLongPress]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
      if (dragRef.current.pointerId !== e.pointerId) return;
      clearLongPress();
      const dy = e.clientY - dragRef.current.startY;
      const elapsed = Math.max(16, performance.now() - dragRef.current.startTime);
      const velocity = dy / elapsed; // px/ms
      const wasMoved = dragRef.current.moved;
      const wasPeek = dragRef.current.triggeredPeek;

      dragRef.current.pointerId = null;
      dragRef.current.triggeredPeek = false;
      setDragging(false);
      setDragOffsetY(0);
      setPeeking(false);

      if (cancelled || wasPeek) return;

      if (!wasMoved) {
        // Simple tap on grabber toggles compact <-> expanded
        setDetent((prev) => (prev === 'compact' ? 'expanded' : 'compact'));
        return;
      }

      // Drag up -> expand
      if (dy < -32 || velocity < -0.45) {
        setDetent('expanded');
        return;
      }

      // Drag down -> shrink from expanded to compact, or close from compact
      if (dy > 58 || velocity > 0.52) {
        if (detent === 'expanded' && dy < 150 && velocity < 0.95) {
          setDetent('compact');
        } else {
          onClose();
        }
      } else if (dy > 26 && detent === 'expanded') {
        setDetent('compact');
      }
    },
    [clearLongPress, detent, onClose]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishDrag(e, false),
    [finishDrag]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishDrag(e, true),
    [finishDrag]
  );

  const sheetDragStyle: React.CSSProperties | undefined =
    dragOffsetY !== 0
      ? {
          transform: `translate3d(0, ${Math.round(dragOffsetY)}px, 0)`,
          transition: 'none',
        }
      : undefined;

  const peekOpacityClass = peeking
    ? 'opacity-[0.14] transition-opacity duration-150'
    : '';

  return {
    detent,
    isExpanded: detent === 'expanded',
    peeking,
    dragOffsetY,
    dragging,
    toggleDetent,
    setDetent,
    startPeek,
    endPeek,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    sheetDragStyle,
    peekOpacityClass,
  };
}

interface PhoneSheetHandleProps {
  sheet: PhoneSheetController;
  /** Optional background surface matching the sheet header. */
  bgClassName?: string;
}

/**
 * Slim tactile grabber strip shown on mobile sheets (< sm).
 * - Tap or drag up/down to switch between compact half-sheet & expanded height, or pull down to close.
 * - Hold the handle or press-and-hold the Eye icon to peek at the full canvas underneath.
 */
export const PhoneSheetHandle: React.FC<PhoneSheetHandleProps> = ({
  sheet,
  bgClassName = 'bg-white',
}) => (
  <div
    onPointerDown={sheet.handlePointerDown}
    onPointerMove={sheet.handlePointerMove}
    onPointerUp={sheet.handlePointerUp}
    onPointerCancel={sheet.handlePointerCancel}
    style={{ touchAction: 'none' }}
    className={`sm:hidden relative h-7 px-3 flex items-center justify-center shrink-0 select-none cursor-grab active:cursor-grabbing ${bgClassName}`}
    title="Drag down to close · Drag up or tap to resize · Hold to peek canvas"
  >
    {/* Subtle expand/collapse chevron on left */}
    <button
      type="button"
      data-sheet-action="resize"
      onClick={(e) => {
        e.stopPropagation();
        sheet.toggleDetent();
      }}
      aria-label={sheet.isExpanded ? 'Shrink panel to half height' : 'Expand panel taller'}
      title={sheet.isExpanded ? 'Compact half-sheet' : 'Expand taller'}
      className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E9E] hover:text-[#141418] active:scale-90 transition"
    >
      {sheet.isExpanded ? (
        <ChevronDown className="w-3.5 h-3.5" />
      ) : (
        <ChevronUp className="w-3.5 h-3.5" />
      )}
    </button>

    {/* Centered grabber bar */}
    <div
      className={`h-1 rounded-full transition-all duration-150 ${
        sheet.dragging || sheet.peeking ? 'w-12 bg-[#E85D3F]/75' : 'w-10 bg-black/20'
      }`}
    />

    {/* Press-and-hold canvas peek affordance on right */}
    <button
      type="button"
      data-sheet-action="peek"
      onPointerDown={(e) => {
        e.stopPropagation();
        sheet.startPeek();
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        sheet.endPeek();
      }}
      onPointerLeave={sheet.endPeek}
      onPointerCancel={sheet.endPeek}
      aria-label="Hold to peek at canvas underneath"
      title="Hold to peek at canvas"
      className={`absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center transition ${
        sheet.peeking
          ? 'text-[#E85D3F] bg-[#E85D3F]/12'
          : 'text-[#8E8E9E] hover:text-[#141418]'
      }`}
    >
      <Eye className="w-3.5 h-3.5" />
    </button>
  </div>
);
