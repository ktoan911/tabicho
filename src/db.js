// Lớp bọc IndexedDB tối giản. Mọi dữ liệu nằm trên thiết bị của người dùng.

const DB_NAME = 'tabicho';
const DB_VERSION = 3; // v2: thêm foods, events, rides, stations, goals; v3: diaries

/**
 * Một số kho (books, fortunes, charms, reminders, routes, progress, kinds, events, rides, goals) thuộc các mục
 * đã bỏ khỏi giao diện. Vẫn giữ kho và bản sao lưu để không mất ghi chép cũ của người dùng.
 */
/** Các kho dữ liệu thường (khoá `id`). `photos` chứa Blob nên được tải riêng theo yêu cầu. */
export const DATA_STORES = [
  'places', 'visits', 'items', 'books', 'fortunes', 'charms', 'reminders',
  'trips', 'expenses', 'plans', 'routes', 'progress', 'kinds',
  'foods', 'events', 'rides', 'stations', 'goals', 'diaries',
];
export const ALL_STORES = [...DATA_STORES, 'photos', 'meta'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('Trình duyệt này không hỗ trợ lưu dữ liệu (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ALL_STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('Không mở được cơ sở dữ liệu.'));
    req.onblocked = () => reject(new Error('Cơ sở dữ liệu đang bị một tab khác giữ. Đóng các tab khác rồi thử lại.'));
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Giao dịch bị huỷ (có thể do hết dung lượng lưu trữ).'));
});

export async function getAll(store) {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAll());
}

export async function getOne(store, key) {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).get(key));
}

export async function getAllKeys(store) {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAllKeys());
}

/**
 * Thực hiện nhiều thao tác ghi trong MỘT giao dịch (hoặc tất cả thành công, hoặc không gì cả).
 * ops = [{store, put?: object|object[], del?: key|key[], clear?: true}]
 */
export async function write(ops) {
  const list = ops.filter(Boolean);
  if (!list.length) return;
  const db = await open();
  const stores = [...new Set(list.map((o) => o.store))];
  const tx = db.transaction(stores, 'readwrite');
  for (const op of list) {
    const os = tx.objectStore(op.store);
    if (op.clear) os.clear();
    for (const key of [].concat(op.del ?? [])) os.delete(key);
    for (const value of [].concat(op.put ?? [])) os.put(value);
  }
  await done(tx);
}

export async function storageEstimate() {
  try {
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      return { usage, quota, persisted };
    }
  } catch { /* bỏ qua */ }
  return { usage: 0, quota: 0, persisted: false };
}

/** Xin trình duyệt giữ dữ liệu lâu dài (không tự xoá khi thiếu dung lượng). */
export async function requestPersist() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* bỏ qua */ }
  return false;
}
