import React, { useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface OpeningSplashProps {
  visible: boolean;
  reduceMotion?: boolean;
  onComplete: () => void;
}

const SIZE = 600;
const CENTER = SIZE / 2;
const ARMS = 14;
const COLOR_COUNT = 7;
const SEGMENTS = 180;
const TURNS = 0.9;
const INNER_RADIUS = 138;
const OUTER_RADIUS = 300;

function buildSpiralPath(armIndex: number): string {
  const startAngle = (armIndex / ARMS) * Math.PI * 2;
  const points: string[] = [];
  for (let s = 0; s <= SEGMENTS; s += 1) {
    const t = s / SEGMENTS;
    const angle = startAngle + t * TURNS * Math.PI * 2;
    const radius = INNER_RADIUS * (OUTER_RADIUS / INNER_RADIUS) ** t;
    const x = (CENTER + Math.cos(angle) * radius).toFixed(1);
    const y = (CENTER + Math.sin(angle) * radius).toFixed(1);
    points.push(`${s === 0 ? 'M' : 'L'} ${x} ${y}`);
  }
  return points.join(' ');
}

const SPIRAL_PATHS = Array.from({ length: ARMS }, (_, i) => buildSpiralPath(i));

const RainbowSpiral: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox={`0 0 ${SIZE} ${SIZE}`}
    fill="none"
    strokeWidth={5}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {SPIRAL_PATHS.map((d, idx) => (
      <path
        key={d}
        d={d}
        pathLength={1}
        className="splash-draw"
        style={{
          stroke: `var(--rainbow-${(idx % COLOR_COUNT) + 1})`,
          animationDelay: `${idx * 0.05}s`,
          animationDuration: '2.4s',
        }}
      />
    ))}
  </svg>
);

const TOTAL_SPLASH_MS = 4350;

export const OpeningSplash: React.FC<OpeningSplashProps> = ({
  visible,
  reduceMotion = false,
  onComplete,
}) => {
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(finish, reduceMotion ? 950 : TOTAL_SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, [visible, reduceMotion, finish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="opening-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: {
              duration: reduceMotion ? 0.14 : 0.6,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
          onClick={finish}
          className="fixed inset-0 z-[120] flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-white px-4 text-[oklch(22%_0.02_50)] select-none cursor-pointer"
        >
          <div className="splash-spiral-mask pointer-events-none absolute top-1/2 left-1/2 h-[40rem] w-[40rem] -translate-x-1/2 -translate-y-1/2">
            <RainbowSpiral className="splash-spin absolute inset-0 h-full w-full opacity-40 blur-xl" />
            <RainbowSpiral className="splash-spin absolute inset-0 h-full w-full" />
          </div>

          <div
            className="splash-fade relative flex flex-col items-center"
            style={{ animationDelay: '1s' }}
            role="status"
          >
            <h1 className="font-display text-5xl leading-none font-light tracking-tight whitespace-nowrap">
              Atelier <span className="splash-rainbow-text italic">Touch</span>
            </h1>
            <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[oklch(22%_0.02_50/0.12)]">
              <div className="splash-fill splash-rainbow-bar h-full origin-left rounded-full" />
            </div>
            <span className="sr-only">Loading</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
