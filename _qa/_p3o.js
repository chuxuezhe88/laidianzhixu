// 一次性修复（用完即删）：mut25_dyn D1 把 checkin 换成 task
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut25_dyn.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
const a = '  {n:' + S + 'D1 交换 action 与 checkin（成长组前两位对调）' + S + ',';
const b = '  {n:' + S + 'D1 交换 action 与 task（成长组前两位对调；checkin 已并入 action）' + S + ',';
if (s.indexOf(a) < 0) throw new Error('D1 标题未找到');
s = s.split(a).join(b);
const c = "     const a=idx(arr,'action'),b=idx(arr,'checkin');";
const d = "     const a=idx(arr,'action'),b=idx(arr,'task');";
if (s.indexOf(c) < 0) throw new Error('D1 索引行未找到');
s = s.split(c).join(d);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
