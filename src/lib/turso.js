// Gọi cơ sở dữ liệu Turso (libSQL) qua api/turso.js, không cần thư viện. Địa chỉ và token nằm trong biến môi trường trên Vercel.
// Giao thức: https://docs.turso.tech/sdk/http/reference

import { apiFetch, gateError } from './api.js';

export class TursoError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'TursoError';
    this.code = code;
  }
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function encode(v) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  if (v instanceof Uint8Array) return { type: 'blob', base64: toBase64(v) };
  return { type: 'text', value: String(v) };
}

const decode = (c) => (c.type === 'null' ? null : c.type === 'integer' ? Number(c.value) : c.type === 'blob' ? fromBase64(c.base64 || '') : c.value);

const rowsOf = (r) => ({
  affected: r?.affected_row_count || 0,
  rows: (r?.rows || []).map((row) => Object.fromEntries(row.map((c, i) => [r.cols[i].name, decode(c)]))),
});

async function pipeline(requests, { signal, fetchImpl = apiFetch, timeoutMs = 60000 } = {}) {
  const stop = AbortSignal.timeout(timeoutMs);
  let res;
  let json = null;
  try {
    res = await fetchImpl('api/turso', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [...requests, { type: 'close' }] }),
      signal: signal ? AbortSignal.any([signal, stop]) : stop,
    });
    json = await res.json().catch(() => null);
  } catch {
    throw new TursoError('Không kết nối được tới Turso. Kiểm tra mạng.', 'network');
  }
  const gate = res.status === 404 ? null : gateError(res.status);
  if (gate) throw new TursoError(gate.message, gate.code);
  if (res.status === 401 || res.status === 403) throw new TursoError('Turso từ chối TURSO_AUTH_TOKEN. Tạo token mới có quyền đọc và ghi, sửa trên Vercel rồi Redeploy.', 'auth');
  if (res.status === 404) throw new TursoError('Không tìm thấy database. Kiểm tra TURSO_DATABASE_URL trên Vercel.', 'url');
  if (res.status === 413) throw new TursoError('Turso từ chối vì gói dữ liệu quá lớn.', 'size');
  if (!res.ok || !Array.isArray(json?.results)) throw new TursoError(`Turso đang lỗi (${json?.error?.message || json?.error || json?.message || `HTTP ${res.status}`}).`, 'server');
  const bad = json.results.find((r) => r.type === 'error');
  if (bad) throw sqlError(bad.error);
  return json.results.map((r) => r.response?.result);
}

function sqlError(e) {
  const msg = String(e?.message || 'không rõ lý do').slice(0, 200);
  if (/auth|permission|not authorized|read.?only|BLOCKED/i.test(`${e?.code} ${msg}`)) return new TursoError(`Token này không đủ quyền, hoặc database đang bị khoá (${msg}).`, 'auth');
  return new TursoError(`Turso báo lỗi: ${msg}`, 'sql');
}

const stmt = ([sql, ...args]) => ({ sql, args: args.map(encode) });

/** Chạy các câu lệnh lần lượt. stmts = [[sql, ...tham số], …] → [{rows, affected}] */
export async function run(stmts, opts) {
  const out = await pipeline(stmts.map((s) => ({ type: 'execute', stmt: stmt(s) })), opts);
  return stmts.map((_, i) => rowsOf(out[i]));
}

/** Như `run` nhưng tất cả nằm trong một giao dịch: hoặc ghi hết, hoặc không ghi gì. */
export async function transaction(stmts, opts) {
  const ok = (step) => ({ type: 'ok', step });
  const steps = [
    { stmt: { sql: 'BEGIN IMMEDIATE' } },
    ...stmts.map((s, i) => ({ condition: ok(i), stmt: stmt(s) })),
    { condition: ok(stmts.length), stmt: { sql: 'COMMIT' } },
    { condition: { type: 'not', cond: ok(stmts.length + 1) }, stmt: { sql: 'ROLLBACK' } },
  ];
  const [r] = await pipeline([{ type: 'batch', batch: { steps } }], opts);
  const failed = (r?.step_errors || []).slice(0, stmts.length + 2).find(Boolean);
  if (failed) throw sqlError(failed);
  if (!r?.step_results?.[stmts.length + 1]) throw new TursoError('Turso chưa ghi được giao dịch.', 'sql');
  return stmts.map((_, i) => rowsOf(r.step_results[i + 1]));
}

// ---------- Bảng dữ liệu ----------

// `rev` tăng một đơn vị sau mỗi giao dịch ghi, nhờ đó mỗi máy chỉ cần hỏi "có gì mới sau rev X".
// `ts` là thời điểm sửa (mili giây): bản sửa sau thắng bản sửa trước.
const SCHEMA = [
  ['CREATE TABLE IF NOT EXISTS tabicho_records (store TEXT NOT NULL, id TEXT NOT NULL, data TEXT, deleted INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL, rev INTEGER NOT NULL, PRIMARY KEY (store, id))'],
  ['CREATE INDEX IF NOT EXISTS tabicho_records_rev ON tabicho_records (rev, store, id)'],
  ['CREATE TABLE IF NOT EXISTS tabicho_photos (id TEXT PRIMARY KEY, info TEXT, image BLOB, thumb BLOB, deleted INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL)'],
  ['CREATE TABLE IF NOT EXISTS tabicho_state (k TEXT PRIMARY KEY, v)'],
  ["INSERT OR IGNORE INTO tabicho_state (k, v) VALUES ('rev', 0)"],
  ["INSERT OR IGNORE INTO tabicho_state (k, v) VALUES ('id', lower(hex(randomblob(12))))"],
];

const NEXT_REV = ["UPDATE tabicho_state SET v = v + 1 WHERE k = 'rev'"];
const REV = "(SELECT v FROM tabicho_state WHERE k = 'rev')";

/** Tạo bảng nếu chưa có. Trả về mã của database, để nhận ra khi người dùng đổi sang database khác. */
export async function prepare(opts) {
  await transaction(SCHEMA, opts);
  const [r] = await run([["SELECT v FROM tabicho_state WHERE k = 'id'"]], opts);
  return String(r.rows[0]?.v || '');
}

/**
 * Ghi các bản ghi. changes = [{store, id, data: chuỗi JSON | null, deleted, ts}]
 * @returns {Promise<object[]>} những thay đổi bị bỏ qua vì trên Turso đã có bản mới hơn
 */
export async function pushRecords(changes, opts) {
  const out = await transaction([NEXT_REV, ...changes.map((c) => [
    `INSERT INTO tabicho_records (store, id, data, deleted, ts, rev) VALUES (?, ?, ?, ?, ?, ${REV})
     ON CONFLICT (store, id) DO UPDATE SET data = excluded.data, deleted = excluded.deleted, ts = excluded.ts, rev = excluded.rev WHERE excluded.ts >= tabicho_records.ts`,
    c.store, c.id, c.deleted ? null : c.data, c.deleted ? 1 : 0, c.ts,
  ])], opts);
  return changes.filter((_, i) => !out[i + 1].affected);
}

const toChange = (r) => ({ store: r.store, id: r.id, deleted: !!r.deleted, value: r.deleted ? null : JSON.parse(r.data) });

/** Các bản ghi mới sau con trỏ {rev, store, id}. */
export async function pullRecords(cursor, limit, opts) {
  const c = cursor || { rev: 0, store: '', id: '' };
  const [r] = await run([['SELECT store, id, data, deleted, rev FROM tabicho_records WHERE (rev, store, id) > (?, ?, ?) ORDER BY rev, store, id LIMIT ?', c.rev, c.store, c.id, limit]], opts);
  const last = r.rows.at(-1);
  return { changes: r.rows.map(toChange), cursor: last ? { rev: last.rev, store: last.store, id: last.id } : c, more: r.rows.length === limit };
}

export async function fetchRecords(keys, opts) {
  const out = await run(keys.map((k) => ['SELECT store, id, data, deleted FROM tabicho_records WHERE store = ? AND id = ?', k.store, k.id]), opts);
  return out.flatMap((r) => r.rows.map(toChange));
}

export async function pushPhoto({ id, info, image, thumb, ts }, opts) {
  await run([[`INSERT INTO tabicho_photos (id, info, image, thumb, deleted, ts) VALUES (?, ?, ?, ?, 0, ?)
    ON CONFLICT (id) DO UPDATE SET info = excluded.info, image = excluded.image, thumb = excluded.thumb, deleted = 0, ts = excluded.ts WHERE excluded.ts >= tabicho_photos.ts`, id, JSON.stringify(info), image, thumb, ts]], opts);
}

export async function deletePhotos(list, opts) {
  await transaction(list.map((p) => ['UPDATE tabicho_photos SET image = NULL, thumb = NULL, deleted = 1, ts = ? WHERE id = ? AND ts <= ?', p.ts, p.id, p.ts]), opts);
}

export async function storedPhotoIds(opts) {
  const [r] = await run([['SELECT id FROM tabicho_photos WHERE deleted = 0']], opts);
  return new Set(r.rows.map((x) => x.id));
}

export async function fetchPhoto(id, opts) {
  const [r] = await run([['SELECT info, image, thumb FROM tabicho_photos WHERE id = ? AND deleted = 0', id]], opts);
  const p = r.rows[0];
  return p?.image ? { info: JSON.parse(p.info || '{}'), image: p.image, thumb: p.thumb } : null;
}

/** Đánh dấu xoá mọi thứ, để các máy khác cũng xoá theo. */
export async function wipeAll(ts, opts) {
  await transaction([
    NEXT_REV,
    [`UPDATE tabicho_records SET data = NULL, deleted = 1, ts = ?, rev = ${REV} WHERE deleted = 0`, ts],
    ['UPDATE tabicho_photos SET image = NULL, thumb = NULL, deleted = 1, ts = ? WHERE deleted = 0', ts],
  ], opts);
}

export async function remoteStats(opts) {
  const [a, b] = await run([
    ["SELECT count(*) AS n FROM tabicho_records WHERE deleted = 0 AND store <> 'meta'"],
    ['SELECT count(*) AS n, coalesce(sum(length(image) + length(thumb)), 0) AS bytes FROM tabicho_photos WHERE deleted = 0'],
  ], opts);
  return { records: a.rows[0].n, photos: b.rows[0].n, bytes: b.rows[0].bytes };
}
