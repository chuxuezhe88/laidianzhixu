import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'taskOpenActionCount', 'actTodayFilter', 'isGone', 'isClosed', 'isPaused', 'findById']);
const t = A.emptyData();
t.dev.tasks = [{ id: 't1', title: '父任务', status: '已完成', deletedAt: '' }];
t.dev.actions = [
  { id: 'a1', name: '待办', status: '待办', taskId: 't1', deletedAt: '' },
  { id: 'a2', name: '推进中', status: '推进中', taskId: 't1', deletedAt: '' },
  { id: 'a3', name: '暂停', status: '暂停', taskId: 't1', deletedAt: '' },
  { id: 'a4', name: '完成', status: '已完成', taskId: 't1', deletedAt: '' },
  { id: 'a5', name: '放弃', status: '放弃', taskId: 't1', deletedAt: '' },
  { id: 'a6', name: '墓碑', status: '待办', taskId: 't1', deletedAt: 'x' }
];
A.data.dev.tasks = t.dev.tasks;
A.data.dev.actions = t.dev.actions;

test('任务完成守卫统计未关闭行动（暂停也算未完成）', () => {
  assert.equal(A.taskOpenActionCount('t1'), 3);
});

test('父任务完成不隐藏子行动（A）', () => {
  assert.equal(A.actTodayFilter(A.data.dev.actions[0]), true);
  assert.equal(A.actTodayFilter(A.data.dev.actions[2]), false); // 暂停
  assert.equal(A.actTodayFilter(A.data.dev.actions[3]), false); // 完成
  assert.equal(A.actTodayFilter(A.data.dev.actions[4]), false); // 放弃
});
