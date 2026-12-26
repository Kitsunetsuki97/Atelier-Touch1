import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  GripHorizontal,
  Italic,
  Layers,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ViewportTransform } from '../types/studio';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import { AbcFontBadge } from './AccordionToolGlyphs';

export interface TextStampConfig {
  text: string;
  canvasX: number;
  canvasY: number;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: CanvasTextAlign;
  color: string;
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidth: number;
  letterSpacing: number;
  createNewLayer: boolean;
}

interface TextToolOverlayProps {
  open: boolean;
  activeColor: string;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number; width: number; height: number };
  insetLeft?: number;
  insetRight?: number;
  onStampText: (config: TextStampConfig) => void;
  onCancel: () => void;
}

const FONT_OPTIONS = [
  { label: 'Clean Sans', value: '"Noto Sans", "Plus Jakarta Sans", system-ui, sans-serif', weight: 400, uppercase: false },
  { label: 'Bold Geometric', value: '"Montserrat", "Avenir Next", "Trebuchet MS", system-ui, sans-serif', weight: 700, uppercase: false },
  { label: 'Pixel Retro', value: '"Silkscreen", "Press Start 2P", ui-monospace, "SFMono-Regular", monospace', weight: 400, uppercase: false },
  { label: 'ALL-CAPS DISPLAY', value: '"Oswald", "Arial Narrow", "Impact", system-ui, sans-serif', weight: 600, uppercase: true },
  { label: 'Hand Marker', value: '"Permanent Marker", "Marker Felt", "Comic Sans MS", cursive', weight: 400, uppercase: false },
  { label: 'Ultra Display', value: '"Ultra", "Rockwell", Georgia, serif', weight: 900, uppercase: false },
  { label: 'Typewriter', value: '"Courier Prime", "Courier New", ui-monospace, monospace', weight: 400, uppercase: false },
  { label: 'Handwritten Script', value: '"Homemade Apple", "Bradley Hand", "Segoe Script", cursive', weight: 400, uppercase: false },
] as const;

export const TextToolOverlay: React.FC<TextToolOverlayProps> = ({
  open,
  activeColor,
  canvasSize,
  viewport,
  stageRect,
  insetLeft = 0,
  insetRight = 0,
  onStampText,
  onCancel,
}) => {
  const [text, setText] = useState<string>('Atelier Touch');
  const [fontFamily, setFontFamily] = useState<string>(FONT_OPTIONS[0].value);
  const [fontSize, setFontSize] = useState<number>(64);
  const [bold, setBold] = useState<boolean>(true);
  const [italic, setItalic] = useState<boolean>(false);
  const [align, setAlign] = useState<CanvasTextAlign>('center');
  const [textColor, setTextColor] = useState<string>(activeColor);
  const [outlineEnabled, setOutlineEnabled] = useState<boolean>(false);
  const [outlineColor, setOutlineColor] = useState<string>('#FFFFFF');
  const [letterSpacing] = useState<number>(0);
  const [createNewLayer, setCreateNewLayer] = useState<boolean>(true);
  const [styleOpen, setStyleOpen] = useState<boolean>(false);
  const [fontMenuOpen, setFontMenuOpen] = useState<boolean>(false);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-30' });
  const [canvasPos, setCanvasPos] = useState<{ x: number; y: number }>({
    x: Math.round(canvasSize.width * 0.5),
    y: Math.round(canvasSize.height * 0.5),
  });

  const dragRef = useRef<{
    startClientX: number;
    startClientY: number;
    origCanvasX: number;
    origCanvasY: number;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setTextColor(activeColor);
      setStyleOpen(false);
      setCanvasPos({
        x: Math.round(canvasSize.width * 0.5),
        y: Math.round(canvasSize.height * 0.5),
      });
    }
  }, [open, activeColor, canvasSize.width, canvasSize.height]);

  if (!open) return null;

  // Convert canvas coordinates to viewport client coordinates (accounting for scale + rotation)
  const docW = canvasSize.width * viewport.scale;
  const docH = canvasSize.height * viewport.scale;
  const centerX = stageRect.left + viewport.x + docW * 0.5;
  const centerY = stageRect.top + viewport.y + docH * 0.5;
  const dxLocal = (canvasPos.x - canvasSize.width * 0.5) * viewport.scale;
  const dyLocal = (canvasPos.y - canvasSize.height * 0.5) * viewport.scale;
  const rot = viewport.rotation || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const screenX = centerX + dxLocal * cos - dyLocal * sin;
  const screenY = centerY + dxLocal * sin + dyLocal * cos;

  const handleDragStart = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (styleOpen) setStyleOpen(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      origCanvasX: canvasPos.x,
      origCanvasY: canvasPos.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    const sdx = e.clientX - d.startClientX;
    const sdy = e.clientY - d.startClientY;
    const invScale = 1 / Math.max(0.05, viewport.scale);
    const cdx = (sdx * cos + sdy * sin) * invScale;
    const cdy = (-sdx * sin + sdy * cos) * invScale;
    setCanvasPos({
      x: Math.round(d.origCanvasX + cdx),
      y: Math.round(d.origCanvasY + cdy),
    });
  };

  const handleDragEnd = () => {
    dragRef.current = null;
  };

  const handleCommit = () => {
    if (!text.trim()) {
      onCancel();
      return;
    }
    onStampText({
      text,
      canvasX: canvasPos.x,
      canvasY: canvasPos.y,
      fontFamily,
      fontSize,
      bold,
      italic,
      align,
      color: textColor,
      outlineEnabled,
      outlineColor,
      outlineWidth: Math.max(2, Math.round(fontSize * 0.08)),
      letterSpacing,
      createNewLayer,
    });
  };

  const previewFontSize = Math.max(10, fontSize * viewport.scale);

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Draggable Live Canvas Text Preview */}
      <div
        className="pointer-events-auto fixed select-none touch-none"
        style={{
          left: screenX,
          top: screenY,
          transform: `translate(-50%, -50%) rotate(${rot}rad)`,
        }}
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
      >
        <div className="relative px-3.5 py-2.5 rounded-2xl border-2 border-dashed border-[#E85D3F]/90 bg-black/[0.04] cursor-grab active:cursor-grabbing">
          <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-white/95 border border-black/14 text-[10px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shadow-lg">
            <GripHorizontal className="w-3 h-3 text-[#E85D3F]" />
            <span>Drag to place</span>
          </div>

          <div
            style={{
              fontFamily,
              fontSize: `${previewFontSize}px`,
              fontWeight: bold ? 700 : 400,
              fontStyle: italic ? 'italic' : 'normal',
              textAlign: align,
              color: textColor,
              letterSpacing: `${letterSpacing * viewport.scale}px`,
              lineHeight: 1.2,
              whiteSpace: 'pre',
              WebkitTextStroke: outlineEnabled
                ? `${Math.max(1, fontSize * 0.08 * viewport.scale)}px ${outlineColor}`
                : undefined,
            }}
          >
            {text || 'Type here...'}
          </div>
        </div>
      </div>

      {/* Bottom Lightweight Lettering Capsule + Expandable Style Sheet */}
      <div
        data-studio-toolbar=""
        {...fadeProps}
        className={`pointer-events-auto fixed bottom-[max(10px,env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 w-[min(calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),430px)] flex flex-col gap-2 ${fadeClassName}`}
        style={
          insetLeft > 0 || insetRight > 0
            ? {
                left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`,
                maxWidth: `calc(100vw - ${insetLeft + insetRight + 20}px)`,
              }
            : undefined
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        {fontMenuOpen && (
          <div className="rounded-3xl bg-white/98 border border-black/12 shadow-2xl overflow-hidden max-h-[42dvh] flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-black/[0.08] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 text-[#141418]">
                <AbcFontBadge className="w-9 h-9 bg-[#F6F7F9] text-[#141418]" />
                <span className="text-[13px] font-semibold tracking-tight">Fonts</span>
              </div>
              <button
                type="button"
                onClick={() => setFontMenuOpen(false)}
                aria-label="Close font picker"
                className="w-8 h-8 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-black/[0.06] p-1.5">
              {FONT_OPTIONS.map((f) => {
                const isSelected = fontFamily === f.value;
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => {
                      setFontFamily(f.value);
                      setFontMenuOpen(false);
                    }}
                    aria-pressed={isSelected}
                    className={`w-full px-3.5 py-3 rounded-xl text-left flex items-center justify-between gap-2 transition ${
                      isSelected
                        ? 'bg-[#E85D3F]/12 text-[#141418]'
                        : 'hover:bg-black/[0.04] text-[#282832]'
                    }`}
                  >
                    <span
                      style={{
                        fontFamily: f.value,
                        fontWeight: isSelected ? Math.max(f.weight, 700) : f.weight,
                        textTransform: f.uppercase ? 'uppercase' : 'none',
                      }}
                      className="text-[16px] leading-tight truncate"
                    >
                      {f.label}
                    </span>
                    {isSelected && <Check className="w-4 h-4 text-[#E85D3F] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {styleOpen && (
          <div className="rounded-3xl bg-white/98 border border-black/12 shadow-2xl p-3 space-y-2.5 text-xs max-h-[34dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141418]">Lettering Style</span>
              <button
                type="button"
                onClick={() => setStyleOpen(false)}
                aria-label="Close style options"
                className="w-7 h-7 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <label className="flex items-center gap-2.5">
              <span className="text-[#52525E] font-medium whitespace-nowrap">Size</span>
              <input
                type="range"
                min={14}
                max={240}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="flex-1 studio-slider h-6"
              />
              <span className="font-mono tabular-nums text-[#141418] w-9 text-right">
                {fontSize}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setBold((b) => !b)}
                  aria-pressed={bold}
                  title="Bold"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                    bold ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  <Bold className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setItalic((i) => !i)}
                  aria-pressed={italic}
                  title="Italic"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
                    italic ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  <Italic className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1 bg-[#EEF0F4] p-1 rounded-full">
                {(
                  [
                    { v: 'left' as CanvasTextAlign, icon: AlignLeft },
                    { v: 'center' as CanvasTextAlign, icon: AlignCenter },
                    { v: 'right' as CanvasTextAlign, icon: AlignRight },
                  ] as const
                ).map(({ v, icon: Icon }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAlign(v)}
                    aria-pressed={align === v}
                    title={`Align ${v}`}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                      align === v ? 'bg-white text-[#141418] shadow-sm' : 'text-[#646472] hover:text-[#141418]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOutlineEnabled((v) => !v)}
                  aria-pressed={outlineEnabled}
                  className={`h-9 px-3 rounded-full text-xs font-semibold transition whitespace-nowrap ${
                    outlineEnabled
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/[0.06] text-[#3C3C46] hover:text-[#141418]'
                  }`}
                >
                  Outline
                </button>
                {outlineEnabled && (
                  <label className="w-8 h-8 rounded-full border-2 border-black/20 overflow-hidden cursor-pointer shrink-0">
                    <input
                      type="color"
                      value={outlineColor}
                      onChange={(e) => setOutlineColor(e.target.value)}
                      aria-label="Outline color"
                      className="w-10 h-10 -m-1 cursor-pointer bg-transparent border-0"
                    />
                  </label>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCreateNewLayer((v) => !v)}
                aria-pressed={createNewLayer}
                className={`h-9 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap ${
                  createNewLayer
                    ? 'bg-[#141418] text-white'
                    : 'bg-black/[0.06] text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{createNewLayer ? 'New Layer' : 'Active Layer'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Compact Lettering Capsule */}
        <div className="rounded-3xl bg-white/98 border border-black/12 shadow-2xl p-2.5 space-y-2">
          <div className="flex items-center gap-1.5">
            <label
              title="Text color"
              className="w-9 h-9 rounded-full border-2 border-black/20 overflow-hidden cursor-pointer shrink-0 shadow"
            >
              <input
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                aria-label="Text color"
                className="w-11 h-11 -m-1 cursor-pointer bg-transparent border-0"
              />
            </label>
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write something..."
              aria-label="Text content"
              className="flex-1 min-w-0 min-h-[40px] max-h-20 px-3 py-2 rounded-2xl bg-[#F6F7F9] border border-black/10 text-sm text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F] resize-none"
            />
            <button
              type="button"
              onClick={handleCommit}
              aria-label="Stamp text onto canvas layer"
              className="min-h-[40px] px-3 sm:px-3.5 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>Stamp</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel text tool"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setStyleOpen(false);
                setFontMenuOpen((v) => !v);
              }}
              aria-expanded={fontMenuOpen}
              className={`flex-1 min-w-0 h-10 px-2.5 rounded-2xl flex items-center gap-2.5 border transition text-left ${
                fontMenuOpen
                  ? 'bg-[#E85D3F]/12 border-[#E85D3F]/50 text-[#141418]'
                  : 'bg-[#F3F4F6] hover:bg-black/[0.07] border-black/10 text-[#141418]'
              }`}
            >
              <AbcFontBadge className="w-8 h-7 text-[11px] bg-white/80 text-[#141418]" />
              <span
                style={{
                  fontFamily,
                  textTransform:
                    FONT_OPTIONS.find((opt) => opt.value === fontFamily)?.uppercase
                      ? 'uppercase'
                      : 'none',
                }}
                className="text-[13px] font-semibold truncate flex-1"
              >
                {FONT_OPTIONS.find((opt) => opt.value === fontFamily)?.label ?? 'Clean Sans'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFontMenuOpen(false);
                setStyleOpen((v) => !v);
              }}
              aria-expanded={styleOpen}
              className={`h-10 px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
                styleOpen
                  ? 'bg-[#E85D3F] text-white'
                  : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Style</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
