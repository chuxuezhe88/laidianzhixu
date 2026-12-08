import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['dateFieldText', 'cardFieldText', 'cardMeta', 'addDays', 'todayStr']);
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

test('完成/已放弃卡片不显示开始与截止倒计时', () => {
  const done = { id: 'a1', status: '已完成', startDate: add(-1), dueDate: add(5), completedAt: t };
  assert.equal(A.cardFieldText('action', { key: 'startDate', type: 'date' }, done), '');
  assert.equal(A.cardFieldText('action', { key: 'dueDate', type: 'date' }, done), '');
  assert.equal(A.cardFieldText('action', { key: 'completedAt', type: 'date' }, done), t);
  assert.equal(A.cardMeta('action', done).indexOf('天后'), -1);
  const abandoned = { id: 'a2', status: '放弃', startDate: add(-1), dueDate: add(5) };
  assert.equal(A.cardFieldText('action', { key: 'dueDate', type: 'date' }, abandoned), '');
});

test('未完成卡片仍显示开始/截止倒计时', () => {
  const live = { id: 'a3', status: '待办', startDate: add(-1), dueDate: add(5) };
  assert.equal(A.cardFieldText('action', { key: 'startDate', type: 'date' }, live), '已开始 1 天');
  assert.equal(A.cardFieldText('action', { key: 'dueDate', type: 'date' }, live), '5 天后');
});
