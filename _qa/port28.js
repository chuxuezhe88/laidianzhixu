// _qa/port28.js —— 【v84·颜色三态】深色 / 浅色 / 跟随系统的回归 runner
//   ① 首帧属性有效；② 深色令牌对比度 ≥7；③ 偏好页三张可点卡
//   ④ 真切换：点浅色→light、点深色→dark、点跟随系统→与 matchMedia 推导一致；浅色对比度也 ≥7
// 支持 QA_APP 指向变异副本（供 mut29_dyn 使用）；RAW=1 打印原始 JSON。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE=require('./lib/edge');

const api = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    getTheme:getTheme,themePref:themePref,setThemePref:setThemePref,effectiveTheme:effectiveTheme};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s = fs.readFileSync(APP, 'utf8');
s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');

const probe = fs.readFileSync(path.join(__dirname, 'port28_probe.js'), 'utf8');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const WRITER = [
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port28probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.meta=safe(function(){return window.__port28probe.meta()});',
  '      out.dark=safe(function(){return window.__port28probe.darkChecks()});',
  '      out.ui=safe(function(){return window.__port28probe.uiChecks()});',
  '      out.sw=safe(function(){return window.__port28probe.themeSwitch()});',   // 【v84】真切换 + 浅色对比度
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');

s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbqa28_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=20000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });

let dom = '';
p.stdout.setEncoding('utf8');
p.stdout.on('data', function (d) { dom += d });
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 180000);

p.on('close', function () {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT'); console.log(dom.slice(0, 400)); process.exit(2) }
  const o = JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (process.env.RAW === '1') console.log(JSON.stringify(o, null, 1));
  report(o);
});

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (got === undefined ? '' : ' -> ' + JSON.stringify(got))) }
}
function sec(t) { console.log('===== ' + t + ' =====') }

function report(o) {
  const d = o.dark || {}, u = o.ui || {}, mt = o.meta || {}, sw = o.sw || {};
  if (d.err || u.err || sw.err) {
    const e0 = d.err ? d : (u.err ? u : sw);
    console.log('探针异常: ' + e0.err + '\n' + (e0.stack || []).join('\n'));
    console.log('PASS 0 / FAIL 1'); process.exit(1)
  }

  sec('① 首帧与固定值');
  ok('主题 API 存在（getTheme）', d.hasThemeApi === true);
  ok('首帧 data-theme ∈ {dark,light}（无偏好时落 dark）',
    mt.themeAttr === 'dark' || mt.themeAttr === 'light', mt.themeAttr);
  ok('首帧 data-appearance = notebook（皮肤恒一）', d.firstFrameAp === 'notebook', d.firstFrameAp);
  ok('getTheme 返回有效主题（不再是常量）',
    d.getTheme === 'dark' || d.getTheme === 'light', d.getTheme);

  sec('② 令牌真的生效（算对比度，不看属性）');
  ok('深色 --bg 亮度低（<0.05）', d.pair && d.pair.bgLum < 0.05, d.pair);
  ok('深色 正文/底色对比度 ≥7', d.pair && d.pair.ratio >= 7, d.pair && d.pair.ratio);
  ok('声明 color-scheme:dark（原生控件跟着变暗）', /dark/.test(String(d.colorScheme || '')), d.colorScheme);

  sec('③ 颜色三档：三张可点卡');
  ok('恰 3 张主题卡', u.cardCount === 3, u.cardTexts);
  ok('三张都是按钮（真能切）', u.buttonCount === 3, u.buttonCount);
  ok('恰 1 张处于选中态', u.highlighted === 1, u.highlighted);
  ok('三张都带 aria-pressed', u.ariaCount === 3, u.ariaCount);
  ok('含「深色」', u.cardHasDark === true, u.cardTexts);
  ok('含「浅色」', u.cardHasLight === true, u.cardTexts);
  ok('含「跟随系统」', u.cardHasSystem === true, u.cardTexts);
  ok('标题是「颜色」', u.headColor === true);
  ok('说明解释跟随系统', u.hintAuto === true);
  ok('不再写「界面固定深色」', u.hintOnlyDark === false);
  ok('偏好页无脏标记', (u.bad || []).length === 0, u.bad);

  sec('④ 真切换（点卡片 → attribute 真的变）');
  ok('点「浅色」→ data-theme=light', sw.toLight === 'light', sw.toLight);
  ok('浅色 --bg 亮度高（>0.6）', sw.pairLight && sw.pairLight.bgLum > 0.6, sw.pairLight);
  ok('浅色 正文/底色对比度 ≥7', sw.pairLight && sw.pairLight.ratio >= 7, sw.pairLight && sw.pairLight.ratio);
  ok('点「深色」→ data-theme=dark', sw.toDark === 'dark', sw.toDark);
  ok('深色 --bg 亮度低（<0.05）', sw.pairDark && sw.pairDark.bgLum < 0.05, sw.pairDark);
  ok('点「跟随系统」→ 与系统推导一致', sw.toAuto === sw.expectAuto,
    { got: sw.toAuto, want: sw.expectAuto });
  ok('切换后仍恰 1 张选中', sw.onCount === 1, sw.onCount);

  sec('汇总');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
}
