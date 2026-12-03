// 一次性修复（用完即删）：mut10_dyn D6/D7 的 expect 去掉页前缀（视图 key 已改名）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut10_dyn.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
const a6 = "   expect:['[level/list] tr 保持 table-row','[level/list] 同行前两格 y 相同（横向对齐）','[task/tasks] tr 保持 table-row']}";
const b6 = "   expect:['tr 保持 table-row','同行前两格 y 相同（横向对齐）']}";
const a7 = "   expect:['[level/list] 表格带滚动容器且 overflow=auto']}";
const b7 = "   expect:['表格带滚动容器且 overflow=auto']}";
if (s.indexOf(a6) < 0) throw new Error('D6 expect 未找到');
if (s.indexOf(a7) < 0) throw new Error('D7 expect 未找到');
s = s.split(a6).join(b6).split(a7).join(b7);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
