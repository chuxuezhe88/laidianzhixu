import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['ensureRecordMeta', 'emptyData']);

test('ensureRecordMeta 为缺失 id 的历史记录补 id', () => {
  const r = { name: 'DeepSeek', vendor: '深度求索' };
  assert.equal(A.ensureRecordMeta('aimodel', r), true);
  assert.equal(typeof r.id, 'string');
  assert.ok(r.id.length > 0);
  assert.equal(r.name, 'DeepSeek');
});

test('已有 id 不被覆盖', () => {
  const r = { id: 'keep-me', name: 'Kimi' };
  A.ensureRecordMeta('aimodel', r);
  assert.equal(r.id, 'keep-me');
});
