// 一次性修复（用完即删）：把 mut6 M2 的 from 行里裸双引号转义回 \"
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut6.js');
let lines = fs.readFileSync(p, 'utf8').split('\n');
const i = lines.findIndex(function (l) { return l.indexOf("n:'M2 分组头行渲染被删") >= 0; });
if (i < 0) throw new Error('M2 标题行未找到');
const line = lines[i + 1];
const head = '   from:"';
const tail = '",';
if (line.indexOf(head) !== 0 || line.slice(-tail.length) !== tail) {
  throw new Error('行结构不符：' + line);
}
let body = line.slice(head.length, line.length - tail.length);
if (body.indexOf('\\"') >= 0) throw new Error('已含转义，勿重复处理');
body = body.split('"').join('\\"');
lines[i + 1] = head + body + tail;
fs.writeFileSync(p, lines.join('\n'), 'utf8');
console.log(lines[i + 1]);
