// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut29_dyn.js —— 【v84】颜色三态的动态变异自证（变异副本交给 port28 实跑）
//   与 mut29 分工：mut29 打**静态断言**能抓的（源码结构），这里打**运行时**才看得见的
//   （切换后属性、两种主题下的真实亮度/对比度、卡片选中态）。
//   ⚠️ 亮度类变异的锚点必须指向「当前真正生效的那一段令牌」，改错段不会有可见变化 → 咬不住。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const real = fs.readFileSync(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 60));
  return src.split(from).join(to);
}

const mutations = [
  { n: 'D1 三档少一档（跟随系统卡不渲染）',
    apply: function (src) { return rep(src, ",\n  {v:'auto',label:'跟随系统',icon:'page',desc:'随系统亮暗自动切换'}", '') },
    expect: ['恰 3 张主题卡'] },

  { n: 'D2 点卡片永远写深色（三张成了摆设）',
    apply: function (src) { return rep(src, 'var tpv=setThemePref(act.getAttribute(\'data-v\'));', "var tpv=setThemePref('dark');") },
    expect: ['点「浅色」→ data-theme=light'] },

  { n: 'D3 浅色令牌被写成深色（属性对了但画面不亮）',
    // 浅色真正生效的是 01-style.css 的 :root 底座。
    apply: function (src) { return rep(src, '--bg:#FFFFFF;--bg2:#F7F7F5;--bg3:#F0F0EE;', '--bg:#12181A;--bg2:#1A2124;--bg3:#222A2D;') },
    expect: ['浅色 --bg 亮度高'] },

  { n: 'D4 深色令牌被写成浅色（属性对了但画面不暗）',
    apply: function (src) { return rep(src, '--bg:#191919;--bg2:#202020;--bg3:#2A2A2A;', '--bg:#F2F2F0;--bg2:#E6E6E4;--bg3:#DEDEDC;') },
    expect: ['深色 --bg 亮度低'] },

  { n: 'D5 首帧与 applyTheme 都落 liquid（皮肤被换走）',
    apply: function (src) { return rep(src, "setAttribute('data-appearance','notebook')", "setAttribute('data-appearance','liquid')") },
    expect: ['首帧 data-appearance = notebook'] },

  { n: 'D6 三张卡都加 on 类（看起来三档同时选中）',
    apply: function (src) { return rep(src, 'var on=(o.v===tp);', 'var on=true;') },
    expect: ['恰 1 张处于选中态'] }
];


function runOne(file) {
  return new Promise(function (resolve) {
    const p = spawn(process.execPath, [path.join(__dirname, 'port28.js')],
      { env: Object.assign({}, process.env, { QA_APP: file }), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', function (d) { out += d });
    p.on('close', function (code) { resolve({ code: code, out: out }) });
  });
}

(async function () {
  let bad = 0;
  console.log('===== 基线（未变异）应全绿 =====');
  const base = await runOne(APP);
  const bm = base.out.match(/PASS (\d+) \/ FAIL (\d+)/);
  console.log('  exit=' + base.code + '  ' + (bm ? ('PASS ' + bm[1] + ' / FAIL ' + bm[2]) : '(无汇总)'));
  if (base.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 变异自证结果不可信') }

  for (const m of mutations) {
    let mutated;
    try { mutated = m.apply(real) } catch (e) { console.log('[!!] ' + m.n + ' 构造失败: ' + e.message); bad++; continue }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbqamut29_'));
    const file = path.join(dir, 'app.html');
    fs.writeFileSync(file, mutated, 'utf8');
    const r = await runOne(file);
    const failLines = r.out.split('\n').filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
    const caught = m.expect.every(function (x) { return failLines.some(function (l) { return l.indexOf(x) >= 0 }) });
    console.log((r.code !== 0 && caught ? '[OK] ' : '[!!] ') + m.n + '  exit=' + r.code + '  捕获 ' + failLines.length + ' 条');
    failLines.slice(0, 3).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) });
    if (!(r.code !== 0 && caught)) bad++;
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch (e) { }
  }
  console.log(bad ? ('===== 动态变异自证: ' + bad + ' 处未咬合 =====') : ('===== 动态变异自证: ' + mutations.length + '/' + mutations.length + ' 均被捕获 ✅ ====='));
  process.exit(bad ? 1 : 0);
})();
