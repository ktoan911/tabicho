// Đồng bộ với Turso. Turso giữ bản đầy đủ của mọi ghi chép và ảnh; máy giữ một bản để mở nhanh và dùng khi mất mạng.
//
// Mỗi lần ghi vào IndexedDB, db.js ghi thêm một dòng vào kho `outbox`. Ở đây lần lượt: đẩy các dòng đó lên Turso,
// lấy những thay đổi từ máy khác về, rồi tải ảnh lên và xuống. API key và token không bao giờ được đẩy lên.

import * as turso from './lib/turso.js';
import * as idb from './db.js';
import * as store from './store.js';

const BATCH = 80;
const BATCH_CHARS = 400000;
const PAGE = 400;
const EVERY_MS = 60000;
const AFTER_WRITE_MS = 1500;

const state = { phase: 'off', pending: 0, photosLeft: 0, lastAt: null, error: null };
const listeners = new Set();
let running = null;
let again = false;
let timer = null;
let preparedFor = '';

export const syncState = () => ({ ...state });
export function onSync(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function set(patch) {
  Object.assign(state, patch);
  for (const fn of listeners) fn(syncState());
}

const config = () => {
  const t = store.getMeta('turso', null);
  return t?.url && t?.token ? t : null;
};
export const syncOn = () => !!config();

const bytesOf = async (blob) => (blob ? new Uint8Array(await blob.arrayBuffer()) : null);
const jpeg = (bytes) => new Blob([bytes], { type: 'image/jpeg' });

// ---------- Ghi chép ----------

async function pushData(cfg) {
  const entries = (await idb.getAll('outbox')).filter((e) => e.store !== 'photos');
  for (let i = 0; i < entries.length;) {
    const batch = [];
    let chars = 0;
    while (i < entries.length && batch.length < BATCH && chars < BATCH_CHARS) {
      const e = entries[i++];
      const rec = await idb.getOne(e.store, e.id);
      const data = rec ? JSON.stringify(e.store === 'meta' ? rec.value ?? null : rec) : null;
      chars += data?.length || 0;
      batch.push({ ...e, data, deleted: data === null });
    }
    const stale = await turso.pushRecords(cfg, batch);
    await idb.settleOutbox(batch);
    // Máy khác đã sửa sau: lấy bản của họ về.
    if (stale.length) await store.applyRemote(await turso.fetchRecords(cfg, stale));
    set({ pending: entries.length - i });
  }
}

async function pullData(cfg) {
  let { cursor } = cfg;
  for (let more = true; more;) {
    const page = await turso.pullRecords(cfg, cursor, PAGE);
    if (page.changes.length) await store.applyRemote(page.changes);
    ({ cursor, more } = page);
    await store.setLocalMeta('turso', { ...config(), cursor });
  }
}

// ---------- Ảnh ----------

async function pushPhotos(cfg) {
  const entries = (await idb.getAll('outbox')).filter((e) => e.store === 'photos');
  if (!entries.length) return;
  const dels = entries.filter((e) => e.del);
  for (let i = 0; i < dels.length; i += BATCH) {
    await turso.deletePhotos(cfg, dels.slice(i, i + BATCH));
    await idb.settleOutbox(dels.slice(i, i + BATCH));
  }
  // Ảnh trong form chưa lưu thì chưa thuộc bản ghi nào: để lại cho lần sau, hoặc bị dọn nếu form bị bỏ.
  const used = store.referencedPhotoIds();
  const puts = entries.filter((e) => !e.del && used.has(e.id));
  const known = puts.some((e) => e.ts === idb.FIRST_TS) ? await turso.storedPhotoIds(cfg) : new Set();
  let left = puts.length;
  let failed = null;
  for (const e of puts) {
    set({ photosLeft: left-- });
    const rec = e.ts === idb.FIRST_TS && known.has(e.id) ? null : await idb.getOne('photos', e.id);
    try {
      if (rec) {
        const { id, blob, thumb, ...info } = rec;
        await turso.pushPhoto(cfg, { id, info, image: await bytesOf(blob || thumb), thumb: await bytesOf(thumb), ts: e.ts });
      }
      await idb.settleOutbox([e]);
    } catch (err) {
      if (err.code === 'network' || err.code === 'auth') throw err;
      failed = err; // một ảnh hỏng không chặn các ảnh còn lại
    }
  }
  if (failed) throw failed;
}

async function pullPhotos(cfg) {
  const have = new Set(await idb.getAllKeys('photos'));
  const missing = [...store.referencedPhotoIds()].filter((id) => !have.has(id));
  let left = missing.length;
  let got = 0;
  for (const id of missing) {
    set({ photosLeft: left-- });
    const p = await turso.fetchPhoto(cfg, id);
    if (!p) continue;
    await idb.write([{ store: 'photos', put: { ...p.info, id, blob: jpeg(p.image), thumb: p.thumb ? jpeg(p.thumb) : jpeg(p.image) } }], { local: true });
    got++;
  }
  if (got) store.refresh();
}

// ---------- Vòng đồng bộ ----------

async function round() {
  let cfg = config();
  if (preparedFor !== cfg.url) {
    const id = await turso.prepare(cfg);
    if (cfg.db !== id) {
      // Database khác, hoặc vừa được tạo lại: đẩy lên lại toàn bộ và đọc từ đầu.
      await idb.enqueueAll();
      await store.setLocalMeta('turso', { ...cfg, db: id, cursor: null });
    }
    preparedFor = cfg.url;
    cfg = config();
  }
  await pushData(cfg);
  await pullData(cfg);
  await pushPhotos(cfg);
  await pullPhotos(cfg);
}

const locked = (fn) => (navigator.locks ? navigator.locks.request('tabicho-sync', fn) : fn());

/** Đồng bộ ngay. Đang chạy thì chạy thêm một vòng nữa sau vòng này. Trả về true nếu mọi thứ đã khớp. */
export function syncNow() {
  if (!config()) return Promise.resolve(false);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    clearTimeout(timer);
    try {
      do {
        again = false;
        while (store.isTracking()) await new Promise((r) => { setTimeout(r, 300); }); // trợ lý đang sửa dở
        set({ phase: 'sync', error: null });
        await locked(async () => { if (config()) await round(); });
      } while (again && config());
      if (!config()) return false;
      const lastAt = new Date().toISOString();
      await store.setLocalMeta('turso', { ...config(), lastAt });
      set({ phase: 'idle', lastAt, pending: 0, photosLeft: 0 });
      return true;
    } catch (err) {
      console.warn('Đồng bộ Turso:', err);
      set({ phase: 'error', error: err?.message || 'Không đồng bộ được.', photosLeft: 0, pending: await idb.getAllKeys('outbox').then((k) => k.length, () => 0) });
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

function schedule() {
  if (!config()) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, AFTER_WRITE_MS);
}

/** Gọi một lần khi mở app, sau khi đã nạp dữ liệu. */
export function startSync() {
  const cfg = config();
  idb.trackChanges(!!cfg);
  if (cfg) set({ phase: 'idle', lastAt: cfg.lastAt || null });
  store.onChange(({ remote } = {}) => { if (!remote) schedule(); });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => syncNow());
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, EVERY_MS);
  syncNow();
}

/** Nối với một database. Dữ liệu đang có trên máy và trên Turso được gộp lại, bản sửa sau thắng. */
export async function connect({ url, token }) {
  const cfg = { url: turso.tursoBase(url), token: String(token || '').trim() };
  if (!cfg.token) throw new turso.TursoError('Dán token của database.', 'auth');
  await turso.prepare(cfg); // địa chỉ hoặc token sai thì dừng ở đây, chưa lưu gì
  if (running) await running;
  preparedFor = '';
  await store.setLocalMeta('turso', cfg);
  idb.trackChanges(true);
  if (!(await syncNow())) throw new Error(state.error || 'Đã nối nhưng chưa đồng bộ xong. App sẽ tự thử lại.');
  return turso.remoteStats(config());
}

/** Ngắt kết nối. Dữ liệu trên máy và trên Turso đều giữ nguyên. */
export async function disconnect() {
  clearTimeout(timer);
  idb.trackChanges(false);
  await store.setLocalMeta('turso', null);
  if (running) await running;
  await idb.write([{ store: 'outbox', clear: true }]);
  preparedFor = '';
  set({ phase: 'off', pending: 0, photosLeft: 0, lastAt: null, error: null });
}

/** Xoá sạch dữ liệu trên Turso (các máy khác đang nối cũng sẽ xoá theo), rồi ngắt kết nối. */
export async function wipeRemote() {
  if (running) await running;
  await turso.wipeAll(config(), Date.now());
  await disconnect();
}
