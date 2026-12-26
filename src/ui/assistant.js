// Trợ lý AI: hỏi đáp trên chính dữ liệu du lịch của người dùng.

import { html, icon, $ } from '../dom.js';
import { compactSnapshot, assistantMessages, ASSISTANT_STARTERS } from '../lib/ai-prompts.js';
import { chat } from '../lib/ai.js';
import { allRoutes } from '../lib/routes.js';
import * as store from '../store.js';
import { rerender } from './core.js';
import { aiCfg, aiOn, AI_PRIVACY } from './ai-ui.js';

// Hội thoại chỉ giữ trong phiên làm việc, không lưu xuống máy.
const convo = [];
let pending = null; // AbortController khi đang chờ trả lời

async function send(text) {
  const q = text.trim();
  if (!q || pending) return;
  convo.push({ role: 'user', content: q });
  pending = new AbortController();
  rerender();
  try {
    const db = store.snapshot();
    const snap = compactSnapshot(db, allRoutes(db.routes));
    const res = await chat(aiCfg(), { messages: assistantMessages(snap, convo), maxTokens: 1000, temperature: 0.4, signal: pending.signal });
    convo.push({ role: 'assistant', content: res.text });
  } catch (err) {
    if (err?.code !== 'aborted') convo.push({ role: 'error', content: err?.message || 'Đã có lỗi khi gọi AI.' });
  } finally {
    pending = null;
    rerender();
  }
}

export function view() {
  const ready = aiOn();
  const body = !ready ? html`<div class="stack">
      <div class="empty">
        <p class="empty-title">Trợ lý AI chưa được bật</p>
        <p>Nhập API key DeepInfra của bạn trong Cài đặt. Key chỉ lưu trên máy này.</p>
        <a class="btn btn-primary" href="#/settings">${icon('gear', 18)}<span>Mở Cài đặt</span></a>
      </div>
    </div>` : html`<div class="stack">
      ${convo.length ? html`<div class="chat" id="chat" aria-live="polite">
        ${convo.map((m) => html`<div class="msg ${m.role}">${m.content}</div>`)}
        ${pending ? html`<div class="msg assistant pending">Đang nghĩ…</div>` : ''}
      </div>` : html`<div class="stack">
        <p class="lede">Hỏi về những nơi bạn đã đi, nhờ đếm, so sánh, hoặc xin gợi ý cho chuyến tới. Trợ lý đọc bản tóm tắt dữ liệu trong sổ của bạn.</p>
        <div class="starters">${ASSISTANT_STARTERS.map((s) => html`<button type="button" class="btn" style="justify-content:flex-start;text-align:left" data-act="starter">${s}</button>`)}</div>
      </div>`}
      <form class="chat-input" data-submit="send">
        <textarea name="q" rows="1" placeholder="Hỏi trợ lý…" aria-label="Câu hỏi" data-input="grow"${pending ? html` disabled` : ''}></textarea>
        ${pending ? html`<button type="button" class="btn" data-act="stop">Dừng</button>`
          : html`<button type="submit" class="btn btn-primary" aria-label="Gửi">${icon('nav', 18)}</button>`}
      </form>
      <p class="ai-note">${AI_PRIVACY} Trợ lý không truy cập internet nên có thể sai về giờ mở cửa hay giá vé.</p>
    </div>`;

  return {
    title: 'Trợ lý AI',
    tab: 'more',
    back: '#/more',
    top: convo.length ? html`<button type="button" class="icon-btn" data-act="clear" aria-label="Xoá hội thoại">${icon('trash')}</button>` : '',
    body,
    actions: {
      send: (form) => {
        const text = form.elements.q.value;
        form.elements.q.value = '';
        return send(text);
      },
      starter: (el) => send(el.textContent),
      stop: () => pending?.abort(),
      clear: () => {
        pending?.abort();
        convo.length = 0;
        rerender();
      },
      grow: (el) => {
        el.style.height = 'auto';
        el.style.height = `${Math.min(140, el.scrollHeight)}px`;
      },
    },
    mount: (root) => {
      const input = $('textarea[name=q]', root);
      const onKey = (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          input.form.requestSubmit();
        }
      };
      input?.addEventListener('keydown', onKey);
      // Cuộn tới tin nhắn mới nhất.
      const last = root.querySelector('.chat .msg:last-child');
      if (last) requestAnimationFrame(() => last.scrollIntoView({ block: 'end' }));
      return () => input?.removeEventListener('keydown', onKey);
    },
  };
}
