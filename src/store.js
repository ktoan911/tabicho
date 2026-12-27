// Kho dữ liệu trong bộ nhớ, đồng bộ với IndexedDB.
// Toàn bộ bản ghi (trừ ảnh) được nạp một lần khi mở app; mọi thay đổi ghi xuống IndexedDB
// rồi phát sự kiện để màn hình hiện tại vẽ lại.

import * as idb from './db.js';
import { DATA_STORES } from './db.js';
import { today } from './lib/dates.js';

const state = Object.fromEntries(DATA_STORES.map((s) => [s, []]));
const maps = Object.fromEntries(DATA_STORES.map((s) => [s, new Map()]));
let meta = {};
const listeners = new Set();
let emitQueued = false;

export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
const nowIso = () => new Date().toISOString();

function reindex(store) {
  maps[store] = new Map(state[store].map((r) => [r.id, r]));
}

export async function init() {
  const loaded = await Promise.all([...DATA_STORES.map((s) => idb.getAll(s)), idb.getAll('meta')]);
  DATA_STORES.forEach((s, i) => {
    state[s] = loaded[i];
    reindex(s);
  });
  meta = Object.fromEntries(loaded[loaded.length - 1].map((m) => [m.key, m.value]));
}

/** Ảnh chụp dữ liệu hiện tại (chỉ đọc) cho các hàm thống kê. */
export function snapshot() {
  return { ...state, meta };
}

export const all = (store) => state[store];
export const get = (store, id) => (id ? maps[store].get(id) || null : null);

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let emitRemote = true;

/** `remote`: thay đổi đến từ máy khác, không phải do người dùng vừa làm ở đây. */
function emit(remote = false) {
  if (!remote) emitRemote = false;
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    const info = { remote: emitRemote };
    emitRemote = true;
    for (const fn of listeners) {
      try {
        fn(info);
      } catch (err) {
        console.error(err);
      }
    }
  });
}

function upsertLocal(store, record) {
  const list = state[store];
  const i = list.findIndex((r) => r.id === record.id);
  if (i >= 0) list[i] = record;
  else list.push(record);
  maps[store].set(record.id, record);
}

function removeLocal(store, ids) {
  const set = new Set(ids);
  state[store] = state[store].filter((r) => !set.has(r.id));
  for (const id of set) maps[store].delete(id);
}

function stamp(store, record) {
  const prev = record.id ? maps[store].get(record.id) : null;
  const ts = nowIso();
  return { ...prev, ...record, id: record.id || uid(), createdAt: prev?.createdAt || record.createdAt || ts, updatedAt: ts };
}

/** Thêm mới hoặc cập nhật một bản ghi. Trả về bản ghi đã lưu. */
export async function save(store, record) {
  const full = stamp(store, record);
  await idb.write([{ store, put: full }]);
  upsertLocal(store, full);
  emit();
  return full;
}

/** Lưu nhiều bản ghi thuộc nhiều kho trong một giao dịch. entries = [[store, record], …] */
export async function saveMany(entries) {
  const stamped = entries.map(([store, record]) => [store, stamp(store, record)]);
  const byStore = new Map();
  for (const [store, rec] of stamped) {
    if (!byStore.has(store)) byStore.set(store, []);
    byStore.get(store).push(rec);
  }
  await idb.write([...byStore.entries()].map(([store, put]) => ({ store, put })));
  for (const [store, rec] of stamped) upsertLocal(store, rec);
  emit();
  return stamped.map(([, rec]) => rec);
}

/**
 * Xoá một bản ghi cùng những gì phụ thuộc vào nó:
 * - địa điểm: xoá các lượt ghé (và ảnh của chúng); vật sưu tầm, quẻ, bùa, lịch nhắc giữ lại nhưng bỏ liên kết
 * - lượt ghé, vật sưu tầm, quẻ, bùa, nhật ký: xoá ảnh đính kèm
 * - sổ goshuincho: goshuin trong sổ được giữ lại, bỏ số trang
 * - chuyến đi: lượt ghé được giữ lại; khoản chi và lịch nhắc đặt vé của chuyến bị xoá
 * - tuyến tự tạo: xoá tiến độ của tuyến
 * - món ăn, lễ hội gắn với địa điểm bị xoá: giữ lại, bỏ liên kết
 */
export async function remove(store, id) {
  const rec = get(store, id);
  if (!rec) return;
  const ops = [{ store, del: id }];
  const puts = [];
  const dels = new Map([[store, [id]]]);
  const photoIds = [...(rec.photoIds || [])];
  const addDel = (s, ids) => {
    if (!ids.length) return;
    dels.set(s, [...(dels.get(s) || []), ...ids]);
    ops.push({ store: s, del: ids });
  };
  const patch = (s, r, changes) => puts.push([s, { ...r, ...changes, updatedAt: nowIso() }]);

  if (store === 'places') {
    const visits = state.visits.filter((v) => v.placeId === id);
    for (const v of visits) photoIds.push(...(v.photoIds || []));
    addDel('visits', visits.map((v) => v.id));
    for (const s of ['items', 'fortunes', 'charms']) {
      for (const r of state[s]) if (r.placeId === id) patch(s, r, { placeId: null, placeName: r.placeName || rec.name });
    }
    for (const r of state.reminders) if (r.placeId === id) patch('reminders', r, { placeId: null });
    for (const r of state.progress) if (r.placeId === id) patch('progress', r, { placeId: null });
    for (const r of state.foods) if (r.placeId === id) patch('foods', r, { placeId: null, shop: r.shop || rec.name });
    for (const r of state.events) if (r.placeId === id) patch('events', r, { placeId: null });
  } else if (store === 'items') {
    for (const r of state.progress) if (r.itemId === id) patch('progress', r, { itemId: null });
  } else if (store === 'books') {
    if (rec.coverPhotoId) photoIds.push(rec.coverPhotoId);
    for (const r of state.items) if (r.bookId === id) patch('items', r, { bookId: null, page: null });
  } else if (store === 'trips') {
    for (const r of state.visits) if (r.tripId === id) patch('visits', r, { tripId: null });
    for (const r of state.diaries) if (r.tripId === id) patch('diaries', r, { tripId: null });
    addDel('expenses', state.expenses.filter((e) => e.tripId === id).map((e) => e.id));
    addDel('reminders', (rec.bookings || []).map((b) => b.reminderId).filter((rid) => rid && maps.reminders.has(rid)));
  } else if (store === 'routes') {
    addDel('progress', state.progress.filter((p) => p.routeId === id).map((p) => p.id));
  }

  const putByStore = new Map();
  for (const [s, r] of puts) {
    if (!putByStore.has(s)) putByStore.set(s, []);
    putByStore.get(s).push(r);
  }
  for (const [s, list] of putByStore) ops.push({ store: s, put: list });
  if (photoIds.length) ops.push({ store: 'photos', del: photoIds });

  if (trash) for (const pid of photoIds) trash.push(await getPhoto(pid));
  await idb.write(ops);
  for (const [s, ids] of dels) removeLocal(s, ids);
  for (const [s, r] of puts) upsertLocal(s, r);
  for (const pid of photoIds) revokePhoto(pid);
  emit();
}

// ---- hoàn tác một loạt thay đổi ----

let trash = null; // khi đang theo dõi: nơi giữ ảnh vừa bị xoá để có thể trả lại

/**
 * Chạy `fn` và ghi lại mọi bản ghi mà nó thêm, sửa, xoá.
 * @param {() => Promise<void>} fn
 * @returns {Promise<() => Promise<number>>} hàm hoàn tác; trả về số mục được giữ nguyên vì đã bị sửa sau đó
 */
export async function track(fn) {
  const before = Object.fromEntries(DATA_STORES.map((s) => [s, new Map(maps[s])]));
  const metaBefore = meta;
  const photos = [];
  trash = photos;
  const diff = () => {
    const out = [];
    for (const s of DATA_STORES) {
      for (const id of new Set([...before[s].keys(), ...maps[s].keys()])) {
        const a = before[s].get(id);
        const b = maps[s].get(id);
        if (a !== b) out.push({ store: s, id, a, b });
      }
    }
    return out;
  };
  const undoOf = (changes, metaKeys, metaAfter) => async () => {
    let kept = 0;
    const ops = [];
    const back = [];
    for (const c of changes) {
      if (maps[c.store].get(c.id) !== c.b) {
        kept++;
        continue;
      }
      back.push(c);
      ops.push(c.a ? { store: c.store, put: c.a } : { store: c.store, del: c.id });
    }
    const metaBack = metaKeys.filter((k) => meta[k] === metaAfter[k]);
    kept += metaKeys.length - metaBack.length;
    for (const k of metaBack) ops.push(k in metaBefore ? { store: 'meta', put: { key: k, value: metaBefore[k] } } : { store: 'meta', del: k });
    const restore = photos.filter(Boolean);
    if (restore.length) ops.push({ store: 'photos', put: restore });
    await idb.write(ops);
    const added = [];
    for (const c of back) {
      if (c.a) upsertLocal(c.store, c.a);
      else removeLocal(c.store, [c.id]);
      const old = new Set(c.a?.photoIds || []);
      added.push(...(c.b?.photoIds || []).filter((id) => !old.has(id)));
    }
    const nextMeta = { ...meta };
    for (const k of metaBack) {
      if (k in metaBefore) nextMeta[k] = metaBefore[k];
      else delete nextMeta[k];
    }
    meta = nextMeta;
    const used = referencedPhotoIds();
    await deletePhotos(added.filter((id) => !used.has(id)));
    emit();
    return kept;
  };
  const snapshotUndo = () => undoOf(diff(), Object.keys({ ...metaBefore, ...meta }).filter((k) => metaBefore[k] !== meta[k]), meta);
  try {
    await fn();
  } catch (err) {
    // Hỏng giữa chừng: trả lại như cũ rồi mới báo lỗi.
    trash = null;
    await snapshotUndo()().catch(() => {});
    throw err;
  }
  trash = null;
  return snapshotUndo();
}

// ---- meta (cài đặt và trạng thái nhỏ) ----

export const getMeta = (key, fallback = null) => (key in meta ? meta[key] : fallback);

/** `quiet`: thay đổi không do người dùng bấm, nên không vẽ lại màn hình khi họ đang gõ dở. */
export async function setMeta(key, value, { quiet = false } = {}) {
  await idb.write([{ store: 'meta', put: { key, value } }]);
  meta = { ...meta, [key]: value };
  emit(quiet);
}

/** Ghi một khoá chỉ dùng trên máy này mà không vẽ lại màn hình. */
export async function setLocalMeta(key, value) {
  await idb.write([{ store: 'meta', put: { key, value } }], { local: true });
  meta = { ...meta, [key]: value };
}

// ---- đồng bộ ----

export const isTracking = () => trash !== null;
export const refresh = () => emit(true);

/** Nhận thay đổi từ Turso. changes = [{store, id, deleted, value}] */
export async function applyRemote(changes) {
  const fresh = changes.filter((c) => {
    if (c.store === 'meta') return c.deleted ? c.id in meta : JSON.stringify(meta[c.id]) !== JSON.stringify(c.value);
    const mine = maps[c.store]?.get(c.id);
    return c.deleted ? !!mine : JSON.stringify(mine) !== JSON.stringify(c.value);
  });
  const applied = await idb.applyRemote(fresh);
  for (const c of applied) {
    if (c.store === 'meta') {
      meta = { ...meta };
      if (c.deleted) delete meta[c.id];
      else meta[c.id] = c.value;
    } else if (c.deleted) removeLocal(c.store, [c.id]);
    else upsertLocal(c.store, c.value);
  }
  if (applied.length) emit(true);
}

// ---- ảnh ----

const urlCache = new Map(); // `${id}:${size}` → object URL

function revokePhoto(id) {
  for (const size of ['thumb', 'full']) {
    const key = `${id}:${size}`;
    if (urlCache.has(key)) {
      URL.revokeObjectURL(urlCache.get(key));
      urlCache.delete(key);
    }
  }
}

/** Lưu ảnh đã xử lý ({blob, thumb, w, h, takenAt, lat, lng}); trả về id. */
export async function addPhoto(data) {
  const id = uid();
  await idb.write([{ store: 'photos', put: { id, createdAt: nowIso(), ...data } }]);
  return id;
}

export const getPhoto = (id) => idb.getOne('photos', id);

export async function deletePhotos(ids) {
  const list = [...new Set(ids)].filter(Boolean);
  if (!list.length) return;
  await idb.write([{ store: 'photos', del: list }]);
  list.forEach(revokePhoto);
}

/** Object URL của ảnh (size: 'thumb' | 'full'); null nếu ảnh không còn. */
export async function photoUrl(id, size = 'thumb') {
  const key = `${id}:${size}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const rec = await getPhoto(id);
  const blob = rec && (size === 'thumb' ? rec.thumb || rec.blob : rec.blob || rec.thumb);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  if (urlCache.size > 400) {
    const [oldKey, oldUrl] = urlCache.entries().next().value;
    URL.revokeObjectURL(oldUrl);
    urlCache.delete(oldKey);
  }
  return url;
}

/** Id của mọi ảnh đang được một bản ghi nào đó dùng. */
export function referencedPhotoIds() {
  const ids = new Set();
  for (const s of ['visits', 'items', 'fortunes', 'charms', 'foods', 'diaries']) {
    for (const r of state[s]) for (const id of r.photoIds || []) ids.add(id);
  }
  for (const b of state.books) if (b.coverPhotoId) ids.add(b.coverPhotoId);
  return ids;
}

/** Xoá ảnh mồ côi (không còn bản ghi nào dùng) — dọn dẹp sau khi form bị đóng đột ngột. */
export async function sweepOrphanPhotos() {
  const used = referencedPhotoIds();
  const keys = await idb.getAllKeys('photos');
  const orphans = keys.filter((k) => !used.has(k));
  // Chỉ dọn trên máy này: trên Turso, máy khác có thể vẫn còn dùng tới.
  if (orphans.length) await idb.write([{ store: 'photos', del: orphans }, { store: 'outbox', del: orphans.map((id) => `photos/${id}`) }], { local: true });
  orphans.forEach(revokePhoto);
  return orphans.length;
}

// ---- sao lưu / khôi phục ----

/**
 * Thay toàn bộ dữ liệu bằng bản sao lưu, hoặc gộp vào dữ liệu hiện có (ghi đè theo id).
 * @param {{stores: Record<string, object[]>, meta: object, photos: object[]}} data
 */
export async function importAll(data, { replace }) {
  const ops = [];
  for (const s of DATA_STORES) {
    const list = data.stores[s] || [];
    if (replace) ops.push({ store: s, clear: true, put: list });
    else if (list.length) ops.push({ store: s, put: list });
  }
  if (replace) ops.push({ store: 'photos', clear: true });
  // Những khoá này không nằm trong bản sao lưu nên giữ nguyên trên máy này.
  const keepLocal = ['ai', 'turso', 'server'];
  const metaOps = [];
  if (replace) {
    const kept = keepLocal.filter((k) => k in meta).map((k) => ({ key: k, value: meta[k] }));
    metaOps.push({ store: 'meta', clear: true, put: kept });
  }
  const incoming = Object.entries(data.meta || {}).filter(([k]) => !keepLocal.includes(k)).map(([key, value]) => ({ key, value }));
  if (incoming.length) metaOps.push({ store: 'meta', put: incoming });
  await idb.write([...ops, ...metaOps]);
  // Ảnh ghi theo từng đợt nhỏ để không giữ một giao dịch quá lớn.
  const photos = data.photos || [];
  for (let i = 0; i < photos.length; i += 20) await idb.write([{ store: 'photos', put: photos.slice(i, i + 20) }]);
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
  await init();
  emit();
}

export async function clearAll() {
  await idb.write([...DATA_STORES, 'photos', 'meta', 'outbox'].map((s) => ({ store: s, clear: true })), { local: true });
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
  await init();
  emit();
}

// ---- thao tác nghiệp vụ dùng ở nhiều màn hình ----

/** Ghi một lượt ghé cho địa điểm; nếu nơi đó đang ở danh sách "muốn đi" thì bỏ đánh dấu. */
export async function addVisit(placeId, visit = {}) {
  const place = get('places', placeId);
  if (!place) throw new Error('Không tìm thấy địa điểm.');
  const entries = [['visits', { placeId, date: today(), photoIds: [], ...visit }]];
  if (place.wish) entries.push(['places', { ...place, wish: false }]);
  const [saved] = await saveMany(entries);
  return saved;
}

/** Tìm địa điểm theo tên (so khớp chính xác, không phân biệt hoa thường). */
export function findPlaceByName(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  return state.places.find((p) => p.name.trim().toLowerCase() === n) || null;
}

/** Tên hiển thị cho bản ghi có thể gắn với địa điểm hoặc chỉ có tên gõ tay. */
export function placeNameOf(record) {
  return get('places', record?.placeId)?.name || record?.placeName || '';
}
