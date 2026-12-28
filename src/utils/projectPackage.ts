import {
  CanvasBgMode,
  LayerGroupMeta,
  LayerMeta,
  PaperTextureMode,
} from '../types/studio';

/**
 * Phase 3: Open Human-Readable Project Packages & Local/Cloud Folder Auto-Sync
 *
 * Package structure (both inside user-selected device/cloud folders AND portable `.atelier.zip`):
 *   project.json          -> Human-readable manifest (canvas size, paper, layers, vector paths, groups, adjustments)
 *   thumbnail.jpg         -> Instant preview thumbnail
 *   layers/<id>.png       -> Standard lossless PNG per raster layer
 *   masks/<groupId>.png   -> Standard lossless PNG per group mask
 *
 * Supports:
 *  - File System Access API (`showDirectoryPicker`) persisted in IndexedDB for automatic
 *    background mirroring to local folders or iCloud / Google Drive / OneDrive synced folders.
 *  - Portable zero-dependency ZIP Store `.atelier.zip` export & import for universal offline
 *    backup on Android, iOS, Safari, and desktop browsers.
 */

const FOLDER_SYNC_DB = 'atelier-touch-folder-sync-db';
const FOLDER_SYNC_STORE = 'handles';
const FOLDER_SYNC_KEY = 'sync-root-dir';

export interface OpenProjectManifest {
  format: 'atelier-open-project-v1';
  id: string;
  title: string;
  width: number;
  height: number;
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
  paperTextureStrength?: number;
  activeLayerId: string;
  updatedAt: number;
  layers: (LayerMeta & { pngPath?: string })[];
  layerGroups: (LayerGroupMeta & { maskPath?: string })[];
}

export interface FolderSyncStatus {
  supported: boolean;
  connected: boolean;
  folderName: string | null;
  lastSyncedAt: number | null;
}

export interface DirectoryHandleLike {
  name: string;
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<string>;
  getDirectoryHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<DirectoryHandleLike>;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | BufferSource | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

/* ─── Minimal Zero-Dependency ZIP Store Encoder / Decoder (CRC-32 + Standard PKZIP) ─── */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  path: string;
  data: Uint8Array;
}

function createZipBlob(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression = Store (0)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, entry.data);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => u.buffer as ArrayBuffer),
    ...centralParts.map((u) => u.buffer as ArrayBuffer),
    eocd.buffer as ArrayBuffer,
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder();
  const files = new Map<string, Uint8Array>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail
  let eocdPos = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('Invalid project package archive');
  }

  const totalEntries = view.getUint16(eocdPos + 10, true);
  const centralOffset = view.getUint32(eocdPos + 16, true);
  let pos = centralOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (localOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      files.set(name, new Uint8Array(slice));
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      // Support deflate-compressed ZIP archives if user re-zipped an edited folder with OS zip
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(slice.length);
      copy.set(slice);
      void writer.write(copy).then(() => writer.close());
      const decompressed = await new Response(ds.readable).arrayBuffer();
      files.set(name, new Uint8Array(decompressed));
    }
  }

  return files;
}

/* ─── Open Project Package Serialization Helpers ─── */

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        resolve(new Uint8Array(0));
        return;
      }
      const ab = await blob.arrayBuffer();
      resolve(new Uint8Array(ab));
    }, 'image/png');
  });
}

function slugifyFolderName(title: string, fallbackId: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return clean || fallbackId.replace(/[^a-zA-Z0-9_-]/g, '-');
}

export interface ProjectPackageExportInput {
  id: string;
  title: string;
  width: number;
  height: number;
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
  paperTextureStrength?: number;
  activeLayerId: string;
  layers: LayerMeta[];
  layerCanvases: Map<string, HTMLCanvasElement>;
  layerGroups: LayerGroupMeta[];
  groupMaskCanvases: Map<string, HTMLCanvasElement>;
  thumbnailDataUrl?: string;
}

export async function buildOpenProjectPackageFiles(
  input: ProjectPackageExportInput
): Promise<{ manifest: OpenProjectManifest; files: ZipEntryInput[] }> {
  const files: ZipEntryInput[] = [];
  const manifestLayers: (LayerMeta & { pngPath?: string })[] = [];

  for (const layer of input.layers) {
    if (layer.kind === 'adjustment') {
      manifestLayers.push({ ...layer });
      continue;
    }
    const pngPath = `layers/${layer.id}.png`;
    const c = input.layerCanvases.get(layer.id);
    if (c && c.width > 1 && c.height > 1) {
      const pngBytes = await canvasToPngBytes(c);
      if (pngBytes.length > 0) {
        files.push({ path: pngPath, data: pngBytes });
      }
    }
    manifestLayers.push({ ...layer, pngPath });
  }

  const manifestGroups: (LayerGroupMeta & { maskPath?: string })[] = [];
  for (const grp of input.layerGroups) {
    let maskPath: string | undefined;
    if (grp.maskEnabled) {
      const mc = input.groupMaskCanvases.get(grp.id);
      if (mc) {
        maskPath = `masks/${grp.id}.png`;
        const pngBytes = await canvasToPngBytes(mc);
        if (pngBytes.length > 0) {
          files.push({ path: maskPath, data: pngBytes });
        }
      }
    }
    manifestGroups.push({ ...grp, maskPath });
  }

  if (input.thumbnailDataUrl && input.thumbnailDataUrl.startsWith('data:')) {
    try {
      const thumbRes = await fetch(input.thumbnailDataUrl);
      const thumbBuf = await thumbRes.arrayBuffer();
      files.push({ path: 'thumbnail.jpg', data: new Uint8Array(thumbBuf) });
    } catch {
      // Optional thumbnail
    }
  }

  const manifest: OpenProjectManifest = {
    format: 'atelier-open-project-v1',
    id: input.id,
    title: input.title || 'Untitled Artwork',
    width: input.width,
    height: input.height,
    background: input.background,
    paperTexture: input.paperTexture,
    paperTextureStrength: input.paperTextureStrength,
    activeLayerId: input.activeLayerId,
    updatedAt: Date.now(),
    layers: manifestLayers,
    layerGroups: manifestGroups,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
  files.unshift({ path: 'project.json', data: jsonBytes });

  return { manifest, files };
}

/**
 * Exports the entire project as a portable, human-readable `.atelier.zip` open package.
 */
export async function exportOpenProjectPackageZip(
  input: ProjectPackageExportInput
): Promise<Blob> {
  const { files } = await buildOpenProjectPackageFiles(input);
  return createZipBlob(files);
}

export interface ImportedOpenProjectPackage {
  manifest: OpenProjectManifest;
  layerBlobs: Map<string, Blob>;
  maskBlobs: Map<string, Blob>;
}

/**
 * Imports a previously exported `.atelier.zip` open project package.
 */
export async function importOpenProjectPackageZip(
  buffer: ArrayBuffer
): Promise<ImportedOpenProjectPackage> {
  const entries = await readZipEntries(buffer);
  const manifestBytes = entries.get('project.json');
  if (!manifestBytes) {
    throw new Error('Missing project.json inside open project package');
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestBytes)
  ) as OpenProjectManifest;
  if (!manifest || manifest.format !== 'atelier-open-project-v1' || !Array.isArray(manifest.layers)) {
    throw new Error('Unrecognized project package manifest format');
  }

  const layerBlobs = new Map<string, Blob>();
  for (const l of manifest.layers) {
    const path = l.pngPath ?? `layers/${l.id}.png`;
    const bytes = entries.get(path);
    if (bytes && bytes.length > 0) {
      layerBlobs.set(l.id, new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' }));
    }
  }

  const maskBlobs = new Map<string, Blob>();
  for (const g of manifest.layerGroups ?? []) {
    const path = g.maskPath ?? `masks/${g.id}.png`;
    const bytes = entries.get(path);
    if (bytes && bytes.length > 0) {
      maskBlobs.set(g.id, new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' }));
    }
  }

  return { manifest, layerBlobs, maskBlobs };
}

/* ─── File System Access API: Persistent Local / Cloud Folder Sync ─── */

export function isFolderSyncSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

function openSyncHandleDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(FOLDER_SYNC_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FOLDER_SYNC_STORE)) {
        db.createObjectStore(FOLDER_SYNC_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSavedSyncDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  if (!isFolderSyncSupported()) return null;
  try {
    const db = await openSyncHandleDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(FOLDER_SYNC_STORE, 'readonly');
      const req = tx.objectStore(FOLDER_SYNC_STORE).get(FOLDER_SYNC_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as DirectoryHandleLike | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function saveSyncDirectoryHandle(handle: DirectoryHandleLike | null): Promise<void> {
  try {
    const db = await openSyncHandleDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(FOLDER_SYNC_STORE, 'readwrite');
      const store = tx.objectStore(FOLDER_SYNC_STORE);
      if (handle) store.put(handle, FOLDER_SYNC_KEY);
      else store.delete(FOLDER_SYNC_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore IDB storage failures
  }
}

export async function pickLocalSyncDirectory(): Promise<DirectoryHandleLike | null> {
  if (!isFolderSyncSupported()) return null;
  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;
    const handle = await picker({ mode: 'readwrite' });
    await saveSyncDirectoryHandle(handle);
    return handle;
  } catch {
    return null;
  }
}

/**
 * Mirrors an open human-readable project folder (`<artwork-slug>/project.json`, `layers/*.png`,
 * `masks/*.png`, `thumbnail.jpg`) into the user's connected local or cloud-synced folder.
 */
export async function syncOpenProjectToDirectory(
  rootHandle: DirectoryHandleLike,
  input: ProjectPackageExportInput,
  requestPermissionIfNeeded = false
): Promise<boolean> {
  try {
    if (rootHandle.queryPermission) {
      let perm = await rootHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && requestPermissionIfNeeded && rootHandle.requestPermission) {
        perm = await rootHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') return false;
    }

    const { files } = await buildOpenProjectPackageFiles(input);
    const folderName = `${slugifyFolderName(input.title, input.id)}.atelier`;
    const projectDir = await rootHandle.getDirectoryHandle(folderName, { create: true });

    for (const file of files) {
      const parts = file.path.split('/');
      let targetDir = projectDir;
      for (let i = 0; i < parts.length - 1; i++) {
        targetDir = await targetDir.getDirectoryHandle(parts[i], { create: true });
      }
      const fileName = parts[parts.length - 1];
      const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(file.data.buffer as ArrayBuffer);
      await writable.close();
    }
    return true;
  } catch {
    return false;
  }
}
