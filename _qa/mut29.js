// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut29.js —— 【v84】颜色三态（深色/浅色/跟随系统）+ 外观恒流光玻璃 的静态变异自证
//   契约在 v84 又翻了一次：主题从「单一深色」变成「三档可切」。
//   所以旧变异体（S4-S8 那些「把 dark 改掉」的）全部失效 —— 它们现在描述的是**正确实现**。
//   新变异体一律打「让能力消失 / 让偏好失效」这一类方向：偏好键漂移、首帧不读偏好、
//   三档缺一、监听掏空、合法值被写坏。
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const realRead = fs.readFileSync.bind(fs);
const real = realRead(APP, 'utf8');

function rep(src, from, to) {
  if (src.indexOf(from) < 0) throw new Error('源串找不到：' + from.slice(0, 60));
  return src.split(from).join(to);
}

const mutations = [
  { n: 'S1 偏好键改名（老用户存过的选择全部丢失）',
    apply: function (src) { return rep(src, "var THEME_KEY='wb_xiren_theme_v1';", "var THEME_KEY='wb_xiren_theme_v2';") },
    expect: ['THEME_KEY 复用老键'] },

  { n: 'S2 setTheme 复活（又出现一个旁路写入口）',
    apply: function (src) { return rep(src, 'function setThemePref(pref){', "function setTheme(v){document.documentElement.setAttribute('data-theme',v)}\nfunction setThemePref(pref){") },
    expect: ['setTheme 已删（只有 setThemePref）'] },

  { n: 'S3 getTheme 写死 dark（又变回常量，「跟随系统」形同虚设）',
    apply: function (src) { return rep(src, 'function getTheme(){return effectiveTheme(themePref());}', "function getTheme(){return 'dark';}") },
    expect: ['getTheme 走有效主题'] },

  { n: 'S4 首帧不读偏好（刷新一次就回到默认）',
    apply: function (src) { return rep(src, "tp=localStorage.getItem(TK)||'dark'", "tp='dark'") },
    expect: ['首帧脚本读 localStorage'] },

  { n: 'S5 首帧把 auto 原样写进属性（非法值 → 浅色永远出不来）',
    apply: function (src) { return rep(src, "tp==='auto'?(sd?'dark':'light'):tp", 'tp') },
    expect: ['首帧同时落 appearance=notebook 与 theme（auto 由系统推导）'] },

  { n: 'S6 删掉 color-scheme:light（浅色下原生控件与滚动条仍是黑的）',
    apply: function (src) { return rep(src, 'color-scheme:light;', '') },
    expect: ['color-scheme:light 已补进 :root'] },

  { n: 'S7 三张卡都写同一个 data-v（点了全亮、实际切不动）',
    apply: function (src) { return rep(src, 'data-v="\'+o.v+\'"', 'data-v="dark"') },
    expect: ['偏好页三张可点卡'] },

  { n: 'S8 三档里少一档（跟随系统消失）',
    apply: function (src) { return rep(src, ",\n  {v:'auto',label:'跟随系统',icon:'page',desc:'随系统亮暗自动切换'}", '') },
    expect: ['颜色三档唯一来源 THEME_OPTS'] },

  { n: 'S9 跟随系统监听被掏空（系统切亮暗时页面不动）',
    apply: function (src) { return rep(src, "if(mq.addEventListener)mq.addEventListener('change',h);", "if(mq.addEventListener)mq.addEventListener('change',function(){});") },
    expect: ['跟随系统有 matchMedia 监听'] },

  { n: 'S10 外观卡说明文案改回「流光玻璃」',
    apply: function (src) { return rep(src, '<p>固定 Notion 笔记模式</p>', '<p>当前只提供流光玻璃</p>') },
    expect: ['外观卡文案说明固定 Notion 笔记模式'] }
];


function runData(mutated) {
  const logs = [];
  const origLog = console.log, origExit = process.exit, origReadSync = fs.readFileSync;
  console.log = function () { logs.push(Array.prototype.slice.call(arguments).join(' ')) };
  let code = 0;
  process.exit = function (c) { code = (c == null ? 0 : c); const e = new Error('__exit__'); e.__exit = true; throw e };
  fs.readFileSync = function (p) {
    if (String(p) === APP) return mutated;
    return origReadSync.apply(fs, arguments);
  };
  try {
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  } catch (e) {
    if (!e || !e.__exit) code = 'THROW:' + (e && e.message);
  } finally {
    fs.readFileSync = origReadSync;
    console.log = origLog;
    process.exit = origExit;
  }
  const failLine = (logs.filter(function (l) { return l.indexOf('结果:') >= 0 }).pop()) || '(无汇总行)';
  const fails = logs.filter(function (l) { return l.indexOf('[FAIL]') >= 0 });
  return { code: code, failLine: failLine, fails: fails };
}

let bad = 0;
console.log('===== 基线（未变异）应全绿 =====');
(function () {
  const r = runData(real);
  console.log('  ' + r.failLine + '  code=' + r.code);
  if (r.code !== 0) { bad++; console.log('  [!!] 基线不为 0 → 变异自证结果不可信') }
})();

for (const m of mutations) {
  console.log('\n===== ' + m.n + ' =====');
  let mutated;
  try { mutated = m.apply(real) } catch (e) { console.log('  [!!] 变异构造失败: ' + e.message); bad++; continue }
  if (mutated === real) { console.log('  [!!] 变异未生效（源码未变化）'); bad++; continue }
  const r = runData(mutated);
  const caught = m.expect.every(function (x) { return r.fails.some(function (l) { return l.indexOf(x) >= 0 }) });
  console.log('  ' + r.failLine + '  code=' + r.code + (r.code !== 0 && caught ? '  ✅ 目标断言已捕获' : '  [!!] 未捕获'));
  r.fails.slice(0, 3).forEach(function (l) { console.log('  ↳ ' + l.trim().slice(0, 150)) });
  if (!(r.code !== 0 && caught)) bad++;
}
console.log(bad ? ('\n===== 静态变异自证: ' + bad + ' 处未咬合 =====') : ('\n===== 静态变异自证: ' + mutations.length + '/' + mutations.length + ' 变异均被目标断言捕获 ✅ ====='));
process.exit(bad ? 1 : 0);
