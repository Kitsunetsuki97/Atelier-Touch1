import React, { useEffect, useRef, useState } from 'react';
import {
  Contrast,
  FlipHorizontal2,
  GripHorizontal,
  Layers,
  Pipette,
  RotateCcw,
  UserRound,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ReferenceImageState } from '../types/studio';
import { clamp, rgbToHex } from '../utils/color';

interface ReferenceCompareWindowProps {
  reference: ReferenceImageState;
  onUpdateReference: (partial: Partial<ReferenceImageState>) => void;
  onSampleColor: (hex: string) => void;
  onOpenOnlinePoses?: () => void;
}

export const ReferenceCompareWindow: React.FC<ReferenceCompareWindowProps> = ({
  reference,
  onUpdateReference,
  onSampleColor,
  onOpenOnlinePoses,
}) => {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number }>(() => {
    const mobile = typeof window !== 'undefined' && window.innerWidth < 640;
    return {
      x: mobile ? 14 : 68,
      y: mobile ? 68 : 74,
      w: mobile ? 186 : 252,
      h: mobile ? 210 : 276,
    };
  });
  const [imgZoom, setImgZoom] = useState<number>(1);
  const [imgPan, setImgPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pickMode, setPickMode] = useState<boolean>(false);
  const [pickedPreview, setPickedPreview] = useState<string | null>(null);

  const dragRef = useRef<{
    kind: 'move' | 'resize' | 'pan' | 'pick' | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origPanX: number;
    origPanY: number;
  }>({
    kind: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    origW: 0,
    origH: 0,
    origPanX: 0,
    origPanY: 0,
  });

  const viewportDivRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Decode reference image into an offscreen canvas for fast eyedropper color sampling
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        sampleCanvasRef.current = c;
      }
    };
    img.src = reference.dataUrl;
  }, [reference.dataUrl]);

  const sampleAtClientPoint = (clientX: number, clientY: number): string | null => {
    const imgEl = imgRef.current;
    const sc = sampleCanvasRef.current;
    if (!imgEl || !sc) return null;
    const rect = imgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    let u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    if (reference.flipX) u = 1 - u;

    const px = clamp(Math.floor(u * sc.width), 0, sc.width - 1);
    const py = clamp(Math.floor(v * sc.height), 0, sc.height - 1);
    const ctx = sc.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const data = ctx.getImageData(px, py, 1, 1).data;
    if (reference.grayscale) {
      const lum = Math.round(data[0] * 0.299 + data[1] * 0.587 + data[2] * 0.114);
      return rgbToHex({ r: lum, g: lum, b: lum });
    }
    return rgbToHex({ r: data[0], g: data[1], b: data[2] });
  };

  const handleGlobalPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.kind) return;
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.kind === 'move') {
      const maxX = Math.max(12, window.innerWidth - box.w - 12);
      const maxY = Math.max(56, window.innerHeight - box.h - 12);
      setBox((prev) => ({
        ...prev,
        x: clamp(d.origX + dx, 8, maxX),
        y: clamp(d.origY + dy, 54, maxY),
      }));
    } else if (d.kind === 'resize') {
      const maxW = Math.min(460, window.innerWidth - box.x - 12);
      const maxH = Math.min(540, window.innerHeight - box.y - 12);
      setBox((prev) => ({
        ...prev,
        w: clamp(d.origW + dx, 152, Math.max(152, maxW)),
        h: clamp(d.origH + dy, 160, Math.max(160, maxH)),
      }));
    } else if (d.kind === 'pan') {
      setImgPan({ x: d.origPanX + dx, y: d.origPanY + dy });
    } else if (d.kind === 'pick') {
      const hex = sampleAtClientPoint(e.clientX, e.clientY);
      if (hex) {
        setPickedPreview(hex);
        onSampleColor(hex);
      }
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current.kind === 'pick') {
      setPickedPreview(null);
    }
    dragRef.current.kind = null;
  };

  return (
    <div
      className="fixed z-30 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/15 shadow-2xl flex flex-col overflow-hidden select-none touch-none"
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={handleGlobalPointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Draggable Top Bar */}
      <div
        className="h-9 px-2 bg-[#F3F4F6] border-b border-black/10 flex items-center justify-between gap-1 cursor-grab active:cursor-grabbing shrink-0"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origX: box.x,
            origY: box.y,
            origW: box.w,
            origH: box.h,
            origPanX: imgPan.x,
            origPanY: imgPan.y,
          };
        }}
      >
        <div className="flex items-center gap-1 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-[#646472] shrink-0" />
          <span className="text-[11px] font-semibold text-[#141418] truncate">Ref</span>
        </div>

        <div className="flex items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setPickMode((v) => !v)}
            title="Pick color directly from reference photo"
            aria-label="Sample color from reference"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
              pickMode
                ? 'bg-[#E85D3F] text-white'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08]'
            }`}
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateReference({ grayscale: !reference.grayscale })}
            title="Toggle B&W value check"
            aria-label="Toggle reference grayscale"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
              reference.grayscale
                ? 'bg-[#E85D3F]/16 text-[#C84023]'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08]'
            }`}
          >
            <Contrast className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateReference({ flipX: !reference.flipX })}
            title="Flip reference horizontally"
            aria-label="Flip reference horizontally"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
              reference.flipX
                ? 'bg-[#E85D3F]/16 text-[#C84023]'
                : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08]'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>

          {onOpenOnlinePoses && (
            <button
              type="button"
              onClick={onOpenOnlinePoses}
              title="Browse online poses"
              aria-label="Browse online poses"
              className="w-7 h-7 rounded-lg text-[#E85D3F] hover:bg-[#E85D3F]/14 flex items-center justify-center transition"
            >
              <UserRound className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateReference({ mode: 'trace', visible: true })}
            title="Switch to Draw On Top (Trace) mode"
            aria-label="Switch reference to trace overlay"
            className="w-7 h-7 rounded-lg text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateReference({ visible: false })}
            title="Hide compare window"
            aria-label="Hide compare window"
            className="w-7 h-7 rounded-lg text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Reference Image Pan / Zoom / Eyedropper Viewport */}
      <div
        ref={viewportDivRef}
        className={`relative flex-1 bg-[#E9ECEF] overflow-hidden flex items-center justify-center ${
          pickMode ? 'cursor-copy' : 'cursor-grab active:cursor-grabbing'
        }`}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          if (pickMode) {
            dragRef.current.kind = 'pick';
            const hex = sampleAtClientPoint(e.clientX, e.clientY);
            if (hex) {
              setPickedPreview(hex);
              onSampleColor(hex);
            }
            return;
          }
          dragRef.current = {
            kind: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: box.x,
            origY: box.y,
            origW: box.w,
            origH: box.h,
            origPanX: imgPan.x,
            origPanY: imgPan.y,
          };
        }}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) < 0.5) return;
          const step = e.deltaY < 0 ? 0.15 : -0.15;
          setImgZoom((z) => clamp(Number((z + step).toFixed(2)), 0.5, 5));
        }}
      >
        <img
          ref={imgRef}
          src={reference.dataUrl}
          alt={reference.name}
          draggable={false}
          className="max-w-full max-h-full object-contain pointer-events-none select-none"
          style={{
            transform: `translate3d(${imgPan.x}px, ${imgPan.y}px, 0) scale(${
              reference.flipX ? -imgZoom : imgZoom
            }, ${imgZoom})`,
            filter: reference.grayscale ? 'grayscale(100%)' : undefined,
          }}
        />

        {pickedPreview && (
          <div className="pointer-events-none absolute top-2 left-2 px-2 py-1 rounded-lg bg-white/94 border border-black/15 flex items-center gap-1.5 text-[10px] font-mono text-[#141418] shadow">
            <span
              className="w-3 h-3 rounded-full border border-black/25"
              style={{ backgroundColor: pickedPreview }}
            />
            <span>{pickedPreview}</span>
          </div>
        )}

        {/* Bottom Zoom Mini-Bar */}
        <div
          className="absolute bottom-1.5 left-1.5 flex items-center gap-0.5 p-0.5 rounded-lg bg-white/90 backdrop-blur border border-black/12 shadow-sm"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setImgZoom((z) => clamp(Number((z - 0.35).toFixed(2)), 0.5, 5))}
            aria-label="Zoom out reference"
            className="w-7 h-7 rounded-md text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setImgZoom(1);
              setImgPan({ x: 0, y: 0 });
            }}
            aria-label="Reset reference zoom"
            title="Reset zoom"
            className="px-1.5 h-7 rounded-md text-[10px] font-mono tabular-nums text-[#141418] hover:bg-black/[0.08] flex items-center justify-center gap-0.5"
          >
            {imgZoom === 1 && imgPan.x === 0 && imgPan.y === 0 ? (
              '100%'
            ) : (
              <RotateCcw className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setImgZoom((z) => clamp(Number((z + 0.35).toFixed(2)), 0.5, 5))}
            aria-label="Zoom in reference"
            className="w-7 h-7 rounded-md text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Bottom-Right Resize Grip */}
        <div
          aria-label="Resize reference window"
          title="Drag to resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = {
              kind: 'resize',
              startX: e.clientX,
              startY: e.clientY,
              origX: box.x,
              origY: box.y,
              origW: box.w,
              origH: box.h,
              origPanX: imgPan.x,
              origPanY: imgPan.y,
            };
          }}
          className="absolute bottom-0 right-0 w-9 h-9 flex items-end justify-end p-1.5 cursor-nwse-resize touch-none"
        >
          <span className="w-3 h-3 border-r-2 border-b-2 border-black/35 rounded-br-sm" />
        </div>
      </div>
    </div>
  );
};
