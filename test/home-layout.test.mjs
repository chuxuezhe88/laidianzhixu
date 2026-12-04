import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadApp } from '../tools/lib/appvm.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const A = loadApp([
  'parseCapture', 'capturePreviewHTML',
  'HOME_STYLE_KEY', 'HOME_STYLE_OPTS',
  'normalizeHomeStyle', 'homeStylePref', 'homeStyleLabel', 'setHomeStylePref',
]);

test('风格三档：默认极简，未知值回落，标签与顺序唯一来源', () => {
  assert.equal(A.normalizeHomeStyle('desk'), 'desk');
  assert.equal(A.normalizeHomeStyle('cards'), 'cards');
  assert.equal(A.normalizeHomeStyle('flow'), 'flow');
  assert.equal(A.normalizeHomeStyle('vibrant'), 'flow');
  assert.equal(A.normalizeHomeStyle(''), 'flow');
  assert.equal(A.normalizeHomeStyle(null), 'flow');
  assert.equal(A.homeStylePref(), 'flow');
  assert.equal(A.HOME_STYLE_KEY, 'wb_xiren_home_style_v1');
  assert.equal(A.HOME_STYLE_OPTS.map((o) => o.v).join(','), 'desk,cards,flow');
  assert.equal(A.homeStyleLabel('cards'), '卡片墙');
  assert.equal(A.homeStyleLabel('flow'), '极简');
  assert.equal(A.homeStyleLabel('nope'), '极简');
});

test('风格偏好读写同源，不碰数据层', () => {
  assert.equal(A.setHomeStylePref('cards'), 'cards');
  assert.equal(A.homeStylePref(), 'cards');
  assert.equal(A.setHomeStylePref('nope'), 'flow');
  assert.equal(A.homeStylePref(), 'flow');
});

test('捕获预览：明确任务给出任务/日期/标签/优先级 chips', () => {
  const p = A.parseCapture('任务：明天 写周报 #工作 !重要且紧急', '2026-12-04');
  const html = A.capturePreviewHTML(p);
  assert.match(html, /任务/);
  assert.match(html, /12-05/);
  assert.match(html, /#工作/);
  assert.match(html, /重要且紧急/);
});

test('捕获预览：低置信度明确提示进收集箱', () => {
  const html = A.capturePreviewHTML(A.parseCapture('随便写点', '2026-12-04'));
  assert.match(html, /收集箱/);
  assert.match(html, /低置信度/);
});

test('捕获预览：空输入给格式提示（不抛错）', () => {
  const html = A.capturePreviewHTML(null);
  assert.equal(typeof html, 'string');
  assert.match(html, /#标签/);
  assert.match(html, /明天/);
});

test('首页执行台：结构函数存在，风格作为容器类挂载，且在页签/筛选条之前', () => {
  const home = read('src/app/48-inbox.js');
  const page = read('src/app/54-GRAN_OPTS.js');
  assert.match(home, /function homeDeskHTML\s*\(/);
  assert.match(home, /class="home hs-'\+/);
  assert.match(home, /homeStylePref\(\)/);
  const body = page.match(/function renderPage\s*\(\)\{[\s\S]*?\n\}/);
  assert.ok(body, 'renderPage 缺失');
  const iDesk = body[0].indexOf('homeDeskHTML()');
  const iTabs = body[0].indexOf('vtabsHTML(p)');
  assert.ok(iDesk >= 0 && iTabs >= 0 && iDesk < iTabs, 'homeDeskHTML 必须先于 vtabsHTML');
});

test('外观选项卡：新增风格选择器，原有 Notion 外观卡不丢', () => {
  const set = read('src/app/46-SET_TABS.js');
  assert.match(set, /<h3>风格<\/h3>/);
  assert.match(set, /HOME_STYLE_OPTS\.forEach/);
  assert.match(set, /data-act="hstyle" data-v="'/);
  assert.match(set, /<p>固定 Notion 笔记模式<\/p>/);
});

test('风格动作已接进 dispatchAction（不是死按钮）', () => {
  assert.match(read('src/app/60-onFileDrag.js'), /if\(a==='hstyle'\)/);
});
