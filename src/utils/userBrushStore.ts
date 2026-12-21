import { CustomBrushPreset } from '../types/studio';

/**
 * Local-only IndexedDB persistence for user-imported brushes (.abr / local packs)
 * and user-created tip/grain bitmaps captured via "Make Tip / Grain from Image".
 *
 * Stored strictly on the user's device, separate from built-in procedural presets.
 */

export interface UserBrushTextureRecord {
  id: string;
  name: string;
  kind: 'tip' | 'grain';
  dataUrl: string;
  seamless?: boolean;
  createdAt: number;
}

const DB_NAME = 'atelierTouchUserBrushes';
const DB_VERSION = 1;
const STORE_BRUSHES = 'brushes';
const STORE_TEXTURES = 'textures';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openUserBrushDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BRUSHES)) {
        db.createObjectStore(STORE_BRUSHES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TEXTURES)) {
        db.createObjectStore(STORE_TEXTURES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open user brush database'));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openUserBrushDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = executor(store);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
          tx.oncomplete = () => db.close();
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error('IndexedDB transaction failed'));
          };
        } catch (err) {
          db.close();
          reject(err);
        }
      })
  );
}

export async function saveUserBrushes(presets: CustomBrushPreset[]): Promise<void> {
  if (!isIndexedDbAvailable() || presets.length === 0) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openUserBrushDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_BRUSHES, 'readwrite');
      const store = tx.objectStore(STORE_BRUSHES);
      for (const preset of presets) {
        store.put({
          ...preset,
          sourceKind: preset.sourceKind ?? 'userImported',
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save user brushes'));
    });
  } catch {
    // Graceful non-fatal fallback if storage quota is exceeded or blocked
  } finally {
    db?.close();
  }
}

export async function loadUserBrushes(): Promise<CustomBrushPreset[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const rows = await runTx<CustomBrushPreset[]>(STORE_BRUSHES, 'readonly', (store) =>
      store.getAll()
    );
    return Array.isArray(rows)
      ? rows.filter((item) => Boolean(item && item.id && item.settings))
      : [];
  } catch {
    return [];
  }
}

export async function deleteUserBrush(id: string): Promise<void> {
  if (!isIndexedDbAvailable() || !id) return;
  try {
    await runTx(STORE_BRUSHES, 'readwrite', (store) => store.delete(id));
  } catch {
    // Ignore deletion errors when storage is unavailable
  }
}

export async function saveUserTexture(record: UserBrushTextureRecord): Promise<void> {
  if (!isIndexedDbAvailable() || !record.id || !record.dataUrl) return;
  try {
    await runTx(STORE_TEXTURES, 'readwrite', (store) => store.put(record));
  } catch {
    // Ignore quota errors gracefully
  }
}

export async function loadUserTextures(): Promise<UserBrushTextureRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const rows = await runTx<UserBrushTextureRecord[]>(STORE_TEXTURES, 'readonly', (store) =>
      store.getAll()
    );
    return Array.isArray(rows) ? rows.filter((item) => Boolean(item && item.id && item.dataUrl)) : [];
  } catch {
    return [];
  }
}

export async function deleteUserTexture(id: string): Promise<void> {
  if (!isIndexedDbAvailable() || !id) return;
  try {
    await runTx(STORE_TEXTURES, 'readwrite', (store) => store.delete(id));
  } catch {
    // Ignore deletion errors when storage is unavailable
  }
}
