// Kiểm thử lịch trình, tiền bạc, ngày lễ, thời tiết, vé tàu, nơi trùng, tìm Google, sao lưu.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sortEntries, byDay, shiftFrom, lateness, warnings, punctuality, tripSummary } from '../src/lib/timeline.js';
import { budgetState, spendEntries } from '../src/lib/money.js';
import { holidaysOf, holidayOn } from '../src/lib/holidays.js';
import { forecastUrl, parseForecast, describeCode, fetchForecast, forecastLine, summarizeClimate, fetchClimate, climateLine } from '../src/lib/weather.js';
import { overall } from '../src/lib/food.js';
import { stationKey, nearStations } from '../src/lib/rail.js';
import { fareForKm, tripFare, bestExits, yahooTransitUrl, fareQuestion, farePrompt, fareResult, passStationsResult } from '../src/lib/fares.js';
import { duplicatePairs, pairKey, mergePlaces } from '../src/lib/duplicates.js';
import { searchWeb, parseGrounded, SEARCH_MODELS } from '../src/lib/search.js';
import { buildBackup, parseBackup, referencedPhotos, BACKUP_STORES } from '../src/lib/backup.js';
import { DATA_STORES } from '../src/db.js';
import { hmToMin } from '../src/lib/dates.js';
import { fileSlug } from '../src/lib/text.js';


// ---------- Lịch trình ----------

const T = [
  { id: 'a', date: '2027-04-03', start: '09:00', end: '10:00', title: 'Đi tàu', type: 'move' },
  { id: 'b', date: '2027-04-03', start: '10:15', end: '11:30', title: '清水寺', type: 'visit', placeId: 'p1' },
  { id: 'c', date: '2027-04-03', start: '12:00', end: '13:00', title: 'Ăn trưa', type: 'eat' },
  { id: 'd', date: '2027-04-04', start: '08:00', end: '09:00', title: 'Ngày hai', type: 'visit' },
  { id: 'e', date: '2027-04-03', title: 'Không có giờ', type: 'note' },
];

test('lịch trình: sắp theo ngày và giờ, mục không giờ nằm cuối ngày', () => {
  const sorted = sortEntries([T[3], T[4], T[2], T[0], T[1]]);
  assert.deepEqual(sorted.map((e) => e.id), ['a', 'b', 'c', 'e', 'd']);
  const days = byDay(T);
  assert.equal(days.length, 2);
  assert.equal(days[0].entries.length, 4);
});

test('lịch trình: dời các mục sau khi trễ, không đụng mục đã xong và ngày khác', () => {
  const list = T.map((e) => (e.id === 'a' ? { ...e, status: 'done' } : e));
  const out = shiftFrom(list, 'b', 30);
  const get = (id) => out.find((e) => e.id === id);
  assert.equal(get('a').start, '09:00');
  assert.equal(get('b').start, '10:45');
  assert.equal(get('b').end, '12:00');
  assert.equal(get('c').start, '12:30');
  assert.equal(get('d').start, '08:00');
  assert.equal(get('e').start, undefined);
  assert.equal(shiftFrom(list, 'b', 0), list);
  assert.equal(shiftFrom(list, 'khong-co', 30), list);
  // không vượt quá cuối ngày
  assert.equal(shiftFrom([{ id: 'x', date: '2027-04-03', start: '23:30', end: '23:50' }], 'x', 60)[0].end, '23:59');
  // dời sớm lên
  assert.equal(shiftFrom(T, 'c', -15).find((e) => e.id === 'c').start, '11:45');
});

test('lịch trình: phát hiện đang trễ', () => {
  assert.deepEqual(lateness(T, '2027-04-03', hmToMin('09:20')), { entry: T[0], minutes: 20 });
  assert.equal(lateness(T, '2027-04-03', hmToMin('08:50')), null);
  const started = T.map((e) => (e.id === 'a' ? { ...e, status: 'done' } : e));
  assert.equal(lateness(started, '2027-04-03', hmToMin('10:40')).entry.id, 'b');
  assert.equal(lateness(T, '2027-04-05', 600), null);
});

test('lịch trình: cảnh báo chồng giờ, giờ đóng cửa, chuyến tàu cuối', () => {
  const day = [
    { id: '1', date: 'd', start: '09:00', end: '10:30', title: 'A' },
    { id: '2', date: 'd', start: '10:00', end: '11:00', title: 'B' },
    { id: '3', date: 'd', start: '16:30', end: '17:30', title: 'Chùa', placeId: 'p' },
    { id: '4', date: 'd', start: '22:00', end: '23:50', title: 'Về' },
    { id: '5', date: 'd', start: '07:00', end: '08:00', title: 'Sớm', placeId: 'p' },
  ];
  const w = warnings(day, { placeOf: () => ({ name: 'Chùa X', openFrom: '08:30', openTo: '17:00' }), lastTrain: '23:30' });
  assert.deepEqual(w.map((x) => `${x.id}:${x.kind}`).sort(), ['2:overlap', '3:closed', '4:lasttrain', '5:closed']);
  assert.match(w.find((x) => x.id === '3').text, /đóng cửa lúc 17:00/);
  assert.match(w.find((x) => x.id === '5').text, /mở cửa từ 08:30/);
  assert.deepEqual(warnings([{ id: '1', date: 'd', start: '09:00', end: '10:00', title: 'A', status: 'done' }, { id: '2', date: 'd', start: '09:30', title: 'B' }]), []);
});

test('lịch trình: so giờ dự kiến và thực tế', () => {
  const p = punctuality([
    { id: '1', title: 'A', start: '09:00', end: '10:00', aStart: '09:05', aEnd: '10:20' },
    { id: '2', title: 'B', start: '11:00', aStart: '11:40' },
    { id: '3', title: 'C', start: '13:00' },
  ]);
  assert.equal(p.count, 2);
  assert.equal(p.onTime, 1);
  assert.equal(p.avgDelay, 23);
  assert.equal(p.rows[0].realDur, 75);
  assert.equal(punctuality([]).count, 0);
});

test('tổng kết chuyến đi', () => {
  const places = [
    { id: 'p1', name: 'A', pref: 26, lat: 35.0, lng: 135.78, rating: 5 },
    { id: 'p2', name: 'B', pref: 26, lat: 35.01, lng: 135.78, rating: 3 },
    { id: 'p3', name: 'C', pref: 25, lat: 35.02, lng: 135.9 },
  ];
  const visits = [
    { id: 'v1', placeId: 'p1', date: '2027-04-03', time: '09:00', tripId: 't', cost: 500, photoIds: ['x', 'y'] },
    { id: 'v2', placeId: 'p2', date: '2027-04-03', time: '11:00', tripId: 't' },
    { id: 'v3', placeId: 'p3', date: '2027-04-04', time: '10:00', tripId: 't', cost: 300 },
  ];
  const allVisits = [...visits, { id: 'v0', placeId: 'p1', date: '2026-01-01' }];
  const trip = { id: 't', startDate: '2027-04-03', endDate: '2027-04-04', budget: 10000, timeline: [{ id: 'e1', status: 'done', start: '09:00', aStart: '09:00' }, { id: 'e2', status: 'skip', title: 'Bỏ lỡ', placeId: 'p9' }, { id: 'e3' }] };
  const s = tripSummary({ trip, visits, expenses: [{ amount: 12000 }], places, allVisits });
  assert.equal(s.days, 2);
  assert.equal(s.stops, 3);
  assert.equal(s.newPlaces, 2); // p1 đã ghé năm trước
  assert.deepEqual(s.newPrefs, [25]); // tỉnh 26 đã có từ trước
  assert.ok(s.km > 1 && s.km < 1.3, `km=${s.km}`); // chỉ nối các điểm cùng ngày
  assert.equal(s.spent, 12800);
  assert.equal(s.overBudget, true);
  assert.equal(s.perDay, 6400);
  assert.deepEqual(s.skipped, [{ id: 'e2', title: 'Bỏ lỡ', placeId: 'p9' }]);
  assert.equal(s.done, 1);
  assert.equal(s.planned, 3);
  assert.equal(s.photos, 2);
  assert.equal(s.best.placeId, 'p1');
});

// ---------- Tiền bạc ----------

test('ngân sách: mức cảnh báo', () => {
  assert.equal(budgetState(0, 0).level, 'none');
  assert.equal(budgetState(5000, 10000).level, 'ok');
  assert.equal(budgetState(8000, 10000).level, 'warn');
  assert.equal(budgetState(10000, 10000).level, 'warn');
  const over = budgetState(12500, 10000);
  assert.equal(over.level, 'over');
  assert.equal(over.left, -2500);
  assert.equal(over.pct, 125);
});

test('chi tiêu: gom mọi nguồn, bỏ món mới chỉ muốn thử', () => {
  const db = {
    expenses: [{ date: '2026-03-10', amount: 5000, type: 'transport' }, { date: '2025-03-10', amount: 999, type: 'food' }],
    visits: [{ date: '2026-03-11', cost: 600 }, { date: '2026-05-01' }],
    items: [{ date: '2026-03-11', fee: 500 }],
    charms: [{ date: '2026-01-01', price: 1000 }],
    foods: [{ date: '2026-03-12', price: 1200 }, { date: '2026-03-12', price: 9999, wish: true }],
    rides: [{ date: '2026-12-01', fare: 220 }],
  };
  assert.equal(spendEntries(db).length, 7);
});

// ---------- Ngày lễ ----------

test('ngày lễ 2026: đủ 16 ngày lễ gốc, nghỉ bù 6/5 và ngày nghỉ kẹp 22/9', () => {
  const h = holidaysOf(2026);
  assert.equal(h.size, 18);
  assert.equal(h.get('2026-01-12').ja, '成人の日');
  assert.equal(h.get('2026-03-20').ja, '春分の日');
  assert.equal(h.get('2026-05-06').ja, '振替休日');
  assert.equal(h.get('2026-07-20').ja, '海の日');
  assert.equal(h.get('2026-09-21').ja, '敬老の日');
  assert.equal(h.get('2026-09-22').ja, '国民の休日');
  assert.equal(h.get('2026-09-23').ja, '秋分の日');
  assert.equal(h.get('2026-10-12').ja, 'スポーツの日');
  assert.deepEqual([...h.keys()], [...h.keys()].sort());
});

test('ngày lễ các năm khác: 2024, 2025, 2027 và hai năm Olympic', () => {
  assert.equal(holidayOn('2024-02-12').ja, '振替休日'); // 11/2/2024 là chủ nhật
  assert.equal(holidayOn('2024-09-22').ja, '秋分の日');
  assert.equal(holidayOn('2024-09-23').ja, '振替休日');
  assert.equal(holidayOn('2025-05-06').ja, '振替休日'); // 4/5/2025 là chủ nhật
  assert.equal(holidayOn('2025-09-23').ja, '秋分の日');
  assert.equal(holidayOn('2027-03-21').ja, '春分の日');
  assert.equal(holidayOn('2027-03-22').ja, '振替休日');
  assert.equal(holidayOn('2027-09-22'), null);
  assert.equal(holidayOn('2021-07-23').ja, 'スポーツの日');
  assert.equal(holidayOn('2021-08-09').ja, '振替休日');
  assert.equal(holidayOn('2021-10-11'), null);
  assert.equal(holidayOn('2020-07-24').ja, 'スポーツの日');
  assert.equal(holidaysOf(2019).size, 0);
});

// ---------- Thời tiết ----------

test('thời tiết: dựng URL, đọc kết quả, báo lỗi dễ hiểu', async () => {
  const url = new URL(forecastUrl(35.01234, 135.76789, 5));
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(url.searchParams.get('latitude'), '35.012');
  assert.equal(url.searchParams.get('timezone'), 'Asia/Tokyo');
  assert.equal(url.searchParams.get('forecast_days'), '5');
  assert.match(url.searchParams.get('daily'), /weather_code/);
  const sample = { daily: { time: ['2027-04-03', '2027-04-04', 'rác'], weather_code: [0, 63, 3], temperature_2m_max: [18.4, 14], temperature_2m_min: [7.1, 9], precipitation_probability_max: [5, 85], sunrise: ['2027-04-03T05:27', '2027-04-04T05:26'], sunset: ['2027-04-03T18:03', '2027-04-04T18:04'] } };
  const list = parseForecast(sample);
  assert.equal(list.length, 2);
  assert.deepEqual({ ...list[0] }, { date: '2027-04-03', code: 0, label: 'Trời quang', glyph: '晴', tmax: 18.4, tmin: 7.1, pop: 5, rain: null, snow: 0, sunrise: '05:27', sunset: '18:03', wet: false });
  assert.equal(list[1].wet, true);
  assert.equal(list[1].glyph, '雨');
  assert.equal(describeCode(71).glyph, '雪');
  assert.equal(describeCode(12345).label, 'Chưa rõ');
  assert.deepEqual(parseForecast({}), []);
  assert.equal(forecastLine(list[1]), 'Mưa, 9–14°C, khả năng mưa 85%');
  const ok = await fetchForecast(35, 135, { fetchImpl: async () => ({ ok: true, json: async () => sample }) });
  assert.equal(ok.length, 2);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => { throw new TypeError('net'); } }), /Kiểm tra kết nối mạng/);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => ({ ok: false, status: 429 }) }), /hết lượt/);
  await assert.rejects(fetchClimate(1, 1, '2027-01-02', '2027-01-02', { fetchImpl: async () => ({ ok: false, status: 429 }) }), /hết lượt/);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => ({ ok: false, status: 500 }) }), /lỗi 500/);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /không trả về dữ liệu/);
});

// ---------- Sao lưu ----------

test('sao lưu: các kho mới đi theo bản sao lưu, ảnh món ăn được giữ', () => {
  assert.deepEqual([...BACKUP_STORES].sort(), [...DATA_STORES].sort());
  const snapshot = { foods: [{ id: 'f1', photoIds: ['ph1'] }], rides: [{ id: 'r1' }], stations: [{ id: 's1' }], events: [{ id: 'e1' }], goals: [{ id: 'g1' }], diaries: [{ id: 'd1', text: 'x', photoIds: ['ph2'] }], trips: [{ id: 't1', timeline: [{ id: 'x' }], checklist: [] }], meta: { checks: { unesco: {} }, ai: { apiKey: 'bí mật' } } };
  const data = buildBackup(snapshot, []);
  assert.equal(data.schema, 3);
  assert.equal(JSON.stringify(data).includes('bí mật'), false);
  const back = parseBackup(JSON.stringify(data));
  assert.equal(back.stores.foods.length, 1);
  assert.equal(back.stores.trips[0].timeline.length, 1);
  assert.deepEqual(back.meta, { checks: { unesco: {} } });
  assert.ok(referencedPhotos(back.stores).has('ph1') && referencedPhotos(back.stores).has('ph2'));
  // bản sao lưu cũ (schema 1) vẫn đọc được, kho mới để trống
  const old = parseBackup({ app: 'tabicho', schema: 1, stores: { places: [{ id: 'p' }] }, meta: {}, photos: [] });
  assert.deepEqual([old.stores.places.length, old.stores.foods.length], [1, 0]);
  assert.throws(() => parseBackup({ app: 'tabicho', schema: 4, stores: {} }), /phiên bản app mới hơn/);
});

test('tên tệp tải xuống: bỏ dấu tiếng Việt, giữ chữ Nhật, không còn ký tự lạ', () => {
  assert.equal(fileSlug('Kyoto mùa xuân'), 'Kyoto-mua-xuan');
  assert.equal(fileSlug('Đi Đà Nẵng / đường xa?'), 'Di-Da-Nang-duong-xa');
  assert.equal(fileSlug('清水寺 2026'), '清水寺-2026');
  assert.equal(fileSlug('  ../..//\\ '), 'tabicho');
  assert.equal(fileSlug('', 'chuyen-di'), 'chuyen-di');
  assert.ok(fileSlug('a'.repeat(200)).length <= 60);
});

// ---------- Thời tiết các năm trước ----------

test('thời tiết: tuyết trong dự báo và số liệu cùng dịp những năm trước', async () => {
  const [d] = parseForecast({ daily: { time: ['2027-01-02'], weather_code: [73], temperature_2m_max: [1], temperature_2m_min: [-5], snowfall_sum: [4.25] } });
  assert.equal(d.snow, 4.25);
  assert.match(forecastLine(d), /tuyết 4,3 cm/);
  const daily = { time: ['a', 'b'], temperature_2m_max: [2, 4], temperature_2m_min: [-4, -2], precipitation_sum: [3, 0], snowfall_sum: [6, 0] };
  assert.deepEqual(summarizeClimate([{ daily }]), { days: 2, tmax: 3, tmin: -3, rainPct: 50, snowPct: 50, snowMax: 6 });
  assert.equal(summarizeClimate([null, {}]), null);
  const urls = [];
  const c = await fetchClimate(36.7, 139.6, '2026-12-31', '2027-01-02', { fetchImpl: async (u) => { urls.push(new URL(u).searchParams.get('start_date')); return { ok: true, json: async () => ({ daily }) }; } });
  assert.deepEqual(urls, ['2024-12-31', '2023-12-31', '2022-12-31']);
  assert.match(climateLine(c), /3 năm trước cùng dịp: -3 đến 3°C.*50% số ngày có tuyết/);
  await assert.rejects(fetchClimate(1, 1, '2027-01-02', '2027-01-02', { fetchImpl: async () => { throw new TypeError('x'); } }), /Không tải được/);
});

// ---------- Ga, giá vé, vé tháng ----------

test('món ăn và ga: điểm chung, khoá tên ga, nơi gần ga', () => {
  assert.equal(overall({ taste: 5, value: 4, service: 3 }), 4);
  assert.equal(stationKey('東京駅'), stationKey('東京'));
  assert.equal(stationKey('Kyōto Station'), 'kyoto');
  const near = nearStations([{ id: 'a', lat: 35.682, lng: 139.768 }, { id: 'b', lat: 35.0, lng: 135.0 }, { id: 'c' }], [{ id: 's1', lat: 35.6812, lng: 139.7671 }, { id: 's3' }]);
  assert.deepEqual(near.map((x) => [x.place.id, x.station.id]), [['a', 's1']]);
});

const PASS = [{ name: '中野', lat: 35.7056, lng: 139.6657 }, { name: '新宿', lat: 35.6896, lng: 139.7006 }];

test('giá vé ước tính: đoạn nằm trên vé tháng miễn phí', () => {
  assert.deepEqual([fareForKm(0), fareForKm(2), fareForKm(10), fareForKm(100), fareForKm(200)], [0, 160, 210, 1780, 3440]);
  assert.equal(tripFare(PASS[0], PASS[1]).yen, 200);
  assert.equal(tripFare(PASS[0], PASS[1], PASS).yen, 0);
  const shibuya = { lat: 35.658, lng: 139.7016 };
  const r = tripFare(PASS[0], shibuya, PASS);
  assert.ok(r.yen < r.direct && r.via.exit.name === '新宿');
  assert.equal(tripFare(PASS[0], {}, PASS).yen, 0);
  assert.deepEqual(bestExits(PASS, shibuya).map((x) => x.station.name), ['新宿', '中野']);
});

test('giá vé từ Google: tự cộng lại, không tin AI nói miễn phí ngoài vé tháng', () => {
  const pass = { from: '中野', to: '新宿', stations: ['中野', '東中野', '新宿'] };
  const r = fareResult({ advice_vi: 'Xuống Shinjuku.', routes: [
    { title_vi: 'Đắt', legs: [{ line: 'x', from: '渋谷', to: '日光', fare_yen: 3000, covered: true }], total_fare_yen: 3000, pay_with_pass_yen: 0 },
    { title_vi: 'Rẻ', legs: [{ line: '中央線', from: '中野駅', to: '新宿', fare_yen: 170, covered: true }, { line: 'JR', from: '新宿', to: '日光', fare_yen: 2640 }], total_fare_yen: 2810, pay_with_pass_yen: 99 },
    'rác', {},
  ] }, pass);
  assert.deepEqual(r.routes.map((x) => [x.title, x.pay, x.covered]), [['Rẻ', 2640, true], ['Đắt', 3000, false]]);
  assert.deepEqual(fareResult(null), { routes: [], advice: '' });
  assert.match(fareQuestion({ from: '中野', to: '日光', pass }), /between 中野 and 新宿/);
  assert.match(farePrompt({ from: 'a', to: 'b', research: 'n' }).messages[0].content, /no commuter pass/);
  assert.deepEqual(passStationsResult({ stations: ['中野駅', '中野', '', 5, '新宿'] }), ['中野', '新宿']);
  const u = new URL(yahooTransitUrl('中野', '日光', { date: '2027-01-02', time: '08:35', cheapest: true }));
  assert.deepEqual(['from', 'to', 'y', 'm', 'd', 'hh', 'm1', 'm2', 's'].map((k) => u.searchParams.get(k)), ['中野', '日光', '2027', '01', '02', '08', '3', '5', '1']);
});

// ---------- Nơi bị nhập trùng ----------

test('nơi trùng: nhận ra và bỏ qua cặp đã xác nhận khác nhau', () => {
  const ps = [
    { id: 'a', name: '清水寺', pref: 26, lat: 34.9949, lng: 135.785, category: 'temple' },
    { id: 'b', name: '音羽山 清水寺', pref: 26, lat: 34.9950, lng: 135.7851, category: 'temple' },
    { id: 'c', name: '清水寺', pref: 13 },
    { id: 'd', name: '長谷寺', pref: 14 }, { id: 'e', name: '長谷寺', pref: 29 },
    { id: 'f', name: 'Asakusa', reading: 'Sensō-ji', pref: 13 }, { id: 'g', name: '浅草寺', reading: 'Senso-ji', pref: 13 },
  ];
  assert.deepEqual(duplicatePairs(ps).map((x) => x.a.id + x.b.id), ['ab', 'fg']);
  assert.deepEqual(duplicatePairs(ps, [pairKey('b', 'a')]).map((x) => x.a.id + x.b.id), ['fg']);
});

test('gộp nơi trùng: chuyển hết liên kết, gộp lượt ghé cùng ngày, không mất ảnh', () => {
  const db = {
    places: [{ id: 'a', name: '清水寺', wish: true, tags: ['x'] }, { id: 'b', name: 'Kiyomizu', lat: 35, lng: 135, city: '京都市', tags: ['y'] }],
    visits: [{ id: 'v1', placeId: 'a', date: '2026-01-01', photoIds: ['p1'] }, { id: 'v2', placeId: 'b', date: '2026-01-01', cost: 400, photoIds: ['p2'] }, { id: 'v3', placeId: 'b', date: '2026-02-01' }],
    items: [{ id: 'i', placeId: 'b' }], foods: [{ id: 'f', placeId: 'b' }], trips: [{ id: 't', timeline: [{ id: 'e', placeId: 'b' }] }],
  };
  const r = mergePlaces(db, 'a', 'b');
  const put = (s, id) => r.puts.find(([st, x]) => st === s && x.id === id)?.[1];
  const a = put('places', 'a');
  assert.deepEqual([a.lat, a.city, a.alias, a.tags, a.wish], [35, '京都市', 'Kiyomizu', ['x', 'y'], false]);
  assert.deepEqual([put('visits', 'v1').photoIds, put('visits', 'v1').cost, put('visits', 'v2').photoIds, put('visits', 'v3').placeId], [['p1', 'p2'], 400, [], 'a']);
  assert.deepEqual([put('items', 'i').placeId, put('foods', 'f').placeId, put('trips', 't').timeline[0].placeId], ['a', 'a', 'a']);
  assert.deepEqual(r.dels, [['visits', 'v2'], ['places', 'b']]);
  assert.deepEqual(mergePlaces(db, 'a', 'a').puts, []);
});

// ---------- Tìm Google ----------

test('tìm Google: gửi đúng yêu cầu, thử model kế tiếp khi hết lượt, đọc nguồn', async () => {
  const cfg = { gemini: true };
  const calls = [];
  const good = { candidates: [{ content: { parts: [{ text: 'nghĩ', thought: true }, { text: 'Có tuyết.' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://a.jp', title: 'A' } }, { web: { uri: 'https://a.jp' } }, { web: { uri: 'javascript:1' } }], webSearchQueries: ['日光 雪'], searchEntryPoint: { renderedContent: '<b>q</b>' } } }] };
  const reply = (status, json) => ({ status, json: async () => json });
  const out = await searchWeb(cfg, 'Nikkō?', { fetchImpl: async (u, i) => { calls.push([u, i]); return calls.length === 1 ? reply(429, { error: { message: 'quota' } }) : reply(200, good); } });
  assert.deepEqual([out.text, out.sources, out.queries, out.suggestions], ['Có tuyết.', [{ title: 'A', url: 'https://a.jp' }], ['日光 雪'], '<b>q</b>']);
  assert.deepEqual(calls.map(([u]) => SEARCH_MODELS.findIndex((m) => u.includes(m))), [0, 1]);
  assert.ok(calls.every(([u]) => u.startsWith('api/gemini?model=')));
  assert.deepEqual(JSON.parse(calls[0][1].body).tools, [{ google_search: {} }]);
  await assert.rejects(searchWeb({}, 'x'), (e) => e.code === 'config');
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(400, { error: { message: 'API key not valid' } }) }), (e) => e.code === 'auth');
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => { throw new TypeError('x'); } }), (e) => e.code === 'network');
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(200, {}) }), (e) => e.code === 'empty');
  assert.deepEqual(parseGrounded(null).sources, []);
});
