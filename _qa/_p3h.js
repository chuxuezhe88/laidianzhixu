// 一次性修复：还原 mut21 里被误注释的数组收尾与 runner
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut21.js');
let lines = fs.readFileSync(p, 'utf8').split('\n');
const i = lines.findIndex(function (l) { return l.trim() === '// ];'; });
if (i < 0) throw new Error('边界未找到');
for (let k = i; k < lines.length; k++) {
  const l = lines[k];
  if (l === '') continue;
  const m = l.match(/^  \/\/ ?(.*)$/);
  if (m) lines[k] = '  ' + m[1];
}
fs.writeFileSync(p, lines.join('\n'), 'utf8');
console.log('restored from line ' + (i + 1));
