import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['trashEntries', 'trashRestoreRec', 'trashPurgeRec', 'emptyData']);
const TODAY = '2026-12-07';

function fixture() {
  const d = A.emptyData();
  d.content.notes = [
    { id: 'live', title: '还活着', kind: '未分类', deletedAt: '' },
    { id: 'dead1', title: '删掉的笔记', kind: '收集箱', deletedAt: 1765000000000 },
    { id: 'dead2', title: '第二条', kind: '未分类', deletedAt: 1765000100000 }
  ];
  d.dev.tasks = [{ id: 'task1', title: '删掉的任务', status: '待开始', deletedAt: 1765000200000 }];
  return d;
}

test('回收站枚举：只收墓碑，不含存活记录', () => {
  const rows = A.trashEntries(fixture());
  assert.equal(rows.length, 3);
  assert.equal(rows.some((x) => x.rec.id === 'live'), false);
  assert.equal(rows.some((x) => x.ds === 'note' && x.rec.id === 'dead1'), true);
  assert.equal(rows.some((x) => x.ds === 'task' && x.rec.id === 'task1'), true);
  assert.equal(rows[0].rec.id, 'task1');
});

test('恢复：清空 deletedAt，id 与字段保留', () => {
  const d = fixture();
  const rec = d.content.notes.find((x) => x.id === 'dead1');
  assert.equal(A.trashRestoreRec(d, 'note', 'dead1'), true);
  assert.equal(rec.deletedAt, '');
  assert.equal(rec.id, 'dead1');
  assert.equal(rec.title, '删掉的笔记');
  assert.equal(A.trashRestoreRec(d, 'note', 'live'), false);
});

test('彻底删除：只移除目标墓碑，存活记录不动', () => {
  const d = fixture();
  assert.equal(A.trashPurgeRec(d, 'note', 'dead1'), true);
  assert.equal(d.content.notes.some((x) => x.id === 'dead1'), false);
  assert.equal(d.content.notes.some((x) => x.id === 'live'), true);
  assert.equal(d.content.notes.some((x) => x.id === 'dead2'), true);
  assert.equal(A.trashPurgeRec(d, 'note', 'dead1'), false);
});

test('删除记录后关闭旧详情/弹窗，避免看起来没反应', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('src/app/59-closeDetail.js', 'utf8');
  assert.match(src, /ui\.modal&&ui\.modal\.id===id/);
  assert.match(src, /ui\.detail&&ui\.detail\.id===id/);
});

test('回收站入口在外观设置导航中', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('src/app/46-SET_TABS.js', 'utf8');
  assert.match(src, /key:'trash',label:'回收站'/);
  assert.match(src, /on==='trash'\)h\+=setTrashHTML\(\)/);
});
