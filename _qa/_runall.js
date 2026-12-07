// _qa/_runall.js —— 一把跑完全部套件并汇总（只打印每个套件的结果行，便于归档）
// 用法：node _qa/_runall.js           跑全部
//       node _qa/_runall.js mut       只跑 mut*
//       node _qa/_runall.js core      只跑核心（data/port*/v71*/v72/run）
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const Q = __dirname;
const ONLY = process.argv[2] || 'all';

// 【v94】v73.js（记账 e2e：meta/money/seed/balance/totals/views/inter 六段）随记账模块删除退役
// 【v97】routine_plan_p1.js（作息模块 e2e）随作息模块删除退役
// 【v106.3】port9.js（云同步 mock 回归）清偿后重新纳入 CORE：104 条全绿
// 【v108】habit_p1.js（档位/券池/阶梯）随该功能整体退役 —— 二元打卡由 v108_habits 覆盖
// 【v132.2】port26/port27 测的是首页“今日汇总”页签/筛选条；该区域已按产品决策移除，
//   执行台由 test/execution-desk + test/home-layout、各模块由 v90/v91/v108/v111 覆盖。
const CORE = ['data.js', 'port9.js', 'mobile_matrix.js', 'runmode_p1.js', 'brand_p1.js', 'v72.js', 'run.js', 'v71f.js', 'v71.js', 'v71b.js', 'v71n.js', 'v71s.js'];
const MUT = fs.readdirSync(Q).filter(function (f) { return /^mut\d+(_dyn)?\.js$/.test(f) })
  .sort(function (a, b) {
    const na = Number((a.match(/mut(\d+)/) || [])[1]), nb = Number((b.match(/mut(\d+)/) || [])[1]);
    if (na !== nb) return na - nb;
    return a.indexOf('_dyn') < 0 ? -1 : 1;
  });
const OTHER = fs.readdirSync(Q).filter(function (f) {
  return /\.js$/.test(f) && !/^_/.test(f) && !/^(data|v73|v72|run|v71.*|mut\d+(_dyn)?|.*_probe)\.js$/.test(f);
}).sort();

function list() {
  if (ONLY === 'mut') return MUT;
  if (ONLY === 'core') return CORE;
  if (ONLY === 'other') return OTHER;
  return CORE.concat(OTHER).concat(MUT);
}

function summarize(out) {
  const m = out.match(/(?:PASS|pass)[ :]*(\d+)\s*\/\s*(?:FAIL|fail)[ :]*(\d+)/i);
  if (m) return 'PASS ' + m[1] + ' / FAIL ' + m[2];
  const r = out.match(/结果:\s*(\d+)\s*通过\s*\/\s*(\d+)\s*失败/);
  if (r) return 'PASS ' + r[1] + ' / FAIL ' + r[2];
  const t = out.match(/BAD\s*=\s*(\d+)/);
  if (t) return 'traverse BAD=' + t[1];
  if (/条均被捕获/.test(out)) return (out.match(/(\d+)\/(\d+) 条均被捕获/) || ['', '?', '?']).slice(1, 3).join('/') + ' 变异被捕获';
  if (/处未咬合/.test(out)) return '变异未咬合 ' + (out.match(/(\d+) 处未咬合/) || [])[1];
  return '（无汇总行）';
}

const files = list();
let bad = [];
console.log('===== 待跑 ' + files.length + ' 个套件（mode=' + ONLY + '）=====\n');
files.forEach(function (f) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(Q, f)], { encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  const s = summarize(out);
  const secs = Math.round((Date.now() - t0) / 1000);
  const okk = (r.status === 0) && !/FAIL [1-9]/.test(s) && !/失败 [1-9]/.test(s) && !/未咬合/.test(s) && !/BAD=[1-9]/.test(s);
  if (!okk) bad.push(f);
  console.log((okk ? '[OK]   ' : '[BAD]  ') + f.padEnd(22) + ' ' + s + '   (' + secs + 's, exit=' + r.status + ')');
  if (!okk) {
    out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 || l.indexOf('未咬合') >= 0 || l.indexOf('[!!]') >= 0 }).slice(0, 8)
      .forEach(function (l) { console.log('        ' + l.trim().slice(0, 160)) });
  }
});
console.log('\n===== 汇总：' + (files.length - bad.length) + '/' + files.length + ' 套件通过 =====');
if (bad.length) { console.log('未通过：' + bad.join(', ')); process.exit(1) }
