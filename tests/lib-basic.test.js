import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as D from '../src/lib/dates.js';
import * as G from '../src/lib/geo.js';
import * as T from '../src/lib/text.js';
import { readExif } from '../src/lib/exif.js';
import { createZip, readZip, crc32 } from '../src/lib/zip.js';
import { toCSV } from '../src/lib/csv.js';
import { parseNominatim } from '../src/lib/geocode.js';
import { bookUsage, nextFreePage, pageConflict } from '../src/lib/collection.js';

test('dates: cộng trừ ngày, năm nhuận, định dạng', () => {
  assert.equal(D.addDays('2026-12-26', 7), '2027-01-02');
  assert.equal(D.addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(D.addYears('2024-02-29', 1), '2025-02-28');
  assert.equal(D.diffDays('2026-12-26', '2027-01-01'), 6);
  assert.equal(D.fmtDate('2026-12-26'), '26/12/2026');
  assert.equal(D.fmtDateLong('2026-12-26'), 'Thứ bảy, 26/12/2026');
  assert.ok(D.isYmd('2026-02-28'));
  assert.ok(!D.isYmd('2026-02-30'));
  assert.ok(!D.isYmd('26/12/2026'));
  assert.equal(D.seasonOf('2026-11-03'), 'autumn');
  assert.equal(D.seasonOf('2026-01-03'), 'winter');
});

test('dates: giờ phút', () => {
  assert.equal(D.hmToMin('09:30'), 570);
  assert.equal(D.hmToMin('24:00'), null);
  assert.equal(D.hmToMin(''), null);
  assert.equal(D.minToHm(570), '09:30');
  assert.equal(D.minToHm(24 * 60 + 5), '00:05 (+1)');
  assert.equal(D.fmtDuration(95), '1 giờ 35 phút');
  assert.equal(D.fmtDuration(120), '2 giờ');
  assert.equal(D.fmtDuration(40), '40 phút');
});

test('dates: relDays', () => {
  assert.equal(D.relDays('2026-12-26', '2026-12-26'), 'hôm nay');
  assert.equal(D.relDays('2026-12-31', '2026-12-26'), 'còn 5 ngày');
  assert.equal(D.relDays('2026-12-20', '2026-12-26'), '6 ngày trước');
  assert.equal(D.relDays('2023-12-26', '2026-12-26'), '3 năm trước');
});

test('dates: số viết bằng kanji', () => {
  assert.equal(D.kanjiToNumber('二十六'), 26);
  assert.equal(D.kanjiToNumber('十'), 10);
  assert.equal(D.kanjiToNumber('十二'), 12);
  assert.equal(D.kanjiToNumber('三十'), 30);
  assert.equal(D.kanjiToNumber('廿三'), 23);
  assert.equal(D.kanjiToNumber('元'), 1);
  assert.equal(D.kanjiToNumber('二〇二六'), 2026);
  assert.equal(D.kanjiToNumber('８'), 8);
  assert.equal(D.kanjiToNumber('abc'), null);
});

test('dates: ngày viết trên goshuin', () => {
  assert.equal(D.parseJapaneseDate('令和八年十二月二十六日'), '2026-12-26');
  assert.equal(D.parseJapaneseDate('令和8年12月26日'), '2026-12-26');
  assert.equal(D.parseJapaneseDate('令和元年五月一日'), '2019-05-01');
  assert.equal(D.parseJapaneseDate('平成三十一年四月三十日'), '2019-04-30');
  assert.equal(D.parseJapaneseDate('奉拝 令和七年 一月 三日'), '2025-01-03');
  assert.equal(D.parseJapaneseDate('R8.1.3'), '2026-01-03');
  assert.equal(D.parseJapaneseDate('2026年12月26日'), '2026-12-26');
  assert.equal(D.parseJapaneseDate('2026/12/26'), '2026-12-26');
  assert.equal(D.parseJapaneseDate('令和八年十三月一日'), null);
  assert.equal(D.parseJapaneseDate('không có ngày'), null);
});

test('geo: khoảng cách và định dạng', () => {
  const tokyo = { lat: 35.681236, lng: 139.767125 };
  const kyoto = { lat: 34.985849, lng: 135.758767 };
  const km = G.distanceKm(tokyo, kyoto);
  assert.ok(km > 360 && km < 375, `Tokyo–Kyoto ≈ 365 km, tính ra ${km}`);
  assert.equal(G.distanceKm(tokyo, tokyo), 0);
  assert.equal(G.fmtDistance(0.347), '350 m');
  assert.equal(G.fmtDistance(2.44), '2,4 km');
  assert.equal(G.fmtDistance(38.2), '38 km');
  assert.ok(G.inJapan(tokyo));
  assert.ok(!G.inJapan({ lat: 21.03, lng: 105.85 }));
  assert.ok(!G.hasPos({ lat: null, lng: 1 }));
  assert.deepEqual(G.bounds([tokyo, kyoto]), [[kyoto.lat, kyoto.lng], [tokyo.lat, tokyo.lng]]);
  const sorted = G.sortByDistance([{ n: 'kyoto', ...kyoto }, { n: 'x' }, { n: 'tokyo', ...tokyo }], tokyo);
  assert.deepEqual(sorted.map((s) => s.item.n), ['tokyo', 'kyoto']);
});

test('text: kana sang romaji', () => {
  assert.equal(T.kanaToRomaji('きよみずでら'), 'kiyomizudera');
  assert.equal(T.kanaToRomaji('キヨミズデラ'), 'kiyomizudera');
  assert.equal(T.kanaToRomaji('しゅいん'), 'shuin');
  assert.equal(T.kanaToRomaji('にっこう'), 'nikkou');
  assert.equal(T.kanaToRomaji('まっちゃ'), 'matcha');
  assert.equal(T.kanaToRomaji('ラーメン'), 'raamen');
});

test('text: tìm kiếm không phân biệt dấu, kana hay romaji', () => {
  const fields = ['清水寺', 'Kiyomizu-dera', 'chùa Thanh Thuỷ', 'lá đỏ, đêm'];
  assert.ok(T.matches('kiyomizu', fields));
  assert.ok(T.matches('きよみず', fields));
  assert.ok(T.matches('清水', fields));
  assert.ok(T.matches('chua thanh', fields));
  assert.ok(T.matches('la do', fields));
  assert.ok(T.matches('', fields));
  assert.ok(!T.matches('kinkaku', fields));
  // trường âm: Tōdai-ji / とうだいじ / todaiji
  assert.ok(T.matches('とうだいじ', ['東大寺', 'Tōdai-ji']));
  assert.ok(T.matches('todaiji', ['東大寺', 'とうだいじ']));
  assert.ok(T.matches('ĐỀN', ['đền Meiji']));
});

test('text: thẻ và định dạng số', () => {
  assert.deepEqual(T.parseTags(' sakura, #lá đỏ ,, Sakura\nđêm'), ['sakura', 'lá đỏ', 'đêm']);
  assert.equal(T.fmtNumber(1234567), '1.234.567');
  assert.equal(T.fmtYen(500), '¥500');
  assert.equal(T.fmtYen(null), '');
  assert.equal(T.truncate('abcdef', 4), 'abc…');
});

// ---- EXIF ----

function buildJpegWithExif({ le = true } = {}) {
  const tiff = new DataView(new ArrayBuffer(190));
  const u16 = (o, v) => tiff.setUint16(o, v, le);
  const u32 = (o, v) => tiff.setUint32(o, v, le);
  const ascii = (o, s) => [...s].forEach((ch, i) => tiff.setUint8(o + i, ch.charCodeAt(0)));
  const entry = (o, tag, type, count, value, inline) => {
    u16(o, tag); u16(o + 2, type); u32(o + 4, count);
    if (inline) inline(o + 8); else u32(o + 8, value);
  };
  ascii(0, le ? 'II' : 'MM'); u16(2, 42); u32(4, 8);
  u16(8, 3);
  entry(10, 0x0112, 3, 1, 0, (p) => u16(p, 6));
  entry(22, 0x8769, 4, 1, 50);
  entry(34, 0x8825, 4, 1, 88);
  u32(46, 0);
  u16(50, 1);
  entry(52, 0x9003, 2, 20, 68);
  u32(64, 0);
  ascii(68, '2026:11:03 14:25:09');
  u16(88, 4);
  entry(90, 1, 2, 2, 0, (p) => ascii(p, 'N'));
  entry(102, 2, 5, 3, 142);
  entry(114, 3, 2, 2, 0, (p) => ascii(p, 'E'));
  entry(126, 4, 5, 3, 166);
  u32(138, 0);
  [[34, 1], [59, 1], [414, 10]].forEach(([n, d], i) => { u32(142 + i * 8, n); u32(146 + i * 8, d); });
  [[135, 1], [47, 1], [6, 1]].forEach(([n, d], i) => { u32(166 + i * 8, n); u32(170 + i * 8, d); });

  const tiffBytes = new Uint8Array(tiff.buffer);
  const out = new Uint8Array(2 + 4 + 6 + tiffBytes.length + 4);
  out.set([0xff, 0xd8, 0xff, 0xe1], 0);
  const size = 2 + 6 + tiffBytes.length;
  out[4] = size >> 8; out[5] = size & 0xff;
  out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 6);
  out.set(tiffBytes, 12);
  out.set([0xff, 0xda, 0xff, 0xd9], 12 + tiffBytes.length);
  return out;
}

test('exif: ngày chụp, GPS, hướng xoay (little- và big-endian)', () => {
  for (const le of [true, false]) {
    const meta = readExif(buildJpegWithExif({ le }));
    assert.equal(meta.date, '2026-11-03');
    assert.equal(meta.time, '14:25');
    assert.equal(meta.orientation, 6);
    assert.ok(Math.abs(meta.lat - 34.994833) < 1e-5, `lat ${meta.lat}`);
    assert.ok(Math.abs(meta.lng - 135.785) < 1e-5, `lng ${meta.lng}`);
  }
});

test('exif: dữ liệu rác không làm sập', () => {
  assert.deepEqual(readExif(new Uint8Array([1, 2, 3])), {});
  assert.deepEqual(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49])), {});
  const cut = buildJpegWithExif().slice(0, 80);
  assert.equal(typeof readExif(cut), 'object');
  assert.deepEqual(readExif(new ArrayBuffer(0)), {});
});

// ---- ZIP ----

test('zip: ghi rồi đọc lại, có nén và không nén, tên tệp UTF-8', async () => {
  const photo = new Uint8Array(5000).map((_, i) => (i * 31 + 7) % 256);
  const json = JSON.stringify({ ten: '清水寺', ghiChu: 'lá đỏ '.repeat(500) });
  const zip = await createZip([
    { name: 'data.json', data: json, deflate: true },
    { name: 'photos/ảnh-清水.jpg', data: photo },
    { name: 'empty.txt', data: '' },
  ], new Date(2026, 11, 26, 21, 52, 10));
  assert.equal(zip.type, 'application/zip');
  assert.ok(zip.size < new TextEncoder().encode(json).length + photo.length, 'data.json phải được nén');
  const files = await readZip(zip);
  assert.deepEqual([...files.keys()], ['data.json', 'photos/ảnh-清水.jpg', 'empty.txt']);
  assert.equal(await files.get('data.json').text(), json);
  assert.deepEqual(await files.get('photos/ảnh-清水.jpg').bytes(), photo);
  assert.equal(await files.get('empty.txt').text(), '');
});

test('zip: phát hiện tệp hỏng', async () => {
  await assert.rejects(readZip(new Uint8Array([1, 2, 3, 4])), /ZIP/);
  const zip = await createZip([{ name: 'a.txt', data: 'hello world, hello world' }]);
  const bytes = new Uint8Array(await zip.arrayBuffer());
  bytes[35] ^= 0xff; // làm hỏng nội dung → sai CRC
  const files = await readZip(bytes);
  await assert.rejects(files.get('a.txt').bytes(), /CRC/);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('csv: trích dẫn, BOM và chặn công thức', () => {
  const csv = toCSV(
    [{ a: 'x,y', b: 'dòng 1\ndòng 2', c: '=SUM(A1)', d: -5, e: ['t1', 't2'], f: null }],
    [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }, { key: 'd', label: 'D' }, { key: 'e', label: 'E' }, { key: 'f', label: 'F' }, { key: 'g', label: 'G', get: (r) => `"${r.a}"` }],
  );
  assert.ok(csv.startsWith('\ufeffA,B,C,D,E,F,G\r\n'));
  assert.ok(csv.includes('"x,y","dòng 1\ndòng 2",\'=SUM(A1),-5,"t1, t2",,"""x,y"""'));
});

test('geocode: đọc kết quả Nominatim', () => {
  const r = parseNominatim({
    lat: '34.9948561', lon: '135.7850463', name: '清水寺', category: 'amenity', type: 'place_of_worship',
    display_name: '清水寺, 清水坂, 東山区, 京都市, 京都府, 605-0862, 日本',
    address: { amenity: '清水寺', city_district: '東山区', city: '京都市', province: '京都府', 'ISO3166-2-lvl4': 'JP-26', country_code: 'jp' },
  });
  assert.equal(r.name, '清水寺');
  assert.equal(r.pref, 26);
  assert.equal(r.city, '京都市 東山区');
  assert.equal(r.lat, 34.994856);
  assert.equal(parseNominatim({ lat: 'x', lon: '1' }), null);
  assert.equal(parseNominatim({ lat: '21.03', lon: '105.85', address: { country_code: 'vn', city: 'Hà Nội' } }).pref, null);
});

test('collection: trang đã dùng trong sổ goshuincho', () => {
  const book = { id: 'b1', totalPages: 10 };
  const items = [
    { id: 'i1', bookId: 'b1', page: 1, date: '2026-01-01' },
    { id: 'i2', bookId: 'b1', page: 2, spread: true, date: '2026-01-02' },
    { id: 'i3', bookId: 'b1', date: '2026-01-03' },
    { id: 'i4', bookId: 'other', page: 1 },
  ];
  const u = bookUsage(book, items);
  assert.equal(u.used, 4);
  assert.equal(u.remaining, 6);
  assert.equal(u.pct, 40);
  assert.equal(u.pages.get(3).id, 'i2');
  assert.deepEqual(u.unplaced.map((i) => i.id), ['i3']);
  assert.equal(nextFreePage(book, items), 4);
  assert.equal(nextFreePage(book, items, true), 4);
  assert.equal(pageConflict(book, items, 3, false, 'new').id, 'i2');
  assert.equal(pageConflict(book, items, 2, true, 'i2'), null);
  assert.equal(pageConflict(book, items, 5, false, 'new'), null);
});
