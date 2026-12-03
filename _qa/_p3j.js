// 一次性修复（用完即删）：mut31_dyn D6 的 expect 随 v83 七格顺序调整（日期与时间是第 4 格）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut31_dyn.js');
let s = fs.readFileSync(p, 'utf8');
const a = '点第 2 格「日期与时间」→ on 类跟着切';
const b = '「日期与时间」→ on 类跟着切';
if (s.indexOf(a) < 0) throw new Error('D6 expect 未找到');
s = s.split(a).join(b);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
