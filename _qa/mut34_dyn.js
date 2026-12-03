// _qa/mut34_dyn.js —— 【v74·桌面小组件快照】动态变异自证（跑 v74.js，真无头 Edge）
// 目的：证明 v74.js 的行为断言真的咬得住（静态断言看不到的那些：推送、去重、隔离）。
// 用法：node _qa/mut34_dyn.js
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 70));
  return src.split(from).join(to);
}

const mutations = [
  { n: 'D1 widgetPublish 首行直接 return（有宿主也不推，小组件永远是首帧那版）',
    apply: function (src) { return rep(src, 'function widgetPublish(reason){\n  try{', 'function widgetPublish(reason){\n  return;\n  try{') },
    expect: ['boot 时已推送至少 1 次'] },

  { n: 'D2 去掉内容去重（每次保存都重推 + 重刷卡片，耗电）',
    apply: function (src) { return rep(src, "    if(str===widgetLastJson)return;  // 内容没变不重推（省掉一次落盘 + 一次卡片刷新）\n", '') },
    expect: ['数据没变 → 再调 publish 不重推'] },

  // ⚠️ 只断言"宿主抛异常不许外泄"这一条：
  //   "无宿主时静默" 由同一个外层 catch 兜住，删掉 if(!host)return 也只是让 null.publish 被 catch 吃掉，
  //   所以它没有独立的杀手 —— 如实标注，不拿它凑覆盖率。
  { n: 'D3 把 widgetPublish 的 catch 改成 rethrow（宿主异常会顺着保存链冒出去）',
    apply: function (src) { return rep(src, '    widgetLastJson=str;              // 只在推送成功后才记：宿主临时不可用不会被永久去重掉\n  }catch(e){}', '    widgetLastJson=str;\n  }catch(e){throw e}') },
    expect: ['宿主 publish 抛异常时也不外泄'] },

  { n: 'D4 快照改读 ui.bm（卡片跟着用户翻月变）',
    apply: function (src) { return rep(src, '    var m=today.slice(0,7);\n    var mt=monthTotals(billRowsOfMonth(m));', '    var m=billMonthCur();\n    var mt=monthTotals(billRowsOfMonth(m));') },
    expect: ['ui.bm 翻到 2020-01 后，快照的 month 仍是今天所在月'] },

  { n: 'D5 快照把分换成元（monthOut 输出 1891.00 而不是 189100）',
    apply: function (src) { return rep(src, 'monthOut:mt.out,monthIn:mt.in', 'monthOut:mt.out/100,monthIn:mt.in') },
    expect: ['5 个金额字段全是整数'] },

  { n: 'D6 去掉单卡 try/catch（一张卡炸掉整包，四张卡一起消失）',
    apply: function (src) { return rep(src, 'function widgetCard(fn){\n  try{return fn()}catch(e){return null}\n}', 'function widgetCard(fn){\n  return fn()\n}') },
    expect: ['isolation 段异常'] }
];

function runOn(file) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'v74.js')], {
    cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { QA_APP: file }), timeout: 300000
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const fails = out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
  return { code: r.status, fails: fails, out: out };
}

const tmpDir = path.join(os.tmpdir(), 'wbqamut74_' + Date.now());
fs.mkdirSync(tmpDir, { recursive: true });
let bad = 0;

console.log('===== 基线（未变异）应全绿 =====');
(function () {
  const base = path.join(tmpDir, 'base.html');
  fs.writeFileSync(base, real, 'utf8');
  const r = runOn(base);
  console.log('  code=' + r.code + '  FAIL 行=' + r.fails.length);
  if (r.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 自证结果不可信'); console.log(r.out.slice(-800)) }
})();

mutations.forEach(function (m, i) {
  console.log('\n===== ' + m.n + ' =====');
  let mutated;
  try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; return }
  if (mutated === real) { console.log('  [!!] 变异未生效'); bad++; return }
  const f = path.join(tmpDir, 'm' + (i + 1) + '.html');
  fs.writeFileSync(f, mutated, 'utf8');
  const r = runOn(f);
  const caught = m.expect.every(function (x) { return r.fails.some(function (l) { return l.indexOf(x) >= 0 }) });
  console.log('  ' + (r.code !== 0 && caught ? '[OK] ' : '[!!] ') + 'code=' + r.code + '  捕获 ' + r.fails.length + ' 条');
  m.expect.forEach(function (x) {
    const hit = r.fails.filter(function (l) { return l.indexOf(x) >= 0 })[0];
    console.log('  ↳ ' + (hit ? hit.trim().slice(0, 140) : '（未命中：' + x + '）'));
  });
  if (!(r.code !== 0 && caught)) bad++;
});

try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch (e) { }
console.log(bad
  ? ('\n===== 动态变异自证: ' + bad + ' 处未咬合 =====')
  : ('\n===== 动态变异自证: ' + mutations.length + '/' + mutations.length + ' 条均被捕获 ✅ ====='));
process.exit(bad ? 1 : 0);
