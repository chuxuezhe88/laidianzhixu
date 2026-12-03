// _qa/v101_dark.js —— 深色流光下的「白底」回归 + 概览归位（v101）
//
// 为什么要有它：用户截图里深色主题下选中行整行发白、文字几乎看不见。
//   根因是 23-style.css 里两条写死的 rgba(255,255,255,.86)/.5 —— 静态断言只能证明「源码里没有」，
//   证明不了「渲染出来的有效颜色不白」。所以这里计算主题色混合后的亮度。
//
// 判定（6 条），退出码 0/1，进 tools/gate.mjs。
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
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function txt(el){return ((el&&el.textContent)||'').replace(/\\s+/g,' ').trim()}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click();return !!a}
  function goView(k){var t=q('[data-vtab="'+k+'"]');if(t)t.click();return !!t}
  // 解析 rgb()/rgba() → [r,g,b,a]
  function parse(c){
    var m=String(c||'').match(/rgba?\\(([^)]+)\\)/);
    if(!m)return null;
    var p=m[1].split(',').map(function(x){return parseFloat(x)});
    return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};
  }
  // 主题底色：取 --bg（深色是 #12181A，浅色是 #E6EBE8）
  function themeBg(){
    var v=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    var h=v.replace('#','');
    if(h.length===6)return {r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16)};
    return {r:18,g:24,b:26};
  }
  // 有效色 = 元素色按 alpha 叠在主题底色上；返回相对亮度 0..1
  function lum(cssColor){
    var c=parse(cssColor);if(!c)return null;
    var bg=themeBg();
    var r=c.a*c.r+(1-c.a)*bg.r,g=c.a*c.g+(1-c.a)*bg.g,b=c.a*c.b+(1-c.a)*bg.b;
    return (0.2126*r+0.7152*g+0.0722*b)/255;
  }
  function setTheme(t){
    document.documentElement.setAttribute('data-theme',t);
    document.documentElement.setAttribute('data-appearance','notebook');
  }
  ready(function(){
    try{
      var A=window.__api;
      // —— ① 概览归位 ——
      goPage('task');goView('tsk_tbl');
      var strip=q('#ntPage .overview-strip');
      ck('① 任务页有顶部概览条',!!strip,'');
      ck('② 任务页侧栏已消失（只剩概览的页面正文铺满）',!q('#ntPage .page-aside')||q('#ntPage .page-grid.no-aside')!=null,'');

      goPage('library');goView('lib_tbl');
      var asideTitles=qa('#ntPage .page-aside .sec-card h3').map(txt);
      ck('③ 图书馆侧栏不再有「概览」卡（专属卡保留）',asideTitles.indexOf('概览')<0,asideTitles.join('|'));

      // —— ④⑤ 深色：选中行 / 输入框不再发白 ——
      setTheme('dark');
      var c=A.data.content.collection[0];
      A.openRecord('collection',c.id);
      var selTd=q('#ntPage tr.row.sel td')||q('#ntPage tr.sel td');
      var selLum=selTd?lum(getComputedStyle(selTd).backgroundColor):null;
      ck('④ 深色下选中行底色亮度 < 0.45',selLum!=null&&selLum<0.45,selLum==null?'无选中行':selLum.toFixed(3));
      var inp=q('#detailPanel .npin');
      var inpBg=inp?lum(getComputedStyle(inp).backgroundColor):null;
      ck('⑤ 深色下输入框底色亮度 < 0.35',inpBg!=null&&inpBg<0.35,inpBg==null?'无输入框':inpBg.toFixed(3));

      // —— ⑥ 浅色下选中行仍可见（底色不发灰/不白成一片）——
      setTheme('light');
      var selTd2=q('#ntPage tr.row.sel td')||q('#ntPage tr.sel td');
      var selLum2=selTd2?lum(getComputedStyle(selTd2).backgroundColor):null;
      ck('⑥ 浅色下选中行底色是浅蓝（亮度 0.8–1）',selLum2!=null&&selLum2>0.8,selLum2==null?'无选中行':selLum2.toFixed(3));
      A.closeModal();
      setTheme('dark');
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v101';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv101_' + Date.now());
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
  const m = dom.match(/<pre id="__v101">([\s\S]*?)<\/pre>/);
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
