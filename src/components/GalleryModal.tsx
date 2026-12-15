import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownUp,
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
  const [showNewPresets, setShowNewPresets] = useState(false);
  const [customWidth, setCustomWidth] = useState('2400');
  const [customHeight, setCustomHeight] = useState('3200');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [busyImport, setBusyImport] = useState<string | null>(null);

  const psdInputRef = useRef<HTMLInputElement | null>(null);
  const pkgInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0, transition: PANEL_ENTER_TRANSITION }}
          exit={{ opacity: 0, y: 12, pointerEvents: 'none', transition: PANEL_EXIT_TRANSITION }}
          className="fixed inset-0 z-50 bg-[#121215]/95 backdrop-blur-xl flex flex-col"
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
          <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3.5 border-b border-white/10 pt-[calc(0.875rem+env(safe-area-inset-top))]">
            <div className="flex items-center gap-2.5">
              <FolderOpen className="w-5 h-5 text-[#E85D3F]" />
              <h1 className="text-lg font-bold tracking-tight text-[#F4F4F6]">Gallery</h1>

              <div className="flex items-center p-0.5 rounded-xl bg-white/[0.06] border border-white/10 ml-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewTab('artworks');
                    setConfirmEmptyTrash(false);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    viewTab === 'artworks'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
                  }`}
                >
                  All ({activeArtworks.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewTab('vector');
                    setConfirmEmptyTrash(false);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    viewTab === 'vector'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
                  }`}
                >
                  Vector ({vectorArtworks.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewTab('trash');
                    setShowNewPresets(false);
                    setConfirmDeleteId(null);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap ${
                    viewTab === 'trash'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#A8A8B6] hover:text-[#F4F4F6]'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Trash{trashedArtworks.length > 0 ? ` (${trashedArtworks.length})` : ''}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {viewTab !== 'trash' ? (
                <button
                  type="button"
                  onClick={() => setShowNewPresets((v) => !v)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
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
                    className="min-h-[42px] px-3.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition active:scale-95 whitespace-nowrap"
                  >
                    Confirm Empty Trash
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(true)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-red-500/20 border border-white/10 text-red-300 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Empty Trash</span>
                  </button>
                ))
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Return to canvas"
                className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium flex items-center justify-center gap-1 transition"
              >
                <X className="w-4 h-4" />
                <span className="hidden sm:inline">Canvas</span>
              </button>
            </div>
          </header>

          {/* Phase 3: Search, PSD/Package Interop & Local/Cloud Folder Auto-Sync Bar */}
          {viewTab !== 'trash' && (
            <div className="px-4 sm:px-6 py-2.5 bg-[#18181D] border-b border-white/8">
              <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-2">
                {/* Search input */}
                <div className="flex-1 min-w-[190px] flex items-center gap-2 h-10 px-3 rounded-xl bg-[#121215] border border-white/10 focus-within:border-[#E85D3F]/70 transition">
                  <Search className="w-4 h-4 text-[#8E8E9E] shrink-0" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search artworks, sizes, or vector…"
                    aria-label="Search gallery artworks"
                    className="flex-1 min-w-0 bg-transparent text-xs text-[#F4F4F6] placeholder:text-[#767686] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="text-[#8E8E9E] hover:text-[#F4F4F6]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Sort toggle */}
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'recent' ? 'name' : 'recent'))}
                  className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#D6D6E0] flex items-center gap-1.5 transition whitespace-nowrap"
                >
                  <ArrowDownUp className="w-3.5 h-3.5 text-[#9898A6]" />
                  <span>{sortBy === 'recent' ? 'Recent' : 'A–Z'}</span>
                </button>

                {/* Import PSD */}
                <button
                  type="button"
                  disabled={busyImport !== null}
                  onClick={() => psdInputRef.current?.click()}
                  className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50"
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
                  className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50"
                  title="Import open project package (.atelier.zip)"
                >
                  <FileArchive className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Import Package</span>
                </button>

                {/* Auto-Sync Local / Cloud Folder */}
                {folderSync.supported && (
                  folderSync.connected ? (
                    <div className="flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-xl bg-[#E85D3F]/12 border border-[#E85D3F]/35">
                      <FolderSync className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                      <span className="text-[11.5px] font-medium text-[#F4F4F6] max-w-[130px] truncate">
                        {folderSync.folderName}
                      </span>
                      {folderSync.lastSyncedAt && (
                        <span className="text-[10.5px] text-[#B8B8C6] hidden sm:inline whitespace-nowrap">
                          · {formatRelativeTime(folderSync.lastSyncedAt)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void onSyncNowToFolder()}
                        title="Sync active project to folder now"
                        aria-label="Sync now"
                        className="min-w-[30px] min-h-[30px] rounded-lg hover:bg-white/10 text-[#F4F4F6] flex items-center justify-center transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDisconnectSyncFolder()}
                        title="Disconnect sync folder"
                        aria-label="Disconnect sync folder"
                        className="min-w-[30px] min-h-[30px] rounded-lg hover:bg-white/10 text-[#A8A8B6] hover:text-[#F4F4F6] flex items-center justify-center transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onConnectSyncFolder()}
                      className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap"
                      title="Auto-save human-readable project folders to a local or cloud-synced directory"
                    >
                      <FolderSync className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Sync Folder</span>
                    </button>
                  )
                )}
              </div>

              {busyImport && (
                <div className="max-w-5xl mx-auto mt-2 text-xs text-[#E85D3F] font-medium">
                  {busyImport}
                </div>
              )}
            </div>
          )}

          {/* Expandable New Canvas Presets & Custom Size Strip */}
          {showNewPresets && (
            <div className="px-4 sm:px-6 py-4 bg-[#1C1C21] border-b border-white/10">
              <div className="max-w-5xl mx-auto space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#F4F4F6]">Choose Canvas Size</div>
                  <span className="text-[11px] text-[#9898A6]">
                    Portrait, Square, Widescreen &amp; Phone
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {CANVAS_PRESETS.map((preset) => {
                    const maxSide = Math.max(preset.width, preset.height);
                    const boxW = Math.max(14, Math.round((preset.width / maxSide) * 26));
                    const boxH = Math.max(14, Math.round((preset.height / maxSide) * 26));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setShowNewPresets(false);
                          onCreateArtwork(preset);
                          onClose();
                        }}
                        className="min-h-[68px] px-3 py-2.5 rounded-xl bg-[#121215] hover:bg-white/[0.08] border border-white/10 hover:border-[#E85D3F]/60 flex items-center gap-2.5 text-left transition active:scale-[0.98]"
                      >
                        <div className="w-8 h-8 flex items-center justify-center shrink-0">
                          <span
                            className="rounded-[4px] border border-[#E85D3F]/80 bg-white/[0.06] block"
                            style={{ width: `${boxW}px`, height: `${boxH}px` }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                            {preset.label}
                          </div>
                          <div className="text-[10.5px] font-mono tabular-nums text-[#9898A6] truncate">
                            {preset.ratio ? `${preset.ratio} · ` : ''}
                            {preset.width}×{preset.height}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Pixel Dimensions */}
                <form
                  onSubmit={handleCreateCustom}
                  className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/8"
                >
                  <span className="text-xs font-medium text-[#C6C6D2] whitespace-nowrap">
                    Custom size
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
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#121215] border border-white/12 focus:border-[#E85D3F] text-xs font-mono tabular-nums text-[#F4F4F6] focus:outline-none"
                    />
                    <span className="text-xs text-[#9898A6]">×</span>
                    <input
                      type="number"
                      min={512}
                      max={4096}
                      step={10}
                      value={customHeight}
                      onChange={(e) => setCustomHeight(e.target.value)}
                      aria-label="Custom canvas height in pixels"
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#121215] border border-white/12 focus:border-[#E85D3F] text-xs font-mono tabular-nums text-[#F4F4F6] focus:outline-none"
                    />
                    <span className="text-[11px] font-mono text-[#9898A6]">px</span>
                  </div>
                  <button
                    type="submit"
                    className="min-h-[36px] px-3.5 rounded-lg bg-white/[0.08] hover:bg-[#E85D3F] text-xs font-semibold text-[#F4F4F6] hover:text-white transition whitespace-nowrap"
                  >
                    Create Custom
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Artwork Grid OR Recently Deleted Trash Grid */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6" style={{ touchAction: 'pan-y' }}>
            {viewTab === 'trash' ? (
              trashedArtworks.length === 0 ? (
                <div className="max-w-md mx-auto py-16 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-[#8E8E9E]">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-[#F4F4F6]">
                    Recently Deleted is Empty
                  </div>
                  <p className="text-xs text-[#9898A6]">
                    Deleted artworks stay here for 30 days so you can safely restore them anytime.
                  </p>
                </div>
              ) : (
                <div className="max-w-5xl mx-auto space-y-3">
                  <p className="text-xs text-[#9898A6]">
                    Artworks in Recently Deleted are automatically removed after 30 days.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {trashedArtworks.map((art) => {
                      const isConfirmingPurge = confirmDeleteId === art.id;
                      return (
                        <div
                          key={art.id}
                          className="rounded-2xl bg-[#1C1C21] border border-white/10 overflow-hidden flex flex-col"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#121215] overflow-hidden flex items-center justify-center">
                            {art.thumbnailDataUrl ? (
                              <img
                                src={art.thumbnailDataUrl}
                                alt={art.title}
                                className="w-full h-full object-contain bg-[#16161B] opacity-80"
                              />
                            ) : (
                              <div className="text-xs text-[#70707E]">
                                {art.width}×{art.height}
                              </div>
                            )}
                            {art.deletedAt && (
                              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#121215]/90 border border-white/15 text-[#F4F4F6] text-[10px] font-mono font-semibold">
                                {formatDaysLeft(art.deletedAt)}
                              </span>
                            )}
                          </div>
                          <div className="p-3 space-y-2">
                            <div>
                              <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                                {art.title}
                              </div>
                              <div className="text-[10.5px] font-mono tabular-nums text-[#9898A6] truncate">
                                {art.width}×{art.height} · {art.layerCount}L
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 pt-1 border-t border-white/8">
                              <button
                                type="button"
                                onClick={() => onRestoreArtwork(art.id)}
                                className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#E85D3F]/18 hover:bg-[#E85D3F] border border-[#E85D3F]/50 text-[#F4F4F6] hover:text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition"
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
                                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-red-500/20 text-[#9898A6] hover:text-red-400 flex items-center justify-center transition"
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
              <div className="max-w-md mx-auto py-16 text-center space-y-2">
                <div className="text-sm font-semibold text-[#F4F4F6]">No matching artworks</div>
                <p className="text-xs text-[#9898A6]">
                  {searchQuery
                    ? `Nothing matched "${searchQuery}". Try another title or clear your search.`
                    : 'No artworks with Vector Ink layers yet. Add a Vector layer from the Layers panel.'}
                </p>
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
                      className={`group rounded-2xl bg-[#1C1C21] border overflow-hidden flex flex-col transition ${
                        isCurrent ? 'border-[#E85D3F]' : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      {/* Thumbnail Preview */}
                      <button
                        type="button"
                        onClick={() => {
                          onOpenArtwork(art.id);
                          onClose();
                        }}
                        className="relative aspect-[4/3] w-full bg-[#121215] overflow-hidden flex items-center justify-center focus-visible:outline-none"
                      >
                        {art.thumbnailDataUrl ? (
                          <img
                            src={art.thumbnailDataUrl}
                            alt={art.title}
                            className="w-full h-full object-contain bg-[#16161B]"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1 text-[#70707E]">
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
                              autoFocus
                              className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[#121215] border border-[#E85D3F] text-xs text-[#F4F4F6] focus:outline-none"
                            />
                            <button
                              type="submit"
                              aria-label="Save title"
                              className="h-8 w-8 rounded-lg bg-[#E85D3F] text-white flex items-center justify-center shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div>
                            <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                              {art.title}
                            </div>
                            <div className="text-[10.5px] font-mono tabular-nums text-[#9898A6] truncate">
                              {art.width}×{art.height} · {art.layerCount}L
                              {art.hasVectorLayers ? ' · Vec' : ''} ·{' '}
                              {formatRelativeTime(art.updatedAt)}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/8">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(art.id);
                                setDraftTitle(art.title);
                              }}
                              aria-label={`Rename ${art.title}`}
                              title="Rename"
                              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/10 text-[#9898A6] hover:text-[#F4F4F6] flex items-center justify-center transition"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateArtwork(art.id)}
                              aria-label={`Duplicate ${art.title}`}
                              title="Duplicate"
                              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-white/10 text-[#9898A6] hover:text-[#F4F4F6] flex items-center justify-center transition"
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
                                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-red-500/20 text-[#9898A6] hover:text-red-400 flex items-center justify-center transition"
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
        </motion.div>
      )}
    </AnimatePresence>
  );
};
