import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'reminderCandidates', 'reminderSummary', 'reminderReady', 'addDays', 'todayStr', 'isGone', 'isAbandoned', 'findById']);
const t = A.todayStr();
const add = (n) => A.addDays(t, n);

function fixture() {
  const d = A.emptyData();
  d.dev.tasks = [
    { id: 't1', title: '父任务', status: '进行中', deletedAt: '' },
    { id: 't2', title: '已完成父任务', status: '已完成', deletedAt: '' },
    { id: 't3', title: '放弃父任务', status: '放弃', deletedAt: '' }
  ];
  d.dev.actions = [
    { id: 'a1', name: '今天到期', status: '待办', dueDate: t, taskId: 't1', deletedAt: '' },
    { id: 'a2', name: '已逾期', status: '推进中', dueDate: add(-2), taskId: 't1', deletedAt: '' },
    { id: 'a3', name: '未来', status: '待办', dueDate: add(1), taskId: 't1', deletedAt: '' },
    { id: 'a4', name: '暂停', status: '暂停', dueDate: t, taskId: 't1', deletedAt: '' },
    { id: 'a5', name: '已完成', status: '已完成', dueDate: t, taskId: 't1', deletedAt: '' },
    { id: 'a6', name: '放弃', status: '放弃', dueDate: t, taskId: 't1', deletedAt: '' },
    { id: 'a7', name: '墓碑', status: '待办', dueDate: t, taskId: 't1', deletedAt: 'x' },
    { id: 'a8', name: '无截止', status: '待办', dueDate: '', taskId: 't1', deletedAt: '' },
    { id: 'a9', name: '父任务已完成', status: '待办', dueDate: t, taskId: 't2', deletedAt: '' },
    { id: 'a10', name: '父任务已放弃', status: '待办', dueDate: t, taskId: 't3', deletedAt: '' }
  ];
  A.data.dev.tasks = d.dev.tasks;
  A.data.dev.actions = d.dev.actions;
  return d;
}

test('提醒候选只包含未完成/未放弃/有截止日/父任务开放的行动', () => {
  fixture();
  const rows = A.reminderCandidates(A.data, t);
  assert.equal(rows.map((x) => x.id).join(','), 'a2,a1');
  const sum = A.reminderSummary(A.data, t);
  assert.equal(sum.total, 2);
  assert.equal(sum.overdue, 1);
  assert.equal(sum.dueToday, 1);
});

test('09:00 前不进入提醒窗口，09:00 起进入', () => {
  assert.equal(A.reminderReady(new Date(t + 'T08:59:00')), false);
  assert.equal(A.reminderReady(new Date(t + 'T09:00:00')), true);
});

test('暂停/完成/放弃/墓碑/无截止日都不提醒', () => {
  fixture();
  const ids = A.reminderCandidates(A.data, t).map((x) => x.id);
  for (const id of ['a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10']) {
    assert.equal(ids.includes(id), false, id);
  }
});
