// Local IndexedDB storage for skins library, cursor presets, WIP projects, and settings.
// Everything stays 100% inside the user's browser on localhost.

import { parseZip } from './zip.js';

const DB_NAME = 'OsuSkinStudioDB';
const DB_VERSION = 1;

let dbPromise = null;
const memFallback = {
  skins: new Map(),
  files: new Map(),
  wips: new Map(),
  cursors: new Map(),
  settings: new Map(),
};
let useMemory = false;

function openDb() {
  if (useMemory) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('skins')) db.createObjectStore('skins', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('wips')) db.createObjectStore('wips', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('cursors')) db.createObjectStore('cursors', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        useMemory = true;
        resolve(null);
      };
    } catch {
      useMemory = true;
      resolve(null);
    }
  });
  return dbPromise;
}

function idbReq(store, method, arg) {
  return new Promise((resolve, reject) => {
    const req = store[method](arg);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function putFileBundle(scope, ownerId, filesMap) {
  const db = await openDb();
  const entries = [];
  for (const [name, blob] of filesMap.entries()) {
    entries.push({ key: `${scope}:${ownerId}:${name}`, owner: `${scope}:${ownerId}`, name, blob });
  }
  if (!db) {
    for (const item of entries) memFallback.files.set(item.key, item);
    return;
  }
  const tx = db.transaction('files', 'readwrite');
  const store = tx.objectStore('files');
  for (const item of entries) store.put(item);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function loadFileBundle(scope, ownerId) {
  const prefix = `${scope}:${ownerId}:`;
  const result = new Map();
  const db = await openDb();
  if (!db) {
    for (const [k, v] of memFallback.files.entries()) {
      if (k.startsWith(prefix)) result.set(v.name, v.blob);
    }
    return result;
  }
  const tx = db.transaction('files', 'readonly');
  const store = tx.objectStore('files');
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  await new Promise((resolve, reject) => {
    const req = store.openCursor(range);
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        result.set(cursor.value.name, cursor.value.blob);
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
  return result;
}

async function deleteFileBundle(scope, ownerId) {
  const prefix = `${scope}:${ownerId}:`;
  const db = await openDb();
  if (!db) {
    for (const k of [...memFallback.files.keys()]) {
      if (k.startsWith(prefix)) memFallback.files.delete(k);
    }
    return;
  }
  const tx = db.transaction('files', 'readwrite');
  const store = tx.objectStore('files');
  const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  await new Promise((resolve, reject) => {
    const req = store.openCursor(range);
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
}

// ---- Skins Library ----
export async function saveSkinToLibrary(meta, filesMap) {
  const id = meta.id || makeId('skin');
  const record = {
    id,
    name: meta.name || 'Skin sem nome',
    author: meta.author || '',
    skinIni: meta.skinIni || '',
    thumb: meta.thumb || '',
    fileCount: filesMap.size,
    createdAt: meta.createdAt || Date.now(),
  };
  await putFileBundle('skin', id, filesMap);
  const db = await openDb();
  if (!db) {
    memFallback.skins.set(id, record);
    return record;
  }
  const tx = db.transaction('skins', 'readwrite');
  await idbReq(tx.objectStore('skins'), 'put', record);
  return record;
}

export async function listLibrarySkins() {
  const db = await openDb();
  const list = db
    ? await idbReq(db.transaction('skins', 'readonly').objectStore('skins'), 'getAll')
    : [...memFallback.skins.values()];
  return (list || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function loadSkinFiles(skinId) {
  return loadFileBundle('skin', skinId);
}

export async function deleteLibrarySkin(skinId) {
  await deleteFileBundle('skin', skinId);
  const db = await openDb();
  if (!db) {
    memFallback.skins.delete(skinId);
    return;
  }
  await idbReq(db.transaction('skins', 'readwrite').objectStore('skins'), 'delete', skinId);
}

// ---- Cursor Presets ----
export async function saveCursorPreset(name, filesMap, thumbDataUrl) {
  const id = makeId('cur');
  const record = {
    id,
    name: name || 'Cursor',
    thumb: thumbDataUrl || '',
    fileNames: [...filesMap.keys()],
    createdAt: Date.now(),
  };
  await putFileBundle('cursor', id, filesMap);
  const db = await openDb();
  if (!db) {
    memFallback.cursors.set(id, record);
    return record;
  }
  await idbReq(db.transaction('cursors', 'readwrite').objectStore('cursors'), 'put', record);
  return record;
}

export async function listCursorPresets() {
  const db = await openDb();
  const list = db
    ? await idbReq(db.transaction('cursors', 'readonly').objectStore('cursors'), 'getAll')
    : [...memFallback.cursors.values()];
  return (list || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function loadCursorPresetFiles(id) {
  return loadFileBundle('cursor', id);
}

export async function deleteCursorPreset(id) {
  await deleteFileBundle('cursor', id);
  const db = await openDb();
  if (!db) {
    memFallback.cursors.delete(id);
    return;
  }
  await idbReq(db.transaction('cursors', 'readwrite').objectStore('cursors'), 'delete', id);
}

// ---- WIP Projects ----
export async function saveWip(wipRecord, filesMap) {
  const id = wipRecord.id || makeId('wip');
  const record = {
    id,
    name: wipRecord.name || 'WIP sem nome',
    skinIni: wipRecord.skinIni || '',
    hidden: Array.isArray(wipRecord.hidden) ? wipRecord.hidden : [],
    border: wipRecord.border || null,
    hudLayout: wipRecord.hudLayout || null,
    hudLayoutEnabled: Boolean(wipRecord.hudLayoutEnabled),
    thumb: wipRecord.thumb || '',
    fileCount: filesMap.size,
    updatedAt: Date.now(),
  };
  await deleteFileBundle('wip', id);
  await putFileBundle('wip', id, filesMap);
  const db = await openDb();
  if (!db) {
    memFallback.wips.set(id, record);
    return record;
  }
  await idbReq(db.transaction('wips', 'readwrite').objectStore('wips'), 'put', record);
  return record;
}

export async function listWips() {
  const db = await openDb();
  const list = db
    ? await idbReq(db.transaction('wips', 'readonly').objectStore('wips'), 'getAll')
    : [...memFallback.wips.values()];
  return (list || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function loadWip(id) {
  const db = await openDb();
  const record = db
    ? await idbReq(db.transaction('wips', 'readonly').objectStore('wips'), 'get', id)
    : memFallback.wips.get(id);
  if (!record) return null;
  const files = await loadFileBundle('wip', id);
  return { ...record, files };
}

export async function deleteWip(id) {
  await deleteFileBundle('wip', id);
  const db = await openDb();
  if (!db) {
    memFallback.wips.delete(id);
    return;
  }
  await idbReq(db.transaction('wips', 'readwrite').objectStore('wips'), 'delete', id);
}

// ---- Settings ----
export async function getSetting(key, fallback = null) {
  const db = await openDb();
  if (!db) return memFallback.settings.has(key) ? memFallback.settings.get(key) : fallback;
  const res = await idbReq(db.transaction('settings', 'readonly').objectStore('settings'), 'get', key);
  return res ? res.value : fallback;
}

export async function setSetting(key, value) {
  const db = await openDb();
  if (!db) {
    memFallback.settings.set(key, value);
    return;
  }
  await idbReq(db.transaction('settings', 'readwrite').objectStore('settings'), 'put', { key, value });
}

// ---- Folder / Drop / File Import Helpers ----
function readEntryRecursive(entry, prefix = '') {
  return new Promise((resolve) => {
    if (entry.isFile) {
      entry.file(
        (file) => resolve([{ path: prefix + file.name, file }]),
        () => resolve([])
      );
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const allEntries = [];
      const readBatch = () => {
        reader.readEntries(
          async (batch) => {
            if (!batch.length) {
              const nested = await Promise.all(
                allEntries.map((child) => readEntryRecursive(child, `${prefix}${entry.name}/`))
              );
              resolve(nested.flat());
            } else {
              allEntries.push(...batch);
              readBatch();
            }
          },
          () => resolve([])
        );
      };
      readBatch();
    } else {
      resolve([]);
    }
  });
}

function normalizeImportedFiles(items) {
  if (!items.length) return new Map();
  let skinIniPrefix = null;
  for (const it of items) {
    const clean = it.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const lower = clean.toLowerCase();
    if (lower === 'skin.ini') {
      skinIniPrefix = '';
      break;
    }
    if (lower.endsWith('/skin.ini')) {
      const p = clean.slice(0, clean.lastIndexOf('/') + 1);
      if (skinIniPrefix === null || p.length < skinIniPrefix.length) skinIniPrefix = p;
    }
  }
  if (skinIniPrefix === null) {
    const firstClean = items[0].path.replace(/\\/g, '/').replace(/^\/+/, '');
    const slash = firstClean.indexOf('/');
    if (slash > 0) {
      const candidate = firstClean.slice(0, slash + 1);
      if (items.every((it) => it.path.replace(/\\/g, '/').replace(/^\/+/, '').startsWith(candidate))) {
        skinIniPrefix = candidate;
      }
    }
  }
  const map = new Map();
  for (const it of items) {
    let clean = it.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (skinIniPrefix && clean.startsWith(skinIniPrefix)) {
      clean = clean.slice(skinIniPrefix.length);
    }
    if (!clean) continue;
    map.set(clean.toLowerCase(), it.file);
  }
  return map;
}

export async function readFileListAsMap(fileList) {
  const items = [];
  for (const file of fileList) {
    items.push({ path: file.webkitRelativePath || file.name, file });
  }
  return normalizeImportedFiles(items);
}

/**
 * Returns { name: string, files: Map<lowercasePath, Blob> } from drag-and-drop DataTransfer.
 */
export async function readDroppedItems(dataTransfer) {
  const dtFiles = [...(dataTransfer.files || [])];
  if (dtFiles.length === 1 && /\.(osk|zip)$/i.test(dtFiles[0].name)) {
    const ab = await dtFiles[0].arrayBuffer();
    const parsed = await parseZip(ab);
    const files = new Map();
    for (const [k, v] of parsed.entries()) files.set(k, v.blob);
    return { name: dtFiles[0].name.replace(/\.(osk|zip)$/i, ''), files };
  }

  const entries = [];
  if (dataTransfer.items) {
    for (const item of dataTransfer.items) {
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) entries.push(entry);
    }
  }
  if (entries.length > 0) {
    const lists = await Promise.all(entries.map((e) => readEntryRecursive(e, '')));
    const flat = lists.flat();
    if (flat.length === 1 && /\.(osk|zip)$/i.test(flat[0].file.name)) {
      const ab = await flat[0].file.arrayBuffer();
      const parsed = await parseZip(ab);
      const files = new Map();
      for (const [k, v] of parsed.entries()) files.set(k, v.blob);
      return { name: flat[0].file.name.replace(/\.(osk|zip)$/i, ''), files };
    }
    const dirName = entries[0].isDirectory ? entries[0].name : 'Skin Importada';
    return { name: dirName, files: normalizeImportedFiles(flat) };
  }

  return { name: 'Skin Importada', files: await readFileListAsMap(dtFiles) };
}
