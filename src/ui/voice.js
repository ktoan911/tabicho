// Ghi âm rồi chuyển thành chữ, dùng cho nhật ký.

import { html, icon } from '../dom.js';
import { transcribe } from '../lib/ai.js';
import { openSheet, closeSheet, toast, reportError } from './core.js';
import { aiCfg, needAi } from './ai-ui.js';

/**
 * Ghi âm rồi chuyển thành chữ bằng AI (Whisper). Trả về đoạn chữ người dùng đã duyệt, hoặc undefined.
 */
export function recordVoiceNote({ title = 'Ghi âm thành chữ' } = {}) {
  if (!needAi()) return Promise.resolve(undefined);
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    toast('Trình duyệt này không ghi âm được.');
    return Promise.resolve(undefined);
  }
  let rec = null;
  let stream = null;
  let chunks = [];
  let tick = null;
  const stopStream = () => {
    clearInterval(tick);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  return openSheet({
    title,
    body: html`<div class="stack">
      <p class="lede small">Kể lại bằng lời, app chuyển thành chữ để bạn sửa rồi thêm vào nhật ký. Đoạn ghi âm được gửi tới nhà cung cấp AI của bạn và không lưu lại trong app.</p>
      <div class="field"><label class="label" for="vn-lang">Bạn nói tiếng gì</label><select id="vn-lang" data-lang><option value="vi">Tiếng Việt</option><option value="ja">Tiếng Nhật</option><option value="">Tự nhận</option></select></div>
      <div class="btn-row"><button type="button" class="btn btn-primary grow" data-act="rec">${icon('chat', 18)}<span>Bắt đầu ghi âm</span></button></div>
      <p class="num" data-time aria-live="polite"></p>
      <textarea rows="6" data-text placeholder="Chữ sẽ hiện ở đây" aria-label="Nội dung đã chuyển thành chữ" hidden></textarea>
      <div class="btn-row end" data-done hidden><button type="button" class="btn" data-act="close-sheet">Bỏ</button><button type="button" class="btn btn-primary" data-act="use">Dùng đoạn này</button></div>
    </div>`,
    actions: {
      rec: async (el) => {
        const sheet = el.closest('.sheet');
        const time = sheet.querySelector('[data-time]');
        const label = el.querySelector('span');
        if (rec && rec.state === 'recording') {
          rec.stop();
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          toast('Bạn chưa cho phép app dùng micro.', { kind: 'error' });
          return;
        }
        chunks = [];
        rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }); // Vercel nhận tối đa 4,5 MB, đủ cho khoảng 15 phút
        rec.ondataavailable = (e) => {
          if (e.data?.size) chunks.push(e.data);
        };
        rec.onstop = async () => {
          const type = rec.mimeType || 'audio/webm';
          stopStream();
          label.textContent = 'Ghi lại';
          time.textContent = 'Đang chuyển thành chữ…';
          el.disabled = true;
          try {
            const text = await transcribe(aiCfg(), new Blob(chunks, { type }), { language: sheet.querySelector('[data-lang]').value });
            const ta = sheet.querySelector('[data-text]');
            ta.hidden = false;
            ta.value = ta.value ? `${ta.value}\n${text}` : text;
            sheet.querySelector('[data-done]').hidden = false;
            time.textContent = 'Đọc lại và sửa nếu AI nghe nhầm.';
          } catch (err) {
            time.textContent = '';
            reportError(err);
          } finally {
            el.disabled = false;
          }
        };
        rec.start();
        const began = Date.now();
        label.textContent = 'Dừng và chuyển thành chữ';
        tick = setInterval(() => {
          const s = Math.floor((Date.now() - began) / 1000);
          time.textContent = `Đang ghi ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
          if (s >= 180) rec.stop(); // tối đa 3 phút mỗi lần
        }, 500);
      },
      use: (el) => closeSheet(el.closest('.sheet').querySelector('[data-text]').value.trim()),
    },
    onMount: () => () => {
      if (rec && rec.state === 'recording') {
        rec.onstop = null;
        rec.stop();
      }
      stopStream();
    },
  });
}
