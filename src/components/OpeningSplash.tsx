import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface OpeningSplashProps {
  visible: boolean;
  reduceMotion?: boolean;
  onComplete: () => void;
}

const INTRO_VIDEO_SRC = '/assets/aistudio/atelier-animation-8fps_5883bfe0.mp4';
const VIDEO_PLAYBACK_RATE = 0.62;

type BrushStrokeKind =
  | 'calligraphy'
  | 'dry-brush'
  | 'gouache-flat'
  | 'watercolor'
  | 'marker-chisel'
  | 'fineliner'
  | 'impasto'
  | 'splatter-tail';

interface SpiralStrokeConfig {
  kind: BrushStrokeKind;
  color: string;
  accentColor?: string;
  scale: number;
  opacity: number;
}

const SPIRAL_SEQUENCE: SpiralStrokeConfig[] = [
  { kind: 'calligraphy', color: '#23232B', scale: 0.88, opacity: 0.86 },
  { kind: 'watercolor', color: '#E85D3F', accentColor: '#F59E0B', scale: 0.96, opacity: 0.72 },
  { kind: 'fineliner', color: '#2F6FED', scale: 0.9, opacity: 0.78 },
  { kind: 'gouache-flat', color: '#E3A028', scale: 0.94, opacity: 0.82 },
  { kind: 'dry-brush', color: '#23232B', scale: 1.0, opacity: 0.76 },
  { kind: 'splatter-tail', color: '#E85D3F', scale: 0.92, opacity: 0.84 },
  { kind: 'watercolor', color: '#4FA3E3', accentColor: '#2F6FED', scale: 1.06, opacity: 0.68 },
  { kind: 'impasto', color: '#2A9D6F', accentColor: '#6EE7B7', scale: 0.98, opacity: 0.85 },
  { kind: 'calligraphy', color: '#C85A32', scale: 1.08, opacity: 0.88 },
  { kind: 'marker-chisel', color: '#8A4F9E', scale: 0.96, opacity: 0.78 },
  { kind: 'dry-brush', color: '#2F6FED', scale: 1.1, opacity: 0.74 },
  { kind: 'gouache-flat', color: '#E85D3F', scale: 1.08, opacity: 0.85 },
  { kind: 'fineliner', color: '#23232B', scale: 1.04, opacity: 0.72 },
  { kind: 'watercolor', color: '#E3A028', accentColor: '#E85D3F', scale: 1.12, opacity: 0.66 },
  { kind: 'splatter-tail', color: '#2A9D6F', scale: 1.06, opacity: 0.82 },
  { kind: 'calligraphy', color: '#23232B', scale: 1.15, opacity: 0.84 },
];

interface ComputedSpiralStroke extends SpiralStrokeConfig {
  id: number;
  x: number;
  y: number;
  angleDeg: number;
  delay: number;
  duration: number;
}

function computeSpiralStrokes(): { strokes: ComputedSpiralStroke[]; guidePath: string } {
  const cx = 400;
  const cy = 400;
  const count = SPIRAL_SEQUENCE.length;
  // Elliptical golden spiral hugging the horizontal "Atelier Touch" wordmark cleanly without overlapping it
  const startTheta = -0.78 * Math.PI;
  const endTheta = 1.95 * Math.PI;

  const evalPoint = (t: number) => {
    const theta = startTheta + t * (endTheta - startTheta);
    const rx = 196 + t * 130;
    const ry = 148 + t * 156;
    const x = cx + rx * Math.cos(theta);
    const y = cy + ry * Math.sin(theta);
    return { theta, rx, ry, x, y };
  };

  const strokes = SPIRAL_SEQUENCE.map((item, idx) => {
    const t = idx / (count - 1);
    const { theta, rx, ry, x, y } = evalPoint(t);

    // Exact tangent along the expanding spiral curve
    const tx = -rx * Math.sin(theta) + 130 * 0.14 * Math.cos(theta);
    const ty = ry * Math.cos(theta) + 156 * 0.14 * Math.sin(theta);
    const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;

    return {
      ...item,
      id: idx,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      angleDeg: Number(angleDeg.toFixed(1)),
      delay: 0.18 + t * 1.55,
      duration: 0.72 + t * 0.18,
    };
  });

  const guideSteps = 96;
  const guideParts: string[] = [];
  for (let i = 0; i <= guideSteps; i++) {
    const { x, y } = evalPoint(i / guideSteps);
    guideParts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }

  return { strokes, guidePath: guideParts.join(' ') };
}

const EASE_STUDIO = [0.22, 1, 0.36, 1] as const;

const BrushStrokeGlyph: React.FC<{
  stroke: ComputedSpiralStroke;
  active: boolean;
  reduceMotion: boolean;
}> = ({ stroke, active, reduceMotion }) => {
  const { kind, color, accentColor, delay, duration, opacity } = stroke;
  const animDuration = reduceMotion ? 0.01 : duration;
  const animDelay = reduceMotion ? 0 : delay;

  switch (kind) {
    case 'calligraphy':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -46 4 Q -8 -11 46 2"
            fill="none"
            stroke={color}
            strokeWidth="12"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -56 7 Q -10 -15 58 0"
            fill="none"
            stroke={color}
            strokeWidth="3.2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.85 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 1.05, delay: animDelay + 0.04, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'dry-brush':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -50 2 Q 0 -9 50 3"
            fill="none"
            stroke={color}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray="24 5 14 4 28 3"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -44 -5 Q 2 -14 46 -2"
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="18 6 22 4"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.65 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.95, delay: animDelay + 0.05, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -38 8 Q 0 -1 42 9"
            fill="none"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="12 5 19 6"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.55 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.9, delay: animDelay + 0.09, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'gouache-flat':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -44 3 Q -2 -10 44 2"
            fill="none"
            stroke={color}
            strokeWidth="16"
            strokeLinecap="butt"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.92 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -40 -1 Q -2 -11 40 -2"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.28 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.9, delay: animDelay + 0.08, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'watercolor':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -48 4 Q 0 -12 48 3"
            fill="none"
            stroke={color}
            strokeWidth="22"
            strokeLinecap="round"
            filter="url(#splash-watercolor-blur)"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.62 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 1.15, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -38 1 Q 2 -11 42 4"
            fill="none"
            stroke={accentColor || color}
            strokeWidth="10"
            strokeLinecap="round"
            filter="url(#splash-watercolor-blur)"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.55 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration, delay: animDelay + 0.08, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'marker-chisel':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -40 4 L 40 -4"
            fill="none"
            stroke={color}
            strokeWidth="14"
            strokeLinecap="square"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.88 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.85, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -34 10 L 34 2"
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="square"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.42 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.8, delay: animDelay + 0.08, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'fineliner':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -52 5 Q 0 -13 52 1"
            fill="none"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.92 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.9, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -40 10 Q 4 -6 46 6"
            fill="none"
            stroke={color}
            strokeWidth="1.2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.55 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.95, delay: animDelay + 0.07, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'impasto':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -42 3 Q -4 -10 42 1"
            fill="none"
            stroke={color}
            strokeWidth="18"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration, delay: animDelay, ease: EASE_STUDIO }}
          />
          <motion.path
            d="M -32 0 Q -2 -9 34 -1"
            fill="none"
            stroke={accentColor || '#FFFFFF'}
            strokeWidth="4.5"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.48 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.9, delay: animDelay + 0.08, ease: EASE_STUDIO }}
          />
        </g>
      );

    case 'splatter-tail':
      return (
        <g opacity={opacity}>
          <motion.path
            d="M -46 3 Q -6 -8 24 0"
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={active ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: animDuration * 0.85, delay: animDelay, ease: EASE_STUDIO }}
          />
          {[
            { cx: 35, cy: -1, r: 3.4, d: 0.16 },
            { cx: 45, cy: 3, r: 2.3, d: 0.22 },
            { cx: 52, cy: -4, r: 1.7, d: 0.27 },
            { cx: 59, cy: 1, r: 1.2, d: 0.31 },
          ].map((dot, idx) => (
            <motion.circle
              key={idx}
              cx={dot.cx}
              cy={dot.cy}
              r={dot.r}
              fill={color}
              initial={{ scale: 0, opacity: 0 }}
              animate={active ? { scale: 1, opacity: 0.88 } : { scale: 0, opacity: 0 }}
              transition={{ duration: 0.35, delay: animDelay + dot.d, ease: EASE_STUDIO }}
            />
          ))}
        </g>
      );
  }
};

export const OpeningSplash: React.FC<OpeningSplashProps> = ({
  visible,
  reduceMotion = false,
  onComplete,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);

  const { strokes: spiralStrokes, guidePath } = useMemo(() => computeSpiralStrokes(), []);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (!visible) return;

    const video = videoRef.current;
    const rate = reduceMotion ? 1 : VIDEO_PLAYBACK_RATE;
    let fallbackTimer: number | null = window.setTimeout(finish, reduceMotion ? 1200 : 4800);
    let endTimer: number | null = null;

    const scheduleEndFinish = () => {
      if (endTimer !== null) window.clearTimeout(endTimer);
      endTimer = window.setTimeout(finish, reduceMotion ? 100 : 720);
    };

    const applyPlaybackRate = () => {
      if (!video) return;
      try {
        video.defaultPlaybackRate = rate;
        video.playbackRate = rate;
      } catch {
        // Ignore browsers restricting playbackRate before load
      }
    };

    const handleLoadedMetadata = () => {
      if (!video) return;
      applyPlaybackRate();
      const rawDurMs =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : 1400;
      const effectiveDurMs = rawDurMs / rate;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      fallbackTimer = window.setTimeout(finish, Math.max(2800, effectiveDurMs + 1900));
    };

    const handleEnded = () => {
      scheduleEndFinish();
    };

    const handleError = () => {
      scheduleEndFinish();
    };

    if (video) {
      video.addEventListener('loadedmetadata', handleLoadedMetadata);
      video.addEventListener('playing', applyPlaybackRate);
      video.addEventListener('ended', handleEnded);
      video.addEventListener('error', handleError);
      video.muted = true;
      video.playsInline = true;
      applyPlaybackRate();
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setVideoReady(true);
        });
      }
    }

    return () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      if (endTimer !== null) window.clearTimeout(endTimer);
      if (video) {
        video.removeEventListener('loadedmetadata', handleLoadedMetadata);
        video.removeEventListener('playing', applyPlaybackRate);
        video.removeEventListener('ended', handleEnded);
        video.removeEventListener('error', handleError);
      }
    };
  }, [visible, reduceMotion, finish]);

  useEffect(() => {
    if (!visible) return;
    const readyTimer = window.setTimeout(() => setVideoReady(true), 120);
    return () => window.clearTimeout(readyTimer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="opening-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: reduceMotion ? 1 : 1.025,
            transition: {
              duration: reduceMotion ? 0.14 : 0.68,
              ease: EASE_STUDIO,
            },
          }}
          onClick={finish}
          role="status"
          aria-label="Atelier Touch opening animation"
          className="fixed inset-0 z-[120] bg-white overflow-hidden flex items-center justify-center p-6 select-none cursor-pointer"
        >
          {/* Soft ambient cotton-paper corner washes */}
          {!reduceMotion && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: videoReady ? 0.4 : 0, scale: videoReady ? 1 : 0.8 }}
                transition={{ duration: 2.2, ease: EASE_STUDIO }}
                className="absolute -top-24 -left-24 w-[52vw] max-w-[440px] aspect-square rounded-full blur-3xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(232,93,63,0.14) 0%, rgba(227,160,40,0.08) 48%, rgba(255,255,255,0) 74%)',
                }}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: videoReady ? 0.36 : 0, scale: videoReady ? 1 : 0.8 }}
                transition={{ duration: 2.4, delay: 0.15, ease: EASE_STUDIO }}
                className="absolute -bottom-28 -right-24 w-[54vw] max-w-[460px] aspect-square rounded-full blur-3xl"
                style={{
                  background:
                    'radial-gradient(circle, rgba(47,111,237,0.12) 0%, rgba(42,157,111,0.07) 48%, rgba(255,255,255,0) 74%)',
                }}
              />
            </div>
          )}

          {/* Expressive Brush-Stroke Spiral Orbiting Around the Logo */}
          <motion.div
            initial={{
              opacity: 0,
              scale: reduceMotion ? 1 : 0.92,
              rotate: reduceMotion ? 0 : -10,
            }}
            animate={{
              opacity: videoReady ? 1 : 0,
              scale: videoReady || reduceMotion ? 1.02 : 0.92,
              rotate: videoReady && !reduceMotion ? 5 : 0,
            }}
            transition={{
              opacity: { duration: reduceMotion ? 0.16 : 0.7, ease: EASE_STUDIO },
              scale: { duration: reduceMotion ? 0.16 : 3.2, ease: EASE_STUDIO },
              rotate: { duration: reduceMotion ? 0.16 : 3.6, ease: 'easeOut' },
            }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <svg
              viewBox="0 0 800 800"
              className="w-[min(104vw,760px)] h-[min(104vw,760px)] max-h-[min(96dvh,760px)] overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <filter id="splash-watercolor-blur" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="3.4" />
                </filter>
              </defs>

              {/* Delicate guide spiral ink thread tracing beneath the brush strokes */}
              <motion.path
                d={guidePath}
                fill="none"
                stroke="#141418"
                strokeWidth="0.9"
                strokeDasharray="3 8"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={
                  videoReady
                    ? { pathLength: 1, opacity: 0.11 }
                    : { pathLength: 0, opacity: 0 }
                }
                transition={{ duration: reduceMotion ? 0.01 : 2.3, delay: 0.1, ease: EASE_STUDIO }}
              />

              {spiralStrokes.map((s) => (
                <g key={s.id} transform={`translate(${s.x}, ${s.y}) rotate(${s.angleDeg}) scale(${s.scale})`}>
                  <BrushStrokeGlyph
                    stroke={s}
                    active={videoReady}
                    reduceMotion={reduceMotion}
                  />
                </g>
              ))}
            </svg>
          </motion.div>

          {/* Centered Logo Animation Blended Seamlessly on White */}
          <motion.div
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.93, y: reduceMotion ? 0 : 8 }}
            animate={{
              opacity: videoReady ? 1 : 0,
              scale: videoReady || reduceMotion ? 1 : 0.93,
              y: videoReady || reduceMotion ? 0 : 8,
              transition: {
                duration: reduceMotion ? 0.16 : 0.88,
                ease: EASE_STUDIO,
              },
            }}
            className="relative z-10 w-full h-full flex items-center justify-center pointer-events-none"
          >
            <video
              ref={videoRef}
              src={INTRO_VIDEO_SRC}
              autoPlay
              muted
              playsInline
              preload="auto"
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              className="max-w-[min(78vw,390px)] max-h-[min(68dvh,510px)] w-auto h-auto object-contain block mix-blend-multiply"
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
