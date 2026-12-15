import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { getPanelMotionProps } from './PanelMotion';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CanvasBgMode, LayerMeta } from '../types/studio';

interface PageAssistBarProps {
  open: boolean;
  layers: LayerMeta[];
  activeLayerId: string;
  background: CanvasBgMode;
  layerCanvases: React.RefObject<Map<string, HTMLCanvasElement>>;
  thumbnailVersion: number;
  bgPinned: boolean;
  fgPinned: boolean;
  onionSkin: boolean;
  onSelectPage: (layerId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (layerId: string) => void;
  onDeletePage: (layerId: string) => void;
  onToggleBgPin: () => void;
  onToggleFgPin: () => void;
  onToggleOnionSkin: () => void;
  onClose: () => void;
}

const PageThumbCanvas: React.FC<{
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
          ctx.fillStyle = ((x / sq + y / sq) & 1) === 0 ? '#32323A' : '#24242B';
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

  return <canvas ref={ref} width={52} height={38} className="w-[46px] h-[34px] rounded-md block" />;
};

export const PageAssistBar: React.FC<PageAssistBarProps> = ({
  open,
  layers,
  activeLayerId,
  background,
  layerCanvases,
  thumbnailVersion,
  bgPinned,
  fgPinned,
  onionSkin,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onToggleBgPin,
  onToggleFgPin,
  onToggleOnionSkin,
  onClose,
}) => {
  const [minimized, setMinimized] = useState(false);
  const handleStartYRef = useRef<number | null>(null);

  const activeIndex = Math.max(
    0,
    layers.findIndex((l) => l.id === activeLayerId)
  );
  const canGoPrev = activeIndex > 0;
  const canGoNext = activeIndex < layers.length - 1;
  const canAddMore = layers.length < 12;

  const handlePrev = () => {
    if (canGoPrev) onSelectPage(layers[activeIndex - 1].id);
  };

  const handleNext = () => {
    if (canGoNext) onSelectPage(layers[activeIndex + 1].id);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          data-studio-toolbar=""
          className="fixed left-1/2 -translate-x-1/2 bottom-[92px] sm:bottom-[98px] z-30 w-[calc(100vw-24px)] max-w-[460px] pointer-events-none flex justify-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <motion.div
            {...getPanelMotionProps('bottom')}
            className="w-full flex justify-center"
          >
            {minimized ? (
        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1 rounded-full bg-[#1C1C21]/94 backdrop-blur-xl border border-white/14 shadow-2xl">
          <button
            type="button"
            onClick={handlePrev}
            disabled={!canGoPrev}
            aria-label="Previous page"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#E4E4EE] hover:bg-white/10 disabled:opacity-30 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMinimized(false)}
            aria-label="Expand Page Assist bar"
            className="px-2.5 h-8 rounded-full hover:bg-white/10 flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6] transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#E85D3F]" />
            <span className="font-mono tabular-nums">
              {activeIndex + 1}/{layers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext}
            aria-label="Next page"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#E4E4EE] hover:bg-white/10 disabled:opacity-30 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {canAddMore && (
            <button
              type="button"
              onClick={onAddPage}
              aria-label="Add new page"
              title="Add new page"
              className="w-8 h-8 rounded-full bg-[#E85D3F] hover:bg-[#D94F32] text-white flex items-center justify-center transition active:scale-95"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div className="pointer-events-auto w-full rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/14 shadow-2xl overflow-hidden">
          {/* Pocket-style Grey Swipe Handle to minimize/maximize */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Minimize Page Assist bar"
            onClick={() => setMinimized(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setMinimized(true);
            }}
            onPointerDown={(e) => {
              handleStartYRef.current = e.clientY;
            }}
            onPointerUp={(e) => {
              if (handleStartYRef.current !== null && e.clientY - handleStartYRef.current > 18) {
                setMinimized(true);
              }
              handleStartYRef.current = null;
            }}
            className="pt-1.5 pb-1 flex justify-center cursor-pointer hover:bg-white/[0.04] transition"
          >
            <div className="w-10 h-1 rounded-full bg-white/25" />
          </div>

          {/* Header Controls Row */}
          <div className="px-3 pb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
              <span className="text-[11.5px] font-semibold text-[#F4F4F6] truncate">
                Page {activeIndex + 1} of {layers.length}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleBgPin}
                aria-pressed={bgPinned}
                title="Pin Page 1 as shared background across all pages"
                className={`h-6 px-2 rounded-md text-[10px] font-semibold transition ${
                  bgPinned
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-white/[0.07] text-[#A8A8B6] hover:text-white'
                }`}
              >
                BG
              </button>
              <button
                type="button"
                onClick={onToggleFgPin}
                aria-pressed={fgPinned}
                title="Pin last page as shared foreground overlay"
                className={`h-6 px-2 rounded-md text-[10px] font-semibold transition ${
                  fgPinned
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-white/[0.07] text-[#A8A8B6] hover:text-white'
                }`}
              >
                FG
              </button>
              <button
                type="button"
                onClick={onToggleOnionSkin}
                aria-pressed={onionSkin}
                title="Show previous page faintly underneath (Onion Skin)"
                className={`h-6 px-2 rounded-md text-[10px] font-semibold flex items-center gap-1 transition ${
                  onionSkin
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/[0.07] text-[#A8A8B6] hover:text-white'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Ghost</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicatePage(activeLayerId)}
                disabled={!canAddMore}
                title="Duplicate current page"
                className="w-6 h-6 rounded-md bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-30 text-[#D4D4E0] flex items-center justify-center transition"
              >
                <Copy className="w-3 h-3" />
              </button>
              {layers.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeletePage(activeLayerId)}
                  title="Delete current page"
                  className="w-6 h-6 rounded-md bg-white/[0.07] hover:bg-rose-500/25 text-[#D4D4E0] hover:text-rose-300 flex items-center justify-center transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Turn off Page Assist"
                title="Exit Page Assist"
                className="w-6 h-6 rounded-md text-[#8E8E9E] hover:text-white hover:bg-white/10 flex items-center justify-center transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Page Thumbnail Strip */}
          <div className="px-2.5 pb-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Previous page"
              className="w-7 h-11 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-[#E4E4EE] flex items-center justify-center shrink-0 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div
              className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
              style={{ touchAction: 'pan-x' }}
            >
              {layers.map((layer, idx) => {
                const isActive = layer.id === activeLayerId;
                const isBg = bgPinned && idx === 0;
                const isFg = fgPinned && idx === layers.length - 1 && layers.length > 1;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => onSelectPage(layer.id)}
                    className={`relative shrink-0 p-1 rounded-xl border transition active:scale-95 ${
                      isActive
                        ? 'bg-[#E85D3F]/22 border-[#E85D3F] shadow-sm'
                        : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]'
                    }`}
                  >
                    <PageThumbCanvas
                      layerId={layer.id}
                      background={background}
                      layerCanvases={layerCanvases}
                      version={thumbnailVersion}
                    />
                    <span
                      className={`block text-[9px] font-mono text-center mt-0.5 leading-none ${
                        isActive ? 'text-[#E85D3F] font-bold' : 'text-[#9898A6]'
                      }`}
                    >
                      {isBg ? 'BG' : isFg ? 'FG' : `P${idx + 1}`}
                    </span>
                  </button>
                );
              })}

              {canAddMore && (
                <button
                  type="button"
                  onClick={onAddPage}
                  aria-label="Add new page"
                  className="shrink-0 w-[52px] h-[54px] rounded-xl border border-dashed border-white/20 hover:border-[#E85D3F]/70 bg-white/[0.03] hover:bg-[#E85D3F]/12 text-[#B4B4C2] hover:text-[#F4F4F6] flex flex-col items-center justify-center gap-0.5 transition active:scale-95"
                >
                  <Plus className="w-4 h-4 text-[#E85D3F]" />
                  <span className="text-[9px] font-medium">New</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNext}
              disabled={!canGoNext}
              aria-label="Next page"
              className="w-7 h-11 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-[#E4E4EE] flex items-center justify-center shrink-0 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
