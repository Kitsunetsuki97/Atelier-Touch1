import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Download,
  FileArchive,
  FileCode2,
  FilePlus2,
  Layers,
  Maximize,
  Share2,
  X,
} from 'lucide-react';
import { CANVAS_PRESETS, CanvasPreset } from '../types/studio';
import { exportNativePng, isCapacitorNative } from '../utils/nativeAndroid';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

type ExportFormat = 'png' | 'psd' | 'svg' | 'package';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  canvasWidth: number;
  canvasHeight: number;
  hasVectorLayers: boolean;
  renderFlattenedCanvas: (includeBg: boolean) => HTMLCanvasElement;
  onExportPsd: (filename: string, includeBg: boolean) => Promise<void> | void;
  onExportSvg: (filename: string, includeBg: boolean) => void;
  onExportOpenPackage: (filename: string) => Promise<void> | void;
  onCreateNewCanvas: (preset: CanvasPreset) => void;
  onUpscaleCanvas2x: () => void;
}

const FORMAT_INFO: Record<ExportFormat, { label: string; ext: string; desc: string }> = {
  png: {
    label: 'PNG',
    ext: '.png',
    desc: 'Flattened lossless image for sharing, printing, or transparent stickers.',
  },
  psd: {
    label: 'PSD',
    ext: '.psd',
    desc: 'Layered Adobe Photoshop file compatible with Photoshop, Procreate, Photopea & CSP.',
  },
  svg: {
    label: 'SVG',
    ext: '.svg',
    desc: 'Resolution-independent variable-width vector paths from your Vector Ink layers.',
  },
  package: {
    label: 'Package',
    ext: '.atelier.zip',
    desc: 'Open human-readable backup archive (project.json, PNG layers, vector paths & masks).',
  },
};

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  canvasWidth,
  canvasHeight,
  hasVectorLayers,
  renderFlattenedCanvas,
  onExportPsd,
  onExportSvg,
  onExportOpenPackage,
  onCreateNewCanvas,
  onUpscaleCanvas2x,
}) => {
  const [tab, setTab] = useState<'export' | 'new'>('export');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [includeBg, setIncludeBg] = useState(true);
  const [filename, setFilename] = useState(() => {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    return `atelier-${stamp}`;
  });
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  useEffect(() => {
    if (!open || tab !== 'export') return;
    const flat = renderFlattenedCanvas(includeBg);
    const url = flat.toDataURL('image/png');
    setPreviewUrl(url);

    if (isCapacitorNative()) {
      setCanShareFiles(true);
      return;
    }

    if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
      try {
        const testFile = new File([''], 'test.png', { type: 'image/png' });
        setCanShareFiles(navigator.canShare({ files: [testFile] }));
      } catch {
        setCanShareFiles(false);
      }
    }
  }, [open, tab, includeBg, renderFlattenedCanvas]);

  const safeBaseName = filename.trim().replace(/[^a-zA-Z0-9_-]/g, '-') || 'atelier-artwork';
  const cleanPngFileName = `${safeBaseName}.png`;

  const flashSaved = () => {
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const handlePrimaryExport = async () => {
    setExporting(true);
    try {
      if (format === 'psd') {
        await onExportPsd(`${safeBaseName}.psd`, includeBg);
        flashSaved();
        return;
      }
      if (format === 'svg') {
        onExportSvg(`${safeBaseName}.svg`, includeBg);
        flashSaved();
        return;
      }
      if (format === 'package') {
        await onExportOpenPackage(`${safeBaseName}.atelier.zip`);
        flashSaved();
        return;
      }

      const flat = renderFlattenedCanvas(includeBg);
      if (isCapacitorNative()) {
        const res = await exportNativePng(flat.toDataURL('image/png'), cleanPngFileName, false);
        if (res?.ok) flashSaved();
        return;
      }

      await new Promise<void>((resolve) => {
        flat.toBlob((blob) => {
          if (!blob) {
            resolve();
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = cleanPngFileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          flashSaved();
          resolve();
        }, 'image/png');
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSharePNG = async () => {
    const flat = renderFlattenedCanvas(includeBg);
    if (isCapacitorNative()) {
      await exportNativePng(flat.toDataURL('image/png'), cleanPngFileName, true);
      return;
    }

    flat.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], cleanPngFileName, { type: 'image/png' });
      try {
        await navigator.share({
          title: 'Atelier Touch Artwork',
          files: [file],
        });
      } catch {
        // User canceled share sheet
      }
    }, 'image/png');
  };

  const currentFmt = FORMAT_INFO[format];

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 bg-black/35 backdrop-blur-sm"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('bottom')}
        role="dialog"
        aria-modal="true"
        aria-label="Export and New Canvas"
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-black/12 shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header with Segmented Tabs */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-black/10">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF0F4]">
            <button
              type="button"
              onClick={() => setTab('export')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                tab === 'export'
                  ? 'bg-[#E85D3F] text-white'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                tab === 'new'
                  ? 'bg-[#E85D3F] text-white'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              New Canvas
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {tab === 'export' ? (
          <div className="p-4 space-y-3.5 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
            {/* Live Preview */}
            <div className="w-full h-40 rounded-xl border border-black/10 bg-[#F3F4F6] flex items-center justify-center p-2.5 overflow-hidden">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Artwork export preview"
                  className="max-h-full max-w-full rounded-md shadow-md studio-checkerboard-sm object-contain"
                />
              )}
            </div>

            {/* Format Segmented Picker: PNG · PSD · SVG · Open Package */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
              {(
                [
                  { id: 'png', label: 'PNG', icon: Download },
                  { id: 'psd', label: 'PSD', icon: Layers },
                  { id: 'svg', label: 'SVG', icon: FileCode2 },
                  { id: 'package', label: 'Package', icon: FileArchive },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const disabled = id === 'svg' && !hasVectorLayers;
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setFormat(id)}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap disabled:opacity-35 ${
                      active
                        ? 'bg-[#E85D3F] text-white'
                        : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.05]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11.5px] leading-relaxed text-[#52525E]">{currentFmt.desc}</p>

            <div className="flex items-center justify-between text-xs text-[#52525E]">
              <span>Document</span>
              <span className="font-mono tabular-nums text-[#141418]">
                {canvasWidth} × {canvasHeight} px · {currentFmt.label}
              </span>
            </div>

            {/* Filename input */}
            <div>
              <label className="block text-xs font-medium text-[#52525E] mb-1.5">File name</label>
              <div className="flex items-center rounded-xl bg-[#F6F7F9] border border-black/12 px-3 h-11">
                <input
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  className="flex-1 min-w-0 bg-transparent text-sm text-[#141418] focus:outline-none"
                />
                <span className="text-xs font-mono text-[#646472] shrink-0">{currentFmt.ext}</span>
              </div>
            </div>

            {/* Include Background Toggle (for PNG, PSD, SVG) */}
            {format !== 'package' && (
              <button
                type="button"
                role="switch"
                aria-checked={includeBg}
                onClick={() => setIncludeBg((v) => !v)}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-left"
              >
                <div>
                  <div className="text-sm font-medium text-[#141418]">Include canvas paper</div>
                  <div className="text-xs text-[#52525E]">
                    {format === 'psd'
                      ? 'Keep paper backdrop in merged preview'
                      : 'Turn off for transparent background'}
                  </div>
                </div>
                <span
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 inline-flex items-center ${
                    includeBg ? 'bg-[#E85D3F]' : 'bg-black/15'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform block ${
                      includeBg ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}

            {/* Primary Save & Share CTAs */}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={exporting}
                onClick={handlePrimaryExport}
                className="flex-1 h-12 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-60 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                {savedFeedback ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Saved {currentFmt.label}</span>
                  </>
                ) : exporting ? (
                  <span>Encoding {currentFmt.label}…</span>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Save {currentFmt.label}</span>
                  </>
                )}
              </button>

              {format === 'png' && canShareFiles && (
                <button
                  type="button"
                  onClick={handleSharePNG}
                  className="h-12 px-4 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] active:scale-[0.98] text-[#141418] text-sm font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
            {Math.max(canvasWidth, canvasHeight) <= 2200 && (
              <button
                type="button"
                onClick={() => {
                  onUpscaleCanvas2x();
                  onClose();
                }}
                className="w-full min-h-[56px] px-4 py-3 rounded-xl bg-[#E85D3F]/12 hover:bg-[#E85D3F]/20 border border-[#E85D3F]/45 flex items-center justify-between text-left transition active:scale-[0.99]"
              >
                <div>
                  <div className="text-sm font-semibold text-[#141418]">
                    Upgrade Current Canvas to HD (2×)
                  </div>
                  <div className="text-xs text-[#52525E] font-mono tabular-nums mt-0.5">
                    {canvasWidth}×{canvasHeight} → {canvasWidth * 2}×{canvasHeight * 2} px
                  </div>
                </div>
                <Maximize className="w-5 h-5 text-[#E85D3F] shrink-0" />
              </button>
            )}

            <p className="text-xs text-[#52525E]">
              Start a fresh canvas. Current artwork stays safely saved in your Gallery.
            </p>
            <div className="grid grid-cols-1 gap-2">
              {CANVAS_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onCreateNewCanvas(preset);
                    onClose();
                  }}
                  className="w-full min-h-[56px] px-4 py-3 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center justify-between text-left transition active:scale-[0.99]"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#141418]">{preset.label}</div>
                    <div className="text-xs font-mono tabular-nums text-[#52525E] mt-0.5">
                      {preset.ratio ? `${preset.ratio} · ` : ''}
                      {preset.width} × {preset.height} px
                    </div>
                  </div>
                  <FilePlus2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
