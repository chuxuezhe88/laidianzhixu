// _qa/v73.js —— 【v73·记账】行为回归 runner（无头 Edge）
// 覆盖：数据契约 / 金额换算 / 种子与清空示例 / 余额与合计口径 / 四渲染器与分派 /
//       记一笔弹层闭环 / 删除确认分叉 / 手机白名单 / 筛选维度 / dir 不可改防线。
// 用法：node _qa/v73.js            跑全部段
//       node _qa/v73.js views      只跑某段（meta/money/seed/balance/totals/views/inter）
//       RAW=1                     打印原始探针 JSON
//       QA_APP=副本.html           指向变异副本（mut33_dyn 用）
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');
const ONLY = process.argv[2] || '';

// 暴露面：一律 `typeof X==='undefined'?null:X`（同一份 runner 要能跑在阶段副本上）
const FIELDS = [
  'data', 'ui', 'PAGES', 'STRUCT', 'SCHEMA', 'TITLE', 'TITLEFN', 'DATE_F', 'GROUPS', 'IC',
  'SYNC_TYPES', 'SYNC_DSMAP', 'VFILTER_EXTRA', 'QUICK_OPTS', 'MOBILE_WRITE', 'MOBILE_CREATE',
  'SET_KEYS', 'BILL_CATS_OUT', 'BILL_CATS_IN', 'BILL_DIRS',
  'refreshAll', 'setPage', 'pageOf', 'curView', 'rowsOf', 'liveList', 'dsList', 'findById',
  'emptyData', 'seed', 'clearSample', 'normalize', 'touch', 'uid', 'todayStr', 'addDays',
  'fieldByKey', 'fieldOpts', 'labelOf', 'recTitle', 'setOverHTML', 'quickAddHTML',
  'parseCents', 'fmtCents', 'money', 'acctBalance', 'dayTotals', 'monthTotals', 'billSumBy',
  'billMonthCur', 'billDefaultAcct', 'billDefaultLedger', 'billCatOptsFor',
  'billflowHTML', 'accountBalHTML', 'billstatHTML', 'booksHTML', 'viewBodyHTML', 'viewDesc',
  'cellHTML', 'panelInput', 'roFieldHTML', 'billFieldVal', 'billNewHTML', 'billSubmit', 'billNewOpen',
  'billFabHTML', 'billflowHTML', 'accountBalHTML', 'billstatHTML', 'booksHTML',
  'mainCardAction', 'pageDsOf', 'vfilterDimsOf', 'recordCreatable', 'mobileViewOn', 'isMobileShell', 'delRec',
  'renderModal', 'openModal', 'detailFits'
];
const API = 'function __qaExpose(){\n  window.__api={' +
  FIELDS.map(function (f) { return f + ':(typeof ' + f + '==="undefined"?null:' + f + ')' }).join(',\n    ') +
  '};\n  window.__qaReady=true;\n}';

let s = fs.readFileSync(APP, 'utf8');
if (s.indexOf('/* QA-EXPOSE-ANCHOR */') < 0) throw new Error('QA 锚点缺失：页面里的 QA-EXPOSE-ANCHOR 标记不见了');
s = s.replace('/* QA-EXPOSE-ANCHOR */', API + '\n/* QA-EXPOSE-ANCHOR */');

// 确定性桩：uid/Math.random 与「现在时刻」固定，保证 seed 的 id 与日期在多次 run 里一致
const FIXED_MS = 1767232800000;   // 2026-01-01 10:00（UTC+8）
const STUB = '<script>(function(){' +
  'var Real=Date,FIXED=' + FIXED_MS + ';' +
  'function Fake(){' +
  '  if(!(this instanceof Fake))return Real.apply(null,arguments);' +
  '  if(arguments.length===0)return new Real(FIXED);' +
  '  return new (Function.prototype.bind.apply(Real,[null].concat(Array.prototype.slice.call(arguments))))();' +
  '}' +
  'Fake.now=function(){return FIXED};' +
  'Fake.parse=Real.parse;Fake.UTC=Real.UTC;Fake.prototype=Real.prototype;' +
  'var seed=20260101;Math.random=function(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};' +
  'window.Date=Fake;' +
  '})();<' + '/script>';
// 【v84】首帧脚本开头已变成读偏好（不再是 document.documentElement.setAttribute 打头），
//   锚点改到新的稳定前缀：变量名 TK 是这条脚本的标识。
const STUB_ANCHOR = '<script>try{var TK=';
if (s.indexOf(STUB_ANCHOR) < 0) throw new Error('stub anchor not found');
s = s.replace(STUB_ANCHOR, STUB + STUB_ANCHOR);

const probe = fs.readFileSync(path.join(__dirname, 'v73_probe.js'), 'utf8');
if (s.indexOf('</body>') < 0) throw new Error('</body> anchor not found');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const WRITER = [
  '(function(){',
  '  var t=0;var ONLY=' + JSON.stringify(ONLY) + ';',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v73probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      var S=window.__v73probe;',
  '      Object.keys(S).forEach(function(k){',
  '        if(ONLY&&ONLY!==k)return;',
  '        try{out[k]=S[k]()}catch(e){out[k]={err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}',
  '      });',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },700);',
  '  }',
  '})();'
].join('\n');
s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa73_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=60000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '', err = '';
p.stdout.setEncoding('utf8'); p.stdout.on('data', function (d) { dom += d });
p.stderr.setEncoding('utf8'); p.stderr.on('data', function (d) { err += d });
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 420000);
p.on('error', function (e) { clearTimeout(kill); console.log('RUN_ERROR:' + (e.message || '')); process.exit(1) });
p.on('close', function (code) {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT exit=' + code + ' len=' + dom.length + ' err=' + (err || '').slice(0, 400)); process.exit(1) }
  const txt = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  let o; try { o = JSON.parse(txt) } catch (e) { console.log('PARSE_ERR ' + e.message + '\n' + txt.slice(0, 1200)); process.exit(1) }
  if (process.env.RAW) console.log(JSON.stringify(o, null, 1));
  report(o);
});

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (got === undefined ? '' : ' -> ' + JSON.stringify(got))) }
}
function sec(t) { console.log('===== ' + t + ' =====') }
function J(x) { return JSON.stringify(x) }

function report(o) {
  ['meta', 'money', 'seed', 'balance', 'totals', 'views', 'inter'].forEach(function (k) {
    if (!o[k]) return;
    if (o[k].err) { fail++; console.log('  [FAIL] ' + k + ' 段异常 -> ' + o[k].err + ' @' + J(o[k].stack)) }
  });

  // ---------- ① 数据契约 ----------
  if (o.meta && !o.meta.err) {
    const m = o.meta;
    sec('① 数据契约：STRUCT / SCHEMA / TITLE / DATE_F / SYNC / 概览 / 标签');
    ok('STRUCT.groups.billing 精确为 ledgers/accounts/categories/entries（entries 最后）',
      J(m.structKeys) === J(['ledgers', 'accounts', 'categories', 'entries']), m.structKeys);
    ok('billing 是第 12 个分组（顺序无关侧栏，但结构表只加不改）', m.structAll.length === 12, m.structAll);
    ok('emptyData 后 4 个数据集均为空数组',
      m.emptyData.l === 0 && m.emptyData.a === 0 && m.emptyData.c === 0 && m.emptyData.e === 0, m.emptyData);
    ok('4 个 SCHEMA 条目齐备', J(m.schemaKeys) === J(['ledger', 'account', 'billcat', 'entry']), m.schemaKeys);
    ok('entry 字段含 amount/dir/date/categoryId/accountId/toAccountId/ledgerId/src',
      ['date', 'time', 'dir', 'amount', 'categoryId', 'accountId', 'toAccountId', 'ledgerId', 'note', 'src']
        .every(function (k) { return (m.schemaFields.entry || []).indexOf(k) >= 0 }), m.schemaFields.entry);
    ok('account 字段含 opening/tail/kind', ['name', 'tail', 'kind', 'opening', 'note']
      .every(function (k) { return (m.schemaFields.account || []).indexOf(k) >= 0 }), m.schemaFields.account);
    ok('全库 type:\'money\' 恰 2 处（entry.amount / account.opening）',
      J(m.moneyTypes) === J(['account.opening', 'entry.amount']), m.moneyTypes);
    ok('TITLE 三键 + TITLEFN.entry 派生', m.title.ledger === 'name' && m.title.account === 'name'
      && m.title.billcat === 'name' && m.title.hasEntryFn === true, m.title);
    ok('DATE_F.entry === date', m.dateF === 'date', m.dateF);
    ok('SYNC_TYPES 四条 billing 全为 B 型',
      ['billing/ledgers', 'billing/accounts', 'billing/categories', 'billing/entries']
        .every(function (k) { return m.syncTypes[k] === 'B' }), m.syncTypes);
    ok('SYNC_DSMAP 四条 mapping 齐备（漏登=冲突副本取名失败）',
      m.syncMap['billing/ledgers'] === 'ledger' && m.syncMap['billing/accounts'] === 'account'
      && m.syncMap['billing/categories'] === 'billcat' && m.syncMap['billing/entries'] === 'entry', m.syncMap);
    ok('内建分类 14 支出 / 6 收入', m.catCounts.out === 14 && m.catCounts.in === 6, m.catCounts);
    ok('支出分类名与 PRD B-06 逐字一致',
      J(m.catNamesOut) === J(['餐饮', '交通', '购物', '居住', '医疗', '娱乐', '学习', '人情', '通讯', '水电', '宠物', '旅行', '数码', '其他']), m.catNamesOut);
    ok('收入分类名与 PRD B-06 逐字一致',
      J(m.catNamesIn) === J(['工资', '奖金', '兼职', '理财', '红包', '其他']), m.catNamesIn);
    ok('全部内建分类图标都取自既有 IC（不自造图标名）', m.iconsOk === true);
    ok('数据概览含「账本/账户/分类/流水」四行',
      ['账本', '账户', '分类', '流水'].every(function (k) { return m.overview.indexOf('>' + k + '<') >= 0 }),
      ['账本', '账户', '分类', '流水'].filter(function (k) { return m.overview.indexOf('>' + k + '<') < 0 }));
    ok('labelOf(entry,dir,out/in/move) = 支出/收入/转账（别处不显示原始英文值）',
      m.labelDir.out === '支出' && m.labelDir.in === '收入' && m.labelDir.move === '转账', m.labelDir);
    ok('labelOf(billcat,dir,out) = 支出（两处共用同一词表）', m.labelDir.catOut === '支出', m.labelDir);
    ok('QUICK_OPTS 不含 entry（14 类通用面板不塞流水）', m.quickHasEntry === false);
    ok('流水不进「标题速建」（quickAddHTML 返回空）', m.quickSkipEntry === true, m.quickSkipEntry);
    ok('P0 零新增 settings 键：emptyData.settings 与 SET_KEYS 交集外无 billing 键',
      (m.setKeys || []).every(function (k) { return (m.emptySettings || []).indexOf(k) >= 0 })
      && (m.emptySettings || []).every(function (k) { return /bill/i.test(k) === false }), { set: m.setKeys, empty: m.emptySettings });
    ok('recTitle(entry) 由分类名 + 金额派生（不显示原始 id）',
      m.titleFnEntry.indexOf(' · ') > 0 && m.titleFnEntry.indexOf('17.68') > 0, m.titleFnEntry);
  }

  // ---------- ② 金额换算 ----------
  if (o.money && !o.money.err) {
    const m = o.money;
    sec('② 金额：parseCents / fmtCents（整数分唯一口径）');
    ok('parseCents 15 例全部命中（含 1.005/1e3/12..5/.5 必须被拒）',
      (m.parseBad || []).length === 0, m.parseBad);
    ok('parseCents(\'¥1,768.00\') === 176800（1,768.00 元 = 176800 分，不是 1768）',
      (m.parse || []).filter(function (x) { return x.in === '\u00a51,768.00' })[0].got === 176800,
      (m.parse || []).filter(function (x) { return x.in === '\u00a51,768.00' })[0]);
    ok('fmtCents 5 例：1768→17.68 / 100→1.00 / 0→0.00 / -1768→-17.68 / 123456789→1,234,567.89',
      J(m.fmt) === J(['17.68', '1.00', '0.00', '-17.68', '1,234,567.89']), m.fmt);
    ok('空值显示为空串（空 ≠ 0）', J(m.fmtEmpty) === J(['', '', '']), m.fmtEmpty);
    ok('往返一致（0.01/0.10/17.68/999999999.99/-0.05）', (m.roundTrip.bad || []).length === 0, m.roundTrip.all);
    ok('100 笔 0.01 求和 = 100 分（显示 1.00，无浮点漂移）',
      m.sum100.cents === 100 && m.sum100.text === '1.00', m.sum100);
    ok('既有死函数 money(n) 仍在且未被改动（作用在元、无小数位）',
      m.moneyFnUntouched === '¥1,768', m.moneyFnUntouched);
  }

  // ---------- ③ 种子 / 清空示例 ----------
  if (o.seed && !o.seed.err) {
    const m = o.seed;
    sec('③ 种子与「清空示例数据」：内建分类/账本不可被清掉');
    ok('种子：1 账本 / 2 账户 / 20 分类 / 3 流水',
      m.seedLens.l === 1 && m.seedLens.a === 2 && m.seedLens.c === 20 && m.seedLens.e === 3, m.seedLens);
    ok('账本/账户/分类**不带** sample 标记（它们是功能不是示例）',
      m.seedSample.l === 0 && m.seedSample.a === 0 && m.seedSample.c === 0, m.seedSample);
    ok('示例流水**带** sample 标记（可被「清空示例数据」清掉）', m.seedSample.e === 3, m.seedSample);
    ok('20 条内建分类全部 seeded=1', m.seededFlag === 20, m.seededFlag);
    ok('种子金额全是整数分（100000 / 1768 / 450 / 1500000）',
      m.allInt === true && m.opening[0] === 100000 && J(m.amounts.slice().sort(function (a, b) { return a - b })) === J([450, 1768, 1500000]),
      { int: m.allInt, opening: m.opening, amounts: m.amounts });
    ok('分类方向 14 out / 6 in', m.catDirs.out === 14 && m.catDirs.in === 6, m.catDirs);
    ok('3 条示例流水的 ledgerId / accountId 都能在父表里命中（无孤儿外键）', m.idsLinked === true);
    ok('clearSample 后：分类 20 / 账本 1 / 账户 2 / 流水 0（模块立刻可用）',
      m.afterClear.c === 20 && m.afterClear.l === 1 && m.afterClear.a === 2 && m.afterClear.e === 0, m.afterClear);
  }

  // ---------- ④ 余额口径 ----------
  if (o.balance && !o.balance.err) {
    const m = o.balance;
    sec('④ 余额：acctBalance 全量派生（不跟筛选、不写回）');
    ok('种子期初 = 100000 分（1000.00 元）', m.base === 100000, m.base);
    ok('种子余额与手工核算一致（opening + Σin − Σout）', m.seedMatch === true, { got: m.seedBal, want: m.manual });
    ok('记一笔 17.68 支出 → 余额 −1768 分', m.afterOutDelta === -1768, m.afterOutDelta);
    ok('删掉该笔 → 余额精确回到原值（无累计漂移）', m.delRestored === true, { after: m.afterDel, base: m.seedBal });
    ok('转账 100.00：转出 −10000 / 转入 +10000 / 两账户之和守恒',
      m.moveOutDelta === 10000 && m.moveInDelta === 10000 && m.sumConserved === true, m.move);
    ok('跨账本一致：在第二个账本记 50.00 收入 → 同一账户余额同样 +5000',
      m.crossLedgerOk === true, m.crossLedger);
    ok('余额不随月游标（ui.bm）变化（不跟列表筛选走）', m.bmIndepent === true, m.balanceAfterBm);
  }

  // ---------- ⑤ 合计口径 ----------
  if (o.totals && !o.totals.err) {
    const m = o.totals;
    sec('⑤ 合计：dayTotals / monthTotals / billSumBy（move 一律不计）');
    ok('monthTotals 支出 = 1300（转账 9999 不计入）', m.monthOutNoMove === true, m.month);
    ok('monthTotals 收入 = 2500（转账不计入）', m.monthInNoMove === true, m.month);
    ok('dayTotals 分 2 组且按日期**降序**', m.dayCount === true && m.dayDesc === true, m.days);
    ok('日小计正确（3-01：收 2500 支 1000）', m.dayD1 && m.dayD1.in === 2500 && m.dayD1.out === 1000, m.dayD1);
    ok('没有任何一天的 out 被转账污染', m.dayNoMove === true);
    ok('billSumBy 按分类求和 = 支出总额 1300', m.sumOut === 1300, m.byCat);
    ok('100 笔 0.01 → monthTotals.out === 100 分', m.tinyOut === 100 && m.tinyText === '1.00',
      { out: m.tinyOut, text: m.tinyText });
    ok('空数组合计为 {in:0,out:0}', m.emptyTotals && m.emptyTotals.in === 0 && m.emptyTotals.out === 0, m.emptyTotals);
    ok('脏值（空串 / 非数字）不产生 NaN', m.dirtyTotals && m.dirtyTotals.isNum === true && m.dirtyTotals.out === 0, m.dirtyTotals);
    ok('dayTotals([]) 返回空数组', J(m.dayEmpty) === '[]', m.dayEmpty);
  }

  // ---------- ⑥ 渲染与分派 ----------
  if (o.views && !o.views.err) {
    const m = o.views;
    sec('⑥ 四渲染器 + viewBodyHTML 分派顺序 + FAB');
    ok('记账页存在且恰 4 个视图 flow/accounts/stats/books',
      m.pageExists === true && J(m.viewKeys) === J(['flow', 'accounts', 'stats', 'books']), m.viewKeys);
    ok('四个视图 type 分别为 billflow/accountBal/billstat/books',
      J(m.viewTypes) === J(['billflow', 'accountBal', 'billstat', 'books']), m.viewTypes);
    ok('侧栏 GROUPS 追加「生活」且前四组一字未改',
      J(m.groupOrder) === J(['成长', '角色', '内容', '系统', '生活']), m.groupOrder);
    ok('4 个视图都真渲染出 HTML（非空）',
      ['flow', 'accounts', 'stats', 'books'].every(function (k) { return m.rendered[k] && m.rendered[k].len > 40 }),
      m.rendered);
    ok('4 个视图渲染无 undefined / NaN / [object Object]',
      ['flow', 'accounts', 'stats', 'books'].every(function (k) { return (m.dirty[k] || []).length === 0 }), m.dirty);
    ok('4 个视图 <div> 自平衡',
      ['flow', 'accounts', 'stats', 'books'].every(function (k) { return m.divBal[k] === 0 }), m.divBal);
    ok('viewDesc 四个新 type 都有文案',
      ['flow', 'accounts', 'stats', 'books'].every(function (k) { return (m.viewDesc[k] || '').length > 6 }), m.viewDesc);
    ok('viewBodyHTML 的 4 条新分支**全部**在末条 return tblHTML(v) 之前（顺序型）',
      m.dispatchBeforeTail === true && m.tailIndex > 0, { idx: m.dispatchIndex, tail: m.tailIndex });
    ok('金额在表格 / 编辑器 / 手机只读三处显示逐字相同',
      m.amountSame === true, m.amountShow);
    ok('空流水 → 走 emptyText 空态（含「记一笔」指路）',
      m.emptyFlow.indexOf('class="empty"') >= 0 && m.emptyFlow.indexOf('记一笔') >= 0, String(m.emptyFlow).slice(0, 160));
    ok('默认排序 = 日期降序（最近的在最上面）', m.descOrder && m.descOrder.ok === true, m.descOrder);
    ok('用户显式排序时渲染器让位（否则工具栏「排序」是假控件）',
      m.vcfgSortWins && m.vcfgSortWins.hasErr === false && m.vcfgSortWins.rendered > 0, m.vcfgSortWins);
    // 【v73·复核修正】三处入口各司其职，不是"四个都空"：
    ok('卡片头分布正确：flow/stats 为空，accounts=「新建账户」，books=「新建账本」',
      m.cardAction && m.cardAction.flow === '' && m.cardAction.stats === ''
      && m.cardAction.accounts.indexOf('新建账户') >= 0
      && m.cardAction.books.indexOf('新建账本') >= 0, m.cardAction);
    // 【v73·复核补】移动壳下这两个「结构配置」的钮必须自动消失（只读横幅代替），
    //   而**流水**仍可新建（entry 在 MOBILE_CREATE 里）—— 两个方向都要咬。
    //   【v80】判据已从「窗口宽度」改成「宿主」：窄窗的桌面用户不该被夺走写权限，
    //     所以这条改为「移动壳 + 窄屏」两个条件同时成立，才是真机语义。
    ok('[反向] 移动壳下账户 / 账本卡片头钮消失，流水仍可新建、FAB 仍在',
      m.mobileCardBtn && m.mobileCardBtn.mobileOn === true && m.mobileCardBtn.shellOn === true
      && m.mobileCardBtn.accountCreatable === false
      && m.mobileCardBtn.ledgerCreatable === false
      && m.mobileCardBtn.accountBtn === '' && m.mobileCardBtn.booksBtn === ''
      && m.mobileCardBtn.entryCreatable === true
      && (m.mobileCardBtn.fab || '').indexOf('billnew') >= 0, m.mobileCardBtn);
    // 【P1 绊索】统计视图现在**不吃** ui.search（billStatRows → liveList，不是 rowsOf）。
    //   这不是"特性断言"，是**当前语义的事实锚**：一旦有人改成 rowsOf，这条会红，
    //   提醒他同时改 6856 的「都是转账」文案（否则搜索态会显示「没有匹配「x」的记录」而记录明明在）。
    ok('[P1 已知] 统计视图不受 ui.search 影响（搜与不搜输出逐字相同）——改这条须同改 6856 转账文案',
      m.statSearch && m.statSearch.err === undefined
      && m.statSearch.sameWithSearch === true
      && m.statSearch.statsTextHasSearchWords === false, m.statSearch);
    ok('上述分布是真的渲染进了 DOM（不是只有纯函数返回对）',
      m.cardBtnText && m.cardBtnText.flow === '' && m.cardBtnText.stats === ''
      && m.cardBtnText.accounts.indexOf('新建账户') >= 0
      && m.cardBtnText.books.indexOf('新建账本') >= 0, m.cardBtnText);
    ok('#ntPage 内恰 1 个 FAB（data-act="billnew"）', m.fabCount === 1, m.fabCount);
    ok('FAB 挂在 #ntPage 内、不在 modal 层', m.fabInPage === true && m.fabInsideModal === false);
    // 【v73·复核】闸门在 bodyHTML(p.id)：四个视图**都要**有 FAB（挂 billflowHTML 里就只剩流水有）
    ok('四个视图各有恰 1 个 FAB（切到账户/统计/账本仍有录入入口）',
      ['flow', 'accounts', 'stats', 'books'].every(function (k) { return m.fabPerView[k] === 1 }), m.fabPerView);
    ok('[反向] 其余 ' + ((m.fabOtherPages || {}).checked) + ' 页真的零命中（逐页 setPage + refreshAll 实测）',
      m.fabOtherPages && m.fabOtherPages.bad.length === 0, m.fabOtherPages);
    // display 的计算值具体是 flex 还是 inline-flex 由浏览器归一，不作判据 ——
    //   判据是「打开面板前不是 none、打开时是 none、关掉后回到"不是 none"」
    ok('宽屏打开右侧编辑面板时 FAB 被隐藏（display:none），关面板后恢复',
      m.fabHiddenInPanel && m.fabHiddenInPanel.before !== 'none'
      && m.fabHiddenInPanel.inPanel === 'none' && m.fabHiddenInPanel.restored === m.fabHiddenInPanel.before,
      m.fabHiddenInPanel);
    ok('FAB 真的落在视口下部（bottom 兜底生效，没因 env() 失效飞到顶部）',
      m.fabBottom && m.fabBottom.boxSizingOk === true && m.fabBottom.bottomGap >= 0 && m.fabBottom.bottomGap <= 60,
      m.fabBottom);
    // z 序声明的比较无法证明"真的被遮住" → 用 elementFromPoint 做命中测试
    ok('弹层打开时 FAB 被遮罩盖住（命中测试：遮罩在上、FAB 不可点），关掉后恢复可点',
      m.fabHitUnderModal && m.fabHitUnderModal.beforeFab === true
      && m.fabHitUnderModal.duringFab === false && m.fabHitUnderModal.duringBackdrop === true
      && m.fabHitUnderModal.afterFab === true, m.fabHitUnderModal);
    ok('FAB 触控区 ≥ 44×44px', m.fabRect && m.fabRect.w >= 44 && m.fabRect.h >= 44, m.fabRect);
    ok('FAB 是 position:fixed 且 z-index 55（低于侧栏 60 / 弹层 80）',
      m.fabCss && m.fabCss.pos === 'fixed' && m.fabCss.z === '55', m.fabCss);
    ok('[反向] 非记账页不出现 FAB', m.fabOnHome === 0, m.fabOnHome);
    ok('[反向] 视图头不再有「＋ 记一笔」按钮（裁决 2：换成真 FAB）', m.headNewBtn === 0, m.headNewBtn);
  }

  // ---------- ⑦ 交互 ----------
  if (o.inter && !o.inter.err) {
    const m = o.inter;
    sec('⑦ 记一笔闭环 / 删除确认分叉 / 手机白名单 / 筛选维度 / dir 防线');
    ok('MOBILE_WRITE.entry === \'*\'（手机可改全部字段）', m.mobileWrite.entry === '*', m.mobileWrite);
    ok('[反向] account / billcat / ledger 都不在 MOBILE_WRITE（结构配置仍只读）',
      m.mobileWrite.account === 'MISSING' && m.mobileWrite.billcat === 'MISSING' && m.mobileWrite.ledger === 'MISSING', m.mobileWrite);
    ok('MOBILE_CREATE.entry === 1', m.mobileCreate.entry === 1, m.mobileCreate);
    ok('[反向] account / billcat / ledger 都不在 MOBILE_CREATE（手机不能新建结构）',
      m.mobileCreate.account === false && m.mobileCreate.billcat === false && m.mobileCreate.ledger === false, m.mobileCreate);
    ok('流水筛选维度 = dir,accountId,categoryId（**不含** due）',
      J(m.dimsEntry) === J(['dir', 'accountId', 'categoryId']), m.dimsEntry);
    ok('账户筛选维度含 kind（通用「类型」维度，自动出现）', (m.dimsAccount || []).indexOf('kind') >= 0, m.dimsAccount);
    ok('分类筛选维度 = dir', J(m.dimsBillcat) === J(['dir']), m.dimsBillcat);
    ok('[反向] 任务视图仍含 due（排除 entry 不能把别的 ds 一起关掉）',
      (m.dimsTask || []).indexOf('due') >= 0, m.dimsTask);
    ok('[反向] VFILTER_EXTRA.entry 不含 ledgerId（账本是页级弹层，两套状态会打架）',
      m.extraHasLedgerId === false, m.extraHasLedgerId);
    ok('「记一笔」弹层可打开', m.modalOpen === true);
    ok('金额是弹层的第一焦点（自动聚焦）', m.modalAmountFirst === 'FOCUSED', m.modalAmountFirst);
    ok('支出表单只列支出方向分类（按 dir 过滤，14 项）',
      m.modalCatFiltered && m.modalCatFiltered.n === 14, m.modalCatFiltered);
    // 【v73·复核修正】保存钮必须真的 disabled（PRD B-02 判据④），三段状态都要到位
    ok('保存钮初始禁用（打开弹层时金额为空）', m.saveDisabled && m.saveDisabled.initial === true, m.saveDisabled);
    ok('填 17.68 后保存钮启用（disabled=false）', m.saveDisabled && m.saveDisabled.onValid === false, m.saveDisabled);
    ok('从 17.68 清空 → 又变回禁用（最容易漏的一条）',
      m.saveDisabled && m.saveDisabled.backToEmpty === true, m.saveDisabled);
    ok('金额 0 / 1.005 时同样禁用',
      m.saveDisabled && m.saveDisabled.onZero === true && m.saveDisabled.onInvalid === true, m.saveDisabled);
    ok('打开弹层时（还没敲键盘）金额框下方就有提示文案',
      m.saveDisabled && (m.saveDisabled.initialHint || '').length > 0, m.saveDisabled && m.saveDisabled.initialHint);
    ok('禁用时金额框仍有提示文案', m.saveDisabled && m.saveDisabled.hintOnEmpty.length > 0, m.saveDisabled && m.saveDisabled.hintOnEmpty);
    ok('实时切换不夺焦点（改完 disabled 后焦点仍在金额框）',
      m.saveDisabled && m.saveDisabled.focusKept === true);
    ok('金额为空时保存被拒（记录数不变、弹层不关）【第二道防线】', m.saveEmptyRejected === true);
    ok('金额为 0 时保存被拒', m.saveZeroRejected === true);
    ok('金额非法（1.005）时保存被拒', m.saveInvalidRejected === true);
    ok('只填金额即可保存成功（其余取默认值）', m.saveOk === true);
    ok('保存的金额是整数分 1768（不是 17.68 浮点）', m.saveCents === 1768, m.saveCents);
    ok('保存的日期 = 今天', typeof m.saveDate === 'string' && m.saveDate.length === 10, m.saveDate);
    ok('保存后分类 / 账户 / 账本默认值已落到外键上', m.saveCatLinked === true);
    ok('保存后弹层自动关闭', m.modalClosed === true);
    ok('保存后列表立刻出现该笔（17.68）', m.listHasIt === true);
    ok('宽屏删除 entry **不弹**确认（confirm 调用 0 次）', m.confirmSeq && m.confirmSeq.wideEntry === 0, m.confirmSeq);
    ok('宽屏删除 account 仍弹确认（既有行为不变）', m.confirmSeq && m.confirmSeq.wideAccount === 1, m.confirmSeq);
    ok('金额非法输入 → 控件还原到 data-last 原值（不是清空）',
      m.fieldVal && m.fieldVal.bad.ret === null && m.fieldVal.bad.value === '17.68', m.fieldVal && m.fieldVal.bad);
    ok('金额合法输入 → 返回整数分并刷新 data-last',
      m.fieldVal && m.fieldVal.good.ret === 1230 && m.fieldVal.good.last === '1230', m.fieldVal && m.fieldVal.good);
    ok('金额清空 → 返回空串（空 ≠ 0）', m.fieldVal && m.fieldVal.empty.ret === '', m.fieldVal && m.fieldVal.empty);
    ok('空金额在表格里显示 —（不显示 0.00）',
      String(m.cellEmpty).indexOf('—') >= 0 && String(m.cellEmpty).indexOf('0.00') < 0, m.cellEmpty);
    ok('billcat.dir 创建后不可改（改了也不生效，且不报错）【billFieldVal 兜底】',
      m.dirGuard && m.dirGuard.before === 'out' && m.dirGuard.after === 'out' && m.dirGuard.ret === 'out', m.dirGuard);
    // 【v73·复核】主防线在 onChange：端到端发真实 change 事件（不是直接调函数）
    ok('端到端：已定方向的分类改方向被拦下，数据不变**且控件回弹**',
      m.dirGuardE2E && m.dirGuardE2E.after === 'out' && m.dirGuardE2E.shown === 'out', m.dirGuardE2E);
    ok('[反向] 新建分类（方向为空）能正常写入 —— 否则"创建后不可改"退化成"根本选不了"',
      m.dirGuardNew && m.dirGuardNew.written === 'in' && m.dirGuardNew.shown === 'in', m.dirGuardNew);
    ok('记账页 pageDsOf = entry（卡片头/页头口径一致）', m.pageDsOf === 'entry', m.pageDsOf);
  }

  sec('汇总');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}
