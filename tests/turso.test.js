import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as turso from '../src/lib/turso.js';
import { createHrana } from './hrana.mjs';

// Đặt TURSO_TEST_URL=http://127.0.0.1:8080 để chạy cùng bộ kiểm thử này với một máy chủ libSQL thật (database trống).
const REAL = process.env.TURSO_TEST_URL;

function open() {
  const cfg = { url: 'libsql://test.turso.io', token: 'test-token' };
  const fetchImpl = REAL ? (url, init) => fetch(url.replace('https://test.turso.io', REAL), init) : createHrana().fetchImpl;
  return { cfg, opts: { fetchImpl } };
}

const rec = (id, ts, value = { id }) => ({ store: 'places', id, data: value && JSON.stringify(value), deleted: !value, ts });

test('địa chỉ database: nhận libsql:// và https://, từ chối địa chỉ không an toàn', () => {
  assert.equal(turso.tursoBase(' libsql://a-b.turso.io '), 'https://a-b.turso.io');
  assert.equal(turso.tursoBase('a-b.aws-ap-northeast-1.turso.io'), 'https://a-b.aws-ap-northeast-1.turso.io');
  for (const bad of ['', 'http://a.turso.io', 'https://u:p@a.turso.io', 'khong-co-cham']) assert.throws(() => turso.tursoBase(bad), /Địa chỉ database/);
});

test('sai token, mất mạng: báo lỗi dễ hiểu', async () => {
  const { cfg } = open();
  await assert.rejects(turso.prepare({ ...cfg, token: 'sai' }, { fetchImpl: createHrana().fetchImpl }), { code: 'auth' });
  await assert.rejects(turso.prepare(cfg, { fetchImpl: async () => { throw new TypeError('x'); } }), { code: 'network' });
});

test('ghi và đọc: bản mới thắng, xoá được ghi nhận, đọc tiếp từ con trỏ, ảnh nguyên vẹn', async () => {
  const { cfg, opts } = open();
  const id = await turso.prepare(cfg, opts);
  assert.match(id, /^[0-9a-f]{24}$/);
  assert.equal(await turso.prepare(cfg, opts), id);

  assert.deepEqual(await turso.pushRecords(cfg, [rec('a', 10, { id: 'a', name: "清水寺 'x'" }), rec('b', 10), rec('c', 10)], opts), []);
  const p1 = await turso.pullRecords(cfg, null, 2, opts);
  assert.equal(p1.more, true);
  assert.equal(p1.changes[0].value.name, "清水寺 'x'");
  const p2 = await turso.pullRecords(cfg, p1.cursor, 2, opts);
  assert.deepEqual(p2.changes.map((c) => c.id), ['c']);

  // Bản cũ hơn bị bỏ qua và được báo lại; bản xoá mới hơn thì thắng.
  const stale = await turso.pushRecords(cfg, [rec('a', 5, { id: 'a', name: 'cũ' }), rec('b', 20, null)], opts);
  assert.deepEqual(stale.map((s) => s.id), ['a']);
  assert.equal((await turso.fetchRecords(cfg, stale, opts))[0].value.name, "清水寺 'x'");
  const p3 = await turso.pullRecords(cfg, p2.cursor, 10, opts);
  assert.deepEqual(p3.changes, [{ store: 'places', id: 'b', deleted: true, value: null }]);
  assert.deepEqual((await turso.pullRecords(cfg, p3.cursor, 10, opts)).changes, []);

  const image = Uint8Array.from({ length: 3_000_001 }, (_, i) => (i * 7) % 256);
  await turso.pushPhoto(cfg, { id: 'p1', info: { w: 3 }, image, thumb: image.slice(0, 5), ts: 10 }, opts);
  const got = await turso.fetchPhoto(cfg, 'p1', opts);
  assert.equal(Buffer.compare(Buffer.from(got.image), Buffer.from(image)), 0);
  assert.deepEqual([...got.thumb], [0, 7, 14, 21, 28]);
  assert.equal(got.info.w, 3);
  assert.deepEqual([...(await turso.storedPhotoIds(cfg, opts))], ['p1']);
  assert.deepEqual(await turso.remoteStats(cfg, opts), { records: 2, photos: 1, bytes: 3_000_006 });
  await turso.deletePhotos(cfg, [{ id: 'p1', ts: 9 }], opts); // lệnh xoá cũ hơn ảnh thì không có tác dụng
  assert.ok(await turso.fetchPhoto(cfg, 'p1', opts));
  await turso.deletePhotos(cfg, [{ id: 'p1', ts: 11 }], opts);
  assert.equal(await turso.fetchPhoto(cfg, 'p1', opts), null);

  await turso.wipeAll(cfg, 99, opts);
  assert.ok((await turso.pullRecords(cfg, p3.cursor, 10, opts)).changes.every((c) => c.deleted));
  assert.equal((await turso.remoteStats(cfg, opts)).records, 0);
});

test('một câu lệnh hỏng thì cả giao dịch không được ghi', async () => {
  const { cfg, opts } = open();
  await turso.prepare(cfg, opts);
  const before = (await turso.pullRecords(cfg, null, 500, opts)).cursor;
  await assert.rejects(turso.transaction(cfg, [['INSERT INTO tabicho_records (store, id, data, deleted, ts, rev) VALUES (?, ?, ?, 0, 1, 9999)', 'places', 'z', '{}'], ['SELECT * FROM khong_co']], opts), { code: 'sql' });
  assert.deepEqual((await turso.pullRecords(cfg, before, 500, opts)).changes, []);
});
