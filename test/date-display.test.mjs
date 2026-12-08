import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['dateFieldText', 'todayStr', 'addDays']);
const t = A.todayStr();
const add = (n) => A.addDays(t, n);

test('开始日使用开始语义，不再显示逾期', () => {
  assert.equal(A.dateFieldText('startDate', add(-1)), '已开始 1 天');
  assert.equal(A.dateFieldText('startDate', t), '今天开始');
  assert.equal(A.dateFieldText('startDate', add(2)), '2 天后开始');
});

test('截止日仍使用逾期/剩余语义', () => {
  assert.equal(A.dateFieldText('dueDate', add(-1)), '逾期 1 天');
  assert.equal(A.dateFieldText('due', t), '今天');
  assert.equal(A.dateFieldText('targetDate', add(5)), '5 天后');
});

test('完成/创建等事实日期不显示倒计时', () => {
  assert.equal(A.dateFieldText('completedAt', t), t);
  assert.equal(A.dateFieldText('createdAt', '2026-12-01'), '2026-12-01');
});
