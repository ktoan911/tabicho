// Sổ goshuincho và vật sưu tầm.

/** Một goshuin chiếm 1 trang, bản hai trang liền (見開き) chiếm 2. */
export const pagesOf = (item) => (item.spread ? 2 : 1);

/**
 * Tình trạng một cuốn sổ.
 * @returns {{used:number, total:number, remaining:number, pct:number, items:object[], pages:Map<number, object>, unplaced:object[]}}
 */
export function bookUsage(book, items) {
  const mine = items.filter((it) => it.bookId === book.id)
    .sort((a, b) => (a.page || 1e9) - (b.page || 1e9) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const total = Math.max(0, Number(book.totalPages) || 0);
  const used = mine.reduce((n, it) => n + pagesOf(it), 0);
  const pages = new Map();
  const unplaced = [];
  for (const it of mine) {
    const p = Number(it.page);
    if (Number.isInteger(p) && p >= 1) {
      pages.set(p, it);
      if (it.spread) pages.set(p + 1, it);
    } else unplaced.push(it);
  }
  return {
    used,
    total,
    remaining: total ? Math.max(0, total - used) : 0,
    pct: total ? Math.min(100, Math.round((used / total) * 100)) : 0,
    items: mine,
    pages,
    unplaced,
  };
}

/** Trang trống đầu tiên của cuốn sổ (để gợi ý khi thêm goshuin mới). */
export function nextFreePage(book, items, spread = false) {
  const { pages, total } = bookUsage(book, items);
  const limit = total || 200;
  for (let p = 1; p <= limit; p++) {
    if (!pages.has(p) && (!spread || (!pages.has(p + 1) && p + 1 <= limit))) return p;
  }
  return null;
}

/** Trang đã có goshuin khác chiếm chưa? Trả về vật đang chiếm hoặc null. */
export function pageConflict(book, items, page, spread, selfId) {
  const { pages } = bookUsage(book, items.filter((it) => it.id !== selfId));
  return pages.get(page) || (spread ? pages.get(page + 1) : null) || null;
}
