import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['parseCapture']);
const TODAY = '2026-12-04';

function parse(text, today = TODAY) {
  assert.equal(typeof A.parseCapture, 'function', 'parseCapture 尚未导出');
  return A.parseCapture(text, today);
}

test('parseCapture 是纯函数入口', () => {
  assert.equal(typeof A.parseCapture, 'function');
});

test('空输入、纯空白、非字符串返回 null', () => {
  assert.equal(parse(''), null);
  assert.equal(parse('   \n\t'), null);
  assert.equal(parse(null), null);
  assert.equal(parse(123), null);
});

test('任务：才建任务；普通带日期输入默认行动', () => {
  const r = parse('任务：明天下午3点 写周报 #工作 #周报 !重要且紧急');
  assert.equal(r.kind, 'task');
  assert.equal(r.inbox, false);
  assert.equal(r.due, '2026-12-05');
  assert.equal(r.priority, 'Ⅰ 重要且紧急');
  assert.equal(r.tags.join(','), '工作,周报');
  assert.equal(r.title, '写周报');
  assert.equal(r.raw, '任务：明天下午3点 写周报 #工作 #周报 !重要且紧急');
  assert.ok(r.confidence >= 0.6);

  const a = parse('明天下午3点 写周报 #工作 #周报 !重要且紧急');
  assert.equal(a.kind, 'action');
  assert.equal(a.inbox, false);
  assert.equal(a.due, '2026-12-05');
  assert.equal(a.title, '写周报');
});

test('行动：现在开头，默认今天', () => {
  const r = parse('现在 对接 auth 接口');
  assert.equal(r.kind, 'action');
  assert.equal(r.inbox, false);
  assert.equal(r.due, '2026-12-04');
  assert.equal(r.title, '对接 auth 接口');
});

test('笔记：记录词进入 note，不进收件箱', () => {
  const r = parse('记一下：想读《深度工作》');
  assert.equal(r.kind, 'note');
  assert.equal(r.inbox, false);
  assert.equal(r.title, '想读《深度工作》');
  assert.equal(r.body, '想读《深度工作》');
});

test('普通输入默认行动；收集箱必须显式', () => {
  const r = parse('随便写点');
  assert.equal(r.kind, 'action');
  assert.equal(r.inbox, false);
  assert.equal(r.due, '2026-12-04');
  assert.ok(r.confidence >= 0.6);
  assert.equal(r.title, '随便写点');

  const box = parse('收集箱：随便写点');
  assert.equal(box.kind, 'note');
  assert.equal(box.inbox, true);
  assert.ok(box.confidence < 0.6);
});

test('标签去重且保持顺序', () => {
  const r = parse('任务：整理资料 #工作 #工作 #资料');
  assert.equal(r.kind, 'task');
  assert.equal(r.tags.join(','), '工作,资料');
});

test('显式行动：不会因为带日期变成任务', () => {
  const r = parse('行动：明天 对接 auth 接口 #接口');
  assert.equal(r.kind, 'action');
  assert.equal(r.due, '2026-12-05');
  assert.equal(r.title, '对接 auth 接口');
});

test('同一输入、同一 today 输出稳定', () => {
  const input = '明天 写周报 #工作 !重要且紧急';
  assert.equal(JSON.stringify(parse(input)), JSON.stringify(parse(input)));
});
