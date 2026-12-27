// Trang chủ: nước Nhật của bạn (bản đồ 47 tỉnh), ghi nhanh, việc sắp tới, ngày này năm xưa.

import { html, icon, joinText, joinHtml } from '../dom.js';
import { APP } from '../models.js';
import { today, fmtDate, fmtDayMonth, relDays, diffDays, localDay } from '../lib/dates.js';
import { buildIndex, totals, visitedPrefs, onThisDay } from '../lib/stats.js';
import { upcoming } from '../lib/reminders.js';
import { allRoutes, routeProgress } from '../lib/routes.js';
import * as store from '../store.js';
import { progressBar, photoImg, viewPhoto, busy, toast } from './core.js';
import { catBadge, placeRow } from './widgets.js';
import { tileMapSvg, openPref, wireTileKeys } from './prefmap.js';
import { openPlaceForm } from './place-form.js';
import { openItemForm } from './items.js';
import { checkInHere, addFromPhoto } from './quick.js';
import { loadDemo } from './data-view.js';
import { levelCard } from './game-view.js';
import { spendEntries, budgetState } from '../lib/money.js';
import { upcomingHolidays } from '../lib/holidays.js';
import { placesInSeason } from '../lib/seasons.js';
import { fmtYen } from '../lib/text.js';

const STATUS_LABEL = { active: 'đang diễn ra', soon: 'sắp tới', later: '', overdue: 'quá hạn' };

function welcome() {
  return html`<div class="stack-lg">
    <div class="sign g-culture">
      <div class="sign-main">
        <p class="sign-reading">${APP.ja}</p>
        <h2 class="sign-name">${APP.name}</h2>
        <p class="sign-sub">${APP.tagline}</p>
      </div>
    </div>
    <div class="plate pad stack">
      <p>Ghi lại những nơi bạn đã đến ở Nhật, gom thành chuyến đi, tô dần bản đồ 47 tỉnh. Chùa đền, goshuin và các tuyến hành hương có một mục riêng.</p>
      <p class="lede">Mọi thứ lưu ngay trên máy này, không cần tài khoản. Nhớ sao lưu định kỳ trong mục Khác.</p>
      <div class="btn-row">
        <button type="button" class="btn btn-primary grow" data-act="add-place">${icon('plus', 18)}<span>Thêm địa điểm đầu tiên</span></button>
        <button type="button" class="btn grow" data-act="demo">Xem thử với dữ liệu mẫu</button>
      </div>
    </div>
  </div>`;
}

export function view() {
  const db = store.snapshot();
  if (!db.places.length && !db.items.length && !db.trips.length) {
    return {
      title: '',
      tab: 'home',
      body: welcome(),
      actions: {
        'add-place': async () => {
          const p = await openPlaceForm();
          if (p && !p.deleted) location.hash = `#/places/${p.id}`;
        },
        demo: async (el) => {
          await busy(el, () => loadDemo());
          toast('Đã nạp dữ liệu mẫu. Bạn có thể xoá trong Khác → Dữ liệu.');
        },
      },
    };
  }

  const idx = buildIndex(db);
  const t = totals(db);
  const done = visitedPrefs(db);
  const now = today();
  const soon = upcoming(db.reminders, db.charms, now, 45).slice(0, 4);
  const memories = onThisDay(db, now);
  const recent = db.visits.filter((v) => idx.placeById.has(v.placeId)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || '').localeCompare(a.createdAt || ''))).slice(0, 5);
  const routes = allRoutes(db.routes).map((r) => ({ r, pr: routeProgress(r, db.progress) })).filter((x) => x.pr.count > 0 && !x.pr.complete)
    .sort((a, b) => (b.pr.lastDate || '').localeCompare(a.pr.lastDate || '')).slice(0, 2);
  const lastBackup = store.getMeta('lastBackup', null);
  const backupAge = lastBackup && localDay(lastBackup) ? diffDays(localDay(lastBackup), now) : null;
  const needBackup = db.visits.length + db.items.length >= 5 && (backupAge == null || backupAge > 30);
  // Ngân sách tháng và năm: báo khi chi tới 80% hoặc vượt.
  const budget = store.getMeta('budget', {});
  const spent = spendEntries(db);
  const sumWhere = (prefix) => spent.filter((e) => e.date.startsWith(prefix)).reduce((n, e) => n + e.amount, 0);
  const budgetAlerts = [
    { label: `tháng ${Number(now.slice(5, 7))}`, st: budgetState(sumWhere(now.slice(0, 7)), budget.month) },
    { label: `năm ${now.slice(0, 4)}`, st: budgetState(sumWhere(now.slice(0, 4)), budget.year) },
  ].filter((b) => b.st.level === 'warn' || b.st.level === 'over');
  // Dịp sắp tới: chuyến đi, ngày lễ, nơi đang vào mùa.
  const nextTrip = db.trips.filter((t) => (t.endDate || t.startDate) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const nextHoliday = upcomingHolidays(now, 30)[0];
  const justEnded = db.trips.filter((t) => { const end = t.endDate || t.startDate; return end < now && diffDays(end, now) <= 7 && db.visits.some((v) => v.tripId === t.id); }).sort((a, b) => (b.endDate || b.startDate).localeCompare(a.endDate || a.startDate))[0];
  const inSeason = placesInSeason(db.places, now, { soonDays: 14 });

  const body = html`<div class="stack-lg">
    <a class="ask" href="#/ai">${icon('spark', 22)}<span>Hỏi hoặc ra lệnh cho trợ lý</span>${icon('camera', 22)}</a>

    <section aria-label="Ghi nhanh">
      <div class="quick">
        <button type="button" class="btn" data-act="here"><span class="ic g-culture">${icon('locate', 22)}</span><span>Tôi đang ở đây</span></button>
        <button type="button" class="btn" data-act="photo"><span class="ic g-nature">${icon('camera', 22)}</span><span>Thêm từ ảnh</span></button>
        <button type="button" class="btn" data-act="goshuin"><span class="ic g-faith">${icon('stamp', 22)}</span><span>Thêm goshuin</span></button>
      </div>
    </section>

    <section class="plate pad stack home-map" aria-label="Bản đồ 47 tỉnh">
      <p>Bạn đã đặt chân tới <strong class="num">${done.size}</strong> trong 47 tỉnh, ghé <strong class="num">${t.places}</strong> địa điểm.</p>
      ${tileMapSvg(db)}
      <div class="btn-row"><a class="btn btn-sm" href="#/prefectures">Xem theo tỉnh và vùng</a><a class="btn btn-sm" href="#/stats">Thống kê</a></div>
    </section>

    ${levelCard(db, now)}
    <a class="btn btn-block" href="#/today">${icon('spark', 18)}<span>Hôm nay đi đâu? Nhờ AI lập lịch trình</span></a>

    ${budgetAlerts.map((b) => html`<p class="notice">${b.st.level === 'over' ? html`Chi tiêu ${b.label} đã <strong>vượt ngân sách ${fmtYen(-b.st.left)}</strong>.` : html`Chi tiêu ${b.label} đã tới ${b.st.pct}% ngân sách, còn ${fmtYen(b.st.left)}.`} <a href="#/stats"><strong>Xem chi tiêu</strong></a></p>`)}

    ${justEnded ? html`<p class="notice">Chuyến <strong>${justEnded.name}</strong> vừa kết thúc. <a href="#/trips/${justEnded.id}?tab=memo"><strong>Xem tổng kết chuyến đi</strong></a></p>` : ''}

    ${nextTrip || nextHoliday || inSeason.length ? html`<section>
      <div class="section-head"><h2>Dịp sắp tới</h2><a href="#/calendar">Lịch</a></div>
      <ul class="list">
        ${nextTrip ? html`<li><a class="row" href="#/trips/${nextTrip.id}"><span class="badge g-culture">${icon('bag', 18)}</span><span class="row-main"><span class="row-title">${nextTrip.name}</span><span class="row-meta">${fmtDate(nextTrip.startDate)}</span></span><span class="row-end">${nextTrip.startDate > now ? relDays(nextTrip.startDate, now) : html`<span class="tag hot">đang đi</span>`}</span></a></li>` : ''}
        ${nextHoliday ? html`<li><a class="row" href="#/calendar"><span class="badge off">祝</span><span class="row-main"><span class="row-title">${nextHoliday.vi} <span class="reading">${nextHoliday.ja}</span></span><span class="row-meta">${fmtDate(nextHoliday.date)}</span></span><span class="row-end">${relDays(nextHoliday.date, now)}</span></a></li>` : ''}
        ${inSeason.length ? html`<li><a class="row" href="#/seasons"><span class="badge off">季</span><span class="row-main"><span class="row-title">${inSeason.length} nơi của bạn ${inSeason.some((x) => x.active) ? 'đang vào mùa' : 'sắp vào mùa'}</span><span class="row-meta">${joinText(inSeason.slice(0, 3).map((x) => x.place.name))}</span></span>${icon('next', 18)}</a></li>` : ''}
      </ul>
    </section>` : ''}

    ${needBackup ? html`<p class="notice">${backupAge == null ? 'Bạn chưa sao lưu lần nào.' : `Lần sao lưu gần nhất là ${backupAge} ngày trước.`} Dữ liệu chỉ nằm trên máy này. <a href="#/data"><strong>Sao lưu ngay</strong></a></p>` : ''}

    ${soon.length ? html`<section>
      <div class="section-head"><h2>Sắp tới</h2><a href="#/temple/reminders">Lịch nhắc</a></div>
      <ul class="list">${soon.map((s) => html`<li><a class="row" href="${s.charmId ? '#/temple/charms' : '#/temple/reminders'}">
        <span class="badge ${s.status === 'overdue' ? 'g-shu' : 'off'}">${icon(s.kind === 'omamori' ? 'heart' : 'calendar', 18)}</span>
        <span class="row-main"><span class="row-title">${s.title}</span>
        <span class="row-meta">${joinText([s.start === s.end ? fmtDate(s.start) : `${fmtDayMonth(s.start)} – ${fmtDate(s.end)}`, store.get('places', s.placeId)?.name], ' / ')}</span></span>
        <span class="row-end">${s.status === 'active' || s.status === 'overdue' ? html`<span class="tag ${s.status === 'overdue' ? 'shu' : 'hot'}">${STATUS_LABEL[s.status]}</span>` : relDays(s.start, now)}</span>
      </a></li>`)}</ul>
    </section>` : ''}

    ${memories.length ? html`<section>
      <div class="section-head"><h2>Ngày này năm xưa</h2></div>
      <ul class="list">${memories.map((m) => html`<li class="row">
        <span class="badge off"><span>${m.yearsAgo}</span><small>năm</small></span>
        <span class="row-main"><span class="row-title">${fmtDate(`${m.year}${now.slice(4)}`)}</span>
        <span class="row-meta">${joinHtml([
          ...m.visits.map((x) => html`<a href="#/places/${x.place.id}">${x.place.name}</a>`),
          m.items.length ? `${m.items.length} vật sưu tầm` : '',
        ])}</span></span>
        ${m.visits[0]?.visit.photoIds?.[0] ? html`<button type="button" class="row-thumb photo" data-act="photo-view" data-id="${m.visits[0].visit.photoIds[0]}" aria-label="Xem ảnh">${photoImg(m.visits[0].visit.photoIds[0])}</button>` : ''}
      </li>`)}</ul>
    </section>` : ''}

    ${routes.length ? html`<section>
      <div class="section-head"><h2>Hành hương đang đi</h2><a href="#/temple/routes">Tất cả tuyến</a></div>
      <ul class="list">${routes.map(({ r, pr }) => html`<li><a class="row" href="#/temple/routes/${r.id}">
        <span class="badge g-faith">巡</span>
        <span class="row-main"><span class="row-title">${r.name} <span class="reading">${r.ja}</span></span>
        <span class="progress-line">${progressBar(pr.count, pr.total, r.name)}<span class="num">${pr.count}/${pr.total}</span></span>
        ${pr.next ? html`<span class="row-meta">Kế tiếp: ${r.numbered ? `#${pr.next.no} ` : ''}${pr.next.name}</span>` : ''}</span>
      </a></li>`)}</ul>
    </section>` : ''}

    ${recent.length ? html`<section>
      <div class="section-head"><h2>Ghé gần đây</h2><a href="#/places">Tất cả địa điểm</a></div>
      <ul class="list">${recent.map((v) => {
        const p = idx.placeById.get(v.placeId);
        return html`<li><a class="row" href="#/places/${p.id}">
          ${catBadge(p.category)}
          <span class="row-main"><span class="row-title">${p.name}</span><span class="row-meta">${joinText([fmtDate(v.date), v.companions ? `cùng ${v.companions}` : ''], ' / ')}</span></span>
          ${v.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(v.photoIds[0])}</span>` : ''}
        </a></li>`;
      })}</ul>
    </section>` : html`<section><ul class="list">${db.places.slice(0, 3).map((p) => placeRow(p, idx))}</ul></section>`}
  </div>
  <button type="button" class="fab" data-act="add-place">${icon('plus')}<span>Địa điểm</span></button>`;

  return {
    title: '',
    tab: 'home',
    body,
    actions: {
      pref: (el) => openPref(Number(el.dataset.code)),
      here: (el) => checkInHere(el),
      photo: () => addFromPhoto(),
      goshuin: () => openItemForm(null, { kind: 'goshuin' }),
      'add-place': async () => {
        const p = await openPlaceForm();
        if (p && !p.deleted) location.hash = `#/places/${p.id}`;
      },
      'photo-view': (el) => viewPhoto(el.dataset.id),
    },
    mount: (root) => wireTileKeys(root),
  };
}
