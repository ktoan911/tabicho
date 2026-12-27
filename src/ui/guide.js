// Hướng dẫn: nút dấu hỏi ở mọi màn hình, dòng giới thiệu trong lần mở đầu tiên, và trang hướng dẫn chung.

import { html, icon, raw } from '../dom.js';
import { GUIDES, GUIDE_GROUPS } from '../lib/guides.js';
import * as store from '../store.js';
import { openSheet, closeSheet, addGlobalActions } from './core.js';

const seen = () => store.getMeta('guideSeen', {});
const markSeen = (key) => (seen()[key] ? null : store.setMeta('guideSeen', { ...seen(), [key]: true }));

const steps = (g) => html`<ol class="guide-steps">${g.steps.map((s) => html`<li>${s}</li>`)}</ol>
  ${g.tips?.length ? html`<div class="guide-tips"><p><strong>Nên biết</strong></p><ul>${g.tips.map((t) => html`<li>${t}</li>`)}</ul></div>` : ''}`;

function links(g) {
  // Mục có tham số (một chuyến, một địa điểm) không mở thẳng được nên chỉ dẫn tới các mục cố định.
  const keys = (g.see || []).filter((k) => !k.includes(':'));
  return keys.length ? html`<div class="guide-see"><p class="small muted">Mục liên quan</p><div class="chips">${keys.map((k) => html`<button type="button" class="chip-btn" data-act="guide-go" data-to="${k}"><span>${k === 'guide' ? 'Toàn bộ hướng dẫn' : GUIDES[k].title}</span></button>`)}</div></div>` : '';
}

function openGuide(key) {
  const g = GUIDES[key];
  if (!g) return;
  openSheet({
    title: `Cách dùng: ${g.title}`,
    body: html`<div class="stack guide"><p class="guide-what">${g.what}</p>${steps(g)}${links(g)}
      <button type="button" class="btn btn-primary btn-block" data-act="close-sheet">Đã hiểu</button></div>`,
    onClose: () => markSeen(key),
  });
}

addGlobalActions({
  guide: (el) => openGuide(el.dataset.key),
  'guide-hide': (el) => markSeen(el.dataset.key),
  'guide-go': (el) => {
    closeSheet();
    location.hash = `#/${el.dataset.to}`;
  },
});

/** Nút dấu hỏi trên thanh tiêu đề. */
export const guideButton = (key) => (key ? html`<button type="button" class="icon-btn" data-act="guide" data-key="${key}" aria-label="Cách dùng mục này">${icon('help')}</button>` : '');

/** Dòng giới thiệu ở đầu màn hình, hiện tới khi người dùng tắt hoặc đã mở hướng dẫn của mục đó. */
export function guideIntro(key) {
  // Trợ lý AI và Cài đặt đã tự giải thích ở đầu trang; app còn trống thì màn hình chào mừng lo phần này.
  if (!key || key === 'ai' || key === 'settings' || store.getMeta('guideOff', false) || seen()[key]) return '';
  if (!store.all('places').length && !store.all('items').length && !store.all('trips').length) return '';
  return html`<aside class="guide-intro" aria-label="Giới thiệu mục">
    <p>${GUIDES[key].what}</p>
    <button type="button" class="linklike" data-act="guide" data-key="${key}">Xem cách dùng</button>
    <button type="button" class="icon-btn" data-act="guide-hide" data-key="${key}" aria-label="Ẩn giới thiệu">${icon('x', 18)}</button>
  </aside>`;
}

export function view() {
  const off = store.getMeta('guideOff', false);
  return {
    title: 'Hướng dẫn',
    tab: 'home',
    back: '#/settings',
    body: html`<div class="stack-lg">
      <section class="plate pad stack guide">
        <h2 class="guide-h">Bắt đầu với bốn việc</h2>
        <ol class="guide-steps">
          <li><strong>Ghi một nơi đã đến.</strong> Ở mục Đã đến, bấm nút “Địa điểm” rồi nhập tên, hoặc ra lệnh cho trợ lý.</li>
          <li><strong>Thêm goshuin hoặc ảnh</strong> cho nơi đó, nếu có.</li>
          <li><strong>Bật AI.</strong> Vào Cài đặt, nhập key DeepInfra, và key Tavily nếu muốn tìm web.</li>
          <li><strong>Nối Turso.</strong> Vào Cài đặt, Dữ liệu, dán địa chỉ và token để mọi ghi chép và ảnh được giữ trên Turso.</li>
        </ol>
        <p class="lede">Dùng quen rồi hãy thử các mục khác. Không mục nào bắt buộc.</p>
      </section>
      <section class="plate pad stack guide">
        <h2 class="guide-h">Phân biệt các từ trong app</h2>
        <dl class="guide-terms">
          <dt>Địa điểm</dt><dd>Một nơi, ví dụ 清水寺. Chỉ tạo một lần.</dd>
          <dt>Lượt ghé</dt><dd>Một lần bạn đến nơi đó, có ngày và ảnh. Một địa điểm có thể có nhiều lượt ghé.</dd>
          <dt>Chuyến đi</dt><dd>Nhiều lượt ghé trong một hoặc nhiều ngày, có lịch trình và chi phí.</dd>
          <dt>Goshuin</dt><dd>Dấu nhận ở chùa, đền, gắn với địa điểm đã nhận.</dd>
        </dl>
      </section>
      ${GUIDE_GROUPS.map((group) => html`<section>
        <div class="section-head"><h2>${group.title}</h2></div>
        <div class="stack">${group.keys.map((k) => {
          const g = GUIDES[k];
          return html`<details class="group"><summary><span class="row-main"><span class="row-title">${g.title}</span></span></summary>
            <div class="group-body stack guide"><p class="guide-what">${g.what}</p>${steps(g)}
              ${k.includes(':') ? '' : html`<a class="btn btn-sm" href="#/${k}">Mở mục này</a>`}</div></details>`;
        })}</div>
      </section>`)}
      <section class="plate pad stack">
        <p>${off ? 'Dòng giới thiệu ở đầu mỗi mục đang tắt.' : 'Lần đầu mở một mục, app hiện một dòng giới thiệu ở đầu trang.'}</p>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-act="intro-toggle">${off ? 'Bật lại giới thiệu' : 'Tắt giới thiệu ở mọi mục'}</button>
          ${!off && Object.keys(seen()).length ? raw('<button type="button" class="btn btn-sm" data-act="intro-reset">Hiện lại từ đầu</button>') : ''}
        </div>
      </section>
    </div>`,
    actions: {
      'intro-toggle': () => store.setMeta('guideOff', !store.getMeta('guideOff', false)),
      'intro-reset': () => store.setMeta('guideSeen', {}),
    },
  };
}
