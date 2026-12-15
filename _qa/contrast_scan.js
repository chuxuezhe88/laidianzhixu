// _qa/contrast_scan.js — v136.4 对比度扫描进闸门。
// 真实 headless Edge 渲染，按当前主题逐页扫描可见文本（含模态/卡片/侧栏）。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = process.env.QA_APP ? path.resolve(process.env.QA_APP) : path.join(ROOT, '工作生活台.html');
const EDGE = require('./lib/edge');

const api = [
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    getTheme:getTheme,themePref:themePref,setThemePref:setThemePref,effectiveTheme:effectiveTheme};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s = fs.readFileSync(APP, 'utf8');
s = s.replace('/* QA-EXPOSE-ANCHOR */', api + '\n/* QA-EXPOSE-ANCHOR */');
const probe = fs.readFileSync(path.join(__dirname, 'contrast_probe.js'), 'utf8');
s = s.replace('</body>', function () { return '<script>' + probe + '<' + '/script>\n</body>' });

const WRITER = [
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__contrastProbe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400)return;',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      try{out.dark=window.__contrastProbe.scanTheme("dark")}catch(e){out.err=e.message}',
  '      try{out.light=window.__contrastProbe.scanTheme("light")}catch(e){out.err=e.message}',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },700);',
  '  }',
  '})();'
].join('\n');
s = s.replace('</body>', function () { return '<script>' + WRITER + '<' + '/script>\n</body>' });

const tmp = path.join(os.tmpdir(), 'wbcontrast_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, s, 'utf8');
const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=30000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/')],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.setEncoding('utf8');
p.stdout.on('data', function (d) { dom += d });
const kill = setTimeout(function () { try { p.kill() } catch (e) { } }, 240000);

p.on('close', function () {
  clearTimeout(kill);
  const m = dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('NO_OUTPUT'); console.log(dom.slice(0, 400)); process.exit(2) }
  const o = JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (process.env.RAW === '1') { console.log(JSON.stringify(o)); process.exit(0) }
  report(o);
});

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  [PASS] ' + name) }
  else { fail++; console.log('  [FAIL] ' + name + (got === undefined ? '' : ' -> ' + JSON.stringify(got))) }
}
function report(o) {
  if (o.err) { console.log('探针异常: ' + o.err); console.log('PASS 0 / FAIL 1'); process.exit(1) }
  ['dark', 'light'].forEach(function (theme) {
    const r = o[theme] || {};
    const fs = r.failures || [];
    console.log('===== ' + theme + '：' + (r.pages || 0) + ' 页，' + fs.length + ' 个失败 =====');
    fs.slice(0, 12).forEach(function (f) {
      console.log('    ' + f.page + ' [' + f.cls + '] "' + f.text + '" ' + f.color + ' on ' + f.bg + ' ratio=' + f.ratio + ' need=' + f.need);
    });
    if (fs.length > 12) console.log('    ... 其余 ' + (fs.length - 12) + ' 项');
    ok(theme + ' 对比度扫描无 WCAG AA 失败', fs.length === 0, fs.length ? fs.slice(0, 3) : undefined);
  });
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  console.log('===== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 =====');
  process.exit(fail ? 1 : 0);
}
