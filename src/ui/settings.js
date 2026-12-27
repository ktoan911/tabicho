// Cài đặt: AI (DeepInfra), tìm web (Tavily, Gemini), giá vé (NAVITIME), nhà, giao diện, dữ liệu, hướng dẫn.

import { html, icon, $ } from '../dom.js';
import { APP, AI_DEFAULTS } from '../models.js';
import { hasPos } from '../lib/geo.js';
import { aiConfig, aiReady, chat, listModels } from '../lib/ai.js';
import * as store from '../store.js';
import { field, readForm, formError, toast, busy } from './core.js';
import { pickLocation, posText } from './widgets.js';
import { searchConfig, searchReady, searchWeb, SEARCH_MODELS } from '../lib/search.js';
import { findRoutes, passOptions } from '../lib/navitime.js';
import { today, addDays } from '../lib/dates.js';
import { syncOn } from '../sync.js';
import { AI_PRIVACY } from './ai-ui.js';

/** Chuyến mẫu trong tài liệu của NAVITIME. */
const TEST_TRIP = { from: { nodeId: '00008355' }, exit: { nodeId: '00007820' }, to: { nodeId: '00003544' } };

const THEMES = [['auto', 'Theo thiết bị'], ['light', 'Sáng'], ['dark', 'Tối']];

export function view() {
  const theme = store.getMeta('theme', 'auto');
  const home = store.getMeta('home', null);
  const saved = store.getMeta('ai', {}) || {};
  const cfg = aiConfig(saved);
  const ready = aiReady(cfg);
  const web = searchReady(searchConfig(saved));

  return {
    title: 'Cài đặt',
    tab: 'home',
    back: '#/home',
    body: html`<div class="stack-lg">
      <section class="stack">
        <div class="section-head"><h2>AI (DeepInfra)</h2><span class="tag${ready ? ' hot' : ''}">${ready ? 'đã bật' : 'chưa bật'}</span></div>
        <p class="lede small">Nhập API key của bạn để dùng: đọc goshuin và món ăn từ ảnh, tự điền thông tin địa điểm, lên tour, viết nhật ký, tổng kết và trợ lý làm theo lệnh.
          Lấy key ở trang API Keys trong bảng điều khiển DeepInfra.</p>
        <form class="form" data-submit="ai-save" novalidate>
          ${field({ name: 'apiKey', label: 'API key', type: 'password', value: saved.apiKey || '', full: true, placeholder: 'Dán key vào đây', autocomplete: 'off' })}
          ${field({ name: 'textModel', label: 'Model văn bản', value: saved.textModel || '', full: true, placeholder: AI_DEFAULTS.textModel, hint: 'Để trống để dùng model mặc định.' })}
          ${field({ name: 'visionModel', label: 'Model đọc ảnh', value: saved.visionModel || '', full: true, placeholder: AI_DEFAULTS.visionModel, hint: 'Cần là model nhận được ảnh (vision).' })}
          ${field({ name: 'speechModel', label: 'Model chuyển giọng nói thành chữ', value: saved.speechModel || '', full: true, placeholder: AI_DEFAULTS.speechModel, hint: 'Dùng cho “Kể bằng giọng nói” khi viết nhật ký.' })}
          <details class="group">
            <summary>Nâng cao</summary>
            <div class="form">
              ${field({ name: 'baseUrl', label: 'Địa chỉ API', type: 'url', value: saved.baseUrl || '', full: true, placeholder: AI_DEFAULTS.baseUrl, hint: 'Mọi dịch vụ tương thích OpenAI đều dùng được. Đổi sang proxy của bạn nếu trình duyệt bị chặn gọi trực tiếp.' })}
            </div>
          </details>
          <div data-models class="full"></div>
          <div class="btn-row">
            <button type="submit" class="btn btn-primary">Lưu</button>
            <button type="button" class="btn" data-act="ai-test">Kiểm tra kết nối</button>
            <button type="button" class="btn" data-act="ai-models">Xem danh sách model</button>
          </div>
          <p class="hint">Key chỉ lưu trong trình duyệt của máy này, không nằm trong bản sao lưu và không được gửi đi đâu ngoài nhà cung cấp AI. ${AI_PRIVACY}
            Model có trên DeepInfra thay đổi theo thời gian: nếu model mặc định báo lỗi, hãy bấm “Xem danh sách model” và chọn model khác.</p>
        </form>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Tìm web</h2><span class="tag${web ? ' hot' : ''}">${web ? 'đã bật' : 'chưa bật'}</span></div>
        <p class="lede small">Để app tra được thông tin mới khi lên tour và gợi ý nơi gần đó. Dùng Tavily là đủ: có 1.000 lượt miễn phí mỗi tháng, không cần thẻ.
          <a href="https://app.tavily.com" target="_blank" rel="noopener noreferrer">Lấy key ở Tavily</a></p>
        <form class="form" data-submit="search-save" novalidate>
          ${field({ name: 'tavilyKey', label: 'API key Tavily', type: 'password', value: saved.tavilyKey || '', full: true, placeholder: 'tvly-…', autocomplete: 'off' })}
          <details class="group"${saved.searchKey ? html` open` : ''}>
            <summary>Dùng Google (Gemini)</summary>
            <div class="form">
              ${field({ name: 'searchKey', label: 'API key Gemini', type: 'password', value: saved.searchKey || '', full: true, placeholder: 'Dán key vào đây', autocomplete: 'off', hint: 'Lấy ở Google AI Studio. Google có thể yêu cầu bật thanh toán. Có cả hai key thì app dùng Google trước, không được thì chuyển sang Tavily.' })}
              ${field({ name: 'searchModel', label: 'Model tìm kiếm', value: saved.searchModel || '', full: true, placeholder: SEARCH_MODELS.join(' hoặc '), hint: 'Để trống thì app tự thử lần lượt.' })}
            </div>
          </details>
          <div class="btn-row">
            <button type="submit" class="btn btn-primary">Lưu key tìm web</button>
            <button type="button" class="btn" data-act="search-test">Thử tìm web</button>
          </div>
          <p class="hint">Key chỉ lưu trên máy này và chỉ gửi tới Tavily hoặc Google. Nếu trình duyệt không cho gọi thẳng Tavily, yêu cầu đi qua máy chủ của chính app này, không lưu lại gì. Câu hỏi gửi đi gồm nơi đi, nơi đến, ngày và sở thích bạn nhập.</p>
        </form>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Giá vé tàu (NAVITIME)</h2><span class="tag${saved.navitimeKey ? ' hot' : ''}">${saved.navitimeKey ? 'đã bật' : 'chưa bật'}</span></div>
        <p class="lede small">NAVITIME tính giá vé thật và trừ được vé tháng, chính xác hơn để AI đọc giá trên web. Đăng ký gói miễn phí của NAVITIME Route(totalnavi) trên RapidAPI rồi dán key vào đây.
          <a href="https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi" target="_blank" rel="noopener noreferrer">Mở trang đăng ký</a></p>
        <form class="form" data-submit="fare-save" novalidate>
          ${field({ name: 'navitimeKey', label: 'Key RapidAPI', type: 'password', value: saved.navitimeKey || '', full: true, placeholder: 'Dán key vào đây', autocomplete: 'off' })}
          <div class="btn-row">
            <button type="submit" class="btn btn-primary">Lưu key NAVITIME</button>
            <button type="button" class="btn" data-act="fare-test">Thử tính vé tháng</button>
          </div>
          <p class="hint">Key chỉ lưu trên máy này. Mỗi lần tra giá dùng một đến ba lượt. Nút thử dùng hai lượt, đi từ Kita-senju tới Shibuya với vé tháng tới Omotesando.</p>
        </form>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Giao diện</h2></div>
        <div class="seg" role="group" aria-label="Giao diện">${THEMES.map(([v, l]) => html`<button type="button" data-act="theme" data-v="${v}" aria-pressed="${String(theme === v)}">${l}</button>`)}</div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Nhà hoặc điểm xuất phát quen thuộc</h2></div>
        <p class="lede small">Dùng làm tâm cho “Đi tiếp gần đó” và điểm xuất phát của thứ tự đi. </p>
        <div class="loc-line">
          <button type="button" class="btn btn-sm" data-act="home">${icon('pin', 18)}<span>${hasPos(home) ? 'Đổi vị trí' : 'Đặt vị trí'}</span></button>
          <output>${hasPos(home) ? `${home.label || 'Nhà'}: ${posText(home)}` : 'Chưa đặt'}</output>
          ${hasPos(home) ? html`<button type="button" class="linklike small" data-act="home-clear">Xoá</button>` : ''}
        </div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Dữ liệu và trợ giúp</h2></div>
        <ul class="list">
          <li><a class="row" href="#/data"><span class="badge off">${icon('download', 18)}</span><span class="row-main"><span class="row-title">Dữ liệu</span><span class="row-meta">${syncOn() ? 'Đang lưu trên Turso, ' : 'Lưu trên Turso, '}sao lưu, khôi phục, xuất CSV, xoá</span></span>${icon('next', 18)}</a></li>
          <li><a class="row" href="#/guide"><span class="badge off">${icon('help', 18)}</span><span class="row-main"><span class="row-title">Hướng dẫn</span><span class="row-meta">Cách dùng từng mục</span></span>${icon('next', 18)}</a></li>
        </ul>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Về ${APP.name}</h2></div>
        <div class="plate pad stack small">
          <p>${APP.name} (${APP.ja}) là sổ tay du lịch Nhật Bản của riêng bạn, dùng được khi không có mạng.</p>
          <p>Bản đồ: Leaflet (BSD-2-Clause), MapLibre GL (BSD-3-Clause), nền bản đồ OpenFreeMap © OpenMapTiles © OpenStreetMap contributors, dự phòng GSI Japan. Tra cứu địa danh: Nominatim (OpenStreetMap).
            Thời tiết: Open-Meteo. Tính đường và giá vé: NAVITIME. Phông chữ: Be Vietnam Pro (SIL OFL 1.1).</p>
          <p>Giờ mở cửa, phí và lịch phát goshuin có thể thay đổi: hãy xem trang chính thức của từng nơi trước khi đi.</p>
        </div>
      </section>
    </div>`,
    actions: {
      theme: (el) => store.setMeta('theme', el.dataset.v),
      home: async () => {
        const res = await pickLocation({ ...(hasPos(home) ? home : {}), title: 'Nhà hoặc điểm xuất phát' });
        if (!res) return;
        await store.setMeta('home', { lat: res.lat, lng: res.lng, label: 'Nhà', pref: res.pref || null });
        toast('Đã lưu điểm xuất phát.');
      },
      'home-clear': () => store.setMeta('home', null),
      'ai-save': async (form) => {
        const f = readForm(form);
        if (f.baseUrl && !/^https:\/\//i.test(f.baseUrl)) {
          formError(form, 'Địa chỉ API phải bắt đầu bằng https://');
          return;
        }
        await store.setMeta('ai', { ...store.getMeta('ai', {}), apiKey: f.apiKey, baseUrl: f.baseUrl.replace(/\/+$/, ''), textModel: f.textModel, visionModel: f.visionModel, speechModel: f.speechModel });
        toast(f.apiKey ? 'Đã lưu cài đặt AI.' : 'Đã lưu. AI đang tắt vì chưa có API key.');
      },
      'search-save': async (form) => {
        const f = readForm(form);
        await store.setMeta('ai', { ...store.getMeta('ai', {}), tavilyKey: f.tavilyKey, searchKey: f.searchKey, searchModel: f.searchModel });
        toast(f.tavilyKey || f.searchKey ? 'Đã lưu key tìm web.' : 'Đã lưu. Tìm web đang tắt vì chưa có key.');
      },
      'search-test': async (el) => {
        const form = el.closest('form');
        const cfg2 = searchConfig(readForm(form));
        if (!searchReady(cfg2)) {
          formError(form, 'Nhập key Tavily hoặc Gemini trước khi thử.');
          return;
        }
        await busy(el, async () => {
          const r = await searchWeb(cfg2, { question: 'Search the web: what seasonal events are on in Kyoto now? One sentence.', queries: ['京都 今 見頃 イベント'] });
          toast(r.sources.length ? `Tìm web được, có ${r.sources.length} nguồn. Nhớ bấm Lưu.` : 'Key dùng được nhưng lần thử này không có nguồn. Nhớ bấm Lưu.', { ms: 6000 });
        });
      },
      'fare-save': async (form) => {
        const { navitimeKey } = readForm(form);
        await store.setMeta('ai', { ...store.getMeta('ai', {}), navitimeKey });
        toast(navitimeKey ? 'Đã lưu key NAVITIME.' : 'Đã lưu. Tra giá NAVITIME đang tắt vì chưa có key.');
      },
      'fare-test': async (el) => {
        const form = el.closest('form');
        const { navitimeKey } = readForm(form);
        if (!navitimeKey) {
          formError(form, 'Nhập key RapidAPI trước khi thử.');
          return;
        }
        await busy(el, async () => {
          const date = addDays(today(), 1);
          const [option] = await passOptions(navitimeKey, { from: TEST_TRIP.from, to: TEST_TRIP.exit, date });
          const r = await findRoutes(navitimeKey, { from: TEST_TRIP.from, to: TEST_TRIP.to, date, time: '10:00', pass: option?.links || [] });
          const best = r.routes[0];
          if (!best) throw new Error('Key dùng được nhưng NAVITIME không trả về đường đi nào.');
          toast(r.passApplied ? `NAVITIME tính được vé tháng: còn trả ¥${best.pay} thay vì ¥${best.total}. Nhớ bấm Lưu.`
            : `NAVITIME trả giá thật (¥${best.total}) nhưng gói này không trừ vé tháng. App sẽ tự ghép giá từ ga trên vé. Nhớ bấm Lưu.`, { ms: 9000 });
        });
      },
      'ai-test': async (el) => {
        const form = el.closest('form');
        const f = readForm(form);
        const test = aiConfig(f);
        if (!aiReady(test)) {
          formError(form, 'Nhập API key trước khi kiểm tra.');
          return;
        }
        await busy(el, async () => {
          const res = await chat(test, { messages: [{ role: 'user', content: 'Trả lời đúng một từ: OK' }], maxTokens: 300, temperature: 0, timeoutMs: 45000 });
          toast(`Kết nối tốt. Model ${res.model} trả lời: “${res.text.slice(0, 40)}”. Nhớ bấm Lưu.`, { ms: 6000 });
        });
      },
      'ai-models': async (el) => {
        const form = el.closest('form');
        const box = $('[data-models]', form);
        const test = aiConfig(readForm(form));
        await busy(el, async () => {
          const models = await listModels(test);
          const price = (m) => (m.priceIn != null ? ` ($${m.priceIn}/$${m.priceOut ?? '?'} mỗi 1M token)` : '');
          box.innerHTML = html`<div class="stack">
            <div class="field"><label class="label" for="pick-text">Chọn model văn bản (${models.length} model)</label>
              <select id="pick-text" data-change="pick" data-target="textModel"><option value="">Giữ nguyên</option>${models.map((m) => html`<option value="${m.id}">${m.id}${price(m)}</option>`)}</select></div>
            <div class="field"><label class="label" for="pick-vision">Chọn model đọc ảnh (${models.filter((m) => m.vision).length} model)</label>
              <select id="pick-vision" data-change="pick" data-target="visionModel"><option value="">Giữ nguyên</option>${models.filter((m) => m.vision).map((m) => html`<option value="${m.id}">${m.id}${price(m)}</option>`)}</select></div>
          </div>`.s;
        });
      },
      pick: (el) => {
        if (!el.value) return;
        const form = el.closest('form');
        form.elements[el.dataset.target].value = el.value;
        form.dataset.dirty = '1';
        toast('Đã điền model. Bấm Lưu để áp dụng.');
      },
    },
  };
}
