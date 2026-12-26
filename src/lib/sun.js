// Giờ mặt trời mọc và lặn, tính ngay trên máy (không cần mạng) theo thuật toán "sunrise equation".
// Sai số khoảng 1–2 phút ở vĩ độ Nhật Bản; địa hình núi che có thể làm lệch nhiều hơn.

const RAD = Math.PI / 180;
const J2000 = 2451545;

function julianNoon(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d, 12) / 86400000 + 2440587.5);
}

const pad = (n) => String(n).padStart(2, '0');

/** Số ngày Julius → phút trong ngày theo múi giờ `tzMin` (phút lệch so với UTC). */
function toLocalMinutes(jd, tzMin) {
  const utcMin = (jd - 2440587.5) * 1440;
  return (((Math.round(utcMin + tzMin) % 1440) + 1440) % 1440);
}

/**
 * @param {string} ymd ngày 'YYYY-MM-DD'
 * @param {number} lat vĩ độ
 * @param {number} lng kinh độ (đông là dương)
 * @param {number} tzMin múi giờ tính bằng phút; mặc định giờ Nhật (UTC+9, không đổi giờ mùa hè)
 * @returns {{sunrise: string, sunset: string, noon: string, dayMin: number}|null} null nếu mặt trời không mọc hoặc không lặn
 */
export function sunTimes(ymd, lat, lng, tzMin = 540) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '') || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const n = julianNoon(ymd) - J2000 + 0.0008;
  const jStar = n - lng / 360;
  const M = (((357.5291 + 0.98560028 * jStar) % 360) + 360) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = J2000 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.44 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  if (cosH < -1 || cosH > 1) return null;
  const H = Math.acos(cosH) / RAD;
  const rise = toLocalMinutes(transit - H / 360, tzMin);
  const set = toLocalMinutes(transit + H / 360, tzMin);
  const noon = toLocalMinutes(transit, tzMin);
  const hm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
  return { sunrise: hm(rise), sunset: hm(set), noon: hm(noon), dayMin: Math.round((H / 360) * 2 * 1440) };
}
