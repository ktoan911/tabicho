// Khám phá theo mùa: lịch hoa, lá đỏ, lễ hội theo vùng; nơi của bạn đang vào mùa; lễ hội đang theo dõi.

import { html, icon, joinText, attr } from '../dom.js';
import { today, fmtDate, fmtDayMonth, isYmd } from '../lib/dates.js';
import { REGIONS, pref, prefShortJa } from '../data/prefectures.js';
import { THEMES, SEASON_NAMES, EVENT_TYPES, FESTIVALS, themesAround, regionCalendar, placesInSeason, upcomingEvents, nextWindow } from '../lib/seasons.js';
import { gcalUrl, searchUrl } from '../lib/links.js';
import { parseDayMonth, showDayMonth } from '../lib/daymonth.js';
import { byId } from '../models.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState } from './core.js';
import { catBadge, prefOptions } from './widgets.js';

const md = showDayMonth;
const range = (a, b) => (a === b ? fmtDate(a) : `${fmtDayMonth(a)} – ${fmtDate(b)}`);
const dayOfYear = (mmdd) => {
  const [m, d] = mmdd.split('-').map(Number);
  return [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m - 1] + d;
};

const regionOf = () => {
  const saved = store.getMeta('seasonRegion', '');
  if (REGIONS.some((r) => r.id === saved)) return saved;
  const home = store.getMeta('home', null);
  return pref(home?.pref)?.region || 'kanto';
};

function openEventForm(event = null, preset = {}) {
  const isNew = !event;
  const e = { type: 'matsuri', annual: true, ...preset, ...(event || {}) };
  const annual = !e.date;
  return openSheet({
    title: isNew ? 'Theo dõi một lễ hội' : 'Sửa lễ hội',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên lễ hội, sự kiện', value: e.name, required: true, full: true })}
      ${field({ name: 'type', label: 'Loại', type: 'select', value: e.type, options: EVENT_TYPES.map((t) => [t.id, t.vi]) })}
      ${field({ name: 'pref', label: 'Tỉnh', type: 'select', value: e.pref ?? '', options: prefOptions(), numeric: true })}
      <fieldset class="full"><legend class="label">Thời gian</legend>
        <label class="check"><input type="radio" name="mode" value="annual"${attr('checked', annual)}><span>Hằng năm, cùng ngày</span></label>
        <label class="check"><input type="radio" name="mode" value="once"${attr('checked', !annual)}><span>Ngày thay đổi theo năm (nhập ngày của lần tới)</span></label>
      </fieldset>
      <div class="form full" data-mode="annual"${attr('hidden', !annual)}>
        ${field({ name: 'from', label: 'Từ (ngày/tháng)', value: md(e.from), placeholder: '17/7', inputmode: 'numeric' })}
        ${field({ name: 'to', label: 'Đến (ngày/tháng)', value: md(e.to), placeholder: '24/7' })}
      </div>
      <div class="form full" data-mode="once"${attr('hidden', annual)}>
        ${field({ name: 'date', label: 'Từ ngày', type: 'date', value: e.date })}
        ${field({ name: 'endDate', label: 'Đến ngày', type: 'date', value: e.endDate })}
      </div>
      ${field({ name: 'url', label: 'Trang chính thức', type: 'url', value: e.url, full: true, placeholder: 'https://' })}
      ${field({ name: 'note', label: 'Ghi chú', type: 'textarea', value: e.note, full: true, rows: 2 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Bỏ theo dõi</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu</button>
      </div>
    </form>`,
    onMount: (el) => {
      for (const r of el.querySelectorAll('[name=mode]')) r.addEventListener('change', () => {
        const mode = el.querySelector('[name=mode]:checked').value;
        for (const box of el.querySelectorAll('[data-mode]')) box.hidden = box.dataset.mode !== mode;
      });
    },
    actions: {
      delete: async () => {
        await store.remove('events', event.id);
        closeSheet({ deleted: true });
        toast('Đã bỏ theo dõi.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên lễ hội.');
          return;
        }
        const rec = { ...(event || {}), name: f.name, type: f.type, pref: f.pref || null, url: /^https?:\/\//i.test(f.url) ? f.url : '', note: f.note };
        if (f.mode === 'annual') {
          const from = parseDayMonth(f.from);
          const to = parseDayMonth(f.to) || from;
          if (!from) {
            formError(form, 'Nhập ngày bắt đầu theo dạng ngày/tháng, ví dụ 17/7.');
            return;
          }
          Object.assign(rec, { from, to, date: '', endDate: '' });
        } else {
          if (!isYmd(f.date)) {
            formError(form, 'Chọn ngày diễn ra.');
            return;
          }
          Object.assign(rec, { date: f.date, endDate: isYmd(f.endDate) && f.endDate >= f.date ? f.endDate : f.date, from: '', to: '' });
        }
        const saved = await store.save('events', rec);
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã theo dõi lễ hội.' : 'Đã lưu.');
      },
    },
  });
}

function openFestivalPicker() {
  const render = () => {
    const followed = new Set(store.all('events').map((e) => e.key).filter(Boolean));
    return html`<ul class="list">${FESTIVALS.slice().sort((a, b) => a.from.localeCompare(b.from)).map((f) => html`<li><button type="button" class="row" data-act="follow" data-key="${f.key}" aria-pressed="${String(followed.has(f.key))}">
      <span class="badge sm${followed.has(f.key) ? ' done' : ' off'}">${followed.has(f.key) ? icon('check', 16) : '祭'}</span>
      <span class="row-main"><span class="row-title">${f.name} <span class="reading">${f.ja}</span></span>
      <span class="row-meta">${joinText([f.from === f.to ? md(f.from) : `${md(f.from)} – ${md(f.to)}`, prefShortJa(f.pref), f.note], ' / ')}</span></span>
    </button></li>`)}</ul>`;
  };
  return openSheet({
    title: 'Lễ hội lớn hằng năm',
    tall: true,
    body: html`<div class="stack"><p class="lede small">Chạm để theo dõi. Ngày ghi theo lịch thường lệ và có thể thay đổi, hãy xem trang chính thức trước khi đi.</p><div data-fest>${render()}</div></div>`,
    actions: {
      follow: async (el) => {
        const f = FESTIVALS.find((x) => x.key === el.dataset.key);
        const existing = store.all('events').find((e) => e.key === f.key);
        if (existing) await store.remove('events', existing.id);
        else await store.save('events', { key: f.key, name: `${f.name} (${f.ja})`, type: f.type || 'matsuri', pref: f.pref, from: f.from, to: f.to, note: f.note || '' });
        const host = document.querySelector('[data-fest]');
        if (host) host.innerHTML = String(render());
      },
    },
  });
}

export function view() {
  const db = store.snapshot();
  const now = today();
  const region = regionOf();
  const regionInfo = REGIONS.find((r) => r.id === region);
  const around = themesAround(now, region, 45);
  const calendar = regionCalendar(region);
  const mine = placesInSeason(db.places, now, { soonDays: 30 });
  const events = upcomingEvents(db.events || [], now);
  const year = now.slice(0, 4);
  const todayPct = (dayOfYear(now.slice(5)) / 365) * 100;

  const bar = (from, to) => {
    const a = dayOfYear(from);
    const b = dayOfYear(to);
    const seg = (x, y) => html`<i style="left:${((x - 1) / 365) * 100}%;width:${Math.max(1.2, ((y - x + 1) / 365) * 100)}%"></i>`;
    return a <= b ? seg(a, b) : html`${seg(a, 365)}${seg(1, b)}`;
  };

  const body = html`<div class="stack-lg">
    <form class="filters" data-change="region">
      <select name="region" aria-label="Vùng">${REGIONS.map((r) => html`<option value="${r.id}"${attr('selected', r.id === region)}>${r.vi} (${r.ja})</option>`)}</select>
    </form>

    <section>
      <div class="section-head"><h2>Đang mùa và sắp tới ở ${regionInfo.vi}</h2></div>
      ${around.length ? html`<ul class="list">${around.map((x) => html`<li class="row">
        <span class="badge${x.active ? '' : ' off'}">${x.theme.glyph}</span>
        <span class="row-main"><span class="row-title">${x.theme.vi} <span class="reading">${x.theme.ja}</span></span>
        <span class="row-meta">${joinText([`thường từ ${fmtDayMonth(x.start)} đến ${fmtDayMonth(x.end)}`, x.active ? (x.daysLeft <= 10 ? `sắp hết, còn ${x.daysLeft} ngày` : `còn ${x.daysLeft} ngày`) : `${x.daysUntil} ngày nữa`], ' / ')}</span></span>
        <span class="row-end pair">
          <a class="icon-btn" href="${searchUrl(`${x.theme.ja} ${year} ${regionInfo.ja} 見頃 予想`)}" target="_blank" rel="noopener" aria-label="Tra dự báo ${x.theme.vi} năm nay">${icon('search', 18)}</a>
          <button type="button" class="icon-btn" data-act="remind" data-theme="${x.theme.id}" aria-label="Tạo lịch nhắc cho ${x.theme.vi}">${icon('calendar', 18)}</button>
        </span>
      </li>`)}</ul>` : html`<p class="lede small">Trong 45 ngày tới chưa có mùa hoa hay lễ hội lớn nào ở vùng này.</p>`}
      <p class="lede small">Đây là khoảng thời gian thường gặp, mỗi năm có thể sớm muộn một hai tuần. App không có nguồn dự báo trực tiếp; chạm kính lúp để tra dự báo của năm nay.</p>
    </section>

    <section>
      <div class="section-head"><h2>Nơi của bạn đang vào mùa</h2></div>
      ${mine.length ? html`<ul class="list">${mine.map((x) => html`<li><a class="row" href="#/places/${x.place.id}">
        ${catBadge(x.place.category, { visited: !x.place.wish })}
        <span class="row-main"><span class="row-title">${x.place.name}</span>
        <span class="row-meta${x.active && x.daysLeft <= 7 ? ' late' : ''}">${joinText([x.label, x.active ? (x.daysLeft <= 7 ? `sắp hết mùa, còn ${x.daysLeft} ngày` : `đang mùa tới ${fmtDayMonth(x.end)}`) : `bắt đầu sau ${x.daysUntil} ngày`], ' / ')}</span></span>
        ${x.place.wish ? html`<span class="row-end"><span class="tag">muốn đi</span></span>` : ''}
      </a></li>`)}</ul>` : html`<p class="lede small">Gắn mùa đẹp cho địa điểm (hoa anh đào, lá đỏ, hoặc khoảng ngày bạn tự ghi) trong phần sửa địa điểm. Tới mùa, nơi đó sẽ hiện ở đây.</p>`}
    </section>

    <section>
      <div class="section-head"><h2>Lễ hội bạn theo dõi</h2></div>
      ${events.length ? html`<ul class="list">${events.map(({ ev, next }) => {
        const t = byId(EVENT_TYPES, ev.type) || EVENT_TYPES[0];
        return html`<li class="row">
          <button type="button" class="row-main as-button" data-act="edit-event" data-id="${ev.id}">
            <span class="row-title">${ev.name}</span>
            <span class="row-meta">${joinText([next.past ? `đã qua (${range(next.start, next.end)})` : range(next.start, next.end), ev.pref ? prefShortJa(ev.pref) : '', t.vi, next.past ? '' : next.active ? 'đang diễn ra' : `còn ${next.daysUntil} ngày`], ' / ')}</span>
            ${ev.note ? html`<span class="row-meta">${ev.note}</span>` : ''}
          </button>
          <span class="row-end pair">
            <a class="icon-btn" href="${/^https?:\/\//i.test(ev.url || '') ? ev.url : searchUrl(`${ev.name} ${next.start.slice(0, 4)} 日程`)}" target="_blank" rel="noopener" aria-label="Xem lịch chính thức của ${ev.name}">${icon('link', 18)}</a>
            ${next.past ? '' : html`<a class="icon-btn" href="${gcalUrl({ title: ev.name, start: next.start, end: next.end, details: ev.note || '' })}" target="_blank" rel="noopener" aria-label="Thêm ${ev.name} vào Google Calendar">${icon('calendar', 18)}</a>`}
          </span>
        </li>`;
      })}</ul>` : emptyState('Chưa theo dõi lễ hội nào', 'Chọn từ danh sách lễ hội lớn hằng năm, hoặc tự thêm sự kiện bạn không muốn bỏ lỡ.')}
      <div class="btn-row" style="margin-top:10px">
        <button type="button" class="btn grow" data-act="festivals">${icon('list', 18)}<span>Chọn từ lễ hội lớn</span></button>
        <button type="button" class="btn grow" data-act="add-event">${icon('plus', 18)}<span>Tự thêm</span></button>
      </div>
    </section>

    <section>
      <div class="section-head"><h2>Cả năm ở ${regionInfo.vi}</h2></div>
      <div class="plate pad season-chart" role="img" aria-label="Lịch mùa trong năm ở ${regionInfo.vi}">
        <div class="season-months"><span></span><div>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => html`<span>${n}</span>`)}</div></div>
        ${calendar.map((c) => html`<div class="season-row"><span class="name">${c.theme.vi}</span><div class="track">${bar(c.from, c.to)}<b style="left:${todayPct}%"></b></div></div>`)}
      </div>
      <details class="group" style="margin-top:10px"><summary>Xem dạng bảng</summary>
        <dl class="kv">${calendar.map((c) => html`<dt>${c.theme.vi}</dt><dd>${md(c.from)} – ${md(c.to)} (${SEASON_NAMES[c.theme.season].toLowerCase()})</dd>`)}</dl>
      </details>
    </section>
  </div>`;

  return {
    title: 'Mùa và lễ hội',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      region: (form) => store.setMeta('seasonRegion', form.elements.region.value),
      festivals: () => openFestivalPicker(),
      'add-event': () => openEventForm(),
      'edit-event': (el) => openEventForm(store.get('events', el.dataset.id)),
      remind: async (el) => {
        const t = THEMES.find((x) => x.id === el.dataset.theme);
        const w = t.windows[region];
        const next = nextWindow(w[0], w[1], now);
        const lead = 7;
        if (!(await confirmDialog(`Tạo lịch nhắc hằng năm cho ${t.vi.toLowerCase()} ở ${regionInfo.vi}, nhắc trước ${lead} ngày?`, { ok: 'Tạo lịch nhắc' }))) return;
        await store.save('reminders', { title: `${t.vi} ở ${regionInfo.vi}`, kind: 'season', repeat: 'yearly', startDate: next.start, endDate: next.end, leadDays: lead, notes: 'Khoảng thời gian thường gặp, hãy tra dự báo của năm nay.' });
        toast('Đã tạo lịch nhắc.', { action: { label: 'Xem lịch nhắc', run: () => { location.hash = '#/temple/reminders'; } } });
      },
    },
  };
}
