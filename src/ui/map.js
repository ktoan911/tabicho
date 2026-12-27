// Bản đồ Leaflet: lớp nền, ghim dạng huy hiệu, vị trí của tôi.

import { html, esc, joinText } from '../dom.js';
import { category } from '../models.js';
import { hasPos, bounds } from '../lib/geo.js';
import { currentPosition, reportError } from './core.js';

export const mapAvailable = () => typeof globalThis.L !== 'undefined';

const JAPAN = { center: [36.2, 138.0], zoom: 5 };
let lastView = null; // nhớ khung nhìn giữa các lần vẽ lại

function baseLayers(L) {
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, crossOrigin: true,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  });
  const gsiAttr = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>';
  const pale = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', { maxZoom: 18, minZoom: 5, crossOrigin: true, attribution: gsiAttr });
  const std = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', { maxZoom: 18, minZoom: 5, crossOrigin: true, attribution: gsiAttr });
  return { OpenStreetMap: osm, 'GSI 淡色地図': pale, 'GSI 標準地図': std };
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
    return removeMap();
  };
  map.attributionControl.setPrefix(false);
  const layers = baseLayers(L);
  layers.OpenStreetMap.addTo(map);
  L.control.layers(layers, null, { position: 'topright', collapsed: true }).addTo(map);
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
  for (const layer of Object.values(layers)) {
    layer.on('tileerror', () => {
      if (warned || navigator.onLine !== false) return;
      warned = true;
      const note = document.createElement('div');
      note.className = 'notice';
      note.style.margin = '8px 0 0';
      note.textContent = 'Đang không có mạng nên nền bản đồ có thể trống. Các ghim vẫn đúng vị trí.';
      el.after(note);
    });
  }
  return map;
}

export const hadSavedView = () => !!lastView;

/** Ghim dạng huy hiệu tròn có chữ kanji của loại địa điểm. */
export function placeIcon(place, { visited = true } = {}) {
  const L = globalThis.L;
  const cat = category(place.category);
  return L.divIcon({
    className: 'pin',
    html: `<span class="badge sm g-${cat.group}${visited ? '' : ' wish'}">${esc(cat.glyph)}</span>`,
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
  pts.forEach((s, i) => L.marker([s.place.lat, s.place.lng], { icon: numberIcon(String(i + 1)), title: s.place.name }).addTo(map)
    .bindPopup(popupHtml(s.place.name, joinText([s.date?.slice(5).split('-').reverse().join('/'), s.time], ' '), `#/places/${s.place.id}`)));
  fitTo(map, pts.map((s) => s.place), { maxZoom: 14 });
  return () => map.remove();
}
