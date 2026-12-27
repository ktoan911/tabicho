// Mục "Khác": mọi thứ ngoài bốn tab chính, gom theo việc bạn muốn làm.

import { html, icon } from '../dom.js';
import { visitedPrefs } from '../lib/stats.js';
import { computeBadges } from '../lib/badges.js';
import { allRoutes } from '../lib/routes.js';
import { levelOf, expBreakdown } from '../lib/gamify.js';
import { foodStats } from '../lib/food.js';
import { today } from '../lib/dates.js';
import * as store from '../store.js';
import { aiOn } from './ai-ui.js';

export function view() {
  const db = store.snapshot();
  const badges = computeBadges(db, allRoutes(db.routes));
  const earned = badges.filter((b) => b.earned).length;
  const others = db.items.filter((it) => it.kind !== 'goshuin').length;
  const wish = db.places.filter((p) => p.wish).length;
  const lv = levelOf(expBreakdown(db, today()).total);
  const food = foodStats(db.foods || []);
  const needKey = aiOn() ? '' : ' (cần API key trong Cài đặt)';

  const TONE = { guide: 'culture', today: 'culture', nearby: 'culture', planner: 'culture', calendar: 'culture', seasons: 'culture', tools: 'faith', food: 'faith', rail: 'faith', collections: 'faith', prefectures: 'nature', explore: 'nature', stats: 'nature', review: 'nature', goals: 'nature', journey: 'nature', badges: 'nature', ai: 'culture', 'ai-tools': 'culture' };
  const row = (href, ic, title, meta) => html`<li><a class="row" href="${href}">
    <span class="badge g-${TONE[href.slice(2)] || 'other'}">${typeof ic === 'string' && ic.length === 1 ? ic : icon(ic, 18)}</span>
    <span class="row-main"><span class="row-title">${title}</span><span class="row-meta">${meta}</span></span>
    ${icon('next', 18)}
  </a></li>`;

  return {
    title: 'Khác',
    tab: 'more',
    body: html`<div class="stack-lg">
      <ul class="list">${row('#/guide', 'help', 'Hướng dẫn sử dụng', 'Bắt đầu từ đâu, và cách dùng từng mục')}</ul>
      <section>
        <div class="section-head"><h2>Trước khi đi</h2></div>
        <ul class="list">
          ${row('#/today', 'spark', 'Hôm nay đi đâu?', `AI lập lịch cho một ngày${needKey}`)}
          ${row('#/nearby', 'locate', 'Gợi ý gần đây', wish ? `Tìm trong ${wish} nơi bạn muốn đi` : 'Nơi chưa đi ở quanh bạn')}
          ${row('#/planner', 'route', 'Xếp lộ trình một ngày', 'Nên ghé nơi nào trước')}
          ${row('#/calendar', 'calendar', 'Lịch và ngày lễ Nhật', 'Tìm cuối tuần trống và kỳ nghỉ dài')}
          ${row('#/seasons', '季', 'Mùa và lễ hội', 'Hoa, lá đỏ, lễ hội theo vùng')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Đang đi</h2></div>
        <ul class="list">
          ${row('#/tools', 'info', 'Tiện ích khi đi chơi', 'Thời tiết, nhà vệ sinh, ATM, số khẩn cấp')}
          ${row('#/food', '食', 'Nhật ký ẩm thực', food.tried || food.wish ? `${food.tried} món đã thử, ${food.wish} món muốn thử` : 'Món đã ăn và món muốn thử')}
          ${row('#/rail', '鉄', 'Tàu và ga', (db.rides || []).length ? `${db.rides.length} chuyến tàu đã ghi` : 'Chuyến tàu đã đi, ghi chú từng ga')}
          ${row('#/collections', 'stamp', 'Sưu tập khác', others ? `${others} dấu và thẻ` : 'Dấu lâu đài, dấu nhà ga, manhole card')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Xem lại</h2></div>
        <ul class="list">
          ${row('#/prefectures', 'grid', 'Bản đồ 47 tỉnh', `Đã đến ${visitedPrefs(db).size}/47 tỉnh`)}
          ${row('#/explore', 'map', 'Bản đồ khám phá', 'Những vùng bạn đã đi qua')}
          ${row('#/stats', 'chart', 'Thống kê và ngân sách', 'Số nơi đã đi, tiền đã chi')}
          ${row('#/review', 'calendar', 'Tổng kết năm', 'Một năm gói trong một trang')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Thử thách</h2></div>
        <ul class="list">
          ${row('#/goals', 'flag', 'Mục tiêu', '47 tỉnh, 100 lâu đài, di sản thế giới')}
          ${row('#/journey', '旅', 'Hành trình khám phá', `Cấp ${lv.level}, nhiệm vụ tuần, bingo`)}
          ${row('#/badges', 'medal', 'Huy hiệu', `Đã đạt ${earned}/${badges.length}`)}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>AI</h2></div>
        <ul class="list">
          ${row('#/ai', 'chat', 'Trợ lý AI', aiOn() ? 'Ra lệnh bằng lời, gửi ảnh goshuin' : `Ra lệnh bằng lời${needKey}`)}
          ${row('#/ai-tools', 'spark', 'Công cụ AI', 'Dịch biển, lấy địa điểm từ bài viết')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Ứng dụng</h2></div>
        <ul class="list">
          ${row('#/data', 'download', 'Dữ liệu', 'Sao lưu, khôi phục, xuất tệp')}
          ${row('#/settings', 'gear', 'Cài đặt', 'Giao diện, nhà, AI')}
        </ul>
      </section>
    </div>`,
  };
}
