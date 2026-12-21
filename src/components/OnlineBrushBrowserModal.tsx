import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Globe,
  Layers,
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
  BRUSH_FILE_ACCEPT,
  BRUSH_FORMAT_SUMMARY,
  DecodedBrushPack,
} from '../utils/brushFileCodec';
import { BrushWatchStatus } from '../utils/brushWatchFolder';
import {
  ORIGINAL_BRUSH_CATEGORIES,
  ORIGINAL_BRUSH_PRESETS,
  OriginalBrushCategoryId,
  OriginalBrushSpec,
  buildOriginalCategoryPack,
  buildSingleOriginalBrushPack,
  renderOriginalBrushPreview,
} from '../utils/originalBrushLibrary';
import { TOOL_FAMILY_LABELS, ToolFamilyId, resolveFamilyForTool } from './AccordionToolGlyphs';
import { BrushFamilyAssignPopup } from './BrushFamilyAssignPopup';
import {
  getBrushFamilyOverride,
  loadAutoAssignNewBrushes,
  loadBrushFamilyOverrides,
  saveAutoAssignNewBrushes,
  saveBrushFamilyOverride,
  saveBrushFamilyOverrides,
} from '../utils/brushFamilyAssignments';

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

const BrushStrokePreview: React.FC<{ spec: OriginalBrushSpec }> = ({ spec }) => {
  const src = useMemo(() => renderOriginalBrushPreview(spec, '#18181F'), [spec]);
  return (
    <div
      data-keep-light=""
      className="h-11 rounded-xl bg-[#FAF9F7] border border-black/10 px-2 flex items-center justify-center overflow-hidden"
    >
      <img
        src={src}
        alt={`${spec.name} stroke preview`}
        className="w-full h-9 object-contain pointer-events-none select-none"
        loading="lazy"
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
  initialTab = 'library',
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<OriginalBrushCategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [familyOverrides, setFamilyOverrides] = useState<Record<string, ToolFamilyId>>(() =>
    loadBrushFamilyOverrides()
  );
  const [autoAssign, setAutoAssign] = useState<boolean>(() => loadAutoAssignNewBrushes());
  const [assignTarget, setAssignTarget] = useState<{
    id: string;
    name: string;
    baseTool: OriginalBrushSpec['baseTool'];
    currentFamily: ToolFamilyId;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  useEffect(() => {
    if (!open) {
      clearPressTimer();
      setAssignTarget(null);
      return;
    }
    setTab(initialTab);
    setFamilyOverrides(loadBrushFamilyOverrides());
    setAutoAssign(loadAutoAssignNewBrushes());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearPressTimer();
    };
  }, [open, initialTab, onClose]);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ORIGINAL_BRUSH_PRESETS.filter((spec) => {
      if (selectedCategory !== 'all' && spec.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        spec.name.toLowerCase().includes(q) ||
        spec.subtitle.toLowerCase().includes(q) ||
        spec.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, query]);

  const applyAutoAssignForSpecs = (specs: OriginalBrushSpec[]) => {
    if (!autoAssign || specs.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const spec of specs) {
      if (getBrushFamilyOverride(familyOverrides, spec.id)) continue;
      entries[spec.id] = resolveFamilyForTool(spec.baseTool, spec.name, false);
    }
    if (Object.keys(entries).length > 0) {
      setFamilyOverrides(saveBrushFamilyOverrides(entries));
    }
  };

  const handleToggleAutoAssign = () => {
    setAutoAssign((prev) => {
      const next = !prev;
      saveAutoAssignNewBrushes(next);
      onNotify(next ? 'Auto-assign enabled for new brushes' : 'Auto-assign turned off');
      return next;
    });
  };

  const handleAddSingle = (spec: OriginalBrushSpec) => {
    applyAutoAssignForSpecs([spec]);
    const pack = buildSingleOriginalBrushPack(spec);
    onImportDecodedPack(pack);
    setAddedIds((prev) => new Set(prev).add(spec.id));
    onNotify(
      autoAssign
        ? `Added "${spec.name}" to ${TOOL_FAMILY_LABELS[getBrushFamilyOverride(familyOverrides, spec.id) ?? resolveFamilyForTool(spec.baseTool, spec.name, false)]}`
        : `Added "${spec.name}" to Downloaded`
    );
  };

  const handleAssignFamily = (family: ToolFamilyId) => {
    if (!assignTarget) return;
    const next = saveBrushFamilyOverride(assignTarget.id, family);
    setFamilyOverrides(next);
    onNotify(`Assigned "${assignTarget.name}" to ${TOOL_FAMILY_LABELS[family]}`);
    setAssignTarget(null);
  };

  const handleAddCategory = (categoryId: OriginalBrushCategoryId) => {
    const meta = ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === categoryId);
    const matching = ORIGINAL_BRUSH_PRESETS.filter((p) => p.category === categoryId);
    applyAutoAssignForSpecs(matching);
    const pack = buildOriginalCategoryPack(categoryId);
    onImportDecodedPack(pack);
    const next = new Set(addedIds);
    for (const preset of matching) {
      next.add(preset.id);
    }
    setAddedIds(next);
    onNotify(
      autoAssign
        ? `Added ${meta?.name ?? categoryId} (${pack.brushes.length} auto-assigned)`
        : `Added ${meta?.name ?? categoryId} (${pack.brushes.length} to Downloaded)`
    );
  };

  const handleAddAllLibrary = () => {
    applyAutoAssignForSpecs(ORIGINAL_BRUSH_PRESETS);
    for (const cat of ORIGINAL_BRUSH_CATEGORIES) {
      onImportDecodedPack(buildOriginalCategoryPack(cat.id));
    }
    setAddedIds(new Set(ORIGINAL_BRUSH_PRESETS.map((p) => p.id)));
    onNotify(
      autoAssign
        ? `Added all ${ORIGINAL_BRUSH_PRESETS.length} brushes (auto-assigned)`
        : `Added all ${ORIGINAL_BRUSH_PRESETS.length} brushes to Downloaded`
    );
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Original Brush Library and Local Import"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[900px] max-h-[86dvh] rounded-2xl bg-white border border-black/12 shadow-2xl text-[#141418] flex flex-col overflow-hidden"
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
                {ORIGINAL_BRUSH_PRESETS.length} original procedural brushes · 100% locally synthesized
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
              { id: 'library', label: `Library (${ORIGINAL_BRUSH_PRESETS.length})`, icon: Layers },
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
          accept={BRUSH_FILE_ACCEPT}
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await onImportFiles(e.target.files);
            }
            e.target.value = '';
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
            }
            e.target.value = '';
          }}
        />

        {/* Body */}
        {tab === 'library' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Search & Category Filter */}
            <div className="px-4 py-3 border-b border-black/8 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-[#7A7A88] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter brushes by medium or feel..."
                    className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#F3F4F6] border border-black/10 text-[12px] text-[#141418] placeholder:text-[#7A7A88] focus:outline-none focus:border-[#E85D3F]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear filter"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {addedIds.size > 0 && (
                  <span className="min-h-[30px] px-2.5 rounded-lg bg-emerald-500/12 border border-emerald-600/30 text-emerald-700 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap">
                    <Check className="w-3 h-3" />
                    <span>{addedIds.size} added</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleToggleAutoAssign}
                  aria-pressed={autoAssign}
                  className={`min-h-[36px] px-3 rounded-xl text-[11.5px] font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                    autoAssign
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-[#F3F4F6] hover:bg-[#EAEBEF] text-[#141418] border border-black/10'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-assign</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddAllLibrary}
                  className="min-h-[36px] px-3 rounded-xl bg-[#141418] hover:bg-[#272730] text-white text-[11.5px] font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add All 50</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap shrink-0 ${
                    selectedCategory === 'all'
                      ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                      : 'bg-[#F3F4F6] border-black/8 text-[#52525E] hover:bg-[#EAEBEF]'
                  }`}
                >
                  All ({ORIGINAL_BRUSH_PRESETS.length})
                </button>
                {ORIGINAL_BRUSH_CATEGORIES.map((cat) => {
                  const count = ORIGINAL_BRUSH_PRESETS.filter((p) => p.category === cat.id).length;
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/8 text-[#52525E] hover:bg-[#EAEBEF]'
                      }`}
                    >
                      {cat.name} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Quick-Add Bar when viewing a specific category */}
            {selectedCategory !== 'all' && (
              <div className="px-4 py-2 bg-[#FAFAFC] border-b border-black/8 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-[#141418] truncate">
                    {ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === selectedCategory)?.name}
                  </div>
                  <div className="text-[11px] text-[#52525E] truncate">
                    {ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === selectedCategory)?.description}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddCategory(selectedCategory)}
                  className="min-h-[34px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11.5px] font-semibold flex items-center gap-1.5 transition shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Set</span>
                </button>
              </div>
            )}

            {/* Presets Grid */}
            <div className="flex-1 overflow-y-auto p-4">
              {filteredPresets.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-[#646472]">
                  No brushes match "{query}".
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredPresets.map((spec) => {
                    const isAdded = addedIds.has(spec.id);
                    const catMeta = ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === spec.category);
                    const assignedOverride = getBrushFamilyOverride(familyOverrides, spec.id);
                    const currentFamily =
                      assignedOverride ?? resolveFamilyForTool(spec.baseTool, spec.name, false);

                    const openAssign = () => {
                      navigator.vibrate?.(12);
                      setAssignTarget({
                        id: spec.id,
                        name: spec.name,
                        baseTool: spec.baseTool,
                        currentFamily,
                      });
                    };

                    return (
                      <div
                        key={spec.id}
                        onPointerDown={(e) => {
                          if ((e.target as HTMLElement).closest('button')) return;
                          if (e.pointerType === 'mouse' && e.button !== 0) return;
                          clearPressTimer();
                          pressStartRef.current = { x: e.clientX, y: e.clientY };
                          pressTimerRef.current = window.setTimeout(() => {
                            pressTimerRef.current = null;
                            openAssign();
                          }, 420);
                        }}
                        onPointerMove={(e) => {
                          const start = pressStartRef.current;
                          if (!start) return;
                          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
                            clearPressTimer();
                          }
                        }}
                        onPointerUp={clearPressTimer}
                        onPointerCancel={clearPressTimer}
                        onPointerLeave={clearPressTimer}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          clearPressTimer();
                          openAssign();
                        }}
                        className="rounded-2xl border border-black/10 bg-[#FAFAFC] p-3 flex flex-col gap-2 hover:border-[#E85D3F]/45 transition select-none"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold text-[#141418] truncate">
                              {spec.name}
                            </div>
                            <div className="text-[10.5px] text-[#646472] line-clamp-1">
                              {catMeta?.name ?? spec.category} · {spec.subtitle}
                            </div>
                            {assignedOverride && (
                              <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md bg-[#E85D3F]/12 text-[#C84023] text-[10px] font-semibold leading-none">
                                {TOOL_FAMILY_LABELS[assignedOverride]}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddSingle(spec)}
                            className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 transition ${
                              isAdded
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#141418] hover:bg-[#E85D3F] text-white'
                            }`}
                          >
                            {isAdded ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                            <span>{isAdded ? 'Added' : 'Add'}</span>
                          </button>
                        </div>
                        <BrushStrokePreview spec={spec} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'cc0' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-[#141418]">
                Free CC0 Paper Textures &amp; Brush Packs
              </h3>
              <p className="text-[12px] text-[#52525E] leading-relaxed">
                Atelier Touch already bundles seamless heightmaps for Cold-Press, Rough Rag, Linen
                Canvas, Laid Charcoal, and Sketchbook paper, plus textured brush stamps. For even
                more surfaces or brushes, download from these Public Domain (CC0) artist libraries
                and load them directly into Canvas Paper or Import.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {CC0_TEXTURE_AND_BRUSH_SOURCES.map((source) => (
                <a
                  key={source.id}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group rounded-2xl border border-black/10 bg-[#FAFAFC] hover:border-[#E85D3F]/60 hover:bg-white p-3.5 flex flex-col gap-2 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#141418] group-hover:text-[#C84023] truncate">
                        {source.name}
                      </div>
                      <div className="text-[10.5px] font-medium text-emerald-700">
                        {source.license}
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#7A7A88] group-hover:text-[#E85D3F] shrink-0 mt-0.5" />
                  </div>
                  <p className="text-[11.5px] text-[#52525E] leading-snug flex-1">
                    {source.summary}
                  </p>
                  <div className="pt-1.5 border-t border-black/8 text-[10.5px] text-[#646472] leading-snug">
                    {source.usageTip}
                  </div>
                </a>
              ))}
            </div>
          </div>
        )}

        {tab === 'import' && (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center gap-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#E85D3F]/12 text-[#E85D3F] flex items-center justify-center">
              <Upload className="w-7 h-7" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-[16px] font-semibold text-[#141418]">
                Import Your Own Local Brush Files
              </h3>
              <p className="text-[12.5px] text-[#52525E]">
                Select local {BRUSH_FORMAT_SUMMARY} files from your device. Imported brush tips and
                settings are stored privately in your browser&apos;s IndexedDB.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[13px] font-semibold flex items-center gap-2 transition"
            >
              <Upload className="w-4 h-4" />
              <span>Choose Local Brush Files</span>
            </button>
          </div>
        )}

        {tab === 'folder' && (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center gap-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#141418]/8 text-[#141418] flex items-center justify-center">
              <FolderOpen className="w-7 h-7" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-[16px] font-semibold text-[#141418]">
                Downloaded Brushes Watch Folder
              </h3>
              <p className="text-[12.5px] text-[#52525E]">
                {watchStatus.connected
                  ? `Monitoring "${watchStatus.folderName || 'Selected Folder'}" for new local brush files.`
                  : 'Pick a folder on your device so Atelier Touch can detect new brush files you place there.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {watchStatus.supported ? (
                <>
                  <button
                    type="button"
                    onClick={() => onConnectWatchFolder()}
                    className="min-h-[40px] px-4 rounded-xl bg-[#141418] hover:bg-[#272730] text-white text-[12.5px] font-semibold flex items-center gap-1.5 transition"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>{watchStatus.connected ? 'Change Folder' : 'Connect Folder'}</span>
                  </button>
                  {watchStatus.connected && (
                    <>
                      <button
                        type="button"
                        onClick={() => onScanWatchFolder(true)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[12.5px] font-semibold flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Scan Now</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDisconnectWatchFolder()}
                        className="min-h-[40px] px-4 rounded-xl bg-black/[0.06] hover:bg-black/[0.11] text-[#141418] text-[12.5px] font-semibold transition"
                      >
                        Disconnect
                      </button>
                    </>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl bg-[#141418] hover:bg-[#272730] text-white text-[12.5px] font-semibold flex items-center gap-1.5 transition"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Scan Folder Once</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Footer compliance note */}
        <div className="px-4 py-2 bg-[#F7F7F9] border-t border-black/8 text-[11px] text-[#52525E] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 shrink-0">
          <span className="leading-snug">
            Imported brushes stay on your device; please ensure you have rights to any third-party
            brush packs you use.
          </span>
          <span className="text-[10.5px] text-[#7A7A88] whitespace-nowrap shrink-0">
            Bundled CC0-Safe Textures &amp; Procedural Assets
          </span>
        </div>
      </motion.div>

      <BrushFamilyAssignPopup
        open={Boolean(assignTarget)}
        brushName={assignTarget?.name ?? ''}
        currentFamily={assignTarget?.currentFamily ?? 'paint'}
        suggestedFamily={
          assignTarget
            ? resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
            : undefined
        }
        onAutoAssign={
          assignTarget
            ? () =>
                handleAssignFamily(
                  resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
                )
            : undefined
        }
        onSelect={handleAssignFamily}
        onClose={() => setAssignTarget(null)}
      />
    </AnimatedPopoverBackdrop>
  );
};
