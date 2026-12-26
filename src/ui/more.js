// Mục "Khác": các màn hình ít dùng hơn.

import { html, icon } from '../dom.js';
import { visitedPrefs } from '../lib/stats.js';
import { computeBadges } from '../lib/badges.js';
import { allRoutes } from '../lib/routes.js';
import * as store from '../store.js';
import { aiOn } from './ai-ui.js';

export function view() {
  const db = store.snapshot();
  const badges = computeBadges(db, allRoutes(db.routes));
  const earned = badges.filter((b) => b.earned).length;
  const others = db.items.filter((it) => it.kind !== 'goshuin').length;
  const wish = db.places.filter((p) => p.wish).length;

  const row = (href, ic, title, meta) => html`<li><a class="row" href="${href}">
    <span class="badge off">${icon(ic, 18)}</span>
    <span class="row-main"><span class="row-title">${title}</span><span class="row-meta">${meta}</span></span>
    ${icon('next', 18)}
  </a></li>`;

  return {
    title: 'Khác',
    tab: 'more',
    body: html`<div class="stack-lg">
      <section>
        <div class="section-head"><h2>Lên kế hoạch</h2></div>
        <ul class="list">
          ${row('#/nearby', 'locate', 'Gợi ý gần đây', wish ? `${wish} nơi muốn đi và các điểm hành hương còn thiếu` : 'Nơi chưa đi quanh bạn hoặc quanh một điểm')}
          ${row('#/planner', 'route', 'Xếp lộ trình một ngày', 'Sắp thứ tự ghé, có tính giờ nhận goshuin')}
          ${row('#/ai', 'spark', 'Trợ lý AI', aiOn() ? 'Hỏi về những nơi đã đi, nhờ gợi ý điểm đến' : 'Cần nhập API key DeepInfra trong Cài đặt')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Nhìn lại</h2></div>
        <ul class="list">
          ${row('#/prefectures', 'grid', 'Bản đồ 47 tỉnh', `Đã đặt chân tới ${visitedPrefs(db).size}/47 tỉnh`)}
          ${row('#/stats', 'chart', 'Thống kê', 'Theo năm, theo tỉnh, chùa và đền, chi tiêu')}
          ${row('#/review', 'calendar', 'Tổng kết năm', 'Một năm của bạn gói trong một trang')}
          ${row('#/badges', 'medal', 'Huy hiệu', `${earned}/${badges.length} huy hiệu đã đạt`)}
          ${row('#/collections', 'stamp', 'Sưu tập khác', others ? `${others} dấu và thẻ` : 'Gojōin, dấu lâu đài, tetsuin, dấu ga, manhole card…')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Ứng dụng</h2></div>
        <ul class="list">
          ${row('#/data', 'download', 'Dữ liệu', 'Sao lưu, khôi phục, xuất CSV, sách ảnh PDF')}
          ${row('#/settings', 'gear', 'Cài đặt', 'Giao diện, điểm xuất phát, AI')}
        </ul>
      </section>
    </div>`,
  };
}
