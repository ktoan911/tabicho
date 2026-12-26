// Dữ liệu mẫu để xem thử app. Mọi bản ghi mẫu có `demo: true` nên xoá được riêng.
// Toạ độ của các chùa lấy từ dữ liệu tuyến hành hương dựng sẵn; nơi không có trong đó thì để trống.

import { today, addDays, addYears } from '../lib/dates.js';
import { builtinRoute } from '../data/routes.js';
import { importImage } from '../lib/image.js';
import { stationKey } from '../lib/routes.js';
import { DATA_STORES } from '../db.js';
import * as store from '../store.js';

/** Vẽ một "goshuin" minh hoạ bằng canvas (giấy trắng ngà, chữ dọc, dấu đỏ) cho dữ liệu mẫu. */
async function fakeGoshuin(name, dateText, seed) {
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 840;
  const g = c.getContext('2d');
  g.fillStyle = '#f6f1e3';
  g.fillRect(0, 0, c.width, c.height);
  const serif = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
  g.strokeStyle = '#c8321e';
  g.lineWidth = 10;
  const sx = 190 + (seed % 3) * 20;
  g.strokeRect(sx, 300, 220, 220);
  g.lineWidth = 5;
  g.strokeRect(70, 90, 110, 110);
  g.fillStyle = '#c8321e';
  g.font = `600 64px ${serif}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('見本', sx + 110, 410);
  g.fillStyle = '#16130f';
  const vertical = (text, x, y0, size) => {
    g.font = `600 ${size}px ${serif}`;
    [...text].forEach((ch, i) => g.fillText(ch, x, y0 + i * size * 1.08));
  };
  vertical('奉拝', 480, 130, 54);
  vertical(name.slice(0, 6), 300, 120, 96);
  vertical(dateText, 110, 290, 34);
  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.86));
  return importImage(blob);
}

const eraDate = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `令和${y - 2018}年${m}月${d}日`;
};

export async function loadDemo() {
  const now = today();
  const st = (routeId, no) => builtinRoute(routeId).stations.find((s) => s.no === no);
  const fromStation = (routeId, no, extra = {}) => {
    const s = st(routeId, no);
    return { name: s.name, reading: s.reading, pref: s.pref, city: s.city, lat: s.lat, lng: s.lng, category: 'temple', goshuin: {}, tags: [], ...extra };
  };
  const D = { lastYear: addYears(now, -1), spring1: addDays(now, -265), spring2: addDays(now, -264), newYear: addDays(now, -358), summer: addDays(now, -195), autumn: addDays(now, -97), recent: addDays(now, -12) };

  const P = {
    kiyomizu: { id: store.uid(), ...fromStation('saigoku33', 16), seasons: ['sakura', 'koyo'], fee: 500, openFrom: '06:00', openTo: '18:00', alias: 'Chùa Thanh Thuỷ', rating: 5, sect: '北法相宗', deity: '十一面千手観世音菩薩', benefits: '縁結び (tình duyên), 安産', tags: ['lá đỏ', 'di sản thế giới'], goshuin: { avail: 'yes', open: '08:00', close: '17:00', fee: 500, direct: 'yes' }, stayMin: 90, notes: 'Sân gỗ nhìn xuống thành phố. Đi sớm trước 8 giờ cho vắng.' },
    rokuhara: { id: store.uid(), ...fromStation('saigoku33', 17), rating: 4, goshuin: { avail: 'yes', open: '08:30', close: '16:30', fee: 500 }, stayMin: 30 },
    ishiyama: { id: store.uid(), ...fromStation('saigoku33', 13), seasons: ['ume'], fee: 600, rating: 4, tags: ['hoa mận'], goshuin: { avail: 'yes', open: '08:00', close: '16:00', fee: 500 }, stayMin: 60 },
    sensoji: { id: store.uid(), ...fromStation('bando33', 13), seasons: ['hatsumode'], fee: 0, alias: 'Chùa Asakusa', rating: 4, tags: ['năm mới'], goshuin: { avail: 'yes', open: '08:00', close: '17:00', fee: 500 }, stayMin: 60 },
    hase: { id: store.uid(), ...fromStation('bando33', 4), seasons: ['ajisai'], fee: 400, name: '長谷寺', rating: 5, tags: ['cẩm tú cầu'], goshuin: { avail: 'yes', open: '08:00', close: '16:30', fee: 500 }, stayMin: 60 },
    ryozen: { id: store.uid(), ...fromStation('shikoku88', 1), rating: 4, stayMin: 30 },
    gokuraku: { id: store.uid(), ...fromStation('shikoku88', 2), stayMin: 30 },
    konsen: { id: store.uid(), ...fromStation('shikoku88', 3), stayMin: 30 },
    zentsuji: { id: store.uid(), ...fromStation('shikoku88', 75), wish: true, notes: 'Nơi sinh của Kōbō Daishi.' },
    engyoji: { id: store.uid(), ...fromStation('saigoku33', 27), wish: true, tags: ['đi cáp treo'] },
    himeji: { id: store.uid(), name: '姫路城', reading: 'Himeji-jō', alias: 'Lâu đài Himeji', category: 'castle', pref: 28, city: 'Himeji', lat: null, lng: null, wish: true, tags: ['di sản thế giới'], goshuin: {}, notes: 'Chưa đặt vị trí: mở Sửa → Đặt vị trí để đưa lên bản đồ.' },
  };

  const visits = [
    ['kiyomizu', D.lastYear, { companions: 'Lan', cost: 500, notes: 'Lá đỏ đúng độ, chiều muộn rất đông.' }],
    ['kiyomizu', D.spring1, { companions: 'Lan, Minh', cost: 500, time: '08:10', notes: 'Hoa anh đào bắt đầu nở.' }],
    ['rokuhara', D.spring1, { companions: 'Lan, Minh', time: '10:30' }],
    ['ishiyama', D.spring2, { companions: 'Lan', cost: 600, time: '09:40', notes: 'Đi tàu Keihan từ Kyoto, khoảng 40 phút.' }],
    ['sensoji', D.newYear, { notes: 'Hatsumōde. Xếp hàng gần một tiếng.' }],
    ['hase', D.summer, { cost: 400, notes: 'Mùa cẩm tú cầu, phải lấy số chờ.' }],
    ['ryozen', D.autumn, { time: '09:00', notes: 'Mua áo trắng và gậy ở cửa hàng trong chùa.' }],
    ['gokuraku', D.autumn, { time: '10:10' }],
    ['konsen', D.autumn, { time: '11:20' }],
  ];

  const tripId = store.uid();
  const bookId = store.uid();
  const entries = [];
  const SAMPLE_NOTE = '(Dữ liệu mẫu: giờ nhận và phí goshuin ở đây chỉ để minh hoạ.)';
  for (const p of Object.values(P)) {
    const notes = [p.notes, p.goshuin?.open ? SAMPLE_NOTE : ''].filter(Boolean).join('\n');
    entries.push(['places', { wish: false, ...p, notes, tags: [...(p.tags || []), 'mẫu'], demo: true }]);
  }
  entries.push(['trips', {
    id: tripId, name: 'Kyoto và Shiga mùa hoa', startDate: D.spring1, endDate: D.spring2, notes: 'Hai ngày cuối tuần, ở gần ga Kyoto.', demo: true,
    budget: 45000, members: ['Lan'],
    timeline: [
      { id: store.uid(), date: D.spring1, type: 'move', title: 'Shinkansen đi Kyoto', start: '06:00', end: '08:10', status: 'done', aStart: '06:00', aEnd: '08:10' },
      { id: store.uid(), date: D.spring1, type: 'visit', title: P.kiyomizu.name, placeId: P.kiyomizu.id, start: '08:30', end: '10:00', status: 'done', aStart: '08:40', aEnd: '10:15', alt: 'Bảo tàng quốc gia Kyoto nếu mưa' },
      { id: store.uid(), date: D.spring1, type: 'visit', title: P.rokuhara.name, placeId: P.rokuhara.id, start: '10:30', end: '11:15', status: 'done', aStart: '10:40', aEnd: '11:20' },
      { id: store.uid(), date: D.spring2, type: 'visit', title: P.ishiyama.name, placeId: P.ishiyama.id, start: '09:30', end: '11:00', status: 'done', aStart: '09:40', aEnd: '11:10' },
      { id: store.uid(), date: D.spring2, type: 'visit', title: 'Chùa Mii-dera', start: '13:00', end: '14:30', status: 'skip', note: 'Hết giờ, để lần sau.' },
    ],
    checklist: [{ id: store.uid(), text: 'Sổ goshuincho', done: true }, { id: store.uid(), text: 'Tiền xu 100 và 500 yên', done: true }, { id: store.uid(), text: 'Sạc dự phòng và cáp', done: true }],
    bookings: [{ id: store.uid(), type: 'hotel', title: 'Khách sạn gần ga Kyoto', date: D.spring1, endDate: D.spring2, price: 9800, booked: true, code: 'MAU-0001' }],
  }]);
  // Một chuyến sắp tới để xem lịch trình theo giờ, checklist và vé chưa đặt.
  const nextStart = addDays(now, 20);
  entries.push(['trips', {
    name: 'Himeji một ngày (mẫu)', startDate: nextStart, endDate: nextStart, budget: 15000, lastTrain: '22:30', demo: true,
    notes: 'Chuyến mẫu sắp tới: thử đánh dấu checklist, sửa lịch trình, thêm vé.',
    timeline: [
      { id: store.uid(), date: nextStart, type: 'move', title: 'Tàu đi Himeji', start: '08:00', end: '09:30', status: 'plan', cost: 3300 },
      { id: store.uid(), date: nextStart, type: 'visit', title: P.himeji.name, placeId: P.himeji.id, start: '09:45', end: '12:00', status: 'plan', cost: 1000, alt: 'Vườn Kōko-en nếu lâu đài quá đông' },
      { id: store.uid(), date: nextStart, type: 'eat', title: 'Ăn trưa gần ga', start: '12:15', end: '13:15', status: 'plan', cost: 1500 },
      { id: store.uid(), date: nextStart, type: 'visit', title: P.engyoji.name, placeId: P.engyoji.id, start: '14:00', end: '16:30', status: 'plan', cost: 1500 },
    ],
    checklist: [{ id: store.uid(), text: 'Thẻ IC đã nạp tiền', done: true }, { id: store.uid(), text: 'Sổ goshuincho', done: false }, { id: store.uid(), text: 'Kiểm tra giờ cáp treo lên Engyō-ji', done: false }],
    bookings: [{ id: store.uid(), type: 'train', title: 'Vé tàu khứ hồi', date: nextStart, time: '08:00', price: 6600, booked: false, bookBy: addDays(now, 13) }],
  }]);
  entries.push(['foods', { name: '湯豆腐', kind: 'nabe', pref: 26, placeId: null, shop: 'Quán gần 清水寺 (mẫu)', date: D.spring1, price: 2800, taste: 5, value: 3, service: 4, specialty: true, best: true, notes: 'Yudōfu: đậu phụ nóng chấm ponzu.', photoIds: [], demo: true }]);
  entries.push(['foods', { name: '博多ラーメン', kind: 'ramen', pref: 13, shop: 'Một quán ở Tokyo (mẫu)', date: D.recent, price: 950, taste: 4, value: 4, service: 3, photoIds: [], demo: true }]);
  entries.push(['foods', { name: 'ひつまぶし', kind: 'rice', pref: 23, wish: true, specialty: true, notes: 'Hitsumabushi: cơm lươn kiểu Nagoya.', photoIds: [], demo: true }]);
  entries.push(['stations', { name: '東京', lines: 'JR 東海道新幹線', lat: 35.6812, lng: 139.7671, locker: true, lockerNote: 'Mẫu: nhiều tủ ở tầng B1', demo: true }]);
  entries.push(['stations', { name: '京都', lines: 'JR 東海道新幹線, 近鉄', lat: 34.9858, lng: 135.7588, locker: true, demo: true }]);
  entries.push(['rides', { from: '東京', to: '京都', line: 'JR 東海道新幹線', date: D.spring1, pass: 'ticket', fare: 13850, km: 513.6, demo: true }]);
  entries.push(['rides', { from: '京都', to: '東京', line: 'JR 東海道新幹線', date: D.spring2, pass: 'ticket', fare: 13850, km: 513.6, demo: true }]);
  entries.push(['events', { key: 'gion', name: 'Gion Matsuri (祇園祭)', type: 'matsuri', pref: 26, from: '07-01', to: '07-31', note: 'Rước kiệu Yamaboko ngày 17/7 và 24/7.', demo: true }]);
  entries.push(['goals', { title: `Đi chơi 24 ngày trong năm ${now.slice(0, 4)} (mẫu)`, kind: 'count', source: 'outings', period: 'year', target: 24, demo: true }]);
  entries.push(['books', { id: bookId, name: 'Sổ gấm xanh (mẫu)', totalPages: 24, startedDate: D.lastYear, usedFor: '', boughtAt: '清水寺', demo: true }]);

  const visitIds = {};
  for (const [key, date, extra] of visits) {
    const id = store.uid();
    visitIds[`${key}:${date}`] = id;
    entries.push(['visits', { id, placeId: P[key].id, date, photoIds: [], tripId: date === D.spring1 || date === D.spring2 ? tripId : null, ...extra, demo: true }]);
  }

  const goshuin = [
    ['kiyomizu', D.lastYear, { title: '大悲閣', written: 'direct', limited: true, limitedType: 'season' }],
    ['rokuhara', D.spring1, { title: '六波羅堂', written: 'direct' }],
    ['ishiyama', D.spring2, { title: '大伽藍', written: 'direct' }],
    ['sensoji', D.newYear, { title: '聖観世音', written: 'direct', limited: true, limitedType: 'newyear' }],
    ['hase', D.summer, { title: '十一面大悲殿', written: 'kakioki' }],
    ['ryozen', D.autumn, { title: '釈迦如来', written: 'direct' }],
    ['gokuraku', D.autumn, { title: '無量寿', written: 'direct' }],
    ['konsen', D.autumn, { title: '釈迦如来', written: 'direct' }],
  ];
  const itemIds = {};
  let page = 1;
  let seed = 0;
  for (const [key, date, extra] of goshuin) {
    const img = await fakeGoshuin(P[key].name, eraDate(date), seed++);
    const photoId = await store.addPhoto(img);
    const id = store.uid();
    itemIds[key] = id;
    const inBook = extra.written !== 'kakioki';
    entries.push(['items', { id, kind: 'goshuin', placeId: P[key].id, date, fee: 500, bookId: inBook ? bookId : null, page: inBook ? page++ : null, photoIds: [photoId], ...extra, demo: true }]);
  }

  const progress = [['shikoku88', 1, 'ryozen', D.autumn], ['shikoku88', 2, 'gokuraku', D.autumn], ['shikoku88', 3, 'konsen', D.autumn],
    ['saigoku33', 16, 'kiyomizu', D.lastYear], ['saigoku33', 17, 'rokuhara', D.spring1], ['saigoku33', 13, 'ishiyama', D.spring2],
    ['bando33', 13, 'sensoji', D.newYear], ['bando33', 4, 'hase', D.summer]];
  for (const [routeId, no, key, date] of progress) {
    entries.push(['progress', { id: stationKey(routeId, no), routeId, no, date, placeId: P[key].id, itemId: itemIds[key] || null, demo: true }]);
  }

  entries.push(['fortunes', { result: 'daikichi', date: D.newYear, placeId: P.sensoji.id, kept: 'kept', notes: 'Quẻ số 78. Mọi việc hanh thông nếu không vội vàng.', photoIds: [], demo: true }]);
  entries.push(['charms', { name: '交通安全御守', type: 'kotsu', placeId: P.sensoji.id, date: D.newYear, price: 1000, forWhom: 'Bản thân', returnBy: addDays(now, 7), returned: false, photoIds: [], demo: true }]);
  entries.push(['reminders', { title: 'Goshuin năm mới ở 浅草寺', kind: 'limited', repeat: 'yearly', startDate: `${now.slice(0, 4)}-01-01`, endDate: `${now.slice(0, 4)}-01-07`, leadDays: 14, placeId: P.sensoji.id, notes: 'Chỉ phát trong tuần đầu năm.', demo: true }]);
  entries.push(['reminders', { title: 'Lá đỏ và thắp đèn đêm ở 清水寺', kind: 'season', repeat: 'yearly', startDate: `${now.slice(0, 4)}-11-18`, endDate: `${now.slice(0, 4)}-11-30`, leadDays: 10, placeId: P.kiyomizu.id, demo: true }]);
  entries.push(['expenses', { tripId, date: D.spring1, type: 'transport', amount: 27500, note: 'Shinkansen khứ hồi', demo: true }]);
  entries.push(['expenses', { tripId, date: D.spring1, type: 'stay', amount: 9800, note: 'Khách sạn gần ga Kyoto', demo: true }]);
  entries.push(['expenses', { tripId, date: D.spring2, type: 'food', amount: 4200, note: 'Ăn trưa ở Ōtsu', demo: true }]);

  await store.saveMany(entries);
}

export const hasDemo = () => DATA_STORES.some((s) => store.all(s).some((r) => r.demo));

export async function removeDemo() {
  // Xoá theo thứ tự "con trước, cha sau" để các ràng buộc được gỡ gọn.
  const order = ['progress', 'items', 'visits', 'fortunes', 'charms', 'reminders', 'expenses', 'foods', 'rides', 'stations', 'events', 'goals', 'trips', 'books', 'places'];
  for (const s of order) {
    for (const r of store.all(s).filter((x) => x.demo)) await store.remove(s, r.id);
  }
}
