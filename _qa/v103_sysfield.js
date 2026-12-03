// v103 真渲染：系统字段默认折叠在列面板底部，且默认不进列
//
// 判定（6 条）：普通字段里没有完成日期/关联日报、底部有「系统字段（N）」、展开后排在最后、
//   勾上后列出现在表格末尾、组头可再次收起、任务页同样收进系统字段组。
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
  function panel(){return q('[data-vcols-panel]')}
  function openPanel(){if(panel())return true;var b=q('[data-act="vccols"]');if(b)b.click();return !!panel()}
  function rowLabels(){return qa('[data-vcols-panel] .vcols-row label').map(txt)}
  function fire(el,checked){el.checked=checked;el.dispatchEvent(new Event('change',{bubbles:true}))}
  ready(function(){
    try{
      goPage('action');goView('act_tbl');
      openPanel();
      var labels=rowLabels();
      ck('① 普通字段里没有「完成日期」；关联日报属于归属组',
        labels.indexOf('完成日期')<0&&labels.indexOf('关联日报')>=0,labels.join('|'));
      var head=qa('[data-vcols-panel] .vcols-row.sec');
      ck('② 底部出现「系统字段（4）」组头',head.length===1&&txt(head[0]).indexOf('系统字段')>=0&&txt(head[0]).indexOf('4')>=0,head.length?txt(head[0]):'none');

      head[0].click();
      var labs2=rowLabels();
      var iDone=labs2.indexOf('完成日期'),iCreate=labs2.indexOf('创建日期'),iUpdate=labs2.indexOf('更新日期');
      ck('③ 展开后系统字段在最后，含创建/更新日期',iDone>=0&&iCreate>=0&&iUpdate===labs2.length-1,labs2.slice(-4).join('|'));

      var cb=q('[data-vcols-panel] input[data-colkey="completedAt"]');
      if(cb)fire(cb,true);
      var ths=qa('#ntPage .nt-tbl th').map(txt).filter(function(x){return !!x});
      ck('④ 勾上后表格出现「完成日期」，倒计时仍在核心位置',ths.indexOf('完成日期')>0&&ths.indexOf('倒计时')>ths.indexOf('优先级'),ths.join('|'));

      var h2=qa('[data-vcols-panel] .vcols-row.sec')[0];
      if(h2)h2.click();
      var rowNow=q('[data-vcols-panel] input[data-colkey="completedAt"]');
      ck('⑤ 再点组头可以收起（此时该列仍在显示）',!rowNow,'');

      goPage('task');goView('tsk_tbl');openPanel();
      var tLabels=rowLabels();
      var tHead=qa('[data-vcols-panel] .vcols-row.sec')[0];
      if(tHead)tHead.click();
      var tLabels2=rowLabels();
      ck('⑥ 任务页同样把「完成日期」收进系统字段',
        tLabels.indexOf('完成日期')<0&&tLabels2.indexOf('完成日期')>=0&&!!tHead,
        tHead?txt(tHead):'none');
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v103';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv103_' + Date.now());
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
  const m = dom.match(/<pre id="__v103">([\s\S]*?)<\/pre>/);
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
