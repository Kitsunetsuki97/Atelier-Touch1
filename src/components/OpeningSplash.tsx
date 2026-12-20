import React, { useCallback, useEffect, useRef, useState } from 'react';

interface OpeningSplashProps {
  visible: boolean;
  reduceMotion?: boolean;
  onComplete: () => void;
}

const SIZE = 600;
const CENTER = SIZE / 2;
const ARMS = 14;
const COLOR_COUNT = 7;
const SEGMENTS = 96;
const TURNS = 0.9;
const INNER_RADIUS = 138;
const OUTER_RADIUS = 296;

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

const RainbowSpiral: React.FC<{ className?: string; animateDraw?: boolean }> = ({
  className,
  animateDraw = true,
}) => (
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
        pathLength={animateDraw ? 1 : undefined}
        className={animateDraw ? 'splash-draw' : undefined}
        style={{
          stroke: `var(--rainbow-${(idx % COLOR_COUNT) + 1})`,
          ...(animateDraw
            ? {
                animationDelay: `${idx * 0.02}s`,
                animationDuration: '1.1s',
              }
            : undefined),
        }}
      />
    ))}
  </svg>
);

const TOTAL_SPLASH_MS = 1950;
const EXIT_FADE_MS = 420;

export const OpeningSplash: React.FC<OpeningSplashProps> = ({
  visible,
  reduceMotion = false,
  onComplete,
}) => {
  const completedRef = useRef(false);
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(visible);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  // Keep mounted while CSS opacity fade runs cleanly on the compositor thread
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setExiting(false);
      return;
    }
    setExiting(true);
    const unmountTimer = window.setTimeout(
      () => setMounted(false),
      reduceMotion ? 160 : EXIT_FADE_MS + 40
    );
    return () => window.clearTimeout(unmountTimer);
  }, [visible, reduceMotion]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(finish, reduceMotion ? 900 : TOTAL_SPLASH_MS);
    return () => window.clearTimeout(timer);
  }, [visible, reduceMotion, finish]);

  if (!mounted) return null;

  return (
    <div
      onClick={finish}
      data-opening-splash=""
      data-splash-exiting={exiting ? 'true' : 'false'}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && exiting && e.propertyName === 'opacity') {
          setMounted(false);
        }
      }}
      className="fixed inset-0 z-[999] flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-white px-4 text-[oklch(22%_0.02_50)] select-none cursor-pointer"
    >
      <div className="pointer-events-none absolute top-1/2 left-1/2 h-[40rem] w-[40rem] -translate-x-1/2 -translate-y-1/2">
        {/* Lightweight ambient aura avoids expensive SVG blur-xl & mask-image rasterization */}
        <div aria-hidden="true" className="splash-aura absolute inset-0 rounded-full" />
        <RainbowSpiral className="splash-spin absolute inset-0 h-full w-full" />
      </div>

      <div className="splash-fade relative flex flex-col items-center" role="status">
        <h1 className="font-display text-5xl leading-none font-light tracking-tight whitespace-nowrap">
          Atelier <span className="splash-rainbow-text italic">Touch</span>
        </h1>
        <div
          data-splash-track=""
          className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[oklch(22%_0.02_50/0.12)]"
        >
          <div className="splash-fill splash-rainbow-bar h-full origin-left rounded-full" />
        </div>
        <span className="sr-only">Loading</span>
      </div>
    </div>
  );
};
