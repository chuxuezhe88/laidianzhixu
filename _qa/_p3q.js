// 一次性修复（用完即删）：mut25_dyn D7 退役（review 不在侧栏，对调不可观测）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut25_dyn.js');
let s = fs.readFileSync(p, 'utf8');
const parts = s.split(/(?=\n  \{n:'D)/);
let hit = false;
const out = parts.map(function (seg) {
  const mm = seg.match(/^\n  \{n:'(D\d+)/);
  if (!mm || mm[1] !== 'D7') return seg;
  hit = true;
  const body = seg.replace(/\n$/, '');
  const commented = body.split('\n').map(function (l) { return l ? ('  // ' + l.replace(/^  /, '')) : '' }).join('\n');
  return '\n  // 【v86 退役】D7：同 D2 —— review 无侧栏入口，与 report 对调不改变 DOM 序列。' +
    '\n' + commented + '\n';
}).join('');
if (!hit) throw new Error('D7 未找到');
fs.writeFileSync(p, out, 'utf8');
console.log('retired D7');
