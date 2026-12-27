// Tiền bạc: gom các khoản đã chi và so với ngân sách.

import { yearOf, monthOf } from './dates.js';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Mọi khoản đã chi dưới dạng danh sách phẳng, để tính ngân sách tháng/năm.
 * Nguồn: khoản chi của chuyến đi, chi tại điểm tham quan, goshuin và vật sưu tầm, omamori, món ăn, vé tàu.
 * @returns {Array<{date: string, amount: number, group: string}>}
 */
export function spendEntries(db) {
  const out = [];
  const push = (date, amount, group) => {
    if (date && num(amount)) out.push({ date, amount: num(amount), group });
  };
  for (const e of db.expenses || []) push(e.date, e.amount, e.type || 'other');
  for (const v of db.visits || []) push(v.date, v.cost, 'ticket');
  for (const it of db.items || []) push(it.date, it.fee, 'goshuin');
  for (const c of db.charms || []) push(c.date, c.price, 'goshuin');
  for (const f of db.foods || []) if (!f.wish) push(f.date, f.price, 'food');
  for (const r of db.rides || []) push(r.date, r.fare, 'transport');
  return out;
}

export const SPEND_GROUPS = [
  { id: 'transport', vi: 'Đi lại' },
  { id: 'stay', vi: 'Chỗ ở' },
  { id: 'food', vi: 'Ăn uống' },
  { id: 'ticket', vi: 'Vé tham quan' },
  { id: 'souvenir', vi: 'Quà, mua sắm' },
  { id: 'goshuin', vi: 'Goshuin và sưu tập' },
  { id: 'other', vi: 'Khác' },
];

export function spendByGroup(db, { year = null, month = null } = {}) {
  const rows = SPEND_GROUPS.map((g) => ({ ...g, value: 0 }));
  for (const e of spendEntries(db)) {
    if (year != null && yearOf(e.date) !== year) continue;
    if (month != null && monthOf(e.date) !== month) continue;
    (rows.find((r) => r.id === e.group) || rows[rows.length - 1]).value += e.amount;
  }
  return rows;
}

/**
 * Trạng thái ngân sách.
 * @returns {{budget: number, spent: number, left: number, pct: number, level: 'none'|'ok'|'warn'|'over'}}
 */
export function budgetState(spent, budget) {
  const b = num(budget);
  const s = Math.max(0, Number(spent) || 0);
  if (!b) return { budget: 0, spent: s, left: 0, pct: 0, level: 'none' };
  const pct = Math.round((s / b) * 100);
  return { budget: b, spent: s, left: b - s, pct, level: s > b ? 'over' : pct >= 80 ? 'warn' : 'ok' };
}

