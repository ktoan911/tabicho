import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PREFS, GRID, pref, prefFromAddress, prefLabel, prefShortJa, REGIONS } from '../src/data/prefectures.js';
import { BUILTIN_ROUTES } from '../src/data/routes.js';
import { distanceKm, hasPos, inJapan } from '../src/lib/geo.js';
import { schedule, optimize, travelMinutes, gmapsDirectionsUrl, gmapsPlaceUrl } from '../src/lib/planner.js';
import * as S from '../src/lib/stats.js';
import { computeBadges } from '../src/lib/badges.js';
import { nextOccurrence, statusOf, upcoming, toICS, defaultReturnBy } from '../src/lib/reminders.js';
import { allRoutes, routeProgress, stationPos, nearbyStations, parseStationLines, stationLines, stationKey } from '../src/lib/routes.js';
import { CATEGORIES, KINDS } from '../src/models.js';

// ---------- Dữ liệu tỉnh ----------

test('prefectures: đủ 47 tỉnh, mã liên tục, ô bản đồ không trùng nhau', () => {
  assert.equal(PREFS.length, 47);
  assert.deepEqual(PREFS.map((p) => p.code), Array.from({ length: 47 }, (_, i) => i + 1));
  const cells = new Set(PREFS.map((p) => `${p.x},${p.y}`));
  assert.equal(cells.size, 47);
  for (const p of PREFS) {
    assert.ok(p.x >= 0 && p.x < GRID.cols && p.y >= 0 && p.y < GRID.rows, `${p.ja} nằm ngoài lưới`);
    assert.equal([...p.short].length, 2, `${p.ja}: tên ngắn phải dài 2 ký tự`);
    assert.ok(REGIONS.some((r) => r.id === p.region));
  }
  assert.equal(pref(13).ja, '東京都');
  assert.equal(prefLabel(26), 'Kyoto (京都府)');
  assert.equal(prefShortJa(1), '北海道');
  assert.equal(prefShortJa(27), '大阪');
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

// ---------- Dữ liệu tuyến hành hương ----------

const BOX = {
  36: [33.5, 34.3, 133.6, 134.9], 39: [32.7, 33.9, 132.4, 134.4], 38: [32.8, 34.4, 132.0, 133.8], 37: [34.0, 34.6, 133.4, 134.5],
  30: [33.4, 34.4, 134.9, 136.1], 27: [34.2, 35.1, 135.0, 135.8], 29: [33.8, 34.8, 135.5, 136.3], 26: [34.7, 35.8, 134.8, 136.1],
  25: [34.7, 35.8, 135.7, 136.5], 28: [34.1, 35.7, 134.2, 135.5], 21: [35.1, 36.5, 136.2, 137.7], 14: [35.1, 35.7, 138.9, 139.8],
  11: [35.7, 36.3, 138.7, 139.95], 13: [35.5, 35.95, 138.9, 139.95], 10: [35.9, 37.1, 138.3, 139.7], 9: [36.1, 37.2, 139.3, 140.3],
  8: [35.7, 36.95, 139.6, 140.9], 12: [34.8, 36.2, 139.7, 140.9],
};

test('routes: số trạm, đánh số, tỉnh hợp lệ', () => {
  const expected = { shikoku88: 88, saigoku33: 33, bando33: 33, chichibu34: 34, tokyo10: 10, yanaka7: 7, miyako7: 7, ichinomiya: 91 };
  assert.deepEqual(Object.fromEntries(BUILTIN_ROUTES.map((r) => [r.id, r.stations.length])), expected);
  for (const r of BUILTIN_ROUTES) {
    assert.deepEqual(r.stations.map((s) => s.no), r.stations.map((_, i) => i + 1), `${r.id}: số thứ tự phải liên tục từ 1`);
    for (const s of r.stations) {
      assert.ok(s.name && s.reading, `${r.id} #${s.no}: thiếu tên hoặc cách đọc`);
      assert.ok(pref(s.pref), `${r.id} #${s.no}: mã tỉnh sai`);
      assert.ok((s.lat == null) === (s.lng == null), `${r.id} #${s.no}: toạ độ thiếu một nửa`);
    }
  }
});

test('routes: toạ độ nằm đúng tỉnh và các trạm liền nhau không cách nhau vô lý', () => {
  const maxHop = { shikoku88: 90, saigoku33: 130, bando33: 140, chichibu34: 12 };
  for (const r of BUILTIN_ROUTES) {
    for (const s of r.stations) {
      if (!hasPos(s)) continue;
      assert.ok(inJapan(s), `${r.id} #${s.no} nằm ngoài Nhật Bản`);
      const box = BOX[s.pref];
      assert.ok(box, `${r.id} #${s.no}: thiếu khung kiểm tra cho tỉnh ${s.pref}`);
      assert.ok(s.lat >= box[0] && s.lat <= box[1] && s.lng >= box[2] && s.lng <= box[3], `${r.id} #${s.no} ${s.name} (${s.lat}, ${s.lng}) nằm ngoài tỉnh ${pref(s.pref).romaji}`);
    }
    if (maxHop[r.id]) {
      assert.ok(r.stations.every(hasPos), `${r.id}: mọi trạm phải có toạ độ`);
      for (let i = 1; i < r.stations.length; i++) {
        const km = distanceKm(r.stations[i - 1], r.stations[i]);
        assert.ok(km < maxHop[r.id], `${r.id}: #${i} → #${i + 1} cách ${km.toFixed(1)} km`);
        assert.ok(km > 0.01, `${r.id}: #${i} và #${i + 1} trùng toạ độ`);
      }
    }
  }
  // vài mốc đã biết
  const shikoku = BUILTIN_ROUTES[0].stations;
  assert.equal(shikoku[0].name, '霊山寺');
  assert.equal(shikoku[74].name, '善通寺');
  assert.equal(shikoku[87].name, '大窪寺');
  assert.equal(shikoku.filter((s) => s.pref === 36).length, 24); // 1–23 và 66 (雲辺寺 nằm trên đất Tokushima)
  assert.equal(shikoku.filter((s) => s.pref === 39).length, 16);
  assert.equal(shikoku.filter((s) => s.pref === 38).length, 26);
  assert.equal(shikoku.filter((s) => s.pref === 37).length, 22);
  const kiyomizu = BUILTIN_ROUTES[1].stations[15];
  assert.equal(kiyomizu.name, '清水寺');
  assert.ok(distanceKm(kiyomizu, { lat: 34.9949, lng: 135.785 }) < 0.3);
  const sensoji = BUILTIN_ROUTES[2].stations[12];
  assert.ok(distanceKm(sensoji, { lat: 35.7148, lng: 139.7967 }) < 0.3);
});

test('routes: tiến độ, vị trí tự định vị, trạm gần đây, tuyến tự tạo', () => {
  const custom = [{ id: 'c1', name: 'Bảy đền quanh nhà', stations: parseStationLines('Đền A | Den A | gần ga\nĐền B\n\n  Đền C | | ghi chú ') }];
  const routes = allRoutes(custom);
  assert.equal(routes.length, BUILTIN_ROUTES.length + 1);
  const c1 = routes.at(-1);
  assert.equal(c1.custom, true);
  assert.deepEqual(c1.stations.map((s) => [s.no, s.name, s.reading, s.note]), [[1, 'Đền A', 'Den A', 'gần ga'], [2, 'Đền B', '', ''], [3, 'Đền C', '', 'ghi chú']]);
  assert.equal(stationLines(c1.stations), 'Đền A | Den A | gần ga\nĐền B\nĐền C |  | ghi chú');

  const chichibu = routes.find((r) => r.id === 'chichibu34');
  const progress = [
    { id: 'chichibu34:1', routeId: 'chichibu34', no: 1, date: '2026-05-01' },
    { id: 'chichibu34:2', routeId: 'chichibu34', no: 2, date: '2026-05-01' },
    { id: 'chichibu34:99', routeId: 'chichibu34', no: 99, date: '2026-05-02' }, // trạm không tồn tại bị bỏ qua
    { id: 'c1:1', routeId: 'c1', no: 1, date: '2026-06-01' },
  ];
  const pr = routeProgress(chichibu, progress);
  assert.equal(pr.count, 2);
  assert.equal(pr.total, 34);
  assert.equal(pr.pct, 6);
  assert.equal(pr.next.no, 3);
  assert.equal(pr.complete, false);
  assert.equal(pr.lastDate, '2026-05-01');

  const tokyo = routes.find((r) => r.id === 'tokyo10');
  assert.equal(stationPos('tokyo10', tokyo.stations[0], {}), null);
  const overrides = { [stationKey('tokyo10', 1)]: { lat: 35.72, lng: 139.76 } };
  assert.deepEqual(stationPos('tokyo10', tokyo.stations[0], overrides), { lat: 35.72, lng: 139.76 });

  const near = nearbyStations(routes, progress, overrides, { lat: 36.0119, lng: 139.1066 }, 3, { onlyStarted: true });
  assert.ok(near.length > 0);
  assert.equal(near[0].station.no, 3); // 常泉寺 ngay tại điểm xét
  assert.ok(near.every((n) => n.route.id === 'chichibu34' && n.station.no > 2 && n.km <= 3));
  assert.ok(near.every((n, i) => i === 0 || near[i - 1].km <= n.km));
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

test('stats: tổng, theo năm, theo tỉnh, tỉ lệ chùa đền, chi tiêu', () => {
  const db = sampleDb();
  const all = S.totals(db);
  assert.deepEqual({ places: all.places, visits: all.visits, prefs: all.prefs, goshuin: all.goshuin, otherItems: all.otherItems, wishlist: all.wishlist },
    { places: 4, visits: 5, prefs: 3, goshuin: 4, otherItems: 1, wishlist: 2 });
  const y26 = S.totals(db, 2026);
  assert.deepEqual({ places: y26.places, visits: y26.visits, prefs: y26.prefs, goshuin: y26.goshuin }, { places: 3, visits: 3, prefs: 2, goshuin: 2 });

  assert.deepEqual(S.yearsWithData(db), [2026, 2025, 2024]);
  const years = S.byYear(db);
  assert.deepEqual(years.map((y) => [y.year, y.visits, y.newPlaces, y.goshuin]), [[2024, 1, 1, 1], [2025, 1, 1, 1], [2026, 3, 2, 2]]);
  assert.equal(S.byMonth(db, 2026)[3].visits, 2);
  assert.equal(S.byMonth(db, 2026)[11].visits, 1);

  const prefs = S.byPrefecture(db);
  assert.deepEqual([...prefs.keys()].sort((a, b) => a - b), [13, 26, 28]);
  assert.deepEqual({ ...prefs.get(26) }, { code: 26, places: 2, visits: 3, goshuin: 3, first: '2025-11-20' });
  assert.deepEqual([...S.visitedPrefs(db)].sort((a, b) => a - b), [1, 13, 26, 28]);
  assert.deepEqual([0, 1, 2, 3, 5, 6, 10, 11].map((n) => S.prefLevel(n)), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(S.prefLevel(0, true), 1);

  assert.deepEqual(S.faithSplit(db), { templePlaces: 2, shrinePlaces: 1, templeGoshuin: 2, shrineGoshuin: 1, otherGoshuin: 1 });
  assert.deepEqual(S.byCategory(db).map((c) => [c.id, c.value]), [['temple', 2], ['shrine', 1], ['castle', 1]]);

  const sp = S.spend(db, 2026);
  assert.equal(sp.total, 1000 + 300 + 1500 + 800 + 14000 + 1000);
  assert.equal(sp.rows.find((r) => r.id === 'goshuin').value, 1000);
  assert.equal(sp.rows.find((r) => r.id === 'trip:other').value, 1000);
  assert.equal(S.spend(db).total, sp.total + 500 + 300 + 300);

  const regions = S.regionCoverage(db);
  assert.equal(regions.find((r) => r.region === 'kinki').done, 2);
  assert.equal(regions.find((r) => r.region === 'hokkaido').done, 1);
  assert.equal(regions.reduce((n, r) => n + r.total, 0), 47);
});

test('stats: ngày này năm xưa và tổng kết năm', () => {
  const db = sampleDb();
  const otd = S.onThisDay(db, '2026-12-26');
  assert.equal(otd.length, 1);
  assert.equal(otd[0].year, 2024);
  assert.equal(otd[0].yearsAgo, 2);
  assert.equal(otd[0].visits[0].place.name, '浅草寺');
  assert.equal(otd[0].items.length, 1);

  const r = S.yearReview(db, 2026);
  assert.equal(r.visits, 3);
  assert.equal(r.places, 3);
  assert.equal(r.days, 2);
  assert.equal(r.newPlaces, 2);
  assert.deepEqual(r.newPrefs, [28]);
  assert.equal(r.goshuin, 2);
  assert.equal(r.limited, 1);
  assert.equal(r.busiestMonth.month, 4);
  assert.deepEqual(r.companions, [{ name: 'Lan', count: 1 }]);
  assert.equal(r.firstVisit.place.name, '清水寺');
  assert.equal(r.lastVisit.place.name, '姫路城');
  assert.equal(r.trips.length, 1);
  const empty = S.yearReview(db, 2020);
  assert.equal(empty.visits, 0);
  assert.equal(empty.busiestMonth, null);
  assert.equal(empty.firstVisit, null);
});

// ---------- Huy hiệu ----------

test('badges: tính mốc và ngày đạt được', () => {
  const db = sampleDb();
  const badges = computeBadges(db);
  const b = (id) => badges.find((x) => x.id === id);
  assert.equal(new Set(badges.map((x) => x.id)).size, badges.length, 'id huy hiệu không được trùng');
  assert.deepEqual([b('place-1').earned, b('place-1').earnedAt], [true, '2024-12-26']);
  assert.deepEqual([b('place-10').earned, b('place-10').value, b('place-10').target], [false, 4, 10]);
  assert.deepEqual([b('goshuin-1').earned, b('goshuin-1').earnedAt], [true, '2024-12-26']);
  assert.equal(b('pref-5').value, 3);
  assert.equal(b('pref-47').value, 4);
  assert.equal(b('daikichi').earned, true);
  assert.equal(b('kyo').earned, false);
  assert.equal(b('limited-5').value, 1);
  assert.equal(b('book-1').earned, false);
  assert.equal(b('kinds-3').value, 2);
  assert.equal(b('route-shikoku88').target, 88);
  for (const x of badges) assert.ok(x.value <= x.target && x.pct >= 0 && x.pct <= 100 && x.name && x.glyph, x.id);

  // hoàn thành một tuyến tự tạo + kín sổ
  db.progress = [{ id: 'r:1', routeId: 'r', no: 1, date: '2026-01-02' }, { id: 'r:2', routeId: 'r', no: 2, date: '2026-01-05' }];
  db.items.push({ id: 'i9', kind: 'goshuin', bookId: 'b1', page: 1, spread: true, date: '2026-01-03' });
  const routes = allRoutes([{ id: 'r', name: 'Hai đền', stations: [{ no: 1, name: 'A' }, { no: 2, name: 'B' }] }]);
  const again = computeBadges(db, routes);
  const done = again.find((x) => x.id === 'route-r');
  assert.deepEqual([done.earned, done.earnedAt], [true, '2026-01-05']);
  assert.equal(again.find((x) => x.id === 'book-1').earned, true);
  assert.equal(again.find((x) => x.id === 'hatsumode').earned, true);
});

// ---------- Lịch nhắc ----------

test('reminders: lần diễn ra kế tiếp', () => {
  const once = { repeat: 'none', startDate: '2027-01-01', endDate: '2027-01-07' };
  assert.deepEqual(nextOccurrence(once, '2026-12-26'), { start: '2027-01-01', end: '2027-01-07' });
  assert.equal(nextOccurrence(once, '2027-01-08'), null);

  const yearly = { repeat: 'yearly', startDate: '2020-11-15', endDate: '2020-11-30' };
  assert.deepEqual(nextOccurrence(yearly, '2026-12-01'), { start: '2027-11-15', end: '2027-11-30' });
  assert.deepEqual(nextOccurrence(yearly, '2026-11-20'), { start: '2026-11-15', end: '2026-11-30' });

  const newYear = { repeat: 'yearly', startDate: '2024-12-28', endDate: '2025-01-05' };
  assert.deepEqual(nextOccurrence(newYear, '2027-01-02'), { start: '2026-12-28', end: '2027-01-05' });
  assert.deepEqual(nextOccurrence(newYear, '2027-01-06'), { start: '2027-12-28', end: '2028-01-05' });

  const monthly = { repeat: 'monthly', startDate: '2026-01-28' };
  assert.deepEqual(nextOccurrence(monthly, '2026-12-26'), { start: '2026-12-28', end: '2026-12-28' });
  assert.deepEqual(nextOccurrence(monthly, '2026-12-29'), { start: '2027-01-28', end: '2027-01-28' });
  assert.deepEqual(nextOccurrence({ repeat: 'monthly', startDate: '2026-01-31' }, '2026-02-10'), { start: '2026-02-28', end: '2026-02-28' });
  assert.equal(nextOccurrence({ repeat: 'none', startDate: 'sai' }, '2026-01-01'), null);
  // lịch chưa tới ngày bắt đầu thì không lùi về quá khứ
  assert.deepEqual(nextOccurrence({ repeat: 'yearly', startDate: '2027-03-20' }, '2026-12-26'), { start: '2027-03-20', end: '2027-03-20' });
});

test('reminders: trạng thái, danh sách sắp tới, hạn trả omamori', () => {
  assert.equal(statusOf({ start: '2026-12-20', end: '2026-12-31' }, '2026-12-26'), 'active');
  assert.equal(statusOf({ start: '2026-12-30', end: '2026-12-31' }, '2026-12-26', 7), 'soon');
  assert.equal(statusOf({ start: '2027-02-01', end: '2027-02-01' }, '2026-12-26', 7), 'later');
  const list = upcoming(
    [
      { id: 'r1', title: 'Goshuin năm mới', kind: 'limited', repeat: 'yearly', startDate: '2025-01-01', endDate: '2025-01-07', leadDays: 10 },
      { id: 'r2', title: 'Lễ hội hè', repeat: 'yearly', startDate: '2025-07-15' },
      { id: 'r3', title: 'Lá đỏ', repeat: 'none', startDate: '2026-12-20', endDate: '2026-12-28' },
    ],
    [
      { id: 'c1', name: 'Bùa học hành', returnBy: '2026-12-01' },
      { id: 'c2', name: 'Bùa đã trả', returnBy: '2026-12-01', returned: true },
      { id: 'c3', name: 'Bùa sức khoẻ', returnBy: '2027-01-10' },
    ],
    '2026-12-26', 60,
  );
  assert.deepEqual(list.map((x) => [x.id, x.status]), [['charm:c1', 'overdue'], ['r3', 'active'], ['r1', 'soon'], ['charm:c3', 'soon']]);
  assert.equal(list[0].daysUntil, -25);
  assert.equal(defaultReturnBy('2026-01-03'), '2027-01-03');
  assert.equal(defaultReturnBy(''), '');
});

test('reminders: xuất .ics đúng chuẩn', () => {
  const ics = toICS(
    [{ id: 'r1', title: 'Goshuin giới hạn; mùa thu, lá đỏ', repeat: 'yearly', startDate: '2026-11-15', endDate: '2026-11-30', leadDays: 3, notes: 'dòng 1\ndòng 2', placeId: 'p1' },
      { id: 'r2', title: 'Ennichi', repeat: 'monthly', startDate: '2026-01-28', leadDays: 0 }],
    [{ id: 'c1', name: 'Bùa', returnBy: '2027-04-02' }, { id: 'c2', name: 'x', returnBy: '2027-04-02', returned: true }],
    () => '清水寺', new Date(Date.UTC(2026, 11, 26, 12, 52, 0)),
  );
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261115\r\nDTEND;VALUE=DATE:20261201'));
  assert.ok(ics.includes('RRULE:FREQ=YEARLY'));
  assert.ok(ics.includes('RRULE:FREQ=MONTHLY'));
  assert.ok(ics.includes('SUMMARY:Goshuin giới hạn\\; mùa thu\\, lá đỏ'));
  assert.ok(ics.includes('DESCRIPTION:dòng 1\\ndòng 2'));
  assert.ok(ics.includes('LOCATION:清水寺'));
  assert.ok(ics.includes('TRIGGER:-P3D'));
  assert.ok(ics.includes('DTSTAMP:20261226T125200Z'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `dòng quá dài: ${line}`);
});

test('models: danh mục không trùng id và chữ kanji', () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.id)).size, CATEGORIES.length);
  assert.equal(new Set(CATEGORIES.map((c) => c.glyph)).size, CATEGORIES.length);
  assert.equal(new Set(KINDS.map((k) => k.id)).size, KINDS.length);
});
