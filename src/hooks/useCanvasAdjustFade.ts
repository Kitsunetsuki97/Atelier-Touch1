import { useCallback, useEffect, useRef, useState } from 'react';

interface UseCanvasAdjustFadeOptions {
  /** Extra external flag (e.g. actively dragging a shape, lasso, transform handle, or liquify stroke). */
  externalActive?: boolean;
  /** Target opacity class when adjusting canvas-changing controls. */
  fadeOpacityClass?: string;
}

/**
 * Gently turns canvas-facing toolboxes translucent whenever the user drags a range
 * slider, interacts with a `[data-canvas-adjust]` control, or drags directly on
 * the canvas (`externalActive`), so the artwork remains clearly visible underneath.
 */
export function useCanvasAdjustFade(options: UseCanvasAdjustFadeOptions = {}) {
  const { externalActive = false, fadeOpacityClass = 'opacity-35' } = options;
  const [draggingSlider, setDraggingSlider] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!draggingSlider) return;
    const clear = () => setDraggingSlider(false);
    window.addEventListener('pointerup', clear, { passive: true });
    window.addEventListener('pointercancel', clear, { passive: true });
    window.addEventListener('touchend', clear, { passive: true });
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
      window.removeEventListener('touchend', clear);
      window.removeEventListener('blur', clear);
    };
  }, [draggingSlider]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const pulseFade = useCallback((ms = 360) => {
    setPulsing(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setPulsing(false);
      timerRef.current = null;
    }, ms);
  }, []);

  const onPointerDownCapture = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range') ||
      target.closest('[data-canvas-adjust]')
    ) {
      setDraggingSlider(true);
    }
  }, []);

  const onChangeCapture = useCallback((e: React.FormEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range') {
      setDraggingSlider(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setDraggingSlider(false);
        timerRef.current = null;
      }, 280);
    }
  }, []);

  const isCanvasFading = externalActive || draggingSlider || pulsing;

  return {
    isCanvasFading,
    pulseFade,
    fadeProps: {
      onPointerDownCapture,
      onChangeCapture,
    },
    fadeClassName: isCanvasFading
      ? `transition-opacity duration-150 ${fadeOpacityClass}`
      : 'transition-opacity duration-200',
  };
}
