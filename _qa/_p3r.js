// 一次性修复（用完即删）：port10_probe 的视图 key → v85 命名
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port10_probe.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
const map = [
  ['goto(' + S + 'task' + S + ',' + S + 'board' + S + ')', 'goto(' + S + 'task' + S + ',' + S + 'tsk_brd' + S + ')'],
  ['goto(' + S + 'task' + S + ',' + S + 'timeline' + S + ')', 'goto(' + S + 'task' + S + ',' + S + 'tsk_tl' + S + ')'],
  ['goto(' + S + 'task' + S + ',' + S + 'list' + S + ')', 'goto(' + S + 'task' + S + ',' + S + 'tsk_tbl' + S + ')'],
  ['goto(' + S + 'task' + S + ',' + S + 'cal' + S + ')', 'goto(' + S + 'task' + S + ',' + S + 'tsk_cal' + S + ')']
];
let n = 0;
map.forEach(function (pr) {
  const c = s.split(pr[0]).length - 1;
  if (c) { s = s.split(pr[0]).join(pr[1]); n += c; }
});
// pair 数组里的 ('task','board') 之类
const map2 = [
  ['[' + S + 'task' + S + ',' + S + 'board' + S + ']', '[' + S + 'task' + S + ',' + S + 'tsk_brd' + S + ']'],
  ['[' + S + 'task' + S + ',' + S + 'timeline' + S + ']', '[' + S + 'task' + S + ',' + S + 'tsk_tl' + S + ']']
];
map2.forEach(function (pr) {
  const c = s.split(pr[0]).length - 1;
  if (c) { s = s.split(pr[0]).join(pr[1]); n += c; }
});
fs.writeFileSync(p, s, 'utf8');
console.log('replaced ' + n);
