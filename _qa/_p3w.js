// 一次性修复（用完即删）：port7_probe 的行选择器从 .nt-li 改为表格行 tr[data-id]
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port7_probe.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');

// 1) 行选择器：v85 后行动页是表格，行是 <tr class="row … sel" data-id>
const c1 = s.split('.nt-li[data-id=').length - 1;
if (!c1) throw new Error('.nt-li[data-id= 未找到');
s = s.split('.nt-li[data-id=').join('tr[data-id=');

// 2) gotoActionList 的旧视图 key
const a2 = "api.ui.tab.action='actions'";
const b2 = "api.ui.tab.action='act_tbl'";
if (s.indexOf(a2) >= 0) s = s.split(a2).join(b2);

fs.writeFileSync(p, s, 'utf8');
console.log('替换选择器 ' + c1 + ' 处');
