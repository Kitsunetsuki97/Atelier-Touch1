import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  Layers,
  Pause,
  Play,
  Plus,
  Repeat,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { CanvasBgMode, LayerMeta } from '../types/studio';
import { exportFramesToVideo } from '../utils/timelapseRecorder';

export type AnimationLoopMode = 'loop' | 'ping-pong' | 'one-shot';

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
  onChangeOnionConfig: (next: AnimationOnionConfig) => void;
  onToggleBgPin: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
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
  onChangeOnionConfig,
  onToggleBgPin,
  onNotify,
  onClose,
}) => {
  const [playing, setPlaying] = useState(false);
  const [fps, setFps] = useState(8);
  const [loopMode, setLoopMode] = useState<AnimationLoopMode>('loop');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [exporting, setExporting] = useState(false);
  const pingDirRef = useRef<1 | -1>(1);
  const activeLayerIdRef = useRef(activeLayerId);
  activeLayerIdRef.current = activeLayerId;

  const playableFrames = bgPinned && layers.length > 1 ? layers.slice(1) : layers;
  const activeFrameIdx = Math.max(
    0,
    playableFrames.findIndex((f) => f.id === activeLayerId)
  );

  useEffect(() => {
    if (!open) {
      setPlaying(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !playing || playableFrames.length <= 1) return;
    const delayMs = Math.max(30, Math.round(1000 / Math.max(1, fps)));
    const id = window.setInterval(() => {
      const curIdx = Math.max(
        0,
        playableFrames.findIndex((f) => f.id === activeLayerIdRef.current)
      );
      let nextIdx = curIdx + pingDirRef.current;

      if (loopMode === 'loop') {
        nextIdx = (curIdx + 1) % playableFrames.length;
      } else if (loopMode === 'ping-pong') {
        if (nextIdx >= playableFrames.length) {
          pingDirRef.current = -1;
          nextIdx = Math.max(0, playableFrames.length - 2);
        } else if (nextIdx < 0) {
          pingDirRef.current = 1;
          nextIdx = Math.min(playableFrames.length - 1, 1);
        }
      } else {
        if (curIdx + 1 >= playableFrames.length) {
          setPlaying(false);
          return;
        }
        nextIdx = curIdx + 1;
      }

      const target = playableFrames[nextIdx];
      if (target) onSelectFrame(target.id);
    }, delayMs);

    return () => window.clearInterval(id);
  }, [open, playing, fps, loopMode, playableFrames, onSelectFrame]);

  if (!open) return null;

  const handleExportAnimation = async () => {
    if (playableFrames.length === 0 || exporting) return;
    setPlaying(false);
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

      const bgCanvas = bgPinned && layers.length > 1 ? layerCanvases.current?.get(layers[0].id) : null;
      const urls: string[] = [];

      const sequence =
        loopMode === 'ping-pong' && playableFrames.length > 2
          ? [...playableFrames, ...playableFrames.slice(1, -1).reverse()]
          : playableFrames;

      for (const frame of sequence) {
        ctx.clearRect(0, 0, w, h);
        if (background !== 'transparent') {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, w, h);
        }
        if (bgCanvas) {
          ctx.drawImage(bgCanvas, 0, 0, w, h);
        }
        const fCanvas = layerCanvases.current?.get(frame.id);
        if (fCanvas) {
          ctx.drawImage(fCanvas, 0, 0, w, h);
        }
        urls.push(off.toDataURL('image/png'));
      }

      const result = await exportFramesToVideo(urls, w, h, fps, undefined, {
        holdLastFrameMs: 0,
      });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `atelier-animation-${fps}fps.${result.extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify(`Animation exported (${fps} fps .${result.extension})`);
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

  if (minimized) {
    return (
      <div
        data-studio-toolbar=""
        className="fixed bottom-[calc(92px+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(96px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1.5 rounded-full bg-white/95 backdrop-blur-xl border border-black/12 shadow-2xl select-none max-w-[calc(100vw-20px)]"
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
      className="fixed bottom-[calc(86px+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(96px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-30 w-[min(94vw,640px)] rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl overflow-hidden select-none"
      style={centeredInsetStyle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Expandable FPS & Onion Skin Settings Drawer */}
      {settingsOpen && (
        <div className="px-3.5 py-3 bg-[#F6F7F9] border-b border-black/10 space-y-2.5 text-xs max-h-[34dvh] overflow-y-auto">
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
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
                <span>{exporting ? 'Exporting…' : 'Export WebM'}</span>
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
      )}

      {/* Main Animation Timeline Bar */}
      <div className="px-2 sm:px-2.5 py-2 flex items-center gap-1.5 sm:gap-2">
        {/* Left Play & Settings Controls */}
        <div className="flex items-center gap-1 shrink-0">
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
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-label="Animation settings: FPS, loop mode, and onion skinning"
            title="FPS, Loop & Onion Skinning"
            className={`w-9 h-9 sm:w-9 sm:h-10 rounded-xl flex items-center justify-center transition ${
              settingsOpen || onionConfig.enabled
                ? 'bg-[#E85D3F]/14 text-[#C84023]'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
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
                  title={isBg ? 'Pinned Background' : `Frame ${frameNum}`}
                >
                  <FrameThumbCanvas
                    layerId={layer.id}
                    background={background}
                    layerCanvases={layerCanvases}
                    version={thumbnailVersion}
                  />
                </button>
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

      {/* Subtle footer status strip (frame position & fps) */}
      <div className="px-3 py-1 bg-[#F6F7F9] border-t border-black/10 flex items-center justify-between text-[10.5px] text-[#52525E]">
        <div className="flex items-center gap-1.5">
          <Clapperboard className="w-3 h-3 text-[#E85D3F]" />
          <span>Animation Assist</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#141418]">
            Frame {activeFrameIdx + 1}/{playableFrames.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono tabular-nums">
          <Repeat className="w-3 h-3" />
          <span>{fps} fps</span>
          {onionConfig.enabled && <span>· Onion {Math.round(onionConfig.opacity * 100)}%</span>}
        </div>
      </div>
    </div>
  );
};
