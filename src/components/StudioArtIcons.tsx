import React from 'react';

interface StudioArtIconProps {
  className?: string;
  active?: boolean;
}

/**
 * Handcrafted pure black-and-white studio pictograms for the floating arc carousel
 * and Canvas settings tiles. High-contrast ink-black (#141418) + crisp white (#FFFFFF)
 * dual-tone artwork ensures effortless legibility over Light Mode desks and white paper
 * without requiring any surrounding button box.
 */

const INK = '#141418';
const WHITE = '#FFFFFF';
const SILVER = '#D4D4DA';
const SLATE = '#52525E';

export const CanvasFrameArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    {/* Stretched canvas frame */}
    <rect
      x="6"
      y="7"
      width="24"
      height="22"
      rx="4.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
    />
    {/* Painterly monochrome ribbon inside canvas */}
    <path
      d="M9.5 23.2C12.2 18.8 14.8 16.4 17.4 18.4C19.6 20.1 21.5 14.8 26.2 13.5"
      stroke={active ? WHITE : INK}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Sun dot */}
    <circle cx="13.5" cy="13.5" r="2.2" fill={active ? WHITE : SLATE} />
    {/* Corner crop L-ticks */}
    <path d="M3.5 10V5.5H8" stroke={INK} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M32.5 26V30.5H28" stroke={INK} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const FitCanvasArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    {/* Centered miniature artboard */}
    <rect
      x="11.5"
      y="12"
      width="13"
      height="12"
      rx="2.6"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.6"
    />
    <rect x="14.2" y="15.2" width="7.6" height="1.9" rx="0.95" fill={active ? WHITE : INK} />
    <rect x="14.2" y="18.9" width="5.2" height="1.7" rx="0.85" fill={active ? WHITE : INK} fillOpacity="0.65" />
    {/* Four crisp viewfinder corners */}
    <path d="M5.5 12V7.5C5.5 6.4 6.4 5.5 7.5 5.5H12" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    <path d="M30.5 12V7.5C30.5 6.4 29.6 5.5 28.5 5.5H24" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    <path d="M5.5 24V28.5C5.5 29.6 6.4 30.5 7.5 30.5H12" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    <path d="M30.5 24V28.5C30.5 29.6 29.6 30.5 28.5 30.5H24" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const MirrorViewArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    {/* Left wing (ink) */}
    <path
      d="M15.2 9.2C10.5 9.2 6.5 12.6 6.5 17.5C6.5 21 8.6 22.8 10.6 23.6C8.8 24.8 8.7 27.6 11.4 28.2C13.6 28.7 15.2 26.8 15.2 24.4V9.2Z"
      fill={WHITE}
      stroke={INK}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    {/* Right wing (reflected monochrome) */}
    <path
      d="M20.8 9.2C25.5 9.2 29.5 12.6 29.5 17.5C29.5 21 27.4 22.8 25.4 23.6C27.2 24.8 27.3 27.6 24.6 28.2C22.4 28.7 20.8 26.8 20.8 24.4V9.2Z"
      fill={active ? INK : SILVER}
      stroke={INK}
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    {/* Center mirror axis */}
    <line x1="18" y1="4.5" x2="18" y2="31.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="3.2 2.8" />
  </svg>
);

export const FlipHorizontalArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path d="M15 9L5.5 25.5H15V9Z" fill={WHITE} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M21 9L30.5 25.5H21V9Z" fill={active ? INK : SILVER} stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
    <line x1="18" y1="5" x2="18" y2="31" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeDasharray="2.8 2.6" />
  </svg>
);

export const FlipVerticalArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path d="M9 15L25.5 5.5V15H9Z" fill={WHITE} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M9 21L25.5 30.5V21H9Z" fill={active ? INK : SILVER} stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
    <line x1="5" y1="18" x2="31" y2="18" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeDasharray="2.8 2.6" />
  </svg>
);

export const SketchPagesArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    {/* Left page */}
    <path
      d="M5.5 10.5C5.5 9.1 6.7 8 8.2 8.2C11.6 8.6 15.2 9.6 17.8 11.4V27.6C15.1 25.8 11.5 24.9 7.8 24.7C6.5 24.6 5.5 23.6 5.5 22.3V10.5Z"
      fill={WHITE}
      stroke={INK}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    {/* Right page */}
    <path
      d="M30.5 10.5C30.5 9.1 29.3 8 27.8 8.2C24.4 8.6 20.8 9.6 18.2 11.4V27.6C20.9 25.8 24.5 24.9 28.2 24.7C29.5 24.6 30.5 23.6 30.5 22.3V10.5Z"
      fill={active ? SILVER : WHITE}
      stroke={INK}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    {/* Sketch lines on left page */}
    <path d="M9.2 14H14.5M9.2 17.8H13.6" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
    {/* Monochrome bookmark ribbon */}
    <path d="M23.5 9.2V18.8L25.5 17L27.5 18.8V8.5" fill={INK} />
  </svg>
);

export const QuickWheelArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="12.5" stroke={INK} strokeWidth="2" strokeDasharray="8 4.8" />
    <circle cx="18" cy="7.5" r="2.7" fill={INK} stroke={WHITE} strokeWidth="1.1" />
    <circle cx="27.2" cy="13" r="2.3" fill={WHITE} stroke={INK} strokeWidth="1.3" />
    <circle cx="27.2" cy="23" r="2.3" fill={WHITE} stroke={INK} strokeWidth="1.3" />
    <circle cx="18" cy="28.5" r="2.3" fill={WHITE} stroke={INK} strokeWidth="1.3" />
    <circle cx="8.8" cy="23" r="2.3" fill={WHITE} stroke={INK} strokeWidth="1.3" />
    <circle cx="8.8" cy="13" r="2.3" fill={WHITE} stroke={INK} strokeWidth="1.3" />
    <circle cx="18" cy="18" r="4.6" fill={active ? INK : WHITE} stroke={INK} strokeWidth="1.6" />
    <circle cx="18" cy="18" r="2" fill={active ? WHITE : INK} />
  </svg>
);

export const ShareExportArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="6.5"
      y="16"
      width="23"
      height="14"
      rx="4.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="2"
    />
    <path d="M18 22.5V6.5" stroke={INK} strokeWidth="2.7" strokeLinecap="round" />
    <path d="M12.5 11.8L18 6.2L23.5 11.8" stroke={INK} strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="25.5" cy="22.8" r="1.6" fill={active ? WHITE : INK} />
  </svg>
);

export const CloudSyncArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path
      d="M11.2 26.5H25.2C28.4 26.5 30.8 24.2 30.8 21.1C30.8 18.3 28.8 16.1 26.1 15.8C25.4 11.5 21.7 8.4 17.3 8.4C13.3 8.4 9.9 11 8.8 14.7C6.4 15.4 4.8 17.6 4.8 20.2C4.8 23.7 7.6 26.5 11.2 26.5Z"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M14.2 19.6L16.9 22.2L22.3 16.6"
      stroke={active ? WHITE : INK}
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const StudioDialArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
      <rect
        key={deg}
        x="16.4"
        y="4.2"
        width="3.2"
        height="5"
        rx="1.4"
        fill={INK}
        stroke={WHITE}
        strokeWidth="0.9"
        transform={`rotate(${deg} 18 18)`}
      />
    ))}
    <circle cx="18" cy="18" r="9.6" fill={active ? INK : WHITE} stroke={INK} strokeWidth="2.1" />
    <circle cx="18" cy="18" r="3.8" fill={active ? WHITE : INK} />
    <circle cx="16.8" cy="16.8" r="1.1" fill={active ? INK : WHITE} />
  </svg>
);

export const HelpGuideArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle
      cx="18"
      cy="18"
      r="12.5"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="2"
    />
    <path
      d="M14.6 14.3C14.8 12.2 16.3 11 18.4 11C20.6 11 22 12.3 22 14.2C22 15.8 21 16.7 19.4 17.6C18.4 18.2 18 18.9 18 20.1V20.6"
      stroke={active ? WHITE : INK}
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <circle cx="18" cy="24.6" r="1.65" fill={active ? WHITE : INK} />
  </svg>
);

export const HideBarArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect x="7" y="7.5" width="22" height="5.5" rx="2.75" fill={WHITE} stroke={INK} strokeWidth="1.6" />
    <path d="M12.5 21.5L18 16L23.5 21.5" stroke={INK} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14.2 27L18 23.2L21.8 27" stroke={SLATE} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* --- CREATE ARC ARTWORKS --- */

export const ShapesVectorArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle cx="14" cy="14" r="7.5" fill={WHITE} stroke={INK} strokeWidth="1.7" />
    <rect
      x="15.5"
      y="15.5"
      width="13.5"
      height="13.5"
      rx="3.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.8"
    />
    <circle cx="22.2" cy="22.2" r="2" fill={active ? WHITE : INK} />
  </svg>
);

export const TypographyArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path d="M8.5 25.5L15.2 9.5H17.8L24.5 25.5" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M11.2 20.5H21.8" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    <line x1="6.5" y1="28.5" x2="29.5" y2="28.5" stroke={SLATE} strokeWidth="1.8" strokeLinecap="round" />
    <rect x="25.5" y="12" width="2.5" height="13" rx="1.25" fill={INK} />
  </svg>
);

export const PhotoImportArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="5.5"
      y="7.5"
      width="23"
      height="20"
      rx="4.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
    />
    <path d="M8.2 24.5L14.2 16.8L18.8 21.5L22.2 18.2L26 24.5H8.2Z" fill={active ? WHITE : INK} />
    <circle cx="12.2" cy="12.8" r="2.1" fill={active ? WHITE : SLATE} />
    <circle cx="27.2" cy="26.2" r="5" fill={WHITE} stroke={INK} strokeWidth="1.6" />
    <path d="M27.2 23.9V28.5M24.9 26.2H29.5" stroke={INK} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const TraceVellumArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect x="6" y="6.5" width="18" height="18" rx="3.8" fill={WHITE} stroke={INK} strokeWidth="1.6" />
    <rect
      x="12"
      y="11.5"
      width="18"
      height="18"
      rx="3.8"
      fill={active ? INK : SILVER}
      stroke={INK}
      strokeWidth="1.8"
    />
    <path
      d="M15.5 24.5C17.2 19.5 20.5 16.8 25.8 16.5"
      stroke={active ? WHITE : INK}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeDasharray="2.8 2.4"
    />
  </svg>
);

export const LiquifySwirlArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path
      d="M6.5 13.5C10.5 9.2 15.2 9.2 18.2 13.5C21.2 17.8 25.8 17.8 29.5 13.5"
      stroke={INK}
      strokeWidth="2.9"
      strokeLinecap="round"
    />
    <path
      d="M6.5 20.5C10.5 16.2 15.2 16.2 18.2 20.5C21.2 24.8 25.8 24.8 29.5 20.5"
      stroke={SLATE}
      strokeWidth="2.8"
      strokeLinecap="round"
    />
    <path
      d="M9.5 26.8C13 24 16 24 18.5 26.8C21 29.5 24.2 29.5 27 26.8"
      stroke={INK}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeOpacity="0.72"
    />
  </svg>
);

export const PromptsSparkArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="7"
      y="11"
      width="18"
      height="18"
      rx="4.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.7"
      transform="rotate(-8 16 20)"
    />
    <circle cx="12.5" cy="16.5" r="1.7" fill={active ? WHITE : INK} />
    <circle cx="19.2" cy="23.2" r="1.7" fill={active ? WHITE : INK} />
    <circle cx="15.8" cy="19.8" r="1.7" fill={active ? WHITE : INK} />
    <path
      d="M27.5 6.5L28.7 9.8L32 11L28.7 12.2L27.5 15.5L26.3 12.2L23 11L26.3 9.8L27.5 6.5Z"
      fill={WHITE}
      stroke={INK}
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

/* --- VIDEO ARC ARTWORKS --- */

export const FollowVideoArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="5.5"
      y="8"
      width="25"
      height="19.5"
      rx="4.8"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="2"
    />
    <path d="M15.2 13.4L23.2 17.8L15.2 22.2V13.4Z" fill={active ? WHITE : INK} />
    <line x1="9.5" y1="24.2" x2="26.5" y2="24.2" stroke={active ? WHITE : INK} strokeOpacity="0.3" strokeWidth="1.8" strokeLinecap="round" />
    <line x1="9.5" y1="24.2" x2="18.2" y2="24.2" stroke={active ? WHITE : INK} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const TimelapseReplayArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="7"
      y="9"
      width="22"
      height="18"
      rx="3.8"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="2"
    />
    <rect x="9.5" y="11.5" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <rect x="9.5" y="16.8" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <rect x="9.5" y="22.1" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <rect x="24.3" y="11.5" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <rect x="24.3" y="16.8" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <rect x="24.3" y="22.1" width="2.2" height="2.4" rx="0.8" fill={active ? WHITE : INK} />
    <path d="M15.8 14.5L21.5 18L15.8 21.5V14.5Z" fill={active ? WHITE : INK} />
  </svg>
);

export const AnimateFramesArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="6"
      y="11.5"
      width="16"
      height="17"
      rx="3.6"
      fill={SILVER}
      stroke={INK}
      strokeWidth="1.5"
      transform="rotate(-9 14 20)"
    />
    <rect
      x="11"
      y="9.5"
      width="17"
      height="18"
      rx="3.8"
      fill={WHITE}
      stroke={INK}
      strokeWidth="1.5"
      transform="rotate(-2 19 18)"
    />
    <rect
      x="14.5"
      y="10.5"
      width="16.5"
      height="18"
      rx="3.8"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.7"
    />
    <path d="M18 22.8C19.6 17.5 23.2 15.8 27 17.5" stroke={active ? WHITE : INK} strokeWidth="1.8" strokeLinecap="round" strokeDasharray="2 2.2" />
    <circle cx="26.5" cy="17.5" r="2.4" fill={active ? WHITE : INK} />
  </svg>
);

/* --- CLIPBOARD & EXPORT ARTWORKS (for Studio Settings Canvas Tab) --- */

export const CutShearsArt: React.FC<StudioArtIconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle cx="11.5" cy="24.5" r="4.2" stroke={INK} strokeWidth="2.4" />
    <circle cx="24.5" cy="24.5" r="4.2" stroke={INK} strokeWidth="2.4" />
    <path d="M14.5 21.5L25.5 8.5" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M21.5 21.5L10.5 8.5" stroke={SLATE} strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="18" cy="17.3" r="1.6" fill={WHITE} stroke={INK} strokeWidth="1.2" />
  </svg>
);

export const CopySheetArt: React.FC<StudioArtIconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect x="7" y="7" width="16" height="18" rx="3.6" fill={SILVER} stroke={INK} strokeWidth="1.6" />
    <rect x="13" y="11" width="16" height="18" rx="3.6" fill={WHITE} stroke={INK} strokeWidth="1.6" />
    <path d="M17 17.5H25M17 21.8H22.5" stroke={INK} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const CopyAllStackArt: React.FC<StudioArtIconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path d="M18 7L29.5 13L18 19L6.5 13L18 7Z" fill={WHITE} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M7.5 18.8L18 24.2L28.5 18.8" stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7.5 24.4L18 29.8L28.5 24.4" stroke={SLATE} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PasteBoardArt: React.FC<StudioArtIconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect x="8" y="9.5" width="20" height="21" rx="4" fill={SILVER} stroke={INK} strokeWidth="2" />
    <rect x="13" y="6" width="10" height="5.5" rx="2.2" fill={WHITE} stroke={INK} strokeWidth="1.5" />
    <rect x="12.5" y="15.5" width="11" height="10.5" rx="2.2" fill={WHITE} stroke={INK} strokeWidth="1.2" />
    <path d="M15.2 20.8L17.4 22.8L21.2 18.6" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const PaperSurfaceArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <path
      d="M8.5 6.5H21.8L27.5 12.2V27.5C27.5 28.9 26.4 30 25 30H8.5C7.1 30 6 28.9 6 27.5V9C6 7.6 7.1 6.5 8.5 6.5Z"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path
      d="M21.5 6.8V12.5H27.2"
      stroke={active ? WHITE : INK}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12.5" cy="16.5" r="1.35" fill={active ? WHITE : SLATE} />
    <circle cx="17.8" cy="19.5" r="1.2" fill={active ? WHITE : INK} />
    <circle cx="13.5" cy="23.2" r="1.35" fill={active ? WHITE : INK} />
    <circle cx="20.5" cy="24.2" r="1.2" fill={active ? WHITE : SLATE} />
  </svg>
);

export const GuidesCompassArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <rect
      x="6.5"
      y="6.5"
      width="23"
      height="23"
      rx="4.2"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
    />
    <line x1="14.2" y1="7" x2="14.2" y2="29" stroke={active ? WHITE : SLATE} strokeWidth="1.5" strokeDasharray="2.2 2.2" />
    <line x1="21.8" y1="7" x2="21.8" y2="29" stroke={active ? WHITE : SLATE} strokeWidth="1.5" strokeDasharray="2.2 2.2" />
    <line x1="7" y1="14.2" x2="29" y2="14.2" stroke={active ? WHITE : SLATE} strokeWidth="1.5" strokeDasharray="2.2 2.2" />
    <line x1="7" y1="21.8" x2="29" y2="21.8" stroke={active ? WHITE : SLATE} strokeWidth="1.5" strokeDasharray="2.2 2.2" />
    <circle cx="18" cy="18" r="2.6" fill={active ? WHITE : INK} />
  </svg>
);

export const FiltersWandArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle
      cx="14.5"
      cy="21.5"
      r="8.5"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
    />
    <path
      d="M14.5 13V30"
      stroke={active ? WHITE : INK}
      strokeWidth="1.6"
    />
    <path
      d="M14.5 13A8.5 8.5 0 0 1 14.5 30Z"
      fill={active ? WHITE : SILVER}
      fillOpacity={active ? 0.28 : 0.75}
    />
    <path
      d="M25.8 5.8L27 9.1L30.3 10.3L27 11.5L25.8 14.8L24.6 11.5L21.3 10.3L24.6 9.1L25.8 5.8Z"
      fill={WHITE}
      stroke={INK}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

export const SocialTogetherArt: React.FC<StudioArtIconProps> = ({
  className = 'w-7 h-7',
  active = false,
}) => (
  <svg viewBox="0 0 36 36" className={className} fill="none" aria-hidden="true">
    <circle
      cx="13.5"
      cy="12.5"
      r="4.5"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.8"
    />
    <circle
      cx="23.5"
      cy="13.5"
      r="3.8"
      fill={active ? SILVER : WHITE}
      stroke={INK}
      strokeWidth="1.7"
    />
    <path
      d="M6.2 27.5C6.2 22.8 9.4 20 13.5 20C17.6 20 20.8 22.8 20.8 27.5"
      fill={active ? INK : WHITE}
      stroke={INK}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20.5 21.2C21.4 20.7 22.4 20.5 23.5 20.5C26.9 20.5 29.6 22.8 29.8 27"
      stroke={INK}
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);
