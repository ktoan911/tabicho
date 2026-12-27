import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefs, planActions, runFind, recentRecords, describeTypes, TYPES, SCREENS } from '../src/lib/ai-actions.js';
import { missingLookup, suggestResult, goshuinResult, assistantResult, assistantSystem, compactSnapshot, photoResult, photosNote } from '../src/lib/ai-prompts.js';

const T = '2026-12-27';
const emptyDb = () => ({ places: [], visits: [], items: [], books: [], fortunes: [], charms: [], reminders: [], trips: [], expenses: [], plans: [], routes: [], progress: [], kinds: [], foods: [], events: [], rides: [], stations: [], goals: [], diaries: [], meta: {} });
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
    { op: 'add', type: 'item', data: { place: { name: '東寺' }, date: '2026-01-01' , photos: 'x', la: 1 } },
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
  const sys = assistantSystem(compactSnapshot(emptyDb()));
  assert.ok(sys.includes('DỮ LIỆU:') && sys.length < 14000, `${sys.length}`);
  assert.ok(SCREENS.home);
  assert.deepEqual(assistantResult('Chào bạn'), { say: 'Chào bạn', actions: [], find: [], tools: [], open: null });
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

test('chuyến đi kèm lịch trình và khoản chi trong một lượt', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺', pref: 26 });
  const plan = run([
    { op: 'add', type: 'trip', as: 'n1', data: { name: 'Kyoto', startDate: '2027-01-02', endDate: '2027-01-03', budget: '50,000' } },
    { op: 'add', type: 'schedule', data: { trip: 'n1', date: '2027-01-02', start: '9:00', place: '清水寺' } },
    { op: 'add', type: 'schedule', data: { trip: 'n1', date: '2027-01-09', title: 'lạc ngày' } },
    { op: 'add', type: 'expense', data: { trip: 'n1', amount: 3000 } },
  ], db);
  const [trip] = of(plan, 'trips');
  assert.equal(trip.budget, 50000);
  assert.deepEqual(trip.timeline.map((e) => [e.start, e.title, e.placeId]), [['09:00', '清水寺', 'k']]);
  assert.deepEqual(of(plan, 'expenses').map((e) => [e.tripId, e.date]), [[trip.id, '2027-01-02']]);
  assert.equal(plan.errors.length, 1);
});

test('sửa và xoá theo mã ngắn', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺', pref: 26, rating: 3, tags: ['a'], goshuin: { fee: 300, open: '08:00' } });
  db.visits.push({ id: 'v', placeId: 'k', date: '2026-01-01' });
  const refs = createRefs();
  const p = refs.of('places', 'k');
  const plan = run([{ op: 'update', type: 'place', id: p, data: { rating: 5, goshuinFee: 500 } }], db, { refs });
  assert.deepEqual(plan.errors, []);
  assert.deepEqual([of(plan, 'places')[0].rating, of(plan, 'places')[0].goshuin], [5, { fee: 500, open: '08:00' }]);
  const del = run([{ op: 'delete', type: 'place', id: p }, { op: 'delete', type: 'visit', id: 'v9' }], db, { refs });
  assert.equal(del.dels.length, 1);
  assert.match(del.dels[0].label, /cùng 1 lượt ghé/);
  assert.equal(del.errors.length, 1);
});

test('nhật ký, vé tháng, thứ tự đi, cài đặt', () => {
  const db = emptyDb();
  db.places.push({ id: 'k', name: '清水寺' }, { id: 'l', name: '東寺' });
  const plan = run([
    { op: 'add', type: 'diary', data: { date: '2026-12-26', text: 'Đi chùa với bạn.' } },
    { op: 'add', type: 'diary', data: { date: '2027-12-26', text: 'tương lai' } },
    { op: 'update', type: 'pass', data: { from: '中野', to: '新宿', stations: ['中野', '東中野', '新宿'] } },
    { op: 'update', type: 'dayplan', data: { stops: ['清水寺', '東寺', '清水寺'], startTime: '10:00', goal: 'money', optimize: true } },
    { op: 'update', type: 'setting', data: { theme: 'dark' } },
  ], db);
  assert.equal(plan.errors.length, 1, plan.errors.join());
  assert.deepEqual(of(plan, 'diaries').map((d) => [d.date, d.text]), [['2026-12-26', 'Đi chùa với bạn.']]);
  assert.deepEqual([plan.meta.teiki.from, plan.meta.teiki.stations.length], ['中野', 3]);
  assert.deepEqual([plan.meta.planner.stops.map((s) => s.key), plan.meta.planner.goal, plan.optimize], [['p:k', 'p:l'], 'money', true]);
  assert.equal(plan.meta.theme, 'dark');
});

test('gộp hai nơi trùng bằng lệnh của trợ lý', () => {
  const db = emptyDb();
  db.places.push({ id: 'a', name: '清水寺' }, { id: 'b', name: '清水寺 (Kyoto)' });
  db.visits.push({ id: 'v', placeId: 'b', date: '2026-01-01' });
  const refs = createRefs();
  const plan = run([{ op: 'update', type: 'merge', data: { keep: refs.of('places', 'a'), drop: refs.of('places', 'b') } }], db, { refs });
  assert.deepEqual(plan.errors, []);
  assert.equal(of(plan, 'visits')[0].placeId, 'a');
  assert.ok(plan.dels.some((d) => d.store === 'places' && d.id === 'b'));
});

test('trợ lý gọi công cụ ngoài: tối đa ba, bỏ thứ không phải đối tượng', () => {
  const r = assistantResult('{"say":"","tools":[{"name":"search","q":"a"},"x",{"name":"fare"},{"name":"weather"},{"name":"nearby"}]}');
  assert.deepEqual(r.tools.map((t) => t.name), ['search', 'fare', 'weather']);
  assert.match(assistantSystem(compactSnapshot(emptyDb())), /CHƯA DÙNG ĐƯỢC/);
  assert.match(assistantSystem(compactSnapshot(emptyDb()), { fare: true }), /tính vé tháng\n/);
  assert.doesNotMatch(assistantSystem(compactSnapshot(emptyDb()), { search: true }), /CHƯA DÙNG ĐƯỢC/);
});

test('trợ lý nói giá vé, thời tiết, giờ mở cửa mà chưa tra thì phải tra lại', () => {
  const on = { search: true };
  assert.match(missingLookup('Đi tàu từ 中野 tới 鎌倉 hết bao nhiêu tiền?', 'Khoảng ¥950 một chiều.', [], on), /tool "fare"/);
  assert.equal(missingLookup('Đi tàu từ 中野 tới 鎌倉 hết bao nhiêu tiền?', 'Khoảng ¥1.034.', ['fare'], on), '');
  assert.match(missingLookup('Mai ở Nikkō có tuyết không?', 'Có tuyết nhẹ, -3 độ.', [], {}), /tool "weather"/);
  assert.match(missingLookup('清水寺 mở cửa mấy giờ?', '6:00 đến 18:00', [], on), /tool "search"/);
  assert.equal(missingLookup('清水寺 mở cửa mấy giờ?', '6:00 đến 18:00', [], {}), '');
  assert.equal(missingLookup('Tháng này tôi đã chi bao nhiêu tiền tàu?', '3.000 yên', [], on), '');
  assert.equal(missingLookup('Tôi đã đi những chùa nào?', '清水寺 (3 lần)', [], on), '');
});

test('tên nơi do AI viết bằng chữ Hán kiểu Trung được đưa về kiểu Nhật', () => {
  assert.equal(goshuinResult({ place_name: '高德院' }).placeName, '高徳院');
  assert.equal(goshuinResult({ place_name: '圓教寺' }).placeName, '圓教寺', 'chữ cũ mà nơi đó thật sự dùng thì giữ nguyên');
});

test('gợi ý nơi mới: bỏ nơi đã có, nơi không có trong kết quả tìm web, và tin tên tỉnh hơn mã số', () => {
  const raw = { ideas: [{ name_ja: '大日寺', prefecture_ja: '徳島県', prefecture_code: 30 }, { name_ja: '極楽寺', prefecture_code: 36 }, { name_ja: '円明寺', prefecture_code: 36 }] };
  const out = suggestResult(raw, { known: ['極楽寺'], research: '第4番 大日寺 と 第2番 極楽寺' });
  assert.deepEqual(out.map((i) => [i.name, i.pref]), [['大日寺', 36]]);
  assert.deepEqual(suggestResult(raw).map((i) => [i.name, i.pref]), [['大日寺', 36], ['極楽寺', 36], ['円明寺', 36]]);
});
