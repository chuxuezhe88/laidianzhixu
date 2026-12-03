// 一次性修复（用完即删）：按行替换 mut6 M2 / mut9 M5；改 mut26 M13 的 expect
'use strict';
const fs = require('fs');
const path = require('path');
const D = __dirname;
const Q = String.fromCharCode(34);
const S = String.fromCharCode(39);

function load(f) { return fs.readFileSync(path.join(D, f), 'utf8') }
function save(f, s) { fs.writeFileSync(path.join(D, f), s, 'utf8') }
function must(c, m) { if (!c) throw new Error(m) }

// —— mut6 M2：from 行整行替换 ——
let lines = load('mut6.js').split('\n');
let i = lines.findIndex(function (l) { return l.indexOf("n:'M2 分组头行渲染被删") >= 0; });
must(i >= 0, 'M2 标题行未找到');
must(lines[i + 1].indexOf('from:') >= 0 && lines[i + 1].indexOf('nt-grouprow') >= 0, 'M2 from 行不符：' + lines[i + 1]);
lines[i + 1] = '   from:' + Q
  + 'h+=' + S + '<tr class="nt-grouprow" data-act="grptoggle" data-vk="' + S
  + '+esc(view.key)+' + S + '" data-bk="' + S + '+esc(b.key)+' + S
  + '" title="' + S + '+(shut?' + S + '展开' + S + ':' + S + '收起' + S + ')+' + S
  + '该分组">' + Q + ',';
// 说明：只删第一行，紧接的第二行 td 拼接成为无害表达式语句
save('mut6.js', lines.join('\n'));

// —— mut9 M5：from/to 两行整体替换 ——
lines = load('mut9.js').split('\n');
i = lines.findIndex(function (l) { return l.indexOf("n:'M5 syncOnline 恒真") >= 0; });
must(i >= 0, 'M5 标题行未找到');
must(lines[i + 1].indexOf('syncOnline') >= 0, 'M5 from 行不符：' + lines[i + 1]);
lines[i + 1] = '   from:' + Q + 'function syncOnline(){return protoOnline(location.protocol)}' + Q + ',';
lines[i + 2] = '   to:' + Q + 'function syncOnline(){return true}' + Q + '},';
save('mut9.js', lines.join('\n'));

// —— mut26 M13：expect 改名 ——
let s = load('mut26.js');
const a = 'expect:[' + S + '右侧分组竖线挂在 .right 首位' + S + '],';
const b = 'expect:[' + S + '竖线条件 = fb && vcfgAllowed(v)' + S + '],';
must(s.indexOf(a) >= 0, 'M13 expect 未找到');
s = s.split(a).join(b);
save('mut26.js', s);

console.log('patched mut6 / mut9 / mut26');
