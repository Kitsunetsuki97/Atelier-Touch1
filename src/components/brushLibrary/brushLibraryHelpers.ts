import {
  BRUSH_TOOLS,
  BrushLibraryExportPayload,
  BrushToolType,
  CustomBrushPreset,
  ToolSettings,
} from "../../types/studio";

export type UtilityToolType = 'blend' | 'eraser' | 'fill';
export const UTILITY_TOOLS: UtilityToolType[] = ['blend', 'eraser', 'fill'];

export type ToolboxPaneId = 'recent' | 'pinned' | 'tools' | string;
export type CompactCategoryId = 'pinned' | 'recent' | 'sketch' | 'ink' | 'paint' | 'wash' | 'fx';

export const COMPACT_CATEGORY_TABS: { id: CompactCategoryId; label: string }[] = [
  { id: 'pinned', label: '★' },
  { id: 'recent', label: 'Recents' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'ink', label: 'Ink' },
  { id: 'paint', label: 'Paint' },
  { id: 'wash', label: 'Wash' },
  { id: 'fx', label: 'FX' },
];

export const classifyBrushCategory = (
  baseTool: BrushToolType,
  label: string,
  setName = ''
): Exclude<CompactCategoryId, 'pinned' | 'recent'> => {
  const hay = `${baseTool} ${label} ${setName}`.toLowerCase();
  if (
    baseTool === 'ink' ||
    baseTool === 'pen' ||
    baseTool === 'marker' ||
    /ink|nib|liner|ballpoint|calligraph|marker|lettering|comic/.test(hay)
  ) {
    return 'ink';
  }
  if (
    baseTool === 'pencil' ||
    baseTool === 'charcoal' ||
    baseTool === 'pastel' ||
    baseTool === 'crayon' ||
    /pencil|graphite|charcoal|pastel|crayon|sketch|chalk|cont/.test(hay)
  ) {
    return 'sketch';
  }
  if (
    baseTool === 'water' ||
    baseTool === 'waterSurface' ||
    baseTool === 'airbrush' ||
    /water|wash|wet bloom|bleed|airbrush|mist|cloud|smoke/.test(hay)
  ) {
    return 'wash';
  }
  if (
    baseTool === 'oil' ||
    baseTool === 'acrylic' ||
    baseTool === 'gouache' ||
    baseTool === 'brush' ||
    baseTool === 'paletteKnife' ||
    /oil|acrylic|gouache|bristle|filbert|impasto|knife|paint/.test(hay)
  ) {
    return 'paint';
  }
  return 'fx';
};

export const isBuiltInBrushId = (id: string): id is BrushToolType =>
  (BRUSH_TOOLS as string[]).includes(id);

export const slugifyFilename = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'atelier-brush';

export const triggerJsonDownload = (payload: BrushLibraryExportPayload, filename: string) => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export interface ResolvedBrushEntry {
  id: string;
  isCustom: boolean;
  baseTool: BrushToolType;
  label: string;
  settings: ToolSettings;
  customBrush?: CustomBrushPreset;
  isModified: boolean;
}

export const NEW_BRUSH_BASE_OPTIONS: BrushToolType[] = [
  'brush',
  'water',
  'pencil',
  'pen',
  'ink',
  'charcoal',
  'oil',
  'acrylic',
  'gouache',
  'pastel',
  'crayon',
  'marker',
  'paletteKnife',
  'airbrush',
  'hair',
  'fur',
  'foliage',
  'clouds',
  'smoke',
  'light',
  'splatter',
];
