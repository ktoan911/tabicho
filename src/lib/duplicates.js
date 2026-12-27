// Một nơi bị nhập thành hai mục: tìm các cặp nghi trùng và gộp lại.

import { distanceKm, hasPos } from './geo.js';

const key = (v) => String(v || '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s\-‐–—・.'’()（）]/g, '');
const names = (p) => [p.name, p.alias].map(key).filter(Boolean);

function reason(a, b) {
  if (a.pref && b.pref && a.pref !== b.pref) return '';
  const km = hasPos(a) && hasPos(b) ? distanceKm(a, b) : null;
  if (km != null && km > 2) return '';
  const na = names(a);
  const nb = names(b);
  if (na.some((x) => nb.includes(x))) return 'cùng tên';
  const ra = key(a.reading);
  if (ra && ra === key(b.reading) && ((a.pref && a.pref === b.pref) || km != null)) return 'cùng cách đọc';
  // Cùng chỗ và tên này nằm trong tên kia, vd. 清水寺 và 音羽山 清水寺.
  if (km != null && km <= 0.15 && a.category === b.category && na.some((x) => nb.some((y) => Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x))))) return 'cùng vị trí, tên gần giống';
  return '';
}

/** Các cặp có vẻ là một nơi nhập hai lần. `ignored`: các cặp người dùng đã bảo là khác nhau. */
export function duplicatePairs(places, ignored = []) {
  const skip = new Set(ignored);
  const out = [];
  for (let i = 0; i < places.length; i++) {
    for (let j = i + 1; j < places.length; j++) {
      const why = reason(places[i], places[j]);
      if (why && !skip.has(pairKey(places[i].id, places[j].id))) out.push({ a: places[i], b: places[j], why });
    }
  }
  return out;
}

export const pairKey = (a, b) => [a, b].sort().join('|');

const blank = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some((x) => !blank(x)));

/**
 * Gộp `drop` vào `keep`: chuyển mọi liên kết sang keep, bổ sung ô còn trống, gộp lượt ghé cùng ngày.
 * Chỉ tính toán; nơi gọi ghi `puts` trước rồi mới xoá `dels`.
 * @returns {{puts: Array<[string, object]>, dels: Array<[string, string]>, moved: number}}
 */
export function mergePlaces(db, keepId, dropId) {
  const keep = db.places.find((p) => p.id === keepId);
  const drop = db.places.find((p) => p.id === dropId);
  if (!keep || !drop || keep === drop) return { puts: [], dels: [], moved: 0 };
  const puts = [];
  const dels = [];
  const merged = { ...keep };
  for (const [k, v] of Object.entries(drop)) if (!['id', 'createdAt', 'updatedAt', 'wish', 'demo', 'notes', 'tags', 'lat', 'lng'].includes(k) && blank(merged[k]) && !blank(v)) merged[k] = v;
  if (!hasPos(keep) && hasPos(drop)) Object.assign(merged, { lat: drop.lat, lng: drop.lng });
  merged.notes = [...new Set([keep.notes, drop.notes].filter(Boolean))].join('\n');
  merged.tags = [...new Set([...(keep.tags || []), ...(drop.tags || [])])];
  if (!merged.alias && key(drop.name) !== key(keep.name)) merged.alias = drop.name;
  const visits = db.visits.filter((v) => v.placeId === keepId);
  if (visits.length || db.visits.some((v) => v.placeId === dropId)) merged.wish = !!(keep.wish && drop.wish);
  puts.push(['places', merged]);

  let moved = 0;
  const mine = new Map(visits.map((v) => [v.date, v]));
  for (const v of db.visits.filter((x) => x.placeId === dropId)) {
    moved++;
    const same = mine.get(v.date);
    if (!same) {
      const next = { ...v, placeId: keepId };
      mine.set(v.date, next);
      puts.push(['visits', next]);
      continue;
    }
    const joined = { ...v, ...Object.fromEntries(Object.entries(same).filter(([, x]) => !blank(x))), id: same.id, placeId: keepId, notes: [...new Set([same.notes, v.notes].filter(Boolean))].join('\n'), photoIds: [...new Set([...(same.photoIds || []), ...(v.photoIds || [])])] };
    mine.set(v.date, joined);
    puts.push(['visits', joined]);
    // Bỏ danh sách ảnh trước khi xoá để ảnh (nay thuộc lượt ghé được giữ) không bị xoá theo.
    puts.push(['visits', { ...v, photoIds: [] }]);
    dels.push(['visits', v.id]);
  }
  for (const s of ['items', 'foods', 'fortunes', 'charms', 'reminders', 'events', 'progress']) {
    for (const r of db[s] || []) if (r.placeId === dropId) { puts.push([s, { ...r, placeId: keepId }]); moved++; }
  }
  for (const t of db.trips || []) {
    if ((t.timeline || []).some((e) => e.placeId === dropId)) puts.push(['trips', { ...t, timeline: t.timeline.map((e) => (e.placeId === dropId ? { ...e, placeId: keepId } : e)) }]);
  }
  for (const p of db.plans || []) if ((p.stops || []).some((x) => x.key === `p:${dropId}`)) puts.push(['plans', { ...p, stops: moveStops(p.stops, keepId, dropId) }]);
  dels.push(['places', dropId]);
  // Một lượt ghé có thể được ghi hai lần ở trên: chỉ giữ bản cuối.
  return { puts: [...new Map(puts.map(([s, r]) => [`${s}:${r.id}`, [s, r]])).values()], dels, moved };
}

export function moveStops(stops, keepId, dropId) {
  const seen = new Set();
  return (stops || []).map((x) => (x.key === `p:${dropId}` ? { ...x, key: `p:${keepId}` } : x)).filter((x) => !seen.has(x.key) && seen.add(x.key));
}
