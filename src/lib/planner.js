// Xếp lộ trình một ngày: chọn thứ tự ghé các điểm sao cho không trễ giờ nhận goshuin
// và tổng thời gian ngắn nhất. Thời gian di chuyển là ƯỚC TÍNH từ khoảng cách đường chim bay.

import { distanceKm, hasPos } from './geo.js';
import { TRAVEL_MODES } from '../models.js';

/** Đường thực tế dài hơn đường chim bay khoảng 30%. */
export const DETOUR = 1.3;

export function modeOf(mode) {
  if (mode && typeof mode === 'object') return mode;
  return TRAVEL_MODES.find((m) => m.id === mode) || TRAVEL_MODES[0];
}

/** Số phút di chuyển ước tính giữa hai điểm. */
export function travelMinutes(a, b, mode) {
  const m = modeOf(mode);
  const km = distanceKm(a, b) * DETOUR;
  if (km < 0.03) return 0;
  return (km / m.kmh) * 60 + (m.overheadMin || 0);
}

/**
 * Tính lịch cho một thứ tự cho trước.
 * @param {Array<{id:string, lat:number, lng:number, stay?:number, open?:number|null, close?:number|null}>} order
 *   open/close: giờ nhận goshuin tính bằng phút từ nửa đêm. Đến sau `close` thì bị coi là trễ.
 * @param {{start?: {lat:number,lng:number}|null, startMin?: number, mode?: string, returnToStart?: boolean}} opts
 */
export function schedule(order, opts = {}) {
  const { start = null, startMin = 9 * 60, mode = 'walk', returnToStart = false } = opts;
  let t = startMin;
  let pos = hasPos(start) ? start : null;
  let travelMin = 0;
  let waitMin = 0;
  let lateCount = 0;
  let lateMin = 0;
  const rows = [];
  for (const stop of order) {
    const travel = pos ? travelMinutes(pos, stop, mode) : 0;
    const arrive = t + travel;
    const wait = stop.open != null && arrive < stop.open ? stop.open - arrive : 0;
    const begin = arrive + wait;
    const late = stop.close != null && begin > stop.close;
    const lateBy = late ? begin - stop.close : 0;
    const stay = stop.stay ?? 30;
    const depart = begin + stay;
    rows.push({ stop, travel, arrive, wait, begin, late, lateBy, depart });
    travelMin += travel;
    waitMin += wait;
    if (late) {
      lateCount++;
      lateMin += lateBy;
    }
    t = depart;
    pos = stop;
  }
  let back = 0;
  if (returnToStart && hasPos(start) && pos) {
    back = travelMinutes(pos, start, mode);
    travelMin += back;
    t += back;
  }
  return { rows, back, endMin: t, totalMin: t - startMin, travelMin, waitMin, lateCount, lateMin };
}

/** Ưu tiên: ít điểm trễ nhất → trễ ít phút nhất → tổng thời gian ngắn nhất. */
function cost(plan) {
  return plan.lateCount * 1e7 + plan.lateMin * 1e3 + plan.totalMin;
}

function permute(items, visit) {
  const a = items.slice();
  const c = new Array(a.length).fill(0);
  visit(a);
  let i = 0;
  while (i < a.length) {
    if (c[i] < i) {
      const k = i % 2 === 0 ? 0 : c[i];
      [a[k], a[i]] = [a[i], a[k]];
      visit(a);
      c[i]++;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }
}

function localSearch(order, opts) {
  let best = order.slice();
  let bestCost = cost(schedule(best, opts));
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    // 2-opt: đảo ngược một đoạn
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const cand = best.slice(0, i).concat(best.slice(i, j + 1).reverse(), best.slice(j + 1));
        const c = cost(schedule(cand, opts));
        if (c < bestCost - 1e-9) {
          best = cand;
          bestCost = c;
          improved = true;
        }
      }
    }
    // or-opt: nhấc một điểm sang vị trí khác
    for (let i = 0; i < best.length; i++) {
      for (let j = 0; j < best.length; j++) {
        if (i === j) continue;
        const cand = best.slice();
        const [moved] = cand.splice(i, 1);
        cand.splice(j, 0, moved);
        const c = cost(schedule(cand, opts));
        if (c < bestCost - 1e-9) {
          best = cand;
          bestCost = c;
          improved = true;
        }
      }
    }
  }
  return best;
}

function nearestNeighbour(stops, opts) {
  const left = stops.slice();
  const out = [];
  let pos = hasPos(opts.start) ? opts.start : left.shift();
  if (!hasPos(opts.start)) out.push(pos);
  while (left.length) {
    let bi = 0;
    let bd = Infinity;
    left.forEach((s, i) => {
      const d = distanceKm(pos, s);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    pos = left.splice(bi, 1)[0];
    out.push(pos);
  }
  return out;
}

/**
 * Tìm thứ tự tốt nhất. ≤ 8 điểm: thử mọi hoán vị (kết quả tối ưu).
 * Nhiều hơn: xuất phát từ vài lời giải tham lam rồi cải thiện cục bộ (gần tối ưu).
 * @returns {{order: object[], plan: ReturnType<typeof schedule>, exact: boolean}}
 */
export function optimize(stops, opts = {}) {
  const usable = stops.filter(hasPos);
  if (usable.length <= 1) return { order: usable, plan: schedule(usable, opts), exact: true };

  if (usable.length <= 8) {
    let best = null;
    let bestCost = Infinity;
    permute(usable, (perm) => {
      const c = cost(schedule(perm, opts));
      if (c < bestCost - 1e-9) {
        bestCost = c;
        best = perm.slice();
      }
    });
    return { order: best, plan: schedule(best, opts), exact: true };
  }

  const byDeadline = usable.slice().sort((a, b) => (a.close ?? 1e9) - (b.close ?? 1e9));
  const seeds = [nearestNeighbour(usable, opts), byDeadline, usable.slice()];
  let best = null;
  let bestCost = Infinity;
  for (const seed of seeds) {
    const cand = localSearch(seed, opts);
    const c = cost(schedule(cand, opts));
    if (c < bestCost - 1e-9) {
      bestCost = c;
      best = cand;
    }
  }
  return { order: best, plan: schedule(best, opts), exact: false };
}

/**
 * Đường dẫn chỉ đường trên Google Maps cho cả lộ trình.
 * Google chỉ nhận tối đa 9 điểm trung gian nên lộ trình dài hơn sẽ bị cắt (truncated = true).
 */
export function gmapsDirectionsUrl(order, opts = {}) {
  const pts = order.filter(hasPos);
  if (!pts.length) return { url: '', truncated: false };
  const m = modeOf(opts.mode);
  const fmt = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const start = hasPos(opts.start) ? opts.start : null;
  const all = start ? [start, ...pts] : pts.slice();
  if (opts.returnToStart && start) all.push(start);
  if (all.length < 2) {
    return { url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fmt(all[0]))}`, truncated: false };
  }
  const origin = all[0];
  const destination = all[all.length - 1];
  const middle = all.slice(1, -1);
  const truncated = middle.length > 9;
  const params = new URLSearchParams({ api: '1', origin: fmt(origin), destination: fmt(destination), travelmode: m.gmaps });
  if (middle.length) params.set('waypoints', middle.slice(0, 9).map(fmt).join('|'));
  return { url: `https://www.google.com/maps/dir/?${params.toString()}`, truncated };
}

/** Đường dẫn mở một điểm trên Google Maps. */
export function gmapsPlaceUrl(p, name = '') {
  if (hasPos(p)) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)}`;
  return name ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}` : '';
}
