// Huy hiệu và Tổng kết năm.

import { html, raw, icon, joinText } from '../dom.js';
import { pref } from '../data/prefectures.js';
import { fmtDate, yearOf, today } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { computeBadges } from '../lib/badges.js';
import { yearReview, yearsWithData } from '../lib/stats.js';
import { allRoutes } from '../lib/routes.js';
import { yearPrompt } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { emptyState, progressBar, busy, toast, copyText, rerender } from './core.js';
import { itemTile, openItem } from './items.js';
import { colChart, wireChartTips } from './stats-view.js';
import { aiButton, needAi, askText } from './ai-ui.js';

export function badgesView() {
  const db = store.snapshot();
  const badges = computeBadges(db, allRoutes(db.routes));
  const earned = badges.filter((b) => b.earned);
  const groups = [...new Set(badges.map((b) => b.group))];
  return {
    title: 'Huy hiệu',
    tab: 'more',
    back: '#/more',
    body: html`<div class="stack-lg">
      <p class="lede">Đã đạt <strong>${earned.length}</strong> trong ${badges.length} huy hiệu.</p>
      ${groups.map((g) => {
        const list = badges.filter((b) => b.group === g).sort((a, b) => Number(b.earned) - Number(a.earned) || b.pct - a.pct);
        return html`<section>
          <div class="section-head"><h2>${g}</h2><span class="num muted small">${list.filter((b) => b.earned).length}/${list.length}</span></div>
          <div class="medals">${list.map((b) => html`<div class="medal${b.earned ? '' : ' locked'}">
            <span class="badge lg${b.earned ? ' done' : ''}">${b.glyph}</span>
            <strong>${b.name}</strong>
            <p>${b.desc}</p>
            ${b.earned ? html`<p class="num">${b.earnedAt ? `Đạt ngày ${fmtDate(b.earnedAt)}` : 'Đã đạt'}</p>`
              : html`${progressBar(b.value, b.target, b.name)}<p class="num">${b.value}/${b.target}</p>`}
          </div>`)}</div>
        </section>`;
      })}
    </div>`,
  };
}

const aiText = new Map(); // năm → lời tổng kết AI vừa viết (giữ trong phiên)

export function reviewView({ year: yearParam }) {
  const db = store.snapshot();
  const years = yearsWithData(db);
  if (!years.length) {
    return { title: 'Tổng kết năm', tab: 'more', back: '#/more', body: emptyState('Chưa có gì để tổng kết', 'Ghi vài lượt ghé, cuối năm quay lại đây nhé.') };
  }
  const thisYear = yearOf(today());
  const year = Number(yearParam) || (years.includes(thisYear) ? thisYear : years[0]);
  const r = yearReview(db, year);
  const badges = computeBadges(db, allRoutes(db.routes)).filter((b) => b.earned && b.earnedAt && yearOf(b.earnedAt) === year);
  const routes = allRoutes(db.routes);
  const routeDone = db.progress.filter((p) => p.date && yearOf(p.date) === year);
  const routeCounts = routes.map((rt) => ({ rt, n: routeDone.filter((p) => p.routeId === rt.id).length })).filter((x) => x.n);

  const lines = [
    `Năm ${year}, bạn có ${r.days} ngày rong ruổi với ${r.visits} lượt ghé tới ${r.places} địa điểm, trong đó ${r.newPlaces} nơi là lần đầu.`,
    r.prefs ? `Bạn đã ở ${r.prefs} tỉnh${r.newPrefs.length ? `, lần đầu đặt chân tới ${r.newPrefs.map((c) => pref(c).romaji).join(', ')}` : ''}.` : '',
    r.goshuin ? `Bộ sưu tập thêm ${r.goshuin} goshuin${r.limited ? `, có ${r.limited} bản giới hạn` : ''}${r.otherItems ? ` và ${r.otherItems} vật sưu tầm khác` : ''}.` : '',
    r.busiestMonth ? `Tháng ${r.busiestMonth.month} là tháng bận rộn nhất với ${r.busiestMonth.visits} lượt ghé.` : '',
    r.spend.total ? `Tổng chi ghi lại được là ${fmtYen(r.spend.total)}.` : '',
  ].filter(Boolean);
  const summary = lines.join(' ');

  const body = !r.visits && !r.goshuin ? emptyState(`Năm ${year} chưa có ghi chép`, 'Chọn một năm khác ở trên.') : html`
    <div class="sign g-culture"><div class="sign-main"><p class="sign-reading">Tổng kết năm</p><h2 class="sign-name num">${year}</h2></div><div class="sign-band"></div>
      <div class="sign-adj">
        ${years.includes(year - 1) ? html`<a href="#/review/${year - 1}">${icon('back', 14)}<span>${year - 1}</span></a>` : html`<span></span>`}
        <span class="here">${r.firstVisit ? `${fmtDate(r.firstVisit.visit.date)} – ${fmtDate(r.lastVisit.visit.date)}` : ''}</span>
        ${years.includes(year + 1) ? html`<a class="to-next" href="#/review/${year + 1}"><span>${year + 1}</span>${icon('next', 14)}</a>` : html`<span></span>`}
      </div>
    </div>
    <div class="plate pad stack">
      <p>${summary}</p>
      ${aiText.has(year) ? html`<div class="ai-box">${aiText.get(year)}</div><p class="ai-note">Đoạn trên do AI viết từ các con số của bạn.</p>` : ''}
      <div class="btn-row">
        ${aiButton('ai', aiText.has(year) ? 'Nhờ AI viết lại' : 'Nhờ AI viết lời tổng kết')}
        <button type="button" class="btn btn-sm" data-act="copy">${icon('share', 18)}<span>Chép để chia sẻ</span></button>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat"><div class="v num">${r.places}</div><div class="l">địa điểm</div></div>
      <div class="stat"><div class="v num">${r.prefs}</div><div class="l">tỉnh</div></div>
      <div class="stat"><div class="v num">${r.goshuin}</div><div class="l">goshuin</div></div>
      <div class="stat"><div class="v num">${r.trips.length}</div><div class="l">chuyến đi</div></div>
    </div>

    ${colChart({ title: 'Lượt ghé theo tháng', sub: `Năm ${year}`, rows: r.months.map((m) => ({ label: `Tháng ${m.month}`, short: String(m.month), value: m.visits })) })}

    ${r.topPlaces.length ? html`<section>
      <div class="section-head"><h2>Nơi ghé nhiều nhất</h2></div>
      <ol class="list">${r.topPlaces.map((t, i) => html`<li><a class="row" href="#/places/${t.place.id}"><span class="badge off">${i + 1}</span><span class="row-main"><span class="row-title">${t.place.name}</span><span class="row-meta">${t.count} lượt ghé</span></span></a></li>`)}</ol>
    </section>` : ''}

    ${r.companions.length || routeCounts.length || r.fortunes.length ? html`<section>
      <div class="section-head"><h2>Điểm nhấn</h2></div>
      <dl class="kv plate">
        ${r.companions.length ? html`<dt>Bạn đồng hành</dt><dd>${joinText(r.companions.map((c) => `${c.name} (${c.count} lần)`))}</dd>` : ''}
        ${routeCounts.length ? html`<dt>Hành hương</dt><dd>${joinText(routeCounts.map((x) => `${x.rt.name}: thêm ${x.n} điểm`))}</dd>` : ''}
        ${r.fortunes.length ? html`<dt>Omikuji</dt><dd>${r.fortunes.length} quẻ đã rút</dd>` : ''}
        ${r.trips.length ? html`<dt>Chuyến đi</dt><dd>${joinText(r.trips.map((t) => t.name))}</dd>` : ''}
      </dl>
    </section>` : ''}

    ${badges.length ? html`<section>
      <div class="section-head"><h2>Huy hiệu đạt trong năm</h2><a href="#/badges">Tất cả</a></div>
      <div class="medals">${badges.map((b) => html`<div class="medal"><span class="badge lg done">${b.glyph}</span><strong>${b.name}</strong><p class="num">${fmtDate(b.earnedAt)}</p></div>`)}</div>
    </section>` : ''}

    ${r.goshuinItems.length ? html`<section>
      <div class="section-head"><h2>Goshuin của năm</h2></div>
      <div class="photo-grid">${r.goshuinItems.slice().reverse().slice(0, 24).map((g) => itemTile(g))}</div>
    </section>` : ''}`;

  return {
    title: 'Tổng kết năm',
    tab: 'more',
    back: '#/more',
    top: html`<select aria-label="Năm" data-change="year" style="width:auto;min-height:40px">${years.map((y) => html`<option value="${y}"${y === year ? raw(' selected') : ''}>${y}</option>`)}</select>`,
    body: html`<div class="stack-lg">${body}</div>`,
    actions: {
      year: (el) => {
        location.hash = `#/review/${el.value}`;
      },
      item: (el) => openItem(el.dataset.id),
      copy: async () => {
        const text = [`Tổng kết ${year} trên Tabichō`, summary, aiText.get(year) || ''].filter(Boolean).join('\n\n');
        toast((await copyText(text)) ? 'Đã chép lời tổng kết.' : 'Không chép được. Hãy thử lại.');
      },
      ai: async (el) => {
        if (!needAi()) return;
        const text = await busy(el, () => askText(yearPrompt(r)));
        if (text) {
          aiText.set(year, text);
          rerender();
        }
      },
    },
    mount: (root) => wireChartTips(root),
  };
}
