import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PREFS, GRID, pref, prefFromAddress, prefName, REGIONS } from '../src/data/prefectures.js';
import { hasPos } from '../src/lib/geo.js';
import { schedule, optimize, travelMinutes, gmapsDirectionsUrl, gmapsPlaceUrl } from '../src/lib/planner.js';
import * as S from '../src/lib/stats.js';
import { CATEGORIES, KINDS } from '../src/models.js';

// ---------- Dữ liệu tỉnh ----------

test('prefectures: đủ 47 tỉnh, mã liên tục, ô bản đồ không trùng nhau', () => {
  assert.equal(PREFS.length, 47);
  assert.deepEqual(PREFS.map((p) => p.code), Array.from({ length: 47 }, (_, i) => i + 1));
  const cells = new Set(PREFS.map((p) => `${p.x},${p.y}`));
  assert.equal(cells.size, 47);
  for (const p of PREFS) {
    assert.ok(p.x >= 0 && p.x < GRID.cols && p.y >= 0 && p.y < GRID.rows, `${p.ja} nằm ngoài lưới`);
    assert.equal(p.tile.replace('/', ''), p.romaji, `${p.ja}: chữ trong ô phải khớp romaji`);
    assert.ok(p.tile.split('/').every((t) => t.length <= 5), `${p.ja}: mỗi dòng tối đa 5 chữ`);
    assert.ok(REGIONS.some((r) => r.id === p.region));
  }
  assert.equal(pref(13).ja, '東京都');
  assert.equal(prefName(1), 'Hokkaido');
  assert.equal(prefName(27), 'Osaka');
  assert.equal(prefName(99), '');
});

test('prefectures: suy ra tỉnh từ địa chỉ', () => {
  assert.equal(prefFromAddress({ 'ISO3166-2-lvl4': 'JP-13' }), 13);
  assert.equal(prefFromAddress({ province: '京都府' }), 26);
  assert.equal(prefFromAddress({}, '清水寺, 東山区, 京都市, 京都府, 日本'), 26);
  assert.equal(prefFromAddress('Naruto, Tokushima'), 36);
  assert.equal(prefFromAddress('Ōsaka, Japan'), 27);
  assert.equal(prefFromAddress({ 'ISO3166-2-lvl4': 'JP-99' }, ''), null);
  assert.equal(prefFromAddress(null, ''), null);
});

// ---------- Lộ trình ----------

const P = (id, lat, lng, extra = {}) => ({ id, lat, lng, stay: 30, ...extra });

test('planner: lịch trình tính giờ đến, chờ mở cửa và trễ giờ nhận goshuin', () => {
  const start = { lat: 35.0, lng: 135.75 };
  const a = P('a', 35.0, 135.76, { open: 9 * 60, close: 16 * 60 + 30 });
  const b = P('b', 35.0, 135.78, { close: 9 * 60 + 10 });
  const plan = schedule([a, b], { start, startMin: 8 * 60, mode: 'walk' });
  const t1 = travelMinutes(start, a, 'walk');
  assert.ok(Math.abs(plan.rows[0].arrive - (480 + t1)) < 1e-6);
  assert.ok(plan.rows[0].wait > 0, 'đến trước giờ mở thì phải chờ');
  assert.equal(plan.rows[0].begin, 540);
  assert.equal(plan.rows[0].depart, 570);
  assert.equal(plan.rows[1].late, true);
  assert.equal(plan.lateCount, 1);
  assert.ok(plan.totalMin > 90);
  const back = schedule([a], { start, startMin: 600, mode: 'walk', returnToStart: true });
  assert.ok(Math.abs(back.back - t1) < 1e-6);
  assert.ok(Math.abs(back.endMin - (600 + t1 + 30 + t1)) < 1e-6);
  // không có điểm xuất phát: bắt đầu ngay tại điểm đầu tiên
  assert.equal(schedule([a], { startMin: 600 }).rows[0].travel, 0);
});

test('planner: tối ưu ưu tiên không trễ giờ đóng rồi mới tới quãng đường', () => {
  const start = { lat: 35.0, lng: 135.70 };
  // Ba điểm thẳng hàng về phía đông; điểm xa nhất đóng sớm nhất.
  const near = P('near', 35.0, 135.71);
  const mid = P('mid', 35.0, 135.72);
  const far = P('far', 35.0, 135.73, { close: 10 * 60 });
  const opts = { start, startMin: 9 * 60, mode: 'walk' };
  const naive = schedule([near, mid, far], opts);
  assert.equal(naive.lateCount, 1, 'đi theo thứ tự gần → xa thì tới điểm xa bị trễ');
  const best = optimize([near, mid, far], opts);
  assert.equal(best.exact, true);
  assert.equal(best.plan.lateCount, 0);
  assert.equal(best.order[0].id, 'far');
  // Không có ràng buộc giờ: thứ tự gần → xa là ngắn nhất.
  const free = optimize([P('far', 35.0, 135.73), near, mid], opts);
  assert.deepEqual(free.order.map((s) => s.id), ['near', 'mid', 'far']);
});

test('planner: nhiều hơn 8 điểm vẫn cho lời giải tốt và bỏ qua điểm thiếu toạ độ', () => {
  const stops = [];
  for (let i = 0; i < 12; i++) stops.push(P(`s${i}`, 35 + 0.01 * ((i * 7) % 12), 135.7 + 0.012 * ((i * 5) % 12)));
  stops.push({ id: 'nopos', lat: null, lng: null });
  const opts = { start: { lat: 35.0, lng: 135.7 }, startMin: 540, mode: 'bike', returnToStart: true };
  const input = schedule(stops.filter(hasPos), opts);
  const best = optimize(stops, opts);
  assert.equal(best.exact, false);
  assert.equal(best.order.length, 12);
  assert.equal(new Set(best.order.map((s) => s.id)).size, 12);
  assert.ok(best.plan.totalMin <= input.totalMin + 1e-6, 'không được tệ hơn thứ tự ban đầu');
  assert.ok(best.plan.travelMin < input.travelMin * 0.8, 'phải rút ngắn đáng kể so với thứ tự xáo trộn');
});

test('planner: đường dẫn Google Maps', () => {
  const start = { lat: 35, lng: 135.7 };
  const order = Array.from({ length: 12 }, (_, i) => P(`s${i}`, 35 + i * 0.01, 135.7));
  const { url, truncated } = gmapsDirectionsUrl(order, { start, mode: 'transit' });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://www.google.com/maps/dir/');
  assert.equal(u.searchParams.get('origin'), '35.000000,135.700000');
  assert.equal(u.searchParams.get('destination'), '35.110000,135.700000');
  assert.equal(u.searchParams.get('travelmode'), 'transit');
  assert.equal(u.searchParams.get('waypoints').split('|').length, 9);
  assert.equal(truncated, true);
  assert.equal(gmapsDirectionsUrl([], {}).url, '');
  assert.ok(gmapsPlaceUrl({ lat: 35, lng: 135.7 }).includes('query=35.000000%2C135.700000'));
  assert.ok(gmapsPlaceUrl({}, '清水寺').includes(encodeURIComponent('清水寺')));
});

test('planner: ưu tiên tiền thì tận dụng vé tháng, đi tàu có tính tiền', () => {
  const pass = [{ name: 'A', lat: 35.0, lng: 135.0 }, { name: 'B', lat: 35.0, lng: 135.3 }];
  const home = { lat: 35.001, lng: 135.0 };
  const atB = P('b', 35.001, 135.3);
  const opts = { start: home, mode: 'transit', returnToStart: true };
  const full = schedule([atB], opts);
  assert.ok(full.yen > 0 && full.yen === full.fullYen);
  const cheap = schedule([atB], { ...opts, pass });
  assert.deepEqual([cheap.yen, cheap.fullYen], [0, full.yen]);
  assert.equal(cheap.rows[0].fare.via.exit.name, 'B');
  assert.equal(schedule([atB], { ...opts, mode: 'walk' }).yen, 0);
  const stops = [P('x', 35.2, 135.1), atB, P('y', 35.1, 135.35), P('z', 34.9, 135.2)];
  assert.ok(optimize(stops, { ...opts, pass, goal: 'money' }).plan.yen <= optimize(stops, { ...opts, pass }).plan.yen);
});

// ---------- Thống kê ----------

function sampleDb() {
  const places = [
    { id: 'p1', name: '清水寺', category: 'temple', pref: 26, rating: 5 },
    { id: 'p2', name: '伏見稲荷大社', category: 'shrine', pref: 26, rating: 4 },
    { id: 'p3', name: '姫路城', category: 'castle', pref: 28 },
    { id: 'p4', name: '浅草寺', category: 'temple', pref: 13, wish: true },
    { id: 'p5', name: '草津温泉', category: 'onsen', pref: 10, wish: true },
  ];
  const visits = [
    { id: 'v1', placeId: 'p1', date: '2025-11-20', cost: 500, companions: 'Lan, Minh' },
    { id: 'v2', placeId: 'p1', date: '2026-04-02', cost: 500, companions: 'Lan' },
    { id: 'v3', placeId: 'p2', date: '2026-04-02' },
    { id: 'v4', placeId: 'p3', date: '2026-12-26', cost: 1000 },
    { id: 'v5', placeId: 'gone', date: '2026-01-01' },
    { id: 'v6', placeId: 'p4', date: '2024-12-26' },
  ];
  const items = [
    { id: 'i1', kind: 'goshuin', placeId: 'p1', date: '2025-11-20', fee: 300 },
    { id: 'i2', kind: 'goshuin', placeId: 'p1', date: '2026-04-02', fee: 500, limited: true, limitedType: 'season' },
    { id: 'i3', kind: 'goshuin', placeId: 'p2', date: '2026-04-02', fee: 500 },
    { id: 'i4', kind: 'gojoin', placeId: 'p3', date: '2026-12-26', fee: 300 },
    { id: 'i5', kind: 'goshuin', placeName: 'đền không tên', date: '2024-12-26', fee: 300 },
  ];
  return {
    places, visits, items,
    books: [{ id: 'b1', totalPages: 2 }],
    fortunes: [{ id: 'f1', date: '2026-04-02', result: 'daikichi' }],
    charms: [{ id: 'c1', name: 'Bùa giao thông', date: '2026-04-02', price: 800, returnBy: '2027-04-02' }],
    trips: [{ id: 't1', name: 'Kyoto mùa xuân', startDate: '2026-04-01', endDate: '2026-04-03' }],
    expenses: [{ id: 'e1', tripId: 't1', date: '2026-04-01', type: 'transport', amount: 14000 }, { id: 'e2', tripId: 't1', date: '2026-04-02', type: 'lạ', amount: 1000 }],
    progress: [], meta: { prefMarks: [1] },
  };
}

test('stats: tổng, theo năm, theo tỉnh, chi tiêu', () => {
  const db = sampleDb();
  const all = S.totals(db);
  assert.deepEqual({ places: all.places, visits: all.visits, prefs: all.prefs, goshuin: all.goshuin, otherItems: all.otherItems, wishlist: all.wishlist },
    { places: 4, visits: 5, prefs: 3, goshuin: 4, otherItems: 1, wishlist: 2 });
  const y26 = S.totals(db, 2026);
  assert.deepEqual({ places: y26.places, visits: y26.visits, prefs: y26.prefs, goshuin: y26.goshuin }, { places: 3, visits: 3, prefs: 2, goshuin: 2 });

  assert.deepEqual(S.yearsWithData(db), [2026, 2025, 2024]);
  const years = S.byYear(db);
  assert.deepEqual(years.map((y) => [y.year, y.visits, y.newPlaces, y.goshuin]), [[2024, 1, 1, 1], [2025, 1, 1, 1], [2026, 3, 2, 2]]);

  const prefs = S.byPrefecture(db);
  assert.deepEqual([...prefs.keys()].sort((a, b) => a - b), [13, 26, 28]);
  assert.deepEqual({ ...prefs.get(26) }, { code: 26, places: 2, visits: 3, goshuin: 3, first: '2025-11-20' });
  assert.deepEqual([...S.visitedPrefs(db)].sort((a, b) => a - b), [1, 13, 26, 28]);
  assert.deepEqual([0, 1, 2, 3, 5, 6, 10, 11].map((n) => S.prefLevel(n)), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(S.prefLevel(0, true), 1);


  const sp = S.spend(db, 2026);
  assert.equal(sp.total, 1000 + 300 + 1500 + 800 + 14000 + 1000);
  assert.equal(sp.rows.find((r) => r.id === 'goshuin').value, 1000);
  assert.equal(sp.rows.find((r) => r.id === 'trip:other').value, 1000);
  assert.equal(S.spend(db).total, sp.total + 500 + 300 + 300);
});

// ---------- Danh mục ----------

test('models: danh mục không trùng id và chữ kanji', () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.id)).size, CATEGORIES.length);
  assert.equal(new Set(CATEGORIES.map((c) => c.icon)).size, CATEGORIES.length);
  assert.equal(new Set(KINDS.map((k) => k.id)).size, KINDS.length);
});

test('stats: nơi đi nhiều lần, tổng kết tháng và năm', () => {
  const db = { ...sampleDb(), foods: [{ id: 'f', date: '2026-04-02', name: 'うどん', taste: 5, price: 700 }, { id: 'g', date: '2026-04-02', name: 'x', wish: true }], diaries: [{ id: 'd', date: '2026-04-02', text: 'vui' }] };
  assert.deepEqual(S.repeatedPlaces(db).map((r) => [r.place.id, r.count]), [['p1', 2]]);
  assert.deepEqual(S.repeatedPlaces(db, '2026'), [], 'trong năm 2026 chưa nơi nào đến hai lần');
  const y = S.periodReview(db, '2026');
  assert.deepEqual([y.label, y.visits, y.places, y.days, y.goshuin, y.foods, y.diaries.length, y.trips.length, y.chart.length], ['năm 2026', 3, 3, 2, 2, 1, 1, 1, 12]);
  assert.deepEqual([y.newPlaces.map((p) => p.id), y.newPrefs, y.chart[3].visits], [['p2', 'p3'], [28], 2]);
  const m = S.periodReview(db, '2026-04');
  assert.deepEqual([m.label, m.visits, m.chart.length, m.chart[1].visits, m.trips.length, m.bestFoods[0].name], ['tháng 4/2026', 2, 30, 2, 1, 'うどん']);
  assert.equal(m.spend, 500 + 1000 + 800 + 15000 + 700);
  const empty = S.periodReview(db, '2020-02');
  assert.deepEqual([empty.visits, empty.spend, empty.trips.length, empty.chart.length], [0, 0, 0, 29]);
});
