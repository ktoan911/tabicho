// Biến lệnh của trợ lý AI thành thay đổi trên sổ dữ liệu.
//
// AI không bao giờ ghi thẳng vào kho. Nó trả về danh sách hành động (JSON); mô-đun này kiểm tra từng
// giá trị theo danh mục cho phép rồi lập KẾ HOẠCH (bản ghi cần lưu, cần xoá). Giao diện mới là nơi
// ghi kế hoạch xuống kho, hỏi lại khi xoá và cho hoàn tác. Thuần tính toán, không đụng DOM hay IndexedDB.

import { CATEGORIES, KINDS, WRITTEN, LIMITED_TYPES, EXPENSE_TYPES, category } from '../models.js';
import { isYmd, fmtDate, addDays } from './dates.js';
import { normalize, fmtYen, jaName } from './text.js';
import { FOOD_KINDS } from './food.js';
import { stationKey as railKey } from './rail.js';
import { ENTRY_TYPES } from './timeline.js';
import { mergePlaces, moveStops } from './duplicates.js';
import { pref } from '../data/prefectures.js';

export const ME = 'Tôi';
export const MAX_ACTIONS = 80;
const ids = (list) => list.map((x) => x.id);
const HM = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** Lỗi trong một hành động: được gửi lại cho AI sửa, hoặc hiện cho người dùng. */
class ActionError extends Error {}
const fail = (msg) => { throw new ActionError(msg); };

// ---------- Kiểu trường ----------
// Mỗi kiểu: doc = mô tả cho AI, parse(value, ctx) → giá trị đã làm sạch (ném lỗi nếu sai). null luôn nghĩa là xoá trắng.

const text = (max = 200) => ({ doc: 'text', empty: '', parse: (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : fail('phải là chữ')) });
const number = (min, max, int = false) => ({
  doc: int ? 'int' : 'number', empty: null,
  parse: (v) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[,\s¥円]/g, '')) : NaN;
    if (!Number.isFinite(n) || n < min || n > max) fail(`phải là số từ ${min} đến ${max}`);
    return int ? Math.round(n) : n;
  },
});
const yen = number(0, 1e8, true);
const bool = { doc: 'true|false', empty: false, parse: (v) => (typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : fail('phải là true hoặc false')) };
const oneOf = (list) => ({ doc: list.join('|'), empty: '', parse: (v) => (list.includes(v) ? v : fail(`chỉ nhận ${list.join(', ')}`)) });
const ymd = { doc: 'YYYY-MM-DD', empty: '', parse: (v) => (isYmd(v) ? v : fail('phải là ngày dạng YYYY-MM-DD')) };
const pastYmd = { doc: 'YYYY-MM-DD, not in the future', empty: '', parse: (v, ctx) => (!isYmd(v) ? fail('phải là ngày dạng YYYY-MM-DD') : v > ctx.today ? fail(`không thể ở tương lai (hôm nay là ${ctx.today})`) : v) };
const time = { doc: 'HH:MM', empty: '', parse: (v) => (typeof v === 'string' && HM.test(v.trim()) ? v.trim().padStart(5, '0') : fail('phải là giờ dạng HH:MM')) };
const list = (max = 30, len = 80) => ({ doc: 'list of text', empty: [], parse: (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, len)).filter(Boolean))].slice(0, max) : fail('phải là danh sách chữ')) });
const prefecture = { doc: 'JIS prefecture code 1-47', empty: null, parse: (v) => (Number.isInteger(Number(v)) && pref(Number(v)) ? Number(v) : fail('phải là mã tỉnh JIS từ 1 đến 47')) };
const url = { doc: 'https URL', empty: '', parse: (v) => (/^https?:\/\/\S+$/i.test(String(v).trim()) ? String(v).trim().slice(0, 500) : fail('phải là đường dẫn http(s)')) };
const kindField = { doc: `${ids(KINDS).join('|')} or id of a custom kind`, empty: 'goshuin', parse: (v, ctx) => (ids(KINDS).includes(v) ? v : ctx.resolve(v, 'kinds')?.id || fail('không có loại sưu tầm này')) };
const photos = { doc: 'list of attached photo numbers', empty: [], photo: true, parse: (v, ctx) => [].concat(v).map(Number).map((n) => (ctx.photos.has(n) ? n : fail(`không có ảnh số ${n}`))) };
/** Liên kết tới bản ghi khác. place nhận id, tên, hoặc {name, reading, category, pref, city}. */
const PLACE = { doc: 'place id, or name, or {name, reading, category, pref, city} for a new one', empty: null, place: true };
const ref = (store, what) => ({ doc: `${what} id or exact name`, empty: null, parse: (v, ctx) => ctx.resolve(v, store)?.id || fail(`không tìm thấy ${what} “${v}”`) });
const TRIP = ref('trips', 'trip');

// ---------- Danh mục loại dữ liệu ----------
// place: 'create' (tự tạo địa điểm nếu chưa có) | 'name' (chỉ ghi tên) | 'none' (bỏ qua nếu chưa có)

const PLACE_FIELDS = {
  name: text(80), reading: text(80), alias: text(80), category: oneOf(ids(CATEGORIES)), pref: prefecture, city: text(80), wish: bool,
  rating: number(1, 5, true), tags: list(12, 30), notes: text(2000), url, stayMin: number(0, 1440, true), fee: yen, closedDays: text(80), openFrom: time, openTo: time,
  bestNote: text(200), sect: text(60), deity: text(120), benefits: text(160),
  goshuinAvail: oneOf(['yes', 'no']), goshuinDirect: oneOf(['yes', 'no', 'varies']), goshuinOpen: time, goshuinClose: time, goshuinFee: yen,
};

export const TYPES = {
  place: { vi: 'địa điểm', store: 'places', required: ['name'], fields: PLACE_FIELDS, extra: { visitDate: pastYmd }, note: 'visitDate is required for a new place that is not a wish', title: (r) => r.name, href: (r) => `#/places/${r.id}` },
  visit: { vi: 'lượt ghé', store: 'visits', place: 'create', required: ['place', 'date'], defaults: { photoIds: [] }, fields: { place: PLACE, date: pastYmd, time, companions: text(120), cost: yen, trip: TRIP, notes: text(2000), photos }, title: (r, c) => `${c.placeName(r)}, ${fmtDate(r.date)}`, href: (r) => `#/places/${r.placeId}` },
  item: {
    vi: 'vật sưu tầm', store: 'items', place: 'create', required: ['place', 'date'], defaults: { kind: 'goshuin', photoIds: [], placeName: '' },
    note: 'goshuin and other stamps; also records a visit on that date',
    fields: { kind: kindField, place: PLACE, date: pastYmd, title: text(120), fee: yen, written: oneOf(ids(WRITTEN)), limitedType: oneOf(ids(LIMITED_TYPES)), notes: text(1000), photos },
    title: (r, c) => `${c.kindName(r.kind)} ${c.placeName(r) || r.title || ''}, ${fmtDate(r.date)}`, href: () => '#/goshuin',
  },
  trip: { vi: 'chuyến đi', store: 'trips', required: ['name', 'startDate'], defaults: { notes: '', diary: '', members: [] }, fields: { name: text(80), startDate: ymd, endDate: ymd, budget: yen, members: list(20, 40), lastTrain: time, notes: text(2000), diary: text(8000) }, title: (r) => r.name, href: (r) => `#/trips/${r.id}` },
  schedule: { vi: 'mục lịch trình', store: 'trips', nested: 'timeline', place: 'none', required: ['trip'], defaults: { type: 'visit', status: 'plan', placeId: null, start: '', end: '', alt: '', note: '' }, note: 'one timed entry inside a trip; needs title or place; date must be inside the trip', fields: { trip: TRIP, type: oneOf(ids(ENTRY_TYPES)), date: ymd, title: text(120), place: PLACE, start: time, end: time, cost: yen, status: oneOf(['plan', 'done', 'skip']), alt: text(200), note: text(500) }, title: (r) => [r.start, r.title].filter(Boolean).join(' '), href: (r, t) => `#/trips/${t.id}` },
  expense: { vi: 'khoản chi', store: 'expenses', required: ['trip', 'amount'], defaults: { type: 'other', note: '', paidBy: ME, split: [] }, fields: { trip: TRIP, amount: number(1, 1e8, true), type: oneOf(ids(EXPENSE_TYPES)), date: ymd, note: text(200), paidBy: text(40), split: list(20, 40) }, title: (r) => `${r.note || EXPENSE_TYPES.find((t) => t.id === r.type)?.vi || ''} ${fmtYen(r.amount)}`.trim(), href: (r) => `#/trips/${r.tripId}` },
  food: { vi: 'món ăn', store: 'foods', place: 'name', placeText: 'shop', required: ['name'], defaults: { kind: 'other', wish: false, specialty: false, best: false, photoIds: [], shop: '' }, fields: { name: text(80), kind: oneOf(ids(FOOD_KINDS)), pref: prefecture, wish: bool, place: PLACE, date: pastYmd, price: yen, taste: number(1, 5, true), value: number(1, 5, true), service: number(1, 5, true), specialty: bool, best: bool, notes: text(1000), photos }, title: (r) => r.name, href: (r) => (r.wish ? '#/diary?t=wish' : '#/diary?t=food') },
  station: { vi: 'ga', store: 'stations', required: ['name'], defaults: { lat: null, lng: null }, fields: { name: text(60), lines: text(200), home: bool, lastTrain: time, teiki: bool, notes: text(300) }, title: (r) => r.name, href: () => '#/rail' },
  setting: { vi: 'cài đặt', custom: true, required: [], note: 'only op "update", no id', fields: { theme: oneOf(['auto', 'light', 'dark']), monthBudget: yen, yearBudget: yen }, title: () => 'Cài đặt', href: () => '#/settings' },
  dayplan: { vi: 'lộ trình trong ngày', custom: true, required: ['stops'], note: 'only op "update", no id: replaces the plan on the Thứ tự đi screen, which draws it on the map. stops = existing place ids; goal money = cheapest order, time = fastest; optimize true lets the app reorder them', fields: { name: text(80), date: ymd, startTime: time, mode: oneOf(['walk', 'bike', 'transit', 'car']), goal: oneOf(['time', 'money']), optimize: bool, stops: { doc: 'list of place ids' } }, title: () => 'Thứ tự đi', href: () => '#/planner' },
  diary: { vi: 'nhật ký', store: 'diaries', required: ['date', 'text'], defaults: { title: '', photoIds: [], tripId: null }, note: 'one diary entry for a day, in the first person', fields: { date: pastYmd, title: text(120), text: text(8000), trip: TRIP, photos }, title: (r) => `${r.title || 'ngày'} ${fmtDate(r.date)}`, href: () => '#/diary' },
  pass: { vi: 'vé tháng', custom: true, required: ['from', 'to'], note: 'only op "update", no id: the commuter pass (定期券). stations = every station on the pass section, in order', fields: { from: text(60), to: text(60), via: text(120), expires: ymd, stations: list(80, 40) }, title: () => 'Vé tháng', href: () => '#/rail' },
  merge: { vi: 'gộp địa điểm trùng', custom: true, required: ['keep', 'drop'], note: 'only op "update", no id: two place ids that are the same real place; visits, goshuin and food of drop move to keep, then drop is deleted (the user is asked first)', fields: { keep: { doc: 'place id to keep' }, drop: { doc: 'place id to delete' } }, title: () => 'Gộp', href: () => '#/places' },
};

/** Màn hình AI được phép mở theo lệnh. */
export const SCREENS = {
  home: 'Đã đến', places: 'Tất cả địa điểm', goshuin: 'Goshuin', nearby: 'Đi tiếp gần đó', trips: 'Kế hoạch', tour: 'Gợi ý tour', planner: 'Thứ tự đi', rail: 'Tàu và vé tháng',
  weather: 'Thời tiết', map: 'Bản đồ', diary: 'Nhật ký và món ăn', summary: 'Tổng kết', settings: 'Cài đặt', data: 'Sao lưu, xuất dữ liệu', guide: 'Hướng dẫn',
};

// ---------- Mã ngắn cho bản ghi ----------

const PREFIX = { places: 'p', visits: 'v', items: 'g', trips: 't', expenses: 'x', foods: 'f', stations: 's', kinds: 'k', timeline: 'l', diaries: 'n' };

/** Đổi UUID dài thành mã ngắn (p1, t3…) để tốn ít token; mã giữ nguyên suốt cuộc trò chuyện. */
export function createRefs() {
  const byKey = new Map();
  const byRef = new Map();
  const count = {};
  return {
    of(store, id) {
      if (!id || !PREFIX[store]) return id || undefined;
      const key = `${store}:${id}`;
      if (!byKey.has(key)) {
        count[store] = (count[store] || 0) + 1;
        const r = `${PREFIX[store]}${count[store]}`;
        byKey.set(key, r);
        byRef.set(r, { store, id });
      }
      return byKey.get(key);
    },
    get: (r) => byRef.get(String(r)) || null,
  };
}

// ---------- Hiển thị bản ghi cho AI ----------

const G_KEYS = { goshuinAvail: 'avail', goshuinDirect: 'direct', goshuinOpen: 'open', goshuinClose: 'close', goshuinFee: 'fee' };
const isEmpty = (v) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);

/** Một bản ghi theo đúng tên trường mà AI dùng khi sửa, kèm mã ngắn. */
export function recordView(type, rec, db, refs, trip = null) {
  const T = TYPES[type];
  const out = { type, id: refs.of(T.nested || T.store, rec.id) };
  if (trip) out.trip = refs.of('trips', trip.id);
  for (const key of Object.keys(T.fields)) {
    let v = rec[key];
    if (key === 'place') {
      const p = db.places.find((x) => x.id === rec.placeId);
      v = p ? { id: refs.of('places', p.id), name: p.name } : rec[T.placeText || 'placeName'];
    } else if (key === 'trip') v = trip ? null : refs.of('trips', rec.tripId);
    else if (key === 'photos') v = rec.photoIds?.length ? `${rec.photoIds.length} ảnh` : null;
    else if (G_KEYS[key]) v = rec.goshuin?.[G_KEYS[key]];
    if (typeof v === 'string' && v.length > 160) v = `${v.slice(0, 160)}…`;
    if (!isEmpty(v)) out[key] = v;
  }
  return out;
}

function* recordsOf(type, db) {
  const T = TYPES[type];
  if (T.nested) {
    for (const t of db.trips) for (const r of t[T.nested] || []) yield [r, t];
  } else if (T.store) for (const r of db[T.store] || []) yield [r, null];
}

const dateOf = (v) => v.date || v.startDate || '';

/** Tra cứu theo yêu cầu của AI: {type, q, from, to}. Mỗi từ trong q phải có trong bản ghi. */
export function runFind(query, db, refs, limit = 40) {
  const type = query?.type;
  const words = String(query?.q || '').split(/\s+/).map(normalize).filter(Boolean);
  const hit = (s) => {
    const h = normalize(s);
    return words.every((w) => h.includes(w));
  };
  let rows = [];
  if (!TYPES[type]) return { type, error: `không có loại “${type}”` };
  for (const [rec, trip] of recordsOf(type, db)) {
    const view = recordView(type, rec, db, refs, trip);
    const d = dateOf(view);
    if (query.from && (!d || d < query.from)) continue;
    if (query.to && (!d || d > query.to)) continue;
    if (hit([JSON.stringify(Object.values(view)), trip?.name, type === 'place' ? category(rec.category).vi : '', pref(rec.pref)?.romaji, pref(rec.pref)?.ja].join(' '))) rows.push(view);
  }
  rows.sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  return { type, q: query.q || '', total: rows.length, results: rows.slice(0, limit) };
}

// ---------- Lập kế hoạch ----------

/** Khoá so tên địa điểm: chỉ gộp khác biệt về độ rộng ký tự, khoảng trắng và hoa thường. */
const nameKey = (s) => jaName(s).normalize('NFKC').toLowerCase().replace(/[\s・]/g, '');
const FAITH_SHRINE = /神社|大社|神宮|八幡宮|天満宮|稲荷|宮$/;

/**
 * @param {Array<object>} actions [{op: 'add'|'update'|'delete', type, id?, as?, data?}]
 * @param {{db: object, refs: ReturnType<typeof createRefs>, uid: () => string, today: string,
 *          photos?: Map<number, {date: string|null}>}} env
 * @returns {{puts: Array<[string, object]>, dels: Array<{store: string, id: string, label: string}>, meta: object,
 *            lines: Array<{verb: string, label: string, href: string}>, warnings: string[], errors: string[], newPlaces: string[]}}
 *   Ảnh đính kèm nằm trong photoIds dưới dạng '@photo:N'; nơi ghi kế hoạch thay bằng mã ảnh thật.
 */
export function planActions(actions, env) {
  const { db, refs, uid, today } = env;
  const plan = { puts: [], dels: [], meta: {}, lines: [], warnings: [], errors: [], newPlaces: [] };
  let draft = new Map(); // `${store}:${id}` → [store, record]
  let gone = new Set();
  let alias = new Map();

  const get = (store, id) => (gone.has(`${store}:${id}`) ? null : draft.get(`${store}:${id}`)?.[1] || (db[store] || []).find((r) => r.id === id) || null);
  const put = (store, rec) => {
    draft.set(`${store}:${rec.id}`, [store, rec]);
    return rec;
  };
  const all = (store) => {
    const out = (db[store] || []).filter((r) => !draft.has(`${store}:${r.id}`));
    for (const [s, r] of draft.values()) if (s === store) out.push(r);
    return out.filter((r) => !gone.has(`${store}:${r.id}`));
  };

  const ctx = {
    today,
    photos: env.photos || new Map(),
    placeName: (r) => get('places', r.placeId)?.name || r.placeName || '',
    kindName: (id) => (KINDS.find((k) => k.id === id) || get('kinds', id))?.name || 'Vật sưu tầm',
    /** Tìm bản ghi theo mã ngắn, bí danh đặt trong cùng lượt, hoặc tên trùng khớp duy nhất. */
    resolve(v, store) {
      if (typeof v !== 'string' || !v.trim()) return null;
      const known = alias.get(v) || refs.get(v);
      if (known) return known.store === store ? get(store, known.id) : null;
      const found = all(store).filter((r) => nameKey(r.name || r.title) === nameKey(v));
      if (found.length > 1) fail(`có ${found.length} mục cùng tên “${v}”, cần dùng id`);
      return found[0] || null;
    },
  };

  /** Tìm địa điểm theo tên; cùng tên khác tỉnh là hai nơi khác nhau (大日寺, 長谷寺…). */
  const findPlace = (spec) => {
    const same = all('places').filter((p) => nameKey(p.name) === nameKey(spec.name) || (p.alias && nameKey(p.alias) === nameKey(spec.name)));
    const fit = spec.pref ? same.filter((p) => !p.pref || p.pref === spec.pref) : same;
    if (fit.length > 1) {
      const exact = fit.filter((p) => spec.pref && p.pref === spec.pref);
      if (exact.length === 1) return exact[0];
      fail(`có ${fit.length} nơi tên “${spec.name}” trong sổ, cần dùng id`);
    }
    return fit[0] || null;
  };

  const readFields = (type, data, defs) => {
    const out = {};
    for (const [key, value] of Object.entries(data)) {
      const def = defs[key];
      if (!def) fail(`không có trường “${key}”`);
      if (def.place || !def.parse) continue;
      if (value === undefined) continue;
      try {
        out[key] = value === null || value === '' ? def.empty : def.parse(value, ctx);
      } catch (err) {
        throw err instanceof ActionError ? new ActionError(`${key}: ${err.message}`) : err;
      }
    }
    return out;
  };

  const newPlace = (data) => {
    const rec = put('places', { id: uid(), category: 'other', pref: null, city: '', reading: '', alias: '', lat: null, lng: null, wish: false, rating: null, tags: [], notes: '', ...data, goshuin: { ...(data.goshuin || {}) } });
    plan.newPlaces.push(rec.id);
    plan.lines.push({ verb: 'Thêm', label: `địa điểm: ${rec.name}`, href: `#/places/${rec.id}` });
    return rec;
  };

  /** Trường place của các loại khác → {placeId, placeName}. */
  const linkPlace = (value, mode, { wish = false } = {}) => {
    if (value === null || value === '') return { placeId: null, placeName: '' };
    if (typeof value === 'string') {
      const known = alias.get(value) || refs.get(value);
      if (known) {
        const p = known.store === 'places' && get('places', known.id);
        return p ? { placeId: p.id, placeName: '' } : fail(`place: “${value}” không phải là địa điểm còn trong sổ`);
      }
    }
    const raw = typeof value === 'string' ? { name: value } : value && typeof value === 'object' ? value : fail('place: không hợp lệ');
    if (raw.id) return linkPlace(String(raw.id), mode);
    const spec = readFields('place', Object.fromEntries(['name', 'reading', 'category', 'pref', 'city'].filter((k) => !isEmpty(raw[k])).map((k) => [k, raw[k]])), PLACE_FIELDS);
    if (!spec.name) fail('place: thiếu tên');
    spec.name = jaName(spec.name);
    const p = findPlace(spec);
    if (p) return { placeId: p.id, placeName: '' };
    if (mode !== 'create') return { placeId: null, placeName: spec.name };
    if (!spec.category) spec.category = FAITH_SHRINE.test(spec.name) ? 'shrine' : /[寺院]$/.test(spec.name) ? 'temple' : 'other';
    return { placeId: newPlace({ ...spec, wish }).id, placeName: '' };
  };

  /** Ghi lượt ghé nếu ngày đó chưa có; bỏ dấu "muốn đi" giống như khi ghi bằng tay. */
  const ensureVisit = (placeId, date, more = {}) => {
    const place = get('places', placeId);
    if (place?.wish) put('places', { ...place, wish: false });
    const old = all('visits').find((v) => v.placeId === placeId && v.date === date);
    if (old) return [old, false];
    const rec = put('visits', { id: uid(), placeId, date, photoIds: [], ...more });
    plan.lines.push({ verb: 'Thêm', label: `lượt ghé: ${place?.name || ''}, ${fmtDate(date)}`, href: `#/places/${placeId}` });
    return [rec, true];
  };

  const photoMarks = (list) => [...new Set(list)].map((n) => `@photo:${n}`);
  /** Thiếu ngày mà có ảnh: lấy ngày chụp trong ảnh và báo để người dùng kiểm tra. */
  const photoDate = (list) => list.map((n) => ctx.photos.get(n)?.date).find((d) => isYmd(d) && d <= today) || null;

  // ----- Loại đặc biệt -----

  const custom = {
    setting(op, a, data) {
      if (op !== 'update') fail('cài đặt chỉ sửa được, không thêm hay xoá');
      const f = readFields('setting', data, TYPES.setting.fields);
      const done = [];
      if (f.theme) { plan.meta.theme = f.theme; done.push('giao diện'); }
      if ('monthBudget' in f || 'yearBudget' in f) {
        const cur = plan.meta.budget || db.meta?.budget || {};
        plan.meta.budget = { month: ('monthBudget' in f ? f.monthBudget : cur.month) || 0, year: ('yearBudget' in f ? f.yearBudget : cur.year) || 0 };
        done.push('ngân sách');
      }
      if (!done.length) fail('không có gì để đổi');
      return { verb: 'Đổi', label: `cài đặt: ${done.join(', ')}`, href: 'budget' in plan.meta ? '#/summary' : '#/settings' };
    },
    dayplan(op, a, data) {
      const { optimize, ...f } = readFields('dayplan', { ...data, stops: undefined }, TYPES.dayplan.fields);
      if (!Array.isArray(data.stops) || !data.stops.length) fail('thiếu stops');
      const stops = [...new Set(data.stops.slice(0, 30).map((s) => linkPlace(s, 'name').placeId || fail(`chưa có địa điểm “${s?.name || s}” trong sổ, hãy thêm trước`)))];
      const old = plan.meta.planner || db.meta?.planner || {};
      plan.meta.planner = { ...old, ...f, stops: stops.map((id) => ({ key: `p:${id}` })) };
      // Tính đường đi cần toạ độ, nên giao diện sắp lại sau khi các nơi đã có vị trí.
      if (optimize) plan.optimize = true;
      return { verb: 'Xếp', label: `thứ tự đi ${stops.length} điểm`, href: '#/planner' };
    },
    pass(op, a, data) {
      if (op !== 'update') fail('vé tháng chỉ sửa được bằng update');
      const f = readFields('pass', data, TYPES.pass.fields);
      const old = plan.meta.teiki || db.meta?.teiki || {};
      const next = { ...old, ...f };
      if (!next.from || !next.to) fail('cần from và to');
      // Đổi hai đầu hoặc đường đi mà không gửi kèm danh sách ga thì danh sách cũ không còn đúng.
      if (!f.stations && ['from', 'to', 'via'].some((k) => k in f && f[k] !== old[k])) next.stations = [next.from, next.to];
      plan.meta.teiki = next;
      return { verb: 'Đặt', label: `vé tháng ${next.from} đến ${next.to}`, href: '#/rail' };
    },
    merge(op, a, data) {
      const id = (v) => (typeof v === 'string' ? ctx.resolve(v, 'places')?.id : null) || fail(`không tìm thấy địa điểm “${v ?? ''}”`);
      const keep = id(data.keep);
      const drop = id(data.drop);
      if (keep === drop) fail('keep và drop là cùng một nơi');
      if (![keep, drop].every((x) => db.places.some((p) => p.id === x))) fail('chỉ gộp được các nơi đã lưu từ trước');
      const name = get('places', drop).name;
      const into = get('places', keep).name;
      const now = Object.fromEntries(['places', 'visits', 'items', 'foods', 'fortunes', 'charms', 'reminders', 'events', 'progress', 'trips', 'plans'].map((k) => [k, all(k)]));
      const res = mergePlaces(now, keep, drop);
      for (const [store, rec] of res.puts) put(store, rec);
      const planner = plan.meta.planner || db.meta?.planner;
      if (planner?.stops?.some((x) => x.key === `p:${drop}`)) plan.meta.planner = { ...planner, stops: moveStops(planner.stops, keep, drop) };
      for (const [store, rid] of res.dels) plan.dels.push({ store, id: rid, label: `${name} (đã gộp vào ${into})`, silent: store !== 'places' });
      for (const [store, rid] of res.dels) gone.add(`${store}:${rid}`);
      return { verb: 'Gộp', label: `${name} vào ${into}`, href: `#/places/${keep}` };
    },
  };

  // ----- Hoàn thiện từng loại trước khi lưu -----

  const finish = {
    place(rec, f, { isNew, extra }) {
      const g = { ...(rec.goshuin || {}) };
      for (const [k, gk] of Object.entries(G_KEYS)) if (k in f) { g[gk] = f[k]; delete rec[k]; }
      rec.goshuin = g;
      if (isNew && !rec.wish && !extra.visitDate) fail('thiếu visitDate: nơi đã đến cần có ngày đến (hỏi người dùng), nơi chưa đi thì đặt wish: true');
    },
    item(rec, f) {
      if (rec.kind !== 'goshuin') Object.assign(rec, { written: '', limitedType: '', bookId: null, page: null, spread: false });
      rec.limited = !!rec.limitedType;
    },
    trip(rec) {
      if (!rec.endDate) rec.endDate = rec.startDate;
      if (rec.endDate < rec.startDate) fail('endDate phải sau startDate');
      rec.members = (rec.members || []).filter((m) => m !== ME);
    },
    expense(rec) {
      const t = get('trips', rec.tripId);
      if (!rec.date) rec.date = t.startDate;
      rec.split = rec.split || [];
      const who = [ME, ...(t.members || [])];
      for (const m of [rec.paidBy || ME, ...rec.split]) if (!who.includes(m)) fail(`“${m}” không có trong danh sách đi cùng của chuyến (${who.join(', ')})`);
      rec.paidBy = rec.paidBy || ME;
      if (rec.split.length >= who.length) rec.split = [];
    },
    food(rec) {
      if (rec.wish) Object.assign(rec, { date: '', best: false });
      else if (!rec.date) rec.date = today;
      if (!rec.pref) rec.pref = get('places', rec.placeId)?.pref || null;
    },
    station(rec) {
      const dup = all('stations').find((x) => x.id !== rec.id && railKey(x.name) === railKey(rec.name));
      if (dup) fail(`ga ${dup.name} đã có trong danh sách`);
      if (rec.home) for (const x of all('stations')) if (x.home && x.id !== rec.id) put('stations', { ...x, home: false });
    },
    schedule(rec, f, { trip }) {
      if (!rec.title) rec.title = get('places', rec.placeId)?.name || fail('cần title hoặc place');
      if (!rec.date) rec.date = trip.startDate;
      if (rec.date < trip.startDate || rec.date > (trip.endDate || trip.startDate)) fail(`date phải nằm trong chuyến (${trip.startDate} đến ${trip.endDate || trip.startDate})`);
      if (rec.start && rec.end && rec.end < rec.start) fail('end phải sau start');
    },
  };

  // ----- Thêm, sửa, xoá chung -----

  const locate = (T, type, id) => {
    const known = alias.get(id) || refs.get(id);
    const store = T.nested || T.store;
    if (known) {
      if (known.store !== store) fail(`id “${id}” không phải là ${T.vi}`);
      if (T.nested) {
        for (const t of all('trips')) {
          const rec = (t[T.nested] || []).find((r) => r.id === known.id);
          if (rec) return [rec, t];
        }
      } else if (get(store, known.id)) return [get(store, known.id), null];
    }
    return fail(`không tìm thấy ${T.vi} “${id ?? ''}”, hãy dùng find để lấy id`);
  };

  const remove = (T, type, id) => {
    const [rec, trip] = locate(T, type, id);
    const label = `${T.vi}: ${T.title(rec, ctx)}`;
    if (T.nested) {
      put('trips', { ...trip, [T.nested]: trip[T.nested].filter((r) => r.id !== rec.id) });
      plan.dels.push({ store: null, id: rec.id, label });
      return;
    }
    if ((db[T.store] || []).every((r) => r.id !== rec.id)) fail('không xoá được mục vừa thêm trong cùng lượt');
    let more = '';
    if (type === 'place') {
      const visits = all('visits').filter((v) => v.placeId === rec.id);
      for (const v of visits) { draft.delete(`visits:${v.id}`); gone.add(`visits:${v.id}`); }
      if (visits.length) more = ` (cùng ${visits.length} lượt ghé)`;
    } else if (type === 'trip') {
      const spent = all('expenses').filter((e) => e.tripId === rec.id);
      for (const e of spent) { draft.delete(`expenses:${e.id}`); gone.add(`expenses:${e.id}`); }
      if (spent.length) more = ` (cùng ${spent.length} khoản chi)`;
    }
    draft.delete(`${T.store}:${rec.id}`);
    gone.add(`${T.store}:${rec.id}`);
    plan.dels.push({ store: T.store, id: rec.id, label: label + more });
  };

  const upsert = (T, type, a, data) => {
    const isNew = a.op === 'add';
    const defs = { ...T.fields, ...(T.extra || {}) };
    const f = readFields(type, data, defs);
    const extra = {};
    for (const k of Object.keys(T.extra || {})) if (k in f) { extra[k] = f[k]; delete f[k]; }
    let old = null;
    let trip = null;
    if (!isNew) [old, trip] = locate(T, type, a.id);

    // Địa điểm trùng tên: không tạo trùng, chỉ bổ sung ô còn trống và lượt ghé.
    if (type === 'place' && isNew && f.name) {
      const dup = findPlace(f);
      if (dup) {
        const fill = Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'wish' && !G_KEYS[k] && isEmpty(dup[k])));
        const changed = Object.values(fill).some((v) => !isEmpty(v));
        if (changed) put('places', { ...dup, ...fill });
        if (extra.visitDate) ensureVisit(dup.id, extra.visitDate);
        if (a.as) alias.set(String(a.as), { store: 'places', id: dup.id });
        plan.warnings.push(`${dup.name} đã có trong sổ nên không tạo thêm${changed ? ', chỉ bổ sung ô còn trống' : ''}.`);
        return null;
      }
    }

    const marks = f.photos || [];
    delete f.photos;
    if (isNew && marks.length && T.required.includes('date') && !f.date) {
      f.date = photoDate(marks) || fail('thiếu date: ảnh không có ngày chụp, hãy hỏi người dùng');
      plan.warnings.push(`Không đọc được ngày trên ảnh ${marks.join(', ')}, tạm ghi ngày chụp ${fmtDate(f.date)}.`);
    }
    for (const k of T.required) {
      const v = k === 'place' ? data.place : f[k];
      if (isNew ? isEmpty(v) : k in data && isEmpty(v)) fail(`thiếu ${k}`);
    }

    const id = old?.id || uid();
    const rec = { ...(isNew ? T.defaults : old), id };
    const { trip: tripId, ...plain } = f;
    Object.assign(rec, plain);
    if (T.nested) {
      if (isNew) trip = get('trips', tripId);
      else if (tripId && tripId !== trip.id) fail('không chuyển mục này sang chuyến khác được, hãy xoá rồi thêm lại');
    } else if ('trip' in f) rec.tripId = tripId;

    if (T.place && 'place' in data) {
      const link = linkPlace(data.place, T.place);
      if (T.place === 'none') {
        rec.placeId = link.placeId;
        if (!link.placeId && link.placeName) {
          if (type === 'schedule') rec.title = rec.title || link.placeName;
          else rec.notes = [rec.notes, `Ở ${link.placeName}`].filter(Boolean).join('. ');
        }
      } else Object.assign(rec, { placeId: link.placeId, [T.placeText || 'placeName']: link.placeName });
    }

    if (type === 'visit' && isNew) {
      const dup = all('visits').find((v) => v.placeId === rec.placeId && v.date === rec.date);
      if (dup) {
        if (Object.keys(plain).length <= 1 && !marks.length && !('trip' in f)) {
          plan.warnings.push(`Lượt ghé ${ctx.placeName(rec)} ngày ${fmtDate(rec.date)} đã có nên bỏ qua.`);
          return null;
        }
        const merged = put('visits', { ...dup, ...plain, ...('trip' in f ? { tripId } : {}), notes: [dup.notes, plain.notes].filter(Boolean).join('\n'), photoIds: [...(dup.photoIds || []), ...photoMarks(marks)] });
        return { verb: 'Bổ sung', label: `lượt ghé: ${T.title(merged, ctx)}`, href: T.href(merged) };
      }
      const place = get('places', rec.placeId);
      if (place.wish) put('places', { ...place, wish: false });
    }
    if (type === 'item' && isNew) {
      const dup = (db.items || []).find((it) => !gone.has(`items:${it.id}`) && it.kind === rec.kind && it.placeId === rec.placeId && it.date === rec.date && nameKey(it.title) === nameKey(rec.title));
      if (dup) {
        plan.warnings.push(`${T.title(rec, ctx)} đã có trong bộ sưu tập nên bỏ qua.`);
        return null;
      }
    }
    if (marks.length) rec.photoIds = [...(rec.photoIds || []), ...photoMarks(marks)];

    finish[type]?.(rec, f, { isNew, extra, trip });
    if (T.nested) {
      const rows = trip[T.nested] || [];
      put('trips', { ...get('trips', trip.id), [T.nested]: isNew ? [...rows, rec] : rows.map((r) => (r.id === id ? rec : r)) });
    } else put(T.store, rec);
    if (a.as) alias.set(String(a.as), { store: T.nested || T.store, id });

    if (type === 'place' && isNew) plan.newPlaces.push(id);
    const line = { verb: isNew ? 'Thêm' : 'Sửa', label: `${T.vi}: ${T.title(rec, ctx)}`, href: T.href(rec, trip) };
    if (type === 'place' && extra.visitDate) {
      plan.lines.push(line);
      ensureVisit(id, extra.visitDate);
      return null;
    }
    if (type === 'item' && isNew) ensureVisit(rec.placeId, rec.date);
    return line;
  };

  const listed = Array.isArray(actions) ? actions : [];
  if (listed.length > MAX_ACTIONS) plan.errors.push(`Mỗi lượt chỉ làm tối đa ${MAX_ACTIONS} thao tác; ${listed.length - MAX_ACTIONS} thao tác cuối chưa làm.`);
  listed.slice(0, MAX_ACTIONS).forEach((a, i) => {
    // Hành động hỏng giữa chừng không được để lại dấu vết trong kế hoạch.
    const backup = { draft: new Map(draft), gone: new Set(gone), alias: new Map(alias), lines: plan.lines.length, dels: plan.dels.length, warnings: plan.warnings.length, newPlaces: plan.newPlaces.length, meta: { ...plan.meta } };
    try {
      const T = Object.hasOwn(TYPES, a?.type) ? TYPES[a.type] : fail(`không có loại “${a?.type}”`);
      if (!['add', 'update', 'delete'].includes(a.op)) fail(`không có thao tác “${a.op}”`);
      const data = a.data && typeof a.data === 'object' && !Array.isArray(a.data) ? a.data : {};
      let line = null;
      if (T.custom) line = custom[a.type](a.op, a, data);
      else if (a.op === 'delete') remove(T, a.type, a.id);
      else line = upsert(T, a.type, a, data);
      if (line) plan.lines.push(line);
    } catch (err) {
      if (!(err instanceof ActionError)) throw err;
      ({ draft, gone, alias } = backup);
      plan.lines.length = backup.lines;
      plan.dels.length = backup.dels;
      plan.warnings.length = backup.warnings;
      plan.newPlaces.length = backup.newPlaces;
      plan.meta = backup.meta;
      const who = [a?.data?.name, a?.data?.title, a?.data?.place?.name, typeof a?.data?.place === 'string' ? a.data.place : '', a?.data?.photos?.length ? `ảnh ${[].concat(a.data.photos).join(', ')}` : ''].filter((x) => typeof x === 'string' && x)[0];
      plan.errors.push(`${i + 1}. ${TYPES[a?.type]?.vi || a?.type || 'thao tác'}${who ? ` (${who})` : ''}: ${err.message}`);
    }
  });

  // Sửa trùng nhiều lần cùng một mục chỉ cần báo một dòng.
  const seen = new Set();
  plan.lines = plan.lines.filter((l) => {
    const k = `${l.verb}|${l.label}`;
    return seen.has(k) ? false : seen.add(k);
  });
  plan.puts = [...draft.values()];
  return plan;
}

// ---------- Mô tả cho AI ----------

/** Bảng loại dữ liệu và trường, sinh từ TYPES để lời nhắc không bao giờ lệch với bước kiểm tra. */
export function describeTypes() {
  return Object.entries(TYPES).map(([id, T]) => {
    const fields = Object.entries({ ...T.fields, ...(T.extra || {}) }).map(([k, d]) => `${k}${T.required.includes(k) ? '*' : ''}: ${d.doc}`).join('; ');
    return `- ${id} (${T.vi})${T.note ? ` [${T.note}]` : ''}: ${fields}`;
  }).join('\n');
}

/** Danh sách ngắn các bản ghi gần đây của những loại không có sẵn trong bản tóm tắt chung. */
export function recentRecords(db, refs, { perType = 12, now = '' } = {}) {
  const out = {};
  for (const type of ['item', 'schedule', 'expense', 'food', 'diary']) {
    const rows = [...recordsOf(type, db)].filter(([, t]) => !t || !now || (t.endDate || t.startDate) >= addDays(now, -7));
    if (!rows.length) continue;
    const T = TYPES[type];
    const ctx = { placeName: (r) => db.places.find((p) => p.id === r.placeId)?.name || r.placeName || '', kindName: (id) => (KINDS.find((k) => k.id === id) || (db.kinds || []).find((k) => k.id === id))?.name || '' };
    out[type] = rows.slice(-perType).map(([r, t]) => `${refs.of(T.nested || T.store, r.id)}: ${T.title(r, ctx)}${t ? ` [${refs.of('trips', t.id)}]` : ''}`.slice(0, 110));
    if (rows.length > perType) out[type].push(`… còn ${rows.length - perType} mục, dùng find`);
  }
  return out;
}
