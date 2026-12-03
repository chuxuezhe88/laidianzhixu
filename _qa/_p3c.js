// 一次性修复（用完即删）：mut6_dyn D3 锚点 / mut27_dyn D4 锚点 / mut26_dyn D2+D6 expect
'use strict';
const fs = require('fs');
const path = require('path');
const D = __dirname;
const Q = String.fromCharCode(34);
const S = String.fromCharCode(39);

function load(f) { return fs.readFileSync(path.join(D, f), 'utf8') }
function save(f, s) { fs.writeFileSync(path.join(D, f), s, 'utf8') }
function must(c, m) { if (!c) throw new Error(m) }

// ===== mut6_dyn D3：分组头行已带折叠属性 =====
let lines = load('mut6_dyn.js').split('\n');
let i = lines.findIndex(function (l) { return l.indexOf("n:'D3 分组头行渲染被删") >= 0; });
must(i >= 0, 'mut6_dyn D3 未找到');
must(lines[i + 1].indexOf('nt-grouprow') >= 0, 'D3 from 行不符');
// 保留原有的转义形式：把新锚点里的双引号写成 \"
const anchor = 'h+=' + S + '<tr class=\\"nt-grouprow\\" data-act=\\"grptoggle\\" data-vk=\\"' + S
  + '+esc(view.key)+' + S + '\\" data-bk=\\"' + S + '+esc(b.key)+' + S
  + '\\" title=\\"' + S + '+(shut?' + S + '展开' + S + ':' + S + '收起' + S + ')+' + S
  + '该分组\\">' + S + ';';
lines[i + 1] = '   from:' + Q + anchor + Q + ',';
save('mut6_dyn.js', lines.join('\n'));

// ===== mut27_dyn D4：三段式（形态条已删） =====
lines = load('mut27_dyn.js').split('\n');
i = lines.findIndex(function (l) { return l.indexOf("n:'D4 竖线不再受门槛约束") >= 0; });
must(i >= 0, 'mut27_dyn D4 未找到');
must(lines[i + 2].indexOf('modeBarHTML') >= 0, 'D4 from 行仍含 modeBarHTML：' + lines[i + 2]);
const sep = '((fb&&vcfgAllowed(v))?' + S + '<span class=\\"vcfg-sep\\"></span>' + S + ':' + S + S + ')';
const sepNo = S + '<span class=\\"vcfg-sep\\"></span>' + S;
lines[i + 2] = '   from:' + Q + S + '<div class=\\"right\\">' + S + '+' + sep + '+vcfgBarHTML(v)+poolBtnHTML()+' + S + '</div>' + S + Q + ',';
lines[i + 3] = '   to:' + Q + S + '<div class=\\"right\\">' + S + '+' + sepNo + '+vcfgBarHTML(v)+poolBtnHTML()+' + S + '</div>' + S + Q + ',';
save('mut27_dyn.js', lines.join('\n'));

// ===== mut26_dyn D2 / D6：断言名随 v85 改名 =====
let s = load('mut26_dyn.js');
const a2 = '跨页同名视图 action/acttoday 的下拉不带 on';
const b2 = '跨页同名视图 action/act_tbl 的下拉不带 on';
const a6 = 'task/tasks 下拉数 = 3';
const b6 = 'task/tsk_tbl 下拉数 = 3';
must(s.indexOf(a2) >= 0, 'D2 expect 未找到');
must(s.indexOf(a6) >= 0, 'D6 expect 未找到');
s = s.split(a2).join(b2).split(a6).join(b6);
save('mut26_dyn.js', s);

console.log('patched mut6_dyn / mut27_dyn / mut26_dyn');
