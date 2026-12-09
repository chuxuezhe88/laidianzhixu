import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'emptyData', 'reviewStaleParentTasks', 'isGone', 'isAbandoned', 'isClosed', 'liveRows']);

function fixture() {
  const d = A.emptyData();
  d.dev.tasks = [
    { id: 't1', title: '进行中无行动', status: '进行中', deletedAt: '' },
    { id: 't2', title: '进行中子行动全结束', status: '进行中', deletedAt: '' },
    { id: 't3', title: '进行中还有开放行动', status: '进行中', deletedAt: '' },
    { id: 't4', title: '任务已完成', status: '已完成', deletedAt: '' },
    { id: 't5', title: '任务已放弃', status: '放弃', deletedAt: '' },
    { id: 't6', title: '推进中无行动', status: '推进中', deletedAt: '' }
  ];
  d.dev.actions = [
    { id: 'a1', name: '完成', status: '已完成', taskId: 't2', deletedAt: '' },
    { id: 'a2', name: '放弃', status: '放弃', taskId: 't2', deletedAt: '' },
    { id: 'a3', name: '暂停', status: '暂停', taskId: 't3', deletedAt: '' },
    { id: 'a4', name: '待办', status: '待办', taskId: 't3', deletedAt: '' }
  ];
  A.data.dev.tasks = d.dev.tasks;
  A.data.dev.actions = d.dev.actions;
  return d;
}

test('复盘只提醒进行中且没有未完成行动的任务', () => {
  fixture();
  const ids = A.reviewStaleParentTasks(A.data).map((x) => x.task.id).sort();
  assert.equal(ids.join(','), 't1,t2,t6');
});

test('暂停/待办等未关闭行动会阻止提醒', () => {
  fixture();
  const ids = A.reviewStaleParentTasks(A.data).map((x) => x.task.id);
  assert.equal(ids.includes('t3'), false);
});
