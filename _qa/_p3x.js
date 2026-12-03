// 一次性修复（用完即删）：port7 的「今日行动」标签已不存在 → 改用首个视图标签
'use strict';
const fs = require('fs');
const path = require('path');
const D = __dirname;
const S = String.fromCharCode(39);

// probe：取首个 vtab
let p = path.join(D, 'port7_probe.js');
let s = fs.readFileSync(p, 'utf8');
const a = "    var vt=$$('#ntPage .nt-vtab').filter(function(x){return tx(x)===" + S + "今日行动" + S + "})[0];";
const b = "    // 【v86】行动页的「今日行动」视图 v85 已删（今日行动只剩仪表盘）→ 用首个视图标签验证同一行为\n"
  + "    var vt=$$('#ntPage .nt-vtab')[0];";
if (s.indexOf(a) < 0) throw new Error('probe 锚点未找到');
s = s.split(a).join(b);
fs.writeFileSync(p, s, 'utf8');

// js：断言名
p = path.join(D, 'port7.js');
s = fs.readFileSync(p, 'utf8');
const c = "  ok('视图标签已找到（今日行动）',ps.vtabFound===true);";
const d = "  ok('视图标签已找到（首个 vtab；「今日行动」视图 v85 已删）',ps.vtabFound===true);";
if (s.indexOf(c) < 0) throw new Error('js 锚点未找到');
s = s.split(c).join(d);
fs.writeFileSync(p, s, 'utf8');
console.log('patched');
