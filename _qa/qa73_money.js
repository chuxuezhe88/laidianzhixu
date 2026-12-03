// _qa/qa73_money.js —— 【v73·记账·独立终验】金额与静态口径（不启浏览器，秒级）
// 为什么要单独一份：金额的三条判据（整数分 / 解析边界 / 显示）必须能脱离浏览器逐例钉死，
//   而且变异体（floor / parseInt / String(v/100)）要能被**一条命令**打红。
// 用法：node _qa/qa73_money.js
//       QA_APP=副本.html   指向变异副本
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const s = fs.readFileSync(APP, 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra))) }
}
function J(x) { return JSON.stringify(x) }

// 顶层函数体提取：本文件所有顶层函数的收尾都是**行首 `}`**，
// 按它切比手写大括号配平稳（parseCents 的正则里就有 `{1,9}`，配平会数错）。
function fnRange(name) {
  const i = s.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function not found: ' + name);
  const e = s.indexOf('\n}\n', i);
  if (e < 0) throw new Error('function end not found: ' + name);
  return { start: i, end: e + 2, src: s.slice(i, e + 2) };
}
function fn(name) { return new Function('return ' + fnRange(name).src)(); }

const parseCents = fn('parseCents');
const fmtCents = fn('fmtCents');

console.log('===== ① 金额：解析边界（整数分，只走字符串切分 + 整数运算）=====');
const edges = [
  ['17.68', 1768], ['17.6', 1760], ['17.', 1700], ['0.10', 10],
  ['-17.68', -1768], ['\u00a51,768.00', 176800], ['', ''], ['0', 0], ['   7   ', 700],
  // ⚠️ 这三个才是「截断类实现」的杀手：17.68 上 floor / parseInt / round 结果相同，区分不出来
  ['0.29', 29], ['0.57', 57], ['1.13', 113],
  ['\u00a517.68', 1768], ['100000', 10000000]
];
const edgeBad = [];
edges.forEach(function (c) {
  const got = parseCents(c[0]);
  if (got !== c[1]) edgeBad.push({ in: c[0], want: c[1], got: got });
});
ok('9 个规定边界 + 3 个截断杀手样本 + 2 个附加样本全部命中（14 例）', edgeBad.length === 0, edgeBad);
ok('0.29 → 29（Math.floor(0.29*100) 会给 ' + Math.floor(0.29 * 100) + '，本实现必须给 29）',
  parseCents('0.29') === 29, parseCents('0.29'));
ok('负数走显式符号位：-17.68 → -1768（Math.floor(-1768.0000000000002) 会给 -1769）',
  parseCents('-17.68') === -1768 && parseCents('-0.29') === -29, parseCents('-0.29'));
ok('空串返回 \'\'（空 ≠ 0：0 分是合法金额）', parseCents('') === '' && parseCents('   ') === '');

console.log('===== ① 金额：非法输入必须拒绝（返回 null，不规整）=====');
const illegal = ['1.005', '1e3', '12..5', '.5', 'abc', '1.2.3', '--1', '+5', '1 2', '12.345', '1,2.3.4'];
const leak = illegal.filter(function (x) { return parseCents(x) !== null })
  .map(function (x) { return x + '→' + J(parseCents(x)) });
ok('7 条规定非法 + 4 个附加非法（共 11 例）一律 null', leak.length === 0, leak);

console.log('===== ① 金额：显示（整数分 → 两位小数，带千分位）=====');
const fmts = [
  [1768, '17.68'], [100, '1.00'], [0, '0.00'], [-1768, '-17.68'],
  [123456789, '1,234,567.89'], [5, '0.05'], [-5, '-0.05'], ['', ''], [null, ''], [undefined, '']
];
const fmtBad = [];
fmts.forEach(function (c) {
  const got = fmtCents(c[0]);
  if (got !== c[1]) fmtBad.push({ in: c[0], want: c[1], got: got });
});
ok('5 个规定显示 + 5 个附加（空 / null / undefined / 5 分 / -5 分）全部命中', fmtBad.length === 0, fmtBad);
ok('100 分显示 1.00（String(100/100) 会给 "1"，这是能区分实现的样本）', fmtCents(100) === '1.00', fmtCents(100));

console.log('===== ① 金额：累加不漂移 =====');
(function () {
  let sum = 0;
  for (let i = 0; i < 100; i++) sum += parseCents('0.01');
  ok('0.01 × 100 笔 = 100 分，显示 1.00', sum === 100 && fmtCents(sum) === '1.00', { sum: sum, text: fmtCents(sum) });
  const two = parseCents('0.10') + parseCents('0.20');
  ok('0.10 + 0.20 = 30 分显示 0.30（浮点直加为 ' + (0.1 + 0.2) + '）',
    two === 30 && fmtCents(two) === '0.30', { cents: two, text: fmtCents(two) });
  const naive = 0.1 + 0.2;
  ok('对照组：浮点直加确实不是 0.3（证明这条判据不是自欺）', naive !== 0.3, String(naive));
})();

console.log('===== ② 余额：公式全库唯一（只准出现在 acctBalance 里）=====');
(function () {
  const sums = ['acctBalance', 'dayTotals', 'monthTotals', 'billSumBy'];
  const ranges = sums.map(fnRange);
  function inSum(i) {
    return ranges.some(function (r) { return i >= r.start && i < r.end });
  }
  function scan(re, label, allMustBeInSums) {
    const bad = [];
    let m;
    const g = new RegExp(re.source, 'g');
    while ((m = g.exec(s))) {
      if (allMustBeInSums && !inSum(m.index)) bad.push({ at: s.slice(0, m.index).split('\n').length, text: m[0] });
      if (!allMustBeInSums) bad.push({ at: s.slice(0, m.index).split('\n').length, text: m[0] });
    }
    ok(label, bad.length === 0, bad.slice(0, 6));
  }
  // 余额公式里的四个累加点必须在 acctBalance 内
  scan(/\bbal\s*(\+=|-=)/, 'acctBalance 的 bal+= / bal-= 全部落在函数体内（' +
    (s.match(/\bbal\s*(?:\+=|-=)/g) || []).length + ' 处）', true);
  // 分组 / 月度 / 分类求和的累加点必须落在那三个函数内
  scan(/\.(?:in|out)\s*(\+=|-=)/, '.in+= / .out+= 累加只出现在 dayTotals / monthTotals / billSumBy 内', true);
  // 全库不得再有任何「累加金额」的第二处口径（渲染器自己 += 是最典型的缺陷形态）
  //   只咬**算术累加**形态：`x += Number(y.amount)` / `x += r.amount`；
  //   刻意不咬 `h+='…'+esc(fmtCents(r.amount))`（那是拼字符串，右侧是引号）
  scan(/(?:\+=|-=)\s*(?:Number\(\s*)?[A-Za-z_$][\w$]*(?:\.[\w$]+)*\.amount\b/,
    '全库没有第二处「+= 金额」算术累加点（渲染器一律只拼 DOM）', false);
  scan(/(?:Math\.floor|parseInt)\s*\([^)\n]*\*\s*100/, '全库没有 floor/parseInt(x*100) 的截断实现', false);
})();

console.log('===== 视图登记：noNew 恰 2 处（flow / stats），accounts / books 必须保留自己的新建钮 =====');
(function () {
  const hits = (s.match(/noNew:true/g) || []).length;
  ok('noNew:true 恰 2 处（与冻结身份 noNew = 2 一致）', hits === 2, hits);
  ok('两处恰在 flow 与 stats 上（accounts / books 不得有 —— 否则 P0 建不了账户/账本）',
    /\{key:'flow'[^}]*noNew:true/.test(s) && /\{key:'stats'[^}]*noNew:true/.test(s)
    && !/\{key:'accounts'[^}]*noNew:true/.test(s) && !/\{key:'books'[^}]*noNew:true/.test(s));
})();

console.log('===== ② 账户记录不得含余额字段（推导值绝不写回）=====');
(function () {
  const m = s.match(/account:\{label:[\s\S]*?\]\}\}/);
  const blk = m ? m[0] : '';
  const keys = (blk.match(/key:'([A-Za-z0-9_]+)'/g) || []).map(function (x) { return x.slice(5, -1) });
  ok('account SCHEMA 块可定位且有字段', keys.length >= 4, keys);
  ok('account 字段里没有 balance / total / sum 之类（现有：' + keys.join(',') + '）',
    keys.every(function (k) { return !/balance|total|sum|remain/i.test(k) }), keys);
  ok('account 字段含 opening（期初）—— 余额只能由它派生', keys.indexOf('opening') >= 0, keys);
})();

console.log('===== ② 导出 JSON 的口径（唯一 stringify(data)）=====');
(function () {
  const r = fnRange('exportJSON');
  const body = r.src;
  ok('exportJSON 里就是 JSON.stringify(data,null,2)（没有第二份白名单副本）',
    /JSON\.stringify\(\s*data\s*,\s*null\s*,\s*2\s*\)/.test(body), body.slice(0, 160));
  ok('exportJSON 不做字段挑选（无 pick / 无手写对象字面量副本）',
    !/\bpick\s*\(|balance|subtotal/i.test(body) && (body.match(/\{/g) || []).length <= 4,
    { braces: (body.match(/\{/g) || []).length });
})();

console.log('===== ④ FAB 的 CSS 契约（静态：双写 bottom / z-index / 面板遮挡）=====');
(function () {
  const i = s.indexOf('.bill-fab{');
  const j = s.indexOf('}', i);
  const rule = i >= 0 ? s.slice(i, j + 1) : '';
  ok('.bill-fab 规则可定位', rule.length > 40, rule.slice(0, 60));
  // ⚠️ 双写：不支持 env() 的浏览器会**丢弃整条** calc 声明 → 必须有一条 20px 兜底
  ok('bottom 写了两遍：先 20px 兜底、后 calc(20px + env(safe-area-inset-bottom))',
    /bottom:20px;/.test(rule) && /bottom:calc\(20px \+ env\(safe-area-inset-bottom\)\);/.test(rule),
    rule.replace(/\s+/g, ' ').slice(0, 200));
  ok('.bill-fab 的 z-index 是 55（低于侧栏 60 / 遮罩 80 / toast 100）', /z-index:55/.test(rule));
  ok('触控区下限写在 CSS 里（min-width:44px / height:48px）',
    /min-width:44px/.test(rule) && /height:48px/.test(rule));
  ok('面板遮挡规则存在：.nt.detail-open .bill-fab{display:none}',
    /\.nt\.detail-open \.bill-fab\{display:none\}/.test(s));
})();

console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
process.exit(fail ? 1 : 0);
