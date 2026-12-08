import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'levelOpts', 'openActionCount']);

test('下拉选项不包含已删除的关卡', () => {
  const d = A.emptyData();
  d.level.items = [
    { id: 'live-level', name: '活关卡', deletedAt: '' },
    { id: 'dead-level', name: '删关卡', deletedAt: 1 }
  ];
  A.data.level.items = d.level.items;
  const opts = A.levelOpts();
  assert.deepEqual(opts.map((x) => x.value), ['live-level']);
});

test('行动侧栏计数不包含已删除行动和习惯', () => {
  const d = A.emptyData();
  const t = A.todayStr();
  d.dev.actions = [
    { id: 'live-action', name: '活行动', status: '待办', dueDate: t, deletedAt: '' },
    { id: 'dead-action', name: '删行动', status: '待办', dueDate: t, deletedAt: 1 }
  ];
  d.habit.defs = [{ id: 'h1', name: '习惯', deletedAt: '' }];
  A.data.dev.actions = d.dev.actions;
  A.data.habit.defs = d.habit.defs;
  assert.equal(A.openActionCount(), 1);
});
