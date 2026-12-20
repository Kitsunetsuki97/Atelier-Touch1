import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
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
  UserRound,
  X,
} from 'lucide-react';
import { ReferenceImageState, ReferenceMode, ReferenceTracePlacement } from '../types/studio';

interface ReferencePopoverProps {
  open: boolean;
  onClose: () => void;
  reference: ReferenceImageState | null;
  onUploadFile: (file: File, initialMode?: ReferenceMode) => void;
  onOpenOnlinePoses: () => void;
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
  onOpenOnlinePoses,
  onUpdateReference,
  onFitReferenceToCanvas,
  onStampReferenceToLayer,
  onRemoveReference,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preferredModeRef = useRef<ReferenceMode>('compare');
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });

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
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16 bg-black/25 sm:bg-transparent"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        {...fadeProps}
        role="dialog"
        aria-label="Reference"
        className={`w-full max-w-[356px] sm:w-[320px] max-h-[min(76dvh,520px)] rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="sm:hidden pt-2 pb-0.5 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-black/10">
          <div className="flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-[#E85D3F]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#141418]">
              Reference
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reference panel"
            className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 flex-1 min-h-0 overflow-y-auto">
          {!reference ? (
            <div className="space-y-3">
              {/* Clean empty-state card with one-tap photo import */}
              <div className="rounded-2xl bg-[#F6F7F9] border border-dashed border-black/15 px-4 py-5 text-center space-y-2.5">
                <div className="w-11 h-11 mx-auto rounded-2xl bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-[13px] font-semibold text-[#141418]">
                    No reference image yet
                  </div>
                  <p className="text-[11.5px] leading-snug text-[#646472] max-w-[240px] mx-auto">
                    Import a photo to float beside your sketch or trace directly under your strokes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => triggerUpload('compare')}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition shadow-sm"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Import Reference Photo</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => triggerUpload('trace')}
                  className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] text-left flex items-center gap-2.5 active:scale-[0.98] transition"
                >
                  <Layers className="w-4 h-4 text-[#E85D3F] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">Trace</div>
                    <div className="text-[10.5px] text-[#646472] truncate">On canvas</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => triggerUpload('compare')}
                  className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] text-left flex items-center gap-2.5 active:scale-[0.98] transition"
                >
                  <PictureInPicture2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">Compare</div>
                    <div className="text-[10.5px] text-[#646472] truncate">Floating card</div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOnlinePoses();
                }}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-[#E85D3F]/10 border border-[#E85D3F]/30 text-[#141418] text-left flex items-center justify-between gap-2.5 active:scale-[0.98] transition"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <UserRound className="w-4 h-4 text-[#E85D3F] shrink-0" />
                  <span className="text-xs font-semibold truncate">Browse Online Poses</span>
                </span>
                <span className="text-[10.5px] text-[#646472] shrink-0">Library</span>
              </button>
            </div>
          ) : (
            <>
              {/* Compact Active Reference Row */}
              <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-[#F6F7F9] border border-black/10">
                <img
                  src={reference.dataUrl}
                  alt={reference.name}
                  className={`w-10 h-10 rounded-lg object-cover border border-black/15 shrink-0 ${
                    reference.grayscale ? 'grayscale' : ''
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#141418] truncate">
                    {reference.name}
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-[#646472]">
                    {reference.naturalWidth} × {reference.naturalHeight}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateReference({ visible: !reference.visible })}
                    aria-label={reference.visible ? 'Hide reference' : 'Show reference'}
                    className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition ${
                      reference.visible
                        ? 'bg-[#E85D3F]/16 text-[#C84023]'
                        : 'bg-black/[0.06] text-[#646472]'
                    }`}
                  >
                    {reference.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOnlinePoses();
                    }}
                    title="Browse online poses"
                    aria-label="Browse online poses"
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-[#E85D3F]/12 hover:bg-[#E85D3F]/20 text-[#C84023] flex items-center justify-center transition"
                  >
                    <UserRound className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUpload()}
                    aria-label="Replace reference picture"
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] flex items-center justify-center transition"
                  >
                    <Upload className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onRemoveReference}
                    aria-label="Remove reference picture"
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-black/[0.06] hover:bg-[#E85D3F]/16 text-[#646472] hover:text-[#C84023] flex items-center justify-center transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateReference({
                      mode: 'compare',
                      visible: true,
                      editingOnCanvas: false,
                    })
                  }
                  className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                    reference.mode === 'compare'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                  <span>Compare</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateReference({ mode: 'trace', visible: true })}
                  className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                    reference.mode === 'trace'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Trace</span>
                </button>
              </div>

              {reference.mode === 'trace' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'under' as ReferenceTracePlacement, label: 'Under Art' },
                        { id: 'over' as ReferenceTracePlacement, label: 'Ghost Over' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateReference({ placement: opt.id })}
                        className={`min-h-[38px] px-2 rounded-xl border text-xs font-medium transition ${
                          reference.placement === opt.id
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                            : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Opacity */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Opacity</span>
                      <span className="font-mono tabular-nums text-[#C84023]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  {/* Scale & Rotation Side-by-Side */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-[#52525E]">Scale</span>
                        <span className="font-mono tabular-nums text-[#141418]">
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
                        className="w-full studio-slider h-6"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-[#52525E]">Rotate</span>
                        <span className="font-mono tabular-nums text-[#141418]">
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
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  </div>

                  {/* Quick Actions Row */}
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateReference({
                          visible: true,
                          editingOnCanvas: !reference.editingOnCanvas,
                        });
                        if (!reference.editingOnCanvas) onClose();
                      }}
                      className={`min-h-[42px] px-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                        reference.editingOnCanvas
                          ? 'bg-[#3898E8]/18 border-[#3898E8]/70 text-[#141418]'
                          : 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      }`}
                    >
                      <Move className="w-3.5 h-3.5 shrink-0" />
                      <span>Move</span>
                    </button>

                    <button
                      type="button"
                      onClick={onFitReferenceToCanvas}
                      className="min-h-[42px] px-1.5 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[11px] font-medium text-[#141418] flex items-center justify-center gap-1 transition"
                    >
                      <Maximize2 className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                      <span>Fit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateReference({ flipX: !reference.flipX })}
                      className={`min-h-[42px] px-1.5 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1 transition ${
                        reference.flipX
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Flip</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUpdateReference({ grayscale: !reference.grayscale })}
                      className={`min-h-[42px] px-1.5 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1 transition ${
                        reference.grayscale
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <Contrast className="w-3.5 h-3.5 shrink-0" />
                      <span>B&amp;W</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onStampReferenceToLayer();
                      onClose();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 transition"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Import as Paintable Layer</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateReference({ flipX: !reference.flipX })}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      reference.flipX
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>Flip H</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateReference({ grayscale: !reference.grayscale })}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      reference.grayscale
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <Contrast className="w-3.5 h-3.5" />
                    <span>B&amp;W Values</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
