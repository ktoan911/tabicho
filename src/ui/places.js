// Địa điểm: danh sách mọi nơi đã đến và muốn đi, và trang chi tiết.

import { html, raw, icon, $, joinText, joinHtml } from '../dom.js';
import { category, CATEGORIES, isFaith } from '../models.js';
import { prefShortJa, pref, PREFS } from '../data/prefectures.js';
import { matches, fmtYen } from '../lib/text.js';
import { fmtDate, fmtDateLong, yearOf } from '../lib/dates.js';
import { hasPos, sortByDistance, fmtDistance } from '../lib/geo.js';
import { buildIndex, yearsWithData } from '../lib/stats.js';
import { gmapsPlaceUrl } from '../lib/planner.js';
import * as store from '../store.js';
import { rerender, emptyState, stars, photoImg, viewPhoto, toast, currentPosition, reportError } from './core.js';
import { placeRow } from './widgets.js';
import { createMap, placeIcon } from './map.js';
import { openPlaceForm, openVisitForm, quickVisit } from './place-form.js';
import { openItemForm, openItem, itemTile } from './items.js';
import { nearbyPlaces } from './tools.js';
import { nearRow, addStops, openAiSuggest } from './planner.js';

const ui = { q: '', status: 'all', category: '', pref: '', year: '', sort: 'recent', near: null };

let lastQuery = '';

function applyQuery(query) {
  const key = JSON.stringify(query);
  if (key === lastQuery) return;
  lastQuery = key;
  if (query.pref) ui.pref = String(query.pref);
  if (query.cat) ui.category = String(query.cat);
  if (query.status) ui.status = String(query.status);
}

function filtered(db, idx) {
  const year = ui.year ? Number(ui.year) : null;
  let list = db.places.filter((p) => {
    const visited = idx.visited(p.id);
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
  if (!db.places.length) {
    return emptyState('Chưa có địa điểm nào', 'Thêm nơi bạn đã đến hoặc muốn đi.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('plus', 18)}<span>Thêm địa điểm</span></button>`);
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

  const body = html`<div class="stack">
    <div class="toolbar">
      <div class="search">${icon('search')}<input type="search" value="${ui.q}" placeholder="Tìm tên, romaji, kana, thẻ…" aria-label="Tìm địa điểm" data-input="q" autocomplete="off"></div>
      <div class="seg" role="group" aria-label="Trạng thái">${segBtn('status', 'all', ui.status, 'Tất cả')}${segBtn('status', 'visited', ui.status, 'Đã đến')}${segBtn('status', 'wish', ui.status, 'Muốn đi')}</div>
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
        <select aria-label="Sắp xếp" data-change="sort">
          ${[['recent', 'Ghé gần đây'], ['name', 'Theo tên'], ['rating', 'Đánh giá cao'], ['near', 'Gần tôi']].map(([v, l]) => html`<option value="${v}"${ui.sort === v ? raw(' selected') : ''}>${l}</option>`)}
        </select>
      </div>
    </div>
    <div id="pl-result" class="stack">${resultHtml(db, idx)}</div>
  </div>
  <button type="button" class="fab" data-act="add">${icon('plus')}<span>Địa điểm</span></button>`;

  const refresh = () => {
    const now = store.snapshot();
    $('#pl-result').innerHTML = resultHtml(now, buildIndex(now)).s;
  };
  const setAnd = (key) => (el) => {
    ui[key] = el.dataset.v ?? el.value;
    rerender();
  };

  return {
    title: 'Địa điểm',
    tab: 'home',
    back: '#/home',
    body,
    actions: {
      q: (el) => {
        ui.q = el.value;
        refresh();
      },
      status: setAnd('status'),
      category: setAnd('category'),
      pref: setAnd('pref'),
      year: setAnd('year'),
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
        Object.assign(ui, { q: '', status: 'all', category: '', pref: '', year: '' });
        rerender();
      },
      add: async () => {
        const p = await openPlaceForm(null, { status: ui.status === 'wish' ? 'wish' : 'visited', pref: ui.pref ? Number(ui.pref) : undefined });
        if (p && !p.deleted) location.hash = `#/places/${p.id}`;
      },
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
    return { title: 'Địa điểm', tab: 'home', back: '#/places', body: emptyState('Không tìm thấy địa điểm', 'Có thể nó đã bị xoá.', html`<a class="btn" href="#/places">Về danh sách</a>`) };
  }
  const idx = buildIndex(db);
  const cat = category(place.category);
  const visits = (idx.visitsByPlace.get(place.id) || []).slice().reverse();
  const items = db.items.filter((it) => it.placeId === place.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const nb = neighbours(place, db, idx);
  const trips = new Map(db.trips.map((t) => [t.id, t]));
  const mapsUrl = gmapsPlaceUrl(place, [place.name, place.city].filter(Boolean).join(' '));
  const g = goshuinSummary(place.goshuin);
  const foods = (db.foods || []).filter((x) => !x.wish && x.placeId === place.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const near = hasPos(place) ? nearbyPlaces(place, 15).filter((x) => x.item.id !== place.id).slice(0, 4) : [];
  const fee = place.fee === '' || place.fee == null ? null : Number(place.fee);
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
    ['Đẹp vì', place.bestNote],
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
        <button type="button" class="btn grow" data-act="plan" data-key="p:${place.id}">${icon('route', 18)}<span>Vào thứ tự đi</span></button>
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

    ${foods.length ? html`<section>
      <div class="section-head"><h2>Món đã ăn ở đây</h2></div>
      <ul class="list">${foods.map((x) => html`<li><a class="row" href="#/diary?t=food"><span class="badge">食</span><span class="row-main"><span class="row-title">${x.name}</span><span class="row-meta">${fmtDate(x.date)}</span></span><span class="row-end">${stars(x.taste)}</span></a></li>`)}</ul>
    </section>` : ''}

    <section>
      <div class="section-head"><h2>Goshuin (${items.length})</h2><button type="button" class="linklike" data-act="add-item">Thêm</button></div>
      ${items.length ? html`<div class="photo-grid">${items.map((it) => itemTile(it))}</div>` : html`<p class="lede small">Chưa có gì. ${isFaith(place.category) ? 'Nhận goshuin xong thì thêm vào đây.' : 'Dấu và gojōin của nơi này sẽ hiện ở đây.'}</p>`}
    </section>

    ${near.length ? html`<section>
      <div class="section-head"><h2>Đi tiếp gần đó</h2></div>
      <ul class="list">${near.map((x) => nearRow(x, idx))}</ul>
    </section>` : ''}
    ${hasPos(place) || place.pref ? html`<button type="button" class="btn btn-block" data-act="suggest">${icon('spark', 18)}<span>Nhờ AI tìm nơi gần đây</span></button>` : ''}
  </div>`;

  return {
    title: place.name,
    tab: 'home',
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
      plan: (el) => addStops([el.dataset.key]),
      suggest: () => openAiSuggest({ request: 'Nơi đáng ghé tiếp theo', around: joinText([place.name, place.city], ' '), km: 15 }),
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
