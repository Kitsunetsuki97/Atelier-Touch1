import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  Eraser,
  Layers,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CanvasBgMode, LayerMeta } from '../types/studio';
import { exportFramesToVideo } from '../utils/timelapseRecorder';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';

export type AnimationLoopMode = 'loop' | 'ping-pong' | 'one-shot';

export type AnimationEffectType =
  | 'none'
  | 'fade-in'
  | 'fade-out'
  | 'fade-both'
  | 'crossfade'
  | 'flash'
  | 'shake'
  | 'zoom-pulse'
  | 'slide-left'
  | 'slide-right';

export interface AnimationPlaybackEffect {
  opacity: number;
  transform: string;
  flashOpacity: number;
}

export interface AnimationOnionConfig {
  enabled: boolean;
  frameCount: number; // 1 to 3 previous & next frames
  opacity: number; // 0.1 to 0.7
  colorTint: boolean; // red for previous, green for next
}

interface AnimationAssistBarProps {
  open: boolean;
  layers: LayerMeta[];
  activeLayerId: string;
  background: CanvasBgMode;
  canvasWidth: number;
  canvasHeight: number;
  layerCanvases: React.RefObject<Map<string, HTMLCanvasElement>>;
  thumbnailVersion: number;
  onionConfig: AnimationOnionConfig;
  bgPinned: boolean;
  insetLeft?: number;
  insetRight?: number;
  onSelectFrame: (layerId: string) => void;
  onAddFrame: () => void;
  onDuplicateFrame: (layerId: string) => void;
  onDeleteFrame: (layerId: string) => void;
  onClearFrame?: (layerId: string) => void;
  onReorderFrame?: (fromIndex: number, toIndex: number) => void;
  onReverseFrames?: () => void;
  onChangeOnionConfig: (next: AnimationOnionConfig) => void;
  onToggleBgPin: () => void;
  onPlaybackEffect?: (effect: AnimationPlaybackEffect | null) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const ANIMATION_EFFECTS: { id: AnimationEffectType; label: string; desc: string }[] = [
  { id: 'none', label: 'None', desc: 'Crisp raw frame playback' },
  { id: 'fade-in', label: 'Fade In', desc: 'Smooth fade in at the start' },
  { id: 'fade-out', label: 'Fade Out', desc: 'Smooth fade out at the end' },
  { id: 'fade-both', label: 'Fade In & Out', desc: 'Gentle opening & closing fade' },
  { id: 'crossfade', label: 'Crossfade', desc: 'Dissolve smoothly between frames' },
  { id: 'flash', label: 'Flash', desc: 'Quick bright pulse on frame cuts' },
  { id: 'shake', label: 'Shake', desc: 'Energetic kinetic camera wobble' },
  { id: 'zoom-pulse', label: 'Zoom Pulse', desc: 'Subtle breathing scale motion' },
  { id: 'slide-left', label: 'Slide Left', desc: 'Each frame glides in from right' },
  { id: 'slide-right', label: 'Slide Right', desc: 'Each frame glides in from left' },
];

const HOLD_OPTIONS = [1, 2, 3, 4] as const;

function computeEffectFrameState(
  effect: AnimationEffectType,
  intensity: number,
  sequenceIdx: number,
  sequenceLen: number,
  frameProgress: number // 0..1 within current frame slot
): AnimationPlaybackEffect {
  if (effect === 'none' || sequenceLen <= 0) {
    return { opacity: 1, transform: 'none', flashOpacity: 0 };
  }

  const strength = Math.max(0.1, Math.min(1, intensity));
  const globalProgress =
    sequenceLen <= 1 ? frameProgress : (sequenceIdx + frameProgress) / sequenceLen;
  const fadeSpan = Math.max(0.15, Math.min(0.45, 0.16 + strength * 0.24));

  switch (effect) {
    case 'fade-in': {
      const t = Math.min(1, globalProgress / fadeSpan);
      return { opacity: Math.max(0.04, t), transform: 'none', flashOpacity: 0 };
    }
    case 'fade-out': {
      const rem = 1 - globalProgress;
      const t = Math.min(1, rem / fadeSpan);
      return { opacity: Math.max(0.04, t), transform: 'none', flashOpacity: 0 };
    }
    case 'fade-both': {
      const fadeIn = Math.min(1, globalProgress / fadeSpan);
      const fadeOut = Math.min(1, (1 - globalProgress) / fadeSpan);
      return { opacity: Math.max(0.04, Math.min(fadeIn, fadeOut)), transform: 'none', flashOpacity: 0 };
    }
    case 'crossfade': {
      // Live preview uses gentle opacity dip at the cut; export renders true pixel crossfade
      const edge = Math.min(1, frameProgress / Math.max(0.2, 0.3 + strength * 0.35));
      const opacity = 1 - (1 - edge) * (0.48 * strength);
      return { opacity, transform: 'none', flashOpacity: 0 };
    }
    case 'flash': {
      const decay = Math.pow(Math.max(0, 1 - frameProgress * 1.9), 2);
      return { opacity: 1, transform: 'none', flashOpacity: decay * strength * 0.72 };
    }
    case 'shake': {
      const amp = strength * 14;
      const decay = 1 - frameProgress * 0.55;
      const seed = sequenceIdx * 2.13 + frameProgress * 18.0;
      const dx = Math.sin(seed * 2.7) * amp * decay;
      const dy = Math.cos(seed * 3.1) * amp * 0.7 * decay;
      const rot = Math.sin(seed * 1.9) * strength * 1.2 * decay;
      return {
        opacity: 1,
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`,
        flashOpacity: 0,
      };
    }
    case 'zoom-pulse': {
      const wave = Math.sin(globalProgress * Math.PI * 2);
      const scale = 1 + (0.04 + strength * 0.1) * (0.5 + 0.5 * wave);
      return { opacity: 1, transform: `scale(${scale.toFixed(3)})`, flashOpacity: 0 };
    }
    case 'slide-left': {
      const ease = 1 - Math.pow(1 - Math.min(1, frameProgress * 2.2), 3);
      const tx = (1 - ease) * strength * 72;
      return {
        opacity: 0.45 + 0.55 * ease,
        transform: `translate3d(${tx.toFixed(1)}px, 0, 0)`,
        flashOpacity: 0,
      };
    }
    case 'slide-right': {
      const ease = 1 - Math.pow(1 - Math.min(1, frameProgress * 2.2), 3);
      const tx = -(1 - ease) * strength * 72;
      return {
        opacity: 0.45 + 0.55 * ease,
        transform: `translate3d(${tx.toFixed(1)}px, 0, 0)`,
        flashOpacity: 0,
      };
    }
    default:
      return { opacity: 1, transform: 'none', flashOpacity: 0 };
  }
}

const FrameThumbCanvas: React.FC<{
  layerId: string;
  background: CanvasBgMode;
  layerCanvases: React.RefObject<Map<string, HTMLCanvasElement>>;
  version: number;
}> = ({ layerId, background, layerCanvases, version }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (background === 'transparent') {
      const sq = 6;
      for (let y = 0; y < h; y += sq) {
        for (let x = 0; x < w; x += sq) {
          ctx.fillStyle = ((x / sq + y / sq) & 1) === 0 ? '#EAECEF' : '#FFFFFF';
          ctx.fillRect(x, y, sq, sq);
        }
      }
    } else {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }

    const src = layerCanvases.current?.get(layerId);
    if (src && src.width > 0 && src.height > 0) {
      const scale = Math.min(w / src.width, h / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
  }, [layerId, background, layerCanvases, version]);

  return <canvas ref={ref} width={56} height={40} className="w-[50px] h-[36px] rounded-md block" />;
};

export const AnimationAssistBar: React.FC<AnimationAssistBarProps> = ({
  open,
  layers,
  activeLayerId,
  background,
  canvasWidth,
  canvasHeight,
  layerCanvases,
  thumbnailVersion,
  onionConfig,
  bgPinned,
  insetLeft = 0,
  insetRight = 0,
  onSelectFrame,
  onAddFrame,
  onDuplicateFrame,
  onDeleteFrame,
  onClearFrame,
  onReorderFrame,
  onReverseFrames,
  onChangeOnionConfig,
  onToggleBgPin,
  onPlaybackEffect,
  onNotify,
  onClose,
}) => {
  const [playing, setPlaying] = useState(false);
  const [fps, setFps] = useState(8);
  const [loopMode, setLoopMode] = useState<AnimationLoopMode>('loop');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'settings' | 'effects'>('settings');
  const [minimized, setMinimized] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });

  // Per-frame hold duration (1x = on 1s, 2x = on 2s, 3x = on 3s, 4x = on 4s)
  const [frameHolds, setFrameHolds] = useState<Record<string, number>>({});

  // Animation effects
  const [effectType, setEffectType] = useState<AnimationEffectType>('none');
  const [effectIntensity, setEffectIntensity] = useState<number>(0.65);
  const [transitionSteps, setTransitionSteps] = useState<number>(3);

  const pingDirRef = useRef<1 | -1>(1);
  const activeLayerIdRef = useRef(activeLayerId);
  activeLayerIdRef.current = activeLayerId;

  const playableFrames = useMemo(
    () => (bgPinned && layers.length > 1 ? layers.slice(1) : layers),
    [bgPinned, layers]
  );

  const activeFrameIdx = Math.max(
    0,
    playableFrames.findIndex((f) => f.id === activeLayerId)
  );
  const activeLayerIndex = layers.findIndex((l) => l.id === activeLayerId);
  const activeIsPinnedBg = bgPinned && activeLayerIndex === 0 && layers.length > 1;
  const activeHold = frameHolds[activeLayerId] ?? 1;

  // Prune stale hold counts when layers are deleted
  useEffect(() => {
    const validIds = new Set(layers.map((l) => l.id));
    setFrameHolds((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const [id, hold] of Object.entries(prev)) {
        if (validIds.has(id) && hold > 1) {
          next[id] = hold;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [layers]);

  // Stop playback & clear preview effects when bar closes or stops
  useEffect(() => {
    if (!open) {
      setPlaying(false);
      onPlaybackEffect?.(null);
    }
  }, [open, onPlaybackEffect]);

  useEffect(() => {
    if (!playing || effectType === 'none') {
      onPlaybackEffect?.(null);
    }
  }, [playing, effectType, onPlaybackEffect]);

  useEffect(() => {
    return () => {
      onPlaybackEffect?.(null);
    };
  }, [onPlaybackEffect]);

  // Playback scheduler honoring per-frame Hold Timing + real-time 60fps effect interpolation
  useEffect(() => {
    if (!open || !playing || playableFrames.length <= 1) return;

    let rafId = 0;
    let cancelled = false;
    let currentIdx = Math.max(
      0,
      playableFrames.findIndex((f) => f.id === activeLayerIdRef.current)
    );
    let frameStartTime = performance.now();

    const baseFrameMs = Math.max(30, Math.round(1000 / Math.max(1, fps)));

    const step = (now: number) => {
      if (cancelled) return;

      const curFrame = playableFrames[currentIdx];
      const holdMult = Math.max(1, Math.min(4, curFrame ? frameHolds[curFrame.id] ?? 1 : 1));
      const slotDurationMs = baseFrameMs * holdMult;
      const elapsed = now - frameStartTime;

      if (elapsed >= slotDurationMs) {
        let nextIdx = currentIdx + pingDirRef.current;

        if (loopMode === 'loop') {
          nextIdx = (currentIdx + 1) % playableFrames.length;
        } else if (loopMode === 'ping-pong') {
          if (nextIdx >= playableFrames.length) {
            pingDirRef.current = -1;
            nextIdx = Math.max(0, playableFrames.length - 2);
          } else if (nextIdx < 0) {
            pingDirRef.current = 1;
            nextIdx = Math.min(playableFrames.length - 1, 1);
          }
        } else {
          if (currentIdx + 1 >= playableFrames.length) {
            setPlaying(false);
            onPlaybackEffect?.(null);
            return;
          }
          nextIdx = currentIdx + 1;
        }

        currentIdx = nextIdx;
        frameStartTime = now;
        const target = playableFrames[nextIdx];
        if (target) {
          onSelectFrame(target.id);
        }
      }

      if (effectType !== 'none' && onPlaybackEffect) {
        const progress = Math.max(0, Math.min(1, (now - frameStartTime) / slotDurationMs));
        onPlaybackEffect(
          computeEffectFrameState(
            effectType,
            effectIntensity,
            currentIdx,
            playableFrames.length,
            progress
          )
        );
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    open,
    playing,
    fps,
    loopMode,
    playableFrames,
    frameHolds,
    effectType,
    effectIntensity,
    onSelectFrame,
    onPlaybackEffect,
  ]);

  if (!open) return null;

  const canMoveLeft =
    !activeIsPinnedBg &&
    activeLayerIndex > (bgPinned && layers.length > 1 ? 1 : 0) &&
    Boolean(onReorderFrame);
  const canMoveRight =
    !activeIsPinnedBg &&
    activeLayerIndex >= 0 &&
    activeLayerIndex < layers.length - 1 &&
    Boolean(onReorderFrame);

  const handleStepFrame = (delta: -1 | 1) => {
    if (playableFrames.length <= 1) return;
    setPlaying(false);
    const nextIdx = (activeFrameIdx + delta + playableFrames.length) % playableFrames.length;
    const target = playableFrames[nextIdx];
    if (target) onSelectFrame(target.id);
  };

  const handleCycleHold = (layerId: string) => {
    setFrameHolds((prev) => {
      const cur = prev[layerId] ?? 1;
      const next = cur >= 4 ? 1 : cur + 1;
      return { ...prev, [layerId]: next };
    });
  };

  const handleExportAnimation = async () => {
    if (playableFrames.length === 0 || exporting) return;
    setPlaying(false);
    onPlaybackEffect?.(null);
    setExporting(true);
    try {
      const scale = Math.min(1, 960 / Math.max(1, canvasWidth, canvasHeight));
      const w = Math.max(128, Math.round(canvasWidth * scale));
      const h = Math.max(128, Math.round(canvasHeight * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) throw new Error('Unable to initialize export canvas');

      const bgCanvas =
        bgPinned && layers.length > 1 ? layerCanvases.current?.get(layers[0].id) : null;

      const baseSequence =
        loopMode === 'ping-pong' && playableFrames.length > 2
          ? [...playableFrames, ...playableFrames.slice(1, -1).reverse()]
          : playableFrames;

      // Expand per-frame hold durations (1x..4x) into export sequence
      const expandedFrames: LayerMeta[] = [];
      for (const frame of baseSequence) {
        const hold = Math.max(1, Math.min(4, frameHolds[frame.id] ?? 1));
        for (let k = 0; k < hold; k++) {
          expandedFrames.push(frame);
        }
      }

      const drawBaseBg = () => {
        ctx.clearRect(0, 0, w, h);
        if (background !== 'transparent') {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, w, h);
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
        }
        if (bgCanvas) {
          ctx.drawImage(bgCanvas, 0, 0, w, h);
        }
      };

      const urls: string[] = [];
      const strength = Math.max(0.1, Math.min(1, effectIntensity));
      const usesSubframes = effectType !== 'none' && effectType !== 'crossfade';
      const exportFps =
        effectType === 'crossfade'
          ? Math.min(30, fps * transitionSteps)
          : usesSubframes && transitionSteps > 1
          ? Math.min(30, fps * Math.min(2, transitionSteps))
          : fps;

      for (let i = 0; i < expandedFrames.length; i++) {
        const frame = expandedFrames[i];
        const fCanvas = layerCanvases.current?.get(frame.id);
        const prevCanvas =
          i > 0 ? layerCanvases.current?.get(expandedFrames[i - 1].id) : null;

        if (effectType === 'crossfade' && i > 0 && prevCanvas && fCanvas && transitionSteps > 1) {
          for (let s = 1; s <= transitionSteps; s++) {
            const t = s / transitionSteps;
            drawBaseBg();
            ctx.save();
            ctx.globalAlpha = 1 - t * strength;
            ctx.drawImage(prevCanvas, 0, 0, w, h);
            ctx.restore();
            ctx.save();
            ctx.globalAlpha = Math.max(1 - strength, t);
            ctx.drawImage(fCanvas, 0, 0, w, h);
            ctx.restore();
            urls.push(off.toDataURL('image/png'));
          }
          continue;
        }

        const subSteps = usesSubframes && transitionSteps > 1 ? Math.min(2, transitionSteps) : 1;
        for (let s = 0; s < subSteps; s++) {
          const progress = subSteps === 1 ? 0.25 : s / subSteps;
          const fx = computeEffectFrameState(
            effectType,
            effectIntensity,
            i,
            expandedFrames.length,
            progress
          );

          drawBaseBg();
          if (fCanvas) {
            ctx.save();
            ctx.globalAlpha = fx.opacity;

            if (effectType === 'shake') {
              const amp = strength * 14 * scale;
              const decay = 1 - progress * 0.55;
              const seed = i * 2.13 + progress * 18.0;
              const dx = Math.sin(seed * 2.7) * amp * decay;
              const dy = Math.cos(seed * 3.1) * amp * 0.7 * decay;
              const rot = (Math.sin(seed * 1.9) * strength * 1.2 * decay * Math.PI) / 180;
              ctx.translate(w / 2 + dx, h / 2 + dy);
              ctx.rotate(rot);
              ctx.drawImage(fCanvas, -w / 2, -h / 2, w, h);
            } else if (effectType === 'zoom-pulse') {
              const gp = expandedFrames.length <= 1 ? progress : (i + progress) / expandedFrames.length;
              const wave = Math.sin(gp * Math.PI * 2);
              const sc = 1 + (0.04 + strength * 0.1) * (0.5 + 0.5 * wave);
              ctx.translate(w / 2, h / 2);
              ctx.scale(sc, sc);
              ctx.drawImage(fCanvas, -w / 2, -h / 2, w, h);
            } else if (effectType === 'slide-left' || effectType === 'slide-right') {
              const ease = 1 - Math.pow(1 - Math.min(1, progress * 2.2), 3);
              const dir = effectType === 'slide-left' ? 1 : -1;
              const tx = dir * (1 - ease) * strength * w * 0.12;
              ctx.drawImage(fCanvas, tx, 0, w, h);
            } else {
              ctx.drawImage(fCanvas, 0, 0, w, h);
            }
            ctx.restore();
          }

          if (fx.flashOpacity > 0.01) {
            ctx.save();
            ctx.fillStyle = `rgba(255,255,255,${fx.flashOpacity.toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
          }

          urls.push(off.toDataURL('image/png'));
        }
      }

      const result = await exportFramesToVideo(urls, w, h, exportFps, undefined, {
        holdLastFrameMs: 0,
      });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      const fxSuffix = effectType !== 'none' ? `-${effectType}` : '';
      a.download = `atelier-animation-${fps}fps${fxSuffix}.${result.extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      const fxLabel =
        effectType !== 'none'
          ? ` · ${ANIMATION_EFFECTS.find((e) => e.id === effectType)?.label ?? effectType}`
          : '';
      onNotify(`Animation exported (${fps} fps${fxLabel} .${result.extension})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Animation export failed');
    } finally {
      setExporting(false);
    }
  };

  const centeredInsetStyle =
    insetLeft > 0 || insetRight > 0
      ? {
          left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`,
          maxWidth: `calc(100vw - ${insetLeft + insetRight + 20}px)`,
        }
      : undefined;

  const activeEffectMeta = ANIMATION_EFFECTS.find((e) => e.id === effectType);
  const totalExpandedFrames = playableFrames.reduce(
    (sum, f) => sum + Math.max(1, Math.min(4, frameHolds[f.id] ?? 1)),
    0
  );
  const totalDurationSec = (totalExpandedFrames / Math.max(1, fps)).toFixed(1);

  if (minimized) {
    return (
      <div
        data-studio-toolbar=""
        className="fixed bottom-[calc(var(--studio-dock-slot-h,58px)+22px+env(safe-area-inset-bottom,0px))] [@media(max-height:500px)]:bottom-[calc(var(--studio-dock-slot-h,44px)+10px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1.5 rounded-full bg-white/95 backdrop-blur-xl border border-black/12 shadow-2xl select-none max-w-[calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))]"
        style={centeredInsetStyle}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={playableFrames.length <= 1}
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause animation' : 'Play animation'}
          className="w-9 h-9 rounded-full bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-40 text-white flex items-center justify-center transition shrink-0"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expand Animation Assist timeline"
          className="px-2.5 h-9 rounded-full hover:bg-black/[0.06] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition whitespace-nowrap"
        >
          <Clapperboard className="w-3.5 h-3.5 text-[#E85D3F]" />
          <span className="font-mono tabular-nums">
            F{activeFrameIdx + 1}/{playableFrames.length}
          </span>
          {effectType !== 'none' && <Sparkles className="w-3 h-3 text-[#E85D3F]" />}
          <ChevronUp className="w-3.5 h-3.5 text-[#52525E]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            onAddFrame();
          }}
          aria-label="Add new animation frame"
          title="Add Frame"
          className="w-9 h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] flex items-center justify-center transition shrink-0"
        >
          <Plus className="w-4 h-4 text-[#E85D3F]" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Animation Assist"
          className="w-8 h-9 rounded-full text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-studio-toolbar=""
      {...fadeProps}
      className={`fixed bottom-[calc(var(--studio-dock-slot-h,58px)+20px+env(safe-area-inset-bottom,0px))] [@media(max-height:500px)]:bottom-[calc(var(--studio-dock-slot-h,44px)+8px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-30 w-[min(calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),640px)] rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl overflow-hidden select-none ${fadeClassName}`}
      style={centeredInsetStyle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Expandable Settings & Effects Drawer */}
      {settingsOpen && (
        <div className="bg-[#F6F7F9] border-b border-black/10 text-xs max-h-[34dvh] overflow-y-auto">
          {/* Drawer Tab Switcher */}
          <div className="px-3.5 pt-2.5 pb-1.5 flex items-center gap-1.5 border-b border-black/[0.06]">
            <button
              type="button"
              onClick={() => setDrawerTab('settings')}
              className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                drawerTab === 'settings'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'bg-black/[0.05] text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Timing &amp; Tools</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('effects')}
              className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                drawerTab === 'effects'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'bg-black/[0.05] text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Effects</span>
              {effectType !== 'none' && (
                <span className="ml-0.5 w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
              )}
            </button>
          </div>

          {drawerTab === 'settings' ? (
            <div className="px-3.5 py-3 space-y-2.5">
              {/* Speed & Loop Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 flex-1 min-w-[160px]">
                  <span className="text-[#52525E] whitespace-nowrap">Speed</span>
                  <input
                    type="range"
                    min={1}
                    max={24}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="font-mono tabular-nums text-[#E85D3F] w-12 text-right">
                    {fps} fps
                  </span>
                </label>

                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#EEF0F4] border border-black/10">
                  {(
                    [
                      { id: 'loop' as AnimationLoopMode, label: 'Loop' },
                      { id: 'ping-pong' as AnimationLoopMode, label: 'Ping-Pong' },
                      { id: 'one-shot' as AnimationLoopMode, label: 'Once' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        pingDirRef.current = 1;
                        setLoopMode(m.id);
                      }}
                      className={`h-7 px-2 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                        loopMode === m.id
                          ? 'bg-[#E85D3F] text-white'
                          : 'text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Frame Timing (Hold) & Frame Manipulation Tools */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/[0.07]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#52525E] text-[11px] whitespace-nowrap">
                    Frame Hold
                  </span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EEF0F4] border border-black/10">
                    {HOLD_OPTIONS.map((hold) => (
                      <button
                        key={hold}
                        type="button"
                        disabled={activeIsPinnedBg}
                        onClick={() =>
                          setFrameHolds((prev) => ({ ...prev, [activeLayerId]: hold }))
                        }
                        title={`Hold active frame for ${hold} beat${hold > 1 ? 's' : ''} (on ${hold}s)`}
                        className={`h-7 px-2 rounded-md font-mono text-[11px] font-semibold transition disabled:opacity-35 ${
                          activeHold === hold
                            ? 'bg-[#141418] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {hold}×
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-wrap">
                  {onReorderFrame && (
                    <>
                      <button
                        type="button"
                        disabled={!canMoveLeft}
                        onClick={() => {
                          setPlaying(false);
                          onReorderFrame(activeLayerIndex, activeLayerIndex - 1);
                        }}
                        title="Move frame earlier"
                        className="h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-30 text-[#141418] font-medium flex items-center gap-1 transition whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Left</span>
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveRight}
                        onClick={() => {
                          setPlaying(false);
                          onReorderFrame(activeLayerIndex, activeLayerIndex + 1);
                        }}
                        title="Move frame later"
                        className="h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-30 text-[#141418] font-medium flex items-center gap-1 transition whitespace-nowrap"
                      >
                        <span>Right</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {onReverseFrames && playableFrames.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        onReverseFrames();
                      }}
                      title="Reverse frame order"
                      className="h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#141418] font-medium flex items-center gap-1 transition whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Reverse</span>
                    </button>
                  )}
                  {onClearFrame && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        onClearFrame(activeLayerId);
                      }}
                      title="Clear active frame ink"
                      className="h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-red-500/12 text-[#141418] hover:text-[#DC2626] font-medium flex items-center gap-1 transition whitespace-nowrap"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Onion Skin & Pin BG Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/[0.07]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeOnionConfig({ ...onionConfig, enabled: !onionConfig.enabled })
                    }
                    aria-pressed={onionConfig.enabled}
                    className={`h-8 px-2.5 rounded-lg font-medium flex items-center gap-1.5 transition whitespace-nowrap ${
                      onionConfig.enabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-black/[0.06] text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Onion Skin</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeOnionConfig({ ...onionConfig, colorTint: !onionConfig.colorTint })
                    }
                    aria-pressed={onionConfig.colorTint}
                    className={`h-8 px-2.5 rounded-lg font-medium transition whitespace-nowrap ${
                      onionConfig.colorTint
                        ? 'bg-black/[0.12] text-[#141418]'
                        : 'bg-black/[0.05] text-[#52525E]'
                    }`}
                  >
                    Red / Green Tint
                  </button>

                  <button
                    type="button"
                    onClick={onToggleBgPin}
                    aria-pressed={bgPinned}
                    className={`h-8 px-2.5 rounded-lg font-medium transition whitespace-nowrap ${
                      bgPinned
                        ? 'bg-black/[0.12] text-[#141418]'
                        : 'bg-black/[0.05] text-[#52525E]'
                    }`}
                  >
                    Pin Layer 1 BG
                  </button>

                  <button
                    type="button"
                    disabled={exporting || playableFrames.length === 0}
                    onClick={() => void handleExportAnimation()}
                    className="sm:hidden h-8 px-2.5 rounded-lg bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 disabled:opacity-40 text-[#C84023] font-medium flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-pulse' : ''}`} />
                    <span>{exporting ? 'Exporting…' : 'Export'}</span>
                  </button>
                </div>

                {onionConfig.enabled && (
                  <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                    <label className="flex items-center gap-1.5 flex-1">
                      <span className="text-[#52525E]">Opacity</span>
                      <input
                        type="range"
                        min={10}
                        max={70}
                        value={Math.round(onionConfig.opacity * 100)}
                        onChange={(e) =>
                          onChangeOnionConfig({
                            ...onionConfig,
                            opacity: Number(e.target.value) / 100,
                          })
                        }
                        className="flex-1 studio-slider h-6"
                      />
                      <span className="font-mono tabular-nums text-[#3C3C46] w-8 text-right">
                        {Math.round(onionConfig.opacity * 100)}%
                      </span>
                    </label>

                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onChangeOnionConfig({ ...onionConfig, frameCount: cnt })}
                          className={`w-7 h-7 rounded-md font-mono text-[11px] transition ${
                            onionConfig.frameCount === cnt
                              ? 'bg-[#141418] text-white'
                              : 'text-[#52525E] hover:bg-black/[0.08]'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Effects Tab: Fade, Crossfade, Flash, Shake, Zoom Pulse, Slide */
            <div className="px-3.5 py-3 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {ANIMATION_EFFECTS.map((fx) => {
                  const selected = effectType === fx.id;
                  return (
                    <button
                      key={fx.id}
                      type="button"
                      title={fx.desc}
                      onClick={() => setEffectType(fx.id)}
                      className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium border transition whitespace-nowrap ${
                        selected
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white shadow-sm'
                          : 'bg-white border-black/10 text-[#3C3C46] hover:border-black/25 hover:text-[#141418]'
                      }`}
                    >
                      {fx.label}
                    </button>
                  );
                })}
              </div>

              {effectType !== 'none' && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5 border-t border-black/[0.07]">
                  <label className="flex items-center gap-2 flex-1 min-w-[180px]">
                    <span className="text-[#52525E] whitespace-nowrap">Strength</span>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      value={Math.round(effectIntensity * 100)}
                      onChange={(e) => setEffectIntensity(Number(e.target.value) / 100)}
                      className="flex-1 studio-slider h-6"
                    />
                    <span className="font-mono tabular-nums text-[#E85D3F] w-9 text-right">
                      {Math.round(effectIntensity * 100)}%
                    </span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[#52525E] text-[11px] whitespace-nowrap">Smoothness</span>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EEF0F4] border border-black/10">
                      {([1, 2, 3, 4] as const).map((steps) => (
                        <button
                          key={steps}
                          type="button"
                          onClick={() => setTransitionSteps(steps)}
                          className={`h-7 px-2 rounded-md font-mono text-[11px] font-semibold transition ${
                            transitionSteps === steps
                              ? 'bg-[#141418] text-white'
                              : 'text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          {steps}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-[#52525E]">
                <span>{activeEffectMeta?.desc ?? 'Effects preview live and export to video.'}</span>
                {playableFrames.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="font-semibold text-[#C84023] hover:text-[#a83219] whitespace-nowrap ml-2"
                  >
                    {playing ? 'Pause Preview' : 'Preview Live'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Animation Timeline Bar */}
      <div className="px-2 sm:px-2.5 py-2 flex items-center gap-1.5 sm:gap-2">
        {/* Left Playback & Settings/Effects Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={playableFrames.length <= 1}
            onClick={() => handleStepFrame(-1)}
            aria-label="Previous frame"
            title="Previous frame"
            className="hidden sm:flex w-8 h-9 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] disabled:opacity-30 items-center justify-center transition"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={playableFrames.length <= 1}
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause animation' : 'Play animation'}
            title={playing ? 'Pause animation' : `Play (${fps} fps)`}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-40 text-white flex items-center justify-center transition"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <button
            type="button"
            disabled={playableFrames.length <= 1}
            onClick={() => handleStepFrame(1)}
            aria-label="Next frame"
            title="Next frame"
            className="hidden sm:flex w-8 h-9 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] disabled:opacity-30 items-center justify-center transition"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (settingsOpen && drawerTab === 'settings') {
                setSettingsOpen(false);
              } else {
                setDrawerTab('settings');
                setSettingsOpen(true);
              }
            }}
            aria-expanded={settingsOpen && drawerTab === 'settings'}
            aria-label="Animation settings: FPS, loop, timing, and onion skinning"
            title="Timing, Tools & Onion Skin"
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
              (settingsOpen && drawerTab === 'settings') || onionConfig.enabled
                ? 'bg-[#E85D3F]/14 text-[#C84023]'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (settingsOpen && drawerTab === 'effects') {
                setSettingsOpen(false);
              } else {
                setDrawerTab('effects');
                setSettingsOpen(true);
              }
            }}
            aria-expanded={settingsOpen && drawerTab === 'effects'}
            aria-label="Animation effects: fade, crossfade, flash, shake, zoom, slide"
            title="Animation Effects (Fade, Crossfade, Shake & more)"
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
              (settingsOpen && drawerTab === 'effects') || effectType !== 'none'
                ? 'bg-[#E85D3F]/14 text-[#C84023]'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Frame Strip */}
        <div
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar"
          style={{ touchAction: 'pan-x' }}
        >
          {layers.map((layer, idx) => {
            const isBg = bgPinned && idx === 0 && layers.length > 1;
            const isActive = layer.id === activeLayerId;
            const frameNum = bgPinned && layers.length > 1 ? idx : idx + 1;
            const hold = frameHolds[layer.id] ?? 1;
            return (
              <div
                key={layer.id}
                className={`relative rounded-xl border p-1 flex flex-col items-center gap-0.5 shrink-0 transition ${
                  isActive
                    ? 'bg-[#E85D3F]/14 border-[#E85D3F]'
                    : 'bg-[#F6F7F9] border-black/10 hover:border-black/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onSelectFrame(layer.id);
                  }}
                  className="block focus:outline-none"
                  title={isBg ? 'Pinned Background' : `Frame ${frameNum}${hold > 1 ? ` (Hold ${hold}×)` : ''}`}
                >
                  <FrameThumbCanvas
                    layerId={layer.id}
                    background={background}
                    layerCanvases={layerCanvases}
                    version={thumbnailVersion}
                  />
                </button>
                {!isBg && hold > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCycleHold(layer.id)}
                    title={`Held ${hold}× — tap to change`}
                    className="absolute top-0.5 right-0.5 px-1 rounded bg-[#141418]/85 text-white font-mono text-[8.5px] leading-[13px] font-bold"
                  >
                    {hold}×
                  </button>
                )}
                <div className="w-full flex items-center justify-between px-0.5">
                  <span className="text-[9.5px] font-mono tabular-nums text-[#3C3C46]">
                    {isBg ? 'BG' : `F${frameNum}`}
                  </span>
                  {isActive && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onDuplicateFrame(layer.id)}
                        aria-label="Duplicate frame"
                        title="Duplicate frame"
                        className="w-4 h-4 rounded text-[#3C3C46] hover:text-[#141418] flex items-center justify-center"
                      >
                        <Copy className="w-2.5 h-2.5" />
                      </button>
                      {layers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteFrame(layer.id)}
                          aria-label="Delete frame"
                          title="Delete frame"
                          className="w-4 h-4 rounded text-[#646472] hover:text-[#DC2626] flex items-center justify-center"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Add Frame, Export & Close Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              onAddFrame();
            }}
            aria-label="Add new animation frame"
            title="Add Frame"
            className="min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#E85D3F]" />
            <span className="hidden sm:inline">Frame</span>
          </button>

          <button
            type="button"
            disabled={exporting || playableFrames.length === 0}
            onClick={() => void handleExportAnimation()}
            aria-label="Export animation as MP4 video"
            title="Export Animation (.mp4)"
            className="hidden sm:flex w-9 h-10 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-40 text-[#3C3C46] hover:text-[#141418] items-center justify-center transition"
          >
            <Download className={`w-4 h-4 ${exporting ? 'animate-pulse text-[#E85D3F]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setMinimized(true);
            }}
            aria-label="Minimize Animation Assist bar"
            title="Minimize timeline while drawing"
            className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
          >
            <ChevronDown className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Animation Assist"
            title="Close Animation Assist"
            className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Frame Scrubber when 2+ frames exist */}
      {playableFrames.length >= 2 && (
        <div className="px-3 pb-1 flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={playableFrames.length - 1}
            value={activeFrameIdx}
            onChange={(e) => {
              setPlaying(false);
              const target = playableFrames[Number(e.target.value)];
              if (target) onSelectFrame(target.id);
            }}
            aria-label="Scrub animation frames"
            className="w-full studio-slider h-4"
          />
        </div>
      )}

      {/* Subtle footer status strip (frame position, duration, fps & active effect) */}
      <div className="px-3 py-1 bg-[#F6F7F9] border-t border-black/10 flex items-center justify-between text-[10.5px] text-[#52525E]">
        <div className="flex items-center gap-1.5 truncate">
          <Clapperboard className="w-3 h-3 text-[#E85D3F] shrink-0" />
          <span className="font-mono tabular-nums text-[#141418]">
            F{activeFrameIdx + 1}/{playableFrames.length}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{totalDurationSec}s</span>
          {activeEffectMeta && effectType !== 'none' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#C84023] font-medium truncate">{activeEffectMeta.label}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
          <Repeat className="w-3 h-3" />
          <span>{fps} fps</span>
          {onionConfig.enabled && <span>· Onion {Math.round(onionConfig.opacity * 100)}%</span>}
        </div>
      </div>
    </div>
  );
};
