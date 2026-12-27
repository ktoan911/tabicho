import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefs, planActions, runFind, recentRecords, describeTypes, TYPES, SCREENS } from '../src/lib/ai-actions.js';
import { assistantResult, assistantSystem, compactSnapshot, photoResult, photosNote } from '../src/lib/ai-prompts.js';

const T = '2026-12-27';
const emptyDb = () => ({ places: [], visits: [], items: [], books: [], fortunes: [], charms: [], reminders: [], trips: [], expenses: [], plans: [], routes: [], progress: [], kinds: [], foods: [], events: [], rides: [], stations: [], goals: [], meta: {} });
function run(actions, db = emptyDb(), more = {}) {
  let n = 0;
  const refs = more.refs || createRefs();
  return planActions(actions, { db, refs, uid: () => `new${++n}`, today: T, ...more });
}
const of = (plan, store) => plan.puts.filter(([s]) => s === store).map(([, r]) => r);

test('goshuin: nhiều dấu trong nhiều ảnh → địa điểm, lượt ghé, goshuin, không trùng', () => {
  const photos = new Map([[1, { date: '2026-12-20' }], [2, { date: '2026-12-21' }]]);
  const plan = run([
    { op: 'add', type: 'item', data: { place: { name: '清水寺', category: 'temple', pref: 26 }, date: '2025-11-03', title: '大悲閣', photos: [1] } },
    { op: 'add', type: 'item', data: { place: { name: '八坂神社' }, date: '2025-11-03', title: '奉拝', photos: [1] } },
    { op: 'add', type: 'item', data: { place: '清水寺', date: '2025-11-03', title: '地主', photos: [2] } },
    { op: 'add', type: 'item', data: { place: { name: '金閣寺' }, photos: [2] } },
  ], emptyDb(), { photos });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(of(plan, 'places').map((p) => [p.name, p.category]), [['清水寺', 'temple'], ['八坂神社', 'shrine'], ['金閣寺', 'temple']]);
  assert.equal(of(plan, 'items').length, 4);
  assert.equal(of(plan, 'visits').length, 3, 'hai dấu cùng chùa cùng ngày chỉ là một lượt ghé');
  assert.deepEqual(of(plan, 'items')[0].photoIds, ['@photo:1']);
  assert.equal(of(plan, 'items')[3].date, '2026-12-21');
  assert.match(plan.warnings.join(), /ảnh 2, tạm ghi ngày chụp/);
  assert.equal(plan.newPlaces.length, 3);
});

test('địa điểm cùng tên khác tỉnh không bị gộp; mơ hồ thì báo lỗi', () => {
  const db = emptyDb();
  db.places.push({ id: 'a', name: '長谷寺', pref: 14, wish: true, goshuin: {} }, { id: 'b', name: '大日寺', pref: 36 }, { id: 'c', name: '大日寺', pref: 39 });
  const plan = run([
    { op: 'add', type: 'visit', data: { place: { name: '長谷寺', pref: 29 }, date: '2026-05-01' } },
    { op: 'add', type: 'visit', data: { place: { name: '長谷寺', pref: 14 }, date: '2026-05-02' } },
    { op: 'add', type: 'visit', data: { place: '大日寺', date: '2026-05-03' } },
  ], db);
  assert.equal(of(plan, 'visits').length, 2);
  assert.equal(of(plan, 'places').find((p) => p.id === 'a').wish, false, 'đã đi thì bỏ dấu muốn đi');
  assert.equal(plan.errors.length, 1);
  assert.match(plan.errors[0], /2 nơi tên “大日寺”/);
});

test('hành động hỏng bị bỏ trọn vẹn, không để lại địa điểm lửng', () => {
  const plan = run([
    { op: 'add', type: 'item', data: { place: { name: '東寺' }, date: '2027-01-01' } },
    { op: 'add', type: 'visit', data: { place: { name: '東寺' }, date: 'hôm qua' } },
    { op: 'add', type: 'item', data: { place: { name: '東寺' }, date: '2026-01-01', book: 'không có' } },
    { op: 'add', type: 'expense', data: { trip: 'x', amount: 5 } },
    { op: 'nổ', type: 'place' }, { op: 'add', type: 'constructor' }, null,
    { op: 'add', type: 'place', data: { name: 'X', la: 1, wish: true } },
    { op: 'add', type: 'place', data: { name: '東寺' } },
  ]);
  assert.equal(plan.errors.length, 9);
  assert.deepEqual([plan.puts.length, plan.lines.length, plan.newPlaces.length], [0, 0, 0]);
  assert.match(plan.errors[0], /ở tương lai/);
  assert.match(plan.errors[8], /visitDate/);
});

test('chuyến đi kèm lịch trình, checklist, vé chưa đặt, khoản chi trong một lượt', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺', pref: 26 });
  const plan = run([
    { op: 'add', type: 'trip', as: 'n1', data: { name: 'Kyoto', startDate: '2027-01-02', endDate: '2027-01-03', members: ['Lan', 'Tôi'], budget: '50,000' } },
    { op: 'add', type: 'schedule', data: { trip: 'n1', date: '2027-01-02', start: '9:00', place: '清水寺' } },
    { op: 'add', type: 'schedule', data: { trip: 'n1', date: '2027-01-09', title: 'lạc ngày' } },
    { op: 'add', type: 'todo', data: { trip: 'n1', text: 'Mang sổ' } },
    { op: 'add', type: 'booking', data: { trip: 'n1', title: 'Nozomi', type: 'train', booked: false, bookBy: '2026-12-30' } },
    { op: 'add', type: 'expense', data: { trip: 'n1', amount: 3000, paidBy: 'Lan', split: ['Tôi', 'Lan'] } },
    { op: 'add', type: 'expense', data: { trip: 'n1', amount: 3000, paidBy: 'Hoa' } },
  ], db);
  const [trip] = of(plan, 'trips');
  assert.deepEqual([trip.members, trip.budget], [['Lan'], 50000]);
  assert.deepEqual(trip.timeline.map((e) => [e.start, e.title, e.placeId]), [['09:00', '清水寺', 'k']]);
  assert.equal(trip.checklist[0].text, 'Mang sổ');
  assert.equal(trip.bookings[0].reminderId, of(plan, 'reminders')[0].id);
  assert.deepEqual(of(plan, 'expenses').map((e) => [e.tripId, e.date, e.split.length]), [[trip.id, '2027-01-02', 0]]);
  assert.equal(plan.errors.length, 2);
});

test('sửa và xoá theo mã ngắn, kể cả mục nằm trong chuyến đi', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺', pref: 26, rating: 3, tags: ['a'], goshuin: { fee: 300, open: '08:00' } });
  db.visits.push({ id: 'v', placeId: 'k', date: '2026-01-01' });
  db.trips.push({ id: 't', name: 'Kyoto', startDate: '2027-01-02', endDate: '2027-01-02', checklist: [{ id: 'i1', text: 'Ô', done: false }], bookings: [{ id: 'o1', title: 'Vé', booked: false, bookBy: '2026-12-30', reminderId: 'r' }] });
  db.reminders.push({ id: 'r', title: 'Đặt: Vé', startDate: '2026-12-30' });
  const refs = createRefs();
  const [p, i, o] = [refs.of('places', 'k'), refs.of('checklist', 'i1'), refs.of('bookings', 'o1')];
  const plan = run([
    { op: 'update', type: 'place', id: p, data: { rating: 5, goshuinFee: 500 } },
    { op: 'update', type: 'todo', id: i, data: { done: true } },
    { op: 'update', type: 'booking', id: o, data: { booked: true } },
  ], db, { refs });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual([of(plan, 'places')[0].rating, of(plan, 'places')[0].goshuin, 'goshuinFee' in of(plan, 'places')[0]], [5, { fee: 500, open: '08:00' }, false]);
  assert.deepEqual([of(plan, 'trips')[0].checklist[0].done, of(plan, 'trips')[0].bookings[0].reminderId], [true, null]);
  assert.deepEqual(plan.dels.map((d) => [d.store, d.id, d.silent]), [['reminders', 'r', true]]);

  const del = run([{ op: 'delete', type: 'place', id: p }, { op: 'delete', type: 'todo', id: i }, { op: 'delete', type: 'visit', id: 'v9' }], db, { refs });
  assert.equal(del.dels.length, 2);
  assert.match(del.dels[0].label, /cùng 1 lượt ghé/);
  assert.deepEqual(of(del, 'trips')[0].checklist, []);
  assert.equal(del.errors.length, 1);
});

test('hành hương, mục tiêu dựng sẵn, cài đặt, lộ trình, sổ và trang trùng', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺' });
  db.books.push({ id: 'b', name: 'Sổ 1', totalPages: 10 });
  db.items.push({ id: 'g', kind: 'goshuin', placeId: 'k', bookId: 'b', page: 3, date: '2026-01-01' });
  const refs = createRefs();
  const found = runFind({ type: 'pilgrimage', q: '霊山寺' }, db, refs).results[0];
  assert.deepEqual([found.route, found.no], ['shikoku88', 1]);
  const ward = runFind({ type: 'check', q: 'unesco' }, db, refs).results[0];
  const plan = run([
    { op: 'add', type: 'pilgrimage', data: { route: 'shikoku88', no: 1, date: '2026-03-01', goshuin: true } },
    { op: 'add', type: 'check', data: { group: 'unesco', item: ward.item, done: true } },
    { op: 'update', type: 'setting', data: { theme: 'dark', monthBudget: 30000 } },
    { op: 'update', type: 'dayplan', data: { stops: ['清水寺', '清水寺'], startTime: '10:00' } },
    { op: 'add', type: 'item', data: { place: '清水寺', date: '2026-02-02', book: 'Sổ 1', page: 3 } },
    { op: 'add', type: 'item', data: { place: '清水寺', date: '2026-02-02', book: 'Sổ 1', page: 11 } },
  ], db, { refs });
  assert.equal(plan.errors.length, 2);
  assert.equal(of(plan, 'progress')[0].id, 'shikoku88:1');
  assert.equal(of(plan, 'items').length, 1);
  assert.deepEqual([plan.meta.theme, plan.meta.budget.month, plan.meta.planner.stops, Object.keys(plan.meta.checks.unesco).length], ['dark', 30000, [{ key: 'p:k' }], 1]);
});

test('tra cứu trả về mã dùng được để sửa', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺', reading: 'Kiyomizu-dera', category: 'temple', pref: 26 });
  db.visits.push({ id: 'v1', placeId: 'k', date: '2025-01-01' }, { id: 'v2', placeId: 'k', date: '2026-01-01' });
  const refs = createRefs();
  const r = runFind({ type: 'visit', q: 'kiyomizu', from: '2026-01-01' }, db, refs);
  assert.equal(r.total, 0, 'lượt ghé chỉ mang tên chính của nơi');
  const r2 = runFind({ type: 'visit', q: '清水', from: '2026-01-01' }, db, refs);
  assert.deepEqual([r2.total, refs.get(r2.results[0].id)], [1, { store: 'visits', id: 'v2' }]);
  assert.equal(runFind({ type: 'place', q: 'kyoto kiyomizu' }, db, refs).total, 1);
  assert.ok(runFind({ type: 'bậy' }, db, refs).error);
  assert.deepEqual(recentRecords(db, refs), {});
});

test('lời nhắc và câu trả lời của trợ lý', () => {
  const doc = describeTypes();
  for (const t of Object.keys(TYPES)) assert.ok(doc.includes(`- ${t} (`), t);
  const sys = assistantSystem(compactSnapshot(emptyDb(), []));
  assert.ok(sys.includes('DỮ LIỆU:') && sys.length < 14000, `${sys.length}`);
  assert.ok(SCREENS.home);
  assert.deepEqual(assistantResult('Chào bạn'), { say: 'Chào bạn', actions: [], find: [], open: null });
  const r = assistantResult('```json\n{"say":"ok","actions":[{"op":"add"},3],"open":"//evil.com"}\n```');
  assert.deepEqual([r.say, r.actions.length, r.open], ['ok', 1, null]);
  assert.throws(() => assistantResult('{"say":"ok","actions":[{"op":"add"'), /cắt giữa chừng/);
});

test('đọc ảnh: một ảnh nhiều goshuin', () => {
  const r = photoResult({ kind: 'goshuin', goshuin: [{ place_name: '清水寺', prefecture_code: 26, date_text: '令和七年十一月三日', confidence: 0.9 }, { place_name: null, center_text: '奉拝', prefecture_code: 99 }], summary_vi: 'Hai dấu' });
  assert.deepEqual(r.goshuin.map((g) => [g.placeName, g.date, g.pref]), [['清水寺', '2025-11-03', 26], ['', null, null]]);
  const note = photosNote([{ no: 1, takenAt: '2026-01-01', result: r }, { no: 2, error: new Error('x') }]);
  assert.match(note, /"anh":1.*清水寺.*"place":null.*"anh":2,"loi"/);
  assert.equal(photoResult(null).kind, 'other');
});
