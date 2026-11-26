import { SnapshotRecord, TuInventarioDocument } from '../types/inventory';
import { computeDocumentChecksum } from './crypto';
import { generateId } from './presets';
import { validateAndNormalizeJson } from './schemaValidator';

const DB_NAME = 'TuInventarioWebDB';
const DB_VERSION = 1;
const STORE_WORKSPACE = 'workspace';
const STORE_SNAPSHOTS = 'snapshots';
const STORE_HANDLES = 'handles';
const ACTIVE_KEY = 'active_document';
const LINKED_HANDLE_KEY = 'linked_json_file';
const LS_MIRROR_KEY = 'tu_inventario_web_mirror_v1';
const LS_ONBOARDED_KEY = 'tu_inventario_web_onboarded_v1';
const MAX_SNAPSHOTS = 15;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORKSPACE)) {
        db.createObjectStore(STORE_WORKSPACE);
      }
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function requestPersistentCache(): Promise<{
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}> {
  let persisted = false;
  let usageBytes: number | undefined;
  let quotaBytes: number | undefined;

  try {
    if (navigator.storage) {
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
      if (!persisted && navigator.storage.persist) {
        persisted = await navigator.storage.persist();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usageBytes = est.usage;
        quotaBytes = est.quota;
      }
    }
  } catch {
    // Silencioso en navegadores que restringen StorageManager
  }

  return { persisted, usageBytes, quotaBytes };
}

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(LS_ONBOARDED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(LS_ONBOARDED_KEY, 'true');
  } catch {
    // ignore
  }
}

export async function loadActiveDocument(): Promise<TuInventarioDocument | null> {
  try {
    const db = await openDatabase();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_WORKSPACE, 'readonly');
      const req = tx.objectStore(STORE_WORKSPACE).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (raw) {
      const validated = await validateAndNormalizeJson(raw);
      if (validated.valid && validated.document) {
        return validated.document;
      }
    }
  } catch {
    // Fallback a espejo LocalStorage
  }

  try {
    const mirror = localStorage.getItem(LS_MIRROR_KEY);
    if (mirror) {
      const parsed = JSON.parse(mirror);
      const validated = await validateAndNormalizeJson(parsed);
      if (validated.valid && validated.document) {
        return validated.document;
      }
    }
  } catch {
    // Sin respaldo válido en localStorage
  }

  return null;
}

export async function saveActiveDocument(doc: TuInventarioDocument): Promise<TuInventarioDocument> {
  const checksum = await computeDocumentChecksum(doc);
  const prepared: TuInventarioDocument = {
    ...doc,
    meta: {
      ...doc.meta,
      checksum
    }
  };

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
      tx.objectStore(STORE_WORKSPACE).put(prepared, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Continúa a espejo LocalStorage
  }

  // Espejo de emergencia en localStorage si pesa menos de ~3.5MB
  try {
    const serialized = JSON.stringify(prepared);
    if (serialized.length < 3_500_000) {
      localStorage.setItem(LS_MIRROR_KEY, serialized);
    }
  } catch {
    // Si supera cuota de localStorage, IndexedDB sigue siendo la fuente primaria
  }

  return prepared;
}

export async function createSnapshot(
  doc: TuInventarioDocument,
  label: string,
  reason: SnapshotRecord['reason'] = 'manual'
): Promise<SnapshotRecord | null> {
  const snapshot: SnapshotRecord = {
    id: generateId('snap'),
    label,
    reason,
    createdAt: new Date().toISOString(),
    productCount: doc.products.length,
    movementCount: doc.movements.length,
    document: structuredClone ? structuredClone(doc) : JSON.parse(JSON.stringify(doc))
  };

  try {
    const db = await openDatabase();
    const existing = await listSnapshotsInternal(db);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      store.put(snapshot);

      // Mantener solo los últimos MAX_SNAPSHOTS
      const sorted = [snapshot, ...existing].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      for (const old of sorted.slice(MAX_SNAPSHOTS)) {
        store.delete(old.id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return snapshot;
  } catch {
    return null;
  }
}

function listSnapshotsInternal(db: IDBDatabase): Promise<SnapshotRecord[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SNAPSHOTS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SnapshotRecord[]) || [];
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function listSnapshots(): Promise<SnapshotRecord[]> {
  try {
    const db = await openDatabase();
    const list = await listSnapshotsInternal(db);
    db.close();
    return list;
  } catch {
    return [];
  }
}

export async function deleteSnapshot(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(STORE_SNAPSHOTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

// =========================================================================
// VINCULACIÓN DIRECTA A ARCHIVO .JSON EN DISCO (File System Access API)
// Permite que cada cambio o guardado escriba directamente al archivo .json
// elegido por el usuario en su computadora o pendrive.
// =========================================================================
export function supportsDirectFileSync(): boolean {
  return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
}

export async function saveLinkedFileHandle(handle: FileSystemFileHandle | null): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      const store = tx.objectStore(STORE_HANDLES);
      if (handle) {
        store.put(handle, LINKED_HANDLE_KEY);
      } else {
        store.delete(LINKED_HANDLE_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadLinkedFileHandle(): Promise<FileSystemFileHandle | null> {
  try {
    const db = await openDatabase();
    const handle = await new Promise<FileSystemFileHandle | null>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_HANDLES).get(LINKED_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemFileHandle) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function writeDocumentToFileHandle(
  handle: FileSystemFileHandle,
  doc: TuInventarioDocument
): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && handle.requestPermission) {
        perm = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') return false;
    }
    const checksum = await computeDocumentChecksum(doc);
    const exportReady: TuInventarioDocument = {
      ...doc,
      meta: {
        ...doc.meta,
        lastExportedAt: new Date().toISOString(),
        checksum
      }
    };
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(exportReady, null, 2));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export function triggerFileDownload(content: string, filename: string, mimeType = 'application/json'): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
