// Lịch đi chơi: ngày lễ Nhật, chuyến đi, lễ hội đang theo dõi, cuối tuần trống, kỳ nghỉ dài, ngày phép.

import { html, icon, joinText, attr } from '../dom.js';
import { today, fmtDate, fmtDayMonth, fmtDateLong, addDays, diffDays } from '../lib/dates.js';
import { holidayOn, isOffDay, isWeekend, upcomingHolidays, longBreaks, freeWeekends, monthGrid, companyOff } from '../lib/holidays.js';
import { upcomingEvents, crowdLevel } from '../lib/seasons.js';
import { sunTimes } from '../lib/sun.js';
import { gcalUrl } from '../lib/links.js';
import { hasPos } from '../lib/geo.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, toast } from './core.js';
import { openTripForm } from './trips.js';

const MONTHS = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const HOL_SHORT = { 振替休日: '振替', 国民の休日: '休日', 天皇誕生日: '天皇誕生', 勤労感謝の日: '勤労感謝', 建国記念の日: '建国記念', スポーツの日: 'スポーツ', みどりの日: 'みどり', こどもの日: 'こども', 憲法記念日: '憲法記念' };
const calPrefs = () => ({ maxLeave: 2, newYear: true, obon: false, ...store.getMeta('cal', {}) });
const tripEnd = (t) => (t.endDate && t.endDate >= t.startDate ? t.endDate : t.startDate);
const range = (a, b) => (a === b ? fmtDate(a) : `${fmtDayMonth(a)} – ${fmtDate(b)}`);

function eventsOn(date, events) {
  return events.filter((ev) => {
    if (ev.date) return ev.date <= date && (ev.endDate || ev.date) >= date;
    const md = date.slice(5);
    return ev.from && (ev.from <= (ev.to || ev.from) ? md >= ev.from && md <= (ev.to || ev.from) : md >= ev.from || md <= ev.to);
  });
}

function openDay(date) {
  const trips = store.all('trips').filter((t) => t.startDate <= date && tripEnd(t) >= date);
  const events = eventsOn(date, store.all('events'));
  const hol = holidayOn(date);
  const crowd = crowdLevel(date);
  const home = store.getMeta('home', null);
  const sun = hasPos(home) ? sunTimes(date, home.lat, home.lng) : null;
  return openSheet({
    title: fmtDateLong(date),
    body: html`<div class="stack">
      <dl class="kv plate">
        ${hol ? html`<dt>Ngày lễ</dt><dd>${hol.vi} (${hol.ja})</dd>` : ''}
        <dt>Dự đoán độ đông</dt><dd>${crowd.label}${crowd.reasons.length ? `: ${crowd.reasons.join(', ')}` : ''}</dd>
        ${sun ? html`<dt>Mặt trời</dt><dd>Mọc ${sun.sunrise}, lặn ${sun.sunset} (tại ${home.label || 'nhà'})</dd>` : ''}
        ${trips.length ? html`<dt>Chuyến đi</dt><dd>${trips.map((t) => html`<a href="#/trips/${t.id}" data-act="go">${t.name}</a> `)}</dd>` : ''}
        ${events.length ? html`<dt>Lễ hội</dt><dd>${events.map((e) => e.name).join(', ')}</dd>` : ''}
      </dl>
      <p class="lede small">Độ đông là ước đoán theo lịch (cuối tuần, ngày lễ, kỳ nghỉ dài), không phải số liệu thật.</p>
      ${date >= today() ? html`<div class="btn-row"><button type="button" class="btn btn-primary grow" data-act="trip">${icon('plus', 18)}<span>Lên chuyến đi từ ngày này</span></button></div>` : ''}
    </div>`,
    actions: {
      go: () => closeSheet(),
      trip: async () => {
        closeSheet();
        const t = await openTripForm(null, { startDate: date, endDate: date });
        if (t && !t.deleted) location.hash = `#/trips/${t.id}`;
      },
    },
  });
}

export function view(params, query = {}) {
  const now = today();
  const month = /^\d{4}-\d{2}$/.test(query.m || '') ? query.m : now.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const shift = (n) => {
    const d = new Date(y, m - 1 + n, 1, 12);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const trips = store.all('trips');
  const events = store.all('events');
  const prefs = calPrefs();
  const isOff = (d) => isOffDay(d) || companyOff(prefs)(d);
  const cells = monthGrid(y, m);
  const busy = trips.map((t) => ({ start: t.startDate, end: tripEnd(t) }));
  const holidays = upcomingHolidays(now, 150).slice(0, 6);
  const free = freeWeekends(now, 8, busy, isOff).slice(0, 5);
  const breaks = longBreaks(now, addDays(now, 365), { maxLeave: prefs.maxLeave, isOff }).slice(0, 12);
  const upcomingTrips = trips.filter((t) => tripEnd(t) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const soonEvents = upcomingEvents(events, now).filter((x) => !x.next.past).slice(0, 4);
  const year = Number(now.slice(0, 4));
  const leaveTotal = Number(store.getMeta('leave', {})[year]) || 0;
  const leaveUsed = trips.filter((t) => Number(t.startDate.slice(0, 4)) === year).reduce((n, t) => n + (Number(t.leaveDays) || 0), 0);

  const cell = (date) => {
    if (!date) return html`<span class="cal-pad"></span>`;
    const hol = holidayOn(date);
    const onTrip = trips.filter((t) => t.startDate <= date && tripEnd(t) >= date);
    const evs = eventsOn(date, events);
    const cls = joinText(['cal-day', hol || isWeekend(date) ? 'off' : '', onTrip.length ? 'has-trip' : '', date === now ? 'today' : '', companyOff(prefs)(date) && !hol && !isWeekend(date) ? 'company' : ''], ' ');
    const label = joinText([fmtDateLong(date), hol?.vi, onTrip.map((t) => `chuyến ${t.name}`).join(', '), evs.map((e) => e.name).join(', ')], ', ');
    return html`<button type="button" class="${cls}" data-act="day" data-date="${date}" aria-label="${label}">
      <span class="d">${Number(date.slice(8))}</span>
      ${hol ? html`<span class="h">${HOL_SHORT[hol.ja] || hol.ja.replace(/の日$/, '')}</span>` : evs.length ? html`<span class="h ev">${evs[0].name.slice(0, 5)}</span>` : ''}
    </button>`;
  };

  const body = html`<div class="stack-lg">
    <section class="plate pad stack">
      <div class="cal-head">
        <a class="icon-btn" href="#/calendar?m=${shift(-1)}" aria-label="Tháng trước">${icon('back')}</a>
        <h2>${MONTHS[m - 1]} ${y}</h2>
        <a class="icon-btn" href="#/calendar?m=${shift(1)}" aria-label="Tháng sau">${icon('next')}</a>
      </div>
      <div class="cal" role="group" aria-label="Lịch ${MONTHS[m - 1]} ${y}">
        ${DOW.map((d, i) => html`<span class="dow${i >= 5 ? ' off' : ''}" aria-hidden="true">${d}</span>`)}
        ${cells.map(cell)}
      </div>
      <p class="legend small"><span><i class="lg-off"></i>Ngày nghỉ, ngày lễ</span><span><i class="lg-trip"></i>Có chuyến đi</span></p>
      ${month !== now.slice(0, 7) ? html`<div class="btn-row"><a class="btn btn-sm" href="#/calendar">Về tháng này</a></div>` : ''}
    </section>

    ${upcomingTrips.length ? html`<section>
      <div class="section-head"><h2>Chuyến đi sắp tới</h2></div>
      <ul class="list">${upcomingTrips.map((t) => html`<li class="row">
        <a class="row-main" href="#/trips/${t.id}" style="text-decoration:none"><span class="row-title">${t.name}</span><span class="row-meta">${joinText([range(t.startDate, tripEnd(t)), t.startDate > now ? `còn ${diffDays(now, t.startDate)} ngày` : 'đang diễn ra'], ' / ')}</span></a>
        <a class="icon-btn" href="${gcalUrl({ title: t.name, start: t.startDate, end: tripEnd(t), details: t.notes || '' })}" target="_blank" rel="noopener" aria-label="Thêm ${t.name} vào Google Calendar">${icon('calendar', 20)}</a>
      </li>`)}</ul>
      <p class="lede small">Chạm biểu tượng lịch để thêm chuyến đi vào Google Calendar.</p>
    </section>` : ''}

    <section>
      <div class="section-head"><h2>Cuối tuần còn trống</h2></div>
      ${free.length ? html`<ul class="list">${free.map((w) => html`<li><button type="button" class="row" data-act="plan" data-start="${w.start}" data-end="${w.end}">
        <span class="badge${w.holiday ? '' : ' off'}"><span>${w.days}</span><small>ngày</small></span>
        <span class="row-main"><span class="row-title">${range(w.start, w.end)}</span><span class="row-meta">${joinText([w.holiday ? 'nghỉ dài nhờ ngày lễ' : 'cuối tuần thường', diffDays(now, w.start) > 0 ? `còn ${diffDays(now, w.start)} ngày` : 'đang diễn ra'], ' / ')}</span></span>
        ${icon('plus', 18)}
      </button></li>`)}</ul>` : html`<p class="lede small">Tám tuần tới bạn đều đã có kế hoạch.</p>`}
    </section>

    <section>
      <div class="section-head"><h2>Tìm kỳ nghỉ dài</h2></div>
      <form class="filters" data-change="prefs">
        <select name="maxLeave" aria-label="Số ngày phép tối đa">${[0, 1, 2, 3, 4].map((n) => html`<option value="${n}"${attr('selected', n === prefs.maxLeave)}>${n ? `Xin tối đa ${n} ngày phép` : 'Không xin phép'}</option>`)}</select>
        <label class="chip"><input type="checkbox" name="newYear"${attr('checked', prefs.newYear)}><span>Công ty nghỉ 29/12–3/1</span></label>
        <label class="chip"><input type="checkbox" name="obon"${attr('checked', prefs.obon)}><span>Nghỉ Obon 13–16/8</span></label>
      </form>
      ${breaks.length ? html`<ul class="list" style="margin-top:10px">${breaks.map((b) => html`<li><button type="button" class="row" data-act="plan" data-start="${b.start}" data-end="${b.end}" data-leave="${b.leave.length}">
        <span class="badge"><span>${b.days}</span><small>ngày</small></span>
        <span class="row-main"><span class="row-title">${range(b.start, b.end)}</span>
        <span class="row-meta">${joinText([b.leave.length ? `xin phép ${b.leave.map(fmtDayMonth).join(', ')}` : 'không cần xin phép', [...new Set(b.holidays.map((d) => holidayOn(d).vi))].slice(0, 3).join(', ')], ' / ')}</span></span>
        ${icon('plus', 18)}
      </button></li>`)}</ul>` : html`<p class="lede small" style="margin-top:10px">Không có đợt nghỉ nào từ 4 ngày trở lên với lựa chọn này.</p>`}
      <p class="lede small">Tính trong 12 tháng tới. Xuân phân và thu phân tính theo công thức thiên văn; lịch chính thức được công bố vào tháng 2 năm trước đó.</p>
    </section>

    <section>
      <div class="section-head"><h2>Ngày lễ sắp tới</h2></div>
      <ul class="list">${holidays.map((h) => html`<li class="row">
        <span class="badge off sm">祝</span>
        <span class="row-main"><span class="row-title">${h.vi} <span class="reading">${h.ja}</span></span><span class="row-meta">${fmtDateLong(h.date)}</span></span>
        <span class="row-end small muted">${diffDays(now, h.date) ? `còn ${diffDays(now, h.date)} ngày` : 'hôm nay'}</span>
      </li>`)}</ul>
    </section>

    ${soonEvents.length ? html`<section>
      <div class="section-head"><h2>Lễ hội bạn theo dõi</h2><a href="#/seasons">Mùa và lễ hội</a></div>
      <ul class="list">${soonEvents.map(({ ev, next }) => html`<li class="row"><span class="badge off sm">祭</span><span class="row-main"><span class="row-title">${ev.name}</span><span class="row-meta">${range(next.start, next.end)}</span></span><span class="row-end small muted">${next.active ? 'đang diễn ra' : `còn ${next.daysUntil} ngày`}</span></li>`)}</ul>
    </section>` : ''}

    <section class="plate pad stack">
      <div class="section-head"><h2>Ngày phép cho du lịch năm ${year}</h2></div>
      ${leaveTotal ? html`<div class="progress-line"><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${leaveTotal}" aria-valuenow="${leaveUsed}" aria-label="Ngày phép đã dùng"><div class="progress-fill" style="width:${Math.min(100, Math.round((leaveUsed / leaveTotal) * 100))}%"></div></div><span class="num">${String(leaveUsed).replace('.', ',')}/${String(leaveTotal).replace('.', ',')}</span></div>
        <p class="small">${leaveUsed > leaveTotal ? html`<strong class="late">Đã dùng quá ${String(leaveUsed - leaveTotal).replace('.', ',')} ngày.</strong>` : `Còn ${String(leaveTotal - leaveUsed).replace('.', ',')} ngày phép.`} Số đã dùng cộng từ ô “Số ngày phép dùng” của từng chuyến đi.</p>` : html`<p class="lede small">Nhập số ngày phép bạn dành cho du lịch để theo dõi đã dùng bao nhiêu.</p>`}
      <div class="btn-row"><button type="button" class="btn btn-sm" data-act="leave">${leaveTotal ? 'Sửa số ngày phép' : 'Nhập số ngày phép'}</button></div>
    </section>
  </div>`;

  return {
    title: 'Lịch đi chơi',
    tab: 'trips',
    back: '#/trips',
    body,
    actions: {
      day: (el) => openDay(el.dataset.date),
      plan: async (el) => {
        const t = await openTripForm(null, { startDate: el.dataset.start, endDate: el.dataset.end, leaveDays: Number(el.dataset.leave) || null });
        if (t && !t.deleted) location.hash = `#/trips/${t.id}`;
      },
      prefs: async (form) => {
        await store.setMeta('cal', { maxLeave: Number(form.elements.maxLeave.value), newYear: form.elements.newYear.checked, obon: form.elements.obon.checked });
      },
      leave: async () => {
        const total = await openSheet({
          title: `Ngày phép năm ${year}`,
          body: html`<form class="form" data-submit="ok" novalidate>
            ${field({ name: 'total', label: 'Số ngày phép dành cho du lịch', type: 'number', value: leaveTotal || '', min: 0, step: 0.5, suffix: 'ngày', full: true })}
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button></div>
          </form>`,
          actions: { ok: (form) => closeSheet(readForm(form).total ?? 0) },
        });
        if (total == null) return;
        await store.setMeta('leave', { ...store.getMeta('leave', {}), [year]: total });
        toast('Đã lưu số ngày phép.');
      },
    },
  };
}
