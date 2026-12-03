// 一次性修复（用完即删）：port2 的三条期望值（20 页 / qa 5 视图）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port2.js');
let s = fs.readFileSync(p, 'utf8');
const pairs = [
  ['ok(' + String.fromCharCode(39) + 'PAGES 页数 = 21' + String.fromCharCode(39) + ',pg.pageCount===21,pg.pageCount);',
    'ok(' + String.fromCharCode(39) + 'PAGES 页数 = 20（v77 打卡页并入 action）' + String.fromCharCode(39) + ',pg.pageCount===20,pg.pageCount);'],
  ['ok(' + String.fromCharCode(39) + 'qa 页恰 1 视图' + String.fromCharCode(39) + ',pg.qaViewCount===1,pg.qaViewCount);',
    'ok(' + String.fromCharCode(39) + 'qa 页恰 5 视图（v85 五标准形态）' + String.fromCharCode(39) + ',pg.qaViewCount===5,pg.qaViewCount);'],
  ['ok(' + String.fromCharCode(39) + '页数 = 21' + String.fromCharCode(39) + ',tr.pages===21,tr.pages);',
    'ok(' + String.fromCharCode(39) + '页数 = 20' + String.fromCharCode(39) + ',tr.pages===20,tr.pages);']
];
let n = 0;
pairs.forEach(function (pr) {
  if (s.indexOf(pr[0]) >= 0) { s = s.split(pr[0]).join(pr[1]); n++; }
  else console.log('MISS: ' + pr[0].slice(0, 40));
});
fs.writeFileSync(p, s, 'utf8');
console.log('replaced ' + n);
