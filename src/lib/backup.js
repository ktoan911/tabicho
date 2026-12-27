// Định dạng sao lưu: một tệp .zip gồm data.json và thư mục photos/.
// Phần ở đây thuần tính toán (dựng và kiểm tra data.json) để kiểm thử được bằng Node.

export const BACKUP_APP = 'tabicho';
export const BACKUP_SCHEMA = 3; // 2: thêm foods, events, rides, stations, goals; 3: diaries

export const BACKUP_STORES = [
  'places', 'visits', 'items', 'books', 'fortunes', 'charms', 'reminders',
  'trips', 'expenses', 'plans', 'routes', 'progress', 'kinds',
  'foods', 'events', 'rides', 'stations', 'goals', 'diaries',
];

/** Những khoá meta KHÔNG đưa vào bản sao lưu (bí mật hoặc chỉ có nghĩa trên máy này). */
const META_SKIP = new Set(['ai', 'turso', 'server', 'lastBackup']);

/**
 * Dựng nội dung data.json từ ảnh chụp dữ liệu.
 * @param {object} snapshot store.snapshot()
 * @param {Array<{id, w, h, takenAt, lat, lng, createdAt}>} photoIndex thông tin ảnh (không kèm blob)
 */
export function buildBackup(snapshot, photoIndex, now = new Date()) {
  const stores = {};
  for (const s of BACKUP_STORES) stores[s] = snapshot[s] || [];
  const meta = {};
  for (const [k, v] of Object.entries(snapshot.meta || {})) if (!META_SKIP.has(k)) meta[k] = v;
  return { app: BACKUP_APP, schema: BACKUP_SCHEMA, exportedAt: now.toISOString(), stores, meta, photos: photoIndex };
}

const isRecord = (r) => r && typeof r === 'object' && !Array.isArray(r) && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 200;

/**
 * Kiểm tra và làm sạch data.json đọc từ tệp sao lưu.
 * Ném lỗi (tiếng Việt) nếu tệp không phải bản sao lưu của app hoặc thuộc phiên bản mới hơn.
 * @returns {{stores: Record<string, object[]>, meta: object, photos: object[], exportedAt: string, counts: object}}
 */
export function parseBackup(json) {
  let data;
  try {
    data = typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    throw new Error('Tệp sao lưu bị hỏng: không đọc được data.json.');
  }
  if (!data || typeof data !== 'object' || data.app !== BACKUP_APP) throw new Error('Đây không phải tệp sao lưu của Tabichō.');
  if (!Number.isInteger(data.schema) || data.schema < 1) throw new Error('Tệp sao lưu thiếu thông tin phiên bản.');
  if (data.schema > BACKUP_SCHEMA) throw new Error('Tệp sao lưu được tạo bằng phiên bản app mới hơn. Hãy cập nhật app rồi thử lại.');

  const stores = {};
  const counts = {};
  for (const s of BACKUP_STORES) {
    const list = Array.isArray(data.stores?.[s]) ? data.stores[s].filter(isRecord) : [];
    // bỏ bản ghi trùng id (giữ bản cuối)
    stores[s] = [...new Map(list.map((r) => [r.id, r])).values()];
    counts[s] = stores[s].length;
  }
  const meta = {};
  if (data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta)) {
    for (const [k, v] of Object.entries(data.meta)) if (!META_SKIP.has(k)) meta[k] = v;
  }
  const photos = Array.isArray(data.photos) ? data.photos.filter(isRecord) : [];
  return { stores, meta, photos, exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '', counts };
}

/** Tên tệp ảnh trong zip. */
export const photoPath = (id, thumb = false) => `photos/${id}${thumb ? '.thumb' : ''}.jpg`;

/** Mọi id ảnh được các bản ghi tham chiếu tới. */
export function referencedPhotos(stores) {
  const ids = new Set();
  for (const s of ['visits', 'items', 'fortunes', 'charms', 'foods', 'diaries']) {
    for (const r of stores[s] || []) for (const id of r.photoIds || []) if (typeof id === 'string') ids.add(id);
  }
  for (const b of stores.books || []) if (typeof b.coverPhotoId === 'string') ids.add(b.coverPhotoId);
  return ids;
}
