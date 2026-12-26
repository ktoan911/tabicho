// Ngày tháng phải đúng theo giờ Nhật: chạy riêng tệp này với múi giờ Asia/Tokyo.
// (Lỗi từng gặp: lấy ngày bằng cách cắt chuỗi ISO giờ UTC nên từ 0 giờ tới 9 giờ sáng bị lùi một ngày.)

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'Asia/Tokyo';
const { localDay, ymd, today, diffDays } = await import('../src/lib/dates.js');
const { weekStart } = await import('../src/lib/gamify.js');
const { holidayOn, isOffDay } = await import('../src/lib/holidays.js');

test('múi giờ Nhật: ngày địa phương của một mốc ISO', () => {
  assert.equal(new Date('2026-12-26T16:30:00.000Z').getHours(), 1, 'tệp kiểm thử này phải chạy ở giờ Nhật');
  assert.equal(localDay('2026-12-26T16:30:00.000Z'), '2026-12-27'); // 01:30 sáng 27/12 giờ Nhật
  assert.equal(localDay('2026-12-26T14:59:59.000Z'), '2026-12-26'); // 23:59 tối 26/12 giờ Nhật
  assert.equal(localDay('rác'), '');
  assert.equal(diffDays(localDay(new Date().toISOString()), today()), 0, 'vừa sao lưu xong thì phải là hôm nay, ở mọi giờ trong ngày');
  assert.equal(ymd(new Date(2026, 11, 27, 0, 5)), '2026-12-27');
});

test('múi giờ Nhật: tuần, ngày lễ và ngày nghỉ không lệch ngày', () => {
  assert.equal(weekStart('2026-12-27'), '2026-12-21'); // chủ nhật thuộc tuần bắt đầu thứ hai 21/12
  assert.equal(weekStart('2026-12-28'), '2026-12-28');
  assert.equal(holidayOn('2027-01-01').ja, '元日');
  assert.equal(isOffDay('2026-12-27'), true);
  assert.equal(isOffDay('2026-12-28'), false);
});
