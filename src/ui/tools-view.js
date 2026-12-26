// Tiện ích khi đi chơi: thời tiết, mặt trời, tiện ích quanh đây, so sánh vé ngày, quy tắc ứng xử, liên hệ khẩn cấp.

import { html, icon, joinText, attr } from '../dom.js';
import { today, fmtDateLong } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { fetchForecast } from '../lib/weather.js';
import { sunTimes } from '../lib/sun.js';
import { AMENITIES, fetchAmenities, gmapsNearUrl } from '../lib/nearby.js';
import { passBreakEven } from '../lib/money.js';
import { crowdLevel } from '../lib/seasons.js';
import { hasPos, fmtDistance, validLatLng } from '../lib/geo.js';
import { gmapsPlaceUrl } from '../lib/planner.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, rerender, currentPosition } from './core.js';

const state = { spot: null, forecast: null, forecastKey: '', forecastAt: 0, weatherError: '', amenity: '', found: null, foundError: '', pass: null };

const homeSpot = () => {
  const home = store.getMeta('home', null);
  return hasPos(home) ? { lat: home.lat, lng: home.lng, label: home.label || 'Nhà' } : null;
};

/** Dự báo cho một vị trí, giữ trong bộ nhớ một giờ để không gọi lại liên tục. */
export async function forecastFor(spot) {
  const key = `${spot.lat.toFixed(2)},${spot.lng.toFixed(2)}`;
  if (state.forecastKey === key && state.forecast && Date.now() - state.forecastAt < 3600000) return state.forecast;
  const list = await fetchForecast(spot.lat, spot.lng, { days: 7 });
  Object.assign(state, { forecast: list, forecastKey: key, forecastAt: Date.now() });
  return list;
}

const ETIQUETTE = [
  { title: 'Ở đền thần đạo (神社)', items: [
    'Cúi chào một lần trước cổng torii rồi mới bước qua. Đi lệch sang hai bên, vì lối giữa dành cho thần.',
    'Rửa tay và súc miệng ở chōzuya: tay trái, tay phải, hứng nước vào tay trái để súc miệng, rồi dựng gáo cho nước chảy xuống cán.',
    'Trước chính điện: bỏ tiền nhẹ nhàng, cúi hai lần, vỗ tay hai lần, cầu nguyện, cúi một lần (二礼二拍手一礼).',
    'Không chụp ảnh nơi có biển cấm, và không chụp thẳng vào trong chính điện khi có lễ.',
  ] },
  { title: 'Ở chùa (お寺)', items: [
    'Cúi chào trước cổng sanmon, bước qua bậc cửa chứ không giẫm lên.',
    'Trước chánh điện chỉ chắp tay lặng lẽ, không vỗ tay.',
    'Nếu thắp hương, quạt tắt lửa bằng tay chứ không thổi.',
    'Cởi giày khi vào điện có trải chiếu, và nói khẽ.',
  ] },
  { title: 'Khi xin goshuin', items: [
    'Viếng xong rồi mới xin: goshuin là dấu chứng nhận đã viếng, không phải con dấu sưu tầm.',
    'Mở sẵn sổ ở trang cần viết, bỏ bìa nhựa và giấy lót ra.',
    'Chuẩn bị tiền lẻ, thường là 300 đến 500 yên, có nơi 1.000 yên cho bản đặc biệt.',
    'Không nói chuyện hay quay phim khi người viết đang viết. Muốn chụp thì hỏi trước.',
    'Có nơi chỉ phát bản giấy rời (書き置き), có nơi nghỉ vào giờ lễ. Giờ nhận thường kết thúc trước giờ đóng cổng.',
  ] },
  { title: 'Ở onsen và nhà tắm công cộng', items: [
    'Tắm và xả sạch xà phòng ở vòi rửa trước khi xuống bồn.',
    'Không mặc đồ bơi, không nhúng khăn xuống nước. Khăn nhỏ để trên đầu hoặc trên thành bồn.',
    'Buộc tóc dài lên, không bơi, không giặt đồ trong bồn.',
    'Nhiều nơi không nhận khách có hình xăm: xem quy định trước, hoặc tìm bồn riêng (貸切風呂).',
    'Lau khô người trước khi bước vào phòng thay đồ, và uống nước sau khi tắm.',
  ] },
  { title: 'Trên tàu và nơi công cộng', items: [
    'Xếp hàng theo vạch trên sân ga, để người xuống trước.',
    'Để điện thoại im lặng và không gọi điện trên tàu. Ghế ưu tiên nhường cho người cần.',
    'Ba lô đeo ra trước hoặc để lên giá khi tàu đông.',
    'Mang rác về: thùng rác công cộng rất ít.',
  ] },
];

const EMERGENCY = [
  { label: 'Cảnh sát', phone: '110', note: 'Tai nạn, mất trộm, cần giúp khẩn' },
  { label: 'Cấp cứu, cứu hoả', phone: '119', note: 'Nói “kyūkyū desu” để gọi xe cấp cứu' },
  { label: 'Cứu hộ trên biển', phone: '118', note: 'Tuần duyên Nhật Bản' },
  { label: 'Japan Visitor Hotline (JNTO)', phone: '050-3816-2787', note: '24 giờ, tiếng Anh, Trung, Hàn: ốm đau, tai nạn, thiên tai' },
];

function openContactForm() {
  return openSheet({
    title: 'Thêm liên hệ của bạn',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'label', label: 'Ai', value: '', required: true, placeholder: 'Người thân, bảo hiểm, khách sạn, đại sứ quán' })}
      ${field({ name: 'phone', label: 'Số điện thoại', value: '', required: true, inputmode: 'tel' })}
      ${field({ name: 'note', label: 'Ghi chú', value: '', full: true })}
      <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button></div>
    </form>`,
    actions: {
      save: async (form) => {
        const f = readForm(form);
        if (!f.label || !/^[+\d][\d\s\-()]{2,}$/.test(f.phone)) {
          formError(form, 'Nhập tên và một số điện thoại hợp lệ.');
          return;
        }
        await store.setMeta('contacts', [...store.getMeta('contacts', []), { id: store.uid(), label: f.label, phone: f.phone, note: f.note }]);
        form.dataset.dirty = '';
        closeSheet(true);
      },
    },
  });
}

export function view(params, query = {}) {
  const now = today();
  const fromQuery = validLatLng(Number(query.lat), Number(query.lng)) && query.lat !== undefined ? { lat: Number(query.lat), lng: Number(query.lng), label: String(query.label || 'Địa điểm đã chọn').slice(0, 60) } : null;
  const spot = fromQuery || state.spot || homeSpot();
  const sun = spot ? sunTimes(now, spot.lat, spot.lng) : null;
  const forecast = spot && state.forecast && state.forecastKey === `${spot.lat.toFixed(2)},${spot.lng.toFixed(2)}` ? state.forecast : null;
  const contacts = store.getMeta('contacts', []);
  const amenity = AMENITIES.find((a) => a.id === state.amenity);
  const crowd = crowdLevel(now);

  const body = html`<div class="stack-lg">
    <section class="plate pad stack">
      <div class="section-head"><h2>Vị trí đang xem</h2></div>
      <div class="loc-line">
        <output>${spot ? spot.label : 'Chưa chọn vị trí'}</output>
        <button type="button" class="btn btn-sm" data-act="here">${icon('locate', 18)}<span>Vị trí hiện tại</span></button>
      </div>
      ${spot ? '' : html`<p class="lede small">Dùng vị trí hiện tại, hoặc đặt nhà trong Cài đặt.</p>`}
    </section>

    <section>
      <div class="section-head"><h2>Thời tiết 7 ngày</h2>${spot ? html`<button type="button" class="linklike" data-act="weather">${forecast ? 'Tải lại' : 'Xem dự báo'}</button>` : ''}</div>
      ${state.weatherError ? html`<p class="form-error" role="alert">${state.weatherError}</p>` : ''}
      ${forecast ? html`<ul class="list">${forecast.map((f) => html`<li class="row">
        <span class="badge${f.wet ? '' : ' off'}">${f.glyph}</span>
        <span class="row-main"><span class="row-title">${f.date === now ? 'Hôm nay' : fmtDateLong(f.date).replace(/\/\d{4}$/, '')} <span class="reading">${f.label}</span></span>
        <span class="row-meta">${joinText([f.tmin != null && f.tmax != null ? `${Math.round(f.tmin)}–${Math.round(f.tmax)}°C` : '', f.pop != null ? `mưa ${Math.round(f.pop)}%` : '', f.sunrise ? `mọc ${f.sunrise}, lặn ${f.sunset}` : ''], ' / ')}</span></span>
        ${f.wet ? html`<span class="row-end"><span class="tag">mang ô</span></span>` : ''}
      </li>`)}</ul><p class="lede small">Nguồn: Open-Meteo. Ngày có khả năng mưa từ 60% được đánh dấu để bạn chuẩn bị phương án dự phòng.</p>`
        : html`<p class="lede small">${spot ? 'Dự báo chỉ tải khi bạn bấm xem, và cần có mạng.' : 'Chọn vị trí để xem dự báo.'}</p>`}
    </section>

    <section class="plate pad stack">
      <div class="section-head"><h2>Hôm nay</h2></div>
      <dl class="kv">
        ${sun ? html`<dt>Bình minh</dt><dd>${sun.sunrise}</dd><dt>Hoàng hôn</dt><dd>${sun.sunset}</dd><dt>Ban ngày dài</dt><dd>${Math.floor(sun.dayMin / 60)} giờ ${sun.dayMin % 60} phút</dd>` : html`<dt>Mặt trời</dt><dd>Chọn vị trí để tính giờ mọc và lặn</dd>`}
        <dt>Dự đoán độ đông</dt><dd>${crowd.label}${crowd.reasons.length ? ` (${crowd.reasons.join(', ')})` : ''}</dd>
      </dl>
      <p class="lede small">Giờ mặt trời tính ngay trên máy, sai số vài phút; núi che có thể làm lệch thêm. Độ đông là ước đoán theo lịch, không phải số liệu thật.</p>
    </section>

    <section>
      <div class="section-head"><h2>Tìm quanh đây</h2></div>
      <div class="chips">${AMENITIES.map((a) => html`<button type="button" class="chip-btn${state.amenity === a.id ? ' on' : ''}" data-act="amenity" data-id="${a.id}"${attr('disabled', !spot)}><span>${a.vi}</span></button>`)}</div>
      ${state.foundError ? html`<p class="form-error" role="alert" style="margin-top:10px">${state.foundError}</p>` : ''}
      ${amenity && state.found ? (state.found.length ? html`<ul class="list" style="margin-top:10px">${state.found.slice(0, 12).map((x) => html`<li><a class="row" href="${gmapsPlaceUrl(x, x.name)}" target="_blank" rel="noopener">
        <span class="badge sm off">${amenity.glyph}</span>
        <span class="row-main"><span class="row-title">${x.name || amenity.vi}</span>${x.note ? html`<span class="row-meta">${x.note}</span>` : ''}</span>
        <span class="row-end num small">${fmtDistance(x.km)}</span>
      </a></li>`)}</ul>` : html`<p class="lede small" style="margin-top:10px">OpenStreetMap chưa có ${amenity.vi.toLowerCase()} nào trong 600 m quanh đây.</p>`) : ''}
      ${amenity && spot ? html`<div class="btn-row" style="margin-top:10px"><a class="btn btn-sm" href="${gmapsNearUrl(amenity.ja, spot.lat, spot.lng)}" target="_blank" rel="noopener">${icon('nav', 18)}<span>Tìm ${amenity.vi.toLowerCase()} trên Google Maps</span></a></div>` : ''}
      <p class="lede small">Dữ liệu từ OpenStreetMap (qua Overpass), có thể thiếu so với thực tế. Chạm một kết quả để mở chỉ đường.</p>
    </section>

    <section class="plate pad stack">
      <div class="section-head"><h2>Vé ngày có lợi không?</h2></div>
      <form class="form" data-submit="pass" novalidate>
        ${field({ name: 'price', label: 'Giá vé ngày (一日乗車券)', type: 'number', value: state.pass?.price || '', suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
        ${field({ name: 'fares', label: 'Giá từng chặng định đi', value: state.pass?.text || '', placeholder: '220, 180, 220, 260' })}
        <div class="btn-row"><button type="submit" class="btn">Tính</button></div>
      </form>
      ${state.pass?.result ? html`<p class="${state.pass.result.worthIt ? 'notice' : ''}">${state.pass.result.worthIt
        ? html`<strong>Nên mua vé ngày:</strong> ${state.pass.result.rides} chặng vé lẻ hết ${fmtYen(state.pass.result.sum)}, tiết kiệm ${fmtYen(state.pass.result.saving)}.`
        : html`Vé lẻ rẻ hơn: ${state.pass.result.rides} chặng hết ${fmtYen(state.pass.result.sum) || '¥0'}, vé ngày ${fmtYen(state.pass.result.price)}.${state.pass.result.moreRides ? ` Đi thêm ${state.pass.result.moreRides} chặng tương tự nữa thì vé ngày mới lợi.` : ''}`}</p>` : ''}
    </section>

    <section>
      <div class="section-head"><h2>Quy tắc ứng xử</h2></div>
      <div class="stack">${ETIQUETTE.map((e) => html`<details class="group"><summary>${e.title}</summary><ul class="bullets">${e.items.map((i) => html`<li>${i}</li>`)}</ul></details>`)}</div>
    </section>

    <section>
      <div class="section-head"><h2>Liên hệ khẩn cấp</h2></div>
      <ul class="list">
        ${EMERGENCY.map((c) => html`<li><a class="row" href="tel:${c.phone.replace(/[^+\d]/g, '')}"><span class="badge sm g-shu">急</span><span class="row-main"><span class="row-title">${c.label}</span><span class="row-meta">${c.note}</span></span><span class="row-end num">${c.phone}</span></a></li>`)}
        ${contacts.map((c) => html`<li class="row"><a class="row-main" href="tel:${c.phone.replace(/[^+\d]/g, '')}" style="text-decoration:none"><span class="row-title">${c.label}</span><span class="row-meta">${joinText([c.phone, c.note], ' / ')}</span></a><button type="button" class="icon-btn" data-act="del-contact" data-id="${c.id}" aria-label="Xoá liên hệ ${c.label}">${icon('x', 18)}</button></li>`)}
      </ul>
      <div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-sm" data-act="add-contact">${icon('plus', 18)}<span>Thêm liên hệ của bạn</span></button></div>
      <p class="lede small">Gọi 110 và 119 miễn phí từ mọi điện thoại. Liên hệ bạn thêm vào được lưu trên máy và nằm trong bản sao lưu.</p>
    </section>
  </div>`;

  return {
    title: 'Tiện ích khi đi chơi',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      here: async (el) => {
        await busy(el, async () => {
          const pos = await currentPosition();
          state.spot = { lat: pos.lat, lng: pos.lng, label: 'Vị trí hiện tại' };
          state.found = null;
        });
        if (fromQuery) location.hash = '#/tools';
        else rerender();
      },
      weather: async (el) => {
        state.weatherError = '';
        try {
          state.forecastAt = 0;
          await busy(el, () => forecastFor(spot));
        } catch (err) {
          state.weatherError = err?.message || 'Không tải được dự báo.';
        }
        rerender();
      },
      amenity: async (el) => {
        state.amenity = el.dataset.id;
        state.found = null;
        state.foundError = '';
        try {
          await busy(el, async () => {
            state.found = await fetchAmenities(state.amenity, spot.lat, spot.lng, { radius: 600 });
          });
        } catch (err) {
          state.foundError = err?.message || 'Không tìm được.';
        }
        rerender();
      },
      pass: (form) => {
        const f = readForm(form);
        const fares = String(f.fares || '').split(/[\s,;、]+/).map(Number).filter((n) => n > 0);
        if (!(f.price > 0) || !fares.length) {
          formError(form, 'Nhập giá vé ngày và ít nhất một giá vé lẻ.');
          return;
        }
        state.pass = { price: f.price, text: f.fares, result: passBreakEven(f.price, fares) };
        rerender();
      },
      'add-contact': () => openContactForm(),
      'del-contact': async (el) => {
        await store.setMeta('contacts', store.getMeta('contacts', []).filter((c) => c.id !== el.dataset.id));
        toast('Đã xoá liên hệ.');
      },
    },
  };
}
