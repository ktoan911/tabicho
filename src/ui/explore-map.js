// Bản đồ khám phá nâng cao: sương mù (fog of war), mật độ, tầm với theo thời gian, ảnh theo vị trí,
// và bản đồ hành trình của một chuyến đi.

import { html, joinText, attr, esc } from '../dom.js';
import { TRAVEL_MODES } from '../models.js';
import { DETOUR, travelMinutes } from '../lib/planner.js';
import { hasPos, distanceKm, fmtDistance } from '../lib/geo.js';
import { fmtDuration } from '../lib/dates.js';
import { prefShortJa } from '../data/prefectures.js';
import * as store from '../store.js';
import { emptyState, rerender } from './core.js';
import { createMap, placeIcon, stationIcon, popupHtml, fitTo, mapAvailable } from './map.js';
import { catBadge } from './widgets.js';

const EXPLORED_M = 1500; // bán kính coi như "đã khám phá" quanh mỗi nơi đã ghé
const BANDS = [30, 60, 90, 120];
/** Thêm một phương tiện cho quãng xa: tàu nhanh liên tỉnh, tính cả thời gian ra ga và chờ tàu. */
const REACH_MODES = [...TRAVEL_MODES, { id: 'intercity', vi: 'Tàu nhanh liên tỉnh', kmh: 55, overheadMin: 25 }];
const ui = { reachMode: 'transit' };

/** Quãng đường chim bay đi được trong `minutes` phút với phương tiện `mode` (ngược lại của travelMinutes). */
export function reachKm(minutes, mode) {
  return Math.max(0, ((minutes - (mode.overheadMin || 0)) * mode.kmh) / 60 / DETOUR);
}

/**
 * Lớp canvas phủ lên bản đồ. mode 'fog': phủ tối, khoét sáng quanh các điểm; 'heat': tô đậm nơi ghé nhiều.
 * @param {Array<{lat: number, lng: number, weight?: number}>} points
 */
function canvasLayer(map, points, mode) {
  const L = globalThis.L;
  const pane = map.getPane('fog') || map.createPane('fog');
  pane.style.zIndex = '350';
  pane.style.pointerEvents = 'none';
  const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide', pane);
  const draw = () => {
    const size = map.getSize();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.x * dpr);
    canvas.height = Math.round(size.y * dpr);
    canvas.style.width = `${size.x}px`;
    canvas.style.height = `${size.y}px`;
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);
    const mpp = (40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8);
    const spot = (p, radius) => {
      const pt = map.latLngToContainerPoint([p.lat, p.lng]);
      return pt.x < -radius || pt.y < -radius || pt.x > size.x + radius || pt.y > size.y + radius ? null : pt;
    };
    if (mode === 'fog') {
      ctx.fillStyle = 'rgba(20, 39, 78, 0.66)';
      ctx.fillRect(0, 0, size.x, size.y);
      ctx.globalCompositeOperation = 'destination-out';
      const r = Math.max(16, EXPLORED_M / mpp);
      for (const p of points) {
        const pt = spot(p, r);
        if (!pt) continue;
        const g = ctx.createRadialGradient(pt.x, pt.y, r * 0.5, pt.x, pt.y, r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else {
      const r = Math.max(24, 3000 / mpp);
      for (const p of points) {
        const pt = spot(p, r);
        if (!pt) continue;
        const alpha = Math.min(0.6, 0.18 + 0.08 * (p.weight || 1));
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
        g.addColorStop(0, `rgba(211, 56, 28, ${alpha})`);
        g.addColorStop(1, 'rgba(211, 56, 28, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  map.on('move zoomend resize', draw);
  draw();
  return () => {
    map.off('move zoomend resize', draw);
    canvas.remove();
  };
}

function visitedPoints(db) {
  const counts = new Map();
  for (const v of db.visits) counts.set(v.placeId, (counts.get(v.placeId) || 0) + 1);
  return db.places.filter((p) => hasPos(p) && counts.has(p.id)).map((p) => ({ lat: p.lat, lng: p.lng, weight: counts.get(p.id), place: p }));
}

/** Gắn bản đồ hành trình (đường nối các điểm dừng theo thứ tự) vào `el`. Trả về hàm dọn dẹp. */
export function mountJourney(el, stops) {
  const pts = stops.filter((s) => hasPos(s.place));
  if (!mapAvailable() || !pts.length) {
    el.hidden = true;
    return () => {};
  }
  const L = globalThis.L;
  const map = createMap(el);
  L.polyline(pts.map((s) => [s.place.lat, s.place.lng]), { color: '#257de0', weight: 4, opacity: 0.85 }).addTo(map);
  pts.forEach((s, i) => {
    const m = L.marker([s.place.lat, s.place.lng], { icon: stationIcon(String(i + 1), true), title: s.place.name }).addTo(map);
    m.bindPopup(popupHtml(s.place.name, joinText([s.date?.slice(5).split('-').reverse().join('/'), s.time], ' '), `#/places/${s.place.id}`));
  });
  fitTo(map, pts.map((s) => s.place), { maxZoom: 14 });
  return () => map.remove();
}

export function view(params, query = {}) {
  const db = store.snapshot();
  const layer = ['fog', 'heat', 'reach', 'photos'].includes(query.l) ? query.l : 'fog';
  const points = visitedPoints(db);
  const home = store.getMeta('home', null);
  const mode = REACH_MODES.find((m) => m.id === ui.reachMode) || REACH_MODES[2];
  const LAYERS = [['fog', 'Sương mù'], ['heat', 'Mật độ'], ['reach', 'Tầm với'], ['photos', 'Ảnh']];

  const photoByPlace = new Map();
  for (const v of db.visits) if (v.photoIds?.[0] && !photoByPlace.has(v.placeId)) photoByPlace.set(v.placeId, v.photoIds[0]);
  const photoPlaces = db.places.filter((p) => hasPos(p) && photoByPlace.has(p.id));

  // Tầm với: nơi chưa đi (ưu tiên danh sách muốn đi) xếp theo thời gian ước tính từ nhà.
  const visitedIds = new Set(db.visits.map((v) => v.placeId));
  const reachList = hasPos(home) ? db.places.filter((p) => hasPos(p) && (p.wish || !visitedIds.has(p.id)))
    .map((p) => ({ place: p, min: travelMinutes(home, p, mode), km: distanceKm(home, p) })).filter((x) => x.min <= 120).sort((a, b) => a.min - b.min) : [];
  const topAreas = [...points.reduce((m, p) => {
    const key = joinText([p.place.pref ? prefShortJa(p.place.pref) : '', String(p.place.city || '').split(/[\s,、]/)[0]], ' ') || 'Chưa rõ khu vực';
    return m.set(key, (m.get(key) || 0) + p.weight);
  }, new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const info = () => {
    if (layer === 'fog') return html`<p>Bạn đã xua sương ở <strong class="num">${points.length}</strong> điểm. Vùng tối là nơi chưa đặt chân tới; mỗi nơi đã ghé mở sáng khoảng ${fmtDistance(EXPLORED_M / 1000)} xung quanh.</p>`;
    if (layer === 'heat') return html`<div class="stack"><p>Màu càng đậm là nơi bạn ghé càng nhiều lần.</p>
      ${topAreas.length ? html`<ul class="list">${topAreas.map(([name, n]) => html`<li class="row"><span class="row-main"><span class="row-title">${name}</span></span><span class="row-end num">${n} lượt</span></li>`)}</ul>` : ''}</div>`;
    if (layer === 'photos') return html`<p>${photoPlaces.length ? `${photoPlaces.length} địa điểm có ảnh. Chạm một ảnh trên bản đồ để mở địa điểm.` : 'Chưa có ảnh nào gắn với địa điểm có toạ độ.'}</p>`;
    if (!hasPos(home)) return html`<p class="notice">Đặt nhà hoặc điểm xuất phát trong <a href="#/settings"><strong>Cài đặt</strong></a> để xem những nơi tới được trong 30, 60, 90 và 120 phút.</p>`;
    return html`<div class="stack">
      <form class="filters" data-change="mode"><select name="mode" aria-label="Phương tiện">${REACH_MODES.map((m) => html`<option value="${m.id}"${attr('selected', m.id === mode.id)}>${m.vi}</option>`)}</select></form>
      <p class="lede small">Vòng tròn là ước tính theo đường chim bay (${BANDS.map((b) => `${b} phút ≈ ${fmtDistance(reachKm(b, mode))}`).join(', ')}), không phải giờ tàu thật.</p>
      ${reachList.length ? html`<ul class="list">${reachList.slice(0, 30).map((x) => html`<li><a class="row" href="#/places/${x.place.id}">
        ${catBadge(x.place.category, { visited: false })}
        <span class="row-main"><span class="row-title">${x.place.name}</span><span class="row-meta">${joinText([`khoảng ${fmtDuration(x.min)}`, fmtDistance(x.km), x.place.wish ? 'muốn đi' : ''], ' / ')}</span></span>
        <span class="row-end"><span class="tag">≤ ${BANDS.find((b) => x.min <= b)} phút</span></span>
      </a></li>`)}</ul>` : html`<p class="lede small">Chưa có nơi nào chưa đi (có toạ độ) trong tầm 120 phút.</p>`}
    </div>`;
  };

  const body = html`<div class="stack">
    <nav class="tabs" aria-label="Lớp bản đồ">${LAYERS.map(([id, label]) => html`<a href="#/explore${id === 'fog' ? '' : `?l=${id}`}"${id === layer ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>
    ${points.length || layer === 'reach' ? html`<div class="map" data-map aria-label="Bản đồ khám phá"></div>` : emptyState('Chưa có gì để vẽ', 'Ghi lượt ghé cho những địa điểm có vị trí trên bản đồ, rồi quay lại đây.')}
    ${info()}
  </div>`;

  return {
    title: 'Bản đồ khám phá',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      mode: (form) => {
        ui.reachMode = form.elements.mode.value;
        rerender();
      },
    },
    mount: (root) => {
      const el = root.querySelector('[data-map]');
      if (!el) return null;
      const map = createMap(el, { remember: true });
      if (!map) return null;
      const L = globalThis.L;
      const cleanups = [];
      if (layer === 'fog' || layer === 'heat') {
        cleanups.push(canvasLayer(map, points, layer));
        if (layer === 'fog') for (const p of points) L.marker([p.lat, p.lng], { icon: placeIcon(p.place), title: p.place.name }).addTo(map).bindPopup(popupHtml(p.place.name, `${p.weight} lượt ghé`, `#/places/${p.place.id}`));
        fitTo(map, points, { maxZoom: 12 });
      } else if (layer === 'reach' && hasPos(home)) {
        BANDS.slice().reverse().forEach((b, i) => {
          const km = reachKm(b, mode);
          L.circle([home.lat, home.lng], { radius: km * 1000, color: '#14274e', weight: 2, opacity: 0.75, fillColor: '#257de0', fillOpacity: 0.05 + i * 0.02, interactive: false }).addTo(map);
          L.marker([home.lat + km / 111.32, home.lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ring-label', html: `<span>${b} phút</span>`, iconSize: [64, 20], iconAnchor: [32, 10] }) }).addTo(map);
        });
        L.marker([home.lat, home.lng], { icon: L.divIcon({ className: 'pin', html: '<span class="pin-me"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }), title: home.label || 'Nhà' }).addTo(map);
        for (const x of reachList) L.marker([x.place.lat, x.place.lng], { icon: placeIcon(x.place, { visited: false }), title: x.place.name }).addTo(map).bindPopup(popupHtml(x.place.name, `khoảng ${fmtDuration(x.min)}`, `#/places/${x.place.id}`));
        const edge = reachKm(120, mode) / 111.32;
        map.fitBounds([[home.lat - edge, home.lng - edge * 1.25], [home.lat + edge, home.lng + edge * 1.25]], { animate: false });
      } else if (layer === 'photos') {
        let alive = true;
        cleanups.push(() => { alive = false; });
        for (const p of photoPlaces) {
          store.photoUrl(photoByPlace.get(p.id), 'thumb').then((url) => {
            if (!alive || !url) return;
            L.marker([p.lat, p.lng], { title: p.name, icon: L.divIcon({ className: 'photo-pin', html: `<img src="${esc(url)}" alt="">`, iconSize: [52, 52], iconAnchor: [26, 26], popupAnchor: [0, -26] }) })
              .addTo(map).bindPopup(popupHtml(p.name, '', `#/places/${p.id}`));
          }).catch(() => {});
        }
        fitTo(map, photoPlaces, { maxZoom: 13 });
      }
      return () => {
        cleanups.forEach((fn) => fn());
        map.remove();
      };
    },
  };
}

