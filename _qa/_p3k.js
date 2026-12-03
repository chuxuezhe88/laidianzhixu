// 一次性修复（用完即删）：mut25 M1 把 checkin 换成 task（checkin 页 v77 已并入 action）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut25.js');
let s = fs.readFileSync(p, 'utf8');
const a = "   apply:function(src){return reorder(src,function(arr){\n     const a=idx(arr,'action'),b=idx(arr,'checkin');";
const b = "   apply:function(src){return reorder(src,function(arr){\n     // 【v86】checkin 页 v77 已并入 action → 改用 task（成长组前两位对调，语义不变）\n     const a=idx(arr,'action'),b=idx(arr,'task');";
if (s.indexOf(a) < 0) throw new Error('M1 锚点未找到');
s = s.split(a).join(b);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
