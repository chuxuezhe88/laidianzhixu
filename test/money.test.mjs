// test/money.test.mjs —— 金额换算（P2-B 的第一个纯函数单测）
//
// 为什么先测它：金额是全站唯一「一错就是用户看得见的错」的换算，而且它是纯函数 ——
//   以前只能靠浏览器 e2e 顺带覆盖，现在可以直接 node 跑。
//
// 锁的是**实现承诺**（见 src/app/12-parseCents.js 头注释）：
//   · 存储恒为整数「分」；解析只认字符串；非法输入返回 null，空返回 ''
//   · 显示用整数除法/取模，不引入浮点
//   · 两位小数全域（0.00~200.00）必须零误差 —— 这条以前只是注释里的统计，现在是断言
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../tools/lib/appvm.mjs';

const T = loadApp(['parseCents', 'fmtCents']);
const { parseCents, fmtCents } = T;

test('parseCents：合法输入', () => {
  assert.equal(parseCents('17.68'), 1768);
  assert.equal(parseCents('17.6'), 1760, "'17.6' 应补零成 1760 分");
  assert.equal(parseCents('17.'), 1700, "'17.' 应补零成 1700 分");
  assert.equal(parseCents('17'), 1700);
  assert.equal(parseCents('0'), 0);
  assert.equal(parseCents('0.00'), 0);
  assert.equal(parseCents('-0.29'), -29, '负数走符号 + 绝对值，不依赖 Math.round 的取整方向');
  assert.equal(parseCents('¥1,768.00'), 176800, '容许货币符号与千分位');
  assert.equal(parseCents(' 42 '), 4200, '容许首尾空白');
});

test('parseCents：非法输入一律 null（调用方据此拒绝写入）', () => {
  // 注意：纯空白属于「空输入」（返回 ''），见下一条用例 —— 空与非法是两件事
  for (const bad of ['.5', '1e3', '12..5', '1.005', 'abc', '-', '--1', '1.2.3', '1,2,3.4.5']) {
    assert.equal(parseCents(bad), null, JSON.stringify(bad) + ' 应判非法');
  }
});

test('parseCents：空输入返回空串（与 0 区分）', () => {
  assert.equal(parseCents(''), '');
  assert.equal(parseCents(null), '');
  assert.equal(parseCents(undefined), '');
  assert.equal(parseCents('   '), '');
});

test('fmtCents：显示格式（两位小数 + 千分位）', () => {
  assert.equal(fmtCents(1768), '17.68');
  assert.equal(fmtCents(0), '0.00');
  assert.equal(fmtCents(5), '0.05');
  assert.equal(fmtCents(-29), '-0.29');
  assert.equal(fmtCents(1234567), '12,345.67');
  assert.equal(fmtCents(''), '');
  assert.equal(fmtCents(null), '');
  assert.equal(fmtCents('abc'), '');
});

test('两位小数全域（0.00~200.00）往返零误差 —— 注释里的那条统计现在被断言锁住', () => {
  for (let cents = 0; cents <= 20000; cents++) {
    const shown = fmtCents(cents);
    const back = parseCents(shown);
    if (back !== cents) {
      assert.fail('cents=' + cents + ' 显示为 ' + shown + ' 再解析得到 ' + back);
    }
  }
});

test('负数全域往返零误差', () => {
  for (let cents = -20000; cents <= 0; cents++) {
    assert.equal(parseCents(fmtCents(cents)), cents, 'cents=' + cents);
  }
});
