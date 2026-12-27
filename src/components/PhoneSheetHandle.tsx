import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye } from 'lucide-react';

export type PhoneSheetDetent = 'compact' | 'expanded';

export interface PhoneSheetController {
  detent: PhoneSheetDetent;
  isExpanded: boolean;
  peeking: boolean;
  dragOffsetY: number;
  dragging: boolean;
  /** True when user has manually resized or is actively dragging the mobile sheet. */
  hasCustomHeight: boolean;
  toggleDetent: () => void;
  setDetent: (next: PhoneSheetDetent) => void;
  startPeek: () => void;
  endPeek: () => void;
  handlePointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  handlePointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  /** Inline height & transform style for smooth unlocked vertical sheet resizing on mobile. */
  sheetDragStyle: React.CSSProperties | undefined;
  /** Extra opacity class while peeking through the sheet at the live canvas. */
  peekOpacityClass: string;
}

const COMPACT_RATIO = 0.52;
const EXPANDED_RATIO = 0.84;
const MIN_HEIGHT_RATIO = 0.28;
const MAX_HEIGHT_RATIO = 0.92;
const DISMISS_HEIGHT_RATIO = 0.22;

function getViewportMetrics() {
  if (typeof window === 'undefined') {
    return { vw: 390, vh: 844, isMobile: true };
  }
  const vw = window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  return { vw, vh, isMobile: vw < 640 };
}

/**
 * Shared mobile bottom-sheet gesture controller:
 * - Opens in a half-height compact detent (~52% viewport) so the upper canvas stays visible.
 * - Lift or lower the top grabber tab smoothly to ANY height (28%–92% of viewport) without snapping back.
 * - Pull past the bottom dismiss zone (or brisk downward flick) to close.
 * - Tap the grabber (or left chevron) to toggle between compact and tall height.
 * - Hold the handle still (230ms) or press-and-hold the Peek eye button to inspect the canvas underneath.
 */
export function usePhoneSheet(
  open: boolean,
  onClose: () => void,
  initialDetent: PhoneSheetDetent = 'compact'
): PhoneSheetController {
  const [detent, setDetentState] = useState<PhoneSheetDetent>(initialDetent);
  const [customHeightPx, setCustomHeightPx] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    () => getViewportMetrics().isMobile
  );

  const dragRef = useRef<{
    pointerId: number | null;
    startY: number;
    startHeightPx: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
    longPressTimer: number | null;
    triggeredPeek: boolean;
  }>({
    pointerId: null,
    startY: 0,
    startHeightPx: 420,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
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

  // Keep viewport breakpoint & bounds in sync on resize/orientation change
  useEffect(() => {
    const onResize = () => {
      const { vh, isMobile } = getViewportMetrics();
      setIsMobileViewport(isMobile);
      if (!isMobile) {
        setCustomHeightPx(null);
        setDragOffsetY(0);
      } else {
        setCustomHeightPx((prev) => {
          if (prev === null) return null;
          const minH = Math.round(vh * MIN_HEIGHT_RATIO);
          const maxH = Math.round(vh * MAX_HEIGHT_RATIO);
          return Math.min(maxH, Math.max(minH, prev));
        });
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Reset cleanly every time the sheet opens or closes
  useEffect(() => {
    if (open) {
      setDetentState(initialDetent);
      setCustomHeightPx(null);
      setDragOffsetY(0);
      setDragging(false);
      setPeeking(false);
    } else {
      clearLongPress();
      setPeeking(false);
      setDragging(false);
      setDragOffsetY(0);
      setCustomHeightPx(null);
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

  const setDetent = useCallback((next: PhoneSheetDetent) => {
    const { vh, isMobile } = getViewportMetrics();
    setDetentState(next);
    if (isMobile) {
      const targetH = Math.round(vh * (next === 'expanded' ? EXPANDED_RATIO : COMPACT_RATIO));
      setCustomHeightPx(targetH);
    } else {
      setCustomHeightPx(null);
    }
    setDragOffsetY(0);
  }, []);

  const toggleDetent = useCallback(() => {
    setDetent(detent === 'expanded' ? 'compact' : 'expanded');
  }, [detent, setDetent]);

  const startPeek = useCallback(() => setPeeking(true), []);
  const endPeek = useCallback(() => setPeeking(false), []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      // Ignore secondary clicks or taps on nested action buttons
      if (e.button > 0) return;
      if ((e.target as HTMLElement | null)?.closest('button[data-sheet-action]')) return;
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      clearLongPress();

      const { vh } = getViewportMetrics();
      const parentSheet = e.currentTarget.parentElement;
      const measuredHeight =
        parentSheet?.getBoundingClientRect().height ||
        Math.round(vh * (detent === 'expanded' ? EXPANDED_RATIO : COMPACT_RATIO));
      const now = performance.now();

      dragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startHeightPx: Math.round(measuredHeight),
        lastY: e.clientY,
        lastTime: now,
        velocityY: 0,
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
    [clearLongPress, detent]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (drag.pointerId !== e.pointerId) return;
      const dy = e.clientY - drag.startY;
      const now = performance.now();
      const dt = Math.max(8, now - drag.lastTime);
      drag.velocityY = (e.clientY - drag.lastY) / dt;
      drag.lastY = e.clientY;
      drag.lastTime = now;

      if (Math.abs(dy) > 5) {
        drag.moved = true;
        clearLongPress();
        if (drag.triggeredPeek) {
          drag.triggeredPeek = false;
          setPeeking(false);
        }
      }
      if (!drag.moved) return;

      const { vh } = getViewportMetrics();
      const minH = Math.round(vh * MIN_HEIGHT_RATIO);
      const maxH = Math.round(vh * MAX_HEIGHT_RATIO);
      const rawNextHeight = drag.startHeightPx - dy;

      if (rawNextHeight < minH) {
        // Past minimum height -> glide downward smoothly as a dismiss cue
        setCustomHeightPx(minH);
        setDragOffsetY(Math.min(240, minH - rawNextHeight));
      } else {
        // Unlocked 1:1 vertical tracking anywhere between minH and maxH
        const clampedH = Math.min(maxH, Math.round(rawNextHeight));
        setCustomHeightPx(clampedH);
        setDragOffsetY(0);
        const nextDetent: PhoneSheetDetent =
          clampedH >= vh * 0.64 ? 'expanded' : 'compact';
        setDetentState((prev) => (prev === nextDetent ? prev : nextDetent));
      }
    },
    [clearLongPress]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
      const drag = dragRef.current;
      if (drag.pointerId !== e.pointerId) return;
      clearLongPress();

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      const dy = e.clientY - drag.startY;
      const velocityY = drag.velocityY;
      const wasMoved = drag.moved;
      const wasPeek = drag.triggeredPeek;
      const rawFinalHeight = drag.startHeightPx - dy;

      drag.pointerId = null;
      drag.triggeredPeek = false;
      setDragging(false);
      setDragOffsetY(0);
      setPeeking(false);

      if (cancelled || wasPeek) return;

      if (!wasMoved) {
        // Simple tap on grabber toggles compact <-> expanded height
        const next: PhoneSheetDetent = detent === 'expanded' ? 'compact' : 'expanded';
        setDetent(next);
        return;
      }

      const { vh } = getViewportMetrics();
      const minH = Math.round(vh * MIN_HEIGHT_RATIO);
      const maxH = Math.round(vh * MAX_HEIGHT_RATIO);
      const dismissH = Math.round(vh * DISMISS_HEIGHT_RATIO);

      // Dismiss only on an intentional pull past the bottom zone or brisk flick from low height
      const pulledPastDismiss = rawFinalHeight < dismissH;
      const fastFlickDismiss = velocityY > 0.85 && rawFinalHeight < vh * 0.46;
      if (pulledPastDismiss || fastFlickDismiss) {
        onClose();
        return;
      }

      // Stay smoothly right where the user positioned the sheet — unlocked!
      const settledHeight = Math.min(maxH, Math.max(minH, Math.round(rawFinalHeight)));
      setCustomHeightPx(settledHeight);
      setDetentState(settledHeight >= vh * 0.64 ? 'expanded' : 'compact');
    },
    [clearLongPress, detent, onClose, setDetent]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishDrag(e, false),
    [finishDrag]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLElement>) => finishDrag(e, true),
    [finishDrag]
  );

  let sheetDragStyle: React.CSSProperties | undefined;
  if (isMobileViewport && (customHeightPx !== null || dragOffsetY !== 0 || dragging)) {
    sheetDragStyle = {
      ...(customHeightPx !== null
        ? {
            height: `${customHeightPx}px`,
            maxHeight: `${customHeightPx}px`,
          }
        : {}),
      ...(dragOffsetY !== 0
        ? { transform: `translate3d(0, ${Math.round(dragOffsetY)}px, 0)` }
        : {}),
      transition: dragging ? 'none' : 'height 180ms cubic-bezier(0.22, 1, 0.36, 1), max-height 180ms cubic-bezier(0.22, 1, 0.36, 1)',
    };
  }

  const peekOpacityClass = peeking
    ? 'opacity-[0.14] transition-opacity duration-150'
    : '';

  return {
    detent,
    isExpanded: detent === 'expanded',
    peeking,
    dragOffsetY,
    dragging,
    hasCustomHeight: isMobileViewport && customHeightPx !== null,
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
 * Clean tactile grabber bar for mobile bottom sheets (< sm).
 * - Lift or pull the bar smoothly to any height (stays where you let go), or pull low to dismiss.
 * - Tap the bar or chevron to jump between compact and tall heights.
 * - Hold the bar or Eye button to peek at the canvas underneath.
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
    className={`sm:hidden relative h-9 px-3 flex items-center justify-center shrink-0 select-none cursor-grab active:cursor-grabbing ${bgClassName}`}
    title="Drag up or down to resize freely · Pull low to close · Hold to peek canvas"
  >
    {/* Quick height toggle chevron on left */}
    <button
      type="button"
      data-sheet-action="resize"
      onClick={(e) => {
        e.stopPropagation();
        sheet.toggleDetent();
      }}
      aria-label={sheet.isExpanded ? 'Shrink panel to compact height' : 'Expand panel taller'}
      title={sheet.isExpanded ? 'Compact height' : 'Expand taller'}
      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#7A7A8A] hover:text-[#141418] hover:bg-black/[0.05] active:scale-90 transition"
    >
      {sheet.isExpanded ? (
        <ChevronDown className="w-4 h-4" />
      ) : (
        <ChevronUp className="w-4 h-4" />
      )}
    </button>

    {/* Centered tactile grabber pill */}
    <div
      className={`h-[4.5px] rounded-full transition-all duration-150 ${
        sheet.dragging || sheet.peeking
          ? 'w-14 bg-[#E85D3F]/80'
          : 'w-11 bg-black/18'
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
      className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center transition ${
        sheet.peeking
          ? 'text-[#E85D3F] bg-[#E85D3F]/12'
          : 'text-[#7A7A8A] hover:text-[#141418] hover:bg-black/[0.05]'
      }`}
    >
      <Eye className="w-4 h-4" />
    </button>
  </div>
);
