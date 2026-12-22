import { Directory, Filesystem } from '@capacitor/filesystem';
import { getBrushFormatLabel, isSupportedBrushFilename } from './brushFormatUtils';
import { isCapacitorNative } from './nativeAndroid';

/**
 * Downloaded Brushes Folder Watcher
 *
 * Detects brush files downloaded outside Atelier Touch into the user's
 * "Downloaded Brushes" folder (via File System Access API on web/desktop,
 * or native Android `Documents/AtelierTouch/Brushes` & `Documents/Brushes`
 * inside Capacitor) and surfaces only newly added files that haven't been
 * imported or skipped yet.
 */

const WATCH_DB_NAME = 'atelier-touch-brush-watch-db';
const WATCH_STORE_NAME = 'handles';
const WATCH_HANDLE_KEY = 'downloaded-brushes-dir';
const HANDLED_FILES_KEY = 'atelier-handled-external-brushes-v1';

export interface BrushWatchStatus {
  supported: boolean;
  connected: boolean;
  folderName: string | null;
  needsPermission: boolean;
  nativeAuto: boolean;
  lastScannedAt: number | null;
}

export interface DetectedBrushFile {
  fingerprint: string;
  name: string;
  formatLabel: string;
  size: number;
  lastModified: number;
  sourcePath: string;
  loadBuffer: () => Promise<ArrayBuffer>;
}

interface WatchDirHandle {
  name: string;
  queryPermission?: (opts: { mode: 'read' }) => Promise<string>;
  requestPermission?: (opts: { mode: 'read' }) => Promise<string>;
  entries?: () => AsyncIterable<[string, WatchHandleEntry]>;
}

interface WatchHandleEntry {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  entries?: () => AsyncIterable<[string, WatchHandleEntry]>;
}

function openWatchDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(WATCH_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(WATCH_STORE_NAME)) {
        db.createObjectStore(WATCH_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveDirHandle(handle: WatchDirHandle | null): Promise<void> {
  try {
    const db = await openWatchDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WATCH_STORE_NAME, 'readwrite');
      const store = tx.objectStore(WATCH_STORE_NAME);
      const req = handle ? store.put(handle, WATCH_HANDLE_KEY) : store.delete(WATCH_HANDLE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}

async function loadDirHandle(): Promise<WatchDirHandle | null> {
  try {
    const db = await openWatchDb();
    const result = await new Promise<WatchDirHandle | null>((resolve, reject) => {
      const tx = db.transaction(WATCH_STORE_NAME, 'readonly');
      const req = tx.objectStore(WATCH_STORE_NAME).get(WATCH_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as WatchDirHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export function isDirectoryWatcherSupported(): boolean {
  if (isCapacitorNative()) return true;
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export function makeBrushFingerprint(name: string, size: number, lastModified: number): string {
  return `${name.toLowerCase()}|${size}|${lastModified}`;
}

export function loadHandledBrushFingerprints(): Set<string> {
  try {
    const raw = localStorage.getItem(HANDLED_FILES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function markBrushFilesHandled(fingerprints: string[]): void {
  if (fingerprints.length === 0) return;
  try {
    const set = loadHandledBrushFingerprints();
    for (const fp of fingerprints) set.add(fp);
    // Keep bounded so localStorage stays lean
    const trimmed = Array.from(set).slice(-600);
    localStorage.setItem(HANDLED_FILES_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore
  }
}

export async function getBrushWatchStatus(): Promise<BrushWatchStatus> {
  if (isCapacitorNative()) {
    return {
      supported: true,
      connected: true,
      folderName: 'Documents/AtelierTouch/Brushes',
      needsPermission: false,
      nativeAuto: true,
      lastScannedAt: null,
    };
  }

  const supported = isDirectoryWatcherSupported();
  if (!supported) {
    return {
      supported: false,
      connected: false,
      folderName: null,
      needsPermission: false,
      nativeAuto: false,
      lastScannedAt: null,
    };
  }

  const handle = await loadDirHandle();
  if (!handle) {
    return {
      supported: true,
      connected: false,
      folderName: null,
      needsPermission: false,
      nativeAuto: false,
      lastScannedAt: null,
    };
  }

  let needsPermission = false;
  if (handle.queryPermission) {
    try {
      const perm = await handle.queryPermission({ mode: 'read' });
      needsPermission = perm !== 'granted';
    } catch {
      needsPermission = true;
    }
  }

  return {
    supported: true,
    connected: true,
    folderName: handle.name || 'Downloaded Brushes',
    needsPermission,
    nativeAuto: false,
    lastScannedAt: null,
  };
}

export async function connectDownloadedBrushesFolder(): Promise<BrushWatchStatus> {
  if (isCapacitorNative()) {
    try {
      await Filesystem.mkdir({
        path: 'AtelierTouch/Brushes',
        directory: Directory.Documents,
        recursive: true,
      });
    } catch {
      // Folder may already exist
    }
    return {
      supported: true,
      connected: true,
      folderName: 'Documents/AtelierTouch/Brushes',
      needsPermission: false,
      nativeAuto: true,
      lastScannedAt: Date.now(),
    };
  }

  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<WatchDirHandle>;
  };
  if (typeof win.showDirectoryPicker !== 'function') {
    throw new Error('This browser does not support automatic folder watching');
  }

  const handle = await win.showDirectoryPicker({
    mode: 'read',
    id: 'atelier-downloaded-brushes',
  });
  await saveDirHandle(handle);

  return {
    supported: true,
    connected: true,
    folderName: handle.name || 'Downloaded Brushes',
    needsPermission: false,
    nativeAuto: false,
    lastScannedAt: null,
  };
}

export async function requestWatchFolderPermission(): Promise<boolean> {
  const handle = await loadDirHandle();
  if (!handle) return false;
  if (!handle.requestPermission) return true;
  try {
    const res = await handle.requestPermission({ mode: 'read' });
    return res === 'granted';
  } catch {
    return false;
  }
}

export async function disconnectDownloadedBrushesFolder(): Promise<void> {
  await saveDirHandle(null);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function scanNativeBrushFolders(handled: Set<string>): Promise<DetectedBrushFile[]> {
  const folders = ['AtelierTouch/Brushes', 'Brushes'];
  const detected: DetectedBrushFile[] = [];

  for (const rel of folders) {
    try {
      await Filesystem.mkdir({
        path: rel,
        directory: Directory.Documents,
        recursive: true,
      }).catch(() => {});

      const listing = await Filesystem.readdir({
        path: rel,
        directory: Directory.Documents,
      });

      for (const entry of listing.files) {
        if (entry.type !== 'file') continue;
        if (!isSupportedBrushFilename(entry.name)) continue;
        const size = Number(entry.size || 0);
        const mtime = Number(entry.mtime || 0);
        const fp = makeBrushFingerprint(entry.name, size, mtime);
        if (handled.has(fp)) continue;

        const filePath = `${rel}/${entry.name}`;
        detected.push({
          fingerprint: fp,
          name: entry.name,
          formatLabel: getBrushFormatLabel(entry.name),
          size,
          lastModified: mtime,
          sourcePath: `Documents/${filePath}`,
          loadBuffer: async () => {
            const read = await Filesystem.readFile({
              path: filePath,
              directory: Directory.Documents,
            });
            if (typeof read.data === 'string') {
              return base64ToArrayBuffer(read.data);
            }
            return read.data.arrayBuffer();
          },
        });
      }
    } catch {
      continue;
    }
  }

  return detected;
}

async function scanHandleEntries(
  dir: WatchDirHandle | WatchHandleEntry,
  prefix: string,
  depth: number,
  handled: Set<string>,
  out: DetectedBrushFile[]
): Promise<void> {
  if (!dir.entries || depth > 2 || out.length >= 40) return;

  for await (const [entryName, entry] of dir.entries()) {
    if (out.length >= 40) break;
    if (entryName.startsWith('.')) continue;

    if (entry.kind === 'directory' && depth < 1) {
      await scanHandleEntries(entry, `${prefix}${entryName}/`, depth + 1, handled, out);
      continue;
    }

    if (entry.kind !== 'file' || !entry.getFile) continue;
    if (!isSupportedBrushFilename(entryName)) continue;

    try {
      const file = await entry.getFile();
      if (file.size === 0 || file.size > 40 * 1024 * 1024) continue;
      const fp = makeBrushFingerprint(file.name, file.size, file.lastModified);
      if (handled.has(fp)) continue;

      out.push({
        fingerprint: fp,
        name: file.name,
        formatLabel: getBrushFormatLabel(file.name),
        size: file.size,
        lastModified: file.lastModified,
        sourcePath: `${prefix}${file.name}`,
        loadBuffer: () => file.arrayBuffer(),
      });
    } catch {
      continue;
    }
  }
}

export async function scanDownloadedBrushesFolder(
  options?: { requestPermissionIfNeeded?: boolean }
): Promise<{
  status: BrushWatchStatus;
  newFiles: DetectedBrushFile[];
}> {
  const handled = loadHandledBrushFingerprints();

  if (isCapacitorNative()) {
    const newFiles = await scanNativeBrushFolders(handled);
    return {
      status: {
        supported: true,
        connected: true,
        folderName: 'Documents/AtelierTouch/Brushes',
        needsPermission: false,
        nativeAuto: true,
        lastScannedAt: Date.now(),
      },
      newFiles,
    };
  }

  const handle = await loadDirHandle();
  if (!handle) {
    return {
      status: {
        supported: isDirectoryWatcherSupported(),
        connected: false,
        folderName: null,
        needsPermission: false,
        nativeAuto: false,
        lastScannedAt: null,
      },
      newFiles: [],
    };
  }

  let permitted = true;
  if (handle.queryPermission) {
    try {
      const state = await handle.queryPermission({ mode: 'read' });
      permitted = state === 'granted';
    } catch {
      permitted = false;
    }
  }

  if (!permitted && options?.requestPermissionIfNeeded && handle.requestPermission) {
    try {
      const res = await handle.requestPermission({ mode: 'read' });
      permitted = res === 'granted';
    } catch {
      permitted = false;
    }
  }

  if (!permitted) {
    return {
      status: {
        supported: true,
        connected: true,
        folderName: handle.name || 'Downloaded Brushes',
        needsPermission: true,
        nativeAuto: false,
        lastScannedAt: null,
      },
      newFiles: [],
    };
  }

  const newFiles: DetectedBrushFile[] = [];
  try {
    await scanHandleEntries(handle, `${handle.name}/`, 0, handled, newFiles);
  } catch {
    return {
      status: {
        supported: true,
        connected: true,
        folderName: handle.name || 'Downloaded Brushes',
        needsPermission: true,
        nativeAuto: false,
        lastScannedAt: null,
      },
      newFiles: [],
    };
  }

  return {
    status: {
      supported: true,
      connected: true,
      folderName: handle.name || 'Downloaded Brushes',
      needsPermission: false,
      nativeAuto: false,
      lastScannedAt: Date.now(),
    },
    newFiles,
  };
}

/**
 * Helper for fallback `<input type="file" webkitdirectory multiple />` scans in browsers
 * without File System Access API (e.g., iOS Safari / Firefox / embedded previews).
 */
export function filterNewBrushFilesFromFileList(files: FileList | File[]): DetectedBrushFile[] {
  const handled = loadHandledBrushFingerprints();
  const list = Array.from(files);
  const out: DetectedBrushFile[] = [];

  for (const file of list) {
    if (!isSupportedBrushFilename(file.name)) continue;
    if (file.size === 0 || file.size > 40 * 1024 * 1024) continue;
    const fp = makeBrushFingerprint(file.name, file.size, file.lastModified);
    if (handled.has(fp)) continue;

    out.push({
      fingerprint: fp,
      name: file.name,
      formatLabel: getBrushFormatLabel(file.name),
      size: file.size,
      lastModified: file.lastModified,
      sourcePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      loadBuffer: () => file.arrayBuffer(),
    });
  }

  return out;
}
