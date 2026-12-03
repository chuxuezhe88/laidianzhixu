// 续修（M3 已落盘）：mut17 M5/M10 + mut17_dyn D4 + mut21 M29
'use strict';
const fs = require('fs');
const path = require('path');
const D = __dirname;
const Q = String.fromCharCode(34);
const S = String.fromCharCode(39);

function load(f) { return fs.readFileSync(path.join(D, f), 'utf8') }
function save(f, s) { fs.writeFileSync(path.join(D, f), s, 'utf8') }
function must(c, m) { if (!c) throw new Error(m) }

// ===== mut17 M5：sections 尾部不再是页面结尾 → 只改尾部符号 =====
let lines = load('mut17.js').split('\n');
let i = lines.findIndex(function (l) { return l.indexOf("n:'M5 habit 弹窗白名单被删") >= 0; });
must(i >= 0, 'M5 未找到');
must(lines[i + 1].indexOf("sections:[{title:") >= 0, 'M5 from 行不符');
lines[i + 1] = lines[i + 1].split("}]}]}," + Q + ",").join("}]}," + Q + ",");
must(lines[i + 1].indexOf("}]}]},") < 0, 'M5 from 替换失败');
must(lines[i + 2].indexOf("sections:[]") >= 0, 'M5 to 行不符');
lines[i + 2] = lines[i + 2].split("sections:[]}]}," + Q).join("sections:[]}," + Q);
save('mut17.js', lines.join('\n'));

// ===== mut17 M10：group 形态已删 → 用 gallery（同样丢详细列，且是合法类型）=====
let s = load('mut17.js');
const a10 = "   from:" + Q + "{key:'habits',label:'习惯',type:'table',ds:'habit'" + Q + ",\n   to:" + Q + "{key:'habits',label:'习惯',type:'group',ds:'habit'" + Q + "}";
const b10 = "   from:" + Q + "{key:'hab_tbl',label:'习惯',type:'table',ds:'habit'" + Q + ",\n   to:" + Q + "{key:'hab_tbl',label:'习惯',type:'gallery',ds:'habit'" + Q + "}";
must(s.indexOf(a10) >= 0, 'M10 未找到');
s = s.split(a10).join(b10);
save('mut17.js', s);

// ===== mut17_dyn D4 =====
lines = load('mut17_dyn.js').split('\n');
i = lines.findIndex(function (l) { return l.indexOf("n:'D4 habit 页过滤键改成 kind") >= 0; });
must(i >= 0, 'D4 未找到');
must(lines[i + 1].indexOf("{key:'habits'") >= 0, 'D4 from 行不符');
lines[i + 1] = lines[i + 1].split("{key:'habits'").join("{key:'hab_tbl'");
lines[i + 2] = lines[i + 2].split("{key:'habits'").join("{key:'hab_tbl'");
save('mut17_dyn.js', lines.join('\n'));

// ===== mut21 M29 退役（qualityHTML 已删）=====
s = load('mut21.js');
const parts = s.split(/(?=\n  \{n:'M)/);
let hit = false;
const out = parts.map(function (seg) {
  const mm = seg.match(/^\n  \{n:'(M\d+)/);
  if (!mm || mm[1] !== 'M29') return seg;
  hit = true;
  const body = seg.replace(/\n$/, '');
  const commented = body.split('\n').map(function (l) { return l ? ('  // ' + l.replace(/^  /, '')) : '' }).join('\n');
  return '\n  // 【v86 退役】M29：qualityHTML 已在 v85 并入 qualityHeadHTML（属性面板视图删除），' +
    '\n  //   「趋势段没接进属性页」的变异对象不存在。趋势渲染由 data.js 的 qualTrendSVG 断言与 v73 探针覆盖。' +
    '\n' + commented + '\n';
}).join('');
must(hit, 'M29 未找到');
save('mut21.js', out);

console.log('patched mut17 M5/M10 + mut17_dyn + mut21');
