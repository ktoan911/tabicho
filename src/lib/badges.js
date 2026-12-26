// Huy hiệu: tính từ dữ liệu hiện có, không lưu trạng thái riêng.
// Mỗi huy hiệu trả về { value, target } và ngày đạt được (nếu xác định được).

import { buildIndex, visitedPrefs, byPrefecture } from './stats.js';
import { routeProgress } from './routes.js';
import { monthOf, monthDay, seasonOf } from './dates.js';
import { PREFS, REGIONS } from '../data/prefectures.js';
import { BUILTIN_ROUTES } from '../data/routes.js';
import { bookUsage } from './collection.js';

const sorted = (dates) => dates.filter(Boolean).sort();
/** Ngày của sự kiện thứ n (đã sắp theo thời gian) — chính là ngày đạt mốc n. */
const nth = (dates, n) => (dates.length >= n ? dates[n - 1] : null);

function context(db, routes) {
  const idx = buildIndex(db);
  const firstVisits = sorted(db.places.map((p) => idx.firstVisit(p.id)));
  const goshuin = db.items.filter((it) => it.kind === 'goshuin');
  const goshuinDates = sorted(goshuin.map((g) => g.date));
  const prefFirst = sorted([...byPrefecture(db).values()].map((r) => r.first));
  const catFirst = (cat) => sorted(db.places.filter((p) => p.category === cat).map((p) => idx.firstVisit(p.id)));
  return { db, idx, routes, firstVisits, goshuin, goshuinDates, prefFirst, catFirst };
}

const count = (target, name, desc, glyph, dates) => ({
  name, desc, glyph,
  compute: (c) => {
    const d = dates(c);
    return { value: d.length, target, earnedAt: nth(d, target) };
  },
});

const DEFS = [
  // --- Địa điểm ---
  { id: 'place-1', group: 'Địa điểm', ...count(1, 'Bước chân đầu tiên', 'Ghi lại địa điểm đầu tiên đã đến.', '初', (c) => c.firstVisits) },
  { id: 'place-10', group: 'Địa điểm', ...count(10, '10 địa điểm', 'Đã đến 10 địa điểm.', '十', (c) => c.firstVisits) },
  { id: 'place-50', group: 'Địa điểm', ...count(50, '50 địa điểm', 'Đã đến 50 địa điểm.', '旅', (c) => c.firstVisits) },
  { id: 'place-100', group: 'Địa điểm', ...count(100, '100 địa điểm', 'Đã đến 100 địa điểm.', '百', (c) => c.firstVisits) },
  { id: 'place-300', group: 'Địa điểm', ...count(300, '300 địa điểm', 'Đã đến 300 địa điểm.', '達', (c) => c.firstVisits) },
  { id: 'castle-10', group: 'Địa điểm', ...count(10, 'Người mê lâu đài', 'Đã đến 10 lâu đài hoặc di tích.', '城', (c) => c.catFirst('castle')) },
  { id: 'onsen-10', group: 'Địa điểm', ...count(10, 'Mười suối nước nóng', 'Đã ngâm mình ở 10 onsen.', '湯', (c) => c.catFirst('onsen')) },
  {
    id: 'revisit-3', group: 'Địa điểm', name: 'Khách quen', desc: 'Ghé cùng một nơi từ 3 lần trở lên.', glyph: '再',
    compute: (c) => {
      let best = 0;
      let at = null;
      for (const list of c.idx.visitsByPlace.values()) {
        if (list.length > best) best = list.length;
        if (list.length >= 3 && (!at || list[2].date < at)) at = list[2].date;
      }
      return { value: Math.min(best, 3), target: 3, earnedAt: at };
    },
  },
  {
    id: 'four-seasons', group: 'Địa điểm', name: 'Bốn mùa một chốn', desc: 'Ghé cùng một nơi vào đủ xuân, hạ, thu, đông.', glyph: '季',
    compute: (c) => {
      let best = 0;
      for (const list of c.idx.visitsByPlace.values()) best = Math.max(best, new Set(list.map((v) => seasonOf(v.date))).size);
      return { value: best, target: 4 };
    },
  },

  // --- Tỉnh thành ---
  { id: 'pref-5', group: 'Tỉnh thành', ...count(5, '5 tỉnh', 'Đã đến 5 tỉnh.', '五', (c) => c.prefFirst) },
  { id: 'pref-10', group: 'Tỉnh thành', ...count(10, '10 tỉnh', 'Đã đến 10 tỉnh.', '県', (c) => c.prefFirst) },
  { id: 'pref-20', group: 'Tỉnh thành', ...count(20, '20 tỉnh', 'Đã đến 20 tỉnh.', '廿', (c) => c.prefFirst) },
  { id: 'pref-30', group: 'Tỉnh thành', ...count(30, '30 tỉnh', 'Đã đến 30 tỉnh.', '卅', (c) => c.prefFirst) },
  {
    id: 'pref-47', group: 'Tỉnh thành', name: 'Trọn 47 tỉnh', desc: 'Đặt chân tới cả 47 tỉnh của Nhật Bản.', glyph: '全',
    compute: (c) => ({ value: visitedPrefs(c.db).size, target: PREFS.length }),
  },
  {
    id: 'regions-8', group: 'Tỉnh thành', name: 'Tám vùng', desc: 'Đến ít nhất một tỉnh ở cả 8 vùng, từ Hokkaido tới Kyushu.', glyph: '八',
    compute: (c) => {
      const done = visitedPrefs(c.db);
      const regions = new Set(PREFS.filter((p) => done.has(p.code)).map((p) => p.region));
      return { value: regions.size, target: REGIONS.length };
    },
  },

  // --- Goshuin ---
  { id: 'goshuin-1', group: 'Goshuin', ...count(1, 'Goshuin đầu tiên', 'Nhận goshuin đầu tiên.', '印', (c) => c.goshuinDates) },
  { id: 'goshuin-10', group: 'Goshuin', ...count(10, '10 goshuin', 'Sưu tầm được 10 goshuin.', '朱', (c) => c.goshuinDates) },
  { id: 'goshuin-50', group: 'Goshuin', ...count(50, '50 goshuin', 'Sưu tầm được 50 goshuin.', '帳', (c) => c.goshuinDates) },
  { id: 'goshuin-100', group: 'Goshuin', ...count(100, '100 goshuin', 'Sưu tầm được 100 goshuin.', '百', (c) => c.goshuinDates) },
  { id: 'goshuin-300', group: 'Goshuin', ...count(300, '300 goshuin', 'Sưu tầm được 300 goshuin.', '極', (c) => c.goshuinDates) },
  { id: 'limited-5', group: 'Goshuin', ...count(5, 'Săn bản giới hạn', 'Nhận 5 goshuin giới hạn.', '限', (c) => sorted(c.goshuin.filter((g) => g.limited).map((g) => g.date))) },
  { id: 'kirie-1', group: 'Goshuin', ...count(1, 'Kirie', 'Nhận một goshuin cắt giấy (切り絵).', '切', (c) => sorted(c.goshuin.filter((g) => g.limited && g.limitedType === 'kirie').map((g) => g.date))) },
  {
    id: 'hatsumode', group: 'Goshuin', ...count(1, 'Hatsumōde', 'Nhận goshuin trong 7 ngày đầu năm.', '正',
      (c) => sorted(c.goshuin.filter((g) => g.date && monthDay(g.date) <= '01-07').map((g) => g.date))),
  },
  {
    id: 'day-5', group: 'Goshuin', name: 'Một ngày năm dấu', desc: 'Nhận 5 goshuin trong cùng một ngày.', glyph: '巡',
    compute: (c) => {
      const perDay = new Map();
      for (const g of c.goshuin) if (g.date) perDay.set(g.date, (perDay.get(g.date) || 0) + 1);
      const best = Math.max(0, ...perDay.values());
      const days = sorted([...perDay.entries()].filter(([, n]) => n >= 5).map(([d]) => d));
      return { value: Math.min(best, 5), target: 5, earnedAt: days[0] || null };
    },
  },
  {
    id: 'months-12', group: 'Goshuin', name: 'Mười hai tháng', desc: 'Có goshuin nhận vào đủ 12 tháng trong năm.', glyph: '暦',
    compute: (c) => ({ value: new Set(c.goshuin.filter((g) => g.date).map((g) => monthOf(g.date))).size, target: 12 }),
  },
  {
    id: 'both-10', group: 'Goshuin', name: 'Thần Phật song hành', desc: 'Đến ít nhất 10 chùa và 10 đền.', glyph: '双',
    compute: (c) => {
      const t = c.catFirst('temple');
      const s = c.catFirst('shrine');
      const at = t.length >= 10 && s.length >= 10 ? [t[9], s[9]].sort()[1] : null;
      return { value: Math.min(t.length, 10) + Math.min(s.length, 10), target: 20, earnedAt: at };
    },
  },
  {
    id: 'book-1', group: 'Goshuin', name: 'Kín một cuốn sổ', desc: 'Dùng hết một cuốn goshuincho.', glyph: '満',
    compute: (c) => ({ value: Math.min(1, fullBooks(c.db)), target: 1 }),
  },
  {
    id: 'book-3', group: 'Goshuin', name: 'Ba cuốn sổ', desc: 'Dùng hết ba cuốn goshuincho.', glyph: '三',
    compute: (c) => ({ value: Math.min(3, fullBooks(c.db)), target: 3 }),
  },

  // --- Sưu tập & may rủi ---
  {
    id: 'kinds-3', group: 'Sưu tập', name: 'Nhà sưu tầm', desc: 'Có vật sưu tầm thuộc 3 loại khác nhau.', glyph: '集',
    compute: (c) => ({ value: Math.min(3, new Set(c.db.items.map((it) => it.kind)).size), target: 3 }),
  },
  { id: 'daikichi', group: 'Sưu tập', ...count(1, 'Đại cát', 'Rút được quẻ 大吉.', '吉', (c) => sorted((c.db.fortunes || []).filter((f) => f.result === 'daikichi').map((f) => f.date))) },
  { id: 'kyo', group: 'Sưu tập', ...count(1, 'Quẻ hung cũng là duyên', 'Rút phải quẻ 凶 hoặc 大凶. Buộc lại ở đền là xong.', '凶', (c) => sorted((c.db.fortunes || []).filter((f) => f.result === 'kyo' || f.result === 'daikyo').map((f) => f.date))) },
  { id: 'trip-5', group: 'Sưu tập', ...count(5, 'Năm chuyến đi', 'Ghi lại 5 chuyến đi.', '行', (c) => sorted((c.db.trips || []).map((t) => t.startDate))) },
];

function fullBooks(db) {
  return (db.books || []).filter((b) => b.finished || bookUsage(b, db.items).remaining <= 0).length;
}

/** Mỗi tuyến hành hương (dựng sẵn hoặc tự tạo) có một huy hiệu hoàn thành. */
function routeBadges(routes) {
  return routes.map((route) => ({
    id: `route-${route.id}`,
    group: 'Hành hương',
    name: `Hoàn thành ${route.name}`,
    desc: `Đi hết ${route.stations.length} điểm của tuyến ${route.ja || route.name}.`,
    glyph: '結',
    compute: (c) => {
      const pr = routeProgress(route, c.db.progress || []);
      return { value: pr.count, target: pr.total || 1, earnedAt: pr.complete ? pr.lastDate : null };
    },
  }));
}

/**
 * @param {object} db ảnh chụp dữ liệu
 * @param {object[]} routes mọi tuyến (allRoutes); mặc định là các tuyến dựng sẵn
 * @returns {Array<{id, group, name, desc, glyph, value, target, earned, earnedAt, pct}>}
 */
export function computeBadges(db, routes = BUILTIN_ROUTES) {
  const ctx = context(db, routes);
  return [...DEFS, ...routeBadges(routes)].map((def) => {
    const r = def.compute(ctx);
    const value = Math.max(0, r.value || 0);
    const earned = value >= r.target;
    return {
      id: def.id,
      group: def.group,
      name: def.name,
      desc: def.desc,
      glyph: def.glyph,
      value: Math.min(value, r.target),
      target: r.target,
      earned,
      earnedAt: earned ? r.earnedAt || null : null,
      pct: Math.round((Math.min(value, r.target) / r.target) * 100),
    };
  });
}
