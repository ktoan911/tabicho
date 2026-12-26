// Tính toán địa lý đơn giản (khoảng cách đường chim bay).

const R = 6371.0088; // bán kính trung bình Trái Đất, km
const rad = (deg) => (deg * Math.PI) / 180;

export function validLatLng(lat, lng) {
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  );
}

export const hasPos = (o) => !!o && validLatLng(o.lat, o.lng);

/** Khoảng cách haversine giữa hai điểm {lat,lng}, tính bằng km. */
export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "350 m", "2,4 km", "38 km" */
export function fmtDistance(km) {
  if (km == null || Number.isNaN(km)) return '';
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  if (km < 10) return `${km.toFixed(1).replace('.', ',')} km`;
  return `${Math.round(km)} km`;
}

/** Sắp xếp danh sách theo khoảng cách tới `origin`; phần tử không có toạ độ bị bỏ qua. */
export function sortByDistance(list, origin, getPos = (x) => x) {
  return list
    .map((item) => {
      const p = getPos(item);
      return hasPos(p) ? { item, km: distanceKm(origin, p) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.km - b.km);
}

/** Khung bao của một tập điểm: [[minLat, minLng], [maxLat, maxLng]] hoặc null nếu rỗng. */
export function bounds(points) {
  const pts = points.filter(hasPos);
  if (!pts.length) return null;
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const p of pts) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
  }
  return [[minLat, minLng], [maxLat, maxLng]];
}

/** Nhật Bản nằm gọn trong khung này — dùng để cảnh báo toạ độ nhập nhầm. */
export function inJapan(p) {
  return hasPos(p) && p.lat >= 20 && p.lat <= 46.5 && p.lng >= 122 && p.lng <= 154.5;
}
