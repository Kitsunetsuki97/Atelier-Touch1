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
    : 'var(--studio-glyph-barrel, #F2F4F8)';
  const ferrule = 'var(--studio-glyph-ferrule, #CFD5E0)';
  const tipRim = 'var(--studio-glyph-tip-rim, rgba(20, 20, 24, 0.42))';
  const sheen = 'var(--studio-glyph-sheen, rgba(255, 255, 255, 0.65))';
  const coloredTipFamily =
    family === 'pastel' || family === 'marker' || family === 'paint' || family === 'water';
  const tipFill = accentColor && coloredTipFamily ? accentColor : active ? stroke : ferrule;
  const tipStroke = accentColor && coloredTipFamily ? tipRim : stroke;

  if (family === 'pencil') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path d="M18 4L18 11" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
        <path d="M16.2 11H19.8L20.8 18H15.2L16.2 11Z" fill={stroke} />
        <path d="M15.2 18L12.6 26H23.4L20.8 18H15.2Z" fill={barrel} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="12.6" y="26" width="10.8" height="10" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <path d="M12.6 29.5H23.4M12.6 32.5H23.4" stroke={stroke} strokeWidth="1" opacity="0.5" />
        <rect x="12.6" y="36" width="10.8" height="28" rx="0.8" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="16.2" y1="36" x2="16.2" y2="64" stroke={stroke} strokeWidth="1" opacity="0.35" />
        <line x1="19.8" y1="36" x2="19.8" y2="64" stroke={stroke} strokeWidth="1" opacity="0.35" />
        <line x1="14.4" y1="38" x2="14.4" y2="62" stroke={sheen} strokeWidth="1.1" opacity="0.5" />
        <path d="M23.4 40H26.2V53H23.4" fill={ferrule} stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }

  if (family === 'rotring') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <line x1="18" y1="3.5" x2="18" y2="11" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        <rect x="16" y="11" width="4" height="5" fill={stroke} rx="0.6" />
        <path d="M14.5 16H21.5L22.5 23H13.5L14.5 16Z" fill={ferrule} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="13" y="23" width="10" height="7.5" fill={ferrule} stroke={stroke} strokeWidth="1.4" />
        <path d="M13 25.5H23M13 28H23" stroke={stroke} strokeWidth="0.9" opacity="0.55" />
        <rect x="13" y="30.5" width="10" height="3.2" fill={active ? '#E85D3F' : stroke} />
        <rect x="13" y="33.7" width="10" height="30.3" rx="0.9" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="15.3" y1="36" x2="15.3" y2="62" stroke={sheen} strokeWidth="1.1" opacity="0.5" />
        <path d="M23 36.5H25.8V52H23" fill={ferrule} stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }

  if (family === 'ink') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 5C15.5 14 11 20 11 25C11 29.5 13 33 13.8 36H22.2C23 33 25 29.5 25 25C25 20 20.5 14 18 5Z"
          fill={ferrule}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <line x1="18" y1="5.5" x2="18" y2="21.5" stroke={stroke} strokeWidth="1.4" />
        <circle cx="18" cy="23.5" r="2" fill={stroke} />
        <rect x="12.4" y="36" width="11.2" height="6" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <path d="M12.4 42H23.6L24.4 64H11.6L12.4 42Z" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="14.8" y1="44" x2="14.2" y2="62" stroke={sheen} strokeWidth="1.2" opacity="0.5" />
      </svg>
    );
  }

  if (family === 'marker') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M12.5 15L23.5 8V22H12.5V15Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <line x1="14.8" y1="15.2" x2="20.8" y2="11.4" stroke={sheen} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <rect x="10.5" y="22" width="15" height="7" rx="1.5" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <rect x="9.5" y="29" width="17" height="35" rx="2" fill={barrel} stroke={stroke} strokeWidth="1.6" />
        <rect x="12" y="36" width="12" height="4.5" rx="1" fill={tipFill} stroke={tipStroke} strokeWidth="0.6" opacity={accentColor ? 0.95 : 0.72} />
        <line x1="12.2" y1="44" x2="12.2" y2="61" stroke={sheen} strokeWidth="1.3" strokeLinecap="round" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'penBrush') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 4C16.8 14 15.2 21 15 27H21C20.8 21 19.2 14 18 4Z"
          fill={active ? stroke : ferrule}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <rect x="13.5" y="27" width="9" height="8" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <path d="M13 35H23L24 64H12L13 35Z" fill={barrel} stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }

  if (family === 'paint' || family === 'acrylic') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 4C15.2 10.5 12 16 12.6 22C13 26.2 13.8 29 14 31H22C22.2 29 23 26.2 23.4 22C24 16 20.8 10.5 18 4Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M16.2 11C15.2 14.5 14.8 18 15 21.5" stroke={sheen} strokeWidth="1.1" strokeLinecap="round" opacity="0.65" />
        <rect x="13" y="31" width="10" height="10" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <line x1="13" y1="34.5" x2="23" y2="34.5" stroke={stroke} strokeWidth="1.1" opacity="0.45" />
        <path d="M13 41H23L22.2 64H13.8L13 41Z" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <line x1="15.3" y1="43" x2="15.6" y2="62" stroke={sheen} strokeWidth="1.1" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'pastel') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M11.5 11.5L24.5 7.5V27H11.5V11.5Z"
          fill={tipFill}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M14.5 16L17.5 14M15.5 22L20.5 19" stroke={sheen} strokeWidth="1.2" opacity="0.7" strokeLinecap="round" />
        <rect x="10.5" y="27" width="15" height="37" rx="1.5" fill={barrel} stroke={stroke} strokeWidth="1.6" />
        <line x1="10.5" y1="34" x2="25.5" y2="34" stroke={stroke} strokeWidth="1.2" opacity="0.45" />
        <line x1="13.2" y1="37" x2="13.2" y2="61" stroke={sheen} strokeWidth="1.2" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'charcoal') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M12.5 9L23.5 6.5V22H12.5V9Z"
          fill={active ? stroke : ferrule}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <line x1="15.5" y1="12" x2="20" y2="10.8" stroke={sheen} strokeWidth="1" opacity="0.55" />
        <rect x="11" y="22" width="14" height="42" rx="1.4" fill={barrel} stroke={stroke} strokeWidth="1.6" />
        <path d="M11 31H25M11 35H25" stroke={stroke} strokeWidth="1.1" opacity="0.45" />
        <line x1="13.8" y1="25" x2="13.8" y2="61" stroke={sheen} strokeWidth="1.1" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'airbrush') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <circle cx="18" cy="5.5" r="1.4" fill={active ? '#E85D3F' : stroke} opacity="0.9" />
        <circle cx="13.5" cy="9" r="1" fill={stroke} opacity="0.65" />
        <circle cx="22.5" cy="9" r="1" fill={stroke} opacity="0.65" />
        <circle cx="11" cy="5" r="0.8" fill={stroke} opacity="0.45" />
        <circle cx="25" cy="5" r="0.8" fill={stroke} opacity="0.45" />
        <path d="M16 14H20L21.8 25H14.2L16 14Z" fill={ferrule} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="12.5" y="25" width="11" height="8" rx="1.2" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <rect x="14.5" y="33" width="7" height="31" rx="2" fill={barrel} stroke={stroke} strokeWidth="1.5" />
        <rect x="21.5" y="36" width="4" height="8" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.2" />
        <line x1="16.4" y1="35" x2="16.4" y2="61" stroke={sheen} strokeWidth="1.1" opacity="0.5" />
      </svg>
    );
  }

  if (family === 'water') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 5C12.8 11.5 10.2 18.8 11.5 25.5C12.2 29 13 31.2 13.4 33H22.6C23 31.2 23.8 29 24.5 25.5C25.8 18.8 23.2 11.5 18 5Z"
          fill={tipFill}
          fillOpacity={accentColor ? 0.82 : 0.45}
          stroke={tipStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M15.4 13C13.8 16.5 13.4 20.5 14 24.5" stroke={sheen} strokeWidth="1.3" strokeLinecap="round" opacity="0.75" />
        <rect x="12.6" y="33" width="10.8" height="8" rx="1" fill={ferrule} stroke={stroke} strokeWidth="1.5" />
        <path d="M12.6 41H23.4L21.5 64H14.5L12.6 41Z" fill={barrel} stroke={stroke} strokeWidth="1.5" />
      </svg>
    );
  }

  if (family === 'patterns') {
    const dotFill = active ? '#FFFFFF' : barrel;
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <rect x="9.5" y="6" width="17" height="52" rx="1.5" fill={stroke} />
        {[12, 18, 24, 30, 36, 42, 48, 54].map((cy) => (
          <React.Fragment key={cy}>
            <circle cx="13.5" cy={cy} r="1.45" fill={dotFill} />
            <circle cx="18" cy={cy} r="1.45" fill={dotFill} opacity={cy % 12 === 0 ? 0.95 : 0.72} />
            <circle cx="22.5" cy={cy} r="1.45" fill={dotFill} />
          </React.Fragment>
        ))}
      </svg>
    );
  }

  if (family === 'smudge') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 6L24.5 29L22.5 64H13.5L11.5 29L18 6Z"
          fill={barrel}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M18 6L21 17H15L18 6Z" fill={active ? '#E85D3F' : stroke} opacity="0.82" />
        <path d="M12.2 29H23.8M13.2 42L22.8 36M13.5 52L22.5 46" stroke={stroke} strokeWidth="1" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'eraser') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M9.5 14L20.5 9L26.5 13V31H9.5V14Z"
          fill={ferrule}
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M20.5 9V31" stroke={stroke} strokeWidth="1.1" opacity="0.45" />
        <rect x="9" y="31" width="18" height="33" rx="2" fill={barrel} stroke={stroke} strokeWidth="1.6" />
        <line x1="9" y1="38" x2="27" y2="38" stroke={stroke} strokeWidth="1.2" opacity="0.5" />
        <line x1="12" y1="41" x2="12" y2="61" stroke={sheen} strokeWidth="1.2" opacity="0.45" />
      </svg>
    );
  }

  if (family === 'fx') {
    return (
      <svg viewBox="0 0 36 64" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 6L20.4 13.4L27.8 15.8L20.4 18.2L18 25.6L15.6 18.2L8.2 15.8L15.6 13.4L18 6Z"
          fill={active ? '#F5B841' : ferrule}
          stroke={stroke}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="26.5" cy="9.5" r="2" fill={stroke} opacity="0.8" />
        <circle cx="9.5" cy="23.5" r="1.6" fill={stroke} opacity="0.7" />
        <path d="M16 29H20V64H16V29Z" fill={barrel} stroke={stroke} strokeWidth="1.5" />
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
