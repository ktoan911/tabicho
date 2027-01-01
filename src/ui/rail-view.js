// Tàu và vé tháng: khai báo vé tháng, tra giá vé, tìm cách đi trùng đoạn vé tháng để tốn ít tiền nhất.

import { html, icon, joinText } from '../dom.js';
import { today, fmtDate, diffDays, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { nearStations, stationKey } from '../lib/rail.js';
import { yahooTransitUrl, gmapsTransitUrl } from '../lib/fares.js';
import { fmtDistance } from '../lib/geo.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, chooseDialog, busy, rerender, scrollAfterRender } from './core.js';
import { catBadge } from './widgets.js';
import { aiOn } from './ai-ui.js';
import { getPass, passStops, passMissing, askPassStations, locatePass, lookupFare, sourcesBlock, searchOn, noSearch, navitimeOn, findPassOptions } from './tools.js';

// Lần tra gần nhất chỉ giữ trong phiên làm việc.
const ui = { q: null, result: null };

const splitNames = (s) => [...new Map(String(s || '').split(/[\n,、，]/).map((x) => x.trim().replace(/駅$/, '')).filter(Boolean).map((x) => [stationKey(x), x])).values()];

const plainName = (s) => String(s || '').replace(/駅$/, '').replace(/[（(][^）)]*[都道府県][）)]$/, '');

/** Hỏi người dùng tuyến nào đúng với vé; chỉ có một tuyến khớp tên đã gõ thì lấy luôn. */
async function pickPassRoute(pass) {
  const options = await findPassOptions(pass);
  if (!options.length) return toast('NAVITIME không tìm thấy tuyến nào giữa hai ga này.');
  const via = stationKey(pass.via);
  const fit = via ? options.filter((o) => stationKey(o.lines.join('')).includes(via) || o.stations.some((s) => stationKey(plainName(s.name)) === via)) : [];
  if (fit.length === 1) return fit[0];
  const pick = await chooseDialog('Vé tháng của bạn đi tuyến nào?', options.slice(0, 8).map((o, i) => ({
    id: String(i), label: o.lines.join(', '), hint: joinText([o.changes.length ? `đổi tàu ở ${o.changes.map(plainName).join(', ')}` : 'đi thẳng', o.minutes ? `${o.minutes} phút` : '', `${o.stations.length} ga`]),
  })));
  return pick == null ? undefined : options[Number(pick)];
}

/** Ghi vị trí các ga NAVITIME trả về, để tính được đường rẻ nhất. */
async function saveStationSpots(stations) {
  const have = new Map(store.all('stations').map((s) => [stationKey(s.name), s]));
  const placed = stations.map((s) => ({ ...s, name: plainName(s.name) })).filter((s) => s.lat != null && s.lng != null && have.get(stationKey(s.name))?.lat == null);
  if (placed.length) await store.saveMany(placed.map((s) => ['stations', { ...(have.get(stationKey(s.name)) || { name: s.name }), lat: s.lat, lng: s.lng, teiki: true }]));
}

function openPassForm() {
  const p = getPass() || {};
  let route = null; // tuyến NAVITIME vừa chọn trong form này
  return openSheet({
    title: 'Vé tháng của bạn',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'from', label: 'Từ ga', value: p.from, required: true, lang: 'ja', placeholder: '横浜' })}
      ${field({ name: 'to', label: 'Đến ga', value: p.to, required: true, lang: 'ja', placeholder: '品川' })}
      ${field({ name: 'via', label: 'Đi qua (tuyến hoặc ga)', value: p.via, full: true, lang: 'ja', placeholder: 'JR 京浜東北線' })}
      ${field({ name: 'expires', label: 'Hết hạn', type: 'date', value: p.expires })}
      ${field({ name: 'stations', label: 'Các ga nằm trên vé', type: 'textarea', rows: 4, full: true, value: (p.stations || []).join('、'), placeholder: '横浜、新子安、鶴見、川崎、蒲田…', hint: 'Xuống ở các ga này không mất thêm tiền. Bấm nút dưới để điền, rồi đối chiếu lại.' })}
      <div class="full"><button type="button" class="btn btn-sm" data-act="fill">${icon('spark', 18)}<span>${navitimeOn() ? 'Tìm tuyến và điền các ga' : 'Nhờ AI điền các ga ở giữa'}</span></button></div>
      <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu vé tháng</button></div>
    </form>`,
    actions: {
      fill: async (el) => {
        const form = el.closest('form');
        const f = readForm(form);
        if (!f.from || !f.to) return formError(form, 'Nhập ga đầu và ga cuối trước.');
        if (navitimeOn()) {
          return busy(el, async () => {
            const o = await pickPassRoute(f);
            if (!o) return;
            route = { from: f.from, to: f.to, ...o };
            form.elements.stations.value = o.stations.map((s) => plainName(s.name)).join('、');
            form.elements.via.value = o.lines.join(', ');
            form.dataset.dirty = '1';
            toast(`NAVITIME trả về ${o.stations.length} ga trên tuyến này. Bấm “Lưu vé tháng”.`);
          });
        }
        if (!aiOn()) return formError(form, 'Chưa bật AI. Xem trong Cài đặt, hoặc tự gõ các ga.');
        return busy(el, async () => {
          const list = await askPassStations(f);
          if (!list.length) return toast('AI không chắc về tuyến này. Hãy ghi rõ tuyến, hoặc tự gõ các ga.');
          form.elements.stations.value = list.join('、');
          form.dataset.dirty = '1';
          return toast(`AI liệt kê ${list.length} ga. Hãy đối chiếu với vé của bạn.`);
        });
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.from || !f.to) return formError(form, 'Nhập ga đầu và ga cuối của vé tháng.');
        const from = f.from.replace(/駅$/, '');
        const to = f.to.replace(/駅$/, '');
        const stations = splitNames(f.stations);
        for (const n of [from, to]) if (!stations.some((x) => stationKey(x) === stationKey(n))) stations[n === from ? 'unshift' : 'push'](n);
        // Đổi ga hoặc tuyến thì tuyến đã chọn trên NAVITIME không còn đúng nữa.
        const same = p.from === from && p.to === to && (p.via || '') === f.via;
        const picked = route && route.from === f.from && route.to === f.to && route.lines.join(', ') === f.via ? route : null;
        if (picked) await saveStationSpots(picked.stations);
        const links = picked ? picked.links : same ? p.links : null;
        await store.setMeta('teiki', { from, to, via: f.via, expires: isYmd(f.expires) ? f.expires : '', stations, ...(links ? { links } : {}) });
        form.dataset.dirty = '';
        closeSheet(true);
        return undefined;
      },
    },
  });
}

/** Chọn đúng tuyến ghi trên vé, để NAVITIME trừ được vé tháng khi tính tiền. */
async function choosePassRoute() {
  const pass = getPass();
  const o = await pickPassRoute({ ...pass, via: '' });
  if (!o) return undefined;
  await saveStationSpots(o.stations);
  const names = o.stations.map((s) => plainName(s.name));
  await store.setMeta('teiki', { ...store.getMeta('teiki'), via: o.lines.join(', '), links: o.links, stations: names.length > 2 ? names : pass.stations });
  return toast('Đã ghi tuyến vé tháng. Từ giờ giá NAVITIME sẽ trừ đoạn này.', { ms: 5000 });
}

function passSection(pass) {
  if (!pass) {
    return html`<section class="plate pad stack">
      <h2>Vé tháng (定期券)</h2>
      <p>Khai báo đoạn vé tháng trên thẻ của bạn. App sẽ tìm cách đi trùng đoạn đó để chỉ trả tiền phần còn lại.</p>
      <button type="button" class="btn btn-primary" data-act="pass">${icon('plus', 18)}<span>Khai báo vé tháng</span></button>
    </section>`;
  }
  const missing = passMissing();
  const left = isYmd(pass.expires) ? diffDays(today(), pass.expires) : null;
  return html`<section class="plate pad stack">
    <div class="section-head"><h2>Vé tháng ${pass.from} – ${pass.to}</h2><button type="button" class="linklike" data-act="pass">Sửa</button></div>
    <p class="small">${joinText([pass.via ? `qua ${pass.via}` : '', `${pass.stations.length} ga`, left != null ? (left >= 0 ? `hết hạn ${fmtDate(pass.expires)}, còn ${left} ngày` : `đã hết hạn ${fmtDate(pass.expires)}`) : ''])}</p>
    <p class="small muted ja">${pass.stations.join('、')}</p>
    ${navitimeOn() ? (pass.links?.length ? html`<p class="small">NAVITIME đã biết tuyến này và sẽ trừ vé tháng khi tính tiền. <button type="button" class="linklike" data-act="pass-route">Chọn lại tuyến</button></p>`
    : html`<p class="small">Còn một bước để giá trừ đúng vé tháng.</p><button type="button" class="btn btn-primary" data-act="pass-route">${icon('check', 18)}<span>Chọn đúng tuyến trên vé</span></button>`) : ''}
    ${missing.length ? html`<p class="small">${missing.length} ga chưa có vị trí nên chưa tính được đường rẻ nhất.</p>
      <button type="button" class="btn btn-sm" data-act="locate">${icon('pin', 18)}<span>Tìm vị trí các ga</span></button>` : ''}
    <button type="button" class="linklike small" data-act="pass-del">Bỏ vé tháng</button>
  </section>`;
}

function routeCard(r, i) {
  return html`<li class="plate pad stack fare">
    <div class="section-head"><h3>${r.title || `Cách ${i + 1}`}</h3><strong class="num">${r.pay != null ? fmtYen(r.pay) || '¥0' : 'chưa rõ giá'}</strong></div>
    <p class="small muted">${joinText([r.minutes ? `${r.minutes} phút` : '', r.covered && r.total != null && r.pay != null && r.total > r.pay ? `vé thường ${fmtYen(r.total)}, vé tháng bớt ${fmtYen(r.total - r.pay)}` : ''], ' / ')}</p>
    <ol class="legs">${r.legs.map((l) => html`<li><span>${joinText([l.from, l.to], ' → ')} <small class="muted">${l.line}</small></span><span class="num">${l.covered ? html`<span class="tag hot">vé tháng</span>` : l.fare != null ? fmtYen(l.fare) || '¥0' : l.joined ? html`<small class="muted">gộp chặng sau</small>` : '?'}</span></li>`)}</ol>
    ${r.note ? html`<p class="small">${r.note}</p>` : ''}
    ${r.pay != null ? html`<button type="button" class="btn btn-sm" data-act="to-trip" data-i="${i}">${icon('bag', 18)}<span>Ghi vào chuyến đi</span></button>` : ''}
  </li>`;
}

function resultSection() {
  const { q, result: r } = ui;
  if (!r) return '';
  return html`<section class="stack result" data-fares aria-live="polite">
    <div class="section-head"><h2>${q.from} → ${q.to}</h2></div>
    ${r.warning ? html`<p class="notice">${r.warning}</p>` : ''}
    ${r.advice ? html`<p class="notice">${r.advice}</p>` : ''}
    ${r.routes.length ? html`<ul class="stack plain">${r.routes.map(routeCard)}</ul>` : ''}
    ${!r.routes.length && r.estimate ? html`<div class="plate pad stack">
      <p>Ước tính phải trả khoảng <strong>${fmtYen(r.estimate.yen) || '¥0'}</strong>${r.estimate.yen < r.estimate.direct ? `, thay vì ${fmtYen(r.estimate.direct)} nếu không dùng vé tháng` : ''}.</p>
      ${r.estimate.via ? html`<p>Vào tuyến ở ga ${r.estimate.via.enter.name}, đi bằng vé tháng tới ga ${r.estimate.via.exit.name} rồi mới trả tiền đi tiếp.</p>` : ''}
      <p class="small">Đây là ước tính theo quãng đường, chưa phải giá thật.</p></div>` : ''}
    ${!r.routes.length && !r.estimate ? html`<p class="lede">Kết quả tìm web không cho ra giá rõ ràng. Mở Yahoo!乗換案内 bên dưới để xem giá chính xác.</p>` : ''}
    ${r.exits.length ? html`<p class="small">Ga trên vé tháng gần nơi đến nhất: ${joinText(r.exits.map((x) => `${x.station.name} (cách ${fmtDistance(x.km)})`))}.</p>` : ''}
    <div class="btn-row">
      <a class="btn grow" href="${yahooTransitUrl(q.from, q.to, { date: q.date, time: q.time, cheapest: true })}" target="_blank" rel="noopener noreferrer">${icon('link', 18)}<span>Xem giá trên Yahoo!乗換案内</span></a>
      <a class="btn grow" href="${gmapsTransitUrl(q.from, q.to)}" target="_blank" rel="noopener noreferrer">${icon('nav', 18)}<span>Google Maps</span></a>
    </div>
    ${sourcesBlock(r.found)}
    ${r.source === 'navitime' ? html`<p class="hint">Giá thẻ IC và giờ tàu do NAVITIME tính${r.routes.some((x) => x.covered) ? ', đã trừ vé tháng' : ''}.</p>` : ''}
    ${r.found ? html`<p class="hint">Giá do AI đọc từ kết quả tìm web, có thể cũ hoặc sai. Hãy đối chiếu trên Yahoo!乗換案内 trước khi đi.</p>` : ''}
  </section>`;
}

async function toTrip(r) {
  const now = today();
  const trips = store.all('trips').filter((t) => (t.endDate || t.startDate) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (!trips.length) return toast('Chưa có chuyến đi sắp tới nào. Tạo chuyến đi trước đã.');
  const id = trips.length === 1 ? trips[0].id : await chooseDialog('Ghi vào chuyến nào?', trips.slice(0, 12).map((t) => ({ id: t.id, label: t.name, hint: fmtDate(t.startDate) })));
  const trip = store.get('trips', id);
  if (!trip) return undefined;
  const { q } = ui;
  const end = trip.endDate || trip.startDate;
  const entry = { id: store.uid(), type: 'move', date: q.date >= trip.startDate && q.date <= end ? q.date : trip.startDate, title: `${q.from} → ${q.to}`, placeId: null, start: q.time || '', end: '', cost: r.pay, status: 'plan', alt: '', note: r.legs.map((l) => `${l.from} → ${l.to} ${l.line}${l.covered ? ' (vé tháng)' : l.fare != null ? ` ${fmtYen(l.fare)}` : ''}`).join('\n') };
  await store.save('trips', { ...trip, timeline: [...(trip.timeline || []), entry] });
  return toast(`Đã ghi vào ${trip.name}.`, { action: { label: 'Mở', run: () => { location.hash = `#/trips/${trip.id}?tab=plan`; } } });
}

export function view() {
  const pass = getPass();
  const stops = passStops();
  const visited = new Set(store.all('visits').map((v) => v.placeId));
  const near = nearStations(store.all('places').filter((p) => p.wish || !visited.has(p.id)), stops, 1.5);
  const names = [...new Set([...(pass?.stations || []), ...store.all('stations').map((s) => s.name), ...store.all('places').filter((p) => p.wish).map((p) => p.name)])].slice(0, 200);
  const q = ui.q || { from: pass?.from || '', to: '', date: today(), time: '09:00' };

  return {
    title: 'Tàu và vé tháng',
    tab: 'trips',
    back: '#/trips',
    body: html`<div class="stack-lg">
      ${passSection(pass)}
      <section class="stack">
        <div class="section-head"><h2>Tra giá vé</h2></div>
        ${navitimeOn() ? '' : html`<p class="notice">Muốn có giá đúng và trừ đúng vé tháng, hãy bật NAVITIME. <a href="#/settings"><strong>Xem trong Cài đặt</strong></a></p>`}
        ${searchOn() || navitimeOn() ? '' : html`${noSearch()}<p class="lede small">Trong lúc đó app vẫn ước tính tiền theo quãng đường và mở sẵn Yahoo!乗換案内 cho bạn.</p>`}
        <form class="form" data-submit="fare" novalidate>
          <datalist id="rail-names">${names.map((n) => html`<option value="${n}"></option>`)}</datalist>
          <div class="field"><label class="label" for="fr-from">Từ</label><input id="fr-from" type="text" name="from" value="${q.from}" list="rail-names" lang="ja" placeholder="横浜" autocomplete="off"></div>
          <div class="field"><label class="label" for="fr-to">Đến ga hoặc địa điểm</label><input id="fr-to" type="text" name="to" value="${q.to}" list="rail-names" lang="ja" placeholder="鎌倉" autocomplete="off"></div>
          ${field({ name: 'date', half: true, label: 'Ngày', type: 'date', value: q.date })}
          ${field({ name: 'time', half: true, label: 'Giờ đi', type: 'time', value: q.time })}
          <div class="btn-row"><button type="submit" class="btn btn-primary grow">${icon('search', 18)}<span>Tìm cách đi rẻ nhất</span></button></div>
        </form>
      </section>
      ${resultSection()}
      ${near.length ? html`<section>
        <div class="section-head"><h2>Nơi chưa đi gần tuyến vé tháng</h2></div>
        <p class="lede small">Đi bộ được từ ga nằm trên vé, không tốn thêm tiền tàu.</p>
        <ul class="list">${near.slice(0, 20).map((x) => html`<li><a class="row" href="#/places/${x.place.id}">${catBadge(x.place.category, { visited: visited.has(x.place.id) })}<span class="row-main"><span class="row-title">${x.place.name}</span><span class="row-meta">cách ga ${x.station.name} ${fmtDistance(x.km)}</span></span></a></li>`)}</ul>
      </section>` : ''}
    </div>`,
    actions: {
      pass: async () => {
        if (!(await openPassForm()) || !passMissing().length) return;
        toast('Đã lưu vé tháng. Bấm “Tìm vị trí các ga” để app tính được đường rẻ nhất.', { ms: 6000 });
      },
      'pass-del': async () => {
        if (await confirmDialog('Bỏ khai báo vé tháng?', { ok: 'Bỏ', danger: true })) await store.setMeta('teiki', null);
      },
      'pass-route': (el) => busy(el, choosePassRoute),
      locate: async (el) => {
        const label = el.querySelector('span');
        el.disabled = true;
        try {
          const { located, missed } = await locatePass((i, n) => { label.textContent = `Đang tìm ga ${i + 1}/${n}…`; });
          toast(`Đã đặt vị trí ${located} ga.${missed ? ` ${missed} ga không tìm thấy, hãy kiểm tra lại tên.` : ''}`);
        } finally {
          rerender();
        }
      },
      fare: async (form) => {
        const f = readForm(form);
        if (!f.from || !f.to) return formError(form, 'Nhập nơi đi và nơi đến.');
        return busy(form.querySelector('[type=submit]'), async () => {
          const result = await lookupFare(f);
          Object.assign(ui, { q: f, result });
          form.dataset.dirty = '';
          rerender();
          scrollAfterRender('[data-fares]');
        });
      },
      'to-trip': (el) => toTrip(ui.result.routes[Number(el.dataset.i)]),
    },
  };
}
