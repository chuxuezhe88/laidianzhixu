// 一次性修复：mut6_dyn D3 锚点末尾多了一个分号（主文件那行是续行，无分号）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut6_dyn.js');
let lines = fs.readFileSync(p, 'utf8').split('\n');
const i = lines.findIndex(function (l) { return l.indexOf("n:'D3 分组头行渲染被删") >= 0; });
if (i < 0) throw new Error('D3 未找到');
const before = lines[i + 1];
const after = before.split('该分组\\">' + String.fromCharCode(39) + ';').join('该分组\\">' + String.fromCharCode(39));
if (before === after) throw new Error('未发生替换：' + before);
lines[i + 1] = after;
fs.writeFileSync(p, lines.join('\n'), 'utf8');
console.log(after);
