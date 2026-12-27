import React from 'react';
import { AnimatePresence, motion, type Transition } from 'motion/react';

export type PanelSlideOrigin =
  | 'right'
  | 'left'
  | 'bottom'
  | 'top'
  | 'center'
  | 'sheet-right'
  | 'sheet-left'
  | 'sheet-bottom-right'
  | 'sheet-bottom-left';

export const PANEL_ENTER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const PANEL_EXIT_EASE: [number, number, number, number] = [0.4, 0, 1, 1];

export const PANEL_ENTER_TRANSITION: Transition = {
  duration: 0.18,
  ease: PANEL_ENTER_EASE,
};

export const PANEL_EXIT_TRANSITION: Transition = {
  duration: 0.12,
  ease: PANEL_EXIT_EASE,
};

export const BACKDROP_ENTER_TRANSITION: Transition = {
  duration: 0.14,
  ease: 'easeOut',
};

export const BACKDROP_EXIT_TRANSITION: Transition = {
  duration: 0.1,
  ease: 'easeIn',
};

function isDesktopViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= 640;
}

export function getPanelMotionProps(origin: PanelSlideOrigin) {
  const desktop = isDesktopViewport();

  let offsetX = 0;
  let offsetY = 0;
  let initialScale = 0.985;

  switch (origin) {
    case 'right':
      offsetX = 28;
      initialScale = 0.99;
      break;
    case 'left':
      offsetX = -28;
      initialScale = 0.99;
      break;
    case 'bottom':
      offsetY = 22;
      initialScale = 0.985;
      break;
    case 'top':
      offsetY = -12;
      initialScale = 0.975;
      break;
    case 'center':
      offsetY = 14;
      initialScale = 0.965;
      break;
    case 'sheet-right':
      if (desktop) {
        offsetX = 20;
        offsetY = -6;
        initialScale = 0.98;
      } else {
        offsetY = 24;
        initialScale = 0.985;
      }
      break;
    case 'sheet-left':
      if (desktop) {
        offsetX = -20;
        offsetY = -6;
        initialScale = 0.98;
      } else {
        offsetY = 24;
        initialScale = 0.985;
      }
      break;
    case 'sheet-bottom-right':
      if (desktop) {
        offsetX = 16;
        offsetY = 14;
        initialScale = 0.98;
      } else {
        offsetY = 24;
        initialScale = 0.985;
      }
      break;
    case 'sheet-bottom-left':
      if (desktop) {
        offsetX = -14;
        offsetY = 18;
        initialScale = 0.985;
      } else {
        offsetY = 24;
        initialScale = 0.985;
      }
      break;
  }

  return {
    initial: { opacity: 0, x: offsetX, y: offsetY, scale: initialScale },
    animate: {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      transition: PANEL_ENTER_TRANSITION,
    },
    exit: {
      opacity: 0,
      x: Math.round(offsetX * 0.75),
      y: Math.round(offsetY * 0.75),
      scale: initialScale,
      transition: PANEL_EXIT_TRANSITION,
    },
  };
}

interface AnimatedPopoverBackdropProps {
  open: boolean;
  className: string;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

/**
 * Shared AnimatePresence backdrop for studio popovers and modals.
 * Automatically disables pointer events while exiting so strokes on the canvas
 * can begin immediately without waiting for the 140ms close animation.
 */
export const AnimatedPopoverBackdrop: React.FC<AnimatedPopoverBackdropProps> = ({
  open,
  className,
  onPointerDown,
  children,
}) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: BACKDROP_ENTER_TRANSITION }}
        exit={{
          opacity: 0,
          pointerEvents: 'none',
          transition: BACKDROP_EXIT_TRANSITION,
        }}
        className={className}
        onPointerDown={onPointerDown}
      >
        {children}
      </motion.div>
    )}
  </AnimatePresence>
);
