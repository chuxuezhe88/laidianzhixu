import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'levelStats', 'habitLogCount', 'maybeCompleteHabit', 'isGone', 'isAbandoned', 'findById', 'touch', 'liveRows']);
const d = A.emptyData();
d.level.items = [{ id: 'l1', name: '关卡', status: 'doing', deletedAt: '' }];
d.dev.tasks = [
  { id: 't1', title: '完成任务', status: '已完成', levelId: 'l1', deletedAt: '' },
  { id: 't2', title: '未完成任务', status: '进行中', levelId: 'l1', deletedAt: '' }
];
d.habit.defs = [
  { id: 'h1', name: '完成习惯', status: '已完成', levelId: 'l1', targetCount: 3, deletedAt: '' },
  { id: 'h2', name: '进行中习惯', status: '进行中', levelId: 'l1', targetCount: 2, deletedAt: '' }
];
d.habit.logs = [
  { id: 'log1', habitId: 'h2', date: '2026-12-08', deletedAt: '' },
  { id: 'log2', habitId: 'h2', date: '2026-12-09', deletedAt: '' }
];
A.data.level.items = d.level.items;
A.data.dev.tasks = d.dev.tasks;
A.data.habit.defs = d.habit.defs;
A.data.habit.logs = d.habit.logs;

test('关卡进度 = 任务完成 + 习惯完成（状态=已完成）', () => {
  const s = A.levelStats('l1');
  assert.equal(s.tasks, 2);
  assert.equal(s.done, 1);
  assert.equal(s.habits, 2);
  assert.equal(s.habitsDone, 1);
  assert.equal(s.pct, 50); // (1 task + 1 habit) / (2 tasks + 2 habits)
});

test('习惯累计达到截止次数自动标记已完成', () => {
  assert.equal(A.habitLogCount('h2'), 2);
  assert.equal(A.maybeCompleteHabit('h2'), true);
  assert.equal(A.data.habit.defs.find((h) => h.id === 'h2').status, '已完成');
});
