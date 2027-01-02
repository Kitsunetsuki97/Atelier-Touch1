import React from 'react';
import { BrushStampStyle, BrushToolType, ToolSettings, ToolType } from '../types/studio';

export type ToolFamilyId =
  | 'pencil'
  | 'rotring'
  | 'marker'
  | 'penBrush'
  | 'ink'
  | 'pastel'
  | 'charcoal'
  | 'water'
  | 'acrylic'
  | 'paint'
  | 'airbrush'
  | 'patterns'
  | 'smudge'
  | 'eraser'
  | 'fx'
  | 'custom';

export type TipGlyphKind =
  | 'filledDot'
  | 'smallCircle'
  | 'mediumCircle'
  | 'largeCircle'
  | 'chamferSquare'
  | 'squareBox'
  | 'smallChisel'
  | 'broadChisel'
  | 'octagon'
  | 'taperedDrop'
  | 'wideDrop'
  | 'wideDropRight'
  | 'leafEye'
  | 'droplet'
  | 'tallDroplet'
  | 'softStar'
  | 'scallopedCircle'
  | 'wedgeTriangle'
  | 'diagonalHatch'
  | 'hatchedCircle'
  | 'stippleDots'
  | 'doubleSquares'
  | 'dottedCluster';

export const TOOL_FAMILY_ORDER: ToolFamilyId[] = [
  'pencil',
  'rotring',
  'marker',
  'penBrush',
  'pastel',
  'acrylic',
  'water',
  'airbrush',
  'ink',
  'patterns',
  'smudge',
  'eraser',
  'charcoal',
  'paint',
  'fx',
  'custom',
];

export const TOOL_FAMILY_LABELS: Record<ToolFamilyId, string> = {
  pencil: 'Pencils',
  rotring: 'Sketching',
  marker: 'Markers',
  penBrush: 'Brush Pen',
  pastel: 'Pastels',
  acrylic: 'Painting',
  water: 'Watercolor',
  airbrush: 'Airbrush',
  ink: 'Inking',
  patterns: 'Patterns',
  charcoal: 'Charcoal',
  paint: 'Painting',
  smudge: 'Blend',
  eraser: 'Eraser',
  fx: 'FX',
  custom: 'Custom',
};

export function resolveFamilyForTool(
  tool: ToolType,
  label?: string,
  isCustom?: boolean
): ToolFamilyId {
  if (isCustom) return 'custom';
  if (tool === 'blend') return 'smudge';
  if (tool === 'eraser') return 'eraser';
  if (tool === 'fill') return 'water';
  const hay = `${tool} ${label ?? ''}`.toLowerCase();
  if (
    tool === 'pen' ||
    hay.includes('rotring') ||
    hay.includes('technical') ||
    hay.includes('mechanical') ||
    hay.includes('2h') ||
    hay.includes('hb pencil') ||
    hay.includes('b classic') ||
    hay.includes('fineliner') ||
    hay.includes('fine liner') ||
    hay.includes('ballpoint')
  ) {
    return 'rotring';
  }
  if (
    tool === 'pencil' ||
    hay.includes('graphite') ||
    hay.includes('shading') ||
    hay.includes('flat carpenter') ||
    hay.includes('grain shader') ||
    hay.includes('soft sketch') ||
    hay.includes('sketch charcoal')
  ) {
    return 'pencil';
  }
  if (tool === 'marker' || hay.includes('felt') || hay.includes('highlighter') || hay.includes('chisel')) {
    return 'marker';
  }
  if (tool === 'ink' || hay.includes('pen brush') || hay.includes('brush pen') || hay.includes('nib')) {
    return 'ink';
  }
  if (tool === 'charcoal' || hay.includes('charcoal') || hay.includes('willow') || hay.includes('conte')) {
    return 'charcoal';
  }
  if (tool === 'pastel' || tool === 'crayon' || hay.includes('chalk')) {
    return 'pastel';
  }
  if (tool === 'airbrush' || hay.includes('airbrush') || hay.includes('spray') || hay.includes('mist')) {
    return 'airbrush';
  }
  if (tool === 'water' || tool === 'waterSurface' || hay.includes('wash') || hay.includes('bloom')) {
    return 'water';
  }
  if (
    tool === 'acrylic' ||
    tool === 'brush' ||
    tool === 'oil' ||
    tool === 'gouache' ||
    tool === 'paletteKnife'
  ) {
    return 'paint';
  }
  return 'fx';
}

export function getSignatureBrushForFamily(family: ToolFamilyId): BrushToolType {
  switch (family) {
    case 'pencil':
      return 'pencil';
    case 'rotring':
      return 'pencil';
    case 'marker':
      return 'marker';
    case 'penBrush':
      return 'ink';
    case 'ink':
      return 'ink';
    case 'pastel':
      return 'pastel';
    case 'charcoal':
      return 'charcoal';
    case 'water':
      return 'water';
    case 'acrylic':
    case 'paint':
      return 'acrylic';
    case 'airbrush':
      return 'airbrush';
    case 'patterns':
      return 'halftone';
    case 'fx':
      return 'acrylic';
    case 'custom':
      return 'acrylic';
    default:
      return 'pencil';
  }
}

export function inferTipGlyph(
  tool: ToolType,
  stampStyle?: BrushStampStyle,
  label?: string,
  settings?: ToolSettings
): TipGlyphKind {
  const stamp = stampStyle ?? settings?.stampStyle ?? 'classic';
  if (tool === 'pencil') {
    if (stamp === 'fine') return 'smallCircle';
    if (stamp === 'block') return 'chamferSquare';
    if (stamp === 'flat') return 'taperedDrop';
    if (stamp === 'textured') return 'diagonalHatch';
    return 'mediumCircle';
  }
  if (tool === 'pen') {
    if (stamp === 'fine') return 'smallCircle';
    if (stamp === 'flat') return 'taperedDrop';
    if (stamp === 'textured') return 'stippleDots';
    return 'mediumCircle';
  }
  if (tool === 'ink') {
    if (stamp === 'flat') return 'leafEye';
    if (stamp === 'textured') return 'taperedDrop';
    return 'broadChisel';
  }
  if (tool === 'marker') {
    if (stamp === 'flat') return 'wideDrop';
    if (stamp === 'textured') return 'broadChisel';
    return 'smallChisel';
  }
  if (tool === 'brush') {
    if (stamp === 'flat') return 'leafEye';
    if (stamp === 'textured') return 'chamferSquare';
    return 'mediumCircle';
  }
  if (tool === 'oil') {
    if (stamp === 'textured') return 'scallopedCircle';
    if (stamp === 'flat') return 'chamferSquare';
    return 'wideDrop';
  }
  if (tool === 'acrylic') {
    if (stamp === 'flat') return 'wedgeTriangle';
    if (stamp === 'textured') return 'octagon';
    return 'chamferSquare';
  }
  if (tool === 'gouache') {
    if (stamp === 'flat') return 'mediumCircle';
    if (stamp === 'textured') return 'diagonalHatch';
    return 'squareBox';
  }
  if (tool === 'paletteKnife') {
    if (stamp === 'flat') return 'smallChisel';
    if (stamp === 'textured') return 'chamferSquare';
    return 'wedgeTriangle';
  }
  if (tool === 'pastel') {
    if (stamp === 'flat') return 'wideDrop';
    if (stamp === 'textured') return 'scallopedCircle';
    return 'squareBox';
  }
  if (tool === 'crayon') {
    if (stamp === 'flat') return 'chamferSquare';
    if (stamp === 'textured') return 'diagonalHatch';
    return 'smallCircle';
  }
  if (tool === 'charcoal') {
    if (stamp === 'flat') return 'taperedDrop';
    if (stamp === 'textured') return 'scallopedCircle';
    return 'mediumCircle';
  }
  if (tool === 'water') {
    if (stamp === 'flat') return 'leafEye';
    if (stamp === 'textured') return 'softStar';
    return 'droplet';
  }
  if (tool === 'waterSurface') {
    if (stamp === 'flat') return 'softStar';
    if (stamp === 'textured') return 'droplet';
    return 'scallopedCircle';
  }

  const hay = `${tool} ${label ?? ''} ${settings?.shaderParams?.proceduralTipId ?? ''}`.toLowerCase();
  if (
    tool === 'splatter' ||
    tool === 'airbrush' ||
    tool === 'rain' ||
    tool === 'sand' ||
    tool === 'snow' ||
    hay.includes('stipple') ||
    hay.includes('dot') ||
    hay.includes('spray') ||
    hay.includes('mist') ||
    hay.includes('spatter')
  ) {
    return 'stippleDots';
  }
  if (hay.includes('knife') || hay.includes('blade') || hay.includes('wedge') || hay.includes('fan')) {
    return 'wedgeTriangle';
  }
  if (hay.includes('highlight') || hay.includes('wide chisel') || hay.includes('broad band')) {
    return 'broadChisel';
  }
  if (hay.includes('chisel') || hay.includes('angle') || hay.includes('italic')) {
    return 'smallChisel';
  }
  if (hay.includes('chalk') || hay.includes('square') || hay.includes('block')) {
    return 'squareBox';
  }
  if (hay.includes('flat') || hay.includes('filbert') || hay.includes('slab')) {
    return 'chamferSquare';
  }
  if (hay.includes('octagon') || hay.includes('worn')) {
    return 'octagon';
  }
  if (
    tool === 'flowers' ||
    tool === 'sparkles' ||
    hay.includes('bloom') ||
    hay.includes('star') ||
    hay.includes('sparkle') ||
    hay.includes('flower')
  ) {
    return 'softStar';
  }
  if (
    tool === 'clouds' ||
    tool === 'smoke' ||
    tool === 'foliage' ||
    tool === 'fur' ||
    hay.includes('cloud') ||
    hay.includes('smoke') ||
    hay.includes('rough') ||
    hay.includes('granulat') ||
    hay.includes('sponge')
  ) {
    return 'scallopedCircle';
  }
  if (tool === 'leaves' || hay.includes('leaf') || hay.includes('calligraph') || hay.includes('sumi')) {
    return 'leafEye';
  }
  if (hay.includes('wash') || hay.includes('wet') || hay.includes('drop') || hay.includes('mop')) {
    return 'droplet';
  }
  if (hay.includes('hatch') || hay.includes('shade') || hay.includes('tooth') || hay.includes('grain')) {
    return 'diagonalHatch';
  }
  if (hay.includes('wide') || hay.includes('bold') || hay.includes('swell')) {
    return 'wideDrop';
  }
  if (hay.includes('nib') || hay.includes('taper') || hay.includes('bamboo') || hay.includes('g-pen')) {
    return 'taperedDrop';
  }
  if (hay.includes('fine') || hay.includes('point') || hay.includes('0.3') || (settings && settings.size <= 4)) {
    return 'smallCircle';
  }
  return 'mediumCircle';
}

export const FamilyToolGlyph: React.FC<{
  family: ToolFamilyId;
  active?: boolean;
  accentColor?: string;
  className?: string;
}> = ({ family, active = false, accentColor, className = 'w-7 h-11' }) => {
  const stroke = active
    ? 'var(--studio-glyph-stroke, currentColor)'
    : 'var(--studio-glyph-stroke-muted, currentColor)';
  const barrel = active
    ? 'var(--studio-glyph-barrel-active, #FFFFFF)'
    : 'var(--studio-glyph-barrel, #F3F4F8)';
  const barrelShade = 'var(--studio-glyph-barrel-shade, rgba(20, 20, 28, 0.09))';
  const ferrule = 'var(--studio-glyph-ferrule, #C8D0DC)';
  const warmWood = '#E8C59B';
  const warmWoodShade = '#CFA06E';
  const brass = '#D8B36A';
  const coral = '#E85D3F';
  const tipRim = 'var(--studio-glyph-tip-rim, rgba(20, 20, 24, 0.55))';
  const sheen = 'var(--studio-glyph-sheen, rgba(255, 255, 255, 0.78))';
  const coloredTipFamily =
    family === 'pastel' || family === 'marker' || family === 'paint' || family === 'acrylic' || family === 'water';
  const tipFill = accentColor && coloredTipFamily ? accentColor : active ? stroke : ferrule;
  const tipStroke = accentColor && coloredTipFamily ? tipRim : stroke;

  // 1. Sharpened Cedar Hexagonal Wood Pencil (distinct wood cone, scalloped collar & graphite core)
  if (family === 'pencil') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Sharp graphite lead tip */}
        <path d="M18 4L15.6 13.5H20.4L18 4Z" fill={stroke} stroke={stroke} strokeWidth="1.2" strokeLinejoin="round" />
        <line x1="17.3" y1="6.5" x2="16.8" y2="12.5" stroke={sheen} strokeWidth="0.8" opacity="0.55" />
        {/* Shaved cedar wood cone */}
        <path
          d="M15.6 13.5L11.8 26.5C13.6 25.2 14.8 26.8 16.2 26.5C17.4 25.2 18.6 25.2 19.8 26.5C21.2 26.8 22.4 25.2 24.2 26.5L20.4 13.5H15.6Z"
          fill={warmWood}
          stroke={stroke}
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        <path d="M19.3 13.5L22.5 25.8L24.2 26.5L20.4 13.5H19.3Z" fill={warmWoodShade} opacity="0.65" />
        {/* Hexagonal lacquered wooden barrel with 3 facets */}
        <path
          d="M11.8 26.5C13.6 25.2 14.8 26.8 16.2 26.5C17.4 25.2 18.6 25.2 19.8 26.5C21.2 26.8 22.4 25.2 24.2 26.5V63H11.8V26.5Z"
          fill={active ? '#FFF5EC' : barrel}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Shaded right facet + highlight left facet */}
        <rect x="20.1" y="26.5" width="4.1" height="36.5" fill={barrelShade} />
        <line x1="15.8" y1="26.4" x2="15.8" y2="63" stroke={stroke} strokeWidth="1.1" opacity="0.45" />
        <line x1="20.2" y1="26.4" x2="20.2" y2="63" stroke={stroke} strokeWidth="1.1" opacity="0.45" />
        <line x1="13.7" y1="29" x2="13.7" y2="60" stroke={sheen} strokeWidth="1.1" opacity="0.7" />
        {/* Gold grade band */}
        <rect x="11.8" y="49" width="12.4" height="4.2" fill={brass} stroke={stroke} strokeWidth="1.1" />
        <line x1="11.8" y1="51.1" x2="24.2" y2="51.1" stroke={stroke} strokeWidth="0.7" opacity="0.4" />
      </svg>
    );
  }

  // 2. Technical Drafting Pen / Rapidograph (stepped capillary needle, knurled grip, red caliber ring & metal clip)
  if (family === 'rotring') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Ultra-fine stepped capillary needle tip */}
        <line x1="18" y1="3.5" x2="18" y2="9.5" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        <rect x="16.4" y="9.5" width="3.2" height="5" rx="0.5" fill={ferrule} stroke={stroke} strokeWidth="1.2" />
        <path d="M14.8 14.5H21.2L22.6 22H13.4L14.8 14.5Z" fill={ferrule} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        {/* Knurled cross-hatched grip section */}
        <rect x="12.8" y="22" width="10.4" height="9" fill={ferrule} stroke={stroke} strokeWidth="1.4" />
        <path
          d="M13 24.2H23M13 26.5H23M13 28.8H23M15.4 22V31M18 22V31M20.6 22V31"
          stroke={stroke}
          strokeWidth="0.75"
          opacity="0.48"
        />
        {/* Iconic crimson technical caliber ring */}
        <rect x="12.8" y="31" width="10.4" height="3.5" fill={coral} stroke={stroke} strokeWidth="1.1" />
        {/* Sleek cylindrical technical barrel */}
        <rect x="12.8" y="34.5" width="10.4" height="29" rx="1" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <rect x="19.6" y="34.5" width="3.6" height="29" fill={barrelShade} />
        <line x1="15.1" y1="36.5" x2="15.1" y2="61.5" stroke={sheen} strokeWidth="1.1" opacity="0.65" />
        {/* Precision stamped spring clip */}
        <path d="M23.2 37H26.4V51.5L24.8 53.5L23.2 51.5V37Z" fill={ferrule} stroke={stroke} strokeWidth="1.25" strokeLinejoin="round" />
      </svg>
    );
  }

  // 3. Engraved Steel Fountain / Dip Nib (flared shoulders, split tines, heart breather hole & ornate collar)
  if (family === 'ink') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Sculpted pointed steel nib with shoulder wings */}
        <path
          d="M18 4C16.2 11.5 13 16.8 10.6 22.8C10 24.4 10.6 26.6 12.2 28.5L13.5 34.5H22.5L23.8 28.5C25.4 26.6 26 24.4 25.4 22.8C23 16.8 19.8 11.5 18 4Z"
          fill={ferrule}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Shaded right tine */}
        <path d="M18 4C19.8 11.5 23 16.8 25.4 22.8C26 24.4 25.4 26.6 23.8 28.5L22.5 34.5H18V4Z" fill={barrelShade} />
        {/* Center ink slit + breather hole + nib engraving */}
        <line x1="18" y1="4.8" x2="18" y2="21.2" stroke={stroke} strokeWidth="1.35" />
        <circle cx="18" cy="22.8" r="2.1" fill={stroke} />
        <path d="M13.2 24.5C14.4 23.2 15.2 23.2 15.6 24.5M20.4 24.5C20.8 23.2 21.6 23.2 22.8 24.5" stroke={stroke} strokeWidth="0.95" strokeLinecap="round" opacity="0.55" />
        {/* Gold/brass stepped nib collar */}
        <rect x="12.2" y="34.5" width="11.6" height="5.5" rx="1" fill={brass} stroke={stroke} strokeWidth="1.4" />
        <line x1="12.2" y1="37.2" x2="23.8" y2="37.2" stroke={stroke} strokeWidth="0.9" opacity="0.45" />
        {/* Contoured lacquered dip pen body */}
        <path d="M12.2 40H23.8C24.8 47 24.8 55 24 63.5H12C11.2 55 11.2 47 12.2 40Z" fill={barrel} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="14.6" y1="42.5" x2="14.1" y2="61" stroke={sheen} strokeWidth="1.25" strokeLinecap="round" opacity="0.65" />
      </svg>
    );
  }

  // 4. Studio Chisel Alcohol Marker (angled 3D beveled felt tip, stepped collar, broad grip & color cap band)
  if (family === 'marker') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Beveled chisel felt nib with 3D facet */}
        <path
          d="M12 15.2L22.2 7.2L24.5 9.2V21.5H12V15.2Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M12 15.2L22.2 7.2L24.5 9.2L14.5 17.2L12 15.2Z" fill={sheen} opacity="0.42" />
        <line x1="14.5" y1="17.2" x2="24.5" y2="9.2" stroke={tipStroke} strokeWidth="1" opacity="0.45" />
        {/* Stepped plastic collar */}
        <path d="M10.2 21.5H25.8L26.8 28.5H9.2L10.2 21.5Z" fill={ferrule} stroke={stroke} strokeWidth="1.45" strokeLinejoin="round" />
        {/* Chunky Copic-style rectangular marker barrel */}
        <rect x="8.8" y="28.5" width="18.4" height="35" rx="2.4" fill={barrel} stroke={stroke} strokeWidth="1.55" />
        <rect x="22.4" y="28.5" width="4.8" height="35" rx="1.5" fill={barrelShade} />
        {/* Bold color-coded swatch band + tip badge */}
        <rect x="8.8" y="34.5" width="18.4" height="7" fill={tipFill} opacity={accentColor ? 0.92 : 0.72} stroke={stroke} strokeWidth="1.15" />
        <path d="M13 47H23M13 50.5H19.5" stroke={stroke} strokeWidth="1.1" strokeLinecap="round" opacity="0.38" />
        <line x1="11.6" y1="30.5" x2="11.6" y2="61" stroke={sheen} strokeWidth="1.35" strokeLinecap="round" opacity="0.58" />
      </svg>
    );
  }

  // 5. Japanese Calligraphy Fude Brush Pen (long supple ink-soaked hair tuft, ringed grip & lacquered taper)
  if (family === 'penBrush') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Long tapering flexible ink brush hair tip */}
        <path
          d="M18 3.5C15.5 11.5 13.8 18.5 14.3 25.5H21.7C22.2 18.5 20.5 11.5 18 3.5Z"
          fill={stroke}
          stroke={stroke}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Fine ink-bristle specular hair streaks */}
        <path d="M16.7 10.5C16.1 15 15.9 19.5 16.2 24" stroke={sheen} strokeWidth="1" strokeLinecap="round" opacity="0.7" />
        <path d="M19.4 13.5C19.8 17.5 19.8 21 19.5 24" stroke={sheen} strokeWidth="0.75" strokeLinecap="round" opacity="0.4" />
        {/* Ribbed grip collar + gold ring */}
        <path d="M13.5 25.5H22.5L23.2 33.5H12.8L13.5 25.5Z" fill={ferrule} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        <line x1="13.2" y1="28.3" x2="22.8" y2="28.3" stroke={stroke} strokeWidth="0.9" opacity="0.5" />
        <line x1="13" y1="30.8" x2="23" y2="30.8" stroke={stroke} strokeWidth="0.9" opacity="0.5" />
        <rect x="12.6" y="33.5" width="10.8" height="3.2" fill={brass} stroke={stroke} strokeWidth="1.15" />
        {/* Sleek sumi pen body */}
        <path d="M12.6 36.7H23.4L24.2 63.5H11.8L12.6 36.7Z" fill={barrel} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="14.9" y1="39.5" x2="14.4" y2="61" stroke={sheen} strokeWidth="1.15" opacity="0.6" />
      </svg>
    );
  }

  // 6. Oil / Acrylic Filbert-Flat Bristle Brush (splayed bristle notches, textured hair lines & double-crimped ferrule)
  if (family === 'paint' || family === 'acrylic') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Flat-filbert bristle head with tactile split tips */}
        <path
          d="M11.6 10.5C12.2 6.8 14.8 5 18 4.8C21.2 5 23.8 6.8 24.4 10.5L23.4 28.5H12.6L11.6 10.5Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        {/* Individual hog-bristle grooves & paint-dipped tip */}
        <path d="M14.4 7.5L14.8 27.5M17.2 6.5V27.5M20 7.2L19.8 27.5M22.2 9.2L21.8 27.5" stroke={stroke} strokeWidth="0.95" strokeLinecap="round" opacity="0.48" />
        <path d="M12.3 14.5C15 16.2 21 16.2 23.7 14.5" stroke={sheen} strokeWidth="1.1" opacity="0.55" />
        {/* Double-crimped metallic ferrule */}
        <rect x="12.2" y="28.5" width="11.6" height="11.5" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.45" />
        <line x1="12.2" y1="32.2" x2="23.8" y2="32.2" stroke={stroke} strokeWidth="1.1" opacity="0.55" />
        <line x1="12.2" y1="36.2" x2="23.8" y2="36.2" stroke={stroke} strokeWidth="1.1" opacity="0.55" />
        <circle cx="15.4" cy="34.2" r="0.85" fill={stroke} opacity="0.45" />
        <circle cx="20.6" cy="34.2" r="0.85" fill={stroke} opacity="0.45" />
        {/* Contoured painterly wooden handle */}
        <path d="M12.4 40H23.6C24.2 46 23.2 55 22 63.5H14C12.8 55 11.8 46 12.4 40Z" fill={barrel} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="15" y1="42.5" x2="15.5" y2="61" stroke={sheen} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      </svg>
    );
  }

  // 7. Artist Soft Pastel Stick (crumbly diagonal chalk tip, floating dust flecks & jagged torn paper wrapper)
  if (family === 'pastel') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Pastel dust specks */}
        <circle cx="9.2" cy="10.2" r="1.1" fill={tipFill} opacity="0.75" />
        <circle cx="27.2" cy="12.4" r="0.95" fill={tipFill} opacity="0.68" />
        <circle cx="25.8" cy="6.2" r="0.8" fill={tipFill} opacity="0.55" />
        {/* Angled broken pastel stick */}
        <path
          d="M11.2 12.8L24.8 7.5V29.5L21.5 27.2L18 29.8L14.5 27.4L11.2 29.5V12.8Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Chalk texture hatch & highlight */}
        <path d="M13.5 16L17.2 14M15.2 21.5L20.8 18.8M19.5 12.2L22.6 10.8" stroke={sheen} strokeWidth="1.2" strokeLinecap="round" opacity="0.72" />
        {/* Torn jagged paper sleeve wrapper */}
        <path
          d="M10.2 29.5L14.5 27.4L18 29.8L21.5 27.2L25.8 29.5V62.5C25.8 63.2 25.2 63.8 24.4 63.8H11.6C10.8 63.8 10.2 63.2 10.2 62.5V29.5Z"
          fill={barrel}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <rect x="10.2" y="37" width="15.6" height="5.5" fill={tipFill} opacity="0.28" />
        <line x1="10.2" y1="37" x2="25.8" y2="37" stroke={stroke} strokeWidth="1.1" opacity="0.5" />
        <line x1="10.2" y1="42.5" x2="25.8" y2="42.5" stroke={stroke} strokeWidth="1.1" opacity="0.5" />
        <line x1="13" y1="32" x2="13" y2="60.5" stroke={sheen} strokeWidth="1.2" opacity="0.55" />
      </svg>
    );
  }

  // 8. Compressed Vine Charcoal Stick (raw chipped dark block, fibrous grain & smudged kraft collar)
  if (family === 'charcoal') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Raw dust crumbs */}
        <circle cx="9.6" cy="14" r="1.05" fill={stroke} opacity="0.65" />
        <circle cx="26.8" cy="9.5" r="1.15" fill={stroke} opacity="0.55" />
        <circle cx="11.2" cy="7.5" r="0.8" fill={stroke} opacity="0.45" />
        {/* Chipped jagged dark charcoal head */}
        <path
          d="M12 10.5L16.5 6.8L20.5 8.2L24 6V24.5H12V10.5Z"
          fill={stroke}
          stroke={stroke}
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        <path d="M14.2 13L18.2 11.2M15.8 18.2L21.6 15.8" stroke={sheen} strokeWidth="1" strokeLinecap="round" opacity="0.5" />
        {/* Torn protective wrap */}
        <path
          d="M11 24.5L14.5 22.8L18.2 24.8L21.6 22.8L25 24.5V62.5C25 63.2 24.4 63.8 23.6 63.8H12.4C11.6 63.8 11 63.2 11 62.5V24.5Z"
          fill={barrel}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <rect x="20.8" y="24.5" width="4.2" height="39.3" fill={barrelShade} />
        <path d="M11 33.5H25M11 37.5H25M14.5 45.5H21.5" stroke={stroke} strokeWidth="1.15" strokeLinecap="round" opacity="0.48" />
      </svg>
    );
  }

  // 9. Dual-Action Studio Airbrush (atomized spray cone, needle crown, top trigger lever & gravity paint cup)
  if (family === 'airbrush') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Atomized mist spray cone */}
        <circle cx="18" cy="4.2" r="1.4" fill={active ? coral : stroke} opacity="0.92" />
        <circle cx="13.2" cy="6.6" r="1.05" fill={stroke} opacity="0.65" />
        <circle cx="22.8" cy="6.6" r="1.05" fill={stroke} opacity="0.65" />
        <circle cx="9.8" cy="3.8" r="0.8" fill={stroke} opacity="0.4" />
        <circle cx="26.2" cy="3.8" r="0.8" fill={stroke} opacity="0.4" />
        <circle cx="15.5" cy="9.5" r="0.85" fill={stroke} opacity="0.55" />
        <circle cx="20.5" cy="9.5" r="0.85" fill={stroke} opacity="0.55" />
        {/* Crown nozzle cap + needle */}
        <line x1="18" y1="10.2" x2="18" y2="14.5" stroke={stroke} strokeWidth="1.35" strokeLinecap="round" />
        <path d="M15.8 14.5H20.2L21.8 24H14.2L15.8 14.5Z" fill={ferrule} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        {/* Gravity-feed side color cup */}
        <path d="M21.8 27H28.4L27.2 35.5H21.8V27Z" fill={accentColor || ferrule} fillOpacity={accentColor ? 0.72 : 0.9} stroke={stroke} strokeWidth="1.35" strokeLinejoin="round" />
        <line x1="21.8" y1="27" x2="29" y2="27" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        {/* Airbrush chrome body + dual-action lever */}
        <rect x="13.5" y="24" width="9" height="12" rx="1.2" fill={ferrule} stroke={stroke} strokeWidth="1.45" />
        <path d="M13.5 31H10.2V34.5H13.5" fill={coral} stroke={stroke} strokeWidth="1.25" strokeLinejoin="round" />
        {/* Rear handle & knurled air valve */}
        <rect x="14.4" y="36" width="7.2" height="27.5" rx="2" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="16.4" y1="38.5" x2="16.4" y2="61" stroke={sheen} strokeWidth="1.15" opacity="0.65" />
      </svg>
    );
  }

  // 10. Watercolor Squirrel-Hair Mop Quill Brush (plump wet teardrop belly, glistening water drop & 3-wrap wire quill)
  if (family === 'water') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Plump full-bellied mop tuft */}
        <path
          d="M18 4.2C11.8 11.2 9.2 18.6 10.8 25.6C11.6 29.2 12.6 31.2 13.2 33H22.8C23.4 31.2 24.4 29.2 25.2 25.6C26.8 18.6 24.2 11.2 18 4.2Z"
          fill={tipFill}
          fillOpacity={accentColor ? 0.84 : 0.62}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Wet water sheen highlight + glistening hanging droplet */}
        <path d="M15.2 12C13.2 16 12.8 20.5 13.6 25" stroke={sheen} strokeWidth="1.55" strokeLinecap="round" opacity="0.88" />
        <circle cx="15.8" cy="27.5" r="1.2" fill={sheen} opacity="0.85" />
        {/* Signature wire-bound translucent quill collar (3 distinct horizontal brass wire wraps) */}
        <path d="M12.6 33H23.4L22.6 42.5H13.4L12.6 33Z" fill={ferrule} stroke={stroke} strokeWidth="1.45" strokeLinejoin="round" />
        <line x1="12.7" y1="35.6" x2="23.3" y2="35.6" stroke={brass} strokeWidth="1.65" />
        <line x1="12.9" y1="38.2" x2="23.1" y2="38.2" stroke={brass} strokeWidth="1.65" />
        <line x1="13.1" y1="40.6" x2="22.9" y2="40.6" stroke={brass} strokeWidth="1.4" />
        {/* Classic tapered wooden watercolor handle */}
        <path d="M13.4 42.5H22.6L20.8 63.5H15.2L13.4 42.5Z" fill={barrel} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="15.6" y1="45" x2="16.4" y2="61" stroke={sheen} strokeWidth="1.15" opacity="0.6" />
      </svg>
    );
  }

  // 11. Halftone / Texture Pattern Roller
  if (family === 'patterns') {
    const dotFill = active ? '#FFFFFF' : barrel;
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <rect x="8.5" y="7" width="19" height="25" rx="3" fill={stroke} stroke={stroke} strokeWidth="1.4" />
        {[12, 18, 24, 29].map((cy, idx) => (
          <React.Fragment key={cy}>
            <circle cx="13" cy={cy} r={idx % 2 === 0 ? '1.6' : '1.15'} fill={dotFill} />
            <circle cx="18" cy={cy} r={idx % 2 === 0 ? '1.15' : '1.6'} fill={dotFill} />
            <circle cx="23" cy={cy} r={idx % 2 === 0 ? '1.6' : '1.15'} fill={dotFill} />
          </React.Fragment>
        ))}
        <path d="M18 32V38M12 38H24" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        <rect x="14.5" y="38" width="7" height="25.5" rx="2" fill={barrel} stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }

  // 12. Spiral Rolled Paper Blending Stump / Tortillon
  if (family === 'smudge') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 5L24.8 29.5L22.6 63.5H13.4L11.2 29.5L18 5Z"
          fill={barrel}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        {/* Graphite-smudged soft paper tip */}
        <path d="M18 5L21.3 17.5C19.5 18.8 16.5 18.8 14.7 17.5L18 5Z" fill={active ? coral : stroke} opacity="0.82" />
        {/* Tightly coiled diagonal paper wrap seams */}
        <path
          d="M13 24.5L22.8 20.5M11.6 31.5L24.4 26.5M12.1 40.5L23.9 35.5M12.7 49.5L23.3 44.5M13.2 57.5L22.8 53"
          stroke={stroke}
          strokeWidth="1.05"
          strokeLinecap="round"
          opacity="0.48"
        />
        <line x1="14.4" y1="31" x2="15.1" y2="60.5" stroke={sheen} strokeWidth="1.15" opacity="0.6" />
      </svg>
    );
  }

  // 13. Two-Tone Beveled Vinyl Block Eraser in Protective Sleeve
  if (family === 'eraser') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        {/* Beveled rubber block (soft coral-blush vinyl + angled bevel side) */}
        <path
          d="M9.5 14.5L20.5 8.5L26.5 12.8V31H9.5V14.5Z"
          fill={active ? '#F7B7A8' : '#E8D6D0'}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M20.5 8.5L26.5 12.8V31H20.5V8.5Z" fill={ferrule} opacity="0.72" />
        <path d="M20.5 8.5V31" stroke={stroke} strokeWidth="1.2" opacity="0.55" />
        {/* Protective cardboard sleeve with thumb notch */}
        <path
          d="M8.8 31H14.5C15.6 33.4 20.4 33.4 21.5 31H27.2V62C27.2 63 26.4 63.8 25.4 63.8H10.6C9.6 63.8 8.8 63 8.8 62V31Z"
          fill={barrel}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <rect x="8.8" y="38.5" width="18.4" height="5" fill={active ? coral : stroke} opacity="0.16" />
        <line x1="8.8" y1="38.5" x2="27.2" y2="38.5" stroke={stroke} strokeWidth="1.15" opacity="0.5" />
        <line x1="12" y1="45" x2="12" y2="60.5" stroke={sheen} strokeWidth="1.25" opacity="0.6" />
      </svg>
    );
  }

  // 14. Studio FX / Sparkle Brush Wand
  if (family === 'fx') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 4.8L20.8 13L29 15.8L20.8 18.6L18 26.8L15.2 18.6L7 15.8L15.2 13L18 4.8Z"
          fill={active ? '#F5B841' : '#F3D27A'}
          stroke={stroke}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <circle cx="27.2" cy="8.8" r="2.1" fill={coral} opacity="0.85" />
        <circle cx="8.8" cy="23.5" r="1.7" fill={stroke} opacity="0.7" />
        <circle cx="10.2" cy="8.2" r="1.1" fill={stroke} opacity="0.55" />
        <rect x="15.2" y="29.5" width="5.6" height="34" rx="1.6" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="15.2" y1="36" x2="20.8" y2="36" stroke={brass} strokeWidth="1.6" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
      <path
        d="M6 24C6 22.3 7.3 21 9 21H15.2L18 24.5H27C28.7 24.5 30 25.8 30 27.5V43C30 44.7 28.7 46 27 46H9C7.3 46 6 44.7 6 43V24Z"
        fill={barrel}
        stroke={stroke}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M18 30.5V40.5M13 35.5H23" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
};

export const TipShapeGlyph: React.FC<{
  kind: TipGlyphKind;
  active?: boolean;
  className?: string;
}> = ({ kind, active = false, className = 'w-[22px] h-[22px]' }) => {
  const uid = React.useId();
  const clipId = `hc-clip-${uid.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const fill = active ? 'currentColor' : 'none';
  const stroke = 'currentColor';
  const sw = active ? 1.4 : 1.55;

  if (kind === 'filledDot') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="3.4" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'smallCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="3.4" stroke={stroke} strokeWidth={sw} fill={fill} />
      </svg>
    );
  }
  if (kind === 'mediumCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="6" stroke={stroke} strokeWidth={sw} fill={fill} />
      </svg>
    );
  }
  if (kind === 'largeCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="8.4" stroke={stroke} strokeWidth={sw} fill={fill} />
      </svg>
    );
  }
  if (kind === 'chamferSquare') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M8.8 6H15.2L18 8.8V15.2L15.2 18H8.8L6 15.2V8.8L8.8 6Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'squareBox') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect
          x="6.2"
          y="6.2"
          width="11.6"
          height="11.6"
          rx="1"
          stroke={stroke}
          strokeWidth={sw}
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'smallChisel') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M10.2 8.2H16L13.8 15.8H8L10.2 8.2Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'broadChisel') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M9.6 5.2H18.2L14.4 18.8H5.8L9.6 5.2Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'octagon') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 4.8L17.1 6.9L19.2 12L17.1 17.1L12 19.2L6.9 17.1L4.8 12L6.9 6.9L12 4.8Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'taperedDrop') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M4.2 12L15.4 8.2C17.8 7.6 19.8 9.4 19.8 12C19.8 14.6 17.8 16.4 15.4 15.8L4.2 12Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'wideDrop') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M3.2 12L13.6 6.4C17.2 5.2 20.6 7.9 20.6 12C20.6 16.1 17.2 18.8 13.6 17.6L3.2 12Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'wideDropRight') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M20.8 12L10.4 6.4C6.8 5.2 3.4 7.9 3.4 12C3.4 16.1 6.8 18.8 10.4 17.6L20.8 12Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'leafEye') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M3.2 12C6.4 7.6 17.6 7.6 20.8 12C17.6 16.4 6.4 16.4 3.2 12Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'droplet') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 4.2C12 4.2 17.8 11.2 17.8 14.6C17.8 17.8 15.2 20 12 20C8.8 20 6.2 17.8 6.2 14.6C6.2 11.2 12 4.2 12 4.2Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'softStar') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 4L14.2 6.8L17.7 6.3L17.2 9.8L20 12L17.2 14.2L17.7 17.7L14.2 17.2L12 20L9.8 17.2L6.3 17.7L6.8 14.2L4 12L6.8 9.8L6.3 6.3L9.8 6.8L12 4Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'scallopedCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 4.6C13.6 4.6 14.4 5.5 15.8 5.9C17.2 6.3 18.2 7.2 18.6 8.6C19 10 19.6 10.6 19.6 12C19.6 13.4 18.9 14.2 18.5 15.6C18.1 17 17.1 17.9 15.7 18.3C14.3 18.7 13.5 19.5 12 19.5C10.5 19.5 9.6 18.7 8.3 18.3C6.9 17.9 5.9 16.9 5.5 15.5C5.1 14.1 4.4 13.4 4.4 12C4.4 10.6 5.1 9.9 5.5 8.5C5.9 7.1 6.9 6.2 8.3 5.8C9.7 5.4 10.4 4.6 12 4.6Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'wedgeTriangle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M3.6 12L20 7.2V16.8L3.6 12Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'diagonalHatch') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6.8 11.4L11.4 6.8M5.8 15.6L15.6 5.8M8.4 18.2L18.2 8.4M12.6 18.4L18.4 12.6"
          stroke={stroke}
          strokeWidth={active ? 2 : 1.65}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 'tallDroplet') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 2.8C12 2.8 16.2 10.6 16.2 14.9C16.2 18.2 14.4 20.6 12 20.6C9.6 20.6 7.8 18.2 7.8 14.9C7.8 10.6 12 2.8 12 2.8Z"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinejoin="round"
          fill={fill}
        />
      </svg>
    );
  }
  if (kind === 'hatchedCircle') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <circle cx="12" cy="12" r="7.8" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} stroke={stroke} strokeWidth="1.45" strokeLinecap="round">
          <path d="M4 10L10 4M4 14.5L14.5 4M4 19L19 4M7 20L20 7M11.5 20L20 11.5M16 20L20 16" />
        </g>
      </svg>
    );
  }
  if (kind === 'doubleSquares') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="5" y="5" width="9.5" height="9.5" rx="2" stroke={stroke} strokeWidth={sw} fill="none" />
        <rect x="9.5" y="9.5" width="9.5" height="9.5" rx="2" stroke={stroke} strokeWidth={sw} fill={active ? 'currentColor' : 'none'} fillOpacity="0.22" />
      </svg>
    );
  }
  if (kind === 'dottedCluster') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        <circle cx="12" cy="6.6" r="1.35" fill="currentColor" />
        <circle cx="12" cy="17.4" r="1.35" fill="currentColor" />
        <circle cx="6.8" cy="12" r="1.35" fill="currentColor" />
        <circle cx="17.2" cy="12" r="1.35" fill="currentColor" />
        <circle cx="8.3" cy="8.3" r="1.15" fill="currentColor" opacity="0.82" />
        <circle cx="15.7" cy="8.3" r="1.15" fill="currentColor" opacity="0.82" />
        <circle cx="8.3" cy="15.7" r="1.15" fill="currentColor" opacity="0.82" />
        <circle cx="15.7" cy="15.7" r="1.15" fill="currentColor" opacity="0.82" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="7.4" r="2.1" stroke={stroke} strokeWidth={sw} fill={fill} />
      <circle cx="7.4" cy="15.8" r="2.1" stroke={stroke} strokeWidth={sw} fill={fill} />
      <circle cx="16.6" cy="15.8" r="2.1" stroke={stroke} strokeWidth={sw} fill={fill} />
    </svg>
  );
};

export const AbcFontBadge: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <div
    className={`rounded-xl border border-current/15 flex flex-col items-center justify-center leading-none select-none shrink-0 ${className}`}
    aria-hidden="true"
  >
    <span className="text-[13px] font-bold tracking-tight">Abc</span>
  </div>
);
