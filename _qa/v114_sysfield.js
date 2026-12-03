// v114 系统字段：关联月报归入系统字段（底部/默认隐藏）+ 旧列配置一次性摘除（6 条）
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const EDGE = require('./lib/edge');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, '工作生活台.html');
const SEED = `<script></script>`;

const PROBE = `
(function(){
  var R={checks:[],err:null};
  function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
  function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click()}
  function goView(id,key){window.__api.ui.tab[id]=key;window.__api.refreshAll()}
  function openPanel(){var b=q('[data-act="vccols"]');if(b&&!q('[data-vcols-panel]'))b.click()}
  function labels(){return qa('[data-vcols-panel] .vcols-row label').map(txt)}
  function forceModal(ds,id){var A=window.__api;A.ui.detail=null;A.ui.modal={type:'record',ds:ds,id:id};A.refreshAll()}
  function modalLabels(){return qa('#modalRoot .nprow').filter(function(r){return !!r.querySelector('[data-pf], .msel, .nt-tagwrap, .reqrows')&&!!r.querySelector('.npk span')}).map(function(r){return txt(r.querySelector('.npk span'))})}
  ready(function(){
    var A=window.__api;
    try{
      // ① 旧列配置迁移：monthlyIds 被摘掉，表头不再出现关联月报
      goPage('task');goView('task','tsk_tbl');
      var ths=qa('#ntPage .nt-tbl thead th').map(txt).filter(Boolean);
      var cols=(A.ui.vcfg.tsk_tbl&&A.ui.vcfg.tsk_tbl.cols)||null;
      ck('① 旧列配置里的「关联月报」被一次性摘除',
        ths.indexOf('关联月报')<0&&(!cols||cols.indexOf('monthlyIds')<0),ths.join('|')+' cols='+(cols||'null'));

      // ② 任务字段面板：系统字段组 = 2，普通列表无关联月报
      openPanel();
      var l1=labels();
      var head=qa('[data-vcols-panel] .vcols-row.sec')[0];
      ck('② 任务面板关联月报在归属组，系统字段组含 3 项',
        l1.indexOf('关联月报')>=0&&!!head&&txt(head).indexOf('3')>=0,l1.join('|')+' head='+(head?txt(head):'none'));

      // ③ 展开后完成日期/关联月报在最后两行，且默认未勾选
      if(head)head.click();
      var l2=labels();
      var iDone=l2.indexOf('完成日期'),iCreate=l2.indexOf('创建日期'),iUpdate=l2.indexOf('更新日期');
      var cb=q('[data-vcols-panel] input[data-colkey="monthlyIds"]');
      ck('③ 系统字段含完成/创建/更新，关联月报默认未勾选',
        iDone>=0&&iCreate>=0&&iUpdate===l2.length-1&&!!cb&&cb.checked===false,l2.slice(-4).join('|'));

      // ④ 任务弹窗基础段：系统字段排最后
      forceModal('task',A.data.dev.tasks[0].id);
      var ml=modalLabels();
      ck('④ 任务弹窗以 备注/关联月报 收尾（系统字段移出表单）',
        ml.slice(-2).join(',')==='备注,关联月报',ml.slice(-3).join('|'));
      A.closeModal();

      // ⑤ 结局面板：月报进系统字段组、默认隐藏
      if(q('[data-vcols-panel]')){var vb=q('[data-act="vccols"]');if(vb)vb.click()}
      goPage('ending');goView('ending','end_tbl');
      openPanel();
      var e1=labels();
      var eh=qa('[data-vcols-panel] .vcols-row.sec')[0];
      if(!q('[data-vcols-panel] input[data-colkey="yearlyIds"]')&&eh)eh.click();
      var e2=labels();
      ck('⑤ 结局的「关联年报」在归属组且默认隐藏',
        (function(){var cb=q('[data-vcols-panel] input[data-colkey="yearlyIds"]');return (!cb||cb.checked===false)})(),e2.join('|'));

      // ⑥ 结局弹窗：系统字段最后
      forceModal('ending',A.data.ending.items[0].id);
      var el=modalLabels();
      ck('⑥ 结局弹窗以 备注/关联年报 收尾（系统字段移出表单）',el.slice(-2).join(',')==='备注,关联年报',el.slice(-3).join('|'));
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v114';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv114_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
html = html.replace('<body>', '<body>' + SEED);
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=20000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
const chunks = [];
p.stdout.on('data', (x) => chunks.push(Buffer.from(x)));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const dom = Buffer.concat(chunks).toString('utf8');
  const m = dom.match(/<pre id="__v114">([\s\S]*?)<\/pre>/);
  if (!m) { console.log('✗ 探针无输出（页面没跑起来）'); process.exit(1); }
  const r = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  if (r.err) { console.log('✗ 探针抛错：' + r.err); process.exit(1); }
  let bad = 0;
  for (const [name, ok, note] of r.checks) {
    if (!ok) bad++;
    console.log((ok ? '  [PASS] ' : '  [FAIL] ') + name + (note ? '  → ' + note : ''));
  }
  console.log('===== 结果: ' + (r.checks.length - bad) + ' 通过 / ' + bad + ' 失败 =====');
  process.exit(bad ? 1 : 0);
});
