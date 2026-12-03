// _qa/p0_silentcatch.js —— 空 catch 收口的守卫（静态，不起浏览器）
//
// 为什么要有它：存量曾有 45 处 `catch(e){}`（含 promise 的 `.catch(function(){})`）。
//   它们的共同后果是「界面正常、数据没写成、谁都不知道」。收口之后规矩只有两条：
//     · 意外失败 → safe(ctx,fn) / pushErr(ctx,e)  —— 留全文进错误环
//     · 预期失败 → note(ctx)                      —— 只聚合计数，避免把错误环刷满噪音
//   唯一的例外是首帧脚本（先于主 IIFE 执行，note/safe 还不存在），必须带「允许静默」标记。
//
// 判定（4 条）：
//   ① 产物里不存在「没有标记的空 catch」
//   ② 首帧脚本那条例外仍在，且带标记（防有人把标记连代码一起删掉后"顺手"留个空 catch）
//   ③ note() 已落地并被使用（≥15 处）—— 防止"收口"变成"把日志代码删掉"
//   ④ pushErr() 在数据路径上真实使用（≥8 处）
//
// 退出码：0 通过 / 1 失败。进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const s = fs.readFileSync(APP, 'utf8');

function lineOf(idx) {
  const a = s.lastIndexOf('\n', idx) + 1;
  const b = s.indexOf('\n', idx);
  return s.slice(a, b < 0 ? s.length : b);
}

// ① 同步 try/catch 的空体
const reSync = /catch\s*\([A-Za-z0-9_$]*\)\s*\{\s*\}/g;
// ①b promise 的空体：.catch(function(){}) / .catch(function (err) { })
const reProm = /\.catch\s*\(\s*function\s*\(\s*[A-Za-z0-9_$]*\s*\)\s*\{\s*\}\s*\)/g;

let bare = [];
let marked = 0;
for (const re of [reSync, reProm]) {
  let m;
  while ((m = re.exec(s))) {
    const line = lineOf(m.index);
    if (line.indexOf('允许静默') >= 0) marked++;
    else bare.push(line.trim().slice(0, 100));
  }
}

const noteUses = (s.match(/note\('/g) || []).length;
const pushUses = (s.match(/pushErr\('/g) || []).length;

const checks = [
  ['① 不存在无标记的空 catch', bare.length === 0, bare.slice(0, 5)],
  ['② 首帧脚本的静默例外带标记', marked >= 1, { marked }],
  ['③ note() 已落地且被使用 ≥15 处', /function note\(ctx\)/.test(s) && noteUses >= 15, { noteUses }],
  ['④ pushErr() 在数据路径上使用 ≥8 处', pushUses >= 8, { pushUses }],
];

let bad = 0;
for (const [name, pass, extra] of checks) {
  if (!pass) bad++;
  console.log((pass ? '  [PASS] ' : '  [FAIL] ') + name + (extra ? '  → ' + JSON.stringify(extra) : ''));
}
console.log('  说明：note=预期失败聚合计数；pushErr/safe=意外失败留全文；例外仅首帧脚本');
console.log('===== 结果: ' + (checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
process.exit(bad ? 1 : 0);
