// 一次性修复（用完即删）：port25 期望值对齐 v77/v85（按行/字符串处理，不用混合正则）
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, 'port25.js');
const S = String.fromCharCode(39);
let s = fs.readFileSync(p, 'utf8');
function must(c, m) { if (!c) throw new Error(m) }

// —— 1. PAGES_TOP 整块替换 ——
const aTop = s.indexOf('  const PAGES_TOP=[');
const bTop = s.indexOf('  const GROWTH=[');
must(aTop >= 0 && bTop > aTop, 'PAGES_TOP 块边界未找到');
const newTop = [
  '  // 【v86】DOM 序列 = 19 个可见页 + billing + 两个隐藏锚点（review 的 group 置空、checkin 走 PAGE_ALIAS）。',
  '  const PAGES_TOP=[' + S + 'home' + S + ',' + S + 'action' + S + ',' + S + 'focus' + S + ',' + S + 'task' + S + ',' + S + 'habit' + S + ',' + S + 'routine' + S + ',' + S + 'level' + S + ',' + S + 'report' + S + ',',
  '    ' + S + 'countdown' + S + ',' + S + 'quality' + S + ',' + S + 'achieve' + S + ',' + S + 'ending' + S + ',' + S + 'library' + S + ',' + S + 'knowledge' + S + ',' + S + 'qa' + S + ',' + S + 'content' + S + ',' + S + 'media' + S + ',' + S + 'settings' + S + ',',
  '    ' + S + 'billing' + S + ',' + S + 'checkin' + S + ',' + S + 'review' + S + '];',
  '  // 逐页点击只跑**有侧栏入口**的页（review 无入口、checkin 是别名锚点）。',
  '  const CLICKABLE=PAGES_TOP.filter(function(id){return id!==' + S + 'checkin' + S + '&&id!==' + S + 'review' + S + '});',
  ''
].join('\n');
s = s.slice(0, aTop) + newTop + s.slice(bTop);

// —— 2. GROWTH / GROWTH_LABELS ——
const aG = s.indexOf('  const GROWTH=[');
const bG = s.indexOf('  const GROWTH_LABELS=[');
must(aG >= 0 && bG > aG, 'GROWTH 块边界');
s = s.slice(0, aG)
  + '  const GROWTH=[' + S + 'action' + S + ',' + S + 'focus' + S + ',' + S + 'task' + S + ',' + S + 'habit' + S + ',' + S + 'routine' + S + ',' + S + 'level' + S + ',' + S + 'report' + S + ',' + S + 'countdown' + S + '];\n'
  + s.slice(bG);
const aL = s.indexOf('  const GROWTH_LABELS=[');
const bL = s.indexOf('  const DS_EXPECT={');
must(aL >= 0 && bL > aL, 'GROWTH_LABELS 块边界');
s = s.slice(0, aL)
  + '  const GROWTH_LABELS=[' + S + '行动' + S + ',' + S + '专注' + S + ',' + S + '任务' + S + ',' + S + '习惯' + S + ',' + S + '作息' + S + ',' + S + '关卡' + S + ',' + S + '复盘' + S + ',' + S + '倒数纪念日' + S + '];\n'
  + s.slice(bL);

// —— 3. DS_EXPECT ——
const dsFix = [
  [S + 'habit/habits' + S, S + 'habit/hab_tbl' + S],
  [S + 'action/logs' + S, S + 'action/act_logs' + S],
  [S + 'level/board' + S, S + 'level/lvl_tbl' + S],
  [S + 'quality/attrs' + S, S + 'quality/qua_tbl' + S],
  [S + 'ending/board' + S, S + 'ending/end_tbl' + S]
];
let ds = 0;
dsFix.forEach(function (pr) { if (s.indexOf(pr[0]) >= 0) { s = s.split(pr[0]).join(pr[1]); ds++; } });
must(ds === 5, 'DS_EXPECT 只改了 ' + ds + ' 条');

// —— 4. 数字与措辞 ——
const pairs = [
  [S + '成长组 10 页 id 顺序精确' + S, S + '成长组 8 页 id 顺序精确（checkin 已并入 action、review 无侧栏入口）' + S],
  [S + '成长组 10 个 label = 行动/打卡/番茄钟/任务/习惯/作息/关卡/复盘/校准区/倒数纪念日' + S,
   S + '成长组 8 个 label = 行动/专注/任务/习惯/作息/关卡/复盘/倒数纪念日' + S],
  [S + 'SCHEMA 数据集全量输出（28 个）' + S, S + 'SCHEMA 数据集全量输出（29 个）' + S],
  ['pf.count===28', 'pf.count===29']
];
pairs.forEach(function (pr) { if (s.indexOf(pr[0]) >= 0) s = s.split(pr[0]).join(pr[1]); });

// —— 5. 退役三条（按整行替换）——
const RET = [
  "  ok('校准区紧邻倒数纪念日之前（成长组倒数第二）',n.reviewLastGrowth===true,n.growthIds);",
  "  ok('checkin 徽标存在',!!(b.checkin&&b.checkin.has),b.checkin);",
  "  ok('checkin 徽标 DOM = sideBadge 重算值',!!b.checkin&&b.checkin.dom===b.checkin.expect,{dom:b.checkin&&b.checkin.dom,exp:b.checkin&&b.checkin.expect});"
];
const NOTE = [
  '  // 【v86 退役】review 的 group 已置空（入口在设置页），侧栏里不存在「校准区在成长组倒数第二」。',
  '  // 【v86 退役】checkin 页已并入 action，无独立徽标。',
  ''
];
RET.forEach(function (line, i) {
  must(s.indexOf(line) >= 0, '退役行未找到：' + line.slice(0, 40));
  s = s.split(line).join(NOTE[i]);
});

// —— 6. 徽标总数 ≥ 2 → ≥ 1 ——
const old1 = "  ok('徽标总数 ≥ 2（action/checkin 均在位，未串位）',b.cntNodes>=2,b.cntNodes);";
const new1 = "  ok('徽标总数 ≥ 1（action 在位，未串位）',b.cntNodes>=1,b.cntNodes);";
must(s.indexOf(old1) >= 0, '徽标总数行未找到');
s = s.split(old1).join(new1);

// —— 7. 逐页点击改用 CLICKABLE ——
s = s.split('PAGES_TOP.every(function(id)').join('CLICKABLE.every(function(id)');
s = s.split('PAGES_TOP.forEach(function(id){').join('CLICKABLE.forEach(function(id){');
s = s.split("ok('20 个入口全部可点（nav-link 存在）'").join("ok('19 个可见入口全部可点（nav-link 存在）'");

fs.writeFileSync(p, s, 'utf8');
console.log('patched port25');
