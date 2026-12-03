// 一次性修复（用完即删）：mut25_dyn 的 expect 对齐 port25 新断言名；D2 退役
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut25_dyn.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
function must(c, m) { if (!c) throw new Error(m) }

// 1) 断言名批量改
const ren = [
  ['成长组 10 页 id 顺序精确', '成长组 8 页 id 顺序精确'],
  ['成长组 10 个 label', '成长组 8 个 label'],
  ['DOM 顺序与 api.PAGES 顺序一致', 'DOM 可见页顺序 = api.PAGES 顺序']
];
ren.forEach(function (pr) {
  const c = s.split(pr[0]).length - 1;
  if (c) s = s.split(pr[0]).join(pr[1]);
});

// 2) D7 的 expect 去掉「校准区紧邻」（该断言已退役）
const a7 = "   expect:['成长组 8 页 id 顺序精确','校准区紧邻倒数纪念日之前（成长组倒数第二）']}";
const b7 = "   expect:['成长组 8 页 id 顺序精确']}";
must(s.indexOf(a7) >= 0, 'D7 expect 未找到');
s = s.split(a7).join(b7);

// 3) D2 退役（review 的 group 置空 → 移动它不改 DOM 序列，变异不可观测）
const parts = s.split(/(?=\n  \{n:'D)/);
let hit = false;
const out = parts.map(function (seg) {
  const mm = seg.match(/^\n  \{n:'(D\d+)/);
  if (!mm || mm[1] !== 'D2') return seg;
  hit = true;
  const body = seg.replace(/\n$/, '');
  const commented = body.split('\n').map(function (l) { return l ? ('  // ' + l.replace(/^  /, '')) : '' }).join('\n');
  return '\n  // 【v86 退役】D2：review 的 group 已置空（入口在设置页），侧栏里没有这一项 →' +
    '\n  //   把它移到成长组开头不会改变 DOM 序列，变异不可观测。侧栏顺序覆盖保留在 D1/D3/D6/D8。' +
    '\n' + commented + '\n';
}).join('');
must(hit, 'D2 未找到');
fs.writeFileSync(p, out, 'utf8');
console.log('patched');
