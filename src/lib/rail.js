// Ga tàu: khớp tên ga, tìm nơi gần các ga trên vé tháng (定期券).

import { distanceKm, hasPos } from './geo.js';

export const PASS_TYPES = [
  { id: 'ic', vi: 'Thẻ IC' },
  { id: 'ticket', vi: 'Vé lẻ' },
  { id: 'teiki', vi: 'Vé tháng (定期券)' },
  { id: 'daypass', vi: 'Vé ngày (一日乗車券)' },
  { id: 'railpass', vi: 'Vé nhiều ngày (rail pass)' },
];

/** Đường tàu thường dài hơn đường chim bay khoảng một phần tư. */
export const RAIL_DETOUR = 1.25;

/** Khoá so khớp tên ga: bỏ chữ 駅 / "station" / "ga", khoảng trắng và dấu. */
export function stationKey(name) {
  return String(name || '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/駅$|\bstation\b|\beki\b|^ga\s+/g, '').replace(/[\s\-‐–—・.]/g, '');
}

/**
 * Địa điểm đi bộ được từ các ga nằm trong vé tháng.
 * @returns {Array<{place: object, station: object, km: number}>} gần nhất trước
 */
export function nearStations(places, stations, maxKm = 1.2) {
  const located = stations.filter(hasPos);
  const out = [];
  for (const p of places) {
    if (!hasPos(p)) continue;
    let best = null;
    for (const s of located) {
      const km = distanceKm(p, s);
      if (km <= maxKm && (!best || km < best.km)) best = { place: p, station: s, km };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.km - b.km);
}
