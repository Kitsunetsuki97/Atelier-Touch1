import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { FamilyToolGlyph, TOOL_FAMILY_LABELS, ToolFamilyId } from './AccordionToolGlyphs';
import { ASSIGNABLE_TOOL_FAMILIES } from '../utils/brushFamilyAssignments';

interface BrushFamilyAssignPopupProps {
  open: boolean;
  brushName: string;
  currentFamily: ToolFamilyId;
  suggestedFamily?: ToolFamilyId;
  onAutoAssign?: () => void;
  onSelect: (family: ToolFamilyId) => void;
  onClose: () => void;
}

export const BrushFamilyAssignPopup: React.FC<BrushFamilyAssignPopupProps> = ({
  open,
  brushName,
  currentFamily,
  suggestedFamily,
  onAutoAssign,
  onSelect,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.05 : 0.14 }}
          className="fixed inset-0 z-[60] bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) onClose();
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: prefersReducedMotion ? 0.05 : 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={`Assign ${brushName} to tool family`}
            onPointerDown={(e) => e.stopPropagation()}
            className="w-full max-w-[300px] rounded-2xl bg-white/95 backdrop-blur-xl border border-black/12 shadow-2xl overflow-hidden text-[#141418]"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.08]">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold truncate">{brushName}</div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {onAutoAssign && (
              <div className="px-2.5 pt-2.5">
                <button
                  type="button"
                  onClick={onAutoAssign}
                  className="w-full min-h-[36px] px-3 rounded-xl bg-[#141418] hover:bg-[#272730] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>
                    {suggestedFamily
                      ? `Auto-assign (${TOOL_FAMILY_LABELS[suggestedFamily]})`
                      : 'Auto-assign'}
                  </span>
                </button>
              </div>
            )}

            <div className="p-2.5 grid grid-cols-3 gap-1.5">
              {ASSIGNABLE_TOOL_FAMILIES.map((fam) => {
                const active = fam === currentFamily;
                return (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => onSelect(fam)}
                    aria-pressed={active}
                    className={`rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                      active
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'bg-[#F3F4F6] hover:bg-[#E8E9EE] text-[#141418]'
                    }`}
                  >
                    <FamilyToolGlyph family={fam} active={active} className="w-6 h-8" />
                    <span className="text-[10.5px] font-semibold leading-tight truncate max-w-full">
                      {TOOL_FAMILY_LABELS[fam]}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
