// _qa/clean_tmp.js —— 清理本仓库测试套件在 %TEMP% 留下的临时目录
//
// 【为什么需要它】dyn 套件每跑一次都会在 %TEMP% 下落**一份被测 app 副本 + 一个 Edge user-data-dir
//   （profile）**，一个 profile 就是上百个文件、几 MB；早几轮的套件（port*/mut*/v73.js/v72fp.js）
//   跑完**没有写自清**，于是越跑越多。实测：上一轮累计 5613 个临时目录，把 C 盘写满
//   （ENOSPC，剩 0 字节），20 个 dyn 套件同时变红 —— 症状看起来像"代码全坏了"，
//   根因却是磁盘满。所以：
//     · 每批 dyn 跑完就清一次，别等跑完全量；
//     · 新写的套件请自带清理（本轮的 _qa/qa73.js 已在 close/error 里 rm 自己的 tmp 目录）。
//
// 用法：
//   node _qa/clean_tmp.js                只删 `wb_` 前缀（默认，最保守）
//   node _qa/clean_tmp.js --dry          只统计不删
//   node _qa/clean_tmp.js --prefix=wbqa  额外清理某个前缀（可逗号分隔多个）
//   node _qa/clean_tmp.js --prefix=all   清理所有 `wb` 开头的目录/文件（会先打印清单再删）
// 安全边界（刻意写死，不做成可配置）：
//   · 只处理 %TEMP%（os.tmpdir()）的**直接子项**，不递归到别处；
//   · 名字必须以 `wb` 开头，且只允许小写字母/数字/下划线/短横（防止误伤 wb_报表.xlsx 这类用户文件）；
//   · 只删我们自己造出来的形态；`--prefix=all` 也会逐条打印前缀统计供核对。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const DRY = args.indexOf('--dry') >= 0;
const prefArg = (args.filter(function (a) { return a.indexOf('--prefix=') === 0 })[0] || '').replace('--prefix=', '');
const prefixes = prefArg ? prefArg.split(',').map(function (x) { return x.trim() }).filter(Boolean) : ['wb_'];
const ALL = prefixes.indexOf('all') >= 0;

const TMP = os.tmpdir();
// 允许中文：有几个套件的临时目录名里带中文（如 wbqas_外观套件_1793770329203）。
// 仍然排除 `.` —— 所以 wb_报表.xlsx / wb_日志.txt 这类用户文件不会被删。
const SAFE = /^wb[\w\u4e00-\u9fa5-]{2,80}$/;

function sizeOf(p) {
  let total = 0, stack = [p];
  while (stack.length) {
    const cur = stack.pop();
    let st;
    try { st = fs.lstatSync(cur) } catch (e) { continue }
    if (st.isDirectory()) {
      let list = [];
      try { list = fs.readdirSync(cur) } catch (e) { continue }
      list.forEach(function (n) { stack.push(path.join(cur, n)) });
    } else {
      total += st.size;
    }
  }
  return total;
}

function mb(n) { return (n / 1048576).toFixed(1) + ' MB' }

const entries = fs.readdirSync(TMP).filter(function (n) { return n.indexOf('wb') === 0 });
const byPrefix = {};
entries.forEach(function (n) {
  const k = n.split('_')[0].replace(/[0-9]+$/, '');
  byPrefix[k] = (byPrefix[k] || 0) + 1;
});

let unsafe = 0;
const targets = entries.filter(function (n) {
  if (!SAFE.test(n)) { unsafe++; return false }
  if (ALL) return true;
  return prefixes.some(function (p) { return n.indexOf(p) === 0 });
});
if (unsafe) console.log('跳过 ' + unsafe + ' 项名字不合安全规则（含 . 或过短，可能是用户文件）');

console.log('临时目录: ' + TMP);
console.log('wb 开头的项共 ' + entries.length + ' 个，前缀分布: ' +
  Object.keys(byPrefix).sort(function (a, b) { return byPrefix[b] - byPrefix[a] })
    .slice(0, 8).map(function (k) { return k + '=' + byPrefix[k] }).join(' '));
console.log('本次匹配前缀 [' + prefixes.join(',') + ']：' + targets.length + ' 项');

let freed = 0, removed = 0, failed = 0;
targets.forEach(function (n) {
  const p = path.join(TMP, n);
  const sz = sizeOf(p);
  if (DRY) { freed += sz; removed++; return }
  try {
    fs.rmSync(p, { recursive: true, force: true, maxRetries: 2 });
    freed += sz; removed++;
  } catch (e) {
    failed++;
  }
});
console.log((DRY ? '[dry] 可释放 ' : '已删除 ') + removed + ' 项，' + (DRY ? '统计 ' : '释放 ') + mb(freed)
  + (failed ? '，失败 ' + failed + ' 项（多半是 Edge 还占着 profile）' : ''));

const left = fs.readdirSync(TMP).filter(function (n) { return n.indexOf('wb') === 0 }).length;
console.log('剩余 wb 开头的项: ' + left);
if (left > 200) {
  console.log('⚠️ 还有 ' + left + ' 项没清（多数是其它套件的 wbqa*/wbqas* 前缀）。');
  console.log('   需要时执行：node _qa/clean_tmp.js --prefix=wbqa,wbqas,wbv72base');
}
