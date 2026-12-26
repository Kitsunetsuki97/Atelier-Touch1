import { ToolFamilyId } from '../components/AccordionToolGlyphs';

const STORAGE_KEY = 'atelier_brush_family_overrides_v1';
const AUTO_ASSIGN_KEY = 'atelier_auto_assign_brushes_v1';

export const TAYASUI_TOOL_FAMILIES: ToolFamilyId[] = [
  'pencil',
  'rotring',
  'pastel',
  'ink',
  'marker',
  'acrylic',
  'water',
  'airbrush',
  'smudge',
];

export const ASSIGNABLE_TOOL_FAMILIES: ToolFamilyId[] = [
  ...TAYASUI_TOOL_FAMILIES,
  'charcoal',
  'paint',
  'eraser',
];

const ALL_VALID_FAMILIES: ToolFamilyId[] = [...ASSIGNABLE_TOOL_FAMILIES, 'fx'];

export function loadBrushFamilyOverrides(): Record<string, ToolFamilyId> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, ToolFamilyId> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && ALL_VALID_FAMILIES.includes(v as ToolFamilyId)) {
        clean[k] = v as ToolFamilyId;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBrushFamilyOverride(
  brushId: string,
  family: ToolFamilyId
): Record<string, ToolFamilyId> {
  const next = { ...loadBrushFamilyOverrides(), [brushId]: family };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function saveBrushFamilyOverrides(
  entries: Record<string, ToolFamilyId>
): Record<string, ToolFamilyId> {
  const next = { ...loadBrushFamilyOverrides(), ...entries };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function loadAutoAssignNewBrushes(): boolean {
  try {
    return localStorage.getItem(AUTO_ASSIGN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoAssignNewBrushes(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_ASSIGN_KEY, enabled ? 'true' : 'false');
  } catch {
    return;
  }
}

export function getBrushFamilyOverride(
  overrides: Record<string, ToolFamilyId>,
  brushId: string
): ToolFamilyId | undefined {
  if (overrides[brushId]) return overrides[brushId];
  const origMatch = brushId.match(/^cb-orig-(.+)-[a-z0-9]+-\d+$/);
  if (origMatch && overrides[origMatch[1]]) {
    return overrides[origMatch[1]];
  }
  return undefined;
}
