// Tiện ích quanh một điểm (nhà vệ sinh, ATM, cửa hàng tiện lợi, tủ gửi đồ…) lấy từ OpenStreetMap
// qua Overpass API, và đọc toạ độ từ đường dẫn Google Maps. Chỉ gọi mạng khi người dùng bấm tìm.

import { distanceKm, validLatLng } from './geo.js';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';

export const AMENITIES = [
  { id: 'toilets', vi: 'Nhà vệ sinh', ja: 'トイレ', glyph: '厠', filters: ['nwr[amenity=toilets]'] },
  { id: 'convenience', vi: 'Cửa hàng tiện lợi', ja: 'コンビニ', glyph: '店', filters: ['nwr[shop=convenience]'] },
  { id: 'atm', vi: 'ATM', ja: 'ATM', glyph: '金', filters: ['nwr[amenity=atm]', 'nwr[amenity=bank][atm=yes]'] },
  { id: 'lockers', vi: 'Tủ gửi đồ', ja: 'コインロッカー', glyph: '荷', filters: ['nwr[amenity~"^(lockers|luggage_locker)$"]'] },
  { id: 'rest', vi: 'Chỗ nghỉ chân', ja: '休憩', glyph: '休', filters: ['nwr[amenity~"^(cafe|shelter)$"]'] },
  { id: 'charge', vi: 'Sạc điện thoại', ja: '充電', glyph: '電', filters: ['nwr[amenity=device_charging_station]'] },
];

export function overpassQuery(type, lat, lng, radius = 600) {
  const a = AMENITIES.find((x) => x.id === type);
  if (!a || !validLatLng(lat, lng)) return '';
  const r = Math.max(100, Math.min(3000, Math.round(radius)));
  const around = `(around:${r},${Number(lat).toFixed(5)},${Number(lng).toFixed(5)})`;
  return `[out:json][timeout:20];(${a.filters.map((f) => `${f}${around};`).join('')});out center 60;`;
}

/** Kết quả Overpass → danh sách có khoảng cách, gần nhất trước. */
export function parseOverpass(json, origin) {
  const out = [];
  const seen = new Set();
  for (const el of json?.elements || []) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!validLatLng(lat, lng)) continue;
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const t = el.tags || {};
    const notes = [];
    if (t.opening_hours) notes.push(String(t.opening_hours).slice(0, 60));
    if (t.fee === 'yes') notes.push('có phí');
    if (t.wheelchair === 'yes') notes.push('xe lăn vào được');
    if (t.level) notes.push(`tầng ${String(t.level).slice(0, 8)}`);
    out.push({
      id: `${el.type || 'n'}${el.id}`,
      name: String(t.name || t['name:ja'] || t.brand || t.operator || '').slice(0, 80),
      lat,
      lng,
      km: origin ? distanceKm(origin, { lat, lng }) : null,
      note: notes.join(', '),
    });
  }
  return out.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
}

export async function fetchAmenities(type, lat, lng, { radius = 600, fetchImpl = globalThis.fetch } = {}) {
  const query = overpassQuery(type, lat, lng, radius);
  if (!query) throw new Error('Thiếu vị trí để tìm quanh đây.');
  let res;
  try {
    res = await fetchImpl(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(query)}` });
  } catch {
    throw new Error('Không gọi được dịch vụ tìm quanh đây. Kiểm tra mạng, hoặc mở Google Maps để tìm.');
  }
  if (res.status === 429 || res.status === 504) throw new Error('Dịch vụ OpenStreetMap đang bận. Chờ một phút rồi thử lại.');
  if (!res.ok) throw new Error(`Dịch vụ tìm quanh đây trả về lỗi ${res.status}.`);
  return parseOverpass(await res.json(), { lat, lng });
}

/** Đường dẫn Google Maps tìm một loại tiện ích quanh một điểm. */
export function gmapsNearUrl(keyword, lat, lng) {
  return `https://www.google.com/maps/search/${encodeURIComponent(keyword)}/@${Number(lat).toFixed(5)},${Number(lng).toFixed(5)},16z`;
}

const decode = (s) => {
  try {
    return decodeURIComponent(String(s).replace(/\+/g, ' '));
  } catch {
    return String(s);
  }
};

/**
 * Đọc tên và toạ độ từ một đường dẫn Google Maps (hoặc `geo:`), không gọi mạng.
 * Đường dẫn rút gọn (maps.app.goo.gl, goo.gl/maps) không chứa thông tin nên trả về {short: true}.
 * @returns {{name: string, lat: number|null, lng: number|null, short: boolean}|null}
 */
export function parseMapLink(text) {
  const m = /(geo:[^\s]+|https?:\/\/[^\s<>"']+)/i.exec(String(text || ''));
  if (!m) return null;
  const url = m[1];
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/)/i.test(url)) return { name: '', lat: null, lng: null, short: true };
  const pair = (a, b) => {
    const lat = Number(a);
    const lng = Number(b);
    return validLatLng(lat, lng) ? { lat, lng } : null;
  };
  if (/^geo:/i.test(url)) {
    const g = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i.exec(url);
    const q = /[?&]q=([^&]+)/.exec(url);
    const pos = g ? pair(g[1], g[2]) : null;
    return pos || q ? { name: q ? decode(q[1]).replace(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?\(?|\)$/g, '') : '', lat: pos?.lat ?? null, lng: pos?.lng ?? null, short: false } : null;
  }
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  // Chỉ nhận đúng tên miền của Google Maps (google.com, google.co.jp, maps.google.com…), không nhận tên miền na ná.
  if (!/^(www\.|maps\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) return null;
  let pos = null;
  const exact = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(url);
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url);
  const param = /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i.exec(url);
  if (exact) pos = pair(exact[1], exact[2]);
  if (!pos && param) pos = pair(param[1], param[2]);
  if (!pos && at) pos = pair(at[1], at[2]);
  let name = '';
  const place = /\/maps\/(?:place|search)\/([^/@?]+)/.exec(url);
  const q = /[?&](?:q|query)=([^&]+)/.exec(url);
  if (place) name = decode(place[1]);
  else if (q && !/^-?\d+(\.\d+)?(,|%2C)/i.test(q[1])) name = decode(q[1]);
  if (!pos && !name) return null;
  return { name: name.trim().slice(0, 120), lat: pos?.lat ?? null, lng: pos?.lng ?? null, short: false };
}
