import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'deleteGuard']);

function fixture() {
  const d = A.emptyData();
  d.ending.items = [{ id: 'e1', name: '结局', status: '进行中', deletedAt: '' }];
  d.level.items = [{ id: 'l1', name: '关卡', endingId: 'e1', status: 'doing', deletedAt: '' }];
  d.dev.tasks = [
    { id: 't1', title: '父任务', levelId: 'l1', status: '进行中', deletedAt: '' },
    { id: 't2', title: '未开始任务', levelId: 'l1', status: '待开始', deletedAt: '' }
  ];
  d.dev.actions = [{ id: 'a1', name: '行动', taskId: 't1', status: '待办', dueDate: '2026-12-08', deletedAt: '' }];
  d.habit.defs = [{ id: 'h1', name: '习惯', levelId: 'l1', status: '进行中', deletedAt: '' }];
  d.habit.logs = [{ id: 'log1', habitId: 'h1', date: '2026-12-08', deletedAt: '' }];
  A.data.ending.items = d.ending.items;
  A.data.level.items = d.level.items;
  A.data.dev.tasks = d.dev.tasks;
  A.data.dev.actions = d.dev.actions;
  A.data.habit.defs = d.habit.defs;
  A.data.habit.logs = d.habit.logs;
  return d;
}

test('有活跃下级的父记录禁止删除', () => {
  fixture();
  assert.equal(A.deleteGuard('ending', 'e1').ok, false);
  assert.equal(A.deleteGuard('level', 'l1').ok, false);
  assert.equal(A.deleteGuard('task', 't1').ok, false);
  assert.equal(A.deleteGuard('habit', 'h1').ok, false);
});

test('有上级且未开始的子记录可删除', () => {
  fixture();
  assert.equal(A.deleteGuard('action', 'a1').ok, true);
  assert.equal(A.deleteGuard('task', 't2').ok, true);
});

test('已开始的子记录或已有打卡的习惯禁止删除', () => {
  fixture();
  A.data.dev.actions[0].status = '进行中';
  assert.equal(A.deleteGuard('action', 'a1').ok, false);
  A.data.dev.tasks[0].status = '进行中';
  A.data.dev.tasks[1].status = '进行中';
  assert.equal(A.deleteGuard('task', 't2').ok, false);
  assert.equal(A.deleteGuard('habit', 'h1').ok, false);
});

test('放弃状态的记录不进入活跃下级统计', () => {
  fixture();
  A.data.dev.actions[0].status = '放弃';
  A.data.dev.tasks[0].status = '待开始';
  assert.equal(A.deleteGuard('task', 't1').ok, true);
});
