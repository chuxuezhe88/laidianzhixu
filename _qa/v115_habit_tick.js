// v115 习惯滴答式：清单视图 + 月历/统计弹窗 + 补打卡（9 条）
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
  function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click()}
  function goView(id,key){window.__api.ui.tab[id]=key;window.__api.refreshAll()}
  function forceModal(id){var A=window.__api;A.ui.detail=null;A.ui.modal={type:'record',ds:'habit',id:id};A.refreshAll()}
  ready(function(){
    var A=window.__api,Q=window.__qaApi2;
    try{
      var today=Q.todayStr(),y=Q.addDays(today,-1);
      // 夹具：一个每天习惯，开始于 10 天前，无日志
      A.data.habit.defs=[{id:'h1',name:'每日阅读',icon:'dumb',freq:'daily',levelId:'',startDate:Q.addDays(today,-10),target:1,unit:'次',note:''}];
      A.data.habit.logs=[];
      goPage('habit');goView('habit','hab_tbl');

      // ① 清单为默认，5 个视图
      var tabs=qa('#ntPage [data-vtab]').map(txt);
      var rows=qa('#ntPage .hb-row');
      ck('① 习惯页默认清单视图（3 视图：清单/表格/画廊）',
        tabs.join('|')==='习惯|表格|画廊'&&rows.length===1,tabs.join('|')+' rows='+rows.length);

      // ② 行内圆圈打卡
      var btn=q('#ntPage .hb-row .hb-check');
      if(btn)btn.click();
      var live=A.data.habit.logs.filter(function(l){return !Q.isGone(l)}).length;
      var doneRow=!!q('#ntPage .hb-row.done');
      ck('② 行内圆圈打卡：新增今日日志，行变已完成',live===1&&doneRow,'live='+live+' done='+doneRow);

      // ③ 弹窗结构：头部/月历/统计/设置
      forceModal('h1');
      var hasHead=!!q('#modalRoot .hb-mhead')&&!!q('#modalRoot .hb-mname');
      var hasCal=!!q('#modalRoot .hb-cal')&&qa('#modalRoot .hb-cell:not(.blank)').length>0;
      var hasStats=qa('#modalRoot .hb-stats .hb-stat').length===4;
      var hasSet=!!q('#modalRoot select[data-pf="freq"]')&&!!q('#modalRoot [data-pf="note"]');
      ck('③ 弹窗含 头部名称/月历/4 项统计/设置表单',hasHead&&hasCal&&hasStats&&hasSet,
        'head='+hasHead+' cal='+hasCal+' stats='+hasStats+' set='+hasSet);

      // ④ 点过去应做日补打卡（若昨天跨月，先翻到上个月）
      window.confirm=function(){return true};
      if(y.slice(0,7)!==today.slice(0,7)){
        var pv=q('#modalRoot [data-act="hbprev"]');if(pv){pv.click();}
      }
      var cellY=q('#modalRoot .hb-cell[data-date="'+y+'"]');
      if(cellY)cellY.click();
      var live2=A.data.habit.logs.filter(function(l){return !Q.isGone(l)}).length;
      var cellY2=q('#modalRoot .hb-cell[data-date="'+y+'"]');
      ck('④ 月历点昨天补打卡：日志 +1 且格子变完成态',
        !!cellY&&live2===2&&!!cellY2&&cellY2.className.indexOf('on')>=0,'live='+live2);

      // ⑤ 再点同一格取消（confirm=true）
      var cellY3=q('#modalRoot .hb-cell[data-date="'+y+'"]');
      if(cellY3)cellY3.click();
      var live3=A.data.habit.logs.filter(function(l){return !Q.isGone(l)}).length;
      ck('⑤ 再点已完成日取消打卡：有效日志 -1',live3===1,'live='+live3);

      // ⑥ 统计四项标签
      var ks=qa('#modalRoot .hb-stat .k').map(txt);
      ck('⑥ 统计 = 连续/累计/最长/本月完成',ks.join('|')==='连续|累计|最长|本月完成',ks.join('|'));

      // ⑦ 月历翻月
      var title1=txt(q('#modalRoot .hb-calhead b'));
      var prev=q('#modalRoot [data-act="hbprev"]');
      if(prev)prev.click();
      var title2=txt(q('#modalRoot .hb-calhead b'));
      var next=q('#modalRoot [data-act="hbnext"]');
      if(next)next.click();
      var title3=txt(q('#modalRoot .hb-calhead b'));
      ck('⑦ 月历可翻上/下月',title1!==title2&&title1===title3,title1+' → '+title2+' → '+title3);

      // ⑧ 表格视图保留
      A.closeModal();
      goView('habit','hab_tbl2');
      var ths=qa('#ntPage .nt-tbl thead th').map(txt).filter(Boolean);
      ck('⑧ 表格视图仍可用（名称/所属关卡/频率…）',
        !!q('#ntPage .nt-tbl')&&ths.indexOf('名称')>=0&&ths.indexOf('频率')>=0,ths.join('|'));

      // ⑨ 清单里的完成态与配额文案
      goView('habit','hab_tbl');
      var sub=txt(q('#ntPage .hb-row .hb-sub'));
      ck('⑨ 清单行显示频率/配额与连续天数',
        sub.indexOf('每天')>=0&&/本月|本周/.test(sub)===false&&!!q('#ntPage .hb-streak'),sub);
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v115';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv115_' + Date.now());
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
const chunks = [];
p.stdout.on('data', (x) => chunks.push(Buffer.from(x)));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const dom = Buffer.concat(chunks).toString('utf8');
  const m = dom.match(/<pre id="__v115">([\s\S]*?)<\/pre>/);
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
