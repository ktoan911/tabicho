// Cài đặt: giao diện, điểm xuất phát mặc định, AI (DeepInfra), thông tin về app.

import { html, icon, $ } from '../dom.js';
import { APP, AI_DEFAULTS } from '../models.js';
import { hasPos } from '../lib/geo.js';
import { aiConfig, aiReady, chat, listModels } from '../lib/ai.js';
import * as store from '../store.js';
import { field, readForm, formError, toast, busy } from './core.js';
import { pickLocation, posText } from './widgets.js';
import { AI_PRIVACY } from './ai-ui.js';

const THEMES = [['auto', 'Theo thiết bị'], ['light', 'Sáng'], ['dark', 'Tối']];

export function view() {
  const theme = store.getMeta('theme', 'auto');
  const home = store.getMeta('home', null);
  const saved = store.getMeta('ai', {}) || {};
  const cfg = aiConfig(saved);
  const ready = aiReady(cfg);

  return {
    title: 'Cài đặt',
    tab: 'more',
    back: '#/more',
    body: html`<div class="stack-lg">
      <section class="stack">
        <div class="section-head"><h2>Giao diện</h2></div>
        <div class="seg" role="group" aria-label="Giao diện">${THEMES.map(([v, l]) => html`<button type="button" data-act="theme" data-v="${v}" aria-pressed="${String(theme === v)}">${l}</button>`)}</div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Nhà hoặc điểm xuất phát quen thuộc</h2></div>
        <p class="lede small">Dùng làm tâm cho “Gợi ý gần đây” và điểm xuất phát khi xếp lộ trình. Vị trí này chỉ lưu trên máy.</p>
        <div class="loc-line">
          <button type="button" class="btn btn-sm" data-act="home">${icon('pin', 18)}<span>${hasPos(home) ? 'Đổi vị trí' : 'Đặt vị trí'}</span></button>
          <output>${hasPos(home) ? `${home.label || 'Nhà'}: ${posText(home)}` : 'Chưa đặt'}</output>
          ${hasPos(home) ? html`<button type="button" class="linklike small" data-act="home-clear">Xoá</button>` : ''}
        </div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>AI (DeepInfra)</h2><span class="tag${ready ? ' hot' : ''}">${ready ? 'đã bật' : 'chưa bật'}</span></div>
        <p class="lede small">Nhập API key của bạn để dùng: đọc goshuin từ ảnh, giải nghĩa omikuji, tự điền thông tin địa điểm, gợi ý điểm đến, viết nhật ký và trợ lý hỏi đáp.
          Lấy key ở trang API Keys trong bảng điều khiển DeepInfra.</p>
        <form class="form" data-submit="ai-save" novalidate>
          ${field({ name: 'apiKey', label: 'API key', type: 'password', value: saved.apiKey || '', full: true, placeholder: 'Dán key vào đây', autocomplete: 'off' })}
          ${field({ name: 'textModel', label: 'Model văn bản', value: saved.textModel || '', full: true, placeholder: AI_DEFAULTS.textModel, hint: 'Để trống để dùng model mặc định.' })}
          ${field({ name: 'visionModel', label: 'Model đọc ảnh', value: saved.visionModel || '', full: true, placeholder: AI_DEFAULTS.visionModel, hint: 'Cần là model nhận được ảnh (vision).' })}
          ${field({ name: 'speechModel', label: 'Model chuyển giọng nói thành chữ', value: saved.speechModel || '', full: true, placeholder: AI_DEFAULTS.speechModel, hint: 'Dùng cho “Kể bằng giọng nói” trong trang chuyến đi.' })}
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
        <div class="section-head"><h2>Về ${APP.name}</h2></div>
        <div class="plate pad stack small">
          <p>${APP.name} (${APP.ja}) là sổ tay du lịch Nhật Bản chạy hoàn toàn trên máy của bạn, dùng được khi không có mạng.</p>
          <p>Bản đồ: Leaflet (BSD-2-Clause), nền bản đồ © OpenStreetMap contributors và 国土地理院. Tra cứu địa danh: Nominatim (OpenStreetMap).
            Phông chữ: Be Vietnam Pro (SIL OFL 1.1). Tên và toạ độ các tuyến hành hương: Wikipedia tiếng Anh (CC BY-SA 4.0).</p>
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
        await store.setMeta('ai', { apiKey: f.apiKey, baseUrl: f.baseUrl.replace(/\/+$/, ''), textModel: f.textModel, visionModel: f.visionModel, speechModel: f.speechModel });
        toast(f.apiKey ? 'Đã lưu cài đặt AI.' : 'Đã lưu. AI đang tắt vì chưa có API key.');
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
