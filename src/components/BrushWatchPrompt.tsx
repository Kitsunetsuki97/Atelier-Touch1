import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, FolderDown, Loader2, Plus, X } from 'lucide-react';
import { DetectedBrushFile } from '../utils/brushWatchFolder';

interface BrushWatchPromptProps {
  files: DetectedBrushFile[];
  busy?: boolean;
  onAddSelected: (files: DetectedBrushFile[]) => Promise<void> | void;
  onDismissAll: (files: DetectedBrushFile[]) => void;
}

export const BrushWatchPrompt: React.FC<BrushWatchPromptProps> = ({
  files,
  busy = false,
  onAddSelected,
  onDismissAll,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setSelected(new Set(files.map((f) => f.fingerprint)));
    if (files.length === 0) setExpanded(false);
  }, [files]);

  const toggleFile = (fp: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fp)) next.delete(fp);
      else next.add(fp);
      return next;
    });
  };

  const chosen = files.filter((f) => selected.has(f.fingerprint));
  const uniqueFormats = Array.from(new Set(files.map((f) => f.formatLabel))).slice(0, 4);

  return (
    <AnimatePresence>
      {files.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-label="New downloaded brushes found"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-4 sm:top-20 sm:bottom-auto z-40 w-[min(360px,calc(100vw-24px))] rounded-2xl bg-white/96 backdrop-blur-xl border border-[#E85D3F]/45 shadow-2xl overflow-hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center shrink-0">
                <FolderDown className="w-4.5 h-4.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[#141418] leading-snug">
                  {files.length === 1
                    ? 'New brush found in Downloads'
                    : `${files.length} new brushes found`}
                </div>
                <div className="text-[11px] text-[#646472] truncate">
                  {files.length === 1
                    ? files[0].name
                    : 'Ready to add to your toolbox'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDismissAll(files)}
                aria-label="Skip detected brushes"
                className="w-8 h-8 -mr-1 -mt-0.5 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!expanded && (
              <div className="flex flex-wrap items-center gap-1">
                {uniqueFormats.map((fmt) => (
                  <span
                    key={fmt}
                    className="px-1.5 py-0.5 rounded-md bg-[#F6F7F9] border border-black/10 text-[10px] font-mono font-semibold text-[#52525E]"
                  >
                    .{fmt}
                  </span>
                ))}
                {files.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="ml-1 text-[11px] font-semibold text-[#E85D3F] hover:underline"
                  >
                    Review ({files.length})
                  </button>
                )}
              </div>
            )}

            {expanded && (
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1" style={{ touchAction: 'pan-y' }}>
                {files.map((f) => {
                  const checked = selected.has(f.fingerprint);
                  return (
                    <button
                      key={f.fingerprint}
                      type="button"
                      onClick={() => toggleFile(f.fingerprint)}
                      className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition ${
                        checked
                          ? 'bg-[#E85D3F]/10 border-[#E85D3F]/45 text-[#141418]'
                          : 'bg-[#F6F7F9] border-black/10 text-[#646472]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                            : 'border-black/20'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="text-[11.5px] font-medium truncate flex-1">{f.name}</span>
                      <span className="text-[9.5px] font-mono text-[#646472] shrink-0">
                        {f.formatLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={busy || chosen.length === 0}
                onClick={() => void onAddSelected(chosen)}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>
                  {busy
                    ? 'Adding…'
                    : chosen.length === 1
                    ? 'Add to Toolbox'
                    : `Add ${chosen.length} to Toolbox`}
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onDismissAll(files)}
                className="min-h-[38px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
              >
                Skip
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
