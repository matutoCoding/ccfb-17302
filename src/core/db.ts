import { createDemoProject } from './seed';
import type { ProjectRecord } from './types';

const DB_NAME = 'substation-rolling-sphere';
const DB_VERSION = 1;
const STORE = 'projects';
const RESULT_STORE = 'results';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'site.id' });
        store.createIndex('site.name', 'site.name', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(RESULT_STORE)) {
        db.createObjectStore(RESULT_STORE, { keyPath: 'siteId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = run(transaction.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })
  );
}

export async function listProjects(): Promise<ProjectRecord[]> {
  try {
    const all = await tx<ProjectRecord[]>('readonly', (s) => s.getAll() as IDBRequest<ProjectRecord[]>);
    if (!all.length) {
      const demo = createDemoProject();
      await saveProject(demo);
      return [demo];
    }
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    // IndexedDB can be unavailable in some embedded/file contexts; keep the app usable in memory.
    console.warn('IndexedDB unavailable, using in-memory demo', err);
    const demo = createDemoProject();
    return [demo];
  }
}

export async function saveProject(project: ProjectRecord): Promise<void> {
  const record: ProjectRecord = { ...project, updatedAt: Date.now() };
  try {
    await tx('readwrite', (s) => s.put(record));
  } catch (err) {
    console.warn('Failed to persist project to IndexedDB', err);
  }
}

export async function deleteProject(siteId: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(siteId));
  } catch (err) {
    console.warn('Failed to delete project from IndexedDB', err);
  }
}

export async function saveCheckResult<T>(siteId: string, kind: 'exposure' | 'lightning' | 'report', payload: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tr = db.transaction(RESULT_STORE, 'readwrite');
      tr.objectStore(RESULT_STORE).put({ siteId, kind, payload, savedAt: Date.now() });
      tr.oncomplete = () => resolve();
      tr.onerror = () => reject(tr.error);
    });
  } catch (err) {
    console.warn('Failed to save check result', err);
  }
}

export async function loadCheckResult<T>(siteId: string): Promise<{ kind: string; payload: T; savedAt: number } | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tr = db.transaction(RESULT_STORE, 'readonly');
      const req = tr.objectStore(RESULT_STORE).get(siteId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function duplicateProject(project: ProjectRecord): Promise<ProjectRecord> {
  const copy: ProjectRecord = structuredClone(project);
  copy.site.id = `site_${crypto.randomUUID?.() ?? Date.now()}`;
  copy.site.name = `${project.site.name} 副本`;
  copy.site.createdAt = Date.now();
  copy.site.updatedAt = Date.now();
  copy.equipment = copy.equipment.map((e) => ({ ...e, id: `eq_${Math.random().toString(36).slice(2, 10)}`, siteId: copy.site.id }));
  copy.terminals = copy.terminals.map((t) => ({ ...t, id: `${t.type === 'wire' ? 'wr' : 'nd'}_${Math.random().toString(36).slice(2, 10)}`, siteId: copy.site.id }));
  await saveProject(copy);
  return copy;
}
