import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['mergeDayCloseSummary', 'dayCloseText']);

test('今日收尾重复点击只更新同一行，不重复追加', () => {
  const txt = A.dayCloseText({ doneToday: 2, openNow: 1, inbox: 0 });
  const first = A.mergeDayCloseSummary('', txt);
  const second = A.mergeDayCloseSummary(first, A.dayCloseText({ doneToday: 3, openNow: 0, inbox: 0 }));
  assert.equal((second.match(/今日收尾：/g) || []).length, 1);
  assert.equal(second.indexOf('完成 3 项') >= 0, true);
});

test('已有重复行会被收敛为一条，手写内容保留', () => {
  const txt = A.dayCloseText({ doneToday: 2, openNow: 1, inbox: 0 });
  const s = '手写复盘\n' + txt + '\n' + txt + '\n补充';
  const out = A.mergeDayCloseSummary(s, txt);
  assert.equal((out.match(/今日收尾：/g) || []).length, 1);
  assert.equal(out.indexOf('手写复盘') >= 0, true);
  assert.equal(out.indexOf('补充') >= 0, true);
});
