import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['executionNowItems', 'executionTimeline', 'executionSummary', 'emptyData']);
const TODAY = '2026-12-04';

function fixture() {
  const d = A.emptyData();
  d.dev.tasks = [
    { id: 't1', title: '今天任务', status: '待开始', due: TODAY },
    { id: 't2', title: '已完成任务', status: '已完成', due: TODAY, completedAt: TODAY },
    { id: 't3', title: '未来任务', status: '待开始', due: '2026-12-09' }
  ];
  d.dev.actions = [
    { id: 'a1', name: '今天行动', status: '待办', dueDate: TODAY },
    { id: 'a2', name: '已完成行动', status: '已完成', dueDate: TODAY, completedAt: TODAY }
  ];
  d.habit.defs = [{ id: 'h1', name: '健身', status: '进行中' }];
  d.habit.logs = [];
  d.content.notes = [{ id: 'n1', kind: '收集箱', title: '随便写点', body: '随便写点' }];
  return d;
}

test('execution 数据层函数存在', () => {
  assert.equal(typeof A.executionNowItems, 'function');
  assert.equal(typeof A.executionTimeline, 'function');
  assert.equal(typeof A.executionSummary, 'function');
});

test('现在做：只放今日行动与未打卡习惯，不放任务', () => {
  const rows = A.executionNowItems(fixture(), TODAY);
  assert.equal(rows.length, 2);
  assert.equal(rows.some((x) => x.type === 'action' && x.id === 'a1'), true);
  assert.equal(rows.some((x) => x.type === 'habit' && x.id === 'h1'), true);
  assert.equal(rows.some((x) => x.type === 'task' || x.id === 't1' || x.id === 't2' || x.id === 't3'), false);
  assert.equal(rows.some((x) => x.id === 'a2'), false);
});

test('今日时间线只记行动、打卡与收集箱，不混入任务', () => {
  const tl = A.executionTimeline(fixture(), TODAY);
  assert.equal(tl.length > 0, true);
  assert.equal(tl.some((x) => x.id === 'a2' && x.kind === 'done'), true);
  assert.equal(tl.some((x) => x.id === 'n1' && x.kind === 'inbox'), true);
  assert.equal(tl.some((x) => x.type === 'task' || x.id === 't2'), false);
});

test('日终收尾统计行动/待办行动/收集箱/打卡', () => {
  const s = A.executionSummary(fixture(), TODAY);
  assert.equal(s.doneToday, 1);
  assert.equal(s.actionOpen, 1);
  assert.equal(s.openNow, 2);
  assert.equal(s.inbox, 1);
  assert.equal(s.habitsDone, 0);
  assert.equal(s.habitsTotal, 1);
});
