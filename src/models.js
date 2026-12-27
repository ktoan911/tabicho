// Hằng số và danh mục dùng chung trong toàn bộ app.

export const APP = { name: 'Tabichō', ja: '旅帳', tagline: 'Sổ tay du lịch Nhật Bản' };

/**
 * Loại địa điểm. `icon` là biểu tượng trong huy hiệu tròn và trên ghim bản đồ (tên trong ICONS của dom.js),
 * `group` quyết định màu: chỉ 3 nhóm màu và trung tính để người mù màu vẫn phân biệt được,
 * còn biểu tượng mới là thứ nhận diện chính.
 */
export const CATEGORIES = [
  { id: 'temple', glyph: '寺', icon: 'temple', vi: 'Chùa', ja: '寺院', group: 'faith' },
  { id: 'shrine', glyph: '社', icon: 'torii', vi: 'Đền', ja: '神社', group: 'faith' },
  { id: 'castle', glyph: '城', icon: 'castle', vi: 'Lâu đài, di tích', ja: '城・史跡', group: 'culture' },
  { id: 'museum', glyph: '館', icon: 'museum', vi: 'Bảo tàng, triển lãm', ja: '博物館・美術館', group: 'culture' },
  { id: 'town', glyph: '街', icon: 'town', vi: 'Phố, khu tham quan', ja: '街並み', group: 'culture' },
  { id: 'nature', glyph: '山', icon: 'mountain', vi: 'Thiên nhiên', ja: '自然', group: 'nature' },
  { id: 'garden', glyph: '園', icon: 'tree', vi: 'Vườn, công viên', ja: '庭園・公園', group: 'nature' },
  { id: 'onsen', glyph: '湯', icon: 'onsen', vi: 'Onsen', ja: '温泉', group: 'nature' },
  { id: 'food', glyph: '食', icon: 'food', vi: 'Ăn uống', ja: 'グルメ', group: 'other' },
  { id: 'shopping', glyph: '買', icon: 'bag', vi: 'Mua sắm', ja: '買い物', group: 'other' },
  { id: 'fun', glyph: '遊', icon: 'star', vi: 'Giải trí, lễ hội', ja: 'レジャー・祭り', group: 'other' },
  { id: 'stay', glyph: '宿', icon: 'bed', vi: 'Chỗ ở', ja: '宿泊', group: 'other' },
  { id: 'station', glyph: '駅', icon: 'train', vi: 'Ga, giao thông', ja: '駅・交通', group: 'other' },
  { id: 'other', glyph: '他', icon: 'pin', vi: 'Khác', ja: 'その他', group: 'other' },
];

const CAT_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
export function category(id) {
  return CAT_BY_ID.get(id) || CAT_BY_ID.get('other');
}
export const isFaith = (catId) => catId === 'temple' || catId === 'shrine';

/** Loại dấu và thẻ, cùng nằm trong album Goshuin. */
export const KINDS = [
  { id: 'goshuin', name: 'Goshuin', ja: '御朱印', glyph: '印' },
  { id: 'gojoin', name: 'Gojōin (dấu lâu đài)', ja: '御城印', glyph: '城' },
  { id: 'castle100', name: 'Dấu 100 lâu đài nổi tiếng', ja: '日本100名城スタンプ', glyph: '百' },
  { id: 'tetsuin', name: 'Tetsuin (dấu đường sắt)', ja: '鉄印', glyph: '鉄' },
  { id: 'eki', name: 'Dấu nhà ga', ja: '駅スタンプ', glyph: '駅' },
  { id: 'michinoeki', name: 'Dấu michi-no-eki', ja: '道の駅スタンプ', glyph: '道' },
  { id: 'manhole', name: 'Manhole card', ja: 'マンホールカード', glyph: '蓋' },
  { id: 'dam', name: 'Dam card', ja: 'ダムカード', glyph: '堰' },
];

export const WRITTEN = [
  { id: 'direct', vi: 'Viết trực tiếp', ja: '直書き' },
  { id: 'kakioki', vi: 'Giấy rời', ja: '書き置き' },
];

export const LIMITED_TYPES = [
  { id: 'season', vi: 'Theo mùa', ja: '季節限定' },
  { id: 'monthly', vi: 'Theo tháng', ja: '月替わり' },
  { id: 'festival', vi: 'Lễ hội', ja: '祭事限定' },
  { id: 'newyear', vi: 'Năm mới', ja: '正月限定' },
  { id: 'kirie', vi: 'Kirie (cắt giấy)', ja: '切り絵' },
  { id: 'memorial', vi: 'Kỷ niệm', ja: '記念' },
  { id: 'other', vi: 'Khác', ja: 'その他' },
];

export const FORTUNES = [
  { id: 'daikichi', ja: '大吉', vi: 'Đại cát', rank: 7 },
  { id: 'kichi', ja: '吉', vi: 'Cát', rank: 6 },
  { id: 'chukichi', ja: '中吉', vi: 'Trung cát', rank: 5 },
  { id: 'shokichi', ja: '小吉', vi: 'Tiểu cát', rank: 4 },
  { id: 'suekichi', ja: '末吉', vi: 'Mạt cát', rank: 3 },
  { id: 'kyo', ja: '凶', vi: 'Hung', rank: 2 },
  { id: 'daikyo', ja: '大凶', vi: 'Đại hung', rank: 1 },
  { id: 'other', ja: 'その他', vi: 'Khác', rank: 0 },
];

export const CHARM_TYPES = [
  { id: 'kotsu', ja: '交通安全', vi: 'An toàn giao thông' },
  { id: 'gakugyo', ja: '学業成就', vi: 'Học hành' },
  { id: 'enmusubi', ja: '縁結び', vi: 'Tình duyên' },
  { id: 'kenko', ja: '健康', vi: 'Sức khoẻ' },
  { id: 'yakuyoke', ja: '厄除け', vi: 'Trừ xui' },
  { id: 'shobai', ja: '商売繁盛', vi: 'Làm ăn' },
  { id: 'anzan', ja: '安産', vi: 'Sinh nở' },
  { id: 'kaiun', ja: '開運', vi: 'Khai vận' },
  { id: 'other', ja: 'その他', vi: 'Khác' },
];

export const EXPENSE_TYPES = [
  { id: 'transport', vi: 'Đi lại' },
  { id: 'stay', vi: 'Chỗ ở' },
  { id: 'food', vi: 'Ăn uống' },
  { id: 'ticket', vi: 'Vé tham quan' },
  { id: 'souvenir', vi: 'Quà, mua sắm' },
  { id: 'other', vi: 'Khác' },
];

export const TRAVEL_MODES = [
  { id: 'walk', vi: 'Đi bộ', kmh: 4.5, gmaps: 'walking' },
  { id: 'bike', vi: 'Xe đạp', kmh: 13, gmaps: 'bicycling' },
  { id: 'transit', vi: 'Tàu, xe buýt', kmh: 22, overheadMin: 8, gmaps: 'transit' },
  { id: 'car', vi: 'Ô tô', kmh: 32, overheadMin: 4, gmaps: 'driving' },
];

export const AI_DEFAULTS = {
  baseUrl: 'https://api.deepinfra.com/v1/openai',
  textModel: 'Qwen/Qwen4-35B-A3B',
  visionModel: 'Qwen/Qwen4-35B-A3B',
  speechModel: 'openai/whisper-large-v3-turbo',
};

export const byId = (list, id) => list.find((x) => x.id === id) || null;
