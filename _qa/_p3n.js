// 一次性修复（用完即删）：port25 的「DOM 顺序 = PAGES 顺序」改为可见页子集比较
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port25.js');
const S = String.fromCharCode(39);
let lines = fs.readFileSync(p, 'utf8').split('\n');
const i = lines.findIndex(function (l) { return l.indexOf('DOM 顺序与 api.PAGES 顺序一致') >= 0; });
if (i < 0) throw new Error('断言行未找到');
const block = [
  '  // 【v86】DOM 里多出两个隐藏锚点（checkin 是 PAGE_ALIAS、review 的 group 置空）→ 只比可见页子集。',
  '  (function(){',
  '    const domVis=(n.domIds||[]).filter(function(id){return id!==' + S + 'checkin' + S + '&&id!==' + S + 'review' + S + '});',
  '    const pagesVis=(n.pagesIds||[]).filter(function(id){return id!==' + S + 'review' + S + '});',
  '    ok(' + S + 'DOM 可见页顺序 = api.PAGES 顺序（隐藏锚点除外）' + S + ',JSON.stringify(domVis)===JSON.stringify(pagesVis),{dom:domVis,pages:pagesVis});',
  '  })();'
].join('\n');
lines[i] = block;
fs.writeFileSync(p, lines.join('\n'), 'utf8');
console.log('patched');
