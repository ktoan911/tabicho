// Bản đồ Leaflet: lớp nền, ghim dạng huy hiệu, vị trí của tôi.

import { html, esc, icon, joinText } from '../dom.js';
import { category } from '../models.js';
import { hasPos, bounds } from '../lib/geo.js';
import { romajiName } from '../lib/text.js';
import { STYLE_URL, romajiStyle } from '../lib/romaji-map.js';
import { currentPosition, reportError } from './core.js';

export const mapAvailable = () => typeof globalThis.L !== 'undefined';

const JAPAN = { center: [36.2, 138.0], zoom: 5 };
let lastView = null; // nhớ khung nhìn giữa các lần vẽ lại

const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';

let vectorReady = null;

function addTag(tag, props) {
  return new Promise((resolve, reject) => {
    const el = Object.assign(document.createElement(tag), props, { onload: resolve, onerror: () => reject(new Error('Không nạp được thư viện bản đồ.')) });
    document.head.append(el);
  });
}

/** Nạp MapLibre khi lần đầu mở bản đồ (thư viện khá nặng), rồi tải kiểu bản đồ chữ Latinh. */
function loadVector() {
  vectorReady ||= (async () => {
    const res = await fetch(STYLE_URL);
    if (!res.ok) throw new Error(`Kiểu bản đồ: HTTP ${res.status}`);
    const style = romajiStyle(await res.json());
    await Promise.all([addTag('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }), addTag('script', { src: 'vendor/maplibre/maplibre-gl-csp.js' })]);
    globalThis.maplibregl.setWorkerUrl(new URL('vendor/maplibre/maplibre-gl-csp-worker.js', document.baseURI).href);
    await addTag('script', { src: 'vendor/maplibre/leaflet-maplibre-gl.js' });
    return style;
  })().catch((err) => {
    vectorReady = null;
    throw err;
  });
  return vectorReady;
}

/** Nền dự phòng khi máy không vẽ được nền chính: bản đồ tiếng Anh của Cục Địa lý Nhật Bản, kém chi tiết hơn. */
const plainLayer = (L) => L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/english/{z}/{x}/{y}.png', {
  maxZoom: 19, minNativeZoom: 5, maxNativeZoom: 11, crossOrigin: true,
  attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">GSI Japan</a>',
});

async function addBase(L, map, onTileError) {
  try {
    const style = await loadVector();
    if (map.gone) return;
    const layer = L.maplibreGL({ style, attributionControl: false }).addTo(map);
    layer.getMaplibreMap().on('error', onTileError);
    map.attributionControl.addAttribution(`<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © OpenMapTiles ${OSM}`);
  } catch (err) {
    if (map.gone) return;
    console.warn('Dùng nền bản đồ dự phòng:', err);
    plainLayer(L).on('tileerror', onTileError).addTo(map);
  }
}

/**
 * Tạo bản đồ trong phần tử `el`. Trả về null (và hiện lời nhắn) nếu thư viện bản đồ chưa nạp được.
 * @param {{remember?: boolean, center?: [number, number], zoom?: number}} opts
 */
export function createMap(el, opts = {}) {
  if (!mapAvailable()) {
    el.innerHTML = '<div class="map-fallback">Không nạp được thư viện bản đồ. Hãy tải lại trang.</div>';
    return null;
  }
  const L = globalThis.L;
  const map = L.map(el, { zoomControl: true, attributionControl: true, worldCopyJump: false });
  // Leaflet không huỷ hẹn giờ của hiệu ứng thu phóng khi bản đồ bị gỡ, nên rời màn hình giữa lúc đang thu phóng
  // sẽ ném lỗi "_leaflet_pos". Tắt cờ hiệu ứng trước khi gỡ để hẹn giờ đó tự bỏ qua.
  const removeMap = map.remove.bind(map);
  map.remove = () => {
    map._animatingZoom = false;
    map.gone = true;
    return removeMap();
  };
  map.attributionControl.setPrefix(false);
  const view = (opts.remember && lastView) || { center: opts.center || JAPAN.center, zoom: opts.zoom || JAPAN.zoom };
  map.setView(view.center, view.zoom);
  if (opts.remember) {
    map.on('moveend', () => {
      const c = map.getCenter();
      lastView = { center: [c.lat, c.lng], zoom: map.getZoom() };
    });
  }
  // Khi mất mạng ô bản đồ không tải được: báo một lần cho người dùng biết lý do.
  let warned = false;
  addBase(L, map, () => {
    if (warned || map.gone || navigator.onLine !== false) return;
    warned = true;
    const note = document.createElement('div');
    note.className = 'notice';
    note.style.margin = '8px 0 0';
    note.textContent = 'Đang không có mạng nên nền bản đồ có thể trống. Các ghim vẫn đúng vị trí.';
    el.after(note);
  });
  return map;
}

export const hadSavedView = () => !!lastView;

/** Tên hiện trên bản đồ: romaji, chưa có thì ghi loại địa điểm (không hiện chữ Hán). */
export const mapName = (place) => romajiName(place) || `${category(place?.category).vi} (chưa có romaji)`;

/** Ghim dạng huy hiệu tròn có biểu tượng của loại địa điểm. */
export function placeIcon(place, { visited = true } = {}) {
  const L = globalThis.L;
  const cat = category(place.category);
  return L.divIcon({
    className: 'pin',
    html: `<span class="badge sm g-${cat.group}${visited ? '' : ' wish'}">${icon(cat.icon, 15)}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

/** Ghim đánh số thứ tự. */
export function numberIcon(label) {
  return globalThis.L.divIcon({ className: 'pin', html: `<span class="badge sm g-culture done">${esc(label)}</span>`, iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] });
}

export function popupHtml(title, sub, href) {
  return html`${href ? html`<a href="${href}">${title}</a>` : html`<strong>${title}</strong>`}${sub ? html`<small>${sub}</small>` : ''}`.s;
}

export function fitTo(map, points, { maxZoom = 15, padding = 32 } = {}) {
  const b = bounds(points.filter(hasPos));
  if (!b) return false;
  if (b[0][0] === b[1][0] && b[0][1] === b[1][1]) map.setView(b[0], Math.min(maxZoom, 15), { animate: false });
  else map.fitBounds(b, { padding: [padding, padding], maxZoom, animate: false });
  return true;
}

/** Hiện chấm xanh "vị trí của tôi" và đưa bản đồ về đó. */
export async function showMe(map, state = {}) {
  const L = globalThis.L;
  try {
    const pos = await currentPosition();
    if (state.marker) state.marker.remove();
    state.marker = L.marker([pos.lat, pos.lng], {
      icon: L.divIcon({ className: 'pin', html: '<span class="pin-me"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
      interactive: false, keyboard: false,
    }).addTo(map);
    map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 14));
    return pos;
  } catch (err) {
    reportError(err);
    return null;
  }
}

/** Bản đồ hành trình: nối các lượt ghé [{place, date, time}] theo thứ tự. Trả về hàm dọn dẹp. */
export function mountJourney(el, stops) {
  const pts = stops.filter((s) => hasPos(s.place));
  const map = pts.length ? createMap(el) : null;
  if (!map) return null;
  const L = globalThis.L;
  L.polyline(pts.map((s) => [s.place.lat, s.place.lng]), { color: '#257de0', weight: 4, opacity: 0.85 }).addTo(map);
  pts.forEach((s, i) => L.marker([s.place.lat, s.place.lng], { icon: numberIcon(String(i + 1)), title: mapName(s.place) }).addTo(map)
    .bindPopup(popupHtml(mapName(s.place), joinText([s.date?.slice(5).split('-').reverse().join('/'), s.time], ' '), `#/places/${s.place.id}`)));
  fitTo(map, pts.map((s) => s.place), { maxZoom: 14 });
  return () => map.remove();
}
