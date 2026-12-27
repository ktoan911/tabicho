// Địa điểm: danh sách + bản đồ ghim, và trang chi tiết kiểu biển tên ga.

import { html, raw, icon, $, joinText, joinHtml } from '../dom.js';
import { category, CATEGORIES, isFaith, byId, KINDS } from '../models.js';
import { prefShortJa, pref, PREFS } from '../data/prefectures.js';
import { matches, fmtYen, normalize } from '../lib/text.js';
import { fmtDate, fmtDateLong, fmtDayMonth, yearOf, today, seasonOf } from '../lib/dates.js';
import { placeSeasons, crowdLevel, SEASON_NAMES } from '../lib/seasons.js';
import { sunTimes } from '../lib/sun.js';
import { hasPos, sortByDistance, fmtDistance } from '../lib/geo.js';
import { buildIndex, yearsWithData } from '../lib/stats.js';
import { allRoutes, routeProgress, stationPos, findRoute } from '../lib/routes.js';
import { gmapsPlaceUrl } from '../lib/planner.js';
import * as store from '../store.js';
import { rerender, emptyState, stars, photoImg, viewPhoto, toast, currentPosition, reportError, busy } from './core.js';
import { placeRow } from './widgets.js';
import { createMap, placeIcon, stationIcon, popupHtml, fitTo, showMe, hadSavedView, mapAvailable } from './map.js';
import { openPlaceForm, openVisitForm, quickVisit } from './place-form.js';
import { openItemForm, openItem, itemTile } from './items.js';
import { openPostcard } from './memories.js';

const ui = { q: '', status: 'all', category: '', pref: '', year: '', extra: '', sort: 'recent', mode: 'list', route: '', near: null };

/** Bộ lọc thêm: giá vé, đang mùa, nơi ngắm hoàng hôn / bình minh / cảnh đêm (theo thẻ). */
const EXTRA = [
  ['free', 'Miễn phí'], ['fee500', 'Vé tới ¥500'], ['fee1000', 'Vé tới ¥1.000'], ['season', 'Đang vào mùa'],
  ['sunset', 'Ngắm hoàng hôn'], ['sunrise', 'Ngắm bình minh'], ['night', 'Cảnh đêm'],
];
const VIEW_TAGS = { sunset: ['hoang hon', '夕日', '夕焼け', 'sunset'], sunrise: ['binh minh', '日の出', '朝日', 'sunrise'], night: ['canh dem', '夜景', 'night view', 'yakei'] };

function extraMatch(p, now) {
  if (!ui.extra) return true;
  const fee = p.fee === '' || p.fee == null ? null : Number(p.fee);
  if (ui.extra === 'free') return fee === 0;
  if (ui.extra === 'fee500') return fee != null && fee <= 500;
  if (ui.extra === 'fee1000') return fee != null && fee <= 1000;
  if (ui.extra === 'season') return placeSeasons(p, now).some((x) => x.active);
  const keys = (VIEW_TAGS[ui.extra] || []).map(normalize);
  return (p.tags || []).some((t) => keys.some((k) => normalize(t).includes(k)));
}
let lastQuery = '';

function applyQuery(query) {
  const key = JSON.stringify(query);
  if (key === lastQuery) return;
  lastQuery = key;
  if (query.pref) ui.pref = String(query.pref);
  if (query.cat) ui.category = String(query.cat);
  if (query.status) ui.status = String(query.status);
  if (query.view) ui.mode = query.view === 'map' ? 'map' : 'list';
}

function filtered(db, idx) {
  const year = ui.year ? Number(ui.year) : null;
  const now = today();
  let list = db.places.filter((p) => {
    const visited = idx.visited(p.id);
    if (!extraMatch(p, now)) return false;
    if (ui.status === 'visited' && !visited) return false;
    if (ui.status === 'wish' && !p.wish && visited) return false;
    if (ui.category === 'faith' ? !isFaith(p.category) : ui.category && p.category !== ui.category) return false;
    if (ui.pref && String(p.pref || '') !== ui.pref) return false;
    if (year && !(idx.visitsByPlace.get(p.id) || []).some((v) => yearOf(v.date) === year)) return false;
    return matches(ui.q, [p.name, p.reading, p.alias, p.city, p.notes, ...(p.tags || []), category(p.category).vi]);
  });
  const last = (p) => idx.lastVisit(p.id) || '';
  if (ui.sort === 'name') list.sort((a, b) => (a.reading || a.name).localeCompare(b.reading || b.name, 'ja'));
  else if (ui.sort === 'rating') list.sort((a, b) => (b.rating || 0) - (a.rating || 0) || last(b).localeCompare(last(a)));
  else if (ui.sort === 'near' && ui.near) {
    const withPos = sortByDistance(list, ui.near);
    const km = new Map(withPos.map((x) => [x.item.id, x.km]));
    list = [...withPos.map((x) => x.item), ...list.filter((p) => !km.has(p.id))];
    list.km = km;
  } else list.sort((a, b) => last(b).localeCompare(last(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return list;
}

function resultHtml(db, idx) {
  const list = filtered(db, idx);
  const noPos = list.filter((p) => !hasPos(p)).length;
  if (!db.places.length) {
    return emptyState('Chưa có địa điểm nào', 'Thêm nơi bạn đã đến hoặc muốn đi.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('plus', 18)}<span>Thêm địa điểm</span></button>`);
  }
  if (ui.mode === 'map') {
    return html`<p class="count-line">${list.length - noPos} ghim trên bản đồ${noPos ? `, ${noPos} nơi chưa đặt vị trí nên không hiện` : ''}.</p>`;
  }
  if (!list.length) return emptyState('Không có địa điểm nào khớp', 'Thử bỏ bớt bộ lọc hoặc đổi từ khoá.', html`<button type="button" class="btn" data-act="reset">Bỏ hết bộ lọc</button>`);
  return html`<p class="count-line">${list.length} địa điểm</p>
    <ul class="list">${list.map((p) => placeRow(p, idx, { extra: list.km?.has(p.id) ? `cách ${fmtDistance(list.km.get(p.id))}` : '' }))}</ul>`;
}

function segBtn(act, value, current, label) {
  return html`<button type="button" data-act="${act}" data-v="${value}" aria-pressed="${String(current === value)}">${label}</button>`;
}

export function listView(params, query) {
  applyQuery(query);
  const db = store.snapshot();
  const idx = buildIndex(db);
  const years = yearsWithData(db);
  const routes = allRoutes(db.routes);
  let mapCtl = null;

  const drawMarkers = () => {
    if (!mapCtl) return;
    const L = globalThis.L;
    mapCtl.layer.clearLayers();
    const now = store.snapshot();
    const i2 = buildIndex(now);
    const list = filtered(now, i2).filter(hasPos);
    for (const p of list) {
      const n = i2.visitCount(p.id);
      L.marker([p.lat, p.lng], { icon: placeIcon(p, { visited: n > 0 }), title: p.name })
        .bindPopup(popupHtml(p.name, joinText([category(p.category).vi, n ? `ghé ${fmtDate(i2.lastVisit(p.id))}` : 'muốn đi'], ' / '), `#/places/${p.id}`))
        .addTo(mapCtl.layer);
    }
    const stationPts = [];
    const route = ui.route ? findRoute(ui.route, now.routes) : null;
    if (route) {
      const pr = routeProgress(route, now.progress);
      const overrides = store.getMeta('stationLoc', {});
      for (const s of route.stations) {
        const pos = stationPos(route.id, s, overrides);
        if (!pos || pr.done.has(s.no)) continue;
        stationPts.push(pos);
        L.marker([pos.lat, pos.lng], { icon: stationIcon(route.numbered ? String(s.no) : '巡'), title: s.name })
          .bindPopup(popupHtml(`${route.numbered ? `#${s.no} ` : ''}${s.name}`, `${route.name} / chưa đi`, `#/temple/routes/${route.id}`))
          .addTo(mapCtl.layer);
      }
    }
    return [...list, ...stationPts];
  };

  const body = html`<div class="stack">
    <div class="toolbar">
      <div class="search">${icon('search')}<input type="search" value="${ui.q}" placeholder="Tìm tên, romaji, kana, thẻ…" aria-label="Tìm địa điểm" data-input="q" autocomplete="off"></div>
      <div class="btn-row">
        <div class="seg grow" role="group" aria-label="Trạng thái">${segBtn('status', 'all', ui.status, 'Tất cả')}${segBtn('status', 'visited', ui.status, 'Đã đến')}${segBtn('status', 'wish', ui.status, 'Muốn đi')}</div>
        <div class="seg" role="group" aria-label="Kiểu xem">
          <button type="button" data-act="mode" data-v="list" aria-pressed="${String(ui.mode === 'list')}" aria-label="Danh sách">${icon('list', 18)}</button>
          <button type="button" data-act="mode" data-v="map" aria-pressed="${String(ui.mode === 'map')}" aria-label="Bản đồ">${icon('map', 18)}</button>
        </div>
      </div>
      <div class="filters">
        <select aria-label="Loại" data-change="category">
          <option value="">Mọi loại</option><option value="faith"${ui.category === 'faith' ? raw(' selected') : ''}>Chùa và đền</option>
          ${CATEGORIES.map((c) => html`<option value="${c.id}"${ui.category === c.id ? raw(' selected') : ''}>${c.vi}</option>`)}
        </select>
        <select aria-label="Tỉnh" data-change="pref">
          <option value="">Mọi tỉnh</option>
          ${PREFS.map((p) => html`<option value="${p.code}"${ui.pref === String(p.code) ? raw(' selected') : ''}>${p.romaji}</option>`)}
        </select>
        <select aria-label="Năm ghé" data-change="year">
          <option value="">Mọi năm</option>
          ${years.map((y) => html`<option value="${y}"${ui.year === String(y) ? raw(' selected') : ''}>${y}</option>`)}
        </select>
        <select aria-label="Lọc thêm" data-change="extra">
          <option value="">Giá vé, mùa, cảnh</option>
          ${EXTRA.map(([v, l]) => html`<option value="${v}"${ui.extra === v ? raw(' selected') : ''}>${l}</option>`)}
        </select>
        ${ui.mode === 'list' ? html`<select aria-label="Sắp xếp" data-change="sort">
          ${[['recent', 'Ghé gần đây'], ['name', 'Theo tên'], ['rating', 'Đánh giá cao'], ['near', 'Gần tôi']].map(([v, l]) => html`<option value="${v}"${ui.sort === v ? raw(' selected') : ''}>${l}</option>`)}
        </select>` : html`<select aria-label="Trạm hành hương chưa đi" data-change="route">
          <option value="">Không hiện trạm hành hương</option>
          ${routes.map((r) => html`<option value="${r.id}"${ui.route === r.id ? raw(' selected') : ''}>Trạm chưa đi: ${r.name}</option>`)}
        </select>`}
      </div>
    </div>
    ${ui.mode === 'map' && db.places.length ? html`<div class="map" id="pl-map"></div>
      <div class="btn-row"><button type="button" class="btn btn-sm" data-act="me">${icon('locate', 18)}<span>Vị trí của tôi</span></button>
      <button type="button" class="btn btn-sm" data-act="fit">Xem tất cả ghim</button></div>` : ''}
    <div id="pl-result" class="stack">${resultHtml(db, idx)}</div>
  </div>
  <button type="button" class="fab" data-act="add">${icon('plus')}<span>Địa điểm</span></button>`;

  const refresh = () => {
    const now = store.snapshot();
    $('#pl-result').innerHTML = resultHtml(now, buildIndex(now)).s;
    drawMarkers();
  };
  const setAnd = (key) => (el) => {
    ui[key] = el.dataset.v ?? el.value;
    rerender();
  };

  return {
    title: 'Địa điểm',
    tab: 'places',
    body,
    actions: {
      q: (el) => {
        ui.q = el.value;
        refresh();
      },
      status: setAnd('status'),
      mode: setAnd('mode'),
      category: setAnd('category'),
      pref: setAnd('pref'),
      year: setAnd('year'),
      extra: setAnd('extra'),
      route: setAnd('route'),
      sort: async (el) => {
        ui.sort = el.value;
        if (ui.sort === 'near') {
          try {
            ui.near = await currentPosition();
          } catch (err) {
            reportError(err);
            ui.sort = 'recent';
          }
        }
        rerender();
      },
      reset: () => {
        Object.assign(ui, { q: '', status: 'all', category: '', pref: '', year: '', extra: '' });
        rerender();
      },
      add: async () => {
        const p = await openPlaceForm(null, { status: ui.status === 'wish' ? 'wish' : 'visited', pref: ui.pref ? Number(ui.pref) : undefined });
        if (p && !p.deleted) location.hash = `#/places/${p.id}`;
      },
      me: (el) => busy(el, () => showMe(mapCtl.map, mapCtl)),
      fit: () => {
        const pts = drawMarkers();
        if (!fitTo(mapCtl.map, pts || [])) toast('Chưa có ghim nào để xem.');
      },
    },
    mount: (root) => {
      const el = $('#pl-map', root);
      if (!el || !mapAvailable()) {
        if (el) createMap(el);
        return null;
      }
      const restore = hadSavedView();
      const map = createMap(el, { remember: true });
      mapCtl = { map, layer: globalThis.L.layerGroup().addTo(map) };
      const pts = drawMarkers();
      if (!restore) fitTo(map, pts || []);
      return () => {
        map.remove();
        mapCtl = null;
      };
    },
  };
}

// ---------- Chi tiết ----------

function goshuinSummary(g = {}) {
  const parts = [];
  if (g.avail === 'yes') parts.push('Có goshuin');
  if (g.avail === 'no') parts.push('Không có goshuin');
  if (g.open || g.close) parts.push(`Nhận ${g.open || '?'}–${g.close || '?'}`);
  if (g.fee) parts.push(fmtYen(g.fee));
  if (g.direct === 'yes') parts.push('viết trực tiếp');
  if (g.direct === 'no') parts.push('chỉ giấy rời');
  if (g.direct === 'varies') parts.push('viết trực tiếp tuỳ ngày');
  if (g.cashOnly) parts.push('chỉ tiền mặt');
  if (g.closedDays) parts.push(`nghỉ: ${g.closedDays}`);
  return parts.join(', ');
}

/** Hai "ga liền kề": nơi bạn đến lần đầu ngay trước và ngay sau nơi này. */
function neighbours(place, db, idx) {
  const order = db.places.map((p) => ({ p, first: idx.firstVisit(p.id) })).filter((x) => x.first)
    .sort((a, b) => a.first.localeCompare(b.first) || (a.p.createdAt || '').localeCompare(b.p.createdAt || ''));
  const i = order.findIndex((x) => x.p.id === place.id);
  if (i < 0) return { prev: null, next: null, pos: 0, total: order.length };
  return { prev: order[i - 1]?.p || null, next: order[i + 1]?.p || null, pos: i + 1, total: order.length };
}

export function detailView({ id }) {
  const db = store.snapshot();
  const place = store.get('places', id);
  if (!place) {
    return { title: 'Địa điểm', tab: 'places', back: '#/places', body: emptyState('Không tìm thấy địa điểm', 'Có thể nó đã bị xoá.', html`<a class="btn" href="#/places">Về danh sách</a>`) };
  }
  const idx = buildIndex(db);
  const cat = category(place.category);
  const visits = (idx.visitsByPlace.get(place.id) || []).slice().reverse();
  const items = db.items.filter((it) => it.placeId === place.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const nb = neighbours(place, db, idx);
  const routes = allRoutes(db.routes);
  const memberships = db.progress.filter((p) => p.placeId === place.id).map((p) => ({ p, route: routes.find((r) => r.id === p.routeId) })).filter((x) => x.route);
  const reminders = db.reminders.filter((r) => r.placeId === place.id);
  const trips = new Map(db.trips.map((t) => [t.id, t]));
  const mapsUrl = gmapsPlaceUrl(place, [place.name, place.city].filter(Boolean).join(' '));
  const g = goshuinSummary(place.goshuin);
  const now = today();
  const seasons = placeSeasons(place, now);
  const sun = hasPos(place) ? sunTimes(now, place.lat, place.lng) : null;
  const crowd = crowdLevel(now, place);
  const fee = place.fee === '' || place.fee == null ? null : Number(place.fee);
  // Ảnh mới nhất của từng mùa, để so cùng một nơi qua bốn mùa.
  const bySeason = new Map();
  for (const v of visits) if (v.photoIds?.[0] && !bySeason.has(seasonOf(v.date))) bySeason.set(seasonOf(v.date), { id: v.photoIds[0], date: v.date });
  const firstPhoto = visits.find((v) => v.photoIds?.[0]);

  const info = [
    ['Loại', `${cat.vi} (${cat.ja})`],
    ['Khu vực', joinText([pref(place.pref) ? `${pref(place.pref).romaji} (${prefShortJa(place.pref)})` : '', place.city], ', ')],
    ['Đánh giá', place.rating ? stars(place.rating) : ''],
    ['Thẻ', place.tags?.length ? html`<span class="tags">${place.tags.map((t) => html`<span class="tag">${t}</span>`)}</span>` : ''],
    ['Tông phái', place.sect],
    ['Vị được thờ', place.deity],
    ['Thường cầu về', place.benefits],
    ['Goshuin', g],
    ['Vé vào cửa', fee === 0 ? 'Miễn phí' : fee ? fmtYen(fee) : ''],
    ['Giờ mở cửa', joinText([joinText([place.openFrom, place.openTo], '–'), place.closedDays ? `nghỉ ${place.closedDays}` : ''], ', ')],
    ['Mùa đẹp', seasons.length ? html`${seasons.map((x) => html`<span class="season-line">${x.label}: ${fmtDayMonth(x.start)} – ${fmtDayMonth(x.end)} ${x.active ? html`<span class="tag hot">đang mùa, còn ${x.daysLeft} ngày</span>` : html`<span class="tag">${x.daysUntil} ngày nữa</span>`}</span>`)}` : ''],
    ['Hôm nay', joinText([sun ? `mặt trời mọc ${sun.sunrise}, lặn ${sun.sunset}` : '', `dự đoán ${crowd.label.toLowerCase()}`], ' / ')],
    ['Tham quan dự kiến', place.stayMin ? `${place.stayMin} phút` : ''],
    ['Trang web', /^https?:\/\//i.test(place.url || '') ? html`<a href="${place.url}" target="_blank" rel="noopener noreferrer">${place.url.replace(/^https?:\/\//i, '')}</a>` : ''],
    ['Ghi chú', place.notes],
  ].filter(([, v]) => v);

  const body = html`<div class="stack-lg">
    <div class="sign g-${cat.group}${isFaith(place.category) ? ' sign-mincho' : ''}">
      ${firstPhoto ? html`<div class="sign-photo photo">${photoImg(firstPhoto.photoIds[0], 'full', `Ảnh ${place.name}`)}</div>` : ''}
      <div class="sign-main">
        ${place.reading ? html`<p class="sign-reading">${place.reading}</p>` : ''}
        <h2 class="sign-name ja">${place.name}</h2>
        <p class="sign-sub">${joinText([place.alias, prefShortJa(place.pref), cat.vi], ' / ')}</p>
      </div>
      <div class="sign-adj">
        ${nb.prev ? html`<a href="#/places/${nb.prev.id}" aria-label="Nơi đến trước đó: ${nb.prev.name}">${icon('back', 14)}<span>${nb.prev.name}</span></a>` : html`<span></span>`}
        <span class="here">${visits.length ? `Nơi thứ ${nb.pos}/${nb.total}` : 'Muốn đi'}</span>
        ${nb.next ? html`<a class="to-next" href="#/places/${nb.next.id}" aria-label="Nơi đến sau đó: ${nb.next.name}"><span>${nb.next.name}</span>${icon('next', 14)}</a>` : html`<span></span>`}
      </div>
    </div>

    <div class="stack" style="--gap:8px">
      <button type="button" class="btn btn-primary btn-block" data-act="today">${icon('check', 18)}<span>Đã đến hôm nay</span></button>
      <div class="btn-row">
        <button type="button" class="btn grow" data-act="visit">${icon('calendar', 18)}<span>Ghi ngày khác</span></button>
        ${mapsUrl ? html`<a class="btn grow" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">${icon('nav', 18)}<span>Dẫn đường</span></a>` : ''}
      </div>
    </div>
    ${place.wish ? html`<p class="notice">Nơi này đang nằm trong danh sách muốn đi${visits.length ? ' lại' : ''}. <button type="button" class="linklike" data-act="unwish">Bỏ khỏi danh sách</button></p>`
      : html`<p><button type="button" class="linklike small" data-act="wish">${icon('heart', 14)} Thêm vào danh sách muốn đi${visits.length ? ' lại' : ''}</button></p>`}

    ${info.length ? html`<dl class="kv plate">${info.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>` : ''}
    ${hasPos(place) ? html`<div class="map small" id="pd-map" aria-label="Vị trí trên bản đồ"></div>` : html`<p class="lede small">Chưa đặt vị trí trên bản đồ. Bấm Sửa để đặt.</p>`}

    <section>
      <div class="section-head"><h2>Lượt ghé (${visits.length})</h2></div>
      ${visits.length ? html`<ul class="list">${visits.map((v) => html`<li class="row" style="align-items:flex-start">
        <span class="row-main vstack">
          <span class="row-title">${fmtDateLong(v.date)}${v.time ? html` <span class="reading">${v.time}</span>` : ''}</span>
          ${v.companions || v.cost || trips.get(v.tripId) ? html`<span class="row-meta">${joinHtml([
            v.companions ? `cùng ${v.companions}` : '', v.cost ? fmtYen(v.cost) : '',
            trips.get(v.tripId) ? html`<a href="#/trips/${v.tripId}">chuyến ${trips.get(v.tripId).name}</a>` : '',
          ], ' / ')}</span>` : ''}
          ${v.notes ? html`<span style="white-space:pre-line">${v.notes}</span>` : ''}
          ${v.photoIds?.length ? html`<span class="photo-strip">${v.photoIds.map((pid) => html`<button type="button" class="photo" data-act="photo" data-id="${pid}" aria-label="Xem ảnh">${photoImg(pid)}</button>`)}</span>` : ''}
        </span>
        <span class="row-end"><button type="button" class="icon-btn" data-act="edit-visit" data-id="${v.id}" aria-label="Sửa lượt ghé ngày ${fmtDate(v.date)}">${icon('edit', 18)}</button></span>
      </li>`)}</ul>` : emptyState('Chưa có lượt ghé nào', 'Khi đến nơi, bấm “Đã đến hôm nay”.')}
    </section>

    ${bySeason.size >= 2 ? html`<section>
      <div class="section-head"><h2>Cùng một nơi qua các mùa</h2></div>
      <div class="season-compare">${['spring', 'summer', 'autumn', 'winter'].filter((k) => bySeason.has(k)).map((k) => html`<button type="button" class="photo" data-act="photo" data-id="${bySeason.get(k).id}" aria-label="Ảnh ${SEASON_NAMES[k].toLowerCase()}">${photoImg(bySeason.get(k).id)}<span class="cap">${SEASON_NAMES[k]} ${bySeason.get(k).date.slice(0, 4)}</span></button>`)}</div>
    </section>` : ''}

    ${firstPhoto || hasPos(place) ? html`<div class="btn-row">
      ${firstPhoto ? html`<button type="button" class="btn btn-sm" data-act="postcard">${icon('image', 18)}<span>Làm postcard</span></button>` : ''}
      ${hasPos(place) ? html`<a class="btn btn-sm" href="#/tools?lat=${place.lat}&lng=${place.lng}&label=${encodeURIComponent(place.name)}">${icon('info', 18)}<span>Thời tiết và tiện ích quanh đây</span></a>` : ''}
    </div>` : ''}

    <section>
      <div class="section-head"><h2>Goshuin và vật sưu tầm (${items.length})</h2><button type="button" class="linklike" data-act="add-item">Thêm</button></div>
      ${items.length ? html`<div class="photo-grid">${items.map((it) => itemTile(it))}</div>` : html`<p class="lede small">Chưa có gì. ${isFaith(place.category) ? 'Nhận goshuin xong thì thêm vào đây.' : 'Dấu, thẻ, gojōin… của nơi này sẽ hiện ở đây.'}</p>`}
    </section>

    ${memberships.length || reminders.length ? html`<section>
      <div class="section-head"><h2>Liên quan</h2></div>
      <ul class="list">
        ${memberships.map(({ p, route }) => html`<li><a class="row" href="#/temple/routes/${route.id}"><span class="badge sm g-faith">${route.numbered ? p.no : '巡'}</span><span class="row-main"><span class="row-title">${route.name}${route.numbered ? `, điểm số ${p.no}` : ''}</span><span class="row-meta">ghi nhận ${fmtDate(p.date)}</span></span></a></li>`)}
        ${reminders.map((r) => html`<li><a class="row" href="#/temple/reminders"><span class="badge sm off">${icon('calendar', 14)}</span><span class="row-main"><span class="row-title">${r.title}</span><span class="row-meta">Lịch nhắc</span></span></a></li>`)}
      </ul>
    </section>` : ''}
  </div>`;

  return {
    title: place.name,
    tab: 'places',
    back: '#/places',
    top: html`<button type="button" class="icon-btn" data-act="edit" aria-label="Sửa địa điểm">${icon('edit')}</button>`,
    body,
    actions: {
      today: () => quickVisit(place.id),
      visit: () => openVisitForm(place.id),
      'edit-visit': (el) => openVisitForm(place.id, store.get('visits', el.dataset.id)),
      edit: async () => {
        const res = await openPlaceForm(place);
        if (res?.deleted) location.hash = '#/places';
      },
      wish: async () => {
        await store.save('places', { ...place, wish: true });
        toast('Đã thêm vào danh sách muốn đi.');
      },
      unwish: async () => {
        await store.save('places', { ...place, wish: false });
        toast('Đã bỏ khỏi danh sách muốn đi.');
      },
      photo: (el) => viewPhoto(el.dataset.id, place.name),
      postcard: (el) => busy(el, () => openPostcard({ photoId: firstPhoto.photoIds[0], title: place.name, subtitle: joinText([place.reading, prefShortJa(place.pref)], ' / '), date: firstPhoto.date })),
      'add-item': () => openItemForm(null, { placeId: place.id, kind: place.category === 'castle' ? 'gojoin' : 'goshuin' }),
      item: (el) => openItem(el.dataset.id),
    },
    mount: (root) => {
      const el = $('#pd-map', root);
      if (!el) return null;
      const map = createMap(el, { center: [place.lat, place.lng], zoom: 15 });
      if (!map) return null;
      map.scrollWheelZoom.disable();
      globalThis.L.marker([place.lat, place.lng], { icon: placeIcon(place, { visited: visits.length > 0 }), title: place.name }).addTo(map);
      return () => map.remove();
    },
  };
}

export const kindName = (id) => byId(KINDS, id)?.name || 'Vật sưu tầm';
