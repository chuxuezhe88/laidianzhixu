import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const desk = read('src/app/48-inbox.js');
const page = read('src/app/54-GRAN_OPTS.js');

test('首页执行台有独立布局函数', () => {
  assert.match(desk, /function homeDeskHTML\s*\(/);
});

test('renderPage 在页签/筛选条之前渲染 homeDeskHTML', () => {
  const body = page.match(/function renderPage\s*\(\)\{[\s\S]*?\n\}/);
  assert.ok(body, 'renderPage 缺失');
  const iDesk = body[0].indexOf('homeDeskHTML()');
  const iTabs = body[0].indexOf('vtabsHTML(p)');
  assert.ok(iDesk >= 0, 'renderPage 未调用 homeDeskHTML');
  assert.ok(iTabs >= 0, 'renderPage 未调用 vtabsHTML');
  assert.ok(iDesk < iTabs, 'homeDeskHTML 必须在 vtabsHTML 之前');
});

test('bodyHTML 不再把捕获/执行台塞进视图正文', () => {
  const body = page.match(/function bodyHTML\s*\(p,v\)\{[\s\S]*?\n\}/);
  assert.ok(body, 'bodyHTML 缺失');
  assert.doesNotMatch(body[0], /capturePanelHTML\(\)|executionPanelHTML\(\)/);
});
