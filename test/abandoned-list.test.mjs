import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['data', 'ui', 'PAGES', 'rowsOf', 'emptyData']);
const d = A.emptyData();
d.level.items = [
  { id: 'live', name: '活关卡', status: 'doing', deletedAt: '' },
  { id: 'drop', name: '放弃关卡', status: '放弃', deletedAt: '' }
];
A.data.level.items = d.level.items;
A.ui.page = 'level';
A.ui.tab.level = 'lvl_tbl';
A.ui.search = '';
A.ui.filter = {};
A.ui.vfilter = {};
const view = A.PAGES.find((p) => p.id === 'level').views.find((v) => v.key === 'lvl_tbl');

test('默认活跃列表隐藏放弃记录', () => {
  assert.deepEqual(A.rowsOf(view).map((x) => x.id), ['live']);
});

test('显式按放弃筛选时能找回放弃记录', () => {
  A.ui.vfilter['level/lvl_tbl'] = { status: '放弃' };
  assert.deepEqual(A.rowsOf(view).map((x) => x.id), ['drop']);
});

test('搜索时能找回放弃记录', () => {
  A.ui.vfilter = {};
  A.ui.search = '放弃关卡';
  assert.deepEqual(A.rowsOf(view).map((x) => x.id), ['drop']);
});
