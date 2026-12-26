// Tiền bạc: ngân sách, chia tiền, chi tiêu theo tháng, so sánh vé ngày và phương án di chuyển.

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
  { id: 'goshuin', vi: 'Goshuin, omamori, sưu tập' },
  { id: 'other', vi: 'Khác' },
];

/** Tổng chi 12 tháng của một năm. @returns {number[]} 12 phần tử */
export function spendByMonth(db, year) {
  const months = new Array(12).fill(0);
  for (const e of spendEntries(db)) if (yearOf(e.date) === year) months[monthOf(e.date) - 1] += e.amount;
  return months;
}

export function spendByGroup(db, { year = null, month = null } = {}) {
  const rows = SPEND_GROUPS.map((g) => ({ ...g, value: 0 }));
  for (const e of spendEntries(db)) {
    if (year != null && yearOf(e.date) !== year) continue;
    if (month != null && monthOf(e.date) !== month) continue;
    (rows.find((r) => r.id === e.group) || rows[rows.length - 1]).value += e.amount;
  }
  return rows;
}

/** Tháng tiêu nhiều nhất của một năm. */
export function topMonth(db, year) {
  const months = spendByMonth(db, year);
  const max = Math.max(...months);
  return max > 0 ? { month: months.indexOf(max) + 1, amount: max } : null;
}

/** Chi trung bình cho mỗi ngày có đi chơi (ngày có ít nhất một lượt ghé). */
export function avgPerOutingDay(db, year = null) {
  const days = new Set();
  for (const v of db.visits || []) if (v.date && (year == null || yearOf(v.date) === year)) days.add(v.date);
  let total = 0;
  for (const e of spendEntries(db)) if (year == null || yearOf(e.date) === year) total += e.amount;
  return { days: days.size, total, avg: days.size ? Math.round(total / days.size) : 0 };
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

/**
 * Chia tiền trong nhóm.
 * Mỗi khoản: {amount, paidBy, split?: string[]}; split rỗng = chia đều cho cả nhóm.
 * Khoản không ghi người trả được coi là do người đầu tiên trong nhóm (bạn) trả.
 * @returns {{members: string[], paid: object, share: object, balance: object, transfers: Array<{from, to, amount}>, total: number}}
 */
export function settle(expenses, members) {
  const names = [...new Set((members || []).map((m) => String(m).trim()).filter(Boolean))];
  const zero = () => Object.fromEntries(names.map((n) => [n, 0]));
  const paid = zero();
  const share = zero();
  let total = 0;
  if (names.length < 2) return { members: names, paid, share, balance: zero(), transfers: [], total: 0 };

  for (const e of expenses || []) {
    const amount = Math.round(num(e.amount));
    if (!amount) continue;
    const payer = names.includes(e.paidBy) ? e.paidBy : names[0];
    const among = (e.split || []).filter((n) => names.includes(n));
    const group = among.length ? among : names;
    paid[payer] += amount;
    total += amount;
    // Chia phần nguyên; số yên lẻ dồn cho những người đầu danh sách để tổng không lệch.
    const base = Math.floor(amount / group.length);
    let rest = amount - base * group.length;
    for (const n of group) {
      share[n] += base + (rest > 0 ? 1 : 0);
      if (rest > 0) rest--;
    }
  }

  const balance = zero();
  for (const n of names) balance[n] = paid[n] - share[n];
  const debtors = names.filter((n) => balance[n] < 0).map((n) => ({ n, v: -balance[n] })).sort((a, b) => b.v - a.v);
  const creditors = names.filter((n) => balance[n] > 0).map((n) => ({ n, v: balance[n] })).sort((a, b) => b.v - a.v);
  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].v, creditors[j].v);
    if (amount > 0) transfers.push({ from: debtors[i].n, to: creditors[j].n, amount });
    debtors[i].v -= amount;
    creditors[j].v -= amount;
    if (!debtors[i].v) i++;
    if (!creditors[j].v) j++;
  }
  return { members: names, paid, share, balance, transfers, total };
}

/**
 * Vé ngày có lợi không?
 * @param {number} passPrice giá vé ngày
 * @param {number[]} fares giá vé lẻ của từng chặng định đi
 */
export function passBreakEven(passPrice, fares) {
  const price = num(passPrice);
  const list = (fares || []).map(num).filter(Boolean);
  const sum = list.reduce((a, b) => a + b, 0);
  const avg = list.length ? sum / list.length : 0;
  const saving = sum - price;
  const moreRides = saving >= 0 || !avg ? 0 : Math.ceil(-saving / avg);
  return { price, sum, rides: list.length, saving, worthIt: price > 0 && saving > 0, moreRides };
}

/**
 * So sánh các phương án di chuyển.
 * @param {Array<{name: string, cost: number, minutes: number}>} options
 * @returns {Array<object>} thêm cờ cheapest/fastest và chi phí cho mỗi giờ tiết kiệm được so với phương án rẻ nhất
 */
export function compareOptions(options) {
  const list = (options || []).filter((o) => o && o.name).map((o) => ({ ...o, cost: num(o.cost), minutes: num(o.minutes) }));
  if (!list.length) return [];
  const minCost = Math.min(...list.map((o) => o.cost));
  const timed = list.filter((o) => o.minutes > 0);
  const minTime = timed.length ? Math.min(...timed.map((o) => o.minutes)) : 0;
  const cheapest = list.find((o) => o.cost === minCost);
  return list.map((o) => {
    const savedMin = cheapest.minutes > 0 && o.minutes > 0 ? cheapest.minutes - o.minutes : 0;
    const extra = o.cost - cheapest.cost;
    return {
      ...o,
      cheapest: o.cost === minCost,
      fastest: o.minutes > 0 && o.minutes === minTime,
      extra,
      savedMin,
      yenPerHourSaved: savedMin > 0 && extra > 0 ? Math.round(extra / (savedMin / 60)) : null,
    };
  });
}
