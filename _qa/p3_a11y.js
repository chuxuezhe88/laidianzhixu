// _qa/p3_a11y.js —— 侧栏导航的键盘/读屏可达性（P3-C）
//
// 为什么要有它：导航原来是 `<div class="nav-link" data-page=…>`——鼠标能点，**键盘到不了、读屏念不出**。
//   改成 <a href="#页id"> 之后必须同时守住三件事，否则"语义化了"只是换了个标签：
//     ① 真是链接（tagName=A 且有 href）
//     ② 当前页有 aria-current="page"
//     ③ 点击仍由 SPA 接管（地址栏不变、不产生历史记录），且确实切了页
//
// 判定（5 条），退出码 0/1，进 tools/gate.mjs。
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');

const PROBE = `
(function(){
  var R={checks:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function ck(name,ok,note){R.checks.push([name,!!ok,note||''])}
  ready(function(){
    try{
      var A=window.__api;
      var links=Array.prototype.slice.call(document.querySelectorAll('#ntTree a.nav-link'));
      var divs=document.querySelectorAll('#ntTree div.nav-link').length;
      ck('① 导航项全是 <a>（没有残留 div）',links.length>0&&divs===0,
        'a='+links.length+' div='+divs);
      ck('② 每个导航项都有 #页id 的 href',
        links.every(function(e){var h=e.getAttribute('href')||'';return h.charAt(0)==='#'&&h.length>1}),
        (links[0]||{}).getAttribute?links[0].getAttribute('href'):'');
      var curA=document.querySelector('#ntTree a.nav-link[aria-current="page"]');
      ck('③ 当前页标了 aria-current="page" 且只标一个',
        !!curA&&curA.getAttribute('data-page')===A.ui.page&&document.querySelectorAll('#ntTree a.nav-link[aria-current="page"]').length===1,
        curA?curA.getAttribute('data-page'):'none');
      ck('④ 键盘可达（tabIndex >= 0）',links.every(function(e){return e.tabIndex>=0}),
        links.map(function(e){return e.tabIndex}).join(',').slice(0,40));

      // ⑤ 点击仍由 SPA 接管：切页 + 地址栏不变
      var target=links.filter(function(e){return e.getAttribute('data-page')!==A.ui.page})[0];
      var hashBefore=location.hash,pageBefore=A.ui.page;
      if(target){
        target.focus();
        target.click();
        var after=document.querySelector('#ntTree a.nav-link[aria-current="page"]');
        ck('⑤ 点击导航：切页 + 地址栏不变 + aria-current 跟着走',
          A.ui.page===target.getAttribute('data-page')&&location.hash===hashBefore&&
          !!after&&after.getAttribute('data-page')===A.ui.page,
          pageBefore+' → '+A.ui.page+' · hash="'+location.hash+'"');
      }else{
        ck('⑤ 点击导航：切页 + 地址栏不变 + aria-current 跟着走',false,'没有可点的非当前项');
      }
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__p3a';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbp3a_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=20000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let dom = '';
p.stdout.on('data', (x) => (dom += x));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const m = dom.match(/<pre id="__p3a">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, note] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (note ? '  → ' + note : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
