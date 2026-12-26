// Luồng ghi nhanh: "Tôi đang ở đây" (GPS) và "Thêm từ ảnh" (ngày chụp + toạ độ trong ảnh).

import { html, icon, joinText } from '../dom.js';
import { sortByDistance, fmtDistance, hasPos } from '../lib/geo.js';
import { importImage } from '../lib/image.js';
import { reverseGeocode } from '../lib/geocode.js';
import { allRoutes, nearbyStations } from '../lib/routes.js';
import { identifyPrompt, identifyResult } from '../lib/ai-prompts.js';
import { fmtDate, today } from '../lib/dates.js';
import * as store from '../store.js';
import { openSheet, closeSheet, currentPosition, reportError, photoImg, busy, toast } from './core.js';
import { catBadge, pickPlace } from './widgets.js';
import { openPlaceForm, openVisitForm, quickVisit } from './place-form.js';
import { openStationCheck } from './routes-view.js';
import { aiButton, needAi, askJson, photoDataUrl } from './ai-ui.js';

const NEAR_KM = 0.4;

function nearby(pos) {
  const places = sortByDistance(store.all('places'), pos).filter((x) => x.km <= NEAR_KM).slice(0, 6);
  const routes = allRoutes(store.all('routes'));
  const stations = nearbyStations(routes, store.all('progress'), store.getMeta('stationLoc', {}), pos, NEAR_KM).slice(0, 4);
  return { places, stations };
}

async function suggestName(pos) {
  if (navigator.onLine === false) return {};
  try {
    const r = await reverseGeocode(pos.lat, pos.lng);
    return r ? { name: r.name, pref: r.pref, city: r.city } : {};
  } catch {
    return {};
  }
}

/** "Tôi đang ở đây": tìm địa điểm và trạm hành hương quanh vị trí hiện tại để ghi nhận. */
export async function checkInHere(button) {
  const pos = await busy(button, () => currentPosition());
  if (!pos) return;
  const { places, stations } = nearby(pos);
  const choice = await openSheet({
    title: 'Tôi đang ở đây',
    body: html`<div class="stack">
      ${places.length ? html`<div><div class="section-head"><h2>Địa điểm trong sổ ở gần đây</h2></div>
        <ul class="list">${places.map(({ item, km }) => html`<li><button type="button" class="row" data-act="visit" data-id="${item.id}">
          ${catBadge(item.category)}<span class="row-main"><span class="row-title">${item.name}</span><span class="row-meta">cách ${fmtDistance(km)} / bấm để ghi lượt ghé hôm nay</span></span>
        </button></li>`)}</ul></div>` : ''}
      ${stations.length ? html`<div><div class="section-head"><h2>Trạm hành hương ở gần đây</h2></div>
        <ul class="list">${stations.map((s) => html`<li><button type="button" class="row" data-act="station" data-route="${s.route.id}" data-no="${s.station.no}">
          <span class="badge g-faith">${s.route.numbered ? s.station.no : '巡'}</span>
          <span class="row-main"><span class="row-title">${s.station.name}</span><span class="row-meta">${s.route.name} / cách ${fmtDistance(s.km)}</span></span>
        </button></li>`)}</ul></div>` : ''}
      ${!places.length && !stations.length ? html`<p class="lede">Không có địa điểm nào trong sổ nằm trong bán kính ${fmtDistance(NEAR_KM)} quanh bạn.</p>` : ''}
      <button type="button" class="btn btn-primary btn-block" data-act="new">${icon('plus', 18)}<span>Tạo địa điểm mới tại đây</span></button>
    </div>`,
    actions: {
      visit: (el) => closeSheet({ visit: el.dataset.id }),
      station: (el) => closeSheet({ station: [el.dataset.route, Number(el.dataset.no)] }),
      new: async (el) => {
        const hint = await busy(el, () => suggestName(pos));
        closeSheet({ create: hint || {} });
      },
    },
  });
  if (!choice) return;
  if (choice.visit) await quickVisit(choice.visit);
  else if (choice.station) await openStationCheck(choice.station[0], choice.station[1]);
  else if (choice.create) {
    const place = await openPlaceForm(null, { ...choice.create, lat: pos.lat, lng: pos.lng, status: 'visited' });
    if (place && !place.deleted) location.hash = `#/places/${place.id}`;
  }
}

function chooseFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

/** "Thêm từ ảnh": chọn một ảnh, lấy ngày chụp và toạ độ rồi gợi ý địa điểm. */
export async function addFromPhoto() {
  const file = await chooseFile();
  if (!file) return;
  let img;
  let photoId;
  try {
    img = await importImage(file);
    photoId = await store.addPhoto(img);
  } catch (err) {
    reportError(err);
    return;
  }
  const pos = hasPos(img) ? { lat: img.lat, lng: img.lng } : null;
  const date = img.takenAt && img.takenAt <= today() ? img.takenAt : today();
  const near = pos ? nearby(pos).places : [];
  let used = false;

  const choice = await openSheet({
    title: 'Thêm từ ảnh',
    tall: true,
    body: html`<div class="stack">
      <div class="row plate">
        <span class="row-thumb photo">${photoImg(photoId, 'thumb', 'Ảnh vừa chọn')}</span>
        <span class="row-main"><span class="row-title">${img.takenAt ? `Chụp ngày ${fmtDate(img.takenAt)}` : 'Ảnh không ghi ngày chụp'}</span>
        <span class="row-meta">${pos ? 'Ảnh có toạ độ GPS' : 'Ảnh không có toạ độ GPS'}</span></span>
      </div>
      ${near.length ? html`<div><div class="section-head"><h2>Có vẻ là</h2></div>
        <ul class="list">${near.map(({ item, km }) => html`<li><button type="button" class="row" data-act="place" data-id="${item.id}">
          ${catBadge(item.category)}<span class="row-main"><span class="row-title">${item.name}</span><span class="row-meta">cách chỗ chụp ${fmtDistance(km)}</span></span></button></li>`)}</ul></div>` : ''}
      <div data-ai-out></div>
      <div class="btn-row">
        <button type="button" class="btn grow" data-act="pick">${icon('list', 18)}<span>Chọn địa điểm trong sổ</span></button>
        <button type="button" class="btn grow" data-act="new">${icon('plus', 18)}<span>Tạo địa điểm mới</span></button>
      </div>
      ${aiButton('identify', 'Nhờ AI đoán đây là đâu', { cls: 'btn btn-block' })}
    </div>`,
    actions: {
      place: (el) => closeSheet({ placeId: el.dataset.id }),
      pick: async () => {
        const res = await pickPlace({ allowFreeText: false });
        if (res?.placeId) closeSheet({ placeId: res.placeId });
        else if (res?.create) closeSheet({ create: { name: res.create } });
      },
      new: async (el) => {
        const hint = pos ? await busy(el, () => suggestName(pos)) : {};
        closeSheet({ create: hint || {} });
      },
      identify: async (el) => {
        if (!needAi()) return;
        const out = el.closest('.sheet').querySelector('[data-ai-out]');
        await busy(el, async () => {
          const dataUrl = await photoDataUrl(photoId, 1024);
          const cands = identifyResult(await askJson(identifyPrompt({ dataUrl, lat: pos?.lat ?? null, lng: pos?.lng ?? null, nearby: near.map((n) => n.item.name) })));
          out.innerHTML = cands.length
            ? html`<div class="section-head"><h2>AI đoán</h2></div><ul class="list">${cands.map((c, i) => html`<li><button type="button" class="row" data-act="cand" data-i="${i}">
                ${catBadge(c.category, { visited: false })}<span class="row-main"><span class="row-title">${c.name}${c.reading ? html`<span class="reading">${c.reading}</span>` : ''}</span>
                <span class="row-meta">${joinText([c.why, `độ chắc ${Math.round(c.confidence * 100)}%`], ' / ')}</span></span></button></li>`)}</ul>
                <p class="ai-note">AI có thể đoán sai. Hãy kiểm tra tên trước khi lưu.</p>`.s
            : '<p class="lede">AI không nhận ra nơi này.</p>';
          out._cands = cands;
        });
      },
      cand: (el) => {
        const c = el.closest('[data-ai-out]')._cands?.[Number(el.dataset.i)];
        if (!c) return;
        const existing = store.findPlaceByName(c.name);
        closeSheet(existing ? { placeId: existing.id } : { create: { name: c.name, reading: c.reading, category: c.category } });
      },
    },
  });

  try {
    if (choice?.placeId) {
      const saved = await openVisitForm(choice.placeId, null, { date, time: img.takenTime || '', photoIds: [photoId] });
      used = !!saved && !saved.deleted;
      if (used) location.hash = `#/places/${choice.placeId}`;
    } else if (choice?.create) {
      const place = await openPlaceForm(null, {
        ...choice.create, ...(pos || {}), status: 'visited', date,
        visit: { photoIds: [photoId], time: img.takenTime || '' },
      });
      used = !!place && !place.deleted;
      if (used) location.hash = `#/places/${place.id}`;
    }
  } finally {
    if (!used) await store.deletePhotos([photoId]).catch(() => {});
  }
  if (used) toast('Đã thêm từ ảnh.');
}
