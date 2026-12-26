// Kỷ niệm: postcard từ ảnh, trình chiếu, xuất video tổng kết, ghi âm thành chữ.

import { html, icon } from '../dom.js';
import { fmtDate } from '../lib/dates.js';
import { fileSlug } from '../lib/text.js';
import { transcribe } from '../lib/ai.js';
import * as store from '../store.js';
import { openSheet, closeSheet, toast, busy, saveFile, reportError } from './core.js';
import { aiCfg, needAi } from './ai-ui.js';

const safeName = (s) => fileSlug(s);

async function loadBitmap(photoId) {
  const rec = await store.getPhoto(photoId);
  const blob = rec?.blob || rec?.thumb;
  if (!blob) return null;
  if (globalThis.createImageBitmap) return createImageBitmap(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không mở được ảnh.'));
    };
    img.src = url;
  });
}

/** Vẽ ảnh phủ kín khung (cắt bớt phần thừa), có thể phóng nhẹ. */
function drawCover(ctx, img, x, y, w, h, zoom = 1) {
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function wrapText(ctx, text, maxWidth, maxLines) {
  const out = [];
  let line = '';
  // Tách theo từ; chữ Nhật không có khoảng trắng nên tách tiếp theo ký tự khi một "từ" quá dài.
  const tokens = String(text).split(/(\s+)/).flatMap((t) => (ctx.measureText(t).width > maxWidth ? [...t] : [t]));
  for (const t of tokens) {
    if (ctx.measureText(line + t).width > maxWidth && line.trim()) {
      out.push(line.trim());
      line = t.trimStart();
      if (out.length === maxLines) break;
    } else line += t;
  }
  if (out.length < maxLines && line.trim()) out.push(line.trim());
  else if (out.length === maxLines && line.trim()) out[maxLines - 1] = `${out[maxLines - 1].replace(/.$/, '')}…`;
  return out;
}

/**
 * Dựng postcard 1500×1000: ảnh bên trái, bảng tên kiểu biển ga bên phải, con dấu ngày tháng.
 * @param {{photoId: string, title: string, subtitle?: string, date?: string, lines?: string[]}} spec
 * @returns {Promise<Blob>}
 */
export async function renderPostcard(spec) {
  const img = await loadBitmap(spec.photoId);
  if (!img) throw new Error('Không tìm thấy ảnh để làm postcard.');
  try {
    await document.fonts?.load('700 60px "Be Vietnam Pro"');
  } catch { /* dùng phông hệ thống */ }
  const W = 1500;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const font = (weight, size) => `${weight} ${size}px "Be Vietnam Pro", "Hiragino Sans", "Noto Sans JP", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const split = 930;
  drawCover(ctx, img, 40, 40, split - 40, H - 80);
  // Bảng bên phải
  const x = split + 40;
  const w = W - x - 50;
  ctx.fillStyle = '#14274e';
  ctx.font = font(600, 26);
  ctx.fillText('旅帳  Tabichō', x, 96);
  ctx.fillStyle = '#257de0';
  ctx.fillRect(x, 120, w, 10);
  ctx.fillStyle = '#14274e';
  ctx.font = font(700, 60);
  let y = 210;
  for (const line of wrapText(ctx, spec.title, w, 3)) {
    ctx.fillText(line, x, y);
    y += 72;
  }
  if (spec.subtitle) {
    ctx.font = font(500, 30);
    ctx.fillStyle = '#5a6478';
    for (const line of wrapText(ctx, spec.subtitle, w, 2)) {
      ctx.fillText(line, x, y);
      y += 42;
    }
  }
  // Các điểm dừng như một tuyến tàu
  const stops = (spec.lines || []).slice(0, 6);
  if (stops.length) {
    y += 30;
    const top = y;
    ctx.font = font(500, 28);
    stops.forEach((name, i) => {
      const cy = top + i * 56;
      ctx.fillStyle = '#14274e';
      ctx.fillText(wrapText(ctx, name, w - 50, 1)[0] || '', x + 50, cy + 10);
    });
    ctx.strokeStyle = '#257de0';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x + 16, top);
    ctx.lineTo(x + 16, top + (stops.length - 1) * 56);
    ctx.stroke();
    stops.forEach((_, i) => {
      ctx.beginPath();
      ctx.arc(x + 16, top + i * 56, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#14274e';
      ctx.stroke();
    });
  }
  // Con dấu đỏ son
  const cx = W - 150;
  const cy = H - 150;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.12);
  ctx.strokeStyle = '#d3381c';
  ctx.fillStyle = '#d3381c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = font(700, 62);
  ctx.fillText('旅', 0, 8);
  ctx.font = font(600, 22);
  ctx.fillText(spec.date ? fmtDate(spec.date) : '', 0, 48);
  ctx.restore();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không tạo được ảnh postcard.'))), 'image/jpeg', 0.9));
}

export async function openPostcard(spec) {
  const blob = await renderPostcard(spec);
  const url = URL.createObjectURL(blob);
  return openSheet({
    title: 'Postcard',
    tall: true,
    body: html`<div class="stack">
      <figure class="photo-full"><img src="${url}" alt="Postcard: ${spec.title}"></figure>
      <div class="btn-row"><button type="button" class="btn btn-primary grow" data-act="save">${icon('download', 18)}<span>Lưu hoặc chia sẻ ảnh</span></button></div>
    </div>`,
    actions: { save: () => saveFile(blob, `postcard-${safeName(spec.title)}.jpg`, { share: true }) },
    onMount: () => () => URL.revokeObjectURL(url),
  });
}

/**
 * Trình chiếu ảnh. photos = [{id, caption}]
 */
export function openSlideshow(photos, title) {
  let i = 0;
  let timer = null;
  let playing = true;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return openSheet({
    title,
    tall: true,
    body: html`<div class="slideshow${reduced ? ' still' : ''}">
      <div class="stage photo"><img alt=""></div>
      <p class="cap" data-cap></p>
      <div class="btn-row">
        <button type="button" class="btn" data-act="prev" aria-label="Ảnh trước">${icon('back', 18)}</button>
        <button type="button" class="btn grow" data-act="toggle"><span data-toggle>Tạm dừng</span></button>
        <button type="button" class="btn" data-act="next" aria-label="Ảnh sau">${icon('next', 18)}</button>
      </div>
    </div>`,
    actions: {
      prev: (el) => el.closest('.sheet')._show(i - 1),
      next: (el) => el.closest('.sheet')._show(i + 1),
      toggle: (el) => {
        playing = !playing;
        el.querySelector('[data-toggle]').textContent = playing ? 'Tạm dừng' : 'Chạy tiếp';
        el.closest('.sheet')._show(i);
      },
    },
    onMount: (el) => {
      const img = el.querySelector('.stage img');
      const cap = el.querySelector('[data-cap]');
      const show = async (n) => {
        clearTimeout(timer);
        i = (n + photos.length) % photos.length;
        const p = photos[i];
        const url = await store.photoUrl(p.id, 'full');
        if (!el.isConnected) return;
        img.classList.remove('run');
        if (url) img.src = url;
        img.alt = p.caption || '';
        void img.offsetWidth;
        img.classList.add('run');
        cap.textContent = `${p.caption || ''} (${i + 1}/${photos.length})`;
        if (playing && photos.length > 1) timer = setTimeout(() => show(i + 1), 3500);
      };
      el._show = show;
      show(0).catch(reportError);
      return () => clearTimeout(timer);
    },
  });
}

export const canRecordVideo = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;

/**
 * Ghi một video trình chiếu (mỗi ảnh khoảng 2,5 giây) bằng MediaRecorder. Chạy theo thời gian thật.
 * @param {Array<{id: string, caption: string}>} photos
 * @param {{title: string, onProgress?: (done: number, total: number) => void, secondsPerPhoto?: number}} opts
 * @returns {Promise<Blob>}
 */
export async function recordVideo(photos, opts) {
  if (!canRecordVideo()) throw new Error('Trình duyệt này không ghi được video. Hãy dùng trình chiếu rồi quay màn hình.');
  const list = photos.slice(0, 24);
  const W = 1280;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4_000_000 } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => {
    if (e.data?.size) chunks.push(e.data);
  };
  const stopped = new Promise((resolve) => {
    rec.onstop = resolve;
  });
  const frameMs = 1000 / 30;
  const perPhoto = Math.round(((opts.secondsPerPhoto || 2.5) * 1000) / frameMs);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const caption = (text, sub) => {
    const g = ctx.createLinearGradient(0, H - 200, 0, H);
    g.addColorStop(0, 'rgba(11,11,11,0)');
    g.addColorStop(1, 'rgba(11,11,11,0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 200, W, 200);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Be Vietnam Pro", "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.fillText(String(text || '').slice(0, 40), 48, H - 70);
    ctx.font = '500 24px "Be Vietnam Pro", sans-serif';
    ctx.fillText(sub, 48, H - 32);
  };
  // Khung mở đầu
  ctx.fillStyle = '#14274e';
  ctx.fillRect(0, 0, W, H);
  rec.start(500);
  for (let f = 0; f < Math.round(perPhoto * 0.6); f++) {
    ctx.fillStyle = '#14274e';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffc800';
    ctx.fillRect(0, H / 2 + 46, W, 10);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '700 64px "Be Vietnam Pro", "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.fillText(String(opts.title || '').slice(0, 30), W / 2, H / 2);
    ctx.textAlign = 'left';
    await sleep(frameMs);
  }
  for (let n = 0; n < list.length; n++) {
    const img = await loadBitmap(list[n].id);
    if (img) {
      for (let f = 0; f < perPhoto; f++) {
        ctx.fillStyle = '#0b0b0b';
        ctx.fillRect(0, 0, W, H);
        drawCover(ctx, img, 0, 0, W, H, 1 + (f / perPhoto) * 0.06);
        caption(list[n].caption, `${n + 1}/${list.length}`);
        await sleep(frameMs);
      }
      img.close?.();
    }
    opts.onProgress?.(n + 1, list.length);
  }
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/webm' });
  if (!blob.size) throw new Error('Không ghi được video trên trình duyệt này.');
  return blob;
}

export async function exportVideo(photos, title, button) {
  await busy(button, async () => {
    const label = button?.querySelector('span');
    const blob = await recordVideo(photos, { title, onProgress: (d, t) => { if (label) label.textContent = `Đang ghi ${d}/${t}`; } });
    const ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
    await saveFile(blob, `${safeName(title)}.${ext}`, { share: true });
    toast(`Đã xuất video (${ext.toUpperCase()}, ${Math.round(blob.size / 1024)} KB).`);
  });
}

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
        rec = new MediaRecorder(stream);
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
