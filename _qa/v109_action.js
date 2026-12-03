// v109 行动：弹窗字段顺序 + 角色属性改名 + 表格默认列 + 倒计时（8 条）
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
  function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
  function q(s){return document.querySelector(s)}
  function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
  function today(){var x=new Date();return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}
  function addDays(d,n){var x=new Date(d+'T00:00:00');x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click()}
  function goView(id,key){window.__api.ui.tab[id]=key;window.__api.refreshAll()}
  function ths(){return qa('#ntPage .nt-tbl thead th').map(txt)}
  function cdCell(a){
    var ix=ths().indexOf('倒计时');
    var tr=q('#ntPage .nt-tbl tbody tr[data-ds="action"][data-id="'+a.id+'"]');
    if(!tr||ix<0)return null;
    return txt(tr.children[ix]);
  }
  ready(function(){
    var api=window.__api;
    try{
      var a=api.data.dev.actions[0], t=today();
      var oldDue=a.dueDate,oldStart=a.startDate;

      // ① 弹窗字段顺序
      goPage('action');goView('action','act_tbl');
      api.ui.detail=null;api.ui.modal={type:'record',ds:'action',id:a.id};api.refreshAll();
      var labels=qa('#modalRoot .nprow').filter(function(r){return !!r.querySelector('[data-pf]')&&!!r.querySelector('.npk span')}).map(function(r){return txt(r.querySelector('.npk span'))});
      var want=['状态','优先级','类型','开始日','截止日','所属任务','角色属性','备注','关联日报'];
      ck('① 行动弹窗字段顺序 = 状态/优先级/类型/开始日/截止日/所属任务/角色属性/备注/关联日报',
        JSON.stringify(labels)===JSON.stringify(want),labels.join('|'));

      // ② 全站改名
      var mt=txt(q('#modalRoot'));
      ck('② 弹窗显示「角色属性」，不再出现「所属属性」',
        labels.indexOf('角色属性')>=0&&mt.indexOf('所属属性')<0,'');
      api.closeModal();

      // ③ 表格默认表头顺序
      goView('action','act_tbl');
      var hs=ths().filter(function(x){return !!x});
      var wantH=['名称','状态','优先级','倒计时','开始日','截止日','类型','所属任务','角色属性','备注'];
      ck('③ 行动表格默认列 = 名称/状态/优先级/倒计时/开始日/截止日/类型/所属任务/角色属性/备注',
        JSON.stringify(hs)===JSON.stringify(wantH),hs.join('|'));

      // ④ 系统字段仍默认隐藏
      ck('④ 系统字段（完成日期/关联日报）仍默认隐藏',
        hs.indexOf('完成日期')<0&&hs.indexOf('关联日报')<0,hs.join('|'));

      // ⑤ 截止日未来
      a.dueDate=addDays(t,3);a.startDate='';api.refreshAll();
      ck('⑤ 截止日今天+3 → 倒计时「3 天后」',cdCell(a)==='3 天后',cdCell(a));

      // ⑥ 截止日已过
      a.dueDate=addDays(t,-2);a.startDate='';api.refreshAll();
      ck('⑥ 截止日已过 2 天 → 「逾期 2 天」',cdCell(a)==='逾期 2 天',cdCell(a));

      // ⑦ 只有开始日（未来）
      a.dueDate='';a.startDate=addDays(t,4);api.refreshAll();
      ck('⑦ 无截止日、开始日在 4 天后 → 「4 天后开始」',cdCell(a)==='4 天后开始',cdCell(a));

      // ⑧ 只有开始日（过去）/ 都没有
      a.dueDate='';a.startDate=addDays(t,-3);api.refreshAll();
      var c8=cdCell(a);
      a.dueDate='';a.startDate='';api.refreshAll();
      var c9=cdCell(a);
      ck('⑧ 开始日已过 3 天 → 「已开始 3 天」；两个日期都空 → 「—」',
        c8==='已开始 3 天'&&c9==='—',c8+' / '+c9);

      // ⑩ 概览条：行动只留行动口径，习惯数在习惯页
      function ovLabels(){return qa('#ntPage .overview-strip .ov-item .ov-k').map(txt)}
      goPage('action');goView('action','act_tbl');
      var ao=ovLabels();
      goPage('habit');goView('habit','hab_tbl');
      var ho=ovLabels();
      ck('⑩ 行动概览只剩「今日待做行动/行动总数」，打卡与习惯统计在习惯页',
        JSON.stringify(ao)===JSON.stringify(['今日待做行动','行动总数'])&&
        JSON.stringify(ho)===JSON.stringify(['习惯','今日已打卡','关联关卡']),ao.join('|')+' / '+ho.join('|'));

      // ⑨ 旧列配置一次性迁移：act_tbl 重置为新默认列，其他视图配置保留
      var vc=api.ui.vcfg||{}, ac=vc.act_tbl||{}, tc=vc.tsk_tbl||{};
      ck('⑨ 旧 act_tbl 列配置被重置，任务表保留并补开始日期',
        !ac.cols&&JSON.stringify(tc.cols)===JSON.stringify(['status','startDate']),JSON.stringify({act:ac.cols,tsk:tc.cols}));

      a.dueDate=oldDue;a.startDate=oldStart;
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v109';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv109_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
html = html.replace('<body>', '<body>' + "<script>try{localStorage.setItem('wb_xiren_vcfg_v2',JSON.stringify({act_tbl:{cols:['status','taskId','priority','startDate','dueDate','kind','qualityId'],groupBy:'',sortBy:'',sortDir:'asc'},tsk_tbl:{cols:['status'],groupBy:'',sortBy:'',sortDir:'asc'}}));localStorage.removeItem('wb_xiren_vcfg_v109cols')}catch(e){}</script>");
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
  const m = dom.match(/<pre id="__v109">([\s\S]*?)<\/pre>/);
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
