import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  Contrast,
  Eye,
  EyeOff,
  FlipHorizontal2,
  ImagePlus,
  Layers,
  Maximize2,
  Move,
  PictureInPicture2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ReferenceImageState, ReferenceMode, ReferenceTracePlacement } from '../types/studio';

interface ReferencePopoverProps {
  open: boolean;
  onClose: () => void;
  reference: ReferenceImageState | null;
  onUploadFile: (file: File, initialMode?: ReferenceMode) => void;
  onUpdateReference: (partial: Partial<ReferenceImageState>) => void;
  onFitReferenceToCanvas: () => void;
  onStampReferenceToLayer: () => void;
  onRemoveReference: () => void;
}

export const ReferencePopover: React.FC<ReferencePopoverProps> = ({
  open,
  onClose,
  reference,
  onUploadFile,
  onUpdateReference,
  onFitReferenceToCanvas,
  onStampReferenceToLayer,
  onRemoveReference,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preferredModeRef = useRef<ReferenceMode>('compare');

  const triggerUpload = (mode?: ReferenceMode) => {
    if (mode) preferredModeRef.current = mode;
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file, reference ? reference.mode : preferredModeRef.current);
    }
    e.target.value = '';
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        className="w-full max-w-[356px] sm:w-[320px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col max-h-[56dvh] sm:max-h-[64dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
          <div className="flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F6]">
              Reference Picture
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reference panel"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {!reference ? (
            <div className="space-y-3">
              <p className="text-xs text-[#9898A6] leading-relaxed">
                Import a photo from your device to trace directly on the canvas or keep beside your
                drawing in a floating compare window with color sampling.
              </p>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => triggerUpload('trace')}
                  className="min-h-[54px] px-4 py-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-left flex items-center gap-3 active:scale-[0.98] transition shadow-md"
                >
                  <Layers className="w-5 h-5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">Add Photo to Draw On Top</div>
                    <div className="text-[11px] text-white/80">
                      Place on canvas with adjustable opacity &amp; resize
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => triggerUpload('compare')}
                  className="min-h-[54px] px-4 py-3 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-[#F4F4F6] text-left flex items-center gap-3 active:scale-[0.98] transition"
                >
                  <PictureInPicture2 className="w-5 h-5 text-[#E85D3F] shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">Add Photo to Compare Window</div>
                    <div className="text-[11px] text-[#9898A6]">
                      Movable side-by-side viewer with zoom &amp; eyedropper
                    </div>
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Active Reference Summary Row */}
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/8">
                <img
                  src={reference.dataUrl}
                  alt={reference.name}
                  className={`w-12 h-12 rounded-lg object-cover border border-white/15 shrink-0 ${
                    reference.grayscale ? 'grayscale' : ''
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                    {reference.name}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[#9898A6]">
                    {reference.naturalWidth} × {reference.naturalHeight} px
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateReference({ visible: !reference.visible })}
                    aria-label={reference.visible ? 'Hide reference' : 'Show reference'}
                    title={reference.visible ? 'Hide reference' : 'Show reference'}
                    className={`min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center transition ${
                      reference.visible
                        ? 'bg-[#E85D3F]/20 text-[#E85D3F]'
                        : 'bg-white/[0.06] text-[#9898A6]'
                    }`}
                  >
                    {reference.visible ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUpload()}
                    aria-label="Replace reference picture"
                    title="Replace photo"
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] flex items-center justify-center transition"
                  >
                    <Upload className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onRemoveReference}
                    aria-label="Remove reference picture"
                    title="Remove photo"
                    className="min-h-[38px] min-w-[38px] rounded-lg bg-white/[0.06] hover:bg-[#E85D3F]/20 text-[#9898A6] hover:text-[#E85D3F] flex items-center justify-center transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Mode Switcher: Compare Window vs Draw On Top (Trace) */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#F4F4F6]">Reference Mode</div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/8">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateReference({
                        mode: 'compare',
                        visible: true,
                        editingOnCanvas: false,
                      })
                    }
                    className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      reference.mode === 'compare'
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#9898A6] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                    <span>Compare Window</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateReference({ mode: 'trace', visible: true })}
                    className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      reference.mode === 'trace'
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#9898A6] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Draw On Top</span>
                  </button>
                </div>
              </div>

              {/* Trace On Canvas Controls */}
              {reference.mode === 'trace' ? (
                <div className="space-y-3 pt-1">
                  {/* Placement: Under vs Over */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'under' as ReferenceTracePlacement, label: 'Under Drawing' },
                        { id: 'over' as ReferenceTracePlacement, label: 'Ghost Over Top' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateReference({ placement: opt.id })}
                        className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium transition ${
                          reference.placement === opt.id
                            ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Opacity Slider */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Trace Opacity</span>
                      <span className="font-mono tabular-nums text-[#E85D3F]">
                        {Math.round(reference.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={Math.round(reference.opacity * 100)}
                      onChange={(e) =>
                        onUpdateReference({ opacity: Number(e.target.value) / 100 })
                      }
                      aria-label="Reference trace opacity"
                      className="w-full studio-slider h-7"
                    />
                  </div>

                  {/* Scale Slider */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Size Scale</span>
                      <span className="font-mono tabular-nums text-[#F4F4F6]">
                        {Math.round(reference.scale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={300}
                      value={Math.round(reference.scale * 100)}
                      onChange={(e) => onUpdateReference({ scale: Number(e.target.value) / 100 })}
                      aria-label="Reference image scale"
                      className="w-full studio-slider h-7"
                    />
                  </div>

                  {/* Rotation Slider */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#F4F4F6]">Rotation</span>
                      <span className="font-mono tabular-nums text-[#F4F4F6]">
                        {Math.round(reference.rotation)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={Math.round(reference.rotation)}
                      onChange={(e) => onUpdateReference({ rotation: Number(e.target.value) })}
                      aria-label="Reference image rotation"
                      className="w-full studio-slider h-7"
                    />
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateReference({
                          visible: true,
                          editingOnCanvas: !reference.editingOnCanvas,
                        });
                        if (!reference.editingOnCanvas) onClose();
                      }}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        reference.editingOnCanvas
                          ? 'bg-[#3898E8]/22 border-[#3898E8]/70 text-[#F4F4F6]'
                          : 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      }`}
                    >
                      <Move className="w-3.5 h-3.5" />
                      <span>{reference.editingOnCanvas ? 'Editing...' : 'Move on Canvas'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onFitReferenceToCanvas}
                      className="min-h-[42px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Fit Canvas</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateReference({ flipX: !reference.flipX })}
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        reference.flipX
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      <span>Flip H</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateReference({ grayscale: !reference.grayscale })}
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        reference.grayscale
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <Contrast className="w-3.5 h-3.5" />
                      <span>B&amp;W Values</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onStampReferenceToLayer();
                      onClose();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Import as Paintable Layer</span>
                  </button>

                  <p className="text-[11px] text-[#9898A6] leading-snug">
                    Trace overlays stay non-destructive and are hidden automatically when exporting
                    PNG.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateReference({ flipX: !reference.flipX })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        reference.flipX
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      <span>Flip H</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateReference({ grayscale: !reference.grayscale })}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        reference.grayscale
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.04] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <Contrast className="w-3.5 h-3.5" />
                      <span>B&amp;W Values</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-[#9898A6] leading-relaxed">
                    Drag the Compare Window by its top bar, resize from its bottom-right corner, or
                    tap its eyedropper icon to sample colors directly from your reference photo.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
