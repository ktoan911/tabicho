// Tra cứu địa danh qua Nominatim (OpenStreetMap).
// Tuân thủ quy định sử dụng: mỗi giây tối đa một yêu cầu, chỉ gọi khi người dùng bấm tìm
// (không gợi ý theo từng phím gõ), và có nhớ đệm kết quả.

import { prefFromAddress } from '../data/prefectures.js';
import { validLatLng } from './geo.js';

const BASE = 'https://nominatim.openstreetmap.org';
const MIN_GAP_MS = 1100;
let lastCall = 0;
let chain = Promise.resolve();
const cache = new Map();

function throttled(fn) {
  const run = chain.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

/** Chuyển một kết quả Nominatim (jsonv2) về dạng app dùng. */
export function parseNominatim(item) {
  if (!item) return null;
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!validLatLng(lat, lng)) return null;
  const a = item.address || {};
  const city = a.city || a.town || a.village || a.municipality || a.county || '';
  const ward = a.city_district || a.suburb || a.quarter || '';
  const name = item.name || a[item.type] || a.amenity || a.tourism || a.historic || a.leisure || a.building || a.railway || '';
  const isJapan = !a.country_code || a.country_code === 'jp';
  return {
    name: String(name || '').trim(),
    displayName: String(item.display_name || '').trim(),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    pref: isJapan ? prefFromAddress(a, item.display_name || '') : null,
    city: [city, ward].filter(Boolean).join(' '),
    kind: [item.category, item.type].filter(Boolean).join('/'),
  };
}

async function request(path, params, fetchImpl = globalThis.fetch) {
  const url = `${BASE}/${path}?${new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'ja,en', ...params })}`;
  if (cache.has(url)) return cache.get(url);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Đang không có mạng nên chưa tra cứu được địa danh.');
  const data = await throttled(async () => {
    let res;
    try {
      res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    } catch {
      throw new Error('Không kết nối được tới dịch vụ tra cứu địa danh.');
    }
    if (!res.ok) throw new Error(res.status === 429 ? 'Tra cứu quá nhanh, hãy thử lại sau ít giây.' : 'Dịch vụ tra cứu địa danh đang gặp lỗi.');
    return res.json();
  });
  cache.set(url, data);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return data;
}

/** Tìm địa danh theo tên (mặc định chỉ trong Nhật Bản). */
export async function searchPlaces(query, { limit = 8, japanOnly = true, fetchImpl } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const params = { q, limit: String(limit) };
  if (japanOnly) params.countrycodes = 'jp';
  const data = await request('search', params, fetchImpl);
  return (Array.isArray(data) ? data : []).map(parseNominatim).filter(Boolean);
}

/** Tìm địa chỉ và tên địa danh tại một toạ độ. */
export async function reverseGeocode(lat, lng, { fetchImpl } = {}) {
  const data = await request('reverse', { lat: lat.toFixed(6), lon: lng.toFixed(6), zoom: '18' }, fetchImpl);
  return data && !data.error ? parseNominatim(data) : null;
}
