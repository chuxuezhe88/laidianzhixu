// 一次性修复（用完即删）：port10 的 task 页标签数 4 → 5（v85 加画廊）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port10.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
const a1 = "  ok('task 页 4 个标签（第十一批迁出习惯）',sw.vtabCount===4,sw.vtabCount);";
const b1 = "  ok('task 页 5 个标签（v85 五标准形态）',sw.vtabCount===5,sw.vtabCount);";
const a2 = "  ok('四标签 = 任务/看板/时间线/日历',\n     JSON.stringify(sw.vtabLabels)===JSON.stringify(['任务','看板','时间线','日历']),sw.vtabLabels);";
const b2 = "  ok('五标签 = 任务/看板/时间线/日历/画廊',\n     JSON.stringify(sw.vtabLabels)===JSON.stringify(['任务','看板','时间线','日历','画廊']),sw.vtabLabels);";
if (s.indexOf(a1) < 0) throw new Error('a1 未找到');
if (s.indexOf(a2) < 0) throw new Error('a2 未找到');
s = s.split(a1).join(b1).split(a2).join(b2);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
