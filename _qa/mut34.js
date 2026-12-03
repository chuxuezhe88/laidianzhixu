// _qa/mut34.js —— 【v74·桌面小组件快照】静态变异自证（跑 data.js，秒级）
// 目的：证明 data.js 里 v74 新增的断言真的在守东西。改不红 = 断言是假的或等价变异体。
// 用法：node _qa/mut34.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 70));
  return src.split(from).join(to);
}

const mutations = [
  { n: 'M1 快照把分换成元（monthOut: mt.out/100）',
    apply: function (src) { return rep(src, 'return {month:m,monthOut:mt.out,monthIn:mt.in,', 'return {month:m,monthOut:mt.out/100,monthIn:mt.in,') },
    expect: ['S3 快照体内零 fmtCents / toFixed / 乘除 100'] },

  { n: 'M2 快照改读 ui.bm（用户翻到 8 月，主屏卡片就显示 8 月支出）',
    apply: function (src) { return rep(src, 'var mt=monthTotals(billRowsOfMonth(m));', 'var mt=monthTotals(billRowsOfMonth(billMonthCur()));') },
    expect: ['S2 快照体内**零** rowsOf / billMonthCur / billStatRows / ui. 引用'] },

  { n: 'M3 推送里写 store.error（顶栏会长期显示「保存失败」，用户以为没存上）',
    apply: function (src) { return rep(src, '    host.publish(str);', "    store.error='';host.publish(str);") },
    expect: ['S10 推送体内零 store.*'] },

  { n: 'M4 推送里调 scheduleSave（形成 保存→推送→保存 自激循环，真机发热掉电）',
    apply: function (src) { return rep(src, '    host.publish(str);', '    scheduleSave();host.publish(str);') },
    expect: ['S10 推送体内零 scheduleSave'] },

  { n: 'M5 doSave 里删掉推送（改了数据却只有下次启动才更新卡片）',
    apply: function (src) { return rep(src, "  widgetPublish('save');   // 【v74】同步 void，刻意不进下面这条 Promise 链（宿主卡住不能拖住“保存中”）\n", '') },
    expect: ['S11 doSave 里挂了推送'] },

  { n: 'M6 boot 的推送挪到 tryReconnect 之后（qa 锚点会被打断，且拿到的是重连前的数据）',
    apply: function (src) {
      const line = "  widgetPublish('boot');             // 【v74】冷启动首帧就推一次；必须插在 tryReconnect 之前（qa 锚点 + 数据最终态见文档）\n";
      if (src.indexOf(line) < 0) throw new Error('boot 推送行找不到');
      const s1 = src.replace(line, '');
      return rep(s1, '  tryReconnect();\n}', "  tryReconnect();\n  widgetPublish('boot');\n}");
    },
    expect: ['S11 boot 的推必须在 tryReconnect 之前'] },

  { n: 'M7 billStatRows 退回自己 filter（当月流水出现第二份口径）',
    apply: function (src) { return rep(src, '  return billRowsOfMonth(billMonthCur());',
      "  var m=billMonthCur();\n  return liveList('entry').filter(function(r){return String(r.date||'').slice(0,7)===m});") },
    expect: ['S8 当月流水口径只剩一处'] },

  { n: 'M8 推送里偷偷持久化快照（造第二真相源，且鸿蒙侧 preferences 四键要跟着改）',
    apply: function (src) { return rep(src, '    host.publish(str);', "    localStorage.setItem('wb_xiren_widget_v1',str);host.publish(str);") },
    expect: ['S5 没有偷偷持久化快照'] }
];

function runM(mutated) {
  const logs = [];
  const origLog = console.log, origExit = process.exit, origRead = fs.readFileSync;
  console.log = function () { logs.push(Array.prototype.slice.call(arguments).join(' ')) };
  let code = 0;
  process.exit = function (c) { code = (c == null ? 0 : c); const e = new Error('__exit__'); e.__exit = true; throw e };
  fs.readFileSync = function (p) { if (String(p) === APP) return mutated; return origRead.apply(fs, arguments) };
  try {
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  } catch (e) {
    if (!e || !e.__exit) code = 'THROW:' + (e && e.message);
  } finally {
    fs.readFileSync = origRead; console.log = origLog; process.exit = origExit;
  }
  return { code: code, fails: logs.filter(function (l) { return l.indexOf('[FAIL]') >= 0 }) };
}

let bad = 0;
console.log('===== 基线（未变异）应全绿 =====');
(function () {
  const r = runM(real);
  console.log('  code=' + r.code + '  FAIL 行=' + r.fails.length);
  if (r.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 自证结果不可信') }
})();

for (const m of mutations) {
  console.log('\n===== ' + m.n + ' =====');
  let mutated;
  try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; continue }
  if (mutated === real) { console.log('  [!!] 变异未生效（源码未变化）'); bad++; continue }
  const r = runM(mutated);
  const caught = m.expect.every(function (x) { return r.fails.some(function (l) { return l.indexOf(x) >= 0 }) });
  console.log('  ' + (r.code !== 0 && caught ? '[OK] ' : '[!!] ') + 'code=' + r.code + '  捕获 ' + r.fails.length + ' 条');
  m.expect.forEach(function (x) {
    const hit = r.fails.filter(function (l) { return l.indexOf(x) >= 0 })[0];
    console.log('  ↳ ' + (hit ? hit.trim().slice(0, 140) : '（未命中：' + x + '）'));
  });
  if (!(r.code !== 0 && caught)) bad++;
}

console.log(bad
  ? ('\n===== 静态变异自证: ' + bad + ' 处未咬合 =====')
  : ('\n===== 静态变异自证: ' + mutations.length + '/' + mutations.length + ' 条均被捕获 ✅ ====='));
process.exit(bad ? 1 : 0);
