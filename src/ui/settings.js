// Cài đặt: đăng nhập, dịch vụ (key nằm trên Vercel), model AI, nhà, giao diện, dữ liệu, hướng dẫn.

import { html, icon, $ } from '../dom.js';
import { APP, AI_DEFAULTS } from '../models.js';
import { hasPos } from '../lib/geo.js';
import { aiConfig, chat, listModels } from '../lib/ai.js';
import * as store from '../store.js';
import { field, readForm, formError, toast, busy, confirmDialog } from './core.js';
import { pickLocation, posText } from './widgets.js';
import { searchWeb } from '../lib/search.js';
import { findRoutes, passOptions } from '../lib/navitime.js';
import { today, addDays } from '../lib/dates.js';
import { syncOn, syncNow, syncState } from '../sync.js';
import { server, has, needSetup, ENV, login, logout, refreshServer, oldKeys, dropOldKeys } from '../server.js';
import { AI_PRIVACY } from './ai-ui.js';

/** Chuyến mẫu trong tài liệu của NAVITIME. */
const TEST_TRIP = { from: { nodeId: '00008355' }, exit: { nodeId: '00007820' }, to: { nodeId: '00003544' } };

const SERVICE_ROWS = [
  ['ai', 'DeepInfra', 'Đọc ảnh goshuin, trợ lý, lên tour, viết nhật ký', 'https://deepinfra.com/dash/api_keys'],
  ['tavily', 'Tavily', 'Tìm web, miễn phí 1.000 lượt mỗi tháng', 'https://app.tavily.com'],
  ['navitime', 'NAVITIME', 'Giá vé tàu thật, trừ được vé tháng', 'https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi'],
  ['turso', 'Turso', 'Lưu mọi ghi chép và ảnh', 'https://app.turso.tech'],
  ['gemini', 'Gemini', 'Tìm Google, không bắt buộc', 'https://aistudio.google.com/apikey'],
];

const ask = (service) => ({
  ai: async () => {
    const res = await chat(aiConfig(store.getMeta('ai', {}), true), { messages: [{ role: 'user', content: 'Trả lời đúng một từ: OK' }], maxTokens: 300, temperature: 0, timeoutMs: 45000 });
    return `DeepInfra chạy tốt. Model ${res.model} trả lời: “${res.text.slice(0, 40)}”.`;
  },
  tavily: () => testSearch({ tavily: true }, 'Tavily'),
  gemini: () => testSearch({ gemini: true }, 'Google'),
  navitime: async () => {
    const date = addDays(today(), 1);
    const [option] = await passOptions({ from: TEST_TRIP.from, to: TEST_TRIP.exit, date });
    const r = await findRoutes({ from: TEST_TRIP.from, to: TEST_TRIP.to, date, time: '10:00', pass: option?.links || [] });
    const best = r.routes[0];
    if (!best) throw new Error('NAVITIME nhận key nhưng không trả về đường đi nào.');
    return r.passApplied ? `NAVITIME tính được vé tháng: còn trả ¥${best.pay} thay vì ¥${best.total}.`
      : `NAVITIME trả giá thật (¥${best.total}) nhưng gói này không trừ vé tháng. App sẽ tự ghép giá từ ga trên vé.`;
  },
  turso: async () => {
    if (!(await syncNow())) throw new Error(syncState().error || 'Chưa đồng bộ được với Turso.');
    return 'Turso chạy tốt, mọi thứ đã được lưu.';
  },
}[service]());

async function testSearch(cfg, name) {
  const r = await searchWeb(cfg, { question: 'Search the web: what seasonal events are on in Kyoto now? One sentence.', queries: ['京都 今 見頃 イベント'] });
  return `${name} chạy tốt, tìm được ${r.sources.length} nguồn.`;
}

function loginSection(s) {
  if (s.login) {
    return html`<div class="plate pad line"><span><strong>Đã đăng nhập</strong></span><button type="button" class="linklike" data-act="logout">Đăng xuất</button></div>`;
  }
  return html`<section class="plate pad stack">
    <div class="section-head"><h2>Đăng nhập</h2><span class="tag">chưa đăng nhập</span></div>
    ${s.password === 'missing' ? html`<p class="notice">Vercel chưa có biến APP_PASSWORD. Làm theo ba bước ở phần Key trên Vercel bên dưới.</p>`
      : s.password === 'short' ? html`<p class="notice">APP_PASSWORD trên Vercel quá ngắn, cần ít nhất 12 ký tự.</p>` : ''}
    ${needSetup() ? '' : html`<p>Các key đã nằm trên Vercel, bạn không phải nhập key ở đây. Đăng nhập một lần là AI, tìm web, giá vé và Turso đều chạy.</p>`}
    <form class="form" data-submit="login" novalidate>
      ${field({ name: 'password', label: 'Mật khẩu của app', type: 'password', full: true, autocomplete: 'current-password', hint: 'Là mật khẩu bạn đặt ở APP_PASSWORD trên Vercel, không phải API key. Mỗi máy nhập một lần, dùng được sáu tháng.' })}
      <div class="btn-row"><button type="submit" class="btn btn-primary">Đăng nhập</button></div>
    </form>
  </section>`;
}

function oldKeysNotice() {
  const old = oldKeys();
  return old.length ? html`<div class="notice stack"><p>Máy này còn giữ ${old.length} key của bản cũ: ${old.map((k) => k.name).join(', ')}. App không dùng các key này nữa. Khi Vercel có key nào, app tự xoá key đó khỏi máy.</p>
      <div class="btn-row"><button type="button" class="btn btn-sm" data-act="old-copy">Chép để dán vào Vercel</button><button type="button" class="btn btn-sm" data-act="old-drop">Xoá khỏi máy</button></div></div>` : '';
}

function servicesSection(s) {
  // Chưa đăng nhập thì không biết key nào đã có: đừng liệt kê, kẻo tưởng phải nhập key.
  if (!s.login && !needSetup()) return oldKeysNotice();
  // Đã có Tavily thì không cần Gemini nữa.
  const rows = SERVICE_ROWS.filter(([id]) => id !== 'gemini' || s.has?.gemini || !s.has?.tavily);
  const on = rows.filter(([id]) => s.has?.[id]).length;
  return html`${oldKeysNotice()}<details class="group" id="st-keys"${needSetup() ? html` open` : ''}>
    <summary><span>Key trên Vercel<small>${s.login ? `${on}/${rows.length} dịch vụ đang chạy` : 'Cần đặt mật khẩu trước'}</small></span></summary>
    <div class="group-body stack">
    <p class="lede small">Key nằm trong biến môi trường trên Vercel, không lưu trên máy này và không gửi về trình duyệt.</p>
    <ul class="list">${rows.map(([id, name, what, url]) => html`<li class="row">
      <span class="row-main"><span class="row-title">${name}</span><span class="row-meta">${what}${s.login && !s.has?.[id] ? html`. <a href="${url}" target="_blank" rel="noopener noreferrer">Lấy key</a>` : ''}</span><span class="row-meta"><code>${ENV[id].join(', ')}</code></span></span>
      <span class="row-end">${!s.login ? '' : s.has?.[id] ? html`<button type="button" class="btn btn-sm" data-act="test" data-id="${id}">Thử</button>` : html`<span class="tag">chưa có</span>`}</span>
    </li>`)}</ul>
    <details class="group inner" id="st-how"${needSetup() ? html` open` : ''}>
      <summary>Cách thêm key trên Vercel</summary>
      <ol class="guide-steps">
        <li>Mở <a href="https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fsettings%2Fenvironment-variables&title=Go+to+Environment+Variables" target="_blank" rel="noopener noreferrer">trang Environment Variables</a> trên Vercel và chọn dự án của app.</li>
        <li>Thêm <code>APP_PASSWORD</code>, là mật khẩu tự đặt từ 12 ký tự trở lên, rồi thêm các biến có tên như trên. Chọn môi trường Production.</li>
        <li>Vào Deployments, mở bản mới nhất và chọn Redeploy. Sau đó quay lại đây, đăng nhập.</li>
      </ol>
      <div class="btn-row"><button type="button" class="btn btn-sm" data-act="recheck">Kiểm tra lại</button></div>
    </details>
    </div>
  </details>`;
}

const THEMES = [['auto', 'Theo thiết bị'], ['light', 'Sáng'], ['dark', 'Tối']];

export function view() {
  const theme = store.getMeta('theme', 'auto');
  const home = store.getMeta('home', null);
  const saved = store.getMeta('ai', {}) || {};
  const s = server();

  return {
    title: 'Cài đặt',
    tab: 'home',
    back: '#/home',
    body: html`<div class="stack-lg">
      ${loginSection(s)}
      ${needSetup() ? servicesSection(s) : ''}

      <section class="stack">
        <div class="section-head"><h2>Giao diện</h2></div>
        <div class="seg" role="group" aria-label="Giao diện">${THEMES.map(([v, l]) => html`<button type="button" data-act="theme" data-v="${v}" aria-pressed="${String(theme === v)}">${l}</button>`)}</div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Nhà, điểm xuất phát</h2></div>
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

      <section class="stack folds">
      ${needSetup() ? '' : servicesSection(s)}
      <details class="group" id="st-model"><summary><span>Model AI<small>${aiConfig(saved).textModel}</small></span></summary>
        <form class="form" data-submit="ai-save" novalidate>
          ${field({ name: 'textModel', label: 'Model văn bản', value: saved.textModel || '', full: true, placeholder: AI_DEFAULTS.textModel, hint: 'Để trống để dùng model mặc định.' })}
          ${field({ name: 'visionModel', label: 'Model đọc ảnh', value: saved.visionModel || '', full: true, placeholder: AI_DEFAULTS.visionModel, hint: 'Cần là model nhận được ảnh (vision).' })}
          ${field({ name: 'speechModel', label: 'Model chuyển giọng nói thành chữ', value: saved.speechModel || '', full: true, placeholder: AI_DEFAULTS.speechModel, hint: 'Dùng cho “Kể bằng giọng nói” khi viết nhật ký.' })}
          <div data-models class="full"></div>
          <div class="btn-row">
            <button type="submit" class="btn btn-primary">Lưu model</button>
            ${has('ai') ? html`<button type="button" class="btn" data-act="ai-models">Xem danh sách model</button>` : ''}
          </div>
          <p class="hint">${AI_PRIVACY} Model trên DeepInfra thay đổi theo thời gian: nếu model mặc định báo lỗi thì chọn model khác.</p>
        </form>
      </details>
      <details class="group" id="st-about"><summary>Về ${APP.name}</summary>
        <div class="group-body stack small">
          <p>${APP.name} (${APP.ja}) là sổ tay du lịch Nhật Bản của riêng bạn, dùng được khi không có mạng.</p>
          <p>Bản đồ: Leaflet (BSD-2-Clause), MapLibre GL (BSD-3-Clause), nền bản đồ OpenFreeMap © OpenMapTiles © OpenStreetMap contributors, dự phòng GSI Japan. Tra cứu địa danh: Nominatim (OpenStreetMap).
            Thời tiết: Open-Meteo. Tính đường và giá vé: NAVITIME. Phông chữ: Be Vietnam Pro (SIL OFL 1.1).</p>
          <p>Giờ mở cửa, phí và lịch phát goshuin có thể thay đổi: hãy xem trang chính thức của từng nơi trước khi đi.</p>
        </div>
      </details>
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
      login: (form) => {
        const { password } = readForm(form);
        if (!password) return formError(form, 'Nhập mật khẩu.');
        return busy(form.querySelector('[type=submit]'), async () => {
          try {
            await login(password);
          } catch (err) {
            formError(form, err.message);
            return;
          }
          form.dataset.dirty = '';
          toast(server().has.turso ? 'Đã đăng nhập. App bắt đầu lưu lên Turso.' : 'Đã đăng nhập.');
        });
      },
      logout: async () => {
        if (await confirmDialog('Đăng xuất khỏi máy này? Ghi chép trên máy vẫn còn, nhưng AI, tra giá và đồng bộ Turso sẽ tắt cho tới khi đăng nhập lại.', { ok: 'Đăng xuất' })) await logout();
      },
      recheck: (el) => busy(el, async () => {
        await refreshServer({ quiet: false });
        // Danh sách key vừa biến mất nên trang ngắn lại: đưa về đầu trang, nơi có ô mật khẩu.
        if (!server().login) requestAnimationFrame(() => window.scrollTo(0, 0));
        toast(server().password === 'ok' ? 'Vercel đã có mật khẩu của app.' : 'Vercel chưa có APP_PASSWORD hợp lệ. Nhớ Redeploy sau khi thêm.');
      }),
      test: (el) => busy(el, async () => toast(await ask(el.dataset.id), { ms: 9000 })),
      'old-copy': async () => {
        await navigator.clipboard.writeText(oldKeys().map((k) => `${k.name}=${k.value}`).join('\n'));
        toast('Đã chép, mỗi dòng là một biến dạng TÊN=giá trị.', { ms: 8000 });
      },
      'old-drop': async () => {
        if (await confirmDialog('Xoá các key cũ khỏi máy này? Hãy chắc là bạn đã đưa chúng lên Vercel hoặc lưu ở nơi khác.', { ok: 'Xoá', danger: true })) await dropOldKeys();
      },
      'ai-save': async (form) => {
        const f = readForm(form);
        await store.setMeta('ai', { ...store.getMeta('ai', {}), textModel: f.textModel, visionModel: f.visionModel, speechModel: f.speechModel });
        toast('Đã lưu model AI.');
      },
      'ai-models': async (el) => {
        const form = el.closest('form');
        const box = $('[data-models]', form);
        await busy(el, async () => {
          const models = await listModels();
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
        toast('Đã điền model. Bấm “Lưu model” để áp dụng.');
      },
    },
  };
}
