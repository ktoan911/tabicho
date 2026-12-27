// Món ăn: loại món và điểm chung.

export const FOOD_KINDS = [
  { id: 'ramen', vi: 'Ramen', glyph: '麺' },
  { id: 'noodle', vi: 'Udon, soba', glyph: '蕎' },
  { id: 'sushi', vi: 'Sushi, hải sản', glyph: '鮨' },
  { id: 'rice', vi: 'Cơm, donburi', glyph: '丼' },
  { id: 'grill', vi: 'Đồ nướng, chiên', glyph: '焼' },
  { id: 'nabe', vi: 'Lẩu, món hầm', glyph: '鍋' },
  { id: 'street', vi: 'Món đường phố', glyph: '屋' },
  { id: 'sweets', vi: 'Đồ ngọt', glyph: '菓' },
  { id: 'drink', vi: 'Đồ uống', glyph: '茶' },
  { id: 'omiyage', vi: 'Quà đặc sản (お土産)', glyph: '土' },
  { id: 'other', vi: 'Khác', glyph: '他' },
];

export const foodKind = (id) => FOOD_KINDS.find((k) => k.id === id) || FOOD_KINDS[FOOD_KINDS.length - 1];

/** Điểm chung của một món: trung bình các điểm đã chấm (vị, giá, phục vụ). */
export function overall(f) {
  const list = [f.taste, f.value, f.service].map(Number).filter((n) => n > 0);
  return list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : 0;
}

