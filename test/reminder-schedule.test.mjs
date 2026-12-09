import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp([
  'data', 'emptyData', 'reminderNextAt', 'reminderShouldFire',
  'reminderPlan', 'reminderCandidates', 'reminderSummary', 'ymd', 'todayStr', 'addDays'
]);

test('下一次提醒：08:59 → 当天 09:00', () => {
  const now = new Date(2026, 11, 9, 8, 59, 0, 0);
  const next = A.reminderNextAt(now);
  assert.equal(A.ymd(next), '2026-12-09');
  assert.equal(next.getHours(), 9);
});

test('下一次提醒：正好 09:00 → 次日 09:00', () => {
  const now = new Date(2026, 11, 9, 9, 0, 0, 0);
  const next = A.reminderNextAt(now);
  assert.equal(A.ymd(next), '2026-12-10');
  assert.equal(next.getHours(), 9);
});

test('下一次提醒：跨月/跨年', () => {
  const month = A.reminderNextAt(new Date(2026, 11, 31, 23, 0, 0, 0));
  assert.equal(A.ymd(month), '2027-01-01');
  const year = A.reminderNextAt(new Date(2026, 11, 31, 23, 0, 0, 0));
  assert.equal(year.getFullYear(), 2027);
});

test('候选/去重决定是否触发', () => {
  const d = A.emptyData();
  const today = A.todayStr();
  d.dev.actions = [{ id: 'a1', name: '到期行动', status: '待办', dueDate: today, deletedAt: '' }];
  A.data.dev.actions = d.dev.actions;

  const at9 = new Date(today + 'T09:01:00');
  const before = new Date(today + 'T08:59:00');
  const state = { lastNotifiedDate: '', dismissedDate: '', lastCount: 0 };
  const plan = A.reminderPlan(A.data, at9, state);
  assert.equal(plan.shouldFire, true);
  assert.equal(plan.summary.total, 1);
  assert.equal(A.reminderShouldFire(plan.summary, state, before), false);
  assert.equal(A.reminderShouldFire(plan.summary, { ...state, lastNotifiedDate: today }, at9), false);
});

test('无候选不触发', () => {
  const d = A.emptyData();
  A.data.dev.actions = d.dev.actions;
  const state = { lastNotifiedDate: '', dismissedDate: '', lastCount: 0 };
  const plan = A.reminderPlan(A.data, new Date(A.todayStr() + 'T09:00:00'), state);
  assert.equal(plan.shouldFire, false);
  assert.equal(plan.summary.total, 0);
});
