// Kiểm thử logic của đợt hai: lịch trình, tiền bạc, ngày lễ, mặt trời, thời tiết, mùa, mục tiêu, trò chơi hoá, ẩm thực, tàu.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sortEntries, byDay, shiftFrom, lateness, warnings, punctuality, mergeChecklist, checklistProgress, sortBookings, tripSummary, CHECKLISTS } from '../src/lib/timeline.js';
import { settle, budgetState, spendEntries, spendByMonth, topMonth, avgPerOutingDay, passBreakEven, compareOptions } from '../src/lib/money.js';
import { holidaysOf, holidayOn, isOffDay, longBreaks, freeWeekends, monthGrid, upcomingHolidays, companyOff } from '../src/lib/holidays.js';
import { sunTimes } from '../src/lib/sun.js';
import { forecastUrl, parseForecast, describeCode, fetchForecast, forecastLine } from '../src/lib/weather.js';
import { overpassQuery, parseOverpass, parseMapLink, fetchAmenities, AMENITIES } from '../src/lib/nearby.js';
import { THEMES, inWindow, windowFor, nextWindow, themesAround, placeSeasons, placesInSeason, nextEvent, upcomingEvents, crowdLevel, FESTIVALS, regionCalendar } from '../src/lib/seasons.js';
import { builtinGoals, wardOf, goalProgress, forecast, deadlineState, outingsByMonth } from '../src/lib/goals.js';
import { UNESCO, TOKYO_WARDS, ONSEN_TYPES, ISLANDS } from '../src/data/goals.js';
import { levelOf, expForLevel, expBreakdown, weekStart, weekStreak, weeklyQuests, questHistory, bingo, titles, EXP } from '../src/lib/gamify.js';
import { SPECIALTIES, specialtiesOf, overall, specialtyPrefs, foodStats } from '../src/lib/food.js';
import { stationKey, rideKm, railStats, railSegments, nearStations } from '../src/lib/rail.js';
import { buildBackup, parseBackup, referencedPhotos, BACKUP_STORES } from '../src/lib/backup.js';
import { DATA_STORES } from '../src/db.js';
import { PREFS } from '../src/data/prefectures.js';
import { hmToMin } from '../src/lib/dates.js';
import { fileSlug } from '../src/lib/text.js';

const near = (a, b, tol) => Math.abs(hmToMin(a) - hmToMin(b)) <= tol;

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

test('checklist: gộp mẫu không trùng, đếm tiến độ; vé sắp theo ngày', () => {
  let n = 0;
  const list = mergeChecklist([{ id: 'x', text: 'nước uống', done: true }], CHECKLISTS.find((c) => c.id === 'day'), () => `id${++n}`);
  assert.equal(list.filter((i) => i.text.toLowerCase() === 'nước uống').length, 1);
  assert.equal(list.length, CHECKLISTS.find((c) => c.id === 'day').items.length);
  assert.deepEqual(checklistProgress(list), { done: 1, total: list.length, left: list.length - 1 });
  assert.deepEqual(sortBookings([{ id: 1 }, { id: 2, date: '2027-01-02', time: '10:00' }, { id: 3, date: '2027-01-02', time: '08:00' }]).map((b) => b.id), [3, 2, 1]);
  for (const c of CHECKLISTS) assert.ok(c.items.length >= 4, c.id);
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

test('chia tiền: tổng cân bằng, ít lần chuyển, tiền lẻ không thất lạc', () => {
  const r = settle([
    { amount: 9000, paidBy: 'Toàn' },
    { amount: 3000, paidBy: 'Lan', split: ['Lan', 'Minh'] },
    { amount: 1000, paidBy: 'Minh' },
    { amount: 100 }, // không ghi người trả → người đầu tiên
  ], ['Toàn', 'Lan', 'Minh']);
  assert.equal(r.total, 13100);
  assert.equal(Object.values(r.paid).reduce((a, b) => a + b, 0), 13100);
  assert.equal(Object.values(r.share).reduce((a, b) => a + b, 0), 13100);
  assert.equal(Object.values(r.balance).reduce((a, b) => a + b, 0), 0);
  assert.equal(r.paid['Toàn'], 9100);
  // áp các lần chuyển thì mọi người về 0
  const bal = { ...r.balance };
  for (const t of r.transfers) {
    bal[t.from] += t.amount;
    bal[t.to] -= t.amount;
    assert.ok(t.amount > 0);
  }
  assert.deepEqual(Object.values(bal), [0, 0, 0]);
  assert.ok(r.transfers.length <= 2);
  // 100 yên chia ba: 34 + 33 + 33
  const odd = settle([{ amount: 100, paidBy: 'A' }], ['A', 'B', 'C']);
  assert.deepEqual(odd.share, { A: 34, B: 33, C: 33 });
  assert.deepEqual(odd.transfers, [{ from: 'B', to: 'A', amount: 33 }, { from: 'C', to: 'A', amount: 33 }]);
  assert.deepEqual(settle([{ amount: 100 }], ['Một mình']).transfers, []);
  assert.deepEqual(settle([{ amount: 500, paidBy: 'A', split: ['Người lạ'] }], ['A', 'B']).share, { A: 250, B: 250 });
});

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

test('chi tiêu: gom mọi nguồn theo tháng, bỏ món mới chỉ muốn thử', () => {
  const db = {
    expenses: [{ date: '2026-03-10', amount: 5000, type: 'transport' }, { date: '2025-03-10', amount: 999, type: 'food' }],
    visits: [{ date: '2026-03-11', cost: 600 }, { date: '2026-05-01' }],
    items: [{ date: '2026-03-11', fee: 500 }],
    charms: [{ date: '2026-01-01', price: 1000 }],
    foods: [{ date: '2026-03-12', price: 1200 }, { date: '2026-03-12', price: 9999, wish: true }],
    rides: [{ date: '2026-12-01', fare: 220 }],
  };
  assert.equal(spendEntries(db).length, 7);
  const months = spendByMonth(db, 2026);
  assert.equal(months[2], 5000 + 600 + 500 + 1200);
  assert.equal(months[0], 1000);
  assert.equal(months[11], 220);
  assert.deepEqual(topMonth(db, 2026), { month: 3, amount: 7300 });
  assert.equal(topMonth(db, 2020), null);
  assert.deepEqual(avgPerOutingDay(db, 2026), { days: 2, total: 8520, avg: 4260 });
});

test('vé ngày và so sánh phương án', () => {
  const good = passBreakEven(800, [220, 220, 220, 220]);
  assert.equal(good.worthIt, true);
  assert.equal(good.saving, 80);
  const bad = passBreakEven(800, [220, 220]);
  assert.equal(bad.worthIt, false);
  assert.equal(bad.moreRides, 2);
  assert.equal(passBreakEven(0, [100]).worthIt, false);

  const opts = compareOptions([{ name: 'Tàu thường', cost: 2000, minutes: 180 }, { name: 'Shinkansen', cost: 8000, minutes: 60 }, { name: '' }]);
  assert.equal(opts.length, 2);
  assert.equal(opts[0].cheapest, true);
  assert.equal(opts[1].fastest, true);
  assert.equal(opts[1].extra, 6000);
  assert.equal(opts[1].yenPerHourSaved, 3000);
  assert.equal(opts[0].yenPerHourSaved, null);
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
  assert.equal(isOffDay('2026-12-26'), true); // thứ bảy
  assert.equal(isOffDay('2026-12-28'), false);
  assert.ok(upcomingHolidays('2026-12-26', 30).some((x) => x.date === '2027-01-01'));
});

test('kỳ nghỉ dài: đúng số ngày phép, hai đầu là ngày nghỉ, không lồng nhau vô ích', () => {
  const list = longBreaks('2027-01-01', '2027-12-31', { maxLeave: 2 });
  assert.ok(list.length > 5);
  for (const b of list) {
    assert.ok(b.leave.length <= 2);
    assert.ok(b.days >= 4);
    assert.ok(isOffDay(b.start) && isOffDay(b.end), `${b.start}–${b.end}`);
    for (const d of b.leave) assert.equal(isOffDay(d), false);
  }
  const gw = list.find((b) => b.start === '2027-05-01' && b.end === '2027-05-09');
  assert.deepEqual(gw.leave, ['2027-05-06', '2027-05-07']);
  assert.equal(gw.days, 9);
  // không xin phép: chỉ còn các đợt nghỉ tự nhiên
  const natural = longBreaks('2026-01-01', '2026-12-31', { maxLeave: 0 });
  assert.ok(natural.every((b) => b.leave.length === 0));
  assert.ok(natural.some((b) => b.start === '2026-09-19' && b.end === '2026-09-23')); // Silver Week 2026
  assert.ok(natural.some((b) => b.start === '2026-05-02' && b.end === '2026-05-06'));
  // tính thêm nghỉ cuối năm của công ty
  const off = (d) => isOffDay(d) || companyOff({ newYear: true })(d);
  const ny = longBreaks('2026-12-20', '2027-01-10', { maxLeave: 0, isOff: off });
  assert.deepEqual(ny.map((b) => [b.start, b.end]), [['2026-12-29', '2027-01-03']]);
  // xin thêm thứ hai 28/12 thì nối được với cuối tuần trước đó thành 9 ngày
  const ny1 = longBreaks('2026-12-20', '2027-01-10', { maxLeave: 1, isOff: off });
  assert.deepEqual(ny1.find((b) => b.start === '2026-12-26'), { start: '2026-12-26', end: '2027-01-03', days: 9, leave: ['2026-12-28'], holidays: ['2027-01-01'], score: 4.5 });
  assert.deepEqual(longBreaks('2027-01-10', '2027-01-01'), []);
});

test('cuối tuần trống và lưới tháng', () => {
  const free = freeWeekends('2026-12-26', 3, [{ start: '2027-01-09', end: '2027-01-11' }]);
  assert.deepEqual(free.map((w) => w.start), ['2026-12-26', '2027-01-01', '2027-01-16']);
  assert.equal(free[1].holiday, true);
  const grid = monthGrid(2027, 2); // 1/2/2027 là thứ hai
  assert.equal(grid[0], '2027-02-01');
  assert.equal(grid.length, 28);
  const dec = monthGrid(2026, 12); // 1/12/2026 là thứ ba
  assert.equal(dec[0], null);
  assert.equal(dec[1], '2026-12-01');
  assert.equal(dec.length % 7, 0);
  assert.equal(dec.filter(Boolean).length, 31);
});

// ---------- Mặt trời, thời tiết, quanh đây ----------

test('giờ mặt trời mọc và lặn ở Tokyo, Sapporo, Naha (sai số vài phút)', () => {
  const tokyoSummer = sunTimes('2026-06-21', 35.6895, 139.6917);
  assert.ok(near(tokyoSummer.sunrise, '04:25', 3) && near(tokyoSummer.sunset, '19:00', 3), JSON.stringify(tokyoSummer));
  const tokyoWinter = sunTimes('2026-12-22', 35.6895, 139.6917);
  assert.ok(near(tokyoWinter.sunrise, '06:47', 3) && near(tokyoWinter.sunset, '16:32', 3), JSON.stringify(tokyoWinter));
  const sapporo = sunTimes('2026-06-21', 43.0621, 141.3544);
  assert.ok(near(sapporo.sunrise, '03:55', 3) && near(sapporo.sunset, '19:18', 3), JSON.stringify(sapporo));
  const naha = sunTimes('2026-12-22', 26.2124, 127.6809);
  assert.ok(near(naha.sunrise, '07:12', 4) && near(naha.sunset, '17:43', 4), JSON.stringify(naha));
  assert.ok(tokyoSummer.dayMin > tokyoWinter.dayMin + 240);
  assert.equal(sunTimes('2026-06-21', 85, 20), null); // ngày trắng vùng cực
  assert.equal(sunTimes('sai', 35, 139), null);
});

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
  assert.deepEqual({ ...list[0] }, { date: '2027-04-03', code: 0, label: 'Trời quang', glyph: '晴', tmax: 18.4, tmin: 7.1, pop: 5, sunrise: '05:27', sunset: '18:03', wet: false });
  assert.equal(list[1].wet, true);
  assert.equal(list[1].glyph, '雨');
  assert.equal(describeCode(71).glyph, '雪');
  assert.equal(describeCode(12345).label, 'Chưa rõ');
  assert.deepEqual(parseForecast({}), []);
  assert.equal(forecastLine(list[1]), 'Mưa, 9–14°C, khả năng mưa 85%');
  const ok = await fetchForecast(35, 135, { fetchImpl: async () => ({ ok: true, json: async () => sample }) });
  assert.equal(ok.length, 2);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => { throw new TypeError('net'); } }), /Kiểm tra kết nối mạng/);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => ({ ok: false, status: 500 }) }), /lỗi 500/);
  await assert.rejects(fetchForecast(35, 135, { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /không trả về dữ liệu/);
});

test('quanh đây: truy vấn Overpass, đọc kết quả, lỗi', async () => {
  const q = overpassQuery('toilets', 35.0, 135.75, 500);
  assert.match(q, /^\[out:json\]\[timeout:20\];\(nwr\[amenity=toilets\]\(around:500,35\.00000,135\.75000\);\);out center 60;$/);
  assert.equal(overpassQuery('khong-co', 35, 135), '');
  assert.equal(overpassQuery('atm', 999, 135), '');
  assert.match(overpassQuery('atm', 35, 135, 99999), /around:3000,/);
  for (const a of AMENITIES) assert.ok(overpassQuery(a.id, 35, 135).length > 40, a.id);
  const json = { elements: [
    { type: 'node', id: 1, lat: 35.001, lon: 135.75, tags: { name: 'A', fee: 'yes', wheelchair: 'yes' } },
    { type: 'way', id: 2, center: { lat: 35.0002, lon: 135.75 }, tags: { brand: 'FamilyMart', opening_hours: '24/7' } },
    { type: 'node', id: 3, lat: 35.001, lon: 135.75 }, // trùng toạ độ
    { type: 'node', id: 4 },
  ] };
  const list = parseOverpass(json, { lat: 35, lng: 135.75 });
  assert.deepEqual(list.map((x) => x.id), ['way2', 'node1']);
  assert.equal(list[0].name, 'FamilyMart');
  assert.equal(list[0].note, '24/7');
  assert.equal(list[1].note, 'có phí, xe lăn vào được');
  assert.ok(list[1].km > 0.1 && list[1].km < 0.12);
  let sent = null;
  const got = await fetchAmenities('atm', 35, 135.75, { fetchImpl: async (url, init) => { sent = { url, init }; return { ok: true, status: 200, json: async () => json }; } });
  assert.equal(got.length, 2);
  assert.equal(sent.url, 'https://overpass-api.de/api/interpreter');
  assert.equal(sent.init.method, 'POST');
  assert.match(decodeURIComponent(sent.init.body), /^data=\[out:json\]/);
  await assert.rejects(fetchAmenities('atm', 35, 135, { fetchImpl: async () => ({ ok: false, status: 429 }) }), /đang bận/);
  await assert.rejects(fetchAmenities('atm', null, 135), /Thiếu vị trí/);
});

test('đọc đường dẫn Google Maps', () => {
  const full = parseMapLink('Xem nhé: https://www.google.com/maps/place/%E6%B8%85%E6%B0%B4%E5%AF%BA/@34.9948561,135.7823,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d34.9948561!4d135.7850463 đẹp lắm');
  assert.deepEqual(full, { name: '清水寺', lat: 34.9948561, lng: 135.7850463, short: false });
  assert.deepEqual(parseMapLink('https://www.google.com/maps/search/?api=1&query=35.0116,135.7681'), { name: '', lat: 35.0116, lng: 135.7681, short: false });
  assert.deepEqual(parseMapLink('https://www.google.com/maps?q=Fushimi+Inari+Taisha'), { name: 'Fushimi Inari Taisha', lat: null, lng: null, short: false });
  assert.deepEqual(parseMapLink('https://maps.google.com/?ll=35.7,139.7'), { name: '', lat: 35.7, lng: 139.7, short: false });
  assert.equal(parseMapLink('https://maps.app.goo.gl/AbCd123').short, true);
  assert.deepEqual(parseMapLink('geo:35.01,135.77?q=35.01,135.77(Kinkaku-ji)'), { name: 'Kinkaku-ji', lat: 35.01, lng: 135.77, short: false });
  assert.equal(parseMapLink('https://evil.example.com/maps/place/x/@1,2'), null);
  assert.equal(parseMapLink('https://www.google.com.evil.example/maps/place/x/@1,2'), null);
  assert.equal(parseMapLink('https://notgoogle.com/maps/place/x/@1,2'), null);
  assert.equal(parseMapLink('https://www.google.co.jp/maps/place/Y/@35.1,135.2,15z').name, 'Y');
  assert.equal(parseMapLink('không có link'), null);
  assert.equal(parseMapLink('https://www.google.com/maps/place/X/@999,999,3z').lat, null);
});

// ---------- Mùa và lễ hội ----------

test('mùa: khoảng thời gian, vắt qua năm mới, ngoại lệ Okinawa', () => {
  assert.equal(inWindow('03-30', '03-24', '04-07'), true);
  assert.equal(inWindow('04-08', '03-24', '04-07'), false);
  assert.equal(inWindow('01-05', '11-10', '02-14'), true);
  assert.equal(inWindow('12-25', '11-10', '02-14'), true);
  assert.equal(inWindow('06-01', '11-10', '02-14'), false);
  assert.deepEqual(windowFor('sakura', { prefCode: 26 }), ['03-27', '04-08']);
  assert.deepEqual(windowFor('sakura', { prefCode: 47 }), ['01-20', '02-10']);
  assert.equal(windowFor('koyo', { prefCode: 47 }), null);
  assert.equal(windowFor('yuki', { prefCode: 26 }), null);
  assert.deepEqual(windowFor('hanabi', { prefCode: 47 }), ['07-20', '08-31']);
  for (const t of THEMES) for (const w of Object.values(t.windows)) assert.ok(/^\d{2}-\d{2}$/.test(w[0]) && /^\d{2}-\d{2}$/.test(w[1]), t.id);
  const regions = new Set(PREFS.map((p) => p.region));
  for (const t of THEMES) for (const r of Object.keys(t.windows)) assert.ok(regions.has(r), `${t.id}:${r}`);
  assert.ok(regionCalendar('kinki').length >= 10);
});

test('mùa: lần tới, đang diễn ra, sắp hết', () => {
  assert.deepEqual(nextWindow('03-27', '04-08', '2027-03-01'), { start: '2027-03-27', end: '2027-04-08', active: false, daysUntil: 26, daysLeft: 38 });
  assert.deepEqual(nextWindow('03-27', '04-08', '2027-04-05'), { start: '2027-03-27', end: '2027-04-08', active: true, daysUntil: 0, daysLeft: 3 });
  assert.equal(nextWindow('03-27', '04-08', '2027-04-09').start, '2028-03-27');
  const illumi = nextWindow('11-10', '02-14', '2027-01-05');
  assert.deepEqual([illumi.start, illumi.end, illumi.active], ['2026-11-10', '2027-02-14', true]);
  const around = themesAround('2026-12-26', 'kanto');
  assert.ok(around.some((x) => x.theme.id === 'illumi' && x.active));
  assert.ok(around.some((x) => x.theme.id === 'hatsumode' && !x.active && x.daysUntil === 6));
  assert.ok(!around.some((x) => x.theme.id === 'sakura'));
});

test('mùa đẹp của địa điểm và nơi đang vào mùa', () => {
  const kiyomizu = { id: 'p1', name: '清水寺', pref: 26, seasons: ['sakura', 'koyo'] };
  const own = { id: 'p2', name: 'Vườn riêng', pref: 13, bestFrom: '06-10', bestTo: '06-25', bestNote: 'Cẩm tú cầu nở rộ' };
  const none = { id: 'p3', name: 'Không mùa', pref: 13 };
  const s = placeSeasons(kiyomizu, '2027-11-20');
  assert.equal(s.find((x) => x.themeId === 'koyo').active, true);
  assert.equal(s.find((x) => x.themeId === 'sakura').active, false);
  assert.equal(placeSeasons(own, '2027-06-12')[0].label, 'Cẩm tú cầu nở rộ');
  const hot = placesInSeason([kiyomizu, own, none], '2027-11-30');
  assert.deepEqual(hot.map((x) => x.place.id), ['p1']);
  assert.equal(hot[0].daysLeft, 8);
  assert.deepEqual(placesInSeason([kiyomizu, own, none], '2027-06-01').map((x) => x.place.id), ['p2']);
});

test('lễ hội: lần tới của sự kiện hằng năm và sự kiện một lần', () => {
  const gion = FESTIVALS.find((f) => f.key === 'gion');
  assert.deepEqual(nextEvent(gion, '2027-07-10').active, true);
  assert.equal(nextEvent(gion, '2027-08-01').start, '2028-07-01');
  const once = { date: '2027-02-04', endDate: '2027-02-11' };
  assert.equal(nextEvent(once, '2027-02-05').active, true);
  assert.equal(nextEvent(once, '2027-03-01').past, true);
  assert.equal(nextEvent({ name: 'thiếu ngày' }, '2027-01-01'), null);
  const list = upcomingEvents([{ id: 'a', from: '08-02', to: '08-07' }, { id: 'b', date: '2026-01-01' }, { id: 'c', from: '01-10', to: '01-10' }], '2026-12-26');
  assert.deepEqual(list.map((x) => x.ev.id), ['c', 'a', 'b']);
  for (const f of FESTIVALS) {
    assert.ok(/^\d{2}-\d{2}$/.test(f.from) && /^\d{2}-\d{2}$/.test(f.to) && f.from <= f.to, f.key);
    assert.ok(f.pref >= 1 && f.pref <= 47, f.key);
  }
  assert.equal(new Set(FESTIVALS.map((f) => f.key)).size, FESTIVALS.length);
});

test('ước đoán mức độ đông', () => {
  assert.equal(crowdLevel('2027-02-03').level, 1); // thứ tư thường
  assert.equal(crowdLevel('2027-02-06').level, 2); // thứ bảy
  assert.equal(crowdLevel('2027-05-04').level, 4); // Tuần lễ vàng
  assert.equal(crowdLevel('2026-09-22').level, 3); // Silver Week
  const temple = { category: 'temple', pref: 26, seasons: ['koyo'] };
  assert.equal(crowdLevel('2027-11-20', temple).level, 3); // thứ bảy + đúng mùa lá đỏ
  assert.equal(crowdLevel('2027-01-02', temple).level, 4);
  assert.ok(crowdLevel('2027-01-02', temple).reasons.includes('lễ đầu năm'));
  assert.equal(crowdLevel('2027-08-13').level, 3); // Obon giữa tuần
});

// ---------- Mục tiêu ----------

test('dữ liệu mục tiêu: 27 di sản, 23 quận, 10 loại suối, 5 đảo phủ đủ 47 tỉnh', () => {
  assert.equal(UNESCO.length, 27);
  assert.equal(UNESCO.filter((u) => u.type === 'nature').length, 5);
  assert.equal(new Set(UNESCO.map((u) => u.id)).size, 27);
  for (const u of UNESCO) assert.ok(u.prefs.every((c) => c >= 1 && c <= 47) && u.year >= 1993 && u.year <= 2026, u.id);
  assert.equal(TOKYO_WARDS.length, 23);
  assert.ok(TOKYO_WARDS.every((w) => w.ja.endsWith('区')));
  assert.equal(ONSEN_TYPES.length, 10);
  assert.deepEqual(ISLANDS.flatMap((i) => i.prefs).sort((a, b) => a - b), PREFS.map((p) => p.code));
});

test('quận Tokyo: nhận từ địa chỉ, không nhầm tên gần giống', () => {
  const w = (city, pref = 13) => wardOf({ pref, city });
  assert.equal(w('新宿区西新宿'), 'shinjuku');
  assert.equal(w('Shinjuku City, Tokyo'), 'shinjuku');
  assert.equal(w('Chūō-ku'), 'chuo');
  assert.equal(w('Kita'), 'kita');
  assert.equal(w('Kita-Senju'), null);
  assert.equal(w('足立区千住'), 'adachi');
  assert.equal(w('Hachiōji'), null);
  assert.equal(w('中央区', 27), null); // 中央区 của Osaka
  assert.equal(wardOf(null), null);
});

test('mục tiêu dựng sẵn: tự tính và tự đánh dấu', () => {
  const db = {
    places: [
      { id: 'p1', pref: 13, city: '台東区浅草', category: 'temple' },
      { id: 'p2', pref: 26, city: '京都市', category: 'temple' },
      { id: 'p3', pref: 47, city: '那覇市', category: 'castle' },
      { id: 'p4', pref: 1, city: '札幌市', category: 'nature' }, // chưa ghé
    ],
    visits: [{ placeId: 'p1', date: '2026-01-02' }, { placeId: 'p1', date: '2025-01-02' }, { placeId: 'p2', date: '2026-04-01' }, { placeId: 'p3', date: '2026-07-01' }],
    items: [{ id: 'i1', kind: 'castle100', placeId: 'p3', date: '2026-07-01' }, { id: 'i2', kind: 'castle100', placeId: 'p3', date: '2026-07-02' }, { id: 'i3', kind: 'goshuin', date: '2026-01-02' }],
  };
  const goals = builtinGoals(db, { unesco: { kyoto: '2026-04-01' }, wards: { minato: '2026-05-05' }, onsen: {} });
  const g = (id) => goals.find((x) => x.id === id);
  assert.equal(g('pref47').done, 3);
  assert.equal(g('wards').done, 2);
  assert.equal(g('wards').items.find((w) => w.id === 'taito').date, '2025-01-02');
  assert.equal(g('wards').items.find((w) => w.id === 'taito').auto, true);
  assert.equal(g('wards').items.find((w) => w.id === 'minato').auto, false);
  assert.equal(g('unesco').done, 1);
  assert.equal(g('unesco').total, 27);
  assert.equal(g('castle100').done, 1); // hai dấu cùng một nơi chỉ tính một
  assert.equal(g('onsen').done, 0);
  assert.deepEqual(g('islands').items.filter((i) => i.done).map((i) => i.id), ['honshu', 'okinawa']);
  assert.ok(goals.every((x) => x.complete === false));
  assert.equal(builtinGoals({}).find((x) => x.id === 'pref47').done, 0);
});

test('mục tiêu tự đặt: các nguồn đếm, kỳ hạn, dự báo', () => {
  const db = {
    places: [{ id: 'a', category: 'onsen', tags: ['Cảnh đêm'] }, { id: 'b', category: 'onsen' }, { id: 'c', category: 'castle', tags: ['cảnh đêm'] }],
    visits: [{ placeId: 'a', date: '2026-02-01' }, { placeId: 'b', date: '2026-12-05' }, { placeId: 'c', date: '2026-12-05' }, { placeId: 'a', date: '2026-12-20' }, { placeId: 'x', date: '2026-12-21' }],
    trips: [{ startDate: '2026-12-05' }, { startDate: '2027-03-01' }],
    foods: [{ date: '2026-12-05' }, { date: '2026-12-06', wish: true }],
    items: [{ kind: 'goshuin', date: '2026-12-05' }, { kind: 'eki', date: '2026-12-05' }],
  };
  const today = '2026-12-26';
  const p = (goal) => goalProgress({ kind: 'count', ...goal }, db, today);
  assert.equal(p({ source: 'cat', param: 'onsen', target: 5 }).value, 2);
  assert.equal(p({ source: 'tag', param: 'canh dem', target: 5 }).value, 2);
  assert.equal(p({ source: 'places', target: 10 }).value, 3);
  assert.equal(p({ source: 'outings', period: 'year', target: 24 }).value, 4);
  assert.equal(p({ source: 'outings', period: 'month', target: 4 }).value, 3);
  assert.equal(p({ source: 'trips', period: 'year', target: 6 }).value, 1); // chuyến tương lai chưa tính
  assert.equal(p({ source: 'foods', target: 3 }).value, 1);
  assert.equal(p({ source: 'kind', param: 'goshuin', target: 3 }).value, 1);
  const manual = p({ source: 'manual', count: 7, target: 5 });
  assert.deepEqual([manual.value, manual.pct, manual.complete], [7, 100, true]);
  assert.equal(goalProgress({ kind: 'once', doneDate: '2026-08-01' }, db, today).complete, true);
  assert.equal(goalProgress({ kind: 'once' }, db, today).pct, 0);
  const list = goalProgress({ kind: 'list', items: [{ done: true, date: '2026-01-01' }, { done: false }, { done: false }, { done: false }] }, db, today);
  assert.deepEqual([list.value, list.target, list.pct], [1, 4, 25]);

  assert.deepEqual(forecast(5, 47, ['2026-03-01', '2026-06-01', '2025-01-01'], today), { perYear: 2, remaining: 42, years: 21, eta: '2047-12-21' });
  assert.equal(forecast(5, 47, [], today).eta, null);
  assert.equal(forecast(47, 47, [], today).remaining, 0);
  const dl = deadlineState({ deadline: '2027-12-26' }, { value: 4, target: 16 }, today);
  assert.equal(dl.daysLeft, 365);
  assert.equal(dl.perMonth, 1);
  assert.equal(deadlineState({ deadline: '2026-12-01' }, { value: 1, target: 2 }, today).overdue, true);
  assert.equal(deadlineState({}, { value: 1, target: 2 }, today), null);
  assert.equal(outingsByMonth(db, 2026)[11], 3);
});

// ---------- Trò chơi hoá ----------

test('cấp độ: mốc EXP và hạng tàu', () => {
  assert.equal(expForLevel(1), 0);
  assert.equal(expForLevel(2), 100);
  assert.equal(expForLevel(5), 1000);
  assert.deepEqual([levelOf(0).level, levelOf(99).level, levelOf(100).level, levelOf(299).level, levelOf(300).level], [1, 1, 2, 2, 3]);
  const l = levelOf(450);
  assert.deepEqual([l.level, l.into, l.need, l.pct, l.rank.ja], [3, 150, 300, 50, '快速']);
  assert.equal(levelOf(0).rank.ja, '普通');
  assert.equal(levelOf(expForLevel(15)).rank.ja, '新幹線');
});

const GAME_DB = {
  places: [
    { id: 'p1', category: 'temple', pref: 26, seasons: ['sakura'] },
    { id: 'p2', category: 'castle', pref: 28 },
    { id: 'p3', category: 'nature', pref: 26 },
  ],
  visits: [
    { id: 'v1', placeId: 'p1', date: '2026-03-30', photoIds: ['a', 'b', 'c'], notes: 'Hoa nở rộ khắp sân chùa', createdAt: '1' },
    { id: 'v2', placeId: 'p2', date: '2026-03-30', photoIds: [], createdAt: '2' },
    { id: 'v3', placeId: 'p3', date: '2026-03-30', photoIds: [], createdAt: '3' },
    { id: 'v4', placeId: 'p1', date: '2026-04-06', photoIds: ['d', 'e', 'f', 'g', 'h', 'i', 'j'], tripId: 't1', createdAt: '4' },
    { id: 'v5', placeId: 'gone', date: '2026-04-07', createdAt: '5' },
  ],
  items: [{ id: 'i1', kind: 'goshuin', date: '2026-03-30' }],
  progress: [{ id: 'g1' }],
  foods: [{ id: 'f1', kind: 'ramen', specialty: true, date: '2026-03-30' }, { id: 'f2', wish: true }],
  rides: [{ id: 'r1', date: '2026-03-30' }],
  trips: [{ id: 't1', startDate: '2026-04-06', endDate: '2026-04-07', diary: 'Vui.' }],
  fortunes: [],
  charms: [{ id: 'c1' }],
};

test('EXP: từng nguồn điểm và tổng', () => {
  const r = expBreakdown(GAME_DB, '2026-12-26');
  const row = (id) => r.rows.find((x) => x.id === id);
  assert.equal(row('visit').exp, 4 * EXP.visit);
  assert.equal(row('newPlace').count, 3);
  assert.equal(row('newPref').count, 2);
  assert.equal(row('photo').exp, 6 + 10); // 3 ảnh = 6, 7 ảnh bị chặn ở 10
  assert.equal(row('food').exp, EXP.food + EXP.specialty);
  assert.equal(row('trip').count, 1);
  assert.equal(row('item').exp, EXP.item);
  assert.equal(r.total, r.rows.reduce((n, x) => n + x.exp, 0));
  assert.equal(expBreakdown({}, '2026-12-26').total, 0);
  // chuyến chưa kết thúc chưa được tính
  assert.equal(expBreakdown(GAME_DB, '2026-04-06').rows.find((x) => x.id === 'trip'), undefined);
});

test('chuỗi tuần: tuần này chưa đi vẫn giữ chuỗi, đứt khi bỏ trọn một tuần', () => {
  assert.equal(weekStart('2026-12-26'), '2026-12-21');
  assert.equal(weekStart('2026-12-21'), '2026-12-21');
  assert.equal(weekStart('2026-12-27'), '2026-12-21');
  const db = { visits: ['2026-11-30', '2026-12-08', '2026-12-13', '2026-12-19', '2026-10-01', '2026-10-06', '2026-10-17', '2026-10-20'].map((date) => ({ date })) };
  assert.deepEqual(weekStreak(db, '2026-12-26'), { current: 3, best: 4, thisWeek: false, weeks: 7 });
  assert.equal(weekStreak(db, '2026-12-28').current, 0);
  assert.deepEqual(weekStreak({ visits: [{ date: '2026-12-22' }] }, '2026-12-26'), { current: 1, best: 1, thisWeek: true, weeks: 1 });
  assert.equal(weekStreak({}, '2026-12-26').current, 0);
});

test('nhiệm vụ tuần: cố định theo tuần, tự tính tiến độ', () => {
  const a = weeklyQuests(GAME_DB, '2026-03-30');
  const b = weeklyQuests(GAME_DB, '2026-04-05');
  assert.deepEqual(a.quests.map((q) => q.id), b.quests.map((q) => q.id));
  assert.equal(a.start, '2026-03-30');
  assert.equal(a.end, '2026-04-05');
  assert.equal(a.quests.length, 3);
  assert.equal(new Set(a.quests.map((q) => q.id)).size, 3);
  for (const q of a.quests) assert.ok(q.value <= q.target && q.done === (q.value >= q.target));
  // tuần đó có đủ mọi hoạt động nên cả ba nhiệm vụ đều xong
  assert.equal(a.done, 3);
  const empty = weeklyQuests({ places: [], visits: [] }, '2026-03-30');
  assert.equal(empty.done, 0);
  // qua nhiều tuần, bộ nhiệm vụ có thay đổi
  const sets = new Set(Array.from({ length: 12 }, (_, i) => weeklyQuests({}, `2026-0${1 + Math.floor(i / 4)}-${String(1 + (i % 4) * 7).padStart(2, '0')}`).quests.map((q) => q.id).join()));
  assert.ok(sets.size >= 6, `chỉ có ${sets.size} bộ khác nhau`);
  const h = questHistory(GAME_DB, '2026-12-26');
  assert.equal(h.weeks, 2);
  assert.ok(h.done >= 3 && h.perfect >= 1);
});

test('bingo: 25 ô, đếm hàng thẳng', () => {
  const b = bingo(GAME_DB, { unesco: { kyoto: '2026-03-30' } });
  assert.equal(b.cells.length, 25);
  assert.equal(new Set(b.cells.map((c) => c.id)).size, 25);
  const done = (id) => b.cells.find((c) => c.id === id).done;
  assert.ok(done('temple') && done('castle') && done('sakura') && done('goshuin') && done('three') && done('ramen') && done('specialty') && done('overnight') && done('unesco') && done('diary') && done('omamori') && done('pilgrim') && done('ride') && done('nature'));
  assert.ok(!done('onsen') && !done('pref5') && !done('koyo') && !done('festival') && done('photos'));
  // cột giữa (sakura, đặc sản, ảnh, qua đêm, hành hương) và một đường chéo đã kín
  assert.equal(b.lines, 2);
  const all = bingo({
    ...GAME_DB,
    places: ['temple', 'castle', 'onsen', 'museum', 'nature', 'shrine', 'garden', 'town', 'fun'].map((category, i) => ({ id: `q${i}`, category, pref: i === 0 ? 1 : 20 + i, seasons: ['sakura', 'koyo'] })),
    visits: [...Array.from({ length: 9 }, (_, i) => ({ id: `w${i}`, placeId: `q${i}`, date: '2026-11-20', photoIds: ['1', '2'], tripId: 't1' })), { id: 'ws', placeId: 'q1', date: '2026-04-02' }, { id: 'wh', placeId: 'q0', date: '2026-05-01' }],
    fortunes: [{ id: 'o' }],
  }, { unesco: { a: 'x' } });
  assert.equal(all.cells.filter((c) => !c.done).map((c) => c.id).join(), '');
  assert.equal(all.lines, 12);
});

test('danh hiệu: ba bậc', () => {
  const t = titles(GAME_DB);
  assert.equal(t.length, 8);
  const get = (id) => t.find((x) => x.id === id);
  assert.deepEqual([get('temple').value, get('temple').tier, get('temple').next], [1, 0, 5]);
  assert.equal(get('sakura').value, 4); // 30/3 (ba lượt) và 6/4 đều nằm trong mùa hoa ở Kansai
  assert.equal(get('sakura').tier, 1);
  assert.equal(get('japan').value, 2);
  assert.equal(get('rail').value, 1);
  assert.equal(get('food').value, 1);
});

// ---------- Ẩm thực và tàu ----------

test('ẩm thực: đặc sản 47 tỉnh, điểm chung, thống kê', () => {
  assert.equal(SPECIALTIES.size, 47);
  for (const p of PREFS) assert.equal(SPECIALTIES.get(p.code).length, 2, p.romaji);
  const foods = [
    { id: 'f1', name: 'たこ焼き', pref: 27, specialty: true, taste: 5, value: 4, service: 3, kind: 'street', price: 600, date: '2026-05-01', best: true },
    { id: 'f2', name: 'お好み焼き', pref: 27, wish: true },
    { id: 'f3', name: 'Ramen thường', pref: 13, taste: 3, kind: 'ramen', price: 900, date: '2026-05-02' },
  ];
  const osaka = specialtiesOf(27, foods);
  assert.deepEqual(osaka.map((d) => [d.ja, d.tried, d.wish]), [['たこ焼き', true, false], ['お好み焼き', false, true]]);
  assert.equal(specialtiesOf(1, foods).every((d) => !d.tried && !d.wish), true);
  assert.equal(overall(foods[0]), 4);
  assert.equal(overall({}), 0);
  assert.deepEqual([...specialtyPrefs(foods)], [[27, 1]]);
  const s = foodStats(foods);
  assert.deepEqual([s.tried, s.wish, s.prefs, s.spent, s.best.length, s.top[0].id], [2, 1, 1, 1500, 1, 'f1']);
  assert.deepEqual(s.byKind.map((k) => [k.id, k.count]), [['ramen', 1], ['street', 1]]);
});

test('tàu: khoá tên ga, quãng đường, thống kê, mạng lưới, ga trong vé tháng', () => {
  assert.equal(stationKey('東京駅'), stationKey('東京'));
  assert.equal(stationKey('Kyōto Station'), 'kyoto');
  assert.equal(stationKey('Shin-Ōsaka'), 'shinosaka');
  const stations = [
    { id: 's1', name: '東京', lat: 35.6812, lng: 139.7671 },
    { id: 's2', name: '品川駅', lat: 35.6285, lng: 139.7388 },
    { id: 's3', name: '上野' },
  ];
  const rides = [
    { id: 'r1', from: '東京駅', to: '品川', line: 'JR 山手線', fare: 180 },
    { id: 'r2', from: '品川', to: '東京', line: 'JR 山手線', km: 6.8, fare: 180 },
    { id: 'r3', from: '東京', to: '上野', line: 'JR 山手線' },
    { id: 'r4', from: '上野', to: '浅草', line: '銀座線', fare: 180 },
  ];
  const byKey = new Map(stations.map((s) => [stationKey(s.name), s]));
  const est = rideKm(rides[0], byKey);
  assert.equal(est.estimated, true);
  assert.ok(est.km > 7 && est.km < 9, `km=${est.km}`);
  assert.deepEqual(rideKm(rides[1], byKey), { km: 6.8, estimated: false });
  assert.deepEqual(rideKm(rides[2], byKey), { km: 0, estimated: false });
  const s = railStats(rides, stations);
  assert.equal(s.rides, 4);
  assert.equal(s.unknown, 2);
  assert.equal(s.fare, 540);
  assert.deepEqual(s.lines, [{ name: 'JR 山手線', count: 3 }, { name: '銀座線', count: 1 }]);
  assert.deepEqual(s.stations.slice(0, 2).map((x) => [x.name, x.count, x.known]), [['東京駅', 3, true], ['上野', 2, true]]);
  assert.equal(s.stations.find((x) => x.name === '浅草').known, false);
  const seg = railSegments(rides, stations);
  assert.equal(seg.length, 1);
  assert.equal(seg[0].count, 2);
  const nearList = nearStations([{ id: 'a', lat: 35.682, lng: 139.768 }, { id: 'b', lat: 35.0, lng: 135.0 }, { id: 'c' }], stations);
  assert.deepEqual(nearList.map((x) => [x.place.id, x.station.id]), [['a', 's1']]);
});

// ---------- Sao lưu ----------

test('sao lưu: các kho mới đi theo bản sao lưu, ảnh món ăn được giữ', () => {
  assert.deepEqual([...BACKUP_STORES].sort(), [...DATA_STORES].sort());
  const snapshot = { foods: [{ id: 'f1', photoIds: ['ph1'] }], rides: [{ id: 'r1' }], stations: [{ id: 's1' }], events: [{ id: 'e1' }], goals: [{ id: 'g1' }], trips: [{ id: 't1', timeline: [{ id: 'x' }], checklist: [] }], meta: { checks: { unesco: {} }, ai: { apiKey: 'bí mật' } } };
  const data = buildBackup(snapshot, []);
  assert.equal(data.schema, 2);
  assert.equal(JSON.stringify(data).includes('bí mật'), false);
  const back = parseBackup(JSON.stringify(data));
  assert.equal(back.stores.foods.length, 1);
  assert.equal(back.stores.trips[0].timeline.length, 1);
  assert.deepEqual(back.meta, { checks: { unesco: {} } });
  assert.ok(referencedPhotos(back.stores).has('ph1'));
  // bản sao lưu cũ (schema 1) vẫn đọc được, kho mới để trống
  const old = parseBackup({ app: 'tabicho', schema: 1, stores: { places: [{ id: 'p' }] }, meta: {}, photos: [] });
  assert.deepEqual([old.stores.places.length, old.stores.foods.length], [1, 0]);
  assert.throws(() => parseBackup({ app: 'tabicho', schema: 3, stores: {} }), /phiên bản app mới hơn/);
});

test('tên tệp tải xuống: bỏ dấu tiếng Việt, giữ chữ Nhật, không còn ký tự lạ', () => {
  assert.equal(fileSlug('Kyoto mùa xuân'), 'Kyoto-mua-xuan');
  assert.equal(fileSlug('Đi Đà Nẵng / đường xa?'), 'Di-Da-Nang-duong-xa');
  assert.equal(fileSlug('清水寺 2026'), '清水寺-2026');
  assert.equal(fileSlug('  ../..//\\ '), 'tabicho');
  assert.equal(fileSlug('', 'chuyen-di'), 'chuyen-di');
  assert.ok(fileSlug('a'.repeat(200)).length <= 60);
});
