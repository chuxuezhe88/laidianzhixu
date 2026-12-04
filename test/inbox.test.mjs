import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['inboxNoteFromCapture', 'inboxConversion']);
const TODAY = '2026-12-04';
const P = {
  kind: 'note', inbox: true, title: '想读《深度工作》', body: '想读《深度工作》',
  due: '', priority: '', tags: [], confidence: 0.4, raw: '随便写点'
};

test('inbox 数据层函数存在', () => {
  assert.equal(typeof A.inboxNoteFromCapture, 'function');
  assert.equal(typeof A.inboxConversion, 'function');
});

test('低置信度捕获生成收集箱笔记', () => {
  const note = A.inboxNoteFromCapture(P, 'n1', TODAY);
  assert.equal(note.id, 'n1');
  assert.equal(note.kind, '收集箱');
  assert.equal(note.title, '想读《深度工作》');
  assert.equal(note.body, '想读《深度工作》');
  assert.equal(note.createdAt, TODAY);
});

test('收集箱转任务保留标题/截止/优先级', () => {
  const note = Object.assign(A.inboxNoteFromCapture(P, 'n1', TODAY), { due: '2026-12-05', priority: 'Ⅰ 重要且紧急' });
  const r = A.inboxConversion(note, 'task', 't1', TODAY);
  assert.equal(r.rec.id, 't1');
  assert.equal(r.rec.title, '想读《深度工作》');
  assert.equal(r.rec.status, '待开始');
  assert.equal(r.rec.due, '2026-12-05');
  assert.equal(r.rec.priority, 'Ⅰ 重要且紧急');
  assert.equal(r.target, 'task');
});

test('收集箱转行动写入行动字段', () => {
  const note = A.inboxNoteFromCapture(P, 'n1', TODAY);
  const r = A.inboxConversion(note, 'action', 'a1', TODAY);
  assert.equal(r.rec.name, '想读《深度工作》');
  assert.equal(r.rec.status, '待办');
  assert.equal(r.rec.dueDate, '');
});

test('收集箱转选题保留正文', () => {
  const note = A.inboxNoteFromCapture(P, 'n1', TODAY);
  const r = A.inboxConversion(note, 'idea', 'i1', TODAY);
  assert.equal(r.rec.title, '想读《深度工作》');
  assert.equal(r.rec.stage, '灵感');
  assert.equal(r.rec.note, '想读《深度工作》');
});

test('收集箱转笔记只改类型，不产生新记录', () => {
  const note = A.inboxNoteFromCapture(P, 'n1', TODAY);
  const r = A.inboxConversion(note, 'note', 'n1', TODAY);
  assert.equal(r.rec.id, 'n1');
  assert.equal(r.rec.kind, '未分类');
  assert.equal(r.note, note);
});
