// v104 真渲染：「列」→「字段」；有状态的表，状态统一排在名称之后、其它字段之前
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
  function heads(){return qa('#ntPage .nt-tbl thead th').map(txt).filter(function(x){return !!x})}
  ready(function(){
    try{
      // —— 状态在名称之后 ——
      goPage('action');goView('act_tbl');
      var h1=heads();
      ck('① 行动：名称之后第一列是状态',h1[0]==='名称'&&h1[1]==='状态',h1.join('|'));

      goPage('task');goView('tsk_tbl');
      var h2=heads();
      ck('② 任务：状态也排第二（原来后面还压着所属关卡）',h2[0]==='名称'&&h2[1]==='状态',h2.join('|'));

      goPage('library');goView('lib_tbl');
      var h3=heads();
      ck('③ 图书馆：状态排第二（原来类型在前）',h3[0]==='名称'&&h3[1]==='状态',h3.join('|'));

      goPage('ending');goView('end_tbl');
      var h4=heads();
      ck('④ 结局：状态排第二',h4[0]==='名称'&&h4[1]==='状态',h4.join('|'));

      // —— 「列」按钮已统一叫「字段」，且面板里状态行紧跟名称行 ——
      goPage('action');goView('act_tbl');
      var btn=q('[data-act="vccols"]');
      ck('⑤ 表格视图的按钮文案 = 字段',!!btn&&txt(btn)==='字段',btn?txt(btn):'无按钮');
      if(btn)btn.click();
      var rows=qa('[data-vcols-panel] .vcols-row');
      ck('⑥ 列面板里名称行之后就是状态行',
        rows.length>1&&rows[0].textContent.indexOf('名称')>=0&&rows[1].getAttribute('data-vck')==='status',
        rows.length>1?(txt(rows[0])+' / '+txt(rows[1])):'无面板');
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v104';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv104_' + Date.now());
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
  const m = dom.match(/<pre id="__v104">([\s\S]*?)<\/pre>/);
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
