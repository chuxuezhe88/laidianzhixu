// 一次性修复（用完即删）：mut33_dyn D10 锚点 + D26 expect
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'mut33_dyn.js');
let s = fs.readFileSync(p, 'utf8');
const S = String.fromCharCode(39);

const a10 = "if(DATE_F[ds]&&ds!=='entry')out.push({key:'due'";
const b10 = "if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due'";
const c10 = s.split(a10).length - 1;
if (!c10) throw new Error('D10 锚点未找到');
s = s.split(a10).join(b10);

const a26 = '[反向] 窄屏（≤820px）下账户 / 账本卡片头钮消失';
const b26 = '[反向] account / billcat / ledger 都不在 MOBILE_CREATE（手机不能新建结构）';
if (s.indexOf(a26) < 0) throw new Error('D26 expect 未找到');
s = s.split(a26).join(b26);

fs.writeFileSync(p, s, 'utf8');
console.log('patched, D10 替换 ' + c10 + ' 处');
