import React from 'react';

interface StudioArtIconProps {
  className?: string;
  active?: boolean;
}

/**
 * Handcrafted pure black-and-white studio pictograms for Canvas settings tiles.
 * High-contrast ink-black (#141418) + crisp white (#FFFFFF) dual-tone artwork.
 */

const INK = 'var(--ink)';
const WHITE = 'var(--surface)';
const SILVER = 'var(--studio-glyph-ferrule)';
const SLATE = 'var(--studio-glyph-stroke-muted)';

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
