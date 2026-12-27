// Biểu đồ dựng bằng HTML/CSS thuần: một màu cho một chuỗi, nhãn chọn lọc, có bảng số liệu đi kèm.

import { html } from '../dom.js';
import { fmtNumber } from '../lib/text.js';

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
