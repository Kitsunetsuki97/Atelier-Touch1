import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { CC0_TEXTURE_AND_BRUSH_SOURCES } from '../data/cc0Resources';
import {
  BRUSH_FORMAT_SUMMARY,
  DecodedBrushPack,
} from '../utils/brushFileCodec';
import { BrushWatchStatus } from '../utils/brushWatchFolder';
import {
  SKETCHES_STROKE_FAMILIES,
  TayasuiStrokePreset,
  materializeTayasuiStrokeSettings,
} from '../utils/brushes';
import { DEFAULT_TOOL_SETTINGS } from '../utils/storage';
import {
  createStrokeSession,
  finishStrokeTaper,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { CustomBrushPreset } from '../types/studio';

interface OnlineBrushBrowserModalProps {
  open: boolean;
  onClose: () => void;
  watchStatus: BrushWatchStatus;
  onImportDecodedPack: (pack: DecodedBrushPack) => void;
  onImportFiles: (files: FileList | File[]) => Promise<void> | void;
  onConnectWatchFolder: () => Promise<void> | void;
  onScanWatchFolder: (requestPerm?: boolean) => Promise<void> | void;
  onDisconnectWatchFolder: () => Promise<void> | void;
  onScanFallbackFolderFiles: (files: FileList | File[]) => void;
  onNotify: (msg: string) => void;
  initialTab?: ModalTab;
}

type ModalTab = 'library' | 'cc0' | 'import' | 'folder';

const MAX_PREVIEW_CACHE = 64;
const previewCache = new Map<string, string>();
let modalPreviewCanvas: HTMLCanvasElement | null = null;
let modalPreviewPassCanvas: HTMLCanvasElement | null = null;

function renderPresetPreviewUrl(preset: TayasuiStrokePreset, color = '#18181F'): string {
  const key = `${preset.id}|${color}`;
  const hit = previewCache.get(key);
  if (hit) {
    previewCache.delete(key);
    previewCache.set(key, hit);
    return hit;
  }

  const w = 220;
  const h = 44;
  if (!modalPreviewCanvas) {
    modalPreviewCanvas = document.createElement('canvas');
    modalPreviewCanvas.width = w;
    modalPreviewCanvas.height = h;
  }
  const ctx = modalPreviewCanvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, w, h);

  const base = DEFAULT_TOOL_SETTINGS[preset.tool] ?? DEFAULT_TOOL_SETTINGS.brush;
  const settings = materializeTayasuiStrokeSettings(preset, base);
  if (!modalPreviewPassCanvas) {
    modalPreviewPassCanvas = document.createElement('canvas');
    modalPreviewPassCanvas.width = w;
    modalPreviewPassCanvas.height = h;
  }
  const pctx = modalPreviewPassCanvas.getContext('2d');
  if (!pctx) return '';
  pctx.clearRect(0, 0, w, h);

  try {
    const previewSize = Math.min(26, Math.max(2.6, settings.size * 0.72));
    const session = createStrokeSession(
      preset.tool,
      color,
      { ...settings, size: previewSize },
      14,
      h * 0.5,
      preset.previewShape === 'flatChisel' ? 0.85 : 0.14,
      'pen',
      100,
      w,
      h,
      'off',
      4217
    );
    stampInitialPoint(pctx, session);
    const steps = 38;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = 14 + (w - 28) * t;
      const y = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.16);
      const arch = Math.sin(t * Math.PI);
      const pressure =
        preset.previewShape === 'doubleTaper'
          ? Math.max(0.06, Math.pow(arch, 0.72))
          : preset.previewShape === 'flatChisel'
          ? 0.88
          : Math.max(0.14, Math.min(0.94, t < 0.18 ? 0.2 + (t / 0.18) * 0.72 : t > 0.82 ? 0.92 * (1 - (t - 0.82) / 0.18) : 0.92));
      renderStrokeSegment(pctx, session, x, y, pressure, 100 + i * 14);
    }
    finishStrokeTaper(pctx, session);
    ctx.save();
    ctx.globalAlpha = settings.opacity;
    ctx.drawImage(modalPreviewPassCanvas, 0, 0);
    ctx.restore();
    const url = modalPreviewCanvas.toDataURL('image/png');
    if (previewCache.size >= MAX_PREVIEW_CACHE) {
      const oldestKey = previewCache.keys().next().value;
      if (oldestKey !== undefined) previewCache.delete(oldestKey);
    }
    previewCache.set(key, url);
    return url;
  } catch {
    return '';
  }
}

export const OnlineBrushBrowserModal: React.FC<OnlineBrushBrowserModalProps> = ({
  open,
  onClose,
  watchStatus,
  onImportDecodedPack,
  onImportFiles,
  onConnectWatchFolder,
  onScanWatchFolder,
  onDisconnectWatchFolder,
  onScanFallbackFolderFiles,
  onNotify,
  initialTab = 'library',
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [query, setQuery] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const classicPresets = useMemo(
    () => SKETCHES_STROKE_FAMILIES.flatMap((fam) => fam.presets),
    []
  );

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return classicPresets;
    return classicPresets.filter((p) =>
      `${p.label} ${p.desc} ${p.tool}`.toLowerCase().includes(q)
    );
  }, [classicPresets, query]);

  const handleAddSinglePreset = (preset: TayasuiStrokePreset) => {
    const base = DEFAULT_TOOL_SETTINGS[preset.tool] ?? DEFAULT_TOOL_SETTINGS.brush;
    const settings = materializeTayasuiStrokeSettings(preset, base);
    const customPreset: CustomBrushPreset = {
      id: `${preset.id}-copy-${Date.now()}`,
      name: preset.label,
      baseTool: preset.tool,
      settings: {
        ...settings,
        multiColors: [...settings.multiColors],
      },
      createdAt: Date.now(),
      sourceKind: 'builtin',
    };
    onImportDecodedPack({
      packName: preset.label,
      formatLabel: 'CLASSIC',
      sourceSubtitle: 'Classic Brushes',
      brushes: [customPreset],
    });
    onNotify(`Added "${preset.label}" to your brushes`);
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      onPointerDown={onClose}
      className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-5 bg-black/45"
    >
      <motion.div
        {...getPanelMotionProps('center')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[760px] max-h-[86dvh] bg-white text-[#141418] rounded-2xl border border-black/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold leading-tight truncate">
                Brush Library & Import
              </div>
              <div className="text-[11px] text-[#52525E] truncate">
                {classicPresets.length} classic default brushes · unified stroke engine
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Brush Library"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-black/8 bg-[#F8F8FA] overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'library', label: `Defaults (${classicPresets.length})`, icon: Layers },
              { id: 'cc0', label: 'CC0 Sources', icon: Globe },
              { id: 'import', label: 'Import', icon: Upload },
              { id: 'folder', label: 'Folder', icon: FolderSearch },
            ] as { id: ModalTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[36px] px-3.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-[#E85D3F] text-white'
                  : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={async (e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            e.target.value = '';
            if (files.length > 0) {
              setImporting(true);
              try {
                await onImportFiles(files);
              } finally {
                setImporting(false);
              }
            }
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onScanFallbackFolderFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'library' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter classic brushes..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#F4F4F7] border border-black/10 text-[12.5px] text-[#141418] placeholder:text-[#71717A] focus:outline-none focus:border-[#E85D3F]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredPresets.map((preset) => {
                  const previewUrl = renderPresetPreviewUrl(preset);
                  return (
                    <div
                      key={preset.id}
                      className="rounded-xl border border-black/10 bg-[#FAFAFC] p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold truncate">{preset.label}</div>
                          <div className="text-[11px] text-[#52525E] line-clamp-1">{preset.desc}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSinglePreset(preset)}
                          className="shrink-0 h-8 px-2.5 rounded-lg bg-black/[0.06] hover:bg-[#E85D3F] hover:text-white text-[11px] font-semibold flex items-center gap-1 transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </button>
                      </div>
                      {previewUrl && (
                        <div
                          data-keep-light
                          className="h-11 rounded-lg bg-white border border-black/[0.06] flex items-center justify-center px-2"
                        >
                          <img
                            src={previewUrl}
                            alt={preset.label}
                            className="h-full w-auto max-w-full object-contain"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'cc0' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CC0_TEXTURE_AND_BRUSH_SOURCES.map((src) => (
                <a
                  key={src.id}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-black/10 bg-[#FAFAFC] hover:bg-[#F3F3F7] p-3.5 flex items-start justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate">{src.name}</div>
                    <div className="text-[11px] text-[#52525E] mt-0.5 line-clamp-2">
                      {src.summary}
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#71717A] shrink-0 mt-0.5" />
                </a>
              ))}
            </div>
          )}

          {tab === 'import' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setDragOver(false);
                const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                if (files.length > 0) {
                  setImporting(true);
                  try {
                    await onImportFiles(files);
                  } finally {
                    setImporting(false);
                  }
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-8 text-center flex flex-col items-center gap-3 transition ${
                dragOver ? 'border-[#E85D3F] bg-[#FFF5F2]' : 'border-black/15 bg-[#FAFAFC]'
              }`}
            >
              {importing ? (
                <Loader2 className="w-8 h-8 text-[#E85D3F] animate-spin" />
              ) : (
                <Upload className="w-8 h-8 text-[#E85D3F]" />
              )}
              <div className="text-[14px] font-semibold">
                {importing ? 'Importing Brush Pack…' : 'Import Custom Brush Files'}
              </div>
              <div className="text-[12px] text-[#52525E] max-w-sm">
                Supported formats: {BRUSH_FORMAT_SUMMARY}
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="h-10 px-5 rounded-xl bg-[#E85D3F] disabled:opacity-55 text-white text-[13px] font-semibold hover:opacity-95 transition"
              >
                {importing ? 'Importing…' : 'Choose Files'}
              </button>
            </div>
          )}

          {tab === 'folder' && (
            <div className="rounded-2xl border border-black/10 bg-[#FAFAFC] p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <FolderOpen className="w-5 h-5 text-[#E85D3F]" />
                <div>
                  <div className="text-[13.5px] font-semibold">Watch Folder</div>
                  <div className="text-[11.5px] text-[#52525E]">
                    {watchStatus.connected
                      ? `Connected: ${watchStatus.folderName}`
                      : 'Connect a local folder to scan brush files automatically.'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {watchStatus.connected ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onScanWatchFolder(true)}
                      className="h-9 px-3.5 rounded-xl bg-[#E85D3F] text-white text-[12px] font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Scan Now
                    </button>
                    <button
                      type="button"
                      onClick={() => onDisconnectWatchFolder()}
                      className="h-9 px-3.5 rounded-xl bg-black/[0.06] text-[#141418] text-[12px] font-semibold"
                    >
                      Disconnect
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onConnectWatchFolder()}
                      className="h-9 px-3.5 rounded-xl bg-[#E85D3F] text-white text-[12px] font-semibold"
                    >
                      Connect Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-xl bg-black/[0.06] text-[#141418] text-[12px] font-semibold"
                    >
                      Scan Folder Once
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
