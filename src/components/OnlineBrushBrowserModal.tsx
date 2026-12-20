import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Globe,
  Layers,
  Link2,
  Loader2,
  Paintbrush,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  BRUSH_FILE_ACCEPT,
  BRUSH_FORMAT_SUMMARY,
  DecodedBrushPack,
} from '../utils/brushFileCodec';
import { BrushWatchStatus } from '../utils/brushWatchFolder';
import {
  BRUSH_SEARCH_CATEGORIES,
  EXTERNAL_BRUSH_SITES,
  KritaBundleItem,
  OnlineBrushCategoryId,
  OnlineBrushItem,
  OnlineBrushSourceId,
  OpenSourceCatalogResponse,
  downloadKritaBundle,
  downloadOnlineBrushItem,
  fetchOpenSourceCatalog,
  importBrushFromRemoteUrl,
  searchOnlineBrushes,
} from '../utils/onlineBrushLibrary';
import {
  STUDIO_BRUSH_PACKS,
  StudioBrushPackSpec,
  StudioBrushSpec,
  buildSingleStudioBrushPack,
  buildStudioBrushPack,
  renderStudioBrushStrokePreview,
} from '../utils/studioBrushPacks';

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
}

type ModalTab = 'direct' | 'search' | 'folder' | 'links';

const StudioStrokePreview: React.FC<{ spec: StudioBrushSpec }> = ({ spec }) => {
  const src = useMemo(() => renderStudioBrushStrokePreview(spec, '#18181F'), [spec]);
  return (
    <div
      data-keep-light=""
      className="h-11 rounded-xl bg-[#FAF9F7] border border-black/10 px-2 flex items-center justify-center overflow-hidden"
    >
      <img
        src={src}
        alt={`${spec.name} stroke preview`}
        className="w-full h-9 object-contain pointer-events-none select-none"
      />
    </div>
  );
};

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
}) => {
  const [tab, setTab] = useState<ModalTab>('direct');
  const [expandedPackId, setExpandedPackId] = useState<string | null>('ibis-lineart-pens');
  const [catalog, setCatalog] = useState<OpenSourceCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [category, setCategory] = useState<OnlineBrushCategoryId>('all');
  const [source, setSource] = useState<OnlineBrushSourceId>('all');
  const [collection, setCollection] = useState<string>('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<OnlineBrushItem[]>([]);
  const [totalItems, setTotalItems] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Load live open-source catalog (Krita bundles, MyPaint collections, GIMP collections) once per open
  useEffect(() => {
    if (!open || catalog) return;
    const ctrl = new AbortController();
    setCatalogLoading(true);
    fetchOpenSourceCatalog(ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setCatalog(res);
      })
      .catch(() => {
        // Silent — instant Studio Packs still work offline
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCatalogLoading(false);
      });
    return () => ctrl.abort();
  }, [open, catalog]);

  const runSearch = useCallback(
    async (
      nextQuery: string,
      nextCat: OnlineBrushCategoryId,
      nextSource: OnlineBrushSourceId,
      nextCollection: string,
      nextPage: number
    ) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await searchOnlineBrushes(
          {
            query: nextQuery,
            category: nextCat,
            source: nextSource,
            collection: nextCollection || undefined,
            page: nextPage,
          },
          ctrl.signal
        );
        if (ctrl.signal.aborted) return;
        setItems(res.items);
        setTotalItems(res.total);
        setBrokenIds(new Set());
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to search brushes');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open || tab !== 'search') return;
    void runSearch(submittedQuery, category, source, collection, page);
    return () => {
      abortRef.current?.abort();
    };
  }, [open, tab, submittedQuery, category, source, collection, page, runSearch]);

  const markAdded = (id: string) => {
    setAddedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleAddStudioPack = (pack: StudioBrushPackSpec) => {
    const decoded = buildStudioBrushPack(pack);
    onImportDecodedPack(decoded);
    markAdded(`pack:${pack.id}`);
    pack.brushes.forEach((b) => markAdded(`brush:${b.id}`));
  };

  const handleAddSingleStudioBrush = (pack: StudioBrushPackSpec, spec: StudioBrushSpec) => {
    const decoded = buildSingleStudioBrushPack(pack, spec);
    onImportDecodedPack(decoded);
    markAdded(`brush:${spec.id}`);
  };

  const handleDownloadKritaBundle = async (bundle: KritaBundleItem) => {
    if (addingId) return;
    setAddingId(bundle.id);
    try {
      const decoded = await downloadKritaBundle(bundle);
      onImportDecodedPack(decoded);
      markAdded(bundle.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not download brush bundle');
    } finally {
      setAddingId(null);
    }
  };

  const handleAddOnlineBrush = async (item: OnlineBrushItem) => {
    if (addingId) return;
    setAddingId(item.id);
    try {
      const pack = await downloadOnlineBrushItem(item);
      onImportDecodedPack(pack);
      markAdded(item.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add this brush');
    } finally {
      setAddingId(null);
    }
  };

  const handleOpenCollection = (nextSource: 'mypaint' | 'gimp', colId: string) => {
    setSource(nextSource);
    setCollection(colId);
    setCategory('all');
    setQuery('');
    setSubmittedQuery('');
    setPage(1);
    setTab('search');
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || fetchingUrl) return;
    setFetchingUrl(true);
    try {
      const pack = await importBrushFromRemoteUrl(trimmed);
      onImportDecodedPack(pack);
      setUrlInput('');
      setUrlOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not import brush URL');
    } finally {
      setFetchingUrl(false);
    }
  };

  const activeCollectionChips =
    source === 'mypaint'
      ? catalog?.mypaintCollections ?? []
      : source === 'gimp'
      ? catalog?.gimpCollections ?? []
      : [];

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end justify-center sm:items-center p-0 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('bottom')}
        role="dialog"
        aria-modal="true"
        aria-label="Get Brushes"
        className="w-full max-w-3xl h-[min(88dvh,780px)] rounded-t-3xl sm:rounded-2xl bg-white border border-black/12 shadow-2xl flex flex-col overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={BRUSH_FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void onImportFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onScanFallbackFolderFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-black/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-5 h-5 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-[#141418] truncate">
                Get Brushes
              </h2>
              <p className="text-[10.5px] text-[#646472] truncate">
                Browse, preview &amp; add brushes directly inside Atelier Touch
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Upload className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span className="hidden sm:inline">Import File</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close brush browser"
              className="w-9 h-9 rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-4 pt-2.5 pb-2 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#F6F7F9]">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10 w-full sm:w-auto">
            {(
              [
                { id: 'direct' as const, label: 'Direct Packs' },
                { id: 'search' as const, label: 'Search' },
                { id: 'folder' as const, label: 'Watch Folder' },
                { id: 'links' as const, label: 'More Sites' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold transition whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setUrlOpen((v) => !v)}
            className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap ${
              urlOpen
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#E85D3F]" />
            <span>From URL</span>
          </button>
        </div>

        {/* Direct Brush URL Importer */}
        {urlOpen && (
          <form
            onSubmit={handleImportUrl}
            className="px-4 py-2.5 border-b border-black/10 bg-[#F6F7F9] flex items-center gap-2 shrink-0"
          >
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste direct https:// link (.abr, .brushset, .skbrushes, .bundle, .gbr, .myb, .zip, .png)..."
              className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-black/12 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
            />
            <button
              type="submit"
              disabled={fetchingUrl || !urlInput.trim()}
              className="h-10 px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
            >
              {fetchingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add</span>
            </button>
          </form>
        )}

        {/* TAB 1: Direct In-App Packs (Zero leaving the app!) */}
        {tab === 'direct' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5" style={{ touchAction: 'pan-y' }}>
            {/* Instant Studio Packs */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                    Instant Studio Pen &amp; Brush Packs
                  </h3>
                </div>
                <span className="text-[10.5px] font-medium text-[#646472]">
                  30 brushes · One-tap add
                </span>
              </div>

              <div className="space-y-2.5">
                {STUDIO_BRUSH_PACKS.map((pack) => {
                  const isExpanded = expandedPackId === pack.id;
                  const packAdded = addedIds.has(`pack:${pack.id}`);
                  return (
                    <div
                      key={pack.id}
                      className="rounded-2xl bg-[#F6F7F9] border border-black/10 overflow-hidden"
                    >
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedPackId(isExpanded ? null : pack.id)}
                          className="flex-1 min-w-0 text-left flex items-start gap-2.5"
                        >
                          <div className="w-9 h-9 rounded-xl bg-white border border-black/10 flex items-center justify-center shrink-0">
                            <Paintbrush className="w-4 h-4 text-[#E85D3F]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-[13px] font-semibold text-[#141418]">
                                {pack.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-white border border-black/10 text-[9.5px] font-mono font-semibold text-[#E85D3F]">
                                {pack.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#646472] leading-snug mt-0.5">
                              {pack.description}
                            </p>
                          </div>
                          <span className="text-[#646472] mt-1 shrink-0">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddStudioPack(pack)}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition active:scale-95 ${
                            packAdded
                              ? 'bg-emerald-600/15 border border-emerald-600/40 text-emerald-700'
                              : 'bg-[#E85D3F] hover:bg-[#d85033] text-white'
                          }`}
                        >
                          {packAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{packAdded ? 'Added' : 'Add Pack'}</span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="px-3.5 pb-3.5 pt-1 border-t border-black/8 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {pack.brushes.map((b) => {
                            const bAdded = addedIds.has(`brush:${b.id}`);
                            return (
                              <div
                                key={b.id}
                                className="rounded-xl bg-white border border-black/10 p-2 flex flex-col gap-1.5"
                              >
                                <StudioStrokePreview spec={b} />
                                <div className="min-w-0">
                                  <div className="text-[11.5px] font-semibold text-[#141418] truncate">
                                    {b.name}
                                  </div>
                                  <div className="text-[10px] text-[#646472] truncate">
                                    {b.subtitle}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleAddSingleStudioBrush(pack, b)}
                                  className={`w-full min-h-[32px] px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition active:scale-95 ${
                                    bAdded
                                      ? 'bg-emerald-600/15 border border-emerald-600/40 text-emerald-700'
                                      : 'bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418]'
                                  }`}
                                >
                                  {bAdded ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Plus className="w-3 h-3 text-[#E85D3F]" />
                                  )}
                                  <span>{bAdded ? 'Added' : 'Add Brush'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Open-Source Live Libraries (MyPaint + GIMP) */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                    Open-Source In-App Libraries
                  </h3>
                </div>
                {catalogLoading && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#646472]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Loading…
                  </span>
                )}
              </div>

              {catalog && catalog.mypaintCollections.length > 0 && (
                <div className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#141418]">
                        MyPaint Artist Brushes ({catalog.mypaintTotal} .myb)
                      </div>
                      <div className="text-[10.5px] text-[#646472]">
                        Tap any artist pack to browse &amp; add brushes with real stroke previews
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenCollection('mypaint', '')}
                      className="h-8 px-2.5 rounded-lg bg-white hover:bg-black/[0.06] border border-black/10 text-[11px] font-semibold text-[#E85D3F] shrink-0"
                    >
                      Browse All
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {catalog.mypaintCollections.map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => handleOpenCollection('mypaint', col.id)}
                        className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#E85D3F] hover:text-white border border-black/10 text-[11px] font-medium text-[#141418] transition flex items-center gap-1.5"
                      >
                        <span>{col.label}</span>
                        <span className="text-[10px] font-mono opacity-65">{col.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {catalog && catalog.gimpCollections.length > 0 && (
                <div className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#141418]">
                        Official GIMP Brushes ({catalog.gimpTotal} .gbr/.gih/.vbr)
                      </div>
                      <div className="text-[10.5px] text-[#646472]">
                        Classic sketching, splatter, charcoal &amp; texture tips added right in-app
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenCollection('gimp', '')}
                      className="h-8 px-2.5 rounded-lg bg-white hover:bg-black/[0.06] border border-black/10 text-[11px] font-semibold text-[#E85D3F] shrink-0"
                    >
                      Browse All
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {catalog.gimpCollections.map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => handleOpenCollection('gimp', col.id)}
                        className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#E85D3F] hover:text-white border border-black/10 text-[11px] font-medium text-[#141418] transition flex items-center gap-1.5"
                      >
                        <span>{col.label}</span>
                        <span className="text-[10px] font-mono opacity-65">{col.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Official Krita .bundle direct downloads */}
              {catalog && catalog.kritaBundles.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {catalog.kritaBundles.map((bundle) => {
                    const isAdding = addingId === bundle.id;
                    const isAdded = addedIds.has(bundle.id);
                    return (
                      <div
                        key={bundle.id}
                        className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-3 flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md bg-white border border-black/10 text-[9.5px] font-mono font-semibold text-[#E85D3F]">
                              {bundle.formatLabel}
                            </span>
                            <span className="text-[10px] font-mono text-[#646472]">
                              {bundle.sizeLabel}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-[#141418] leading-snug">
                            {bundle.name}
                          </div>
                          <div className="text-[10.5px] text-[#646472] leading-snug">
                            {bundle.description}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={() => void handleDownloadKritaBundle(bundle)}
                          className={`w-full min-h-[34px] px-2.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-95 ${
                            isAdded
                              ? 'bg-emerald-600/15 border border-emerald-600/40 text-emerald-700'
                              : 'bg-[#E85D3F] hover:bg-[#d85033] text-white'
                          }`}
                        >
                          {isAdding ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isAdded ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>{isAdding ? 'Downloading…' : isAdded ? 'Installed' : 'Install Pack'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: Live Unified Search (MyPaint + GIMP + Openverse + Wikimedia) */}
        {tab === 'search' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 py-2.5 space-y-2 border-b border-black/10 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  setSubmittedQuery(query.trim());
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#787886] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search ink, pencil, watercolor, charcoal, leaf, grunge..."
                    className="w-full h-10 pl-8.5 pr-3 rounded-xl bg-[#F3F4F6] border border-black/10 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
                  />
                </div>
                <select
                  aria-label="Filter brush source"
                  value={source}
                  onChange={(e) => {
                    setPage(1);
                    setCollection('');
                    setSource(e.target.value as OnlineBrushSourceId);
                  }}
                  className="h-10 px-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 text-xs text-[#141418] focus:outline-none"
                >
                  <option value="all">All Sources</option>
                  <option value="mypaint">MyPaint (.myb)</option>
                  <option value="gimp">GIMP (.gbr/.vbr)</option>
                  <option value="openverse">Openverse</option>
                  <option value="commons">Wikimedia</option>
                </select>
                <button
                  type="submit"
                  className="h-10 px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold shrink-0 transition"
                >
                  Search
                </button>
              </form>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {activeCollectionChips.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCollection('');
                        setPage(1);
                      }}
                      className={`h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition ${
                        !collection
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                          : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      All {source === 'mypaint' ? 'MyPaint' : 'GIMP'}
                    </button>
                    {activeCollectionChips.map((col) => {
                      const active = collection === col.id;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            setCollection(col.id);
                            setPage(1);
                          }}
                          className={`h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition ${
                            active
                              ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                              : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          {col.label} ({col.count})
                        </button>
                      );
                    })}
                  </>
                ) : (
                  BRUSH_SEARCH_CATEGORIES.map((c) => {
                    const active = category === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setPage(1);
                          setCategory(c.id);
                        }}
                        className={`h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition ${
                          active
                            ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                            : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4" style={{ touchAction: 'pan-y' }}>
              {loading ? (
                <div className="py-16 flex flex-col items-center gap-2 text-[#646472]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#E85D3F]" />
                  <span className="text-xs font-medium">Loading brushes directly in-app…</span>
                </div>
              ) : errorMsg ? (
                <div className="py-12 text-center space-y-2.5 max-w-sm mx-auto">
                  <p className="text-xs text-[#C84023] font-medium">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => void runSearch(submittedQuery, category, source, collection, page)}
                    className="h-9 px-3.5 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-xs font-semibold text-[#141418] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#141418]">No brushes found</p>
                  <p className="text-xs text-[#646472]">
                    Try another keyword or switch to Direct Packs for instant studio pens.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {items
                      .filter((it) => !it.thumbUrl || !brokenIds.has(it.id))
                      .map((item) => {
                        const isAdding = addingId === item.id;
                        const isAdded = addedIds.has(item.id);
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl bg-[#F6F7F9] border border-black/10 overflow-hidden flex flex-col"
                          >
                            <div
                              data-keep-light=""
                              className="relative aspect-square studio-checkerboard-sm overflow-hidden flex items-center justify-center"
                            >
                              {item.thumbUrl ? (
                                <img
                                  src={item.thumbUrl}
                                  alt={item.title}
                                  loading="lazy"
                                  onError={() =>
                                    setBrokenIds((prev) => {
                                      const next = new Set(prev);
                                      next.add(item.id);
                                      return next;
                                    })
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full bg-[#F3F4F6] flex flex-col items-center justify-center gap-1.5 px-2 text-center">
                                  <Paintbrush className="w-7 h-7 text-[#E85D3F]" />
                                  <span className="text-[10px] font-mono font-semibold text-[#52525E]">
                                    .{item.formatLabel.toLowerCase()} preset
                                  </span>
                                </div>
                              )}
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[9.5px] font-mono font-semibold">
                                {item.formatLabel}
                              </span>
                            </div>

                            <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11.5px] font-semibold text-[#141418] truncate">
                                  {item.title}
                                </div>
                                <div className="text-[10px] text-[#646472] truncate">
                                  {item.sourceLabel} · {item.credit}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={isAdding}
                                onClick={() => void handleAddOnlineBrush(item)}
                                className={`w-full min-h-[34px] px-2.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition active:scale-95 ${
                                  isAdded
                                    ? 'bg-emerald-600/15 border border-emerald-600/40 text-emerald-700'
                                    : 'bg-[#E85D3F] hover:bg-[#d85033] text-white'
                                }`}
                              >
                                {isAdding ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isAdded ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>{isAdding ? 'Adding…' : isAdded ? 'Added' : 'Add'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {/* Pagination */}
                  <div className="flex items-center justify-center gap-2 pt-4">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-9 px-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-xs font-medium text-[#141418] disabled:opacity-35"
                    >
                      Previous
                    </button>
                    <span className="text-xs font-mono tabular-nums text-[#646472] px-2">
                      Page {page}
                      {totalItems !== undefined ? ` · ${totalItems} found` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={totalItems !== undefined && page * 24 >= totalItems}
                      onClick={() => setPage((p) => Math.min(10, p + 1))}
                      className="h-9 px-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-xs font-medium text-[#141418] disabled:opacity-35"
                    >
                      Next
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Downloaded Brushes Folder Watcher */}
        {tab === 'folder' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4" style={{ touchAction: 'pan-y' }}>
            <div className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center shrink-0">
                  <FolderSearch className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-sm font-semibold text-[#141418]">
                    Downloaded Brushes Folder
                  </div>
                  <p className="text-xs text-[#646472] leading-relaxed">
                    {watchStatus.nativeAuto
                      ? 'Drop downloaded brush files into Documents/AtelierTouch/Brushes and Atelier Touch will prompt you to add them automatically.'
                      : 'Connect the folder where you save downloaded brushes. Whenever you return to Atelier Touch, new brushes are detected and offered to add to your toolbox.'}
                  </p>
                </div>
              </div>

              {watchStatus.connected && (
                <div className="rounded-xl bg-white border border-black/10 px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FolderOpen className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span className="text-xs font-semibold text-[#141418] truncate">
                      {watchStatus.folderName || 'Downloaded Brushes'}
                    </span>
                  </div>
                  {watchStatus.needsPermission ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 text-[10.5px] font-semibold shrink-0">
                      Grant Access
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-600/15 text-emerald-700 text-[10.5px] font-semibold shrink-0">
                      Watching
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {watchStatus.supported ? (
                  <>
                    {!watchStatus.connected ? (
                      <button
                        type="button"
                        onClick={() => void onConnectWatchFolder()}
                        className="min-h-[42px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>Connect Folder</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void onScanWatchFolder(true)}
                          className="min-h-[42px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{watchStatus.needsPermission ? 'Allow & Scan' : 'Scan Now'}</span>
                        </button>
                        {!watchStatus.nativeAuto && (
                          <>
                            <button
                              type="button"
                              onClick={() => void onConnectWatchFolder()}
                              className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-black/[0.05] border border-black/10 text-[#141418] text-xs font-medium transition"
                            >
                              Change Folder
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDisconnectWatchFolder()}
                              className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-black/[0.05] border border-black/10 text-[#646472] hover:text-[#141418] text-xs font-medium transition"
                            >
                              Disconnect
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <FolderSearch className="w-4 h-4" />
                    <span>Scan a Folder</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-black/[0.05] border border-black/10 text-[#141418] text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <Upload className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Pick Brush Files</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                All Supported Brush Types
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {[
                  '.ABR (Photoshop)',
                  '.BRUSH / .BRUSHSET (Procreate)',
                  '.SKBRUSHES (Sketchbook)',
                  '.BUNDLE / .KPP (Krita)',
                  '.GBR / .GIH / .VBR (GIMP)',
                  '.MYB (MyPaint)',
                  '.SUT (Clip Studio)',
                  '.JSON (Atelier)',
                  '.ZIP Packs',
                  '.PNG / .JPG / .WEBP / .SVG',
                ].map((label) => (
                  <span
                    key={label}
                    className="px-2 py-1 rounded-lg bg-white border border-black/10 text-[10.5px] font-mono text-[#141418]"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: Optional External Sites Directory */}
        {tab === 'links' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4" style={{ touchAction: 'pan-y' }}>
            <div className="rounded-2xl bg-[#F6F7F9] border border-black/10 px-3.5 py-2.5 text-[11.5px] text-[#52525E] leading-relaxed">
              Optional external creator sites — if you download any pack from these pages into your{' '}
              <span className="font-semibold text-[#141418]">Downloaded Brushes</span> folder,
              Atelier Touch detects it automatically and prompts you to add it.
            </div>

            {(
              [
                { id: 'ibispaint', label: 'ibisPaint X · Free Pens & QR Codes' },
                { id: 'procreate', label: 'Procreate · Free .brushset & .brush' },
                { id: 'photoshop-csp', label: 'Photoshop & Clip Studio · Free Packs' },
                { id: 'universal', label: 'Open-Source & Multi-Format Packs' },
              ] as const
            ).map((section) => {
              const sectionSites = EXTERNAL_BRUSH_SITES.filter((s) => s.group === section.id);
              if (sectionSites.length === 0) return null;
              return (
                <div key={section.id} className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472] px-0.5">
                    {section.label}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {sectionSites.map((site) => (
                      <a
                        key={site.id}
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-start justify-between gap-3 transition"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-semibold text-[#141418]">{site.name}</div>
                          <div className="text-[10.5px] font-mono text-[#E85D3F]">{site.formats}</div>
                          <div className="text-[11px] text-[#646472] leading-snug">{site.desc}</div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#646472] shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="pt-1 text-[10.5px] text-[#646472] font-mono leading-relaxed">
              Supported formats: {BRUSH_FORMAT_SUMMARY}
            </div>
          </div>
        )}
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
