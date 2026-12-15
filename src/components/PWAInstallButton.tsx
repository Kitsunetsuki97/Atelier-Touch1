import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isCapacitorNative } from '../utils/nativeAndroid';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isCapacitorNative()) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Install Atelier Touch to home screen"
        className="min-h-[40px] px-3 rounded-xl bg-[#E85D3F]/15 hover:bg-[#E85D3F]/25 border border-[#E85D3F]/40 text-xs font-semibold text-[#F4F4F6] flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#E85D3F]" />
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install on iPhone or iPad"
          className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/12 text-xs font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#E85D3F]" />
          Install
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#1C1C21] border border-white/10 p-5 shadow-2xl"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#F4F4F6]">Add to Home Screen</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2 text-sm text-[#9898A6] leading-relaxed">
                1. Tap the <strong className="text-[#F4F4F6]">Share</strong> button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[#F4F4F6]">Add to Home Screen</strong> for full-screen
                drawing.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full h-11 rounded-xl bg-[#E85D3F] text-sm font-semibold text-white hover:bg-[#d85033] transition"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
