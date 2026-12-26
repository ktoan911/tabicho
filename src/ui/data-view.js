// Dữ liệu: sao lưu, khôi phục, xuất CSV, sách ảnh in/PDF, dữ liệu mẫu, xoá toàn bộ.

import { html, raw, icon, $$ } from '../dom.js';
import { category, byId, WRITTEN, LIMITED_TYPES, FORTUNES, CHARM_TYPES, EXPENSE_TYPES } from '../models.js';
import { pref } from '../data/prefectures.js';
import { today, fmtDate, yearOf, diffDays, localDay } from '../lib/dates.js';
import { createZip, readZip } from '../lib/zip.js';
import { toCSV } from '../lib/csv.js';
import { foodKind } from '../lib/food.js';
import { PASS_TYPES } from '../lib/rail.js';
import { ENTRY_TYPES, sortEntries } from '../lib/timeline.js';
import { buildBackup, parseBackup, photoPath, referencedPhotos } from '../lib/backup.js';
import { buildIndex } from '../lib/stats.js';
import { allRoutes } from '../lib/routes.js';
import { storageEstimate, requestPersist } from '../db.js';
import * as store from '../store.js';
import { busy, toast, confirmDialog, chooseDialog, saveFile, emptyState, photoImg, rerender, reportError } from './core.js';
import { loadDemo as loadDemoData, removeDemo, hasDemo } from './demo.js';
import { kindOf } from './items.js';

export const loadDemo = loadDemoData;

const stamp = () => today().replace(/-/g, '');
const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);

async function makeBackup() {
  const snap = store.snapshot();
  const ids = [...store.referencedPhotoIds()];
  const index = [];
  const entries = [];
  for (const id of ids) {
    const rec = await store.getPhoto(id);
    if (!rec?.blob) continue;
    index.push({ id, w: rec.w, h: rec.h, takenAt: rec.takenAt || null, lat: rec.lat ?? null, lng: rec.lng ?? null, createdAt: rec.createdAt || null });
    entries.push({ name: photoPath(id), data: rec.blob });
    if (rec.thumb) entries.push({ name: photoPath(id, true), data: rec.thumb });
  }
  const data = buildBackup(snap, index);
  const zip = await createZip([{ name: 'data.json', data: JSON.stringify(data), deflate: true }, ...entries]);
  const how = await saveFile(zip, `tabicho-sao-luu-${stamp()}.zip`, { share: matchMedia('(pointer: coarse)').matches });
  if (how === 'cancelled') return;
  await store.setMeta('lastBackup', new Date().toISOString());
  toast(`Đã tạo bản sao lưu (${mb(zip.size)}, ${index.length} ảnh). Hãy cất tệp ở nơi an toàn.`, { ms: 6000 });
}

async function restoreFrom(file) {
  const files = await readZip(file);
  const dataFile = files.get('data.json');
  if (!dataFile) throw new Error('Tệp này không phải bản sao lưu của Tabichō (thiếu data.json).');
  const parsed = parseBackup(await dataFile.text());
  const c = parsed.counts;
  const summary = `${c.places} địa điểm, ${c.visits} lượt ghé, ${c.items} vật sưu tầm, ${c.trips} chuyến đi, ${parsed.photos.length} ảnh${parsed.exportedAt ? `, sao lưu ngày ${fmtDate(localDay(parsed.exportedAt))}` : ''}.`;
  const hasData = store.all('places').length || store.all('items').length || store.all('trips').length;
  const mode = hasData
    ? await chooseDialog(`Bản sao lưu có ${summary}`, [
      { id: 'merge', label: 'Gộp vào dữ liệu hiện có', hint: 'Bản ghi trùng sẽ lấy theo bản sao lưu; những gì chỉ có trên máy này được giữ nguyên', icon: 'plus' },
      { id: 'replace', label: 'Thay toàn bộ dữ liệu hiện có', hint: 'Mọi thứ đang có trên máy này sẽ bị xoá trước khi khôi phục', icon: 'trash', danger: true },
    ])
    : (await confirmDialog(`Khôi phục ${summary}`, { ok: 'Khôi phục' })) ? 'replace' : null;
  if (!mode) return;
  if (mode === 'replace' && hasData && !(await confirmDialog('Xoá toàn bộ dữ liệu hiện có trên máy này và thay bằng bản sao lưu? Không hoàn tác được.', { ok: 'Thay toàn bộ', danger: true }))) return;

  const needed = referencedPhotos(parsed.stores);
  const photos = [];
  let missing = 0;
  for (const meta of parsed.photos) {
    if (!needed.has(meta.id)) continue;
    const full = files.get(photoPath(meta.id));
    if (!full) {
      missing++;
      continue;
    }
    const thumbFile = files.get(photoPath(meta.id, true));
    const blob = new Blob([await full.bytes()], { type: 'image/jpeg' });
    const thumb = thumbFile ? new Blob([await thumbFile.bytes()], { type: 'image/jpeg' }) : blob;
    photos.push({ id: meta.id, blob, thumb, w: meta.w, h: meta.h, takenAt: meta.takenAt || null, lat: meta.lat ?? null, lng: meta.lng ?? null, createdAt: meta.createdAt || new Date().toISOString() });
  }
  await store.importAll({ stores: parsed.stores, meta: parsed.meta, photos }, { replace: mode === 'replace' });
  toast(`Đã khôi phục ${summary}${missing ? ` Thiếu ${missing} ảnh trong tệp.` : ''}`, { ms: 7000 });
}

function csvFiles() {
  const db = store.snapshot();
  const idx = buildIndex(db);
  const placeName = (id) => db.places.find((p) => p.id === id)?.name || '';
  const prefName = (code) => pref(code)?.romaji || '';
  const routes = allRoutes(db.routes);
  return [
    { name: 'dia-diem.csv', data: toCSV(db.places, [
      { label: 'Tên', key: 'name' }, { label: 'Cách đọc', key: 'reading' }, { label: 'Tên hay gọi', key: 'alias' },
      { label: 'Loại', get: (p) => category(p.category).vi }, { label: 'Tỉnh', get: (p) => prefName(p.pref) }, { label: 'Thành phố', key: 'city' },
      { label: 'Vĩ độ', key: 'lat' }, { label: 'Kinh độ', key: 'lng' }, { label: 'Số lượt ghé', get: (p) => idx.visitCount(p.id) },
      { label: 'Lần đầu', get: (p) => idx.firstVisit(p.id) || '' }, { label: 'Lần gần nhất', get: (p) => idx.lastVisit(p.id) || '' },
      { label: 'Muốn đi', get: (p) => (p.wish ? 'có' : '') }, { label: 'Đánh giá', key: 'rating' }, { label: 'Thẻ', key: 'tags' },
      { label: 'Tông phái', key: 'sect' }, { label: 'Vị được thờ', key: 'deity' }, { label: 'Giờ nhận goshuin', get: (p) => [p.goshuin?.open, p.goshuin?.close].filter(Boolean).join('–') },
      { label: 'Trang web', key: 'url' }, { label: 'Ghi chú', key: 'notes' },
    ]) },
    { name: 'luot-ghe.csv', data: toCSV(db.visits.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), [
      { label: 'Ngày', key: 'date' }, { label: 'Giờ', key: 'time' }, { label: 'Địa điểm', get: (v) => placeName(v.placeId) },
      { label: 'Đi cùng', key: 'companions' }, { label: 'Chi phí (yên)', key: 'cost' }, { label: 'Chuyến đi', get: (v) => db.trips.find((t) => t.id === v.tripId)?.name || '' },
      { label: 'Số ảnh', get: (v) => v.photoIds?.length || 0 }, { label: 'Ghi chú', key: 'notes' },
    ]) },
    { name: 'suu-tap.csv', data: toCSV(db.items.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), [
      { label: 'Ngày', key: 'date' }, { label: 'Loại', get: (it) => kindOf(it.kind).name }, { label: 'Nơi nhận', get: (it) => placeName(it.placeId) || it.placeName || '' },
      { label: 'Nội dung', key: 'title' }, { label: 'Phí (yên)', key: 'fee' }, { label: 'Cách viết', get: (it) => byId(WRITTEN, it.written)?.vi || '' },
      { label: 'Giới hạn', get: (it) => (it.limited ? byId(LIMITED_TYPES, it.limitedType)?.vi || 'có' : '') },
      { label: 'Sổ', get: (it) => db.books.find((b) => b.id === it.bookId)?.name || '' }, { label: 'Trang', key: 'page' }, { label: 'Hai trang', get: (it) => (it.spread ? 'có' : '') },
      { label: 'Ghi chú', key: 'notes' },
    ]) },
    { name: 'chuyen-di.csv', data: toCSV(db.trips, [{ label: 'Tên', key: 'name' }, { label: 'Từ ngày', key: 'startDate' }, { label: 'Đến ngày', key: 'endDate' }, { label: 'Ghi chú', key: 'notes' }, { label: 'Nhật ký', key: 'diary' }]) },
    { name: 'chi-tieu.csv', data: toCSV(db.expenses, [
      { label: 'Ngày', key: 'date' }, { label: 'Chuyến đi', get: (e) => db.trips.find((t) => t.id === e.tripId)?.name || '' },
      { label: 'Nhóm', get: (e) => byId(EXPENSE_TYPES, e.type)?.vi || '' }, { label: 'Số tiền (yên)', key: 'amount' }, { label: 'Nội dung', key: 'note' },
    ]) },
    { name: 'hanh-huong.csv', data: toCSV(db.progress.slice().sort((a, b) => a.routeId.localeCompare(b.routeId) || a.no - b.no), [
      { label: 'Tuyến', get: (p) => routes.find((r) => r.id === p.routeId)?.name || p.routeId }, { label: 'Số', key: 'no' },
      { label: 'Điểm', get: (p) => routes.find((r) => r.id === p.routeId)?.stations.find((s) => s.no === p.no)?.name || '' }, { label: 'Ngày', key: 'date' },
    ]) },
    { name: 'mon-an.csv', data: toCSV((db.foods || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), [
      { label: 'Ngày', key: 'date' }, { label: 'Món', key: 'name' }, { label: 'Loại', get: (f) => foodKind(f.kind).vi }, { label: 'Tỉnh', get: (f) => prefName(f.pref) },
      { label: 'Quán / địa điểm', get: (f) => placeName(f.placeId) || f.shop || '' }, { label: 'Giá (yên)', key: 'price' },
      { label: 'Vị', key: 'taste' }, { label: 'Đáng tiền', key: 'value' }, { label: 'Phục vụ', key: 'service' },
      { label: 'Đặc sản', get: (f) => (f.specialty ? 'có' : '') }, { label: 'Muốn thử', get: (f) => (f.wish ? 'có' : '') }, { label: 'Ghi chú', key: 'notes' },
    ]) },
    { name: 'chuyen-tau.csv', data: toCSV((db.rides || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), [
      { label: 'Ngày', key: 'date' }, { label: 'Ga đi', key: 'from' }, { label: 'Ga đến', key: 'to' }, { label: 'Tuyến', key: 'line' },
      { label: 'Quãng đường (km)', key: 'km' }, { label: 'Giá vé (yên)', key: 'fare' }, { label: 'Loại vé', get: (r) => byId(PASS_TYPES, r.pass)?.vi || '' }, { label: 'Ghi chú', key: 'notes' },
    ]) },
    { name: 'lich-trinh.csv', data: toCSV(db.trips.flatMap((t) => sortEntries(t.timeline || []).map((e) => ({ ...e, trip: t.name }))), [
      { label: 'Chuyến đi', key: 'trip' }, { label: 'Ngày', key: 'date' }, { label: 'Bắt đầu', key: 'start' }, { label: 'Kết thúc', key: 'end' },
      { label: 'Loại', get: (e) => byId(ENTRY_TYPES, e.type)?.vi || '' }, { label: 'Nội dung', key: 'title' },
      { label: 'Trạng thái', get: (e) => ({ done: 'đã xong', skip: 'chưa kịp ghé' }[e.status] || 'kế hoạch') },
      { label: 'Bắt đầu thật', key: 'aStart' }, { label: 'Kết thúc thật', key: 'aEnd' }, { label: 'Chi phí dự kiến (yên)', key: 'cost' }, { label: 'Dự phòng', key: 'alt' }, { label: 'Ghi chú', key: 'note' },
    ]) },
    { name: 'omikuji-omamori.csv', data: toCSV([
      ...db.fortunes.map((f) => ({ loai: 'Omikuji', ngay: f.date, ten: byId(FORTUNES, f.result)?.ja || '', noi: placeName(f.placeId) || f.placeName || '', gia: '', han: '', ghi: f.notes })),
      ...db.charms.map((c) => ({ loai: 'Omamori', ngay: c.date, ten: `${c.name}${byId(CHARM_TYPES, c.type) ? ` (${byId(CHARM_TYPES, c.type).vi})` : ''}`, noi: placeName(c.placeId) || c.placeName || '', gia: c.price, han: c.returned ? 'đã trả' : c.returnBy, ghi: c.notes })),
    ], [{ label: 'Loại', key: 'loai' }, { label: 'Ngày', key: 'ngay' }, { label: 'Tên / kết quả', key: 'ten' }, { label: 'Nơi', key: 'noi' }, { label: 'Giá (yên)', key: 'gia' }, { label: 'Hạn trả', key: 'han' }, { label: 'Ghi chú', key: 'ghi' }]) },
  ];
}

export async function view() {
  const est = await storageEstimate();
  const lastBackup = store.getMeta('lastBackup', null);
  const age = lastBackup && localDay(lastBackup) ? diffDays(localDay(lastBackup), today()) : null;
  const counts = { places: store.all('places').length, visits: store.all('visits').length, items: store.all('items').length, photos: store.referencedPhotoIds().size };
  const demo = hasDemo();

  return {
    title: 'Dữ liệu',
    tab: 'more',
    back: '#/more',
    body: html`<div class="stack-lg">
      <div class="plate pad stack">
        <p>Trên máy này có <strong>${counts.places}</strong> địa điểm, <strong>${counts.visits}</strong> lượt ghé, <strong>${counts.items}</strong> vật sưu tầm và <strong>${counts.photos}</strong> ảnh${est.usage ? html`, chiếm khoảng ${mb(est.usage)}` : ''}.</p>
        <p class="lede small">Dữ liệu chỉ nằm trong trình duyệt của máy này. Xoá dữ liệu trình duyệt, gỡ app hoặc đổi máy là mất, nên hãy sao lưu thường xuyên.
          ${est.persisted ? 'Trình duyệt đã cam kết giữ dữ liệu lâu dài.' : html`<button type="button" class="linklike" data-act="persist">Xin trình duyệt giữ dữ liệu lâu dài</button>`}</p>
      </div>

      <section class="stack">
        <div class="section-head"><h2>Sao lưu và khôi phục</h2></div>
        <p class="lede small">${age == null ? 'Bạn chưa sao lưu lần nào.' : age === 0 ? 'Lần sao lưu gần nhất: hôm nay.' : `Lần sao lưu gần nhất: ${age} ngày trước.`} Bản sao lưu là một tệp .zip gồm toàn bộ ghi chép và ảnh (không kèm API key).</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary grow" data-act="backup">${icon('download', 18)}<span>Tạo bản sao lưu</span></button>
          <label class="btn grow">${icon('upload', 18)}<span>Khôi phục từ tệp</span><input type="file" accept=".zip,application/zip" class="sr" data-change="restore"></label>
        </div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Xuất ra ngoài</h2></div>
        <div class="btn-row">
          <button type="button" class="btn grow" data-act="csv">${icon('list', 18)}<span>Xuất CSV (mở bằng Excel)</span></button>
          <a class="btn grow" href="#/print/goshuin">${icon('print', 18)}<span>Sách ảnh goshuin (in hoặc PDF)</span></a>
        </div>
      </section>

      <section class="stack">
        <div class="section-head"><h2>Dữ liệu mẫu</h2></div>
        ${demo ? html`<p class="lede small">Đang có dữ liệu mẫu trong sổ. Xoá dữ liệu mẫu không ảnh hưởng tới ghi chép của bạn.</p>
          <button type="button" class="btn" data-act="demo-remove">Xoá dữ liệu mẫu</button>`
          : html`<p class="lede small">Nạp vài địa điểm, goshuin và một chuyến đi mẫu để xem thử các màn hình.</p>
          <button type="button" class="btn" data-act="demo-load">Nạp dữ liệu mẫu</button>`}
      </section>

      <section class="stack">
        <div class="section-head"><h2>Xoá toàn bộ</h2></div>
        <button type="button" class="btn btn-danger" data-act="wipe">${icon('trash', 18)}<span>Xoá mọi dữ liệu trên máy này</span></button>
      </section>
    </div>`,
    actions: {
      persist: async () => {
        toast((await requestPersist()) ? 'Trình duyệt đồng ý giữ dữ liệu lâu dài.' : 'Trình duyệt chưa đồng ý. Trên iPhone, hãy thêm app vào Màn hình chính để dữ liệu được giữ lâu hơn.', { ms: 6000 });
        rerender();
      },
      backup: (el) => busy(el, makeBackup),
      restore: async (input) => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        const label = input.closest('label');
        label.classList.add('is-busy');
        try {
          await restoreFrom(file);
        } catch (err) {
          reportError(err);
        } finally {
          label.classList.remove('is-busy');
        }
      },
      csv: (el) => busy(el, async () => {
        const files = csvFiles();
        const zip = await createZip(files.map((f) => ({ ...f, deflate: true })));
        await saveFile(zip, `tabicho-csv-${stamp()}.zip`);
        toast(`Đã xuất ${files.length} tệp CSV trong một tệp .zip.`);
      }),
      'demo-load': (el) => busy(el, async () => {
        await loadDemoData();
        toast('Đã nạp dữ liệu mẫu.');
      }),
      'demo-remove': (el) => busy(el, async () => {
        await removeDemo();
        toast('Đã xoá dữ liệu mẫu.');
      }),
      wipe: async () => {
        if (!(await confirmDialog('Xoá toàn bộ địa điểm, lượt ghé, goshuin, ảnh và cài đặt trên máy này? Không hoàn tác được. Hãy sao lưu trước nếu còn cần.', { ok: 'Tôi hiểu, tiếp tục', danger: true }))) return;
        if (!(await confirmDialog('Xác nhận lần cuối: xoá sạch mọi dữ liệu?', { ok: 'Xoá sạch', danger: true }))) return;
        await store.clearAll();
        toast('Đã xoá toàn bộ dữ liệu.');
        location.hash = '#/home';
      },
    },
  };
}

// ---------- Sách ảnh goshuin (in hoặc lưu PDF) ----------

const pb = { year: '', book: '' };

export function printView() {
  const all = store.all('items').filter((it) => it.kind === 'goshuin').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const years = [...new Set(all.map((it) => yearOf(it.date)).filter(Boolean))].sort((a, b) => b - a);
  const books = store.all('books');
  const list = all.filter((it) => (!pb.year || yearOf(it.date) === Number(pb.year)) && (!pb.book || it.bookId === pb.book))
    .sort((a, b) => (pb.book ? (a.page || 1e9) - (b.page || 1e9) : 0) || (a.date || '').localeCompare(b.date || ''));
  const title = pb.book ? books.find((b) => b.id === pb.book)?.name || 'Goshuin' : pb.year ? `Goshuin năm ${pb.year}` : 'Bộ sưu tập goshuin';
  const range = list.length ? `${fmtDate(list[0].date)} – ${fmtDate(list.at(-1).date)}` : '';

  return {
    title: 'Sách ảnh goshuin',
    tab: 'temple',
    back: '#/temple/goshuin',
    body: !all.length ? emptyState('Chưa có goshuin nào để làm sách', 'Thêm goshuin kèm ảnh rồi quay lại đây.') : html`<div class="stack-lg pb-screen">
      <div class="plate pad stack no-print">
        <p>Chọn những gì đưa vào sách, rồi bấm in. Trong hộp thoại in, chọn “Lưu thành PDF” để có tệp PDF.</p>
        <div class="filters">
          <select aria-label="Năm" data-change="year"><option value="">Mọi năm</option>${years.map((y) => html`<option value="${y}"${pb.year === String(y) ? raw(' selected') : ''}>${y}</option>`)}</select>
          <select aria-label="Sổ" data-change="book"><option value="">Mọi sổ</option>${books.map((b) => html`<option value="${b.id}"${pb.book === b.id ? raw(' selected') : ''}>${b.name}</option>`)}</select>
        </div>
        <button type="button" class="btn btn-primary" data-act="print"${list.length ? '' : raw(' disabled')}>${icon('print', 18)}<span>In hoặc lưu PDF (${list.length} goshuin)</span></button>
      </div>
      <div class="pb-cover"><h1>御朱印帳</h1><p>${title}</p><p class="muted">${range}${list.length ? `, ${list.length} goshuin` : ''}</p></div>
      <div class="pb-grid">${list.map((it) => {
        const place = store.get('places', it.placeId);
        return html`<figure class="pb-item">
          ${it.photoIds?.[0] ? html`<div class="photo">${photoImg(it.photoIds[0], 'full', '')}</div>` : html`<div class="photo missing" style="aspect-ratio:3/4"></div>`}
          <h3>${place?.name || it.placeName || 'Goshuin'}</h3>
          <p>${[fmtDate(it.date), pref(place?.pref)?.romaji, it.title].filter(Boolean).join(' / ')}</p>
        </figure>`;
      })}</div>
    </div>`,
    actions: {
      year: (el) => {
        pb.year = el.value;
        rerender();
      },
      book: (el) => {
        pb.book = el.value;
        rerender();
      },
      print: async (el) => {
        await busy(el, async () => {
          // Chờ mọi ảnh tải xong rồi mới mở hộp thoại in.
          const imgs = $$('.pb-grid img', document);
          imgs.forEach((img) => { img.loading = 'eager'; });
          await Promise.all(imgs.map((img) => (img.complete && img.naturalWidth ? null : new Promise((res) => {
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
            setTimeout(res, 8000);
          }))));
        });
        window.print();
      },
    },
  };
}
