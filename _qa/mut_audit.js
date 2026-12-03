// _qa/mut_audit.js —— 【变异自证的总审计】别再用 `grep ✅` 数套件绿不绿
//
// 为什么需要它（这是踩过的真坑）：
//   · 每个 mutNN.js 在**每个变异体**上都会打一行 `…  ✅ 目标断言已捕获`；
//   · 于是当某个变异**锚点缺失 / 构造失败**时，日志里照样满是 ✅ ——
//     用 `grep ✅ | wc -l` 之类的统计会把红套件算成绿（报出"54/54"，实际是 51/54）。
//   · 汇总行（`N 处未咬合`）在 `tail -3` 里还可能被截断，更看不见。
//   · 唯一可靠的两个信号：**进程退出码**，以及本脚本显式打出的
//     `❌ 锚点缺失：<套件>:<变异 id>`。
//
// 【v86·代际分层】为什么要有 LEGACY 表：
//   v85 删掉「五形态」（VMODES/ui.vmode/modeHTML）、把 12 个模块的视图 key 全部改成
//   「页前缀_key」、并把属性面板并入页头。v5x–v7x 期写的 30 个套件因此大面积断链：
//   有的锚点是 `ui.vmode[k]=m`（已删），有的探针引用 `qualityHTML`（已删），
//   有的变异体找 `checkin` 页（v77 已并入 action）。
//   这些**不是代码回归**，是套件过时。混在一起看的后果是：真正的回归被 30 个红淹没，
//   门禁事实上失效（"反正一直是红的"）。
//   所以分三段：有效 / 已知断链（待重建，不阻塞）/ 新增断链（必须红）。
//
//   ⚠️ 使用纪律：
//     1) LEGACY **只许缩小**。修好一个就从表里删一行，并把它移进「有效」。
//     2) 加新条目必须在 note 里写清「失效原因 + 何时重建」，且不得把**新增回归**塞进来。
//     3) `--strict` 把 LEGACY 也当红跑（重建批次用），等价于旧行为。
//
// 用法：node _qa/mut_audit.js                  跑全部 mut*.js（约 9 分钟）
//       node _qa/mut_audit.js mut26 mut35     只跑指定套件（前缀匹配）
//       node _qa/mut_audit.js --strict        已知断链也计入失败
// 退出码：0 = 无新增断链；1 = 有新增断链 / 非 LEGACY 套件红。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const DIR = __dirname;

// ——— 已知断链（v85 体系变更导致的套件过时）———
// 失效原因分类：
//   A = 锚点漂移（视图 key 改名 / 行文本变化）→ 可直接修
//   B = 探针依赖已删函数/字段（qualityHTML、checkin 页、acttoday 双处…）→ 需改探针
//   C = 测的特性已整体删除（形态 / 身体数据 / 独立打卡页）→ 应重写靶心或退役
const LEGACY = {
  // 【v86·P1/P2/P3 全部完成】原 29 条已知断链已全部重建并移出本表。
  //   保留空表与整套机制：将来若再发生「体系级改动导致老套件大面积失配」，
  //   把失配套件登记在这里（写清 A/B/C 原因），门禁只认「新增断链」。
  //   ⚠️ 纪律不变：只许缩小；加条目必须写明失效原因与重建批次。
};

const strict = process.argv.indexOf('--strict') >= 0;
const only = process.argv.slice(2).filter(function (x) { return x.charAt(0) !== '-' });
let files = fs.readdirSync(DIR).filter(function (f) { return /^mut.*\.js$/.test(f) && f !== 'mut_audit.js' }).sort(function (a, b) {
  const na = Number((a.match(/mut(\d+)/) || [])[1] || 0), nb = Number((b.match(/mut(\d+)/) || [])[1] || 0);
  return na - nb || (a.indexOf('_dyn') - b.indexOf('_dyn'));
});
if (only.length) files = files.filter(function (f) { return only.some(function (o) { return f.indexOf(o) >= 0 }) });

const MISS_RE = /(变异锚点缺失|锚点缺失|源串找不到|构造失败)/;
const ID_RE = /(?:（([A-Z]\d+)）|\[!!\]\s*([A-Z]\d+)|：([A-Z]\d+)|锚点缺失：[^:]+:([A-Z]\d+))/;

const rows = [];
files.forEach(function (f) {
  const r = spawnSync(process.execPath, [path.join(DIR, f)], { encoding: 'utf8', timeout: 300000, maxBuffer: 16 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  const lines = out.split('\n');
  const missLines = lines.filter(function (l) { return MISS_RE.test(l) });
  const ids = [];
  missLines.forEach(function (l) {
    const m = l.match(ID_RE);
    if (m) { const id = m[1] || m[2] || m[3] || m[4]; if (id && ids.indexOf(id) < 0) ids.push(id) }
  });
  const sum = (lines.filter(function (l) { return /变异自证:/.test(l) }).pop() || '').trim();
  const okRun = (r.status === 0 && missLines.length === 0);
  rows.push({ f: f, status: r.status, ids: ids, miss: missLines, sum: sum, ok: okRun });
});

const okRows = rows.filter(function (x) { return x.ok });
const legacyRows = rows.filter(function (x) { return !x.ok && LEGACY[x.f] !== undefined });
const newBad = rows.filter(function (x) { return !x.ok && LEGACY[x.f] === undefined });

okRows.forEach(function (x) { console.log('  ✅ ' + x.f + '  ' + (x.sum || 'exit=0')) });

if (legacyRows.length) {
  console.log('\n  —— 已知断链（v85 体系变更导致套件过时；不阻塞，但只许缩小）——');
  legacyRows.forEach(function (x) {
    console.log('  ⏳ ' + x.f + '  [' + LEGACY[x.f] + ']  exit=' + x.status);
  });
}

if (newBad.length) {
  console.log('\n  —— 新增断链（不在 LEGACY 表里，必须修）——');
  newBad.forEach(function (x) {
    console.log('  ❌ ' + x.f + '  exit=' + x.status);
    if (x.ids.length) x.ids.forEach(function (id) { console.log('      ❌ 锚点缺失：' + x.f + ':' + id) });
    x.miss.slice(0, 3).forEach(function (l) { console.log('      ↳ ' + l.replace(/\s+/g, ' ').trim().slice(0, 150)) });
  });
}

const bad = strict ? rows.length - okRows.length : newBad.length;
console.log('\n===== 变异套件总审计 =====');
console.log('  套件 ' + rows.length + ' 个：有效 ' + okRows.length
  + ' / 已知断链 ' + legacyRows.length
  + ' / 新增断链 ' + newBad.length + (bad ? '  ❌' : '  ✅'));
if (legacyRows.length && !strict) {
  console.log('  口径：新增断链才算失败。重建批次请跑 --strict（已知断链一并计入）。');
}
if (bad) console.log('  口径提醒：不要用 grep ✅ 数绿 —— 每个变异体都会打 ✅，锚点缺失时也一样。');
process.exit(bad ? 1 : 0);
