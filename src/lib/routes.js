// Tuyến hành hương: gộp tuyến dựng sẵn với tuyến tự tạo, tính tiến độ, tìm trạm còn thiếu.

import { BUILTIN_ROUTES } from '../data/routes.js';
import { hasPos, distanceKm } from './geo.js';

export const stationKey = (routeId, no) => `${routeId}:${no}`;

/**
 * Chuẩn hoá tuyến tự tạo về cùng hình dạng với tuyến dựng sẵn.
 * custom = { id, name, desc, kind, stations: [{no, name, reading, pref, city, lat, lng, note}] }
 */
export function allRoutes(customRoutes = []) {
  const custom = customRoutes.map((r) => ({
    id: r.id,
    name: r.name,
    ja: r.ja || '',
    desc: r.desc || '',
    kind: r.kind || 'mixed',
    numbered: false,
    custom: true,
    stations: (r.stations || []).map((s, i) => ({
      no: s.no ?? i + 1,
      name: s.name,
      reading: s.reading || '',
      pref: s.pref || null,
      city: s.city || '',
      lat: s.lat ?? null,
      lng: s.lng ?? null,
      note: s.note || '',
    })),
  }));
  return [...BUILTIN_ROUTES, ...custom];
}

export function findRoute(id, customRoutes = []) {
  return allRoutes(customRoutes).find((r) => r.id === id) || null;
}

/**
 * Vị trí của một trạm: toạ độ dựng sẵn, hoặc toạ độ người dùng đã định vị (stationLoc trong meta).
 * @param {Record<string, {lat:number,lng:number}>} overrides
 */
export function stationPos(routeId, station, overrides = {}) {
  const o = overrides[stationKey(routeId, station.no)];
  if (hasPos(o)) return { lat: o.lat, lng: o.lng };
  if (hasPos(station)) return { lat: station.lat, lng: station.lng };
  return null;
}

/** Tiến độ một tuyến. progress = [{id: 'route:no', routeId, no, date, placeId, itemId}] */
export function routeProgress(route, progress = []) {
  const done = new Map();
  for (const p of progress) if (p.routeId === route.id) done.set(Number(p.no), p);
  const valid = route.stations.filter((s) => done.has(s.no));
  const total = route.stations.length;
  const dates = valid.map((s) => done.get(s.no).date).filter(Boolean).sort();
  return {
    done,
    count: valid.length,
    total,
    pct: total ? Math.round((valid.length / total) * 100) : 0,
    complete: total > 0 && valid.length === total,
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
    next: route.stations.find((s) => !done.has(s.no)) || null,
  };
}

/** Các trạm chưa đi của mọi tuyến đang theo (đã có ít nhất một trạm) hoặc của tất cả tuyến. */
export function pendingStations(routes, progress, overrides = {}, { onlyStarted = false } = {}) {
  const out = [];
  for (const route of routes) {
    const pr = routeProgress(route, progress);
    if (onlyStarted && pr.count === 0) continue;
    for (const s of route.stations) {
      if (pr.done.has(s.no)) continue;
      out.push({ route, station: s, pos: stationPos(route.id, s, overrides) });
    }
  }
  return out;
}

/** Trạm chưa đi nằm trong bán kính `km` quanh `origin`, gần nhất trước. */
export function nearbyStations(routes, progress, overrides, origin, km, opts) {
  return pendingStations(routes, progress, overrides, opts)
    .filter((x) => x.pos)
    .map((x) => ({ ...x, km: distanceKm(origin, x.pos) }))
    .filter((x) => x.km <= km)
    .sort((a, b) => a.km - b.km);
}

/**
 * Đọc danh sách trạm người dùng gõ tay, mỗi dòng một trạm:
 *   "Tên | cách đọc | ghi chú"  (hai phần sau có thể bỏ)
 */
export function parseStationLines(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const [name, reading = '', note = ''] = line.split('|').map((s) => s.trim());
    return { no: i + 1, name, reading, note, pref: null, city: '', lat: null, lng: null };
  }).filter((s) => s.name);
}

export function stationLines(stations) {
  return (stations || []).map((s) => {
    const parts = [s.name];
    if (s.reading || s.note) parts.push(s.reading || '');
    if (s.note) parts.push(s.note);
    return parts.join(' | ');
  }).join('\n');
}
