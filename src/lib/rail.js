// Nhật ký tàu: tuyến và ga đã đi, quãng đường, ga có tủ gửi đồ, vé tháng (定期券).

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

/** Quãng đường của một chuyến: số người dùng nhập, nếu không có thì ước tính từ toạ độ hai ga. */
export function rideKm(ride, stationByKey) {
  const km = Number(ride.km);
  if (km > 0) return { km, estimated: false };
  const a = stationByKey.get(stationKey(ride.from));
  const b = stationByKey.get(stationKey(ride.to));
  if (hasPos(a) && hasPos(b)) return { km: Math.round(distanceKm(a, b) * RAIL_DETOUR * 10) / 10, estimated: true };
  return { km: 0, estimated: false };
}

/**
 * @returns {{rides: number, km: number, estimatedKm: number, unknown: number, fare: number, lines: Array<{name, count}>, stations: Array<{name, count, known: boolean}>}}
 */
export function railStats(rides = [], stations = []) {
  const byKey = new Map(stations.map((s) => [stationKey(s.name), s]));
  const lines = new Map();
  const used = new Map();
  let km = 0;
  let estimatedKm = 0;
  let unknown = 0;
  let fare = 0;
  for (const r of rides) {
    const d = rideKm(r, byKey);
    km += d.km;
    if (d.estimated) estimatedKm += d.km;
    if (!d.km) unknown++;
    fare += Number(r.fare) > 0 ? Number(r.fare) : 0;
    const line = String(r.line || '').trim();
    if (line) lines.set(line, (lines.get(line) || 0) + 1);
    for (const name of [r.from, r.to]) {
      const k = stationKey(name);
      if (!k) continue;
      const cur = used.get(k) || { name: String(name).trim(), count: 0, known: byKey.has(k) };
      cur.count++;
      used.set(k, cur);
    }
  }
  const sortCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ja');
  return {
    rides: rides.length,
    km: Math.round(km * 10) / 10,
    estimatedKm: Math.round(estimatedKm * 10) / 10,
    unknown,
    fare,
    lines: [...lines.entries()].map(([name, count]) => ({ name, count })).sort(sortCount),
    stations: [...used.values()].sort(sortCount),
  };
}

/** Các đoạn ga–ga đã đi (gộp hai chiều) có đủ toạ độ, để vẽ mạng lưới cá nhân trên bản đồ. */
export function railSegments(rides = [], stations = []) {
  const byKey = new Map(stations.map((s) => [stationKey(s.name), s]));
  const out = new Map();
  for (const r of rides) {
    const a = byKey.get(stationKey(r.from));
    const b = byKey.get(stationKey(r.to));
    if (!hasPos(a) || !hasPos(b) || a === b) continue;
    const key = [a.id, b.id].sort().join('|');
    const cur = out.get(key) || { a, b, count: 0, lines: new Set() };
    cur.count++;
    if (r.line) cur.lines.add(r.line);
    out.set(key, cur);
  }
  return [...out.values()].map((s) => ({ ...s, lines: [...s.lines] }));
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
