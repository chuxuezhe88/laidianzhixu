// _qa/csp_smoke.js —— CSP 冒烟：把 tauri.conf.json 里的 CSP 用 <meta> 注入页面，确认页面还能启动
//
// 为什么用它代替"装到 Windows 上点一遍"：
//   CSP 最容易踩的坑是**内联脚本哈希算错**——一旦算错页面直接白屏，而这种错在
//   `cargo build` 阶段完全看不出来。这里用与 Tauri 相同的 CSP 字符串本地复现一次：
//   页面能启动、导航与首屏渲染块都在，就说明放行规则与哈希是对得上的。
//   （真实的 Tauri 运行期验证仍需人工做一遍，见 docs/RELEASING-Windows+HarmonyOS.md）
//
// 注意：探针本身也是内联脚本，所以测试时把它的哈希一并加进 script-src ——
//   否则测的就是"探针被拦"，而不是"页面被拦"（第一版就踩了这个坑）。
//
// 退出码：0 通过 / 1 失败。进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const CONF = path.join(ROOT, 'native', 'windows', 'src-tauri', 'tauri.conf.json');

if (!fs.existsSync(CONF)) { console.log('⚠️ 没有 tauri.conf.json，跳过'); process.exit(0); }
const conf = JSON.parse(fs.readFileSync(CONF, 'utf8'));
const csp = conf.app && conf.app.security && conf.app.security.csp;
if (!csp) { console.log('✗ tauri.conf.json 的 csp 为空（csp=null 等于没有策略）'); process.exit(1); }

const probeBody = '(function(){var t=0;(function p(){'
  + 'var nav=document.querySelectorAll(".nav-link").length;'
  + 'var page=document.querySelector("#ntPage");'
  + 'var views=document.querySelectorAll("#ntPage .sec-card,#ntPage .nt-vtabs,#ntPage .home,#ntPage table").length;'
  + 'if(nav>0&&page&&page.children.length>0){report(nav,views);return}'
  + 'if(t++>400){report(nav,views);return}'
  + 'setTimeout(p,10)})();'
  + 'function report(nav,views){var pre=document.createElement("pre");pre.id="__csp";'
  + 'pre.textContent=JSON.stringify({nav:nav,views:views,title:document.title});'
  + 'document.body.appendChild(pre)}})();';
const probeHash = "'sha256-" + crypto.createHash('sha256').update(probeBody, 'utf8').digest('base64') + "'";
const cspForTest = csp.replace("script-src 'self'", "script-src 'self' " + probeHash);
const meta = '<meta http-equiv="Content-Security-Policy" content="' + cspForTest.replace(/"/g, '&quot;') + '">';

let html = fs.readFileSync(APP, 'utf8');
const headAt = html.indexOf('<head>');
html = html.slice(0, headAt + 6) + '\n' + meta + html.slice(headAt + 6);
html = html.replace('</body>', '<script>' + probeBody + '</' + 'script></body>');

const tmp = path.join(os.tmpdir(), 'wbcsp_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=8000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (d) => (dom += d));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 60000);
p.on('close', () => {
  const m = dom.match(/<pre id="__csp">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 页面在 CSP 下没有启动（内联脚本被拦？）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"'));
  const ok = r.nav >= 10 && r.views > 0;
  console.log((ok ? '✓' : '✗') + ' CSP 下页面可用：导航 ' + r.nav + ' 项 / 首屏渲染块 ' + r.views + ' / 标题「' + r.title + '」');
  if (!ok) console.log(JSON.stringify(r));
  process.exit(ok ? 0 : 1);
});
