// _qa/qa73.js —— 【v73·记账·独立终验】runner（无头 Edge）
// 与工程师的 v73.js 刻意独立：探针另写（qa73_probe.js），断言另写，用来交叉证伪。
// 用法：
//   node _qa/qa73.js                    宽屏 1440×900，跑全部宽屏段
//   node _qa/qa73.js narrow             窄屏 375×780，只跑窄屏段
//   node _qa/qa73.js --pages-dump       只导出 PAGES/GROUPS 结构（用于生成 v72 基线）
//   WIDTH=375 HEIGHT=780 node _qa/qa73.js
//   QA_APP=副本.html                    指向变异副本（qa73_mut.js 用）
//   ONLY=flow3,guard                    只跑某几段
//   RAW=1                               打印原始探针 JSON
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');
const MODE = process.argv[2] || '';
const ONLY = process.env.ONLY || '';
const WIDTH = Number(process.env.WIDTH || (MODE === 'narrow' ? 375 : 1440));
const HEIGHT = Number(process.env.HEIGHT || (MODE === 'narrow' ? 780 : 900));
const DUMP = MODE === '--pages-dump';

const FIELDS = [
  'data', 'ui', 'PAGES', 'GROUPS', 'SCHEMA', 'SYNC_TYPES', 'SYNC_DSMAP',
  'setPage', 'refreshAll', 'pageOf', 'rowsOf', 'liveList', 'findById', 'liveRec',
  'acctBalance', 'dayTotals', 'monthTotals', 'billSumBy', 'billMonthCur', 'billMonthShift',
  'parseCents', 'fmtCents', 'cellHTML', 'panelInput', 'roFieldHTML', 'fieldByKey',
  'billNewOpen', 'billSubmit', 'delRec', 'recordCreatable', 'fieldWritable',
  'mainCardAction', 'pageForDs', 'viewForDs', 'pageDsOf', 'setOverHTML',
  'jsonPanelBodyHTML', 'exportJSON', 'mobileViewOn', 'clearSample', 'billFabHTML',
  'viewBodyHTML', 'QUICK_OPTS', 'quickModalHTML', 'emptyText', 'vfilterKey',
  'renderModal', 'toast', 'openRecord', 'labelOf', 'TITLE', 'DATE_F', 'STRUCT', 'emptyData'
];
const API = 'function __qaExpose(){\n  window.__api={' +
  FIELDS.map(function (f) { return f + ':(typeof ' + f + '==="undefined"?null:' + f + ')' }).join(',\n    ') +
  '};\n  window.__qaReady=true;\n}';

let s = fs.readFileSync(APP, 'utf8');
if (s.indexOf('/* QA-EXPOSE-ANCHOR */') < 0) throw new Error('QA 锚点缺失：页面里的 QA-EXPOSE-ANCHOR 标记不见了');
s = s.replace('/* QA-EXPOSE-ANCHOR */', API + '\n/* QA-EXPOSE-ANCHOR */');

// 确定性桩：今天 = 2026-03-15 10:00（UTC+8），落在月中 → 3 天样本同月且跨不了月
const FIXED_MS = Date.UTC(2026, 2, 15, 2, 0, 0);
const STUB = '<script>(function(){' +
  'var Real=Date,FIXED=' + FIXED_MS + ';' +
  'function Fake(){' +
  '  if(!(this instanceof Fake))return Real.apply(null,arguments);' +
  '  if(arguments.length===0)return new Real(FIXED);' +
  '  return new (Function.prototype.bind.apply(Real,[null].concat(Array.prototype.slice.call(arguments))))();' +
  '}' +
  'Fake.now=function(){return FIXED};' +
  'Fake.parse=Real.parse;Fake.UTC=Real.UTC;Fake.prototype=Real.prototype;' +
  'var seed=20260315;Math.random=function(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};' +
  'window.Date=Fake;' +
  '})();<' + '/script>';
const STUB_ANCHOR = '<script>try{document.documentElement.setAttribute';
if (s.indexOf(STUB_ANCHOR) < 0) throw new Error('stub anchor not found');
s = s.replace(STUB_ANCHOR, STUB + STUB_ANCHOR);

let probeName = 'qa73_probe';
// 段的选择：窄屏与宽屏各自只跑有意义的段（窄屏跑 flow3 会把 innerWidth 假设打崩）
const sections = DUMP ? [] : (process.env.ONLY
  ? process.env.ONLY.split(',')
  : (MODE === 'narrow' ? ['narrow'] : ['money', 'flow3', 'balance2', 'accept', 'fab2', 'sidebar', 'guard', 'empty4']));
const DUMP_ONLY = MODE === '--setdump';
if (!DUMP) {
  const probe = fs.readFileSync(path.join(__dirname, probeName + '.js'), 'utf8');
  if (s.indexOf('</body>') < 0) throw new Error('</body> anchor not found');
  s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });
}

const WRITER = DUMP ? [
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__api){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var a=window.__api;',
  '      var out={pages:a.PAGES.map(function(p){return {id:p.id,label:p.label,group:p.group,keys:p.views.map(function(v){return v.key})}}),groups:a.GROUPS||[]};',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n') : [
  '(function(){',
  '  var t=0,ONLY=' + JSON.stringify(ONLY || sections.join(',')) + ';',
  '  window.__setkey=' + JSON.stringify(process.env.SETKEY || 'settings/set') + ';',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__qa73&&window.__api){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      var S=window.__qa73;',
  '      Object.keys(S).forEach(function(k){',
  '        if(ONLY&&ONLY.split(",").indexOf(k)<0)return;',
  '        try{out[k]=S[k]()}catch(e){out[k]={err:String(e&&e.message),stack:String(e&&e.stack||"").split("\\n").slice(0,5)}}',
  '      });',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },700);',
  '  }',
  '})();'
].join('\n');
s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa73x_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'),
  '--window-size=' + WIDTH + ',' + HEIGHT,
  '--virtual-time-budget=60000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '', err = '';
p.stdout.setEncoding('utf8'); p.stdout.on('data', function (d) { dom += d });
p.stderr.setEncoding('utf8'); p.stderr.on('data', function (d) { err += d });
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 420000);
p.on('error', function (e) { clearTimeout(kill); cleanup(); console.log('RUN_ERROR:' + (e.message || '')); process.exit(1) });
// ⚠️ 安全红线：每轮跑完必须清自己的临时目录（上一轮 dyn 在 %TEMP% 攒了 5613 个目录把 C 盘写满）
function cleanup() { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (e) { } }
p.on('close', function (code) {
  clearTimeout(kill);
  cleanup();
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) {
    console.log('NO_OUTPUT exit=' + code + ' len=' + dom.length + ' err=' + (err || '').slice(0, 400));
    process.exit(1);
  }
  const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  let o;
  try { o = JSON.parse(txt) } catch (e) {
    console.log('PARSE_ERR ' + e.message + '\n' + txt.slice(0, 1200)); process.exit(1);
  }
  if (process.env.RAW) console.log(JSON.stringify(o, null, 1));
  if (DUMP) {
    const target = process.env.SAVE_TO || path.join(__dirname, 'qa73_pages_now.json');
    fs.writeFileSync(target, JSON.stringify(o, null, 1), 'utf8');
    console.log('已写入 ' + target + '（页 ' + o.pages.length + ' / 视图 ' +
      o.pages.reduce(function (a, x) { return a + x.keys.length }, 0) + '）');
    process.exit(0);
  }
  report(o);
});

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (got === undefined ? '' : ' -> ' + JSON.stringify(got))) }
}
function sec(t) { console.log('===== ' + t + ' =====') }
function J(x) { return JSON.stringify(x) }
function has(str, sub) { return String(str == null ? '' : str).indexOf(sub) >= 0 }

function report(o) {
  sections.forEach(function (k) {
    if (o[k] && o[k].err) { fail++; console.log('  [FAIL] ' + k + ' 段异常 -> ' + o[k].err + ' @' + J(o[k].stack)) }
  });

  // ---------------- ① 金额 ----------------
  if (o.money && !o.money.err) {
    const m = o.money;
    sec('① 金额（页面内实测）：解析边界 / 非法拒绝 / 显示 / 累加不漂移');
    const P = m.parse || {};
    const want = { '17.68': 1768, '17.6': 1760, '17.': 1700, '0.10': 10, '0.29': 29, '0.57': 57,
      '1.13': 113, '-17.68': -1768, '\u00a51,768.00': 176800, '': '', '0': 0, '   7   ': 700 };
    const bad = Object.keys(want).filter(function (k) { return P[k] !== want[k] })
      .map(function (k) { return k + '→' + J(P[k]) + '(want ' + J(want[k]) + ')' });
    ok('9 个规定边界 + 0.29/0.57/1.13（截断类实现的杀手样本）全部命中', bad.length === 0, bad);
    ok('0.29 这类样本真的被区分：0.29*100 在浮点上是 ' + String(0.29 * 100).slice(0, 20) + '，实现给出 ' + P['0.29'],
      P['0.29'] === 29);
    const illegal = ['1.005', '1e3', '12..5', '.5', 'abc', '1.2.3', '--1', '+5', '1 2', '12.345'];
    const leaked = illegal.filter(function (k) { return P[k] !== null });
    ok('7 个非法输入（另加 +5 / "1 2" / 三位小数共 10 例）一律返回 null，不规整', leaked.length === 0,
      leaked.map(function (k) { return k + '→' + J(P[k]) }));
    ok('显示 5 例：1768→17.68 / 100→1.00 / 0→0.00 / -1768→-17.68 / 123456789→1,234,567.89',
      J(m.fmt.slice(0, 5)) === J(['17.68', '1.00', '0.00', '-17.68', '1,234,567.89']), m.fmt.slice(0, 5));
    ok('空值显示空串（空 ≠ 0），5 分 / -5 分显示 0.05 / -0.05',
      J(m.fmt.slice(5)) === J(['', '', '0.05', '-0.05']), m.fmt.slice(5));
    ok('100 笔 0.01 累加 = 100 分，显示 1.00（无浮点漂移）',
      m.sum && m.sum.cents === 100 && m.sum.text === '1.00', m.sum);
    ok('0.10 + 0.20 = 30 分显示 0.30（对照：浮点直加是 ' + (m.addTwo || {}).naive + '）',
      m.addTwo && m.addTwo.cents === 30 && m.addTwo.text === '0.30', m.addTwo);
  }

  // ---------------- ③ 流水视图 ----------------
  if (o.flow3 && !o.flow3.err) {
    const f = o.flow3;
    sec('③ 流水视图：3 天 × 2 笔的分组 / 组头 / 月合计 / 排序 / 转账排除');
    ok('3 天 → 3 个日期组', f.groupCount === 3, f.groupCount);
    ok('页头月合计：支 15.00 / 收 29.00（转账 99.99 不进合计）',
      f.headOut === '15.00' && f.headIn === '29.00', { out: f.headOut, in: f.headIn });
    ok('组头「支」= 10.00 / 4.50 / 0.50（转账日也不含 99.99）',
      J(f.groupOuts) === J(['10.00', '4.50', '0.50']), f.groupOuts);
    ok('组头「收」= 25.00 / 3.00 / 1.00', J(f.groupIns) === J(['25.00', '3.00', '1.00']), f.groupIns);
    ok('各组小计之和 = 页头月合计（15.00 / 29.00）',
      f.groupOuts.reduce(function (a, x) { return a + Number(String(x).replace(/,/g, '')) }, 0) === 15
      && f.groupIns.reduce(function (a, x) { return a + Number(String(x).replace(/,/g, '')) }, 0) === 29);
    ok('日期倒序（今天 03-15 在最上，组序 q1/q2 → q3/q4 → q5/q6）',
      J(f.groupIds) === J([['q2', 'q7', 'q1'], ['q4', 'q3'], ['q6', 'q5']]), f.groupIds);
    ok('同一天内按 time 倒序（03-15：18:00 → 12:00 转账 → 09:00）',
      J(f.groupIds[0]) === J(['q2', 'q7', 'q1']), f.groupIds[0]);
    ok('组头下方紧跟 .nt-list 行容器（分组结构真实渲染，不是纯文本）',
      f.groupNextClass.every(function (c) { return has(c, 'nt-list') }), f.groupNextClass);
    ok('新录入的一笔落在今天那一组（组内 3 → 4 笔，别组不变）',
      f.afterNewGroup0 === 4 && f.afterNewGroup1 === 2, { g0: f.afterNewGroup0, g1: f.afterNewGroup1 });
    ok('新录入 5.00 后页头「支」立刻 = 20.00（15.00+5.00，无需刷新）', f.afterNewHeadOut === '20.00', f.afterNewHeadOut);
    ok('筛到 0 条走筛选文案（不是「本月还没有流水」）',
      has(f.emptyFiltered, '没有符合筛选条件') && !has(f.emptyFiltered, '本月还没有流水'),
      String(f.emptyFiltered).slice(0, 120));
    ok('真·空数据仍显示「本月还没有流水」', has(f.emptyPlain, '本月还没有流水'),
      String(f.emptyPlain).slice(0, 120));
    ok('跨年翻月：2025-12 +1 → 2026-01 / 2026-01 −1 → 2025-12 / 2026-12 +1 → 2027-01',
      f.shiftCross === '2026-01' && f.shiftCrossBack === '2025-12' && f.shiftCross2 === '2027-01',
      { a: f.shiftCross, b: f.shiftCrossBack, c: f.shiftCross2 });
    ok('连按 18 次下月：月份恒为 01–12，不出现 2026-13',
      (f.shiftBad || []).length === 0 && f.shiftSeq.length === 18, f.shiftBad);
    ok('页头年月文案正确（2026年1月，不是 2026年13月）',
      has(f.headJan, '2026年1月'), String(f.headJan).slice(0, 80));
    console.log('  [观察] 搜索命中 0 条时的空态文案 = '
      + (has(f.emptySearch, '没有匹配「') ? '搜索专属文案（正确：把关键词回显出来）'
        : has(f.emptySearch, '没有同时符合搜索与筛选条件') ? '搜索+筛选文案（正确）'
          : has(f.emptySearch, '本月还没有流水') ? '「本月还没有流水」（与实际原因不符）' : '其它'));
  }

  // ---------------- ② 余额派生 ----------------
  if (o.balance2 && !o.balance2.err) {
    const b = o.balance2;
    sec('② 余额派生：期初 / 支出 / 删除回滚 / 转账守恒 / 跨账本');
    ok('新建账户期初 100000 分 → 余额 1,000.00（千分位是 fmtCents 的显示契约）', b.open1 === 100000 && b.open1Text === '1,000.00',
      { cents: b.open1, text: b.open1Text });
    ok('录支出 17.68 → 余额 982.32', b.afterOut === 98232 && b.afterOutText === '982.32',
      { cents: b.afterOut, text: b.afterOutText });
    ok('删掉该笔（墓碑）→ 余额精确回到 1,000.00（无残留）',
      b.afterDel === 100000 && b.afterDelText === '1,000.00' && b.delRestored === true,
      { cents: b.afterDel, text: b.afterDelText, restored: b.delRestored });
    ok('转账 100.00：转出 −10000，转入 +10000，两账户之和不变',
      b.moveDelta === 10000 && b.move.a2Text === '100.00' && b.moveConserved === true, b.move);
    ok('跨账本一致：第二账本里记收入 50.00 → 同一账户余额同样 +5000（950.00）',
      b.cross && b.cross.delta === 5000 && b.cross.afterText === '950.00', b.cross);
    ok('余额不跟月游标 / 列表筛选走（bm=1999-01 时列表 0 行、余额不变）',
      b.balanceIgnoresFilter === true && b.rowsInBm1999 === 0,
      { same: b.balanceIgnoresFilter, rows: b.rowsInBm1999 });
    ok('账户视图显示的余额与 acctBalance 同一个值（950.00 出现在渲染文本里）',
      has(b.accountViewText, '950.00'));
  }

  // ---------------- ⑥ 数据完整性 ----------------
  if (o.accept && !o.accept.err) {
    const a = o.accept;
    sec('⑥ 数据完整性：墓碑 / 概览 / 导出 / SYNC / clearSample');
    ok('宽屏删流水不弹确认（confirm 0 次）', a.delConfirmCallsWide === 0, a.delConfirmCallsWide);
    ok('宽屏删账户仍弹确认（confirm 1 次、拒绝后不墓碑）—— 既有行为不变',
      a.wideAccountConfirm && a.wideAccountConfirm.calls === 1 && a.wideAccountConfirm.ret === false,
      a.wideAccountConfirm);
    ok('删流水 = 墓碑：记录留在数组里且 deletedAt 非空',
      a.tombStillInArray === true && !!a.tombDeletedAt, { inArr: a.tombStillInArray, dt: a.tombDeletedAt });
    ok('墓碑不进 liveList / 不出现在流水列表', a.liveHasIt === false && a.flowHasIt === false,
      { live: a.liveHasIt, flow: a.flowHasIt });
    ok('墓碑打不开详情（liveRec 返回空）且不再计入月合计',
      a.liveRecNull === true && (a.monthOutBefore - a.monthOutAfter) === a.tombAmt,
      { null: a.liveRecNull, before: a.monthOutBefore, after: a.monthOutAfter, amt: a.tombAmt });
    ok('导出 JSON 可被解析（文本取自「数据中转」导出面板，与 exportJSON 同一 stringify 口径）',
      a.exportParseOk === true && !a.exportParseErr, a.exportParseErr);
    ok('导出 JSON 含 4 个记账数据集', J(a.exportKeys) === J(['accounts', 'categories', 'entries', 'ledgers']),
      a.exportKeys);
    ok('导出 JSON 里 account 记录不含任何余额 / 合计字段（现有键：' + (a.exportAccountKeys || []).join(',') + '）',
      (a.exportBalanceKeys || []).length === 0 && (a.exportAccountKeys || []).indexOf('opening') >= 0,
      a.exportBalanceKeys);
    ok('导出 JSON 里被删那条仍在且 deletedAt 非空', !!a.exportTomb, a.exportTomb);
    ok('设置页数据概览 4 行：账本/账户/分类/流水，条数与实际一致',
      J(a.overviewRows) === J(a.actualLen), { rows: a.overviewRows, actual: a.actualLen });
    ok('SYNC_TYPES 4 条 billing/* 全为 B 型', a.syncTypeCount === 4
      && Object.keys(a.syncTypes).every(function (k) { return a.syncTypes[k] === 'B' }), a.syncTypes);
    ok('SYNC_DSMAP 4 条 mapping 齐备（ledger/account/billcat/entry）',
      a.syncMapCount === 4 && a.syncMap['billing/ledgers'] === 'ledger'
      && a.syncMap['billing/accounts'] === 'account' && a.syncMap['billing/categories'] === 'billcat'
      && a.syncMap['billing/entries'] === 'entry', a.syncMap);
    ok('clearSample() 后：分类 20 / 账本 1 / 账户 2 / 流水 0（内建分类与默认账本不许被清掉）',
      J(a.afterClear) === J({ l: 1, a: 2, c: 20, e: 0 }), a.afterClear);
    ok('clearSample() 后默认账本仍在（日常账本）且 20 条内建分类 seeded=1（14 支 / 6 收）',
      a.afterClearLedgerName === '日常账本' && a.afterClearSeeded === 20
      && a.afterClearOutCats === 14 && a.afterClearInCats === 6,
      { ledger: a.afterClearLedgerName, seeded: a.afterClearSeeded, out: a.afterClearOutCats, in: a.afterClearInCats });
    ok('clearSample() 后仍能记一笔（模块未被清成空壳）',
      a.afterClearUsable && a.afterClearUsable.ret === true && a.afterClearUsable.cents === 100,
      a.afterClearUsable);
  }

  // ---------------- ④ FAB ----------------
  if (o.fab2 && !o.fab2.err) {
    const f = o.fab2;
    sec('④ FAB：四视图 / 20 页零命中 / 命中测试 / 面板遮挡 / bottom / 尺寸 / z 链');
    ok('四个视图（流水/账户/统计/账本）各有恰 1 个 FAB',
      J(f.fabPerView) === J({ flow: 1, accounts: 1, stats: 1, books: 1 }), f.fabPerView);
    ok('其余 ' + f.otherPages.checked + ' 页零命中（逐页 setPage + refreshAll 实测）',
      f.otherPages.checked === 20 && f.otherPages.bad.length === 0, f.otherPages);
    ok('FAB 挂在 #ntPage 内、不在 modal 层', f.fabInPage === true && f.fabInModal === false,
      { inPage: f.fabInPage, inModal: f.fabInModal });
    ok('触控区 ≥ 44×44px', f.fabRect && f.fabRect.w >= 44 && f.fabRect.h >= 44, f.fabRect);
    ok('bottom 落在视口下部（innerHeight − rect.bottom = ' + f.fabRect.bottomGap + 'px，没飞到顶部）',
      f.fabRect && f.fabRect.bottomGap >= 0 && f.fabRect.bottomGap <= 60 && f.fabRect.top > 0, f.fabRect);
    ok('position:fixed / z-index 55（低于侧栏 60、遮罩 80、toast 100）',
      f.fabCss && f.fabCss.pos === 'fixed' && f.fabCss.z === '55', f.fabCss);
    // 宽屏下 .nt-side 是静态栅格列（z-index:auto）；60 只在 ≤1080px 的固定抽屉形态生效，
    //   所以在宽屏这份用例里只钉「遮罩 80 / toast 100 高于 FAB 55」，侧栏 60 放到窄屏段验。
    ok('z 链实测（宽屏）：FAB ' + f.zChain.fab + ' < .modal-backdrop ' + f.hit.backdropZ
      + ' < .toast ' + f.zChain.toast + '；侧栏在宽屏是静态列（z=' + f.zChain.side + '）',
      (f.zChain.side === '60' || f.zChain.side === 'auto')
      && f.hit.backdropZ === '80' && f.zChain.toast === '100' && f.zChain.fab === '55',
      { side: f.zChain.side, backdrop: f.hit.backdropZ, toast: f.zChain.toast, fab: f.zChain.fab });
    ok('elementFromPoint：平时命中 FAB / 弹层打开时命中遮罩（不命中 FAB）/ 关掉后恢复',
      f.hit.beforeFab === true && f.hit.duringFab === false && f.hit.duringBackdrop === true
      && f.hit.afterFab === true, f.hit);
    ok('宽屏打开右侧编辑面板时 FAB display:none，关掉后恢复',
      f.panel.before !== 'none' && f.panel.inPanel === 'none' && f.panel.restored === f.panel.before,
      f.panel);
    ok('视图头没有重复的「＋ 记一笔」按钮', f.headNewBtn === 0, f.headNewBtn);
    ok('卡片头分布：flow/stats 空（noNew），accounts=「新建账户」、books=「新建账本」（P0 必须能建结构）',
      f.cardAction.flow === '' && f.cardAction.stats === ''
      && has(f.cardAction.accounts, '新建账户') && has(f.cardAction.books, '新建账本'),
      f.cardAction);
    ok('上述分布真的渲染进 DOM（不是只有纯函数返回对）',
      f.cardBtn.flow === '' && f.cardBtn.stats === ''
      && has(f.cardBtn.accounts, '新建账户') && has(f.cardBtn.books, '新建账本'), f.cardBtn);
  }

  // ---------------- ⑤ 窄屏 ----------------
  if (o.narrow && !o.narrow.err) {
    const n = o.narrow;
    sec('⑤ 窄屏（innerWidth=' + n.innerWidth + '）：写权限与删除确认分叉');
    ok('布局视口确实落在窄屏（innerWidth ≤ 820）', n.innerWidth <= 820 && n.mobile === true,
      { innerWidth: n.innerWidth, mobile: n.mobile });
    ok('z 链（窄屏抽屉形态）：FAB ' + n.zFab + ' < .nt-side ' + n.zSide,
      n.zFab === '55' && n.zSide === '60', { fab: n.zFab, side: n.zSide });
    ok('写权限：entry 可建可写；account / ledger / billcat 不可建不可写',
      n.creatable.entry === true && n.creatable.account === false && n.creatable.ledger === false
      && n.creatable.billcat === false
      && n.writable.amount === true && n.writable.cat === true && n.writable.acct === true
      && n.writable.catDir === false && n.writable.opening === false && n.writable.ledgerName === false,
      { create: n.creatable, write: n.writable });
    ok('FAB 可见可点：display≠none、≥44px、命中测试命中 FAB', n.fab.found
      && n.fab.display !== 'none' && n.fab.rect.w >= 44 && n.fab.hitFab === true,
      { display: n.fab.display, rect: n.fab.rect, hit: n.fab.hitFab, tag: n.fab.hitTag });
    ok('点 FAB → 「记一笔」弹层出现', n.fab.modalOpen === true);
    ok('窄屏新建流水成功，存的是整数分 1234', n.newOnNarrow
      && n.newOnNarrow.saveRet === true && n.newOnNarrow.cents === 1234, n.newOnNarrow);
    ok('窄屏改金额成功（20.00 落库并出现在列表）', n.edit
      && n.edit.amount === 2000 && n.edit.shown === '20.00' && n.edit.inList === true, n.edit);
    ok('窄屏删流水弹确认（confirm 1 次）且真的墓碑化',
      n.delEntry && n.delEntry.calls === 1 && !!n.delEntry.deletedAt, n.delEntry);
    ok('窄屏不能删账户（recordCreatable 拦住，confirm 一次都不弹、记录未墓碑）',
      n.delAccount && n.delAccount.ret === false && n.delAccount.calls === 0 && n.delAccount.deletedAt === '',
      n.delAccount);
    ok('账户视图窄屏无新建钮（DOM 0 个 + mainCardAction 空 + 文案不出现「新建账户」）',
      n.accNewBtn === 0 && n.accCardAction === '' && n.accHasNewText === false,
      { dom: n.accNewBtn, action: n.accCardAction, text: n.accHasNewText });
    ok('窄屏「快速新增」面板里没有结构配置类型（account / ledger / billcat / entry 共 0 个，面板 '
      + n.quickCount + ' 类）',
      (n.quickStruct || []).length === 0 && n.quickCount >= 14, { ds: n.quickDs, hit: n.quickStruct });
    ok('账本视图窄屏无新建钮（DOM 0 个 + mainCardAction 空 + 文案不出现「新建账本」）',
      n.bookNewBtn === 0 && n.bookCardAction === '' && n.bookHasNewText === false,
      { dom: n.bookNewBtn, action: n.bookCardAction, text: n.bookHasNewText });
  }

  // ---------------- ⑦ 侧栏 / 既有页面 ----------------
  if (o.sidebar && !o.sidebar.err) {
    const b = o.sidebar;
    sec('⑦ 侧栏与既有页面不受影响');
    ok('GROUPS 只有末位新增「生活」，前四组一字未改',
      J(b.groups) === J(['成长', '角色', '内容', '系统', '生活']), b.groups);
    ok('侧栏渲染出的分组顺序一致（DOM 里 .nav-label 依次为 成长/角色/内容/系统/生活）',
      J(b.navLabels) === J(['成长', '角色', '内容', '系统', '生活']), b.navLabels);
    ok('「记账」在最末（nav-link 序列最后一个 data-page = billing）',
      b.lastNavPage === 'billing' && b.billingLinkFound === true && has(b.billingLinkText, '记账'),
      { last: b.lastNavPage, text: b.billingLinkText });
    ok('点侧栏「记账」→ ui.page = billing', b.pageAfterClick === 'billing', b.pageAfterClick);
    ok('页数 21 / 视图数 55', b.pageCount === 21 && b.viewCount === 55,
      { pages: b.pageCount, views: b.viewCount });
    ok('三处守恒：pageForDs(action)=home / pageForDs(habitlog)=checkin / viewForDs(action).newDef().status=待办',
      b.pageForAction === 'home' && b.pageForHabitlog === 'checkin' && b.defActionStatus === '待办',
      { action: b.pageForAction, habitlog: b.pageForHabitlog, status: b.defActionStatus });
    // 与冻结的 v72 页序基线逐页比对（基线由 --pages-dump 跑 v72 备份生成）
    const basePath = path.join(__dirname, 'v72_pages.json');
    if (fs.existsSync(basePath)) {
      const base = JSON.parse(fs.readFileSync(basePath, 'utf8'));
      const idsNow = b.pageIds;
      const idsBase = base.pages.map(function (x) { return x.id });
      const extra = idsNow.filter(function (x) { return idsBase.indexOf(x) < 0 });
      ok('既有 20 页的 id 与顺序逐字不变（多出的只能是 billing，且在末位）',
        J(idsNow.slice(0, 20)) === J(idsBase) && J(extra) === J(['billing']),
        { now: idsNow, base: idsBase });
      const baseKeys = {};
      base.pages.forEach(function (x) { baseKeys[x.id] = x.keys });
      const diffs = [];
      idsBase.forEach(function (id, i) {
        const mine = String(b.pageViewKeys[i] || '').split(':');
        if (mine[0] !== id || mine[1] !== baseKeys[id].join(',')) diffs.push(id + ' 期望 ' + baseKeys[id].join(',') + ' 实测 ' + mine[1]);
      });
      ok('既有 20 页每个页内的视图 key 与顺序也逐字不变', diffs.length === 0, diffs);
    } else {
      ok('v72 页序基线存在（_qa/v72_pages.json）', false, basePath);
    }
  }

  // ---------------- ① 保存钮 / billSubmit 第二道防线 ----------------
  if (o.guard && !o.guard.err) {
    const g = o.guard;
    sec('① 保存钮禁用态 + billSubmit 直调（绕过 DOM disabled 的反向验证）');
    ok('打开弹层金额为空 → disabled=true', g.btn.initial === true, g.btn.initial);
    ok('填 17.68 → disabled=false', g.btn.onFilled === false, g.btn.onFilled);
    ok('从 17.68 清空 → 必须回到 disabled=true（最容易漏的一条）', g.btn.backToEmpty === true, g.btn.backToEmpty);
    ok('金额 0 / 1.005 → disabled=true', g.btn.onZero === true && g.btn.onInvalid === true, g.btn);
    ok('禁用时金额框下方有提示文案（初始 ' + J((g.btn.initialHint || '').slice(0, 12)) + '）',
      (g.btn.initialHint || '').length > 0 && (g.btn.hintEmpty || '').length > 0, g.btn);
    ok('切换 disabled 不夺焦点（焦点仍在金额框）', g.btn.focusAfter === true, g.btn.focusAfter);
    ok('【第二道防线】脚本直调 billSubmit：空 / 0 / 1.005 / abc / -5 一律拒绝（记录数不变、弹层不关）',
      g.empty.grew === 0 && g.zero.grew === 0 && g.invalid.grew === 0 && g.alpha.grew === 0
      && g.neg.grew === 0 && g.empty.ret === false && g.invalid.ret === false && g.invalid.stillOpen === true,
      { empty: g.empty, zero: g.zero, invalid: g.invalid, alpha: g.alpha, neg: g.neg });
    ok('合法金额直调成功：写 1768 分、日期=今天（2026-03-15）、外键已落',
      g.move.ret === true && g.savedCents === 1768 && g.savedDate === '2026-03-15' && g.savedCat === true,
      { ret: g.move.ret, cents: g.savedCents, date: g.savedDate, cat: g.savedCat });
    ok('保存后弹层自动关闭', g.modalClosed === true);
    // 三处显示**逐字**一致：把三处真正渲染出来的字符串各抓一次再比对（不是"包含子串"）
    [['100', '1.00'], ['1768', '17.68'], ['0', '0.00']].forEach(function (pair) {
      const d = g['disp' + pair[0]];
      ok('amount=' + pair[0] + '：表格「' + (d && d.cellText) + '」/ 编辑器「' + (d && d.panelVal)
        + '」/ 只读「' + (d && d.roText) + '」三处逐字相同 = ' + pair[1],
        d && d.cellText === pair[1] && d.panelVal === pair[1] && d.roText === pair[1], d);
    });
    // 三处显示一致（表格 / 编辑器 / 手机只读）—— 用 100 分（1.00 元）区分实现
    ['100', '1768', '0'].forEach(function (k) {
      const v = g['show' + k];
      const want = k === '100' ? '1.00' : (k === '1768' ? '17.68' : '0.00');
      ok('amount=' + k + ' 在表格 / 编辑器 / 只读三处都显示 ' + want,
        v && v.fmt === want && has(v.cell, want) && has(v.panel, want) && has(v.ro, want),
        v && { fmt: v.fmt, cell: has(v.cell, want), panel: has(v.panel, want), ro: has(v.ro, want) });
    });
    ok('100 分不会被显示成 "1"（fmtCents 与 String(v/100) 的区分样本）',
      g.show100 && has(g.show100.cell, '1.00') && !/>1</.test(g.show100.cell), g.show100 && g.show100.cell);
  }

  // ---------------- 空态四态（emptyText 在 42 个视图上生效） ----------------
  if (o.empty4 && !o.empty4.err) {
    const e = o.empty4;
    sec('空态文案：搜索 / 筛选 / 合并 / 无搜索无筛选 / 转义（42 个既有视图逐字锚）');
    ok('① 无 ds 视图（统计）＋搜索词 → **逐字返回 fallback**（不得说"匹配"，清空搜索也不会变）',
      e.statNoDsIsFallback === true, e.statNoDs);
    ok('① 渲染级：统计视图在「空数据 + 有搜索词」时显示「本月还没有流水，先记一笔再来看统计。」，且不含「匹配」',
      has(e.statRender, '本月还没有流水，先记一笔再来看统计。') && !has(e.statRender, '匹配'),
      String(e.statRender).slice(-120));
    ok('② 有 ds 视图（流水）＋搜索词＋零结果 → 搜索文案，含关键词「zzzz」，且**不含**原 fallback',
      has(e.flowSearch, '没有匹配「zzzz」') && !has(e.flowSearch, e.flowFallback), e.flowSearch);
    ok('② 搜索词前后空白被 trim（"  zzzz  " 与 "zzzz" 文案相同）',
      e.flowSearchTrimmed === e.flowSearch, { a: e.flowSearch, b: e.flowSearchTrimmed });
    ok('② 只有筛选（无搜索）→ 筛选文案，且不含「匹配」这一搜索态用语',
      has(e.flowFilter, '没有符合筛选条件') && !has(e.flowFilter, '匹配'), e.flowFilter);
    ok('② 搜索＋筛选同时 → 合并文案，含「搜索」「筛选」两个词，且与「只有筛选」的文案不同',
      has(e.flowBoth, '搜索') && has(e.flowBoth, '筛选') && e.flowBoth !== e.flowFilter, e.flowBoth);
    ok('③ 无搜索无筛选 → **逐字**返回 fallback（' + J(e.flowFallback) + '）',
      e.flowPlain === e.flowFallback, e.flowPlain);
    ok('③ 既有 ' + (e.sentinel || []).length + ' 个视图逐个传入哨兵 fallback，全部逐字原样返回（不是只对流水成立）',
      (e.sentinelBad || []).length === 0 && (e.sentinel || []).length >= 18,
      e.sentinelBad);
    ok('④ 搜索词转义：`<b>&"x` → 输出含 `&lt;b&gt;`，且不含裸 `<b>`',
      has(e.flowEsc, '&lt;b&gt;') && !has(e.flowEsc, '<b>'), e.flowEsc);
    ok('④ 账户视图（同样有 ds）＋搜索 → 也走搜索文案（不是只给流水特判）',
      has(e.accSearch, '没有匹配「qq」'), e.accSearch);
    console.log('  [实录] 无ds+搜索      : ' + e.statNoDs);
    console.log('  [实录] 有ds+搜索+0条  : ' + e.flowSearch);
    console.log('  [实录] 只筛选        : ' + e.flowFilter);
    console.log('  [实录] 搜索+筛选     : ' + e.flowBoth);
    console.log('  [实录] 无搜索无筛选  : ' + e.flowPlain);
    console.log('  [实录] 转义          : ' + e.flowEsc);
  }

  sec('汇总');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}
