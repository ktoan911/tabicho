// Thống kê: theo năm/tháng, theo tỉnh, chùa và đền, loại địa điểm, chi tiêu.
// Biểu đồ dựng bằng HTML/CSS thuần: một màu cho một chuỗi, nhãn chọn lọc, có bảng số liệu đi kèm.

import { html, raw } from '../dom.js';
import { pref } from '../data/prefectures.js';
import { fmtNumber, fmtYen } from '../lib/text.js';
import * as S from '../lib/stats.js';
import * as store from '../store.js';
import { spendByMonth, topMonth, avgPerOutingDay, spendEntries } from '../lib/money.js';
import { today } from '../lib/dates.js';
import { rerender, emptyState, openSheet, closeSheet, field, readForm, toast } from './core.js';
import { budgetBlock } from './trip-plan.js';

const ui = { year: '', metric: 'visits' };
const METRICS = [['visits', 'Lượt ghé'], ['newPlaces', 'Địa điểm mới'], ['goshuin', 'Goshuin'], ['spend', 'Chi tiêu']];

function tableView(head, rows) {
  return html`<details class="table-view"><summary>Xem bảng số liệu</summary>
    <table class="data"><thead><tr>${head.map((h, i) => html`<th class="${i ? 'n' : ''}">${h}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr>${r.map((c, i) => html`<td class="${i ? 'n' : ''}">${c}</td>`)}</tr>`)}</tbody></table></details>`;
}

/** Biểu đồ cột một chuỗi. rows = [{label, value}] */
export function colChart({ title, sub, rows, fmt = fmtNumber, unit = '' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const maxIdx = rows.reduce((best, r, i) => (r.value > rows[best].value ? i : best), 0);
  const total = rows.reduce((n, r) => n + r.value, 0);
  return html`<div class="plate chart" data-chart>
    <h3>${title}</h3><p class="sub">${sub}</p>
    ${total ? html`
      <div class="cols" role="group" aria-label="${title}">${rows.map((r, i) => html`<button type="button" class="col" data-tip="${r.label}: ${fmt(r.value)}${unit}" aria-label="${r.label}: ${fmt(r.value)}${unit}">
        ${r.value && (i === maxIdx || i === rows.length - 1) ? html`<span class="val">${fmt(r.value)}</span>` : ''}
        <span class="bar" style="height:${r.value ? Math.max(2, (r.value / max) * 82) : 0}%"></span>
      </button>`)}</div>
      <div class="col-labels" aria-hidden="true">${rows.map((r) => html`<span>${r.short ?? r.label}</span>`)}</div>
      <p class="chart-tip" aria-live="polite">Chạm vào một cột để xem số liệu.</p>
      ${tableView(['', title], rows.map((r) => [r.label, `${fmt(r.value)}${unit}`]))}`
      : html`<p class="lede small">Chưa có số liệu.</p>`}
  </div>`;
}

/** Biểu đồ thanh ngang, giá trị ghi ở đầu thanh. rows = [{label, value}] */
export function barChart({ title, sub, rows, fmt = fmtNumber }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return html`<div class="plate chart">
    <h3>${title}</h3><p class="sub">${sub}</p>
    ${rows.length ? html`<div class="hbars" role="list">${rows.map((r) => html`
      <span class="name" role="listitem">${r.label}</span>
      <span class="track" aria-hidden="true"><span class="bar" style="display:block;width:${(r.value / max) * 100}%"></span></span>
      <span class="v">${fmt(r.value)}</span>`)}</div>` : html`<p class="lede small">Chưa có số liệu.</p>`}
  </div>`;
}

/** Thanh chia hai phần (một tổng thể, hai thành phần). */
function splitBar({ title, sub, a, b }) {
  const total = a.value + b.value;
  const pa = total ? Math.round((a.value / total) * 100) : 0;
  return html`<div class="plate chart">
    <h3>${title}</h3><p class="sub">${sub}</p>
    ${total ? html`
      <div class="segbar" role="img" aria-label="${a.label} ${a.value} (${pa}%), ${b.label} ${b.value} (${100 - pa}%)">
        ${a.value ? html`<div class="s1" style="flex:${a.value}">${pa >= 12 ? `${pa}%` : ''}</div>` : ''}
        ${b.value ? html`<div class="s2" style="flex:${b.value}">${100 - pa >= 12 ? `${100 - pa}%` : ''}</div>` : ''}
      </div>
      <div class="legend"><span><i style="background:var(--series-1)"></i>${a.label}: ${a.value}</span><span><i style="background:var(--series-2)"></i>${b.label}: ${b.value}</span></div>`
      : html`<p class="lede small">Chưa có số liệu.</p>`}
  </div>`;
}

export function view() {
  const db = store.snapshot();
  const years = S.yearsWithData(db);
  const year = ui.year ? Number(ui.year) : null;
  if (!db.visits.length && !db.items.length) {
    return { title: 'Thống kê', tab: 'more', back: '#/more', body: emptyState('Chưa có gì để thống kê', 'Ghi vài lượt ghé hoặc goshuin, số liệu sẽ hiện ở đây.') };
  }
  const now = today();
  const budgetYear = year || Number(now.slice(0, 4));
  const monthly = spendByMonth(db, budgetYear);
  const top = topMonth(db, budgetYear);
  const avg = avgPerOutingDay(db, budgetYear);
  const budget = store.getMeta('budget', {});
  const all = spendEntries(db);
  const monthSpent = all.filter((e) => e.date.slice(0, 7) === now.slice(0, 7)).reduce((n, e) => n + e.amount, 0);
  const yearSpent = all.filter((e) => e.date.slice(0, 4) === now.slice(0, 4)).reduce((n, e) => n + e.amount, 0);
  const t = S.totals(db, year);
  const metricLabel = METRICS.find(([v]) => v === ui.metric)[1];
  const isYen = ui.metric === 'spend';
  let timeRows;
  if (year) {
    const months = S.byMonth(db, year);
    timeRows = months.map((m) => ({ label: `Tháng ${m.month}/${year}`, short: String(m.month), value: ui.metric === 'goshuin' ? m.goshuin : m.visits }));
  } else {
    timeRows = S.byYear(db).map((y) => ({ label: `Năm ${y.year}`, short: String(y.year).slice(years.length > 6 ? 2 : 0), value: y[ui.metric] }));
  }
  const byMonthOnly = year && (ui.metric === 'newPlaces' || ui.metric === 'spend');
  const prefs = [...S.byPrefecture(db, year).values()].sort((a, b) => b.places - a.places || b.visits - a.visits);
  const faith = S.faithSplit(db, year);
  const cats = S.byCategory(db, year);
  const spend = S.spend(db, year);

  const body = html`<div class="stack-lg">
    <div class="filters">
      <select aria-label="Năm" data-change="year"><option value="">Mọi năm</option>${years.map((y) => html`<option value="${y}"${ui.year === String(y) ? raw(' selected') : ''}>${y}</option>`)}</select>
      <select aria-label="Số liệu theo thời gian" data-change="metric">${METRICS.map(([v, l]) => html`<option value="${v}"${ui.metric === v ? raw(' selected') : ''}>${l}</option>`)}</select>
    </div>

    <div class="stat-grid">
      <div class="stat"><div class="v num">${fmtNumber(t.places)}</div><div class="l">địa điểm đã đến</div></div>
      <div class="stat"><div class="v num">${fmtNumber(t.visits)}</div><div class="l">lượt ghé</div></div>
      <a class="stat" href="#/prefectures"><div class="v num">${t.prefs}<span class="small muted">/47</span></div><div class="l">tỉnh${year ? ` trong ${year}` : ''}</div></a>
      <a class="stat" href="#/temple/goshuin"><div class="v num">${fmtNumber(t.goshuin)}</div><div class="l">goshuin</div></a>
    </div>

    ${colChart({
      title: `${byMonthOnly ? 'Lượt ghé' : metricLabel} theo ${year ? 'tháng' : 'năm'}`,
      sub: year ? `Năm ${year}${byMonthOnly ? ' (số liệu này chỉ xem được theo năm)' : ''}` : 'Từ năm đầu tiên có ghi chép tới nay',
      rows: timeRows, fmt: isYen && !year ? fmtYen : fmtNumber,
    })}

    ${barChart({ title: 'Tỉnh đi nhiều nhất', sub: 'Số địa điểm đã đến ở mỗi tỉnh', rows: prefs.slice(0, 10).map((p) => ({ label: pref(p.code).romaji, value: p.places })) })}

    ${splitBar({ title: 'Chùa và đền', sub: `Theo số nơi đã đến. Goshuin: ${faith.templeGoshuin} từ chùa, ${faith.shrineGoshuin} từ đền.`, a: { label: 'Chùa', value: faith.templePlaces }, b: { label: 'Đền', value: faith.shrinePlaces } })}

    ${barChart({ title: 'Loại địa điểm', sub: 'Số địa điểm đã đến theo từng loại', rows: cats.map((c) => ({ label: c.label, value: c.value })) })}

    ${barChart({ title: `Chi tiêu: ${fmtYen(spend.total) || '¥0'}`, sub: 'Cộng từ phí goshuin, chi phí tại điểm, omamori, món ăn, vé tàu và các khoản chi của chuyến đi', rows: spend.rows.slice().sort((a, b) => b.value - a.value), fmt: fmtYen })}

    ${colChart({ title: `Chi tiêu từng tháng năm ${budgetYear}`, sub: top ? `Tháng tiêu nhiều nhất: tháng ${top.month} (${fmtYen(top.amount)}). Trung bình ${fmtYen(avg.avg) || '¥0'} cho mỗi ngày đi chơi.` : 'Chưa có khoản chi nào trong năm này.', rows: monthly.map((v, i) => ({ label: `Tháng ${i + 1}/${budgetYear}`, short: String(i + 1), value: v })), fmt: fmtYen })}

    <section class="stack">
      <div class="section-head"><h2>Ngân sách du lịch</h2><button type="button" class="linklike" data-act="budget">${budget.month || budget.year ? 'Sửa ngân sách' : 'Đặt ngân sách'}</button></div>
      ${budget.month || budget.year ? html`${budgetBlock(monthSpent, budget.month, `Tháng ${Number(now.slice(5, 7))}`)}${budgetBlock(yearSpent, budget.year, `Năm ${now.slice(0, 4)}`)}`
        : html`<p class="lede small">Đặt mức chi cho mỗi tháng hoặc cả năm. App báo ở trang chủ khi bạn chi tới 80% và khi vượt.</p>`}
    </section>
  </div>`;

  return {
    title: 'Thống kê và ngân sách',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      year: (el) => {
        ui.year = el.value;
        rerender();
      },
      metric: (el) => {
        ui.metric = el.value;
        rerender();
      },
      budget: async () => {
        const saved = await openSheet({
          title: 'Ngân sách du lịch',
          body: html`<form class="form" data-submit="ok" novalidate>
            ${field({ name: 'month', label: 'Mỗi tháng', type: 'number', value: budget.month || '', suffix: 'yên', min: 0, step: 1000, inputmode: 'numeric' })}
            ${field({ name: 'year', label: 'Cả năm', type: 'number', value: budget.year || '', suffix: 'yên', min: 0, step: 10000, inputmode: 'numeric' })}
            <p class="lede small">Bỏ trống ô nào thì không theo dõi mức đó. Ngân sách của từng chuyến đặt trong trang chuyến đi.</p>
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button></div>
          </form>`,
          actions: { ok: (form) => closeSheet(readForm(form)) },
        });
        if (!saved) return;
        await store.setMeta('budget', { month: saved.month || 0, year: saved.year || 0 });
        toast('Đã lưu ngân sách.');
      },
    },
    mount: (root) => wireChartTips(root),
  };
}

/** Rê chuột, focus hoặc chạm vào cột thì hiện số liệu ở dòng dưới biểu đồ. */
export function wireChartTips(root) {
  const show = (e) => {
    const col = e.target.closest?.('.col');
    if (!col) return;
    const chart = col.closest('[data-chart]');
    chart.querySelectorAll('.col[aria-pressed="true"]').forEach((c) => c.removeAttribute('aria-pressed'));
    col.setAttribute('aria-pressed', 'true');
    chart.querySelector('.chart-tip').textContent = col.dataset.tip;
  };
  root.addEventListener('click', show);
  root.addEventListener('mouseover', show);
  root.addEventListener('focusin', show);
  return () => {
    root.removeEventListener('click', show);
    root.removeEventListener('mouseover', show);
    root.removeEventListener('focusin', show);
  };
}
