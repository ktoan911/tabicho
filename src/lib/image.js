// Xử lý ảnh trong trình duyệt: thu nhỏ trước khi lưu, tạo ảnh xem trước, đọc EXIF.

import { readExif } from './exif.js';

const FULL_MAX = 1600;
const THUMB_MAX = 400;

async function decode(file) {
  if ('createImageBitmap' in globalThis) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* thử cách khác bên dưới */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Không đọc được ảnh này. Hãy thử ảnh JPEG hoặc PNG.');
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function draw(source, maxSide) {
  const w0 = source.width || source.naturalWidth;
  const h0 = source.height || source.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // ảnh PNG trong suốt → nền trắng khi lưu JPEG
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

const toBlob = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không nén được ảnh.'))), 'image/jpeg', quality);
});

/**
 * Chuẩn bị một ảnh để lưu: bản đầy đủ (cạnh dài ≤ 1600 px) và bản xem trước (≤ 400 px),
 * kèm ngày chụp và toạ độ đọc từ EXIF nếu có.
 * @param {File|Blob} file
 */
export async function importImage(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('Tệp này không phải là ảnh.');
  let exif = {};
  try {
    exif = readExif(await file.slice(0, 256 * 1024).arrayBuffer());
  } catch { /* ảnh không có EXIF */ }
  const bitmap = await decode(file);
  const full = draw(bitmap, FULL_MAX);
  const thumb = draw(bitmap, THUMB_MAX);
  bitmap.close?.();
  return {
    blob: await toBlob(full, 0.84),
    thumb: await toBlob(thumb, 0.78),
    w: full.width,
    h: full.height,
    takenAt: exif.date || null,
    takenTime: exif.time || null,
    lat: exif.lat ?? null,
    lng: exif.lng ?? null,
  };
}

/** Blob ảnh → data URL JPEG đã thu nhỏ (để gửi cho AI hoặc nhúng vào trang chia sẻ). */
export async function toDataUrl(blob, maxSide = 1280, quality = 0.8) {
  const bitmap = await decode(blob);
  const canvas = draw(bitmap, maxSide);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', quality);
}
