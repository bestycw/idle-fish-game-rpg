import type { PlayerState, SaveAdapter } from '@moyu/game-core';

const KEY = 'moyu-xiuxian-save-v4';
const IDB_NAME = 'moyu-xiuxian-storage';
const IDB_STORE = 'saves';
const IDB_CURRENT_KEY = 'current';
const IDB_BACKUP_KEY = 'backup';

let idbPromise: Promise<IDBDatabase | null> | null = null;
let lastMirroredRaw: string | null = null;

function openSaveDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

function mirrorToIdb(raw: string): void {
  if (raw === lastMirroredRaw) return;
  const previous = lastMirroredRaw;
  lastMirroredRaw = raw;
  void openSaveDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (previous) store.put(previous, IDB_BACKUP_KEY);
      store.put(raw, IDB_CURRENT_KEY);
    } catch {
      // 镜像写入失败不阻断主流程
    }
  });
}

function readFromIdb(key: string): Promise<string | null> {
  return openSaveDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(null);
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

function clearIdb(): void {
  lastMirroredRaw = null;
  void openSaveDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
    } catch {
      // ignore
    }
  });
}

export function hasStoredSave(): boolean {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
}

export function exportRawSaveText(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export async function restoreBackupSaveToLocal(): Promise<boolean> {
  const raw = (await readFromIdb(IDB_CURRENT_KEY)) ?? (await readFromIdb(IDB_BACKUP_KEY));
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerState> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.version !== 'number') return false;
    localStorage.setItem(KEY, raw);
    lastMirroredRaw = raw;
    return true;
  } catch {
    return false;
  }
}

export const localSaveAdapter: SaveAdapter = {
  load() {
    // 读取权限错误必须传给启动层，不能误当“新用户无存档”。
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    lastMirroredRaw = raw;
    try {
      return JSON.parse(raw) as PlayerState;
    } catch {
      return null;
    }
  },
  save(state) {
    const raw = JSON.stringify(state);
    mirrorToIdb(raw);
    localStorage.setItem(KEY, raw);
  },
  clear() {
    localStorage.removeItem(KEY);
    clearIdb();
  },
};
