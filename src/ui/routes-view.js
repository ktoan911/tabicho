// Hành hương: danh sách tuyến, sơ đồ tuyến dạng "đường tàu", bản đồ điểm còn thiếu, ghi nhận từng điểm.

import { html, icon, $, joinText } from '../dom.js';
import { prefShortJa } from '../data/prefectures.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { distanceKm, hasPos } from '../lib/geo.js';
import { allRoutes, findRoute, routeProgress, stationPos, stationKey, parseStationLines, stationLines } from '../lib/routes.js';
import { gmapsPlaceUrl } from '../lib/planner.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, progressBar, rerender } from './core.js';
import { pickLocation } from './widgets.js';
import { createMap, stationIcon, popupHtml, fitTo, mapAvailable } from './map.js';

const ui = { filter: 'all', mode: 'list' };
const KIND = [['temple', 'Chùa'], ['shrine', 'Đền'], ['mixed', 'Cả chùa và đền']];

const stationLabel = (route, s) => (route.numbered ? String(s.no) : '巡');
const overrides = () => store.getMeta('stationLoc', {});

function guessCategory(route, station) {
  if (route.kind === 'temple' || route.kind === 'shrine') return route.kind;
  return /神社|大社|神宮|八幡宮|天満宮|稲荷|宮$/.test(station.name) ? 'shrine' : 'temple';
}

/** Tìm địa điểm đã có trong sổ ứng với một trạm: cùng tên và (cùng chỗ nếu có toạ độ, hoặc cùng tỉnh). */
function matchPlace(route, station) {
  const pos = stationPos(route.id, station, overrides());
  const bare = station.name.replace(/[（(].*?[）)]/g, '').trim();
  return store.all('places').find((p) => {
    const pn = p.name.replace(/[（(].*?[）)]/g, '').trim();
    if (pn !== bare && p.name !== station.name) return false;
    if (pos && hasPos(p)) return distanceKm(pos, p) < 0.6;
    return !!station.pref && p.pref === station.pref;
  }) || null;
}

/**
 * Ghi nhận (hoặc xem / bỏ ghi nhận) một điểm của tuyến.
 * Khi ghi nhận: tạo địa điểm nếu chưa có, ghi lượt ghé, tuỳ chọn thêm goshuin.
 */
export function openStationCheck(routeId, no) {
  const route = findRoute(routeId, store.all('routes'));
  const station = route?.stations.find((s) => s.no === Number(no));
  if (!route || !station) return Promise.resolve();
  const key = stationKey(route.id, station.no);
  const done = store.get('progress', key);
  const pos = stationPos(route.id, station, overrides());
  const title = `${route.numbered ? `#${station.no} ` : ''}${station.name}`;
  const mapsUrl = gmapsPlaceUrl(pos || {}, [station.name, station.city, prefShortJa(station.pref)].filter(Boolean).join(' '));
  const headInfo = html`<p class="row-meta">${joinText([station.reading, prefShortJa(station.pref), station.city, station.note], ' / ')}</p>`;
  const locRow = html`<div class="loc-line">
    <button type="button" class="btn btn-sm" data-act="locate">${icon('pin', 18)}<span>${pos ? 'Sửa vị trí' : 'Tìm vị trí'}</span></button>
    ${mapsUrl ? html`<a class="btn btn-sm" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">${icon('nav', 18)}<span>Dẫn đường</span></a>` : ''}
    ${pos ? '' : html`<output>Chưa có vị trí trên bản đồ</output>`}
  </div>`;
  const locate = async () => {
    const res = await pickLocation({ ...(pos || {}), query: [station.name.replace(/[（(].*?[）)]/g, ''), station.city].filter(Boolean).join(' '), category: guessCategory(route, station), title: `Vị trí của ${station.name}` });
    if (!res) return;
    await store.setMeta('stationLoc', { ...overrides(), [key]: { lat: res.lat, lng: res.lng } });
    toast('Đã lưu vị trí của điểm này.');
    closeSheet();
    openStationCheck(routeId, no);
  };

  if (done) {
    const place = store.get('places', done.placeId);
    return openSheet({
      title,
      body: html`<div class="stack">
        ${headInfo}
        <p>Đã ghi nhận ngày <strong>${fmtDate(done.date)}</strong>${store.get('items', done.itemId) ? ', có goshuin' : ''}.</p>
        ${locRow}
        <div class="btn-row">
          ${place ? html`<a class="btn grow" href="#/places/${place.id}" data-act="go">Mở địa điểm</a>` : ''}
          <button type="button" class="btn btn-danger grow" data-act="undo">Bỏ ghi nhận</button>
        </div>
        <p class="hint">Bỏ ghi nhận chỉ gỡ dấu trên tuyến. Địa điểm, lượt ghé và goshuin vẫn được giữ.</p>
      </div>`,
      actions: {
        locate,
        go: (el) => {
          closeSheet();
          location.hash = el.getAttribute('href');
        },
        undo: async () => {
          await store.remove('progress', key);
          closeSheet();
          toast('Đã bỏ ghi nhận.');
        },
      },
    });
  }

  const existing = matchPlace(route, station);
  const lastFee = store.all('items').filter((it) => it.kind === 'goshuin' && it.fee).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]?.fee;
  const activeBooks = store.all('books').filter((b) => !b.finished);
  return openSheet({
    title,
    body: html`<form class="form" data-submit="save" novalidate>
      <div class="full stack">${headInfo}${locRow}</div>
      ${field({ name: 'date', label: 'Ngày đến', type: 'date', value: today(), required: true, max: today() })}
      ${field({ name: 'fee', label: 'Phí goshuin', type: 'number', value: existing?.goshuin?.fee || lastFee || '', suffix: 'yên', min: 0, step: 50, inputmode: 'numeric' })}
      ${field({ name: 'goshuin', label: 'Đã nhận goshuin ở đây', type: 'checkbox', value: true, full: true, hint: 'Thêm một goshuin vào bộ sưu tập; ảnh có thể bổ sung sau.' })}
      ${activeBooks.length ? field({ name: 'bookId', label: 'Ghi vào sổ', type: 'select', value: activeBooks.length === 1 ? activeBooks[0].id : '', options: [['', 'Không ghi vào sổ'], ...activeBooks.map((b) => [b.id, b.name])], full: true }) : ''}
      <p class="hint">${existing ? `Sẽ ghi lượt ghé cho “${existing.name}” đã có trong sổ.` : 'Sẽ tạo địa điểm này trong sổ và ghi một lượt ghé.'}</p>
      <div class="btn-row end">
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">${icon('check', 18)}<span>Ghi nhận</span></button>
      </div>
    </form>`,
    actions: {
      locate,
      save: async (form) => {
        const f = readForm(form);
        if (!isYmd(f.date) || f.date > today()) {
          formError(form, 'Chọn ngày đến (không ở tương lai).');
          return;
        }
        const entries = [];
        let placeId = existing?.id;
        if (!existing) {
          placeId = store.uid();
          entries.push(['places', {
            id: placeId, name: station.name, reading: station.reading, category: guessCategory(route, station), pref: station.pref || null, city: station.city || '',
            lat: pos?.lat ?? null, lng: pos?.lng ?? null, wish: false, tags: [route.name], goshuin: {},
            notes: station.note && route.id !== 'ichinomiya' ? station.note : '',
          }]);
        } else if (existing.wish) entries.push(['places', { ...existing, wish: false }]);
        if (!store.all('visits').some((v) => v.placeId === placeId && v.date === f.date)) entries.push(['visits', { placeId, date: f.date, photoIds: [] }]);
        let itemId = null;
        if (f.goshuin) {
          itemId = store.uid();
          entries.push(['items', { id: itemId, kind: 'goshuin', placeId, date: f.date, fee: f.fee, title: route.numbered ? `${route.ja || route.name} 第${station.no}番` : route.ja || route.name, bookId: f.bookId || null, page: null, photoIds: [] }]);
        }
        entries.push(['progress', { id: key, routeId: route.id, no: station.no, date: f.date, placeId, itemId }]);
        await store.saveMany(entries);
        form.dataset.dirty = '';
        closeSheet({ done: true });
        const after = routeProgress(route, store.all('progress'));
        toast(after.complete ? `Kết nguyện! Bạn đã đi hết ${after.total} điểm của ${route.name}.` : `Đã ghi nhận ${title} (${after.count}/${after.total}).`, { ms: after.complete ? 7000 : 3500 });
      },
    },
  });
}

function openRouteEditor(route = null) {
  const isNew = !route;
  const src = route ? store.get('routes', route.id) : null;
  return openSheet({
    title: isNew ? 'Tạo tuyến riêng' : 'Sửa tuyến',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên tuyến', value: src?.name, required: true, full: true, placeholder: 'Ví dụ: Thất Phúc Thần Asakusa' })}
      ${field({ name: 'ja', label: 'Tên tiếng Nhật', value: src?.ja, lang: 'ja', placeholder: '浅草名所七福神' })}
      ${field({ name: 'kind', label: 'Gồm', type: 'select', value: src?.kind || 'mixed', options: KIND })}
      ${field({ name: 'desc', label: 'Mô tả', value: src?.desc, full: true })}
      ${field({ name: 'stations', label: 'Các điểm của tuyến', type: 'textarea', value: stationLines(src?.stations), full: true, rows: 9, required: true, placeholder: '浅草寺 | Sensō-ji | 大黒天\n浅草神社 | Asakusa-jinja | 恵比寿', hint: 'Mỗi dòng một điểm: tên | cách đọc | ghi chú. Hai phần sau có thể bỏ.' })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá tuyến</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu tuyến</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        if (!(await confirmDialog(`Xoá tuyến “${src.name}” cùng tiến độ của nó? Địa điểm và goshuin vẫn được giữ.`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('routes', src.id);
        closeSheet({ deleted: true });
        toast('Đã xoá tuyến.');
      },
      save: async (form) => {
        const f = readForm(form);
        const parsed = parseStationLines(f.stations);
        if (!f.name) {
          formError(form, 'Cần có tên tuyến.');
          return;
        }
        if (!parsed.length) {
          formError(form, 'Cần ít nhất một điểm, mỗi dòng một điểm.');
          return;
        }
        // Giữ nguyên số hiệu (và vị trí đã lưu) của những điểm trùng tên để tiến độ không bị lệch.
        const old = (src?.stations || []).slice();
        let maxNo = old.reduce((m, s) => Math.max(m, s.no), 0);
        const stations = parsed.map((s) => {
          const i = old.findIndex((o) => o.name === s.name);
          if (i >= 0) {
            const [o] = old.splice(i, 1);
            return { ...o, reading: s.reading, note: s.note };
          }
          return { ...s, no: ++maxNo };
        });
        const saved = await store.save('routes', { ...(src || {}), name: f.name, ja: f.ja, kind: f.kind, desc: f.desc, stations });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã tạo tuyến.' : 'Đã lưu tuyến.');
      },
    },
  });
}

export function listView() {
  const routes = allRoutes(store.all('routes'));
  const progress = store.all('progress');
  const rows = routes.map((r) => ({ r, pr: routeProgress(r, progress) }))
    .sort((a, b) => Number(b.pr.count > 0 && !b.pr.complete) - Number(a.pr.count > 0 && !a.pr.complete) || (b.pr.lastDate || '').localeCompare(a.pr.lastDate || ''));
  return {
    title: 'Hành hương',
    tab: 'temple',
    back: '#/temple',
    body: html`<div class="stack">
      <ul class="list">${rows.map(({ r, pr }) => html`<li><a class="row" href="#/temple/routes/${r.id}">
        <span class="badge g-faith${pr.complete ? ' done' : pr.count ? '' : ' off'}">${pr.complete ? '結' : '巡'}</span>
        <span class="row-main">
          <span class="row-title">${r.name}${r.ja ? html`<span class="reading">${r.ja}</span>` : ''}</span>
          <span class="progress-line">${progressBar(pr.count, pr.total, r.name)}<span class="num">${pr.count}/${pr.total}</span></span>
          <span class="row-meta">${pr.complete ? `Kết nguyện ngày ${fmtDate(pr.lastDate)}` : pr.count ? `Kế tiếp: ${r.numbered ? `#${pr.next.no} ` : ''}${pr.next.name}` : r.custom ? 'Tuyến tự tạo' : 'Chưa bắt đầu'}</span>
        </span>
      </a></li>`)}</ul>
      <p class="hint">Chưa thấy tuyến bạn đang đi (ví dụ một tuyến Thất Phúc Thần gần nhà)? Hãy tạo tuyến riêng.</p>
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Tuyến riêng</span></button>`,
    actions: {
      add: async () => {
        const r = await openRouteEditor();
        if (r && !r.deleted) location.hash = `#/temple/routes/${r.id}`;
      },
    },
  };
}

export function detailView({ id }) {
  const route = findRoute(id, store.all('routes'));
  if (!route) return { title: 'Hành hương', tab: 'temple', back: '#/temple/routes', body: emptyState('Không tìm thấy tuyến này', 'Có thể nó đã bị xoá.') };
  const pr = routeProgress(route, store.all('progress'));
  const ov = overrides();
  const withPos = route.stations.map((s) => ({ s, pos: stationPos(route.id, s, ov) }));
  const noPos = withPos.filter((x) => !x.pos).length;
  const shown = route.stations.filter((s) => (ui.filter === 'todo' ? !pr.done.has(s.no) : ui.filter === 'done' ? pr.done.has(s.no) : true));
  const seg = (act, v, cur, label) => html`<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${String(cur === v)}">${label}</button>`;

  const body = html`<div class="stack-lg">
    <div class="plate pad stack">
      ${route.ja ? html`<p class="sign-reading">${route.ja}</p>` : ''}
      ${route.desc ? html`<p>${route.desc}</p>` : ''}
      <div class="progress-line">${progressBar(pr.count, pr.total, route.name)}<span class="num">${pr.count}/${pr.total} (${pr.pct}%)</span></div>
      <p class="row-meta">${pr.complete ? `Kết nguyện (結願) ngày ${fmtDate(pr.lastDate)}. Bắt đầu từ ${fmtDate(pr.firstDate)}.`
        : pr.count ? `Bắt đầu ${fmtDate(pr.firstDate)}, lần gần nhất ${fmtDate(pr.lastDate)}. Còn ${pr.total - pr.count} điểm.` : 'Chưa bắt đầu. Bấm vào một điểm để ghi nhận.'}</p>
    </div>
    <div class="btn-row">
      <div class="seg grow" role="group" aria-label="Lọc điểm">${seg('filter', 'all', ui.filter, 'Tất cả')}${seg('filter', 'todo', ui.filter, 'Chưa đi')}${seg('filter', 'done', ui.filter, 'Đã đi')}</div>
      <div class="seg" role="group" aria-label="Kiểu xem">
        <button type="button" data-act="mode" data-v="list" aria-pressed="${String(ui.mode === 'list')}" aria-label="Sơ đồ tuyến">${icon('route', 18)}</button>
        <button type="button" data-act="mode" data-v="map" aria-pressed="${String(ui.mode === 'map')}" aria-label="Bản đồ">${icon('map', 18)}</button>
      </div>
    </div>
    ${ui.mode === 'map' ? html`<div class="map" id="rt-map"></div>
      ${noPos ? html`<p class="notice">${noPos} điểm của tuyến này chưa có vị trí nên không hiện trên bản đồ. Mở từng điểm trong sơ đồ tuyến và bấm “Tìm vị trí”.</p>` : ''}`
      : shown.length ? html`<ol class="list strip g-faith">${shown.map((s) => {
        const d = pr.done.get(s.no);
        const pos = stationPos(route.id, s, ov);
        return html`<li><button type="button" class="row strip-item${d ? '' : ' pending'}" data-act="station" data-no="${s.no}">
          <span class="badge g-faith${d ? ' done' : ''}">${stationLabel(route, s)}</span>
          <span class="row-main"><span class="row-title">${s.name}${s.reading ? html`<span class="reading">${s.reading}</span>` : ''}</span>
          <span class="row-meta">${joinText([prefShortJa(s.pref), s.city, s.note, pos ? '' : 'chưa có vị trí'], ' / ')}</span></span>
          <span class="row-end">${d ? html`<span class="num">${fmtDate(d.date)}</span>` : ''}</span>
        </button></li>`;
      })}</ol>` : emptyState(ui.filter === 'todo' ? 'Không còn điểm nào chưa đi' : 'Chưa ghi nhận điểm nào', ui.filter === 'todo' ? 'Bạn đã đi hết tuyến này.' : 'Bấm “Tất cả” rồi chọn một điểm để ghi nhận.')}
    ${route.custom ? '' : html`<p class="hint">Danh sách và toạ độ lấy từ Wikipedia; thứ tự và tên gọi có thể khác đôi chút so với sổ nōkyōchō của bạn.</p>`}
  </div>`;

  return {
    title: route.name,
    tab: 'temple',
    back: '#/temple/routes',
    top: route.custom ? html`<button type="button" class="icon-btn" data-act="edit" aria-label="Sửa tuyến">${icon('edit')}</button>` : '',
    body,
    actions: {
      filter: (el) => {
        ui.filter = el.dataset.v;
        rerender();
      },
      mode: (el) => {
        ui.mode = el.dataset.v;
        rerender();
      },
      station: (el) => openStationCheck(route.id, Number(el.dataset.no)),
      edit: async () => {
        const res = await openRouteEditor(route);
        if (res?.deleted) location.hash = '#/temple/routes';
      },
    },
    mount: (root) => {
      const el = $('#rt-map', root);
      if (!el) return null;
      const map = createMap(el);
      if (!map || !mapAvailable()) return null;
      const L = globalThis.L;
      const pts = [];
      for (const { s, pos } of withPos) {
        if (!pos) continue;
        const d = pr.done.get(s.no);
        if ((ui.filter === 'todo' && d) || (ui.filter === 'done' && !d)) continue;
        pts.push(pos);
        const m = L.marker([pos.lat, pos.lng], { icon: stationIcon(stationLabel(route, s), !!d), title: s.name, zIndexOffset: d ? 0 : 500 }).addTo(map);
        m.bindPopup(popupHtml(`${route.numbered ? `#${s.no} ` : ''}${s.name}`, d ? `đã đi ${fmtDate(d.date)}` : 'chưa đi', null));
        m.on('popupopen', (e) => {
          const node = e.popup.getElement()?.querySelector('.leaflet-popup-content');
          if (node && !node.querySelector('button')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm';
            btn.style.marginTop = '6px';
            btn.textContent = d ? 'Xem' : 'Ghi nhận';
            btn.addEventListener('click', () => openStationCheck(route.id, s.no));
            node.appendChild(btn);
          }
        });
      }
      fitTo(map, pts);
      return () => map.remove();
    },
  };
}

