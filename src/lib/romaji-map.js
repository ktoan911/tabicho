// Nền bản đồ chữ Latinh: sửa bộ kiểu của OpenFreeMap để mọi nhãn hiện romaji hoặc tên tiếng Anh.
// Dữ liệu nền có sẵn tên theo nhiều ngôn ngữ; nơi nào không có tên chữ Latinh thì bỏ nhãn, không hiện chữ Hán.

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';

const LATIN = ['coalesce', ['get', 'name:ja-Latn'], ['get', 'name:ja_rm'], ['get', 'name:en'], ['get', 'name:latin'], ''];

/** Trả về bản sao của kiểu bản đồ, trong đó nhãn tên nơi chỉ dùng chữ Latinh. */
export function romajiStyle(style) {
  return {
    ...style,
    layers: (style?.layers || []).map((layer) => {
      const text = layer.layout?.['text-field'];
      if (!text || !/name/.test(JSON.stringify(text))) return layer; // số đường, số nhà giữ nguyên
      return { ...layer, layout: { ...layer.layout, 'text-field': LATIN } };
    }),
  };
}
