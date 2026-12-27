// Mục "Khác": mọi thứ ngoài bốn tab chính, gom theo việc bạn muốn làm.

import { html, icon } from '../dom.js';
import { visitedPrefs } from '../lib/stats.js';
import { computeBadges } from '../lib/badges.js';
import { allRoutes } from '../lib/routes.js';
import { builtinGoals } from '../lib/goals.js';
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
  const goals = builtinGoals(db, store.getMeta('checks', {}));
  const lv = levelOf(expBreakdown(db, today()).total);
  const food = foodStats(db.foods || []);
  const needKey = aiOn() ? '' : ' (cần API key trong Cài đặt)';

  const TONE = { today: 'culture', nearby: 'culture', planner: 'culture', calendar: 'culture', seasons: 'culture', tools: 'culture', journey: 'nature', goals: 'nature', explore: 'nature', prefectures: 'nature', food: 'faith', rail: 'faith', collections: 'faith', ai: 'culture', 'ai-tools': 'culture', stats: 'nature', review: 'nature', badges: 'nature' };
  const row = (href, ic, title, meta) => html`<li><a class="row" href="${href}">
    <span class="badge g-${TONE[href.slice(2)] || 'other'}">${typeof ic === 'string' && ic.length === 1 ? ic : icon(ic, 18)}</span>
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
          ${row('#/today', 'spark', 'Hôm nay đi đâu?', `AI lập lịch trình theo thời gian rảnh, ngân sách, thời tiết${needKey}`)}
          ${row('#/nearby', 'locate', 'Gợi ý gần đây', wish ? `${wish} nơi muốn đi và các điểm hành hương còn thiếu` : 'Nơi chưa đi quanh bạn hoặc quanh một điểm')}
          ${row('#/planner', 'route', 'Xếp lộ trình một ngày', 'Sắp thứ tự ghé, có tính giờ nhận goshuin')}
          ${row('#/calendar', 'calendar', 'Lịch và ngày lễ Nhật', 'Cuối tuần trống, kỳ nghỉ dài, ngày phép')}
          ${row('#/seasons', '季', 'Mùa và lễ hội', 'Hoa, lá đỏ, lễ hội theo vùng; nơi của bạn đang vào mùa')}
          ${row('#/tools', 'info', 'Tiện ích khi đi chơi', 'Thời tiết, bình minh và hoàng hôn, tìm quanh đây, quy tắc ứng xử, khẩn cấp')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Khám phá</h2></div>
        <ul class="list">
          ${row('#/journey', '旅', 'Hành trình khám phá', `Cấp ${lv.level} (${lv.rank.vi}), nhiệm vụ tuần, bingo, passport`)}
          ${row('#/goals', 'flag', 'Mục tiêu', `${goals.map((g) => `${g.done}/${g.total}`).slice(0, 3).join(', ')} và thử thách tự đặt`)}
          ${row('#/explore', 'map', 'Bản đồ khám phá', 'Sương mù, mật độ, tầm với 30 đến 120 phút, ảnh theo vị trí')}
          ${row('#/prefectures', 'grid', 'Bản đồ 47 tỉnh', `Đã đặt chân tới ${visitedPrefs(db).size}/47 tỉnh`)}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Sổ tay</h2></div>
        <ul class="list">
          ${row('#/food', '食', 'Nhật ký ẩm thực', food.tried || food.wish ? `${food.tried} món đã thử, ${food.wish} món muốn thử, đặc sản ${food.prefs}/47 tỉnh` : 'Món đã thử, món muốn thử, đặc sản 47 tỉnh')}
          ${row('#/rail', '鉄', 'Tàu và ga', (db.rides || []).length ? `${db.rides.length} chuyến tàu đã ghi` : 'Tuyến và ga đã đi, tủ gửi đồ, chuyến cuối, vé tháng')}
          ${row('#/collections', 'stamp', 'Sưu tập khác', others ? `${others} dấu và thẻ` : 'Gojōin, dấu lâu đài, tetsuin, dấu ga, manhole card…')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>AI</h2></div>
        <ul class="list">
          ${row('#/ai', 'chat', 'Trợ lý AI', aiOn() ? 'Hỏi về những nơi đã đi, nhờ gợi ý điểm đến' : 'Cần nhập API key DeepInfra trong Cài đặt')}
          ${row('#/ai-tools', 'spark', 'Công cụ AI', 'Dịch biển giới thiệu, trích địa điểm từ bài viết, tìm nơi tương tự')}
        </ul>
      </section>
      <section>
        <div class="section-head"><h2>Nhìn lại</h2></div>
        <ul class="list">
          ${row('#/stats', 'chart', 'Thống kê và ngân sách', 'Theo năm, theo tỉnh, chi tiêu từng tháng')}
          ${row('#/review', 'calendar', 'Tổng kết năm', 'Một năm của bạn gói trong một trang')}
          ${row('#/badges', 'medal', 'Huy hiệu', `${earned}/${badges.length} huy hiệu đã đạt`)}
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
