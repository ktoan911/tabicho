// Nhật ký tàu: các chuyến đã đi, tuyến và ga, ga của tôi (tủ gửi đồ, chuyến cuối, vé tháng), mạng lưới cá nhân.

import { html, icon, joinText } from '../dom.js';
import { byId } from '../models.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { PASS_TYPES, railStats, railSegments, nearStations, stationKey, rideKm } from '../lib/rail.js';
import { searchPlaces } from '../lib/geocode.js';
import { hasPos, fmtDistance } from '../lib/geo.js';
import { searchUrl } from '../lib/links.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, busy, rerender } from './core.js';
import { createMap, popupHtml, fitTo, mapAvailable } from './map.js';
import { catBadge } from './widgets.js';

const km1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const ui = { line: '' };

function openRideForm(ride = null) {
  const isNew = !ride;
  const last = store.all('rides').slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
  const r = { date: today(), pass: last?.pass || 'ic', ...(ride || {}) };
  const names = [...new Set([...store.all('stations').map((s) => s.name), ...store.all('rides').flatMap((x) => [x.from, x.to])].filter(Boolean))].slice(0, 200);
  const lines = [...new Set(store.all('rides').map((x) => x.line).filter(Boolean))].slice(0, 100);
  return openSheet({
    title: isNew ? 'Ghi một chuyến tàu' : 'Sửa chuyến tàu',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      <datalist id="station-names">${names.map((n) => html`<option value="${n}"></option>`)}</datalist>
      <datalist id="line-names">${lines.map((n) => html`<option value="${n}"></option>`)}</datalist>
      <div class="field"><label class="label" for="rd-from">Ga đi<span class="req" aria-hidden="true"> *</span></label><input id="rd-from" name="from" value="${r.from || ''}" list="station-names" lang="ja" placeholder="東京" autocomplete="off"></div>
      <div class="field"><label class="label" for="rd-to">Ga đến<span class="req" aria-hidden="true"> *</span></label><input id="rd-to" name="to" value="${r.to || ''}" list="station-names" lang="ja" placeholder="京都" autocomplete="off"></div>
      <div class="field full"><label class="label" for="rd-line">Tuyến</label><input id="rd-line" name="line" value="${r.line || ''}" list="line-names" lang="ja" placeholder="JR 東海道新幹線" autocomplete="off"></div>
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: r.date, max: today() })}
      ${field({ name: 'pass', label: 'Loại vé', type: 'select', value: r.pass, options: PASS_TYPES.map((p) => [p.id, p.vi]) })}
      ${field({ name: 'fare', label: 'Giá vé', type: 'number', value: r.fare, suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
      ${field({ name: 'km', label: 'Quãng đường', type: 'number', value: r.km, suffix: 'km', min: 0, step: 0.1, hint: 'Bỏ trống thì app ước tính nếu hai ga đã có vị trí.' })}
      ${field({ name: 'notes', label: 'Ghi chú', value: r.notes, full: true, placeholder: 'Ghế cửa sổ, thấy núi Phú Sĩ' })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu chuyến tàu</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        await store.remove('rides', ride.id);
        closeSheet({ deleted: true });
        toast('Đã xoá chuyến tàu.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.from || !f.to) {
          formError(form, 'Nhập ga đi và ga đến.');
          return;
        }
        const saved = await store.save('rides', { ...(ride || {}), from: f.from, to: f.to, line: f.line, date: isYmd(f.date) ? f.date : today(), pass: f.pass, fare: f.fare, km: f.km, notes: f.notes });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã ghi chuyến tàu.' : 'Đã lưu.');
      },
    },
  });
}

/** Tìm toạ độ một ga qua Nominatim (chỉ khi người dùng bấm). */
async function locateStation(name) {
  const clean = String(name).replace(/駅$/, '').trim();
  const hits = await searchPlaces(`${clean}駅`, { limit: 5 });
  return hits.find((h) => /station|railway|stop|halt/.test(h.kind)) || hits[0] || null;
}

function openStationForm(station = null, preset = {}) {
  const isNew = !station;
  const s = { ...preset, ...(station || {}) };
  let pos = hasPos(s) ? { lat: s.lat, lng: s.lng } : null;
  return openSheet({
    title: isNew ? 'Thêm ga' : 'Sửa ga',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên ga', value: s.name, required: true, lang: 'ja', placeholder: '新宿' })}
      ${field({ name: 'lines', label: 'Các tuyến', value: s.lines, placeholder: 'JR 山手線, 小田急線' })}
      <div class="field full">
        <span class="label">Vị trí</span>
        <div class="loc-line"><button type="button" class="btn btn-sm" data-act="find">${icon('search', 18)}<span>Tìm vị trí ga</span></button><output data-pos>${pos ? `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}` : 'Chưa có'}</output></div>
        <small class="hint">Cần vị trí để vẽ mạng lưới, ước tính quãng đường và tìm nơi gần ga.</small>
      </div>
      ${field({ name: 'home', label: 'Ga gần nhà', type: 'checkbox', value: s.home, full: true })}
      ${field({ name: 'lastTrain', label: 'Chuyến cuối về ga này', type: 'time', value: s.lastTrain, hint: 'Tự xem bảng giờ tàu rồi ghi lại. Lịch trình chuyến đi sẽ cảnh báo nếu về muộn hơn.' })}
      ${field({ name: 'teiki', label: 'Nằm trong vé tháng (定期券) của tôi', type: 'checkbox', value: s.teiki, full: true })}
      ${field({ name: 'locker', label: 'Có tủ gửi đồ (コインロッカー)', type: 'checkbox', value: s.locker, full: true })}
      ${field({ name: 'lockerNote', label: 'Tủ ở đâu, cỡ nào, giá bao nhiêu', value: s.lockerNote, full: true, placeholder: 'Cửa nam, tầng B1, cỡ lớn 700 yên' })}
      ${field({ name: 'notes', label: 'Ghi chú', value: s.notes, full: true })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu ga</button>
      </div>
    </form>`,
    actions: {
      find: async (el) => {
        const form = el.closest('form');
        const name = form.elements.name.value.trim();
        if (!name) {
          formError(form, 'Nhập tên ga trước.');
          return;
        }
        await busy(el, async () => {
          const hit = await locateStation(name);
          if (!hit) {
            toast('Không tìm thấy ga này. Thử gõ tên bằng tiếng Nhật.');
            return;
          }
          pos = { lat: hit.lat, lng: hit.lng };
          form.querySelector('[data-pos]').textContent = `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)} (${hit.name || hit.displayName.split(',')[0]})`;
          form.dataset.dirty = '1';
        });
      },
      delete: async () => {
        if (!(await confirmDialog(`Xoá ga ${station.name}? Các chuyến tàu đã ghi vẫn được giữ.`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('stations', station.id);
        closeSheet({ deleted: true });
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên ga.');
          return;
        }
        const dup = store.all('stations').find((x) => x.id !== station?.id && stationKey(x.name) === stationKey(f.name));
        if (dup) {
          formError(form, `Ga ${dup.name} đã có trong danh sách.`);
          return;
        }
        const entries = [['stations', { ...(station || {}), name: f.name, lines: f.lines, lat: pos?.lat ?? null, lng: pos?.lng ?? null, home: !!f.home, lastTrain: f.lastTrain, teiki: !!f.teiki, locker: !!f.locker, lockerNote: f.lockerNote, notes: f.notes }]];
        // Chỉ một ga được là "ga gần nhà".
        if (f.home) for (const x of store.all('stations')) if (x.home && x.id !== station?.id) entries.push(['stations', { ...x, home: false }]);
        const [saved] = await store.saveMany(entries);
        form.dataset.dirty = '';
        closeSheet(saved);
      },
    },
  });
}

export function view(params, query = {}) {
  const rides = store.all('rides').slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const stations = store.all('stations').slice().sort((a, b) => Number(b.home || 0) - Number(a.home || 0) || a.name.localeCompare(b.name, 'ja'));
  const tab = ['rides', 'stations', 'map', 'pass'].includes(query.t) ? query.t : 'rides';
  const s = railStats(rides, stations);
  const byKey = new Map(stations.map((x) => [stationKey(x.name), x]));
  const unknown = s.stations.filter((x) => !x.known);
  const segments = railSegments(rides, stations);
  const teiki = stations.filter((x) => x.teiki);
  const visited = new Set(store.all('visits').map((v) => v.placeId));
  const nearPass = nearStations(store.all('places'), teiki, 1.2);
  const home = stations.find((x) => x.home);
  // Tên tuyến lấy từ ô "Các tuyến" của từng ga (cách nhau bằng dấu phẩy).
  const linesOf = (st) => String(st.lines || '').split(/[,、，]/).map((x) => x.trim()).filter(Boolean);
  const lineNames = [...new Set(stations.flatMap(linesOf))].sort((a, b) => a.localeCompare(b, 'ja'));
  if (ui.line && !lineNames.includes(ui.line)) ui.line = '';
  const lineStations = stations.filter((st) => hasPos(st) && linesOf(st).includes(ui.line));
  const alongLine = ui.line ? nearStations(store.all('places'), lineStations, 1.2) : [];

  const ridesTab = () => html`<div class="stack">
    ${rides.length ? html`<ul class="list">${rides.slice(0, 200).map((r) => {
      const d = rideKm(r, byKey);
      return html`<li><button type="button" class="row" data-act="edit-ride" data-id="${r.id}">
        <span class="badge sm g-other">鉄</span>
        <span class="row-main"><span class="row-title">${r.from} → ${r.to}</span>
        <span class="row-meta">${joinText([r.line, fmtDate(r.date), d.km ? `${d.estimated ? 'khoảng ' : ''}${km1(d.km)} km` : '', byId(PASS_TYPES, r.pass)?.vi], ' / ')}</span>
        ${r.notes ? html`<span class="row-meta">${r.notes}</span>` : ''}</span>
        <span class="row-end num">${r.fare ? fmtYen(r.fare) : ''}</span>
      </button></li>`;
    })}</ul>` : emptyState('Chưa ghi chuyến tàu nào', 'Ghi ga đi, ga đến và tuyến. App cộng dồn quãng đường, đếm tuyến và ga bạn đã đi qua.')}
    ${s.lines.length ? html`<section><div class="section-head"><h2>Tuyến đã đi</h2><span class="num">${s.lines.length}</span></div>
      <div class="chart"><div class="hbars">${s.lines.slice(0, 12).map((l) => html`<span class="name">${l.name}</span><span class="track"><span class="bar" style="width:${Math.round((l.count / s.lines[0].count) * 100)}%"></span></span><span class="v num">${l.count}</span>`)}</div></div></section>` : ''}
  </div>`;

  const stationsTab = () => html`<div class="stack">
    ${home?.lastTrain ? html`<p class="notice">Chuyến cuối về ${home.name}: <strong>${home.lastTrain}</strong>. <a href="${searchUrl(`${home.name}駅 終電`)}" target="_blank" rel="noopener">Tra lại giờ tàu</a></p>` : ''}
    ${stations.length ? html`<ul class="list">${stations.map((x) => html`<li><button type="button" class="row" data-act="edit-station" data-id="${x.id}">
      <span class="badge sm${hasPos(x) ? '' : ' off'}">駅</span>
      <span class="row-main"><span class="row-title">${x.name}${x.home ? html` <span class="tag hot">gần nhà</span>` : ''}${x.teiki ? html` <span class="tag">vé tháng</span>` : ''}${x.locker ? html` <span class="tag">tủ gửi đồ</span>` : ''}</span>
      <span class="row-meta">${joinText([x.lines, x.lastTrain ? `chuyến cuối ${x.lastTrain}` : '', x.lockerNote, hasPos(x) ? '' : 'chưa có vị trí'], ' / ')}</span></span>
    </button></li>`)}</ul>` : html`<p class="lede small">Lưu những ga bạn hay dùng: ga gần nhà kèm giờ chuyến cuối, ga có tủ gửi đồ, ga nằm trong vé tháng.</p>`}
    ${unknown.length ? html`<section><div class="section-head"><h2>Ga đã đi qua, chưa lưu</h2></div>
      <div class="chips">${unknown.slice(0, 30).map((x) => html`<button type="button" class="chip-btn" data-act="add-known" data-name="${x.name}"><span>${x.name}</span></button>`)}</div></section>` : ''}
    <div class="btn-row"><button type="button" class="btn" data-act="add-station">${icon('plus', 18)}<span>Thêm ga</span></button>
      <a class="btn" href="${searchUrl('運行情報')}" target="_blank" rel="noopener">${icon('info', 18)}<span>Tra tình trạng tàu chạy</span></a></div>
    <p class="lede small">App không có nguồn giờ tàu hay cảnh báo gián đoạn trực tiếp. Giờ chuyến cuối là do bạn ghi; nút tra cứu mở kết quả tìm “運行情報”.</p>
  </div>`;

  const mapTab = () => html`<div class="stack">
    ${segments.length || stations.some(hasPos) ? html`<div class="map" data-map aria-label="Mạng lưới đường sắt của bạn"></div>
      <p class="lede small">${segments.length} đoạn ga nối ga đã đi. Đường nối là đường thẳng giữa hai ga, không phải đường ray thật. Nét càng đậm là đi càng nhiều.</p>`
      : emptyState('Chưa vẽ được mạng lưới', 'Cần ít nhất hai ga có vị trí và một chuyến tàu giữa chúng. Vào tab Ga của tôi, mở từng ga rồi bấm “Tìm vị trí ga”.')}
  </div>`;

  const passTab = () => html`<div class="stack">
    <p class="lede small">Đánh dấu “nằm trong vé tháng” cho các ga trên đoạn 定期券 của bạn. App liệt kê những nơi đi bộ được (trong 1,2 km) từ các ga đó: đi tới đó không tốn thêm tiền tàu.</p>
    ${teiki.length ? html`<p>${teiki.length} ga trong vé tháng: ${teiki.map((x) => x.name).join('、')}.${teiki.some((x) => !hasPos(x)) ? ' Một số ga chưa có vị trí nên chưa tính được.' : ''}</p>` : html`<p class="notice">Chưa có ga nào được đánh dấu. <a href="#/rail?t=stations"><strong>Mở Ga của tôi</strong></a></p>`}
    ${nearPass.length ? html`<ul class="list">${nearPass.map((x) => html`<li><a class="row" href="#/places/${x.place.id}">
      ${catBadge(x.place.category, { visited: visited.has(x.place.id) })}
      <span class="row-main"><span class="row-title">${x.place.name}</span><span class="row-meta">${joinText([`cách ga ${x.station.name} ${fmtDistance(x.km)}`, x.place.wish ? 'muốn đi' : visited.has(x.place.id) ? 'đã ghé' : ''], ' / ')}</span></span>
    </a></li>`)}</ul>` : teiki.length ? html`<p class="lede small">Chưa có địa điểm nào (có toạ độ) nằm gần các ga này.</p>` : ''}
    <section>
      <div class="section-head"><h2>Địa điểm dọc theo một tuyến</h2></div>
      ${lineNames.length ? html`<form class="filters" data-change="line"><select name="line" aria-label="Tuyến tàu"><option value="">Chọn tuyến</option>${lineNames.map((l) => html`<option value="${l}"${l === ui.line ? html` selected` : ''}>${l}</option>`)}</select></form>
        ${ui.line ? (alongLine.length ? html`<ul class="list" style="margin-top:10px">${alongLine.map((x) => html`<li><a class="row" href="#/places/${x.place.id}">
          ${catBadge(x.place.category, { visited: visited.has(x.place.id) })}
          <span class="row-main"><span class="row-title">${x.place.name}</span><span class="row-meta">${joinText([`cách ga ${x.station.name} ${fmtDistance(x.km)}`, x.place.wish ? 'muốn đi' : visited.has(x.place.id) ? 'đã ghé' : ''], ' / ')}</span></span>
        </a></li>`)}</ul>` : html`<p class="lede small" style="margin-top:10px">Chưa có địa điểm nào trong 1,2 km quanh các ga đã lưu của tuyến này (${lineStations.length} ga có vị trí).</p>`) : ''}`
        : html`<p class="lede small">Ghi tên tuyến cho các ga trong tab Ga của tôi, rồi chọn tuyến ở đây để xem những nơi nằm gần các ga của tuyến.</p>`}
    </section>
    <p class="lede small">So sánh vé lẻ với vé ngày nằm trong <a href="#/tools">Tiện ích khi đi chơi</a>.</p>
  </div>`;

  const TABS = [['rides', 'Chuyến đã đi'], ['stations', 'Ga của tôi'], ['map', 'Mạng lưới'], ['pass', 'Vé tháng']];
  const body = html`<div class="stack-lg">
    <div class="stat-grid">
      <div class="stat"><div class="v num">${s.rides}</div><div class="l">chuyến tàu</div></div>
      <div class="stat"><div class="v num">${km1(s.km)}<small> km</small></div><div class="l">${s.estimatedKm ? `trong đó ${km1(s.estimatedKm)} km ước tính` : 'quãng đường'}${s.unknown ? `, ${s.unknown} chuyến chưa rõ` : ''}</div></div>
      <div class="stat"><div class="v num">${s.lines.length}</div><div class="l">tuyến</div></div>
      <div class="stat"><div class="v num">${s.stations.length}</div><div class="l">ga đã đi qua</div></div>
    </div>
    <nav class="tabs" aria-label="Nhật ký tàu">${TABS.map(([t, label]) => html`<a href="#/rail${t === 'rides' ? '' : `?t=${t}`}"${t === tab ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>
    ${tab === 'stations' ? stationsTab() : tab === 'map' ? mapTab() : tab === 'pass' ? passTab() : ridesTab()}
  </div>
  ${tab === 'rides' ? html`<button type="button" class="fab" data-act="add-ride">${icon('plus')}<span>Chuyến tàu</span></button>` : ''}`;

  return {
    title: 'Tàu và ga',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      'add-ride': () => openRideForm(),
      'edit-ride': (el) => openRideForm(store.get('rides', el.dataset.id)),
      'add-station': () => openStationForm(),
      'add-known': (el) => openStationForm(null, { name: el.dataset.name }),
      'edit-station': (el) => openStationForm(store.get('stations', el.dataset.id)),
      line: (form) => {
        ui.line = form.elements.line.value;
        rerender();
      },
    },
    mount: (root) => {
      const el = root.querySelector('[data-map]');
      if (!el || !mapAvailable()) return null;
      const L = globalThis.L;
      const map = createMap(el);
      const max = Math.max(1, ...segments.map((x) => x.count));
      for (const seg of segments) {
        L.polyline([[seg.a.lat, seg.a.lng], [seg.b.lat, seg.b.lng]], { color: '#257de0', weight: 3 + Math.round((seg.count / max) * 5), opacity: 0.8 }).addTo(map)
          .bindPopup(popupHtml(`${seg.a.name} – ${seg.b.name}`, joinText([`${seg.count} chuyến`, seg.lines.join(', ')], ' / ')));
      }
      for (const st of stations.filter(hasPos)) {
        L.marker([st.lat, st.lng], { title: st.name, icon: L.divIcon({ className: 'pin', html: `<span class="badge sm g-other${st.home ? ' done' : ''}">駅</span>`, iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] }) })
          .addTo(map).bindPopup(popupHtml(st.name, joinText([st.lines, st.locker ? 'có tủ gửi đồ' : '', st.lastTrain ? `chuyến cuối ${st.lastTrain}` : ''], ' / ')));
      }
      fitTo(map, stations, { maxZoom: 13 });
      return () => map.remove();
    },
  };
}
