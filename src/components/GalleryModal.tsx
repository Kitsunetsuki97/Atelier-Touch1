import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Copy,
  FileArchive,
  FolderOpen,
  FolderSync,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PANEL_ENTER_TRANSITION, PANEL_EXIT_TRANSITION } from './PanelMotion';
import { CANVAS_PRESETS, CanvasPreset, GalleryArtworkSummary } from '../types/studio';
import { FolderSyncStatus } from '../utils/projectPackage';

interface GalleryModalProps {
  open: boolean;
  initialNewCanvas?: boolean;
  cleanMode?: boolean;
  artworks: GalleryArtworkSummary[];
  activeArtworkId: string;
  folderSync: FolderSyncStatus;
  onClose: () => void;
  onOpenArtwork: (id: string) => void;
  onCreateArtwork: (preset: CanvasPreset) => void;
  onDuplicateArtwork: (id: string) => void;
  onRenameArtwork: (id: string, title: string) => void;
  onDeleteArtwork: (id: string) => void;
  onRestoreArtwork: (id: string) => void;
  onPermanentlyDeleteArtwork: (id: string) => void;
  onEmptyTrash: () => void;
  onImportPsdFile: (file: File) => Promise<void> | void;
  onImportOpenPackageFile: (file: File) => Promise<void> | void;
  onConnectSyncFolder: () => Promise<void> | void;
  onSyncNowToFolder: () => Promise<void> | void;
  onDisconnectSyncFolder: () => Promise<void> | void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDaysLeft(deletedAt: number): string {
  const elapsedDays = Math.floor((Date.now() - deletedAt) / (24 * 60 * 60 * 1000));
  const left = Math.max(1, 30 - elapsedDays);
  return `${left}d left`;
}

export const GalleryModal: React.FC<GalleryModalProps> = ({
  open,
  initialNewCanvas = false,
  cleanMode = false,
  artworks,
  activeArtworkId,
  folderSync,
  onClose,
  onOpenArtwork,
  onCreateArtwork,
  onDuplicateArtwork,
  onRenameArtwork,
  onDeleteArtwork,
  onRestoreArtwork,
  onPermanentlyDeleteArtwork,
  onEmptyTrash,
  onImportPsdFile,
  onImportOpenPackageFile,
  onConnectSyncFolder,
  onSyncNowToFolder,
  onDisconnectSyncFolder,
}) => {
  const [viewTab, setViewTab] = useState<'artworks' | 'vector' | 'trash'>('artworks');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [showNewPresets, setShowNewPresets] = useState(initialNewCanvas);
  const [customWidth, setCustomWidth] = useState('2400');
  const [customHeight, setCustomHeight] = useState('3200');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [busyImport, setBusyImport] = useState<string | null>(null);

  const psdInputRef = useRef<HTMLInputElement | null>(null);
  const pkgInputRef = useRef<HTMLInputElement | null>(null);
  const skipBlurSaveRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setViewTab('artworks');
    setShowNewPresets(Boolean(initialNewCanvas));
    setConfirmDeleteId(null);
    setConfirmEmptyTrash(false);
    setEditingId(null);
  }, [open, initialNewCanvas]);

  useEffect(() => {
    if (cleanMode && viewTab === 'vector') {
      setViewTab('artworks');
    }
  }, [cleanMode, viewTab]);

  const activeArtworks = useMemo(() => artworks.filter((a) => !a.deletedAt), [artworks]);
  const vectorArtworks = useMemo(
    () => activeArtworks.filter((a) => Boolean(a.hasVectorLayers)),
    [activeArtworks]
  );
  const trashedArtworks = useMemo(() => artworks.filter((a) => Boolean(a.deletedAt)), [artworks]);

  const filteredArtworks = useMemo(() => {
    const base = viewTab === 'vector' ? vectorArtworks : activeArtworks;
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? base.filter((a) => {
          const hay = `${a.title} ${a.width}x${a.height} ${a.layerCount}l ${
            a.hasVectorLayers ? 'vector svg' : ''
          } ${a.hasAdjustmentLayers ? 'adjustment shader' : ''}`.toLowerCase();
          return hay.includes(q);
        })
      : base;

    return [...matched].sort((a, b) =>
      sortBy === 'name'
        ? a.title.localeCompare(b.title)
        : (b.updatedAt || 0) - (a.updatedAt || 0)
    );
  }, [activeArtworks, vectorArtworks, viewTab, searchQuery, sortBy]);

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(512, Math.min(4096, Math.round(Number(customWidth) || 2400)));
    const h = Math.max(512, Math.min(4096, Math.round(Number(customHeight) || 3200)));
    setShowNewPresets(false);
    onCreateArtwork({
      id: `custom-${w}x${h}`,
      label: `Custom ${w}×${h}`,
      width: w,
      height: h,
    });
    onClose();
  };

  const galleryOverlay = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Gallery"
          data-fullscreen-overlay="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: PANEL_ENTER_TRANSITION }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: PANEL_EXIT_TRANSITION }}
          className="fixed inset-0 z-[80] w-full h-full min-h-[100dvh] max-w-none max-h-none bg-[#F3F4F6] flex flex-col overflow-hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Hidden file pickers for PSD & Open Project Packages */}
          <input
            ref={psdInputRef}
            type="file"
            accept=".psd,image/vnd.adobe.photoshop"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setBusyImport('Importing PSD…');
              try {
                await onImportPsdFile(file);
                onClose();
              } finally {
                setBusyImport(null);
              }
            }}
          />
          <input
            ref={pkgInputRef}
            type="file"
            accept=".zip,.atelier.zip,application/zip"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setBusyImport('Importing Open Package…');
              try {
                await onImportOpenPackageFile(file);
                onClose();
              } finally {
                setBusyImport(null);
              }
            }}
          />

          {/* Top Bar */}
          {showNewPresets && viewTab !== 'trash' ? (
            <header className="w-full flex items-center justify-between gap-2.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-3 bg-white border-b border-black/10 pt-[calc(0.75rem+env(safe-area-inset-top))] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {activeArtworks.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowNewPresets(false)}
                    className="min-h-[40px] px-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.1] text-[#141418] text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Gallery</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="w-5 h-5 text-[#E85D3F] shrink-0" />
                    <span className="text-base sm:text-lg font-bold tracking-tight text-[#141418] truncate">
                      Atelier Touch
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeArtworks.length === 0 && trashedArtworks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewPresets(false);
                      setViewTab('trash');
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-[#EEF0F4] hover:bg-black/[0.08] text-[#141418] text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#52525E]" />
                    <span>Trash ({trashedArtworks.length})</span>
                  </button>
                )}

                {activeArtworks.length > 0 && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Return to canvas"
                    className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium flex items-center justify-center gap-1 transition whitespace-nowrap shrink-0"
                  >
                    <X className="w-4 h-4" />
                    <span className="hidden sm:inline">Canvas</span>
                  </button>
                )}
              </div>
            </header>
          ) : (
            <header className="w-full flex flex-wrap items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-3 bg-white border-b border-black/10 pt-[calc(0.75rem+env(safe-area-inset-top))] shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-5 h-5 text-[#E85D3F] shrink-0" />
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#141418]">Gallery</h1>
                </div>

                <div className="flex items-center p-0.5 rounded-xl bg-[#EEF0F4] border border-black/10">
                  <button
                    type="button"
                    onClick={() => {
                      setViewTab('artworks');
                      setConfirmEmptyTrash(false);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      viewTab === 'artworks'
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    All ({activeArtworks.length})
                  </button>
                  {!cleanMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewTab('vector');
                        setConfirmEmptyTrash(false);
                      }}
                      className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                        viewTab === 'vector'
                          ? 'bg-[#E85D3F] text-white shadow-sm'
                          : 'text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      Vector ({vectorArtworks.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setViewTab('trash');
                      setShowNewPresets(false);
                      setConfirmDeleteId(null);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
                      viewTab === 'trash'
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Trash{trashedArtworks.length > 0 ? ` (${trashedArtworks.length})` : ''}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {viewTab !== 'trash' ? (
                  <button
                    type="button"
                    onClick={() => setShowNewPresets(true)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Canvas</span>
                  </button>
                ) : (
                  trashedArtworks.length > 0 &&
                  (confirmEmptyTrash ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmEmptyTrash(false);
                        onEmptyTrash();
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition active:scale-95 whitespace-nowrap shrink-0"
                    >
                      Confirm Empty Trash
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmEmptyTrash(true)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Empty Trash</span>
                    </button>
                  ))
                )}

                {activeArtworks.length > 0 && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Return to canvas"
                    className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium flex items-center justify-center gap-1 transition whitespace-nowrap shrink-0"
                  >
                    <X className="w-4 h-4" />
                    <span className="hidden sm:inline">Canvas</span>
                  </button>
                )}
              </div>
            </header>
          )}

          {/* Search, PSD/Package Interop & Folder Auto-Sync Bar (hidden during Canvas Selector mode) */}
          {viewTab !== 'trash' && !showNewPresets && (
            <div className="w-full pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-2.5 bg-[#F6F7F9] border-b border-black/10 shrink-0">
              <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-2">
                {/* Search input */}
                <div className="flex-1 min-w-[180px] flex items-center gap-2 h-10 px-3 rounded-xl bg-white border border-black/12 focus-within:border-[#E85D3F]/70 transition">
                  <Search className="w-4 h-4 text-[#646472] shrink-0" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={cleanMode ? 'Search artworks…' : 'Search artworks, sizes, or vector…'}
                    aria-label="Search gallery artworks"
                    className="flex-1 min-w-0 bg-transparent text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="text-[#646472] hover:text-[#141418]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Sort toggle */}
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'recent' ? 'name' : 'recent'))}
                  className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-xs font-medium text-[#282832] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <ArrowDownUp className="w-3.5 h-3.5 text-[#646472]" />
                  <span>{sortBy === 'recent' ? 'Recent' : 'A–Z'}</span>
                </button>

                {!cleanMode && (
                  <>
                    {/* Import PSD */}
                    <button
                      type="button"
                      disabled={busyImport !== null}
                      onClick={() => psdInputRef.current?.click()}
                      className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap shrink-0 disabled:opacity-50"
                      title="Import layered Adobe Photoshop (.psd) file"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Import PSD</span>
                    </button>

                    {/* Import Open Package (.atelier.zip) */}
                    <button
                      type="button"
                      disabled={busyImport !== null}
                      onClick={() => pkgInputRef.current?.click()}
                      className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap shrink-0 disabled:opacity-50"
                      title="Import open project package (.atelier.zip)"
                    >
                      <FileArchive className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Import Package</span>
                    </button>

                    {/* Auto-Sync Local / Cloud Folder */}
                    {folderSync.supported && (
                      folderSync.connected ? (
                        <div className="flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-xl bg-[#E85D3F]/10 border border-[#E85D3F]/35">
                          <FolderSync className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                          <span className="text-[11.5px] font-medium text-[#141418] max-w-[130px] truncate">
                            {folderSync.folderName}
                          </span>
                          {folderSync.lastSyncedAt && (
                            <span className="text-[10.5px] text-[#52525E] hidden sm:inline whitespace-nowrap">
                              · {formatRelativeTime(folderSync.lastSyncedAt)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void onSyncNowToFolder()}
                            title="Sync active project to folder now"
                            aria-label="Sync now"
                            className="min-w-[30px] min-h-[30px] rounded-lg hover:bg-black/[0.08] text-[#141418] flex items-center justify-center transition"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDisconnectSyncFolder()}
                            title="Disconnect sync folder"
                            aria-label="Disconnect sync folder"
                            className="min-w-[30px] min-h-[30px] rounded-lg hover:bg-black/[0.08] text-[#646472] hover:text-[#141418] flex items-center justify-center transition"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onConnectSyncFolder()}
                          className="min-h-[40px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                          title="Auto-save human-readable project folders to a local or cloud-synced directory"
                        >
                          <FolderSync className="w-3.5 h-3.5 text-[#E85D3F]" />
                          <span>Sync Folder</span>
                        </button>
                      )
                    )}
                  </>
                )}
              </div>

              {busyImport && (
                <div className="max-w-5xl mx-auto mt-2 text-xs text-[#C84023] font-medium">
                  {busyImport}
                </div>
              )}
            </div>
          )}

          {/* Dedicated Centered Canvas Selector Screen OR Artwork/Trash Grid */}
          {showNewPresets && viewTab !== 'trash' ? (
            <div
              className="w-full flex-1 min-h-0 overflow-y-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:py-6 flex flex-col"
              style={{ touchAction: 'pan-y' }}
            >
              <div className="w-full max-w-3xl mx-auto my-auto space-y-3.5 sm:space-y-5">
                <div className="space-y-0.5 sm:space-y-1 text-center sm:text-left">
                  <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-[#141418]">
                    Choose Canvas Size
                  </h2>
                  <p className="text-xs sm:text-sm text-[#646472]">
                    {cleanMode
                      ? 'Pick a canvas size to start drawing.'
                      : 'Select a preset proportion or set custom pixel dimensions to start drawing.'}
                  </p>
                </div>

                {/* Preset Grid — clean 2x2 in Clean Mode, full 2x3/3x2 otherwise */}
                <div
                  className={
                    cleanMode
                      ? 'grid grid-cols-2 gap-2.5 sm:gap-3'
                      : 'grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3'
                  }
                >
                  {(cleanMode ? CANVAS_PRESETS.slice(0, 4) : CANVAS_PRESETS).map((preset) => {
                    const maxSide = Math.max(preset.width, preset.height);
                    const boxW = Math.max(14, Math.round((preset.width / maxSide) * 28));
                    const boxH = Math.max(14, Math.round((preset.height / maxSide) * 28));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setShowNewPresets(false);
                          onCreateArtwork(preset);
                          onClose();
                        }}
                        className="min-h-[76px] sm:min-h-[108px] px-3 py-2.5 sm:p-4 rounded-2xl bg-white hover:bg-[#FFF8F6] border border-black/10 hover:border-[#E85D3F] shadow-sm hover:shadow flex items-center sm:flex-col sm:justify-center sm:text-center gap-2.5 sm:gap-2 text-left transition active:scale-[0.98]"
                      >
                        <div className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center shrink-0">
                          <span
                            className="rounded-[4px] border-[1.5px] border-[#E85D3F] bg-[#F6F7F9] block"
                            style={{ width: `${boxW}px`, height: `${boxH}px` }}
                          />
                        </div>
                        <div className="min-w-0 flex-1 sm:flex-none">
                          <div className="text-xs sm:text-[13px] font-semibold text-[#141418] leading-snug">
                            {preset.label}
                          </div>
                          <div className="text-[10.5px] sm:text-[11px] font-mono tabular-nums text-[#646472] mt-0.5 whitespace-nowrap">
                            {preset.ratio ? `${preset.ratio} · ` : ''}
                            {preset.width}×{preset.height}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!cleanMode && (
                  <>
                    {/* Custom Pixel Dimensions */}
                    <form
                      onSubmit={handleCreateCustom}
                      className="p-3 sm:p-4 rounded-2xl bg-white border border-black/10 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#141418] whitespace-nowrap">
                          Custom Size
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={512}
                            max={4096}
                            step={10}
                            value={customWidth}
                            onChange={(e) => setCustomWidth(e.target.value)}
                            aria-label="Custom canvas width in pixels"
                            className="w-[74px] sm:w-20 h-10 px-2 rounded-xl bg-[#F6F7F9] border border-black/12 focus:border-[#E85D3F] text-xs font-mono tabular-nums text-[#141418] text-center focus:outline-none"
                          />
                          <span className="text-xs text-[#646472] font-medium">×</span>
                          <input
                            type="number"
                            min={512}
                            max={4096}
                            step={10}
                            value={customHeight}
                            onChange={(e) => setCustomHeight(e.target.value)}
                            aria-label="Custom canvas height in pixels"
                            className="w-[74px] sm:w-20 h-10 px-2 rounded-xl bg-[#F6F7F9] border border-black/12 focus:border-[#E85D3F] text-xs font-mono tabular-nums text-[#141418] text-center focus:outline-none"
                          />
                          <span className="text-[11px] font-mono text-[#646472]">px</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomWidth(customHeight);
                              setCustomHeight(customWidth);
                            }}
                            aria-label="Swap width and height"
                            title="Swap width & height"
                            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="min-h-[42px] px-4 rounded-xl bg-[#141418] hover:bg-[#E85D3F] text-xs font-semibold text-white transition whitespace-nowrap shrink-0 flex items-center justify-center"
                      >
                        Create Custom
                      </button>
                    </form>

                    {/* Quick Import Utility Row */}
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={busyImport !== null}
                        onClick={() => psdInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/80 hover:bg-white border border-black/10 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Import PSD</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyImport !== null}
                        onClick={() => pkgInputRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white/80 hover:bg-white border border-black/10 text-xs font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50"
                      >
                        <FileArchive className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Import Package</span>
                      </button>
                      {busyImport && (
                        <span className="text-xs text-[#C84023] font-medium ml-1">{busyImport}</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            /* Artwork Grid OR Recently Deleted Trash Grid */
            <div className="w-full flex-1 min-h-0 overflow-y-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6" style={{ touchAction: 'pan-y' }}>
            {viewTab === 'trash' ? (
              trashedArtworks.length === 0 ? (
                <div className="max-w-md mx-auto py-16 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-white border border-black/10 flex items-center justify-center text-[#646472]">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-[#141418]">
                    Recently Deleted is Empty
                  </div>
                  <p className="text-xs text-[#646472]">
                    Deleted artworks stay here for 30 days so you can safely restore them anytime.
                  </p>
                </div>
              ) : (
                <div className="max-w-5xl mx-auto space-y-3">
                  <p className="text-xs text-[#646472]">
                    Artworks in Recently Deleted are automatically removed after 30 days.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {trashedArtworks.map((art) => {
                      const isConfirmingPurge = confirmDeleteId === art.id;
                      return (
                        <div
                          key={art.id}
                          className="rounded-2xl bg-white border border-black/10 shadow-sm overflow-hidden flex flex-col"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#ECEEF2] overflow-hidden flex items-center justify-center">
                            {art.thumbnailDataUrl ? (
                              <img
                                src={art.thumbnailDataUrl}
                                alt={art.title}
                                className="w-full h-full object-contain bg-[#F6F7F9] opacity-85"
                              />
                            ) : (
                              <div className="text-xs text-[#646472]">
                                {art.width}×{art.height}
                              </div>
                            )}
                            {art.deletedAt && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-white/95 border border-black/12 text-[#141418] text-[10px] font-mono font-semibold shadow-sm">
                                {formatDaysLeft(art.deletedAt)}
                              </span>
                            )}
                          </div>
                          <div className="p-3 space-y-2">
                            <div>
                              <div className="text-xs font-semibold text-[#141418] truncate">
                                {art.title}
                              </div>
                              <div className="text-[10.5px] font-mono tabular-nums text-[#646472] truncate">
                                {art.width}×{art.height} · {art.layerCount}L
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 pt-1 border-t border-black/10">
                              <button
                                type="button"
                                onClick={() => onRestoreArtwork(art.id)}
                                className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#E85D3F]/14 hover:bg-[#E85D3F] border border-[#E85D3F]/50 text-[#C84023] hover:text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Restore</span>
                              </button>
                              {isConfirmingPurge ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    onPermanentlyDeleteArtwork(art.id);
                                  }}
                                  className="min-h-[34px] px-2 rounded-lg bg-red-500 text-white text-[10.5px] font-semibold"
                                >
                                  Purge
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(art.id)}
                                  aria-label={`Delete ${art.title} permanently`}
                                  title="Delete permanently"
                                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-red-500/12 text-[#646472] hover:text-red-600 flex items-center justify-center transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ) : filteredArtworks.length === 0 ? (
              <div className="max-w-md mx-auto py-16 text-center space-y-3">
                <div className="text-sm font-semibold text-[#141418]">
                  {searchQuery
                    ? 'No matching artworks'
                    : viewTab === 'vector'
                    ? 'No vector artworks yet'
                    : 'No saved canvases yet'}
                </div>
                <p className="text-xs text-[#646472]">
                  {searchQuery
                    ? `Nothing matched "${searchQuery}". Try another title or clear your search.`
                    : viewTab === 'vector'
                    ? 'No artworks with Vector Ink layers yet. Add a Vector layer from the Layers panel.'
                    : 'Pick a canvas size to start creating your first artwork.'}
                </p>
                {!searchQuery && viewTab === 'artworks' && (
                  <button
                    type="button"
                    onClick={() => setShowNewPresets(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Canvas</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="max-w-5xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredArtworks.map((art) => {
                  const isCurrent = art.id === activeArtworkId;
                  const isEditing = editingId === art.id;
                  const isConfirmingDelete = confirmDeleteId === art.id;

                  return (
                    <div
                      key={art.id}
                      className={`group rounded-2xl bg-white border shadow-sm overflow-hidden flex flex-col transition ${
                        isCurrent ? 'border-[#E85D3F]' : 'border-black/10 hover:border-black/25'
                      }`}
                    >
                      {/* Thumbnail Preview */}
                      <button
                        type="button"
                        onClick={() => {
                          onOpenArtwork(art.id);
                          onClose();
                        }}
                        className="relative aspect-[4/3] w-full bg-[#ECEEF2] overflow-hidden flex items-center justify-center focus-visible:outline-none"
                      >
                        {art.thumbnailDataUrl ? (
                          <img
                            src={art.thumbnailDataUrl}
                            alt={art.title}
                            className="w-full h-full object-contain bg-[#F6F7F9]"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1 text-[#646472]">
                            <span className="text-xs font-medium">Canvas</span>
                            <span className="text-[10px] font-mono tabular-nums">
                              {art.width}×{art.height}
                            </span>
                          </div>
                        )}

                        {isCurrent && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#E85D3F] text-white text-[10px] font-semibold shadow">
                            Open
                          </span>
                        )}
                      </button>

                      {/* Metadata + Actions */}
                      <div className="p-3 space-y-2">
                        {isEditing ? (
                          <form
                            className="flex items-center gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              onRenameArtwork(art.id, draftTitle);
                              setEditingId(null);
                            }}
                          >
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onFocus={(e) => e.currentTarget.select()}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  skipBlurSaveRef.current = true;
                                  setEditingId(null);
                                }
                              }}
                              onBlur={() => {
                                if (skipBlurSaveRef.current) {
                                  skipBlurSaveRef.current = false;
                                  return;
                                }
                                const trimmed = draftTitle.trim();
                                if (trimmed && trimmed !== art.title) {
                                  onRenameArtwork(art.id, trimmed);
                                }
                                setEditingId(null);
                              }}
                              autoFocus
                              aria-label="Artwork title"
                              className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[#F6F7F9] border border-[#E85D3F] text-xs text-[#141418] focus:outline-none"
                            />
                            <button
                              type="submit"
                              onMouseDown={(e) => e.preventDefault()}
                              aria-label="Save title"
                              className="h-8 w-8 rounded-lg bg-[#E85D3F] text-white flex items-center justify-center shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={() => {
                                skipBlurSaveRef.current = false;
                                setEditingId(art.id);
                                setDraftTitle(art.title);
                              }}
                              title="Tap to rename"
                              aria-label={`Rename ${art.title}`}
                              className="w-full text-left text-xs font-semibold text-[#141418] hover:text-[#E85D3F] truncate rounded transition cursor-text"
                            >
                              {art.title}
                            </button>
                            <div className="text-[10.5px] font-mono tabular-nums text-[#646472] truncate">
                              {cleanMode ? (
                                <>
                                  {art.layerCount}L · {formatRelativeTime(art.updatedAt)}
                                </>
                              ) : (
                                <>
                                  {art.width}×{art.height} · {art.layerCount}L
                                  {art.hasVectorLayers ? ' · Vec' : ''} ·{' '}
                                  {formatRelativeTime(art.updatedAt)}
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-black/10">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(art.id);
                                setDraftTitle(art.title);
                              }}
                              aria-label={`Rename ${art.title}`}
                              title="Rename"
                              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-black/[0.06] text-[#646472] hover:text-[#141418] flex items-center justify-center transition"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateArtwork(art.id)}
                              aria-label={`Duplicate ${art.title}`}
                              title="Duplicate"
                              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-black/[0.06] text-[#646472] hover:text-[#141418] flex items-center justify-center transition"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {activeArtworks.length > 1 && (
                            <>
                              {isConfirmingDelete ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    onDeleteArtwork(art.id);
                                  }}
                                  className="min-h-[34px] px-2 rounded-lg bg-red-500 text-white text-[10.5px] font-semibold"
                                >
                                  Move to Trash
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(art.id)}
                                  aria-label={`Move ${art.title} to Recently Deleted`}
                                  title="Move to Recently Deleted"
                                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-red-500/12 text-[#646472] hover:text-red-600 flex items-center justify-center transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(galleryOverlay, document.body);
  }
  return galleryOverlay;
};
