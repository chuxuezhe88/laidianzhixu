// 番茄钟到点决策（v96.1）：把 fcTick 里"这一轮结束后该做什么"抽成纯函数后的单测。
// 覆盖四条路径 + 配置夹取 + 时长换算 —— 这些原先只能靠正则读代码"验证"。
//
// 注意：appvm 在独立 vm 上下文里跑应用，函数返回的对象原型与本文件不同，
//   所以这里一律**逐字段**断言（deepEqual 会因为跨 realm 原型不同而误报）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const A = loadApp(['fcCfg', 'fcFresh', 'fcNextOnReach']);
const CFG = (o) => Object.assign({ focus: 45, rest: 10, autoRest: 1, autoNext: 1 }, o || {});

test('fcNextOnReach：番茄到点 + 自动休息开 → 落记录、进休息、自动跑', () => {
  const nx = A.fcNextOnReach('pomo', CFG());
  assert.equal(nx.commit, true);
  assert.equal(nx.next, 'rest');
  assert.equal(nx.run, true);
});

test('fcNextOnReach：番茄到点 + 自动休息关 → 仍落记录，但停回番茄待开始', () => {
  const nx = A.fcNextOnReach('pomo', CFG({ autoRest: 0 }));
  assert.equal(nx.commit, true);
  assert.equal(nx.next, 'pomo');
  assert.equal(nx.run, false);
});

test('fcNextOnReach：休息到点 + 自动下一个开 → 不落记录、回番茄、自动跑', () => {
  const nx = A.fcNextOnReach('rest', CFG());
  assert.equal(nx.commit, false);
  assert.equal(nx.next, 'pomo');
  assert.equal(nx.run, true);
});

test('fcNextOnReach：休息到点 + 自动下一个关 → 不落记录、回番茄、停下等用户', () => {
  const nx = A.fcNextOnReach('rest', CFG({ autoNext: 0 }));
  assert.equal(nx.commit, false);
  assert.equal(nx.next, 'pomo');
  assert.equal(nx.run, false);
});

test('fcNextOnReach：正计时（stop）到点不做任何切换（只有一个"结束"入口）', () => {
  const nx = A.fcNextOnReach('stop', CFG());
  assert.equal(nx.commit, false);
  assert.equal(nx.run, false);
  assert.equal(nx.next, 'stop');
});

test('fcCfg：越界/脏值夹取（999→180、0→默认、非数字→默认、休息 999→60）', () => {
  assert.equal(A.fcCfg({ pomoFocus: 999 }).focus, 180);
  assert.equal(A.fcCfg({ pomoFocus: 0 }).focus, 45);
  assert.equal(A.fcCfg({ pomoFocus: 'abc' }).focus, 45);
  assert.equal(A.fcCfg({ pomoFocus: '' }).focus, 45);
  assert.equal(A.fcCfg({ pomoRest: 999 }).rest, 60);
  assert.equal(A.fcCfg({ pomoRest: 0 }).rest, 10);
});

test('fcCfg：空对象 = 全默认（45 / 10 / 开 / 开）', () => {
  const d = A.fcCfg({});
  assert.equal(d.focus, 45);
  assert.equal(d.rest, 10);
  assert.equal(d.autoRest, 1);
  assert.equal(d.autoNext, 1);
});

test('fcCfg：数字字符串照常接受，小数先取整再判边界', () => {
  assert.equal(A.fcCfg({ pomoFocus: '60' }).focus, 60);
  assert.equal(A.fcCfg({ pomoRest: '12' }).rest, 12);
  // 1.6 → 取整 2 → 低于下限 5 → 回落默认 45（不是夹到 5：脏值一律回默认，避免"悄悄变成 5 分钟"）
  assert.equal(A.fcCfg({ pomoFocus: 1.6 }).focus, 45);
  assert.equal(A.fcCfg({ pomoAutoRest: '0' }).autoRest, 0);
  assert.equal(A.fcCfg({ pomoAutoNext: 1 }).autoNext, 1);
});

test('fcFresh：三种模式的时长口径（番茄/休息按配置，正计时恒 0）', () => {
  const cfg = A.fcCfg({ pomoFocus: 25, pomoRest: 5 });
  assert.equal(A.fcFresh({ mode: 'pomo' }, cfg).total, 25 * 60);
  assert.equal(A.fcFresh({ mode: 'rest' }, cfg).total, 5 * 60);
  assert.equal(A.fcFresh({ mode: 'stop' }, cfg).total, 0);
  assert.equal(A.fcFresh({ mode: 'pomo' }, cfg).running, false);
  assert.equal(A.fcFresh({ mode: 'pomo', link: 'action:x1' }, cfg).link, 'action:x1');
});
