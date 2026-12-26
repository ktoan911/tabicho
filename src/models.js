// Hằng số và danh mục dùng chung trong toàn bộ app.

export const APP = { name: 'Tabichō', ja: '旅帳', tagline: 'Sổ tay du lịch Nhật Bản' };

/**
 * Loại địa điểm. `glyph` là một chữ kanji hiển thị trong huy hiệu tròn (giống ký hiệu tuyến tàu),
 * `group` quyết định màu viền: chỉ 3 nhóm màu + trung tính để người mù màu vẫn phân biệt được,
 * còn chữ kanji mới là thứ nhận diện chính.
 */
export const CATEGORIES = [
  { id: 'temple', glyph: '寺', vi: 'Chùa', ja: '寺院', group: 'faith' },
  { id: 'shrine', glyph: '社', vi: 'Đền', ja: '神社', group: 'faith' },
  { id: 'castle', glyph: '城', vi: 'Lâu đài, di tích', ja: '城・史跡', group: 'culture' },
  { id: 'museum', glyph: '館', vi: 'Bảo tàng, triển lãm', ja: '博物館・美術館', group: 'culture' },
  { id: 'town', glyph: '街', vi: 'Phố, khu tham quan', ja: '街並み', group: 'culture' },
  { id: 'nature', glyph: '山', vi: 'Thiên nhiên', ja: '自然', group: 'nature' },
  { id: 'garden', glyph: '園', vi: 'Vườn, công viên', ja: '庭園・公園', group: 'nature' },
  { id: 'onsen', glyph: '湯', vi: 'Onsen', ja: '温泉', group: 'nature' },
  { id: 'food', glyph: '食', vi: 'Ăn uống', ja: 'グルメ', group: 'other' },
  { id: 'shopping', glyph: '買', vi: 'Mua sắm', ja: '買い物', group: 'other' },
  { id: 'fun', glyph: '遊', vi: 'Giải trí, lễ hội', ja: 'レジャー・祭り', group: 'other' },
  { id: 'stay', glyph: '宿', vi: 'Chỗ ở', ja: '宿泊', group: 'other' },
  { id: 'station', glyph: '駅', vi: 'Ga, giao thông', ja: '駅・交通', group: 'other' },
  { id: 'other', glyph: '他', vi: 'Khác', ja: 'その他', group: 'other' },
];

export const GROUPS = [
  { id: 'faith', vi: 'Chùa và đền' },
  { id: 'culture', vi: 'Văn hoá, lịch sử' },
  { id: 'nature', vi: 'Thiên nhiên' },
  { id: 'other', vi: 'Khác' },
];

const CAT_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
export function category(id) {
  return CAT_BY_ID.get(id) || CAT_BY_ID.get('other');
}
export const isFaith = (catId) => catId === 'temple' || catId === 'shrine';

/** Loại vật sưu tầm. Goshuin nằm trong mục Chùa đền; các loại khác nằm trong "Sưu tập khác". */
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

export const REMINDER_KINDS = [
  { id: 'limited', vi: 'Goshuin giới hạn' },
  { id: 'festival', vi: 'Lễ hội' },
  { id: 'ennichi', vi: 'Ngày lễ hằng tháng (縁日)' },
  { id: 'season', vi: 'Mùa đẹp (hoa, lá đỏ…)' },
  { id: 'booking', vi: 'Đặt vé, đặt phòng' },
  { id: 'other', vi: 'Khác' },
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
  textModel: 'deepseek-ai/DeepSeek-V4-Flash-0731',
  visionModel: 'Qwen/Qwen3-VL-235B-A22B-Instruct',
  speechModel: 'openai/whisper-large-v3-turbo',
};

export const byId = (list, id) => list.find((x) => x.id === id) || null;
