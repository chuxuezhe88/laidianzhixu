// test/time.test.mjs —— 日期口径（P2-B）
//
// 为什么测它：全站的「逾期 / 今天 / 本周」都从这几个函数派生，而它们踩过跨月、跨年、闰年、调休的坑。
//   周起始日由 data.settings.weekStartDay 决定（默认 'mon'），所以断言要从配置推，不能写死星期一。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const T = loadApp(['ymd', 'addDays', 'parseDay', 'weekStartOf', 'weekKey', 'isStatutoryWorkday', 'data']);
const { ymd, addDays, parseDay, weekStartOf, weekKey, isStatutoryWorkday, data } = T;

test('ymd：补零', () => {
  assert.equal(ymd(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(ymd(new Date(2026, 11, 31)), '2026-12-31');
});

test('addDays：跨月 / 跨年 / 闰年', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28', '2026 不是闰年');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29', '2024 是闰年');
  assert.equal(addDays('2026-11-21', 0), '2026-11-21');
});

test('weekStartOf：返回同一周内、且不晚于该日的起点（起点星期跟着 settings 走）', () => {
  const startDay = data.settings.weekStartDay === 'sun' ? 0 : 1;
  for (const d of ['2026-11-16', '2026-11-21', '2026-11-22', '2027-01-01', '2026-03-01']) {
    const ws = weekStartOf(d);
    const gap = Math.round((parseDay(d) - parseDay(ws)) / 86400000);
    assert.ok(gap >= 0 && gap <= 6, d + ' 的周起点 ' + ws + ' 不在同一周（gap=' + gap + '）');
    assert.equal(parseDay(ws).getDay(), startDay, d + ' 的周起点星期不对（' + ws + '）');
  }
});

test('weekStartOf：同周不同日 → 同一起点；跨周 → 不同', () => {
  assert.equal(weekStartOf('2026-11-16'), weekStartOf('2026-11-22'), '周一到周日必须同一起点');
  assert.notEqual(weekStartOf('2026-11-16'), weekStartOf('2026-11-23'));
});

test('weekKey：同周相同、下周不同（日历按它分组）', () => {
  assert.equal(weekKey('2026-11-16'), weekKey('2026-11-22'));
  assert.notEqual(weekKey('2026-11-16'), weekKey('2026-11-23'));
});

test('isStatutoryWorkday：调休上班优先 → 法定节假日 → 其余周一至周五', () => {
  assert.equal(isStatutoryWorkday('2026-01-01'), false, '元旦是法定节假日');
  assert.equal(isStatutoryWorkday('2026-01-04'), true, '调休上班日（周日）必须算工作日');
  assert.equal(isStatutoryWorkday('2026-11-21'), false, '普通周六');
  assert.equal(isStatutoryWorkday('2026-11-18'), true, '普通周三');
});
