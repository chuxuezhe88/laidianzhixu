// 一次性修复：mut26_dyn D2 的 expect 改为 v85 后的键并存断言
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut26_dyn.js');
let s = fs.readFileSync(p, 'utf8');
const S = String.fromCharCode(39);
const a = '跨页同名视图 action/act_tbl 的下拉不带 on';
const b = '两个视图的键并存';
if (s.indexOf(a) < 0) throw new Error('D2 expect 未找到');
s = s.split(a).join(b);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
