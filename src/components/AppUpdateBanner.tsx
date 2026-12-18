import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, X } from 'lucide-react';
import { AppUpdateInfo, formatBuildSize, isNativeCapacitorApp } from '../utils/appUpdater';

interface AppUpdateBannerProps {
  update: AppUpdateInfo | null;
  onDismiss: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({ update, onDismiss }) => {
  const isNative = isNativeCapacitorApp();
  const sizeLabel = update ? formatBuildSize(update.assetSizeBytes) : '';

  return (
    <AnimatePresence>
      {update && (
        <motion.div
          key={update.updateKey}
          initial={{ opacity: 0, y: -18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 z-[70] w-[min(calc(100vw-20px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),372px)] rounded-2xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl p-3"
          style={{ top: 'max(12px, env(safe-area-inset-top))' }}
        >
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E85D3F]/12 text-[#E85D3F] flex items-center justify-center shrink-0 mt-0.5">
              <Download className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-baseline gap-1.5">
                  <span className="text-[12.5px] font-semibold text-[#141418] truncate">
                    Update Available
                  </span>
                  <span className="text-[10.5px] font-mono font-semibold text-[#C84023] shrink-0">
                    v{update.versionName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Dismiss update notification"
                  className="w-7 h-7 -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="mt-0.5 text-[11px] leading-snug text-[#52525E] line-clamp-2">
                {update.releaseNotes}
              </p>

              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-[#787886] truncate">
                  {[update.shortSha, sizeLabel].filter(Boolean).join(' · ') || update.repo}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="min-h-[32px] px-2.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[11px] font-medium text-[#52525E] hover:text-[#141418] transition"
                  >
                    Later
                  </button>
                  <a
                    href={update.apkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onDismiss}
                    className="min-h-[32px] px-3 rounded-lg bg-[#E85D3F] hover:bg-[#D84E30] text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isNative ? 'Update Now' : 'Get APK'}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
