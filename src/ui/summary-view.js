// Tổng kết theo tháng hoặc năm: đi những đâu, nơi nào đi nhiều lần, nơi bị nhập trùng, chi tiêu.

import { html, icon, joinText, raw } from '../dom.js';
import { pref } from '../data/prefectures.js';
import { today, fmtDate, yearOf, monthOf } from '../lib/dates.js';
import { fmtNumber, fmtYen } from '../lib/text.js';
import { yearsWithData, periodReview, buildIndex } from '../lib/stats.js';
import { spendByGroup } from '../lib/money.js';
import { duplicatePairs, mergePlaces, moveStops, pairKey } from '../lib/duplicates.js';
import { periodPrompt } from '../lib/ai-prompts.js';
import { stars, emptyState, photoImg, rerender, toast, busy, copyText, openSheet, closeSheet, field, readForm, chooseDialog } from './core.js';
import * as store from '../store.js';
import { catBadge } from './widgets.js';
import { aiButton, needAi, askText } from './ai-ui.js';
import { colChart, barChart, wireChartTips } from './charts.js';
import { budgetBlock } from './trip-plan.js';

const ui = { mode: 'month', month: '', year: '' };

const shiftMonth = (m, n) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Gộp `drop` vào `keep`; hoàn tác được. */
async function merge(keep, drop) {
  const undo = await store.track(async () => {
    const { puts, dels } = mergePlaces(store.snapshot(), keep, drop);
    const planner = store.getMeta('planner', null);
    await store.saveMany(puts);
    for (const [name, id] of dels) await store.remove(name, id);
    if (planner?.stops) await store.setMeta('planner', { ...planner, stops: moveStops(planner.stops, keep, drop) });
  });
  toast(`Đã gộp vào ${store.get('places', keep).name}.`, { action: { label: 'Hoàn tác', run: async () => { await undo(); toast('Đã hoàn tác.'); } }, ms: 9000 });
}

function duplicatesBlock(db) {
  const pairs = duplicatePairs(db.places, store.getMeta('notDuplicates', []));
  if (!pairs.length) return '';
  const idx = buildIndex(db);
  const line = (p) => joinText([p.city || (pref(p.pref)?.romaji ?? ''), `${idx.visitCount(p.id)} lượt ghé`], ', ');
  return html`<section class="stack">
    <div class="section-head"><h2>Có vẻ bị nhập trùng</h2><span class="num">${pairs.length}</span></div>
    <p class="lede small">Cùng một nơi nhưng nằm ở hai mục. Gộp lại thì lượt ghé, ảnh và goshuin dồn về một mục.</p>
    <ul class="list">${pairs.slice(0, 20).map(({ a, b, why }) => html`<li class="row dup">
      <span class="row-main vstack"><span class="row-title"><a href="#/places/${a.id}">${a.name}</a> và <a href="#/places/${b.id}">${b.name}</a></span>
        <span class="row-meta">${why}: ${line(a)} / ${line(b)}</span>
        <span class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="merge" data-a="${a.id}" data-b="${b.id}">Gộp làm một</button>
          <button type="button" class="btn btn-sm" data-act="keep-both" data-key="${pairKey(a.id, b.id)}">Là hai nơi khác nhau</button></span></span>
    </li>`)}</ul>
  </section>`;
}

export function view() {
  const db = store.snapshot();
  const now = today();
  if (!db.visits.length && !db.items.length && !db.foods.length) {
    return { title: 'Tổng kết', tab: 'diary', back: '#/diary', body: html`${emptyState('Chưa có gì để tổng kết', 'Ghi vài lượt ghé, goshuin hoặc món ăn, số liệu sẽ hiện ở đây.')}${duplicatesBlock(db)}` };
  }
  const years = [...new Set([Number(now.slice(0, 4)), ...yearsWithData(db)])].sort((a, b) => b - a);
  // Đầu tháng chưa ghi gì thì mở tháng gần nhất có ghi chép, đừng hiện toàn số 0.
  const dates = (db.visits.length ? db.visits : [...db.items, ...db.foods]).map((x) => x.date).filter((d) => d && d <= now).sort();
  const month = ui.month || (dates.at(-1) || now).slice(0, 7);
  const year = ui.year || now.slice(0, 4);
  const monthly = ui.mode === 'month';
  const period = monthly ? month : year;
  const r = periodReview(db, period);
  const budget = store.getMeta('budget', {}) || {};
  const groups = spendByGroup(db, monthly ? { year: yearOf(`${month}-01`), month: monthOf(`${month}-01`) } : { year: Number(year) }).filter((g) => g.value > 0).sort((a, b) => b.value - a.value);
  const prefCount = r.prefs.map((c) => ({ label: pref(c).romaji, value: new Set(r.visitList.filter((x) => x.place.pref === c).map((x) => x.place.id)).size })).sort((a, b) => b.value - a.value);
  const text = store.getMeta('reviews', {})?.[period]?.text;

  const body = html`<div class="stack-lg">
    <div class="stack">
      <div class="seg" role="group" aria-label="Kỳ tổng kết"><button type="button" data-act="mode" data-v="month" aria-pressed="${String(monthly)}">Theo tháng</button><button type="button" data-act="mode" data-v="year" aria-pressed="${String(!monthly)}">Theo năm</button></div>
      ${monthly ? html`<div class="stepper"><button type="button" class="icon-btn" data-act="step" data-n="-1" aria-label="Tháng trước">${icon('back')}</button><strong>Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}</strong><button type="button" class="icon-btn" data-act="step" data-n="1" aria-label="Tháng sau"${month >= now.slice(0, 7) ? raw(' disabled') : ''}>${icon('next')}</button></div>`
        : html`<select aria-label="Năm" data-change="year">${years.map((y) => html`<option value="${y}"${String(y) === year ? raw(' selected') : ''}>Năm ${y}</option>`)}</select>`}
    </div>

    <div class="stat-grid">
      <div class="stat"><div class="v num">${r.places}</div><div class="l">nơi đã đến${r.newPlaces.length ? `, ${r.newPlaces.length} nơi mới` : ''}</div></div>
      <div class="stat"><div class="v num">${r.visits}</div><div class="l">lượt ghé trong ${r.days} ngày</div></div>
      <div class="stat"><div class="v num">${r.goshuin}</div><div class="l">goshuin</div></div>
      <div class="stat"><div class="v num">${fmtYen(r.spend) || '¥0'}</div><div class="l">đã chi</div></div>
    </div>

    ${r.visits + r.goshuin + r.foods ? html`<section class="stack">
      ${text ? html`<div class="plate pad pre">${text}</div>` : ''}
      <div class="btn-row">${aiButton('write', text ? 'Nhờ AI viết lại' : 'Nhờ AI viết lời tổng kết')}${text ? html`<button type="button" class="btn btn-sm" data-act="copy">${icon('share', 18)}<span>Chép</span></button>` : ''}</div>
    </section>` : html`<p class="lede">Chưa ghi gì trong ${r.label}.</p>`}

    ${r.repeated.length ? html`<section>
      <div class="section-head"><h2>Nơi đi nhiều lần</h2></div>
      <ul class="list">${r.repeated.slice(0, 10).map((x) => html`<li><a class="row" href="#/places/${x.place.id}">${catBadge(x.place.category)}<span class="row-main"><span class="row-title">${x.place.name}</span><span class="row-meta">${joinText([`gần nhất ${fmtDate(x.last)}`, x.all > x.count ? `tổng cộng ${x.all} lần` : ''], ' / ')}</span></span><span class="row-end"><span class="tag hot">${x.count} lần</span></span></a></li>`)}</ul>
    </section>` : r.visits ? html`<p class="lede small">Trong ${r.label} không có nơi nào bạn đi hai lần.</p>` : ''}

    ${duplicatesBlock(db)}

    ${r.visits ? colChart({ title: 'Lượt ghé', sub: monthly ? 'Theo ngày trong tháng' : 'Theo tháng trong năm', rows: r.chart.map((c) => ({ label: monthly ? `Ngày ${c.no}/${Number(month.slice(5))}` : `Tháng ${c.no}`, short: !monthly || c.no === 1 || c.no % 5 === 0 ? String(c.no) : '', value: c.visits })), fmt: fmtNumber }) : ''}

    ${r.visitList.length && monthly ? html`<section>
      <div class="section-head"><h2>Đã đi trong tháng</h2></div>
      <ul class="list">${r.visitList.map(({ visit, place }) => html`<li><a class="row" href="#/places/${place.id}">${catBadge(place.category, { size: 'sm' })}<span class="row-main"><span class="row-title">${place.name}</span><span class="row-meta">${fmtDate(visit.date)}</span></span>${visit.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(visit.photoIds[0])}</span>` : ''}</a></li>`)}</ul>
    </section>` : ''}

    ${prefCount.length ? barChart({ title: `${r.prefs.length} tỉnh`, sub: r.newPrefs.length ? `Lần đầu tới: ${r.newPrefs.map((c) => pref(c).romaji).join(', ')}` : 'Số nơi đã đến ở mỗi tỉnh', rows: prefCount.slice(0, 10) }) : ''}

    ${r.bestRated.length || r.bestFoods.length ? html`<section>
      <div class="section-head"><h2>Đáng nhớ nhất</h2></div>
      <ul class="list">${r.bestRated.map((p) => html`<li><a class="row" href="#/places/${p.id}">${catBadge(p.category)}<span class="row-main"><span class="row-title">${p.name}</span></span><span class="row-end">${stars(p.rating)}</span></a></li>`)}
        ${r.bestFoods.map((f) => html`<li><a class="row" href="#/diary?t=food"><span class="badge">食</span><span class="row-main"><span class="row-title">${f.name}</span><span class="row-meta">${store.get('places', f.placeId)?.name || f.shop || 'Món ngon'}</span></span><span class="row-end">${stars(f.taste)}</span></a></li>`)}</ul>
    </section>` : ''}

    ${groups.length ? barChart({ title: `Chi tiêu: ${fmtYen(r.spend)}`, sub: 'Cộng từ goshuin, chi tại điểm, món ăn và các khoản chi của chuyến đi', rows: groups.map((g) => ({ label: g.vi, value: g.value })), fmt: fmtYen }) : ''}
    <section class="stack">
      <div class="section-head"><h2>Ngân sách</h2><button type="button" class="linklike" data-act="budget">${budget.month || budget.year ? 'Sửa' : 'Đặt mức chi'}</button></div>
      ${budgetBlock(r.spend, monthly ? budget.month : budget.year, `Ngân sách ${r.label}`) || html`<p class="lede small">Đặt mức chi mỗi tháng hoặc mỗi năm để so với số đã chi.</p>`}
    </section>
  </div>`;

  return {
    title: 'Tổng kết',
    tab: 'diary',
    back: '#/diary',
    body,
    actions: {
      mode: (el) => {
        ui.mode = el.dataset.v;
        rerender();
      },
      step: (el) => {
        ui.month = shiftMonth(month, Number(el.dataset.n));
        rerender();
      },
      year: (el) => {
        ui.year = el.value;
        rerender();
      },
      merge: async (el) => {
        const a = store.get('places', el.dataset.a);
        const b = store.get('places', el.dataset.b);
        const keep = await chooseDialog('Giữ mục nào? Mục kia được gộp vào.', [a, b].map((p) => ({ id: p.id, label: p.name, hint: joinText([p.reading, p.city, `${store.all('visits').filter((v) => v.placeId === p.id).length} lượt ghé`]) })));
        if (keep) await merge(keep, keep === a.id ? b.id : a.id);
      },
      'keep-both': (el) => store.setMeta('notDuplicates', [...new Set([...store.getMeta('notDuplicates', []), el.dataset.key])]),
      write: async (el) => {
        if (!needAi()) return;
        const out = await busy(el, () => askText(periodPrompt(r)));
        if (out) await store.setMeta('reviews', { ...store.getMeta('reviews', {}), [period]: { text: out, at: now } });
      },
      copy: async () => toast((await copyText(text)) ? 'Đã chép lời tổng kết.' : 'Không chép được.'),
      budget: async () => {
        const f = await openSheet({
          title: 'Ngân sách đi chơi',
          body: html`<form class="form" data-submit="ok" novalidate>
            ${field({ name: 'month', label: 'Mỗi tháng', type: 'number', value: budget.month || '', suffix: 'yên', min: 0, step: 1000, inputmode: 'numeric' })}
            ${field({ name: 'year', label: 'Cả năm', type: 'number', value: budget.year || '', suffix: 'yên', min: 0, step: 10000, inputmode: 'numeric' })}
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button></div>
          </form>`,
          actions: { ok: (form) => closeSheet(readForm(form)) },
        });
        if (f) await store.setMeta('budget', { month: f.month || 0, year: f.year || 0 });
      },
    },
    mount: (root) => wireChartTips(root),
  };
}
