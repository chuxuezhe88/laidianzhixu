// 一次性修复（用完即删）：mut17 M3/M5/M10 锚点 + mut17_dyn D4 锚点 + mut21 M29 退役
'use strict';
const fs = require('fs');
const path = require('path');
const D = __dirname;
const Q = String.fromCharCode(34);
const S = String.fromCharCode(39);

function load(f) { return fs.readFileSync(path.join(D, f), 'utf8') }
function save(f, s) { fs.writeFileSync(path.join(D, f), s, 'utf8') }
function must(c, m) { if (!c) throw new Error(m) }

// ===== mut17 M3 / M5 / M10 =====
let lines = load('mut17.js').split('\n');
let i = lines.findIndex(function (l) { return l.indexOf("n:'M3 habit 页过滤键改成 kind") >= 0; });
must(i >= 0, 'M3 未找到');
must(lines[i + 1].indexOf("{key:'habits'") >= 0, 'M3 from 行不符：' + lines[i + 1]);
lines[i + 1] = lines[i + 1].split("{key:'habits'").join("{key:'hab_tbl'");
lines[i + 2] = lines[i + 2].split("{key:'habits'").join("{key:'hab_tbl'");
save('mut17.js', lines.join('\n'));

let s = load('mut17.js');
// M5：sections 尾部不再是页面结尾（后面还有别的视图）→ 只替换 sections 三行本体
const a5 = "   from:" + Q + "    sections:[{title:'进度与统计',kind:'derived'},\n      {title:'习惯设置',kind:'base',fields:['name','icon','freq','levelId','startDate','target','unit','note']},\n      {title:'关联',kind:'links'}]}]}," + Q + ","
  .replace(/\\n/g, '\n');
const b5 = "   from:" + Q + "    sections:[{title:'进度与统计',kind:'derived'},\n      {title:'习惯设置',kind:'base',fields:['name','icon','freq','levelId','startDate','target','unit','note']},\n      {title:'关联',kind:'links'}]}," + Q + ",";
must(s.indexOf(a5) >= 0, 'M5 from 锚点未找到');
s = s.split(a5).join(b5);
const a5t = "   to:" + Q + "    sections:[]}]}," + Q + "},";
const b5t = "   to:" + Q + "    sections:[]}," + Q + "},";
must(s.indexOf(a5t) >= 0, 'M5 to 锚点未找到');
s = s.split(a5t).join(b5t);
// M10：group 形态已删 → 改成 gallery（详细列同样消失，且是合法声明类型）
const a10 = "   from:" + Q + "{key:'habits',label:'习惯',type:'table',ds:'habit'" + Q + ",\n   to:" + Q + "{key:'habits',label:'习惯',type:'group',ds:'habit'" + Q + "}";
const b10 = "   from:" + Q + "{key:'hab_tbl',label:'习惯',type:'table',ds:'habit'" + Q + ",\n   to:" + Q + "{key:'hab_tbl',label:'习惯',type:'gallery',ds:'habit'" + Q + "}";
must(s.indexOf(a10) >= 0, 'M10 未找到');
s = s.split(a10).join(b10);
save('mut17.js', s);

// ===== mut17_dyn D4：同 M3 的锚点 =====
lines = load('mut17_dyn.js').split('\n');
i = lines.findIndex(function (l) { return l.indexOf("n:'D4 habit 页过滤键改成 kind") >= 0; });
must(i >= 0, 'D4 未找到');
must(lines[i + 1].indexOf("{key:'habits'") >= 0, 'D4 from 行不符');
lines[i + 1] = lines[i + 1].split("{key:'habits'").join("{key:'hab_tbl'");
lines[i + 2] = lines[i + 2].split("{key:'habits'").join("{key:'hab_tbl'");
save('mut17_dyn.js', lines.join('\n'));

// ===== mut21 M29：qualityHTML 已在 v85 删除 → 退役 =====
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

console.log('patched mut17 / mut17_dyn / mut21');
