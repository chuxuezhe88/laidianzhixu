// _qa/v74.js —— 【v74·桌面小组件快照】行为回归 runner（无头 Edge）
// 覆盖：信封与四卡 / 金额整数分 / 不跟 UI 状态 / 倒计时 2-29 / 作息三态 / 推送与去重 /
//       宿主缺失与宿主抛错 / 单卡隔离 / 体积上限。
// 用法：node _qa/v74.js            跑全部段
//       node _qa/v74.js push       只跑某段
//       RAW=1                     打印原始探针 JSON
//       QA_APP=副本.html           指向变异副本
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');
const ONLY = process.argv[2] || '';

const FIELDS = [
  'data', 'ui', 'todayStr', 'addDays', 'liveList', 'findById', 'clearSample', 'refreshAll',
  'monthTotals', 'dayTotals', 'acctBalance',
  'billRowsOfMonth', 'billDayTotals', 'acctBalanceAll', 'openActionCount',
  'routineDaySlots', 'routineSlotNow', 'anniversaryNearest', 'cdTargetOf', 'cdSortKey',
  'widgetSnapshot', 'widgetPublish', 'widgetHost', 'wstr'
];
const API = 'function __qaExpose(){\n  window.__api={' +
  FIELDS.map(function (f) { return f + ':(typeof ' + f + '==="undefined"?null:' + f + ')' }).join(',\n    ') +
  '};\n  window.__qaReady=true;\n}';

let s = fs.readFileSync(APP, 'utf8');

// 暴露口插在 boot 之前（锚点与 v73 同形，必须在 tryReconnect();\n} 之前完成替换）
// 调用点：boot 尾部（v73 用同一锚点，新加的 widgetPublish 必须插在它之前，否则这里会失配）
const callAnchor = '  tryReconnect();\n}';
if (s.indexOf(callAnchor) < 0) throw new Error('boot tail anchor not found');
s = s.replace(callAnchor, '  tryReconnect();\n  __qaExpose();\n}');

// 确定性桩：固定「现在」与随机序列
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
// 【v86】首帧脚本已改为「先读主题偏好再落属性」（v84 颜色三态），旧锚点失效 → 与 v73 同步
const STUB_ANCHOR = '<script>try{var TK=';
if (s.indexOf(STUB_ANCHOR) < 0) throw new Error('stub anchor not found');

// 假宿主必须在 boot **之前**注入，才能捕到启动时那一次推送
const HOST = '<script>(function(){window.__pushes=[];' +
  'window.WBWidget={publish:function(x){window.__pushes.push(String(x))}};})();<' + '/script>';
s = s.replace(STUB_ANCHOR, STUB + HOST + STUB_ANCHOR);

const probe = fs.readFileSync(path.join(__dirname, 'v74_probe.js'), 'utf8');
if (s.indexOf('</body>') < 0) throw new Error('</body> anchor not found');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const WRITER = [
  '(function(){',
  '  var t=0;var ONLY=' + JSON.stringify(ONLY) + ';',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v74probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      var S=window.__v74probe;',
  '      Object.keys(S).forEach(function(k){',
  '        if(ONLY&&ONLY!==k)return;',
  '        try{out[k]=S[k]()}catch(e){out[k]={err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}',
  '      });',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },900);',
  '  }',
  '})();'
].join('\n');
s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa74_' + Date.now());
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
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 300000);
p.on('error', function (e) { clearTimeout(kill); console.log('RUN_ERROR:' + (e.message || '')); process.exit(1) });
p.on('close', function (code) {
  clearTimeout(kill);
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (e) { }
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
  ['meta', 'money', 'indep', 'cd', 'routine', 'push', 'host', 'isolation', 'wire'].forEach(function (k) {
    if (!o[k]) return;
    if (o[k].err) { fail++; console.log('  [FAIL] ' + k + ' 段异常 -> ' + o[k].err + ' @' + J(o[k].stack)) }
  });

  if (o.meta && !o.meta.err) {
    const m = o.meta;
    sec('① 信封与四卡');
    ok('widgetSnapshot 返回对象且 v === 1', m.isObj === true && m.v === 1, m.v);
    ok('generatedAt 是正整数毫秒', m.hasGen === true);
    ok('date 形如 YYYY-MM-DD、time 形如 HH:MM', m.dateOk === true && m.timeOk === true);
    ok('四卡键齐备（billing/today/routine/countdown）',
      J(m.keys) === J(['billing', 'countdown', 'date', 'generatedAt', 'routine', 'time', 'today', 'v']), m.keys);
    ok('billing / today / routine 三卡都算出了对象', m.cards.billing && m.cards.today && m.cards.routine, m.cards);
    ok('countdown 要么是对象要么是 null（不许 undefined）',
      m.cards.countdown === 'obj' || m.cards.countdown === 'null', m.cards.countdown);
  }

  if (o.money && !o.money.err) {
    const m = o.money;
    sec('② 金额：一律整数分，且与既有汇总同源');
    ok('5 个金额字段全是整数（不是浮点、不是字符串）', m.ints === true, m.billing);
    ok('monthOut/monthIn 与 monthTotals(billRowsOfMonth(本月)) 逐个相等', m.match === true,
      { got: { out: m.billing.monthOut, in: m.billing.monthIn, to: m.billing.todayOut, ti: m.billing.todayIn }, want: { out: m.wantOut, in: m.wantIn, to: m.wantTodayOut, ti: m.wantTodayIn } });
    ok('balance 与 acctBalanceAll() 相等（跨账本、跨月）', m.balanceMatch === true,
      { got: m.billing.balance });
    ok('topAcct 要么 null，要么 name 截断在 24 字符内', m.topOk === true, m.billing.topAcct);
  }

  if (o.indep && !o.indep.err) {
    const m = o.indep;
    sec('③ 不跟 UI 状态（翻月 / 搜索都不许改变快照）');
    ok('ui.bm 翻到 2020-01 后，快照的 month 仍是今天所在月',
      m.monthBefore === m.monthAfter && /^\d{4}-\d{2}$/.test(String(m.monthAfter)), m);
    ok('翻月后 monthOut 不变（没有跟着列表走）', m.outBefore === m.outAfter, m);
    ok('搜索 zzzzzz 后 todayOut 不变', m.todayOutBefore === m.todayOutAfter, m);
    ok('搜索 zzzzzz 后 actions 不变（没走 rowsOf）', m.actBefore === m.actAfter, m);
  }

  if (o.cd && !o.cd.err) {
    const m = o.cd;
    sec('④ 倒计时：每年折算 / 2-29 平年 / after');
    ok('能找到最近一条纪念日', m.found === true, m);
    ok('2/29 的「每年」在平年退到 02-28（不是 03-01）',
      String(m.next).slice(5) === '02-28', m.next);
    ok('nextDate 不早于今天（已折算到未来）', String(m.next) >= m.today, { next: m.next, today: m.today });
    ok('after 是「再下一次」且晚于 nextDate', typeof m.after === 'string' && m.after > m.next, { next: m.next, after: m.after });
    ok('快照里的 countdown.nextDate 与纯函数一致', m.cardNext === m.next, { card: m.cardNext, fn: m.next });
  }

  if (o.routine && !o.routine.err) {
    const m = o.routine;
    sec('⑤ 作息：进行中 / 下一个 / 已结束');
    ok('08:05 落在 08:00-08:20 → state=running 且 current 是「晨间」',
      m.runState === 'running' && m.runTitle === '晨间', { s: m.runState, t: m.runTitle });
    ok('running 时 next 指向下一条（23:00）', m.runNextStart === '23:00', m.runNextStart);
    ok('12:00 → state=upcoming 且 next.start=23:00', m.midState === 'upcoming' && m.midNextStart === '23:00',
      { s: m.midState, n: m.midNextStart });
    ok('upcoming 的 inMin = 剩余分钟（12:00 → 23:00 = 660）', m.midInMin === 660, m.midInMin);
    ok('23:50 今日已无后续 → state=done 且 next 指向明天',
      m.afterState === 'done' && m.afterHasCur === false && String(m.afterNextDate) > '2026-01-01',
      { s: m.afterState, d: m.afterNextDate });
  }

  if (o.push && !o.push.err) {
    const m = o.push;
    sec('⑥ 推送：启动就推 / 内容不变不重推 / 变了才推');
    ok('boot 时已推送至少 1 次（冷启动首帧就有快照）', m.boot >= 1, m.boot);
    ok('数据没变 → 再调 publish 不重推（去重生效）', m.again === m.settle, { settle: m.settle, again: m.again });
    ok('加了一笔流水 → 重推一次', m.changed === m.settle + 1, { settle: m.settle, changed: m.changed });
    ok('删掉那笔 → 再推一次（去重不会把真实变化吞掉）', m.restored === m.settle + 2, { settle: m.settle, restored: m.restored });
    ok('宿主收到的最后一包 === 当前快照（推的是同一份，不是半截）', m.sameAsCurrent === true,
      { last: m.lastLen, cur: m.curLen });
  }

  if (o.host && !o.host.err) {
    const m = o.host;
    sec('⑦ 宿主缺失 / 宿主抛错');
    ok('没有宿主时静默返回（不抛）', m.silent === true, m);
    ok('宿主 publish 抛异常时也不外泄（保存链不受影响）', m.throwSafe === true, m);
  }

  if (o.isolation && !o.isolation.err) {
    const m = o.isolation;
    sec('⑧ 单卡隔离');
    ok('账户数据被打坏时，整包仍返回对象', m.gotObj === true, m);
    ok('只有 billing 变 null，today / routine 不受牵连',
      m.billing === false && m.today === true && m.routine === true, m);
  }

  if (o.wire && !o.wire.err) {
    const m = o.wire;
    sec('⑨ 体积');
    ok('快照体积 < 2 KB（超了说明有人往里塞列表）', m.under2k === true, m.len);
  }

  sec('汇总');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}
