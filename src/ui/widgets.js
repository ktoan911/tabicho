// Thành phần dùng lại: huy hiệu loại địa điểm, dòng địa điểm, chọn ảnh, chọn địa điểm, chọn vị trí.

import { html, raw, icon, $, joinText } from '../dom.js';
import { category, CATEGORIES } from '../models.js';
import { prefName, PREFS } from '../data/prefectures.js';
import { matches } from '../lib/text.js';
import { fmtDate } from '../lib/dates.js';
import { hasPos, validLatLng, inJapan } from '../lib/geo.js';
import { importImage } from '../lib/image.js';
import { searchPlaces, reverseGeocode } from '../lib/geocode.js';
import * as store from '../store.js';
import { openSheet, closeSheet, photoImg, hydratePhotos, reportError, stars, busy, currentPosition, rerender } from './core.js';
import { createMap, placeIcon } from './map.js';

/** Huy hiệu tròn có biểu tượng của loại địa điểm; viền đứt = còn trong danh sách muốn đi. */
export function catBadge(catId, { visited = true, size = '' } = {}) {
  const c = category(catId);
  return html`<span class="badge ${size} g-${c.group}${visited ? '' : ' wish'}" title="${c.vi}" aria-hidden="true">${icon(c.icon, size === 'sm' ? 15 : 19)}</span>`;
}

export const prefOptions = (emptyLabel = 'Chưa chọn') => [['', emptyLabel], ...PREFS.map((p) => [p.code, `${p.romaji} (${p.ja})`])];
export const categoryOptions = () => CATEGORIES.map((c) => [c.id, `${c.vi} (${c.ja})`]);

/** Một dòng địa điểm trong danh sách. `idx` là chỉ mục từ stats.buildIndex. */
export function placeRow(place, idx, { extra = '', href = `#/places/${place.id}`, title = '' } = {}) {
  const count = idx.visitCount(place.id);
  const last = idx.lastVisit(place.id);
  const meta = joinText([
    place.pref ? prefName(place.pref) : '',
    count ? `ghé ${fmtDate(last)}${count > 1 ? ` (${count} lần)` : ''}` : 'chưa đến',
  ], ' / ');
  return html`<li><a class="row" href="${href}">
    ${catBadge(place.category, { visited: count > 0 })}
    <span class="row-main">
      <span class="row-title">${title || place.name}${!title && place.reading ? html`<span class="reading">${place.reading}</span>` : ''}</span>
      <span class="row-meta">${meta}${extra ? html` / ${extra}` : ''}</span>
    </span>
    <span class="row-end">${stars(place.rating)}${place.wish ? html`<span class="tag hot">muốn đi</span>` : ''}</span>
  </a></li>`;
}

// ---------- Chọn ảnh ----------

/**
 * Gắn bộ chọn ảnh vào `host`. Ảnh mới được lưu ngay vào kho ảnh; nếu form bị huỷ thì gọi rollback()
 * để xoá, nếu form được lưu thì gọi commit() để xoá những ảnh người dùng đã gỡ.
 * @param {HTMLElement} host
 * @param {string[]} initialIds
 * @param {{max?: number, onMeta?: (meta: {takenAt, takenTime, lat, lng}) => void}} opts
 */
export function createPhotoPicker(host, initialIds = [], opts = {}) {
  const max = opts.max ?? 12;
  let ids = [...initialIds];
  const added = new Set();
  const removed = new Set();

  const render = () => {
    host.innerHTML = html`<div class="thumbs">
      ${ids.map((id) => html`<div class="thumb photo">${photoImg(id, 'thumb', 'Ảnh đã chọn')}<button type="button" data-remove="${id}" aria-label="Gỡ ảnh">${icon('x', 16)}</button></div>`)}
      ${ids.length < max ? html`<label class="add">${icon('camera')}<span>Thêm ảnh</span><input type="file" accept="image/*" multiple class="sr"></label>` : ''}
    </div>`.s;
    hydratePhotos(host);
  };

  host.classList.add('photo-picker');
  host.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    const id = btn.dataset.remove;
    ids = ids.filter((x) => x !== id);
    if (added.has(id)) {
      added.delete(id);
      store.deletePhotos([id]).catch(() => {});
    } else removed.add(id);
    host.closest('form')?.setAttribute('data-dirty', '1');
    render();
  });
  host.addEventListener('change', async (e) => {
    const input = e.target.closest('input[type=file]');
    if (!input || !input.files?.length) return;
    const files = [...input.files].slice(0, max - ids.length);
    const label = input.closest('.add');
    label?.classList.add('is-busy');
    try {
      for (const file of files) {
        const img = await importImage(file);
        const id = await store.addPhoto(img);
        ids.push(id);
        added.add(id);
        opts.onMeta?.(img);
      }
    } catch (err) {
      reportError(err);
    }
    host.closest('form')?.setAttribute('data-dirty', '1');
    render();
  });
  render();

  return {
    ids: () => [...ids],
    /** Thêm một ảnh đã có sẵn trong kho (ví dụ ảnh vừa dùng để AI đọc). */
    add(id) {
      ids.push(id);
      added.add(id);
      render();
    },
    async commit() {
      await store.deletePhotos([...removed]);
      added.clear();
      removed.clear();
    },
    async rollback() {
      await store.deletePhotos([...added]);
      added.clear();
    },
  };
}

// ---------- Chọn địa điểm đã có (hoặc gõ tên tự do) ----------

/**
 * Mở danh sách địa điểm để chọn.
 * @returns {Promise<{placeId: string}|{name: string}|{create: string}|undefined>}
 */
export function pickPlace({ title = 'Chọn địa điểm', allowFreeText = true, allowCreate = true, filter = null } = {}) {
  const visits = store.all('visits');
  const lastByPlace = new Map();
  for (const v of visits) if (!lastByPlace.has(v.placeId) || v.date > lastByPlace.get(v.placeId)) lastByPlace.set(v.placeId, v.date);
  const places = store.all('places').filter((p) => !filter || filter(p))
    .sort((a, b) => (lastByPlace.get(b.id) || '').localeCompare(lastByPlace.get(a.id) || '') || a.name.localeCompare(b.name, 'ja'));

  const list = (q) => {
    const hits = places.filter((p) => matches(q, [p.name, p.reading, p.alias, ...(p.tags || [])])).slice(0, 60);
    const name = q.trim();
    return html`
      ${hits.map((p) => html`<li><button type="button" class="row" data-act="choose" data-id="${p.id}">
        ${catBadge(p.category, { visited: lastByPlace.has(p.id), size: 'sm' })}
        <span class="row-main"><span class="row-title">${p.name}${p.reading ? html`<span class="reading">${p.reading}</span>` : ''}</span>
        <span class="row-meta">${joinText([p.pref ? prefName(p.pref) : '', lastByPlace.has(p.id) ? `ghé ${fmtDate(lastByPlace.get(p.id))}` : 'chưa đến'], ' / ')}</span></span>
      </button></li>`)}
      ${name && allowCreate ? html`<li><button type="button" class="row" data-act="create">${icon('plus')}<span class="row-main"><span class="row-title">Tạo địa điểm mới “${name}”</span><span class="row-meta">Thêm vào sổ rồi chọn luôn</span></span></button></li>` : ''}
      ${name && allowFreeText ? html`<li><button type="button" class="row" data-act="free">${icon('edit')}<span class="row-main"><span class="row-title">Chỉ ghi tên “${name}”</span><span class="row-meta">Không tạo địa điểm trong sổ</span></span></button></li>` : ''}
      ${!hits.length && !name ? html`<li class="row"><span class="row-meta">Chưa có địa điểm nào. Gõ tên để tạo mới.</span></li>` : ''}`;
  };

  return openSheet({
    title,
    tall: true,
    body: html`<div class="stack">
      <div class="search">${icon('search')}<input type="search" id="pp-q" placeholder="Tìm theo tên, romaji, kana…" data-input="filter" autocomplete="off" autofocus></div>
      <ul class="list" id="pp-list">${list('')}</ul>
    </div>`,
    actions: {
      filter: (el) => {
        $('#pp-list', el.closest('.sheet')).innerHTML = list(el.value).s;
      },
      choose: (el) => closeSheet({ placeId: el.dataset.id }),
      create: (el) => closeSheet({ create: $('#pp-q', el.closest('.sheet')).value.trim() }),
      free: (el) => closeSheet({ name: $('#pp-q', el.closest('.sheet')).value.trim() }),
    },
  });
}

/**
 * Trường "địa điểm" trong form: hai input ẩn (placeId, placeName) và nút chọn.
 * Gắn hành vi bằng wirePlaceField(sheetEl, { onCreate }).
 */
export function placeField({ placeId = null, placeName = '', label = 'Địa điểm', required = false } = {}) {
  const p = store.get('places', placeId);
  const shown = p ? p.name : placeName;
  return html`<div class="field full" data-place-field>
    <span class="label">${label}${required ? html`<span class="req" aria-hidden="true"> *</span>` : ''}</span>
    <input type="hidden" name="placeId" value="${p ? p.id : ''}">
    <input type="hidden" name="placeName" value="${p ? '' : placeName}">
    <div class="place-pick">
      <span class="chosen${shown ? '' : ' none'}" data-place-label>${shown || 'Chưa chọn'}</span>
      <button type="button" class="btn" data-place-choose>${shown ? 'Đổi' : 'Chọn'}</button>
    </div>
  </div>`;
}

/**
 * @param {HTMLElement} root
 * @param {{createPlace: (name: string) => Promise<object|null>, onChange?: (place: object|null, name: string) => void}} opts
 */
export function wirePlaceField(root, opts) {
  const box = $('[data-place-field]', root);
  if (!box) return { set: () => {} };
  const set = (place, name = '') => {
    box.querySelector('[name=placeId]').value = place ? place.id : '';
    box.querySelector('[name=placeName]').value = place ? '' : name;
    const label = box.querySelector('[data-place-label]');
    label.textContent = place ? place.name : name || 'Chưa chọn';
    label.classList.toggle('none', !place && !name);
    box.querySelector('[data-place-choose]').textContent = place || name ? 'Đổi' : 'Chọn';
    box.closest('form')?.setAttribute('data-dirty', '1');
    opts.onChange?.(place, name);
  };
  box.querySelector('[data-place-choose]').addEventListener('click', async () => {
    try {
      const res = await pickPlace({});
      if (!res) return;
      if (res.placeId) set(store.get('places', res.placeId));
      else if (res.name) set(null, res.name);
      else if (res.create) {
        const place = await opts.createPlace(res.create);
        if (place) set(place);
      }
    } catch (err) {
      reportError(err);
    }
  });
  return { set };
}

// ---------- Chọn vị trí trên bản đồ ----------

/**
 * Mở bản đồ để đặt vị trí: tìm theo tên, dùng vị trí hiện tại hoặc chạm vào bản đồ.
 * @param {{lat?: number|null, lng?: number|null, query?: string, title?: string}} init
 * @returns {Promise<{lat: number, lng: number, pref: number|null, city: string, name: string}|undefined>}
 */
export function pickLocation(init = {}) {
  let chosen = validLatLng(init.lat, init.lng) ? { lat: init.lat, lng: init.lng, pref: null, city: '', name: '' } : null;
  let map = null;
  let marker = null;

  const setPoint = (p, { move = true } = {}) => {
    chosen = { pref: null, city: '', name: '', ...p };
    const sheet = document.querySelector('.sheet [data-loc-out]')?.closest('.sheet');
    if (!sheet) return;
    $('[data-loc-out]', sheet).textContent = `${chosen.lat.toFixed(5)}, ${chosen.lng.toFixed(5)}${chosen.city ? `, ${chosen.city}` : ''}${inJapan(chosen) ? '' : ' (ngoài Nhật Bản)'}`;
    $('[data-act=use]', sheet).disabled = false;
    if (map) {
      const L = globalThis.L;
      if (marker) marker.setLatLng([chosen.lat, chosen.lng]);
      else {
        marker = L.marker([chosen.lat, chosen.lng], { draggable: true, icon: placeIcon({ category: init.category || 'other' }) }).addTo(map);
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          setPoint({ lat: ll.lat, lng: ll.lng }, { move: false });
        });
      }
      if (move) map.setView([chosen.lat, chosen.lng], Math.max(map.getZoom(), 15));
    }
  };

  return openSheet({
    title: init.title || 'Đặt vị trí',
    tall: true,
    body: html`<div class="stack">
      <form class="place-pick" data-submit="search">
        <input type="search" name="q" value="${init.query || ''}" placeholder="Tên địa điểm hoặc địa chỉ" aria-label="Tìm địa danh" autocomplete="off">
        <button class="btn" type="submit">${icon('search')}<span>Tìm</span></button>
      </form>
      <ul class="list" data-loc-results hidden></ul>
      <div class="map small" data-loc-map></div>
      <div class="loc-line">
        <button type="button" class="btn btn-sm" data-act="here">${icon('locate', 18)}<span>Vị trí hiện tại</span></button>
        <output data-loc-out>${chosen ? `${chosen.lat.toFixed(5)}, ${chosen.lng.toFixed(5)}` : 'Chạm vào bản đồ để đặt ghim'}</output>
      </div>
      <p class="hint">Tra cứu địa danh dùng dữ liệu OpenStreetMap (Nominatim) và cần có mạng.</p>
      <div class="btn-row end">
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="button" class="btn btn-primary" data-act="use"${chosen ? '' : raw(' disabled')}>Dùng vị trí này</button>
      </div>
    </div>`,
    onMount: (el) => {
      map = createMap($('[data-loc-map]', el), chosen ? { center: [chosen.lat, chosen.lng], zoom: 15 } : {});
      if (map) {
        map.on('click', (e) => setPoint({ lat: e.latlng.lat, lng: e.latlng.lng }, { move: false }));
        setTimeout(() => map.invalidateSize(), 220);
        if (chosen) setPoint(chosen, { move: false });
      }
      return () => map?.remove();
    },
    actions: {
      search: async (form) => {
        const q = form.elements.q.value.trim();
        if (!q) return;
        const listEl = $('[data-loc-results]', form.closest('.sheet'));
        await busy(form.querySelector('button'), async () => {
          const results = await searchPlaces(q);
          listEl.hidden = false;
          listEl._results = results;
          listEl.innerHTML = results.length
            ? html`${results.map((r, i) => html`<li><button type="button" class="row" data-act="result" data-i="${i}">
                ${icon('pin')}<span class="row-main"><span class="row-title">${r.name || r.displayName.split(',')[0]}</span><span class="row-meta">${r.displayName}</span></span>
              </button></li>`)}`.s
            : '<li class="row"><span class="row-meta">Không tìm thấy. Thử tên tiếng Nhật hoặc thêm tên thành phố.</span></li>';
        });
      },
      result: (el) => {
        const listEl = el.closest('[data-loc-results]');
        const r = listEl._results?.[Number(el.dataset.i)];
        if (!r) return;
        setPoint(r);
        listEl.hidden = true;
      },
      here: async (el) => {
        await busy(el, async () => {
          const pos = await currentPosition();
          setPoint({ lat: pos.lat, lng: pos.lng });
        });
      },
      use: async (el) => {
        if (!chosen) return;
        // Bổ sung tỉnh/thành phố nếu chưa có (cần mạng; lỗi thì bỏ qua).
        if (!chosen.pref && navigator.onLine !== false) {
          await busy(el, async () => {
            try {
              const r = await reverseGeocode(chosen.lat, chosen.lng);
              if (r) chosen = { ...chosen, pref: r.pref, city: chosen.city || r.city, name: chosen.name || r.name };
            } catch { /* không có mạng thì thôi */ }
          });
        }
        closeSheet({ ...chosen, lat: Math.round(chosen.lat * 1e6) / 1e6, lng: Math.round(chosen.lng * 1e6) / 1e6 });
      },
    },
  });
}

/** Dòng tóm tắt toạ độ cho form. */
export function posText(p) {
  return hasPos(p) ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : 'Chưa đặt';
}


// ---------- Bộ lọc gập lại sau một nút ----------

/** Các ô lọc đang mở không: theo lần bấm gần nhất, chưa bấm thì mở khi đang có lọc. */
export const filterOpen = (ui, active) => ui.filters ?? !!active;

export const filterButton = (ui, active) => html`<button type="button" class="icon-btn filter-btn${active ? ' on' : ''}" data-act="filters" aria-expanded="${String(filterOpen(ui, active))}" aria-label="Bộ lọc${active ? ', đang lọc' : ''}">${icon('filter', 20)}</button>`;

export function toggleFilters(ui, active) {
  ui.filters = !filterOpen(ui, active);
  rerender();
}
