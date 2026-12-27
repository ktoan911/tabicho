import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as turso from '../src/lib/turso.js';
import { createHrana } from './hrana.mjs';
import { login, asPage, withEnv } from './api-helpers.mjs';
import { POST } from '../api/turso.js';

// Đặt TURSO_TEST_URL=http://127.0.0.1:8080 để chạy cùng bộ kiểm thử này với một máy chủ libSQL thật (database trống).
const REAL = process.env.TURSO_TEST_URL;

/** Gọi qua đúng hàm api/turso.js, chỉ thay chặng cuối tới Turso. */
function open(token = 'test-token') {
  const hrana = REAL ? null : createHrana();
  const upstream = REAL ? (url, init) => real(url.replace('https://test.turso.io', REAL), init) : hrana.fetchImpl;
  return { fetchImpl: async (path, init) => {
    const env = { TURSO_DATABASE_URL: 'libsql://test.turso.io', TURSO_AUTH_TOKEN: token };
    return withEnv(env, upstream, async () => POST(asPage(path, { ...init, signal: undefined, cookie: await login() })));
  } };
}
const real = globalThis.fetch;

const rec = (id, ts, value = { id }) => ({ store: 'places', id, data: value && JSON.stringify(value), deleted: !value, ts });

test('sai token, chưa đăng nhập, mất mạng: báo lỗi dễ hiểu', async () => {
  if (!REAL) await assert.rejects(turso.prepare(open('sai')), { code: 'auth' });
  await assert.rejects(turso.prepare({ fetchImpl: async () => Response.json({}, { status: 440 }) }), { code: 'login' });
  await assert.rejects(turso.prepare({ fetchImpl: async () => { throw new TypeError('x'); } }), { code: 'network' });
});

test('ghi và đọc: bản mới thắng, xoá được ghi nhận, đọc tiếp từ con trỏ, ảnh nguyên vẹn', async () => {
  const opts = open();
  const id = await turso.prepare(opts);
  assert.match(id, /^[0-9a-f]{24}$/);
  assert.equal(await turso.prepare(opts), id);

  assert.deepEqual(await turso.pushRecords([rec('a', 10, { id: 'a', name: "清水寺 'x'" }), rec('b', 10), rec('c', 10)], opts), []);
  const p1 = await turso.pullRecords(null, 2, opts);
  assert.equal(p1.more, true);
  assert.equal(p1.changes[0].value.name, "清水寺 'x'");
  const p2 = await turso.pullRecords(p1.cursor, 2, opts);
  assert.deepEqual(p2.changes.map((c) => c.id), ['c']);

  // Bản cũ hơn bị bỏ qua và được báo lại; bản xoá mới hơn thì thắng.
  const stale = await turso.pushRecords([rec('a', 5, { id: 'a', name: 'cũ' }), rec('b', 20, null)], opts);
  assert.deepEqual(stale.map((s) => s.id), ['a']);
  assert.equal((await turso.fetchRecords(stale, opts))[0].value.name, "清水寺 'x'");
  const p3 = await turso.pullRecords(p2.cursor, 10, opts);
  assert.deepEqual(p3.changes, [{ store: 'places', id: 'b', deleted: true, value: null }]);
  assert.deepEqual((await turso.pullRecords(p3.cursor, 10, opts)).changes, []);

  const image = Uint8Array.from({ length: 3_000_001 }, (_, i) => (i * 7) % 256);
  await turso.pushPhoto({ id: 'p1', info: { w: 3 }, image, thumb: image.slice(0, 5), ts: 10 }, opts);
  const got = await turso.fetchPhoto('p1', opts);
  assert.equal(Buffer.compare(Buffer.from(got.image), Buffer.from(image)), 0);
  assert.deepEqual([...got.thumb], [0, 7, 14, 21, 28]);
  assert.equal(got.info.w, 3);
  assert.deepEqual([...(await turso.storedPhotoIds(opts))], ['p1']);
  assert.deepEqual(await turso.remoteStats(opts), { records: 2, photos: 1, bytes: 3_000_006 });
  await turso.deletePhotos([{ id: 'p1', ts: 9 }], opts); // lệnh xoá cũ hơn ảnh thì không có tác dụng
  assert.ok(await turso.fetchPhoto('p1', opts));
  await turso.deletePhotos([{ id: 'p1', ts: 11 }], opts);
  assert.equal(await turso.fetchPhoto('p1', opts), null);

  await turso.wipeAll(99, opts);
  assert.ok((await turso.pullRecords(p3.cursor, 10, opts)).changes.every((c) => c.deleted));
  assert.equal((await turso.remoteStats(opts)).records, 0);
});

test('một câu lệnh hỏng thì cả giao dịch không được ghi', async () => {
  const opts = open();
  await turso.prepare(opts);
  const before = (await turso.pullRecords(null, 500, opts)).cursor;
  await assert.rejects(turso.transaction([['INSERT INTO tabicho_records (store, id, data, deleted, ts, rev) VALUES (?, ?, ?, 0, 1, 9999)', 'places', 'z', '{}'], ['SELECT * FROM khong_co']], opts), { code: 'sql' });
  assert.deepEqual((await turso.pullRecords(before, 500, opts)).changes, []);
});
