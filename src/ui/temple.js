// Mục Chùa đền: goshuin, sổ goshuincho, hành hương, omikuji, omamori, lịch nhắc.

import { html, icon } from '../dom.js';
import { today } from '../lib/dates.js';
import { faithSplit } from '../lib/stats.js';
import { bookUsage } from '../lib/collection.js';
import { upcoming } from '../lib/reminders.js';
import { allRoutes, routeProgress } from '../lib/routes.js';
import * as store from '../store.js';
import { openItemForm, openItem, itemTile } from './items.js';

export function view() {
  const db = store.snapshot();
  const goshuin = db.items.filter((it) => it.kind === 'goshuin').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const split = faithSplit(db);
  const activeBooks = db.books.filter((b) => !b.finished);
  const bookLine = activeBooks.length
    ? activeBooks.map((b) => `${b.name}: còn ${bookUsage(b, db.items).remaining} trang`).slice(0, 2).join(' / ')
    : db.books.length ? 'Các sổ đều đã kín' : 'Chưa có sổ nào';
  const routes = allRoutes(db.routes).map((r) => routeProgress(r, db.progress));
  const going = routes.filter((p) => p.count && !p.complete).length;
  const finished = routes.filter((p) => p.complete).length;
  const soon = upcoming(db.reminders, db.charms, today(), 45);
  const dueCharms = db.charms.filter((c) => !c.returned).length;

  const row = (href, glyph, title, meta, cls = 'g-shu') => html`<li><a class="row" href="${href}">
    <span class="badge ${cls}">${glyph}</span>
    <span class="row-main"><span class="row-title">${title}</span><span class="row-meta">${meta}</span></span>
    ${icon('next', 18)}
  </a></li>`;

  return {
    title: 'Chùa đền',
    tab: 'temple',
    body: html`<div class="stack-lg">
      <div class="temple-head">
        <span class="seal" aria-hidden="true">御朱印</span>
        <div>
          <h2>Chùa, đền và goshuin</h2>
          <p class="row-meta">${goshuin.length
            ? `${goshuin.length} goshuin: ${split.templeGoshuin} từ chùa, ${split.shrineGoshuin} từ đền${split.otherGoshuin ? `, ${split.otherGoshuin} nơi khác` : ''}.`
            : 'Nơi lưu goshuin, sổ goshuincho và các tuyến hành hương của bạn.'}</p>
        </div>
      </div>

      <ul class="list">
        ${row('#/temple/goshuin', '印', 'Goshuin', goshuin.length ? `${goshuin.length} dấu, ${goshuin.filter((g) => g.limited).length} bản giới hạn` : 'Chưa có goshuin nào')}
        ${row('#/temple/books', '帳', 'Sổ goshuincho', bookLine)}
        ${row('#/temple/routes', '巡', 'Hành hương', going || finished ? `${going} tuyến đang đi${finished ? `, ${finished} tuyến đã kết nguyện` : ''}` : 'Shikoku 88, Saigoku 33, Bandō 33, Chichibu 34…')}
        ${row('#/places?cat=faith', '寺', 'Chùa và đền đã ghi', `${split.templePlaces} chùa, ${split.shrinePlaces} đền đã đến`, 'g-faith')}
        ${row('#/temple/fortunes', '籤', 'Omikuji', db.fortunes.length ? `${db.fortunes.length} quẻ đã rút` : 'Lưu quẻ và nhờ AI giải nghĩa')}
        ${row('#/temple/charms', '守', 'Omamori', db.charms.length ? `${dueCharms} bùa đang giữ` : 'Ghi bùa đã thỉnh, nhắc ngày mang trả')}
        ${row('#/temple/reminders', '暦', 'Lịch nhắc', soon.length ? `${soon.length} việc trong 45 ngày tới` : 'Goshuin giới hạn, lễ hội, mùa hoa')}
      </ul>

      ${goshuin.length ? html`<section>
        <div class="section-head"><h2>Mới nhận</h2><a href="#/temple/goshuin">Tất cả</a></div>
        <div class="photo-grid">${goshuin.slice(0, 6).map((g) => itemTile(g))}</div>
      </section>` : ''}

      <p class="hint">Goshuin là dấu chứng nhận đã viếng thăm: hãy vào lễ trước rồi mới xin dấu, và chuẩn bị sẵn tiền lẻ.</p>
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Goshuin</span></button>`,
    actions: {
      add: () => openItemForm(null, { kind: 'goshuin' }),
      item: (el) => openItem(el.dataset.id),
    },
  };
}
