// Lớp bọc IndexedDB tối giản: bản dữ liệu trên thiết bị, và danh sách thay đổi chờ đẩy lên Turso (xem sync.js).

const DB_NAME = 'tabicho';
const DB_VERSION = 4; // v2: thêm foods, events, rides, stations, goals; v3: diaries; v4: outbox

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
const ALL_STORES = [...DATA_STORES, 'photos', 'meta', 'outbox'];

/** Khoá meta chỉ thuộc về máy này: model AI đã chọn, trạng thái đăng nhập và đồng bộ, lần sao lưu. Không bao giờ được đẩy lên Turso. */
const LOCAL_META = new Set(['ai', 'turso', 'server', 'lastBackup']);
const shared = (store, key) => store !== 'outbox' && !(store === 'meta' && LOCAL_META.has(key));

/** Mốc thời gian cho dữ liệu có từ trước khi nối Turso mà không rõ sửa lúc nào: luôn nhường bản trên Turso. */
export const FIRST_TS = 1;

let tracking = false;
/** Bật khi đã nối Turso: từ đó mỗi lần ghi đều được ghi vào `outbox`. */
export const trackChanges = (on) => { tracking = on; };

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
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'meta' || name === 'outbox' ? 'key' : 'id' });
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
 * `local`: thay đổi chỉ có nghĩa trên máy này, không đẩy lên Turso.
 */
export async function write(ops, { local = false } = {}) {
  const list = ops.filter(Boolean);
  if (!list.length) return;
  const db = await open();
  const stores = [...new Set(list.map((o) => o.store))];
  const track = tracking && !local;
  const tx = db.transaction(track ? [...new Set([...stores, 'outbox'])] : stores, 'readwrite');
  const finished = done(tx);
  finished.catch(() => {}); // lỗi được ném ở `await finished` bên dưới
  const ts = Date.now();
  const note = (store, id, del) => { if (track && shared(store, id)) tx.objectStore('outbox').put(outboxEntry(store, id, ts, del)); };
  for (const op of list) {
    const os = tx.objectStore(op.store);
    if (op.clear) {
      if (track) for (const key of await wrap(os.getAllKeys())) note(op.store, key, true);
      os.clear();
    }
    for (const key of [].concat(op.del ?? [])) {
      os.delete(key);
      note(op.store, key, true);
    }
    for (const value of [].concat(op.put ?? [])) {
      os.put(value);
      note(op.store, value[os.keyPath], false);
    }
  }
  await finished;
}

const outboxEntry = (store, id, ts, del) => ({ key: `${store}/${id}`, store, id, ts, del });

/** Đưa toàn bộ dữ liệu đang có vào danh sách chờ (lần đầu nối một database). */
export async function enqueueAll() {
  const db = await open();
  const tx = db.transaction(ALL_STORES, 'readwrite');
  const finished = done(tx);
  finished.catch(() => {});
  const box = tx.objectStore('outbox');
  const waiting = new Set(await wrap(box.getAllKeys()));
  const add = (store, id, ts) => { if (shared(store, id) && !waiting.has(`${store}/${id}`)) box.put(outboxEntry(store, id, ts, false)); };
  for (const store of DATA_STORES) {
    for (const r of await wrap(tx.objectStore(store).getAll())) add(store, r.id, Date.parse(r.updatedAt || r.createdAt) || FIRST_TS);
  }
  for (const store of ['meta', 'photos']) for (const id of await wrap(tx.objectStore(store).getAllKeys())) add(store, id, FIRST_TS);
  await finished;
}

/** Bỏ các dòng đã đẩy xong; dòng nào vừa được sửa lại trong lúc đẩy thì giữ. */
export async function settleOutbox(entries) {
  const db = await open();
  const tx = db.transaction('outbox', 'readwrite');
  const finished = done(tx);
  finished.catch(() => {});
  const box = tx.objectStore('outbox');
  for (const e of entries) {
    const now = await wrap(box.get(e.key));
    if (now && now.ts === e.ts && now.del === e.del) box.delete(e.key);
  }
  await finished;
}

/** Ghi thay đổi lấy từ Turso, trừ những bản ghi vừa sửa trên máy và chưa kịp đẩy. Trả về những gì đã ghi. */
export async function applyRemote(changes) {
  const list = changes.filter((c) => shared(c.store, c.id) && (c.store === 'meta' || DATA_STORES.includes(c.store)));
  if (!list.length) return [];
  const db = await open();
  const tx = db.transaction([...new Set([...list.map((c) => c.store), 'outbox'])], 'readwrite');
  const finished = done(tx);
  finished.catch(() => {});
  const applied = [];
  for (const c of list) {
    if (await wrap(tx.objectStore('outbox').get(`${c.store}/${c.id}`))) continue;
    const os = tx.objectStore(c.store);
    if (c.deleted) os.delete(c.id);
    else os.put(c.store === 'meta' ? { key: c.id, value: c.value } : c.value);
    applied.push(c);
  }
  await finished;
  return applied;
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
