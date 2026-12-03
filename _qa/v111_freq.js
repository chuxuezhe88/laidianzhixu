// v111 习惯频率：选项/条件字段/到期判定/配额/仪表盘与矩阵（10 条）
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
  function forceModal(ds,id){var A=window.__api;A.ui.detail=null;A.ui.modal={type:'record',ds:ds,id:id};A.refreshAll()}
  function labelsOf(){return qa('#modalRoot .nprow').filter(function(x){return !!x.querySelector('[data-pf]')&&!!x.querySelector('.npk span')}).map(function(x){return txt(x.querySelector('.npk span'))})}
  ready(function(){
    var A=window.__api,Q=window.__qaApi2;
    try{
      var today=Q.todayStr(), iso=(function(){var d=new Date(today+'T00:00:00').getDay();return d===0?7:d})();
      function mk(id,name,freq,extra){var o={id:id,name:name,icon:'',freq:freq,levelId:'',startDate:today,target:1,unit:'次',note:''};if(extra)for(var k in extra)o[k]=extra[k];return o}
      function setDefs(defs,logs){A.data.habit.defs=defs;A.data.habit.logs=logs||[];A.refreshAll()}
      A.data.habit.defs=[mk('h1','每天习惯','daily')];A.data.habit.logs=[];A.refreshAll();

      // ① 频率选项
      forceModal('habit','h1');
      var fsel=q('#modalRoot select[data-pf="freq"]');
      var opts=fsel?Array.prototype.slice.call(fsel.options).map(function(o){return o.textContent.trim()}):[];
      ck('① 频率下拉含 每天/工作日/周末/指定几天/每隔N天/每周N次/每月固定日',
        ['每天','工作日','周末','每周指定几天','每隔 N 天','每周 N 次','每月固定日'].every(function(x){return opts.indexOf(x)>=0}),opts.join('|'));

      // ② 条件字段
      A.data.habit.defs[0].freq='custom';A.data.habit.defs[0].freqDays=[String(iso)];A.refreshAll();
      forceModal('habit','h1');
      var c1=!!q('#modalRoot [data-mselwrap="freqDays"]')&&!q('#modalRoot [data-pf="freqN"]')&&!q('#modalRoot [data-pf="freqWeekN"]');
      A.data.habit.defs[0].freq='everyN';A.data.habit.defs[0].freqN=2;A.refreshAll();
      forceModal('habit','h1');
      var c2=!!q('#modalRoot [data-pf="freqN"]')&&!q('#modalRoot [data-pf="freqWeekN"]');
      A.data.habit.defs[0].freq='weeklyN';A.data.habit.defs[0].freqWeekN=3;A.refreshAll();
      forceModal('habit','h1');
      var c3=!!q('#modalRoot [data-pf="freqWeekN"]')&&!q('#modalRoot [data-pf="freqN"]');
      ck('② 星期几/间隔天数/每周次数只在对应频率下出现',c1&&c2&&c3,'c1='+c1+' c2='+c2+' c3='+c3);
      A.closeModal();

      // ③ 到期判定：daily/workday/weekend/custom
      var daily=mk('d','日','daily'),wd=mk('w','工作日','workday'),we=mk('e','周末','weekend'),
          cu=mk('c','自定义','custom',{freqDays:[String(iso)]}),cu2=mk('c2','自定义2','custom',{freqDays:[String(iso===7?1:iso+1)]});
      ck('③ 每天/工作日/周末/指定星期几的今日判定',
        Q.habitDueOn(daily,today)===true&&Q.habitDueOn(wd,today)===(iso<=5)&&Q.habitDueOn(we,today)===(iso>=6)&&
        Q.habitDueOn(cu,today)===true&&Q.habitDueOn(cu2,today)===false,
        'iso='+iso);

      // ④ 每隔 N 天
      var ev1=mk('n1','隔2天','everyN',{freqN:2,startDate:Q.addDays(today,-4)});
      var ev2=mk('n2','隔2天错位','everyN',{freqN:2,startDate:Q.addDays(today,-3)});
      ck('④ 每隔 2 天：第 4 天到期、第 3 天不到期',
        Q.habitDueOn(ev1,today)===true&&Q.habitDueOn(ev2,today)===false,'');

      // ⑤ 每月固定日
      var dayNo=Number(today.slice(8,10));
      var other=dayNo===1?2:1;
      var mon1=mk('m1','每月今天','monthly',{startDate:today});
      var mon2=mk('m2','每月他日','monthly',{startDate:today.slice(0,8)+String(other<10?'0'+other:other)});
      ck('⑤ 每月固定日：开始日即今天 → 今天到期；其他日期 → 不到期',
        Q.habitDueOn(mon1,today)===true&&Q.habitDueOn(mon2,today)===false,'day='+dayNo);

      // ⑥ 每周 N 次配额
      var wk=mk('k','每周两次','weeklyN',{freqWeekN:2});
      var before=Q.habitDueOn(wk,today);
      A.data.habit.defs=[wk];A.data.habit.logs=[{id:'l1',habitId:'k',date:today,note:''},{id:'l2',habitId:'k',date:today,note:''}];A.refreshAll();
      var after=Q.habitDueOn(wk,today),qt=Q.habitQuotaText(wk);
      ck('⑥ 每周 2 次：0 次时到期、做满 2 次后不再到期，进度=2/2',
        before===true&&after===false&&qt==='本周 2/2',qt);

      // 夹具：daily + 非今日频率
      var other=mk('o','非今日','weekend');
      if(iso>=6)other.freq='workday';
      var dueHabit=mk('z','今日习惯','daily');
      setDefs([dueHabit,other],[]);

      // ⑦ 仪表盘今日打卡只列今日该做
      goPage('home');goView('home','todaycheck');
      var cards=qa('#ntPage .nt-gl .gl-card');
      var head=txt(q('#ntPage .page-primary .gline'));
      ck('⑦ 仪表盘今日打卡只列今日该做的习惯',cards.length===1&&head.indexOf('共 1')>=0,head+' cards='+cards.length);


      // ⑨ 本周矩阵：非应做日 —；每周 N 次显示 n/目标
      var wk2=mk('k2','每周三次','weeklyN',{freqWeekN:3});
      setDefs([dueHabit,other,wk2],[]);
      goPage('home');goView('home','weekhabit');
      var rows=qa('#ntPage .nt-tbl tbody tr');
      var otherRow=rows.filter(function(r){return txt(r).indexOf('非今日')>=0})[0];
      var wkRow=rows.filter(function(r){return txt(r).indexOf('每周三次')>=0})[0];
      var dashes=otherRow?Array.prototype.slice.call(otherRow.querySelectorAll('td')).filter(function(td){return txt(td)==='—'}).length:0;
      ck('⑨ 本周矩阵：非应做日显示 —，每周 N 次末列为 0 / 3',
        !!otherRow&&dashes>0&&!!wkRow&&txt(wkRow).indexOf('0 / 3')>=0,'dash='+dashes);

      // ⑩ 习惯表今日列：该做给按钮、不该做给 —、配额满给本周完成
      setDefs([dueHabit,other,wk],[]);
      A.data.habit.logs=[{id:'x1',habitId:'k',date:today,note:''},{id:'x2',habitId:'k',date:today,note:''}];
      goPage('habit');goView('habit','hab_tbl2');A.refreshAll();
      var rr=qa('#ntPage .nt-tbl tbody tr');
      var r1=rr.filter(function(r){return txt(r).indexOf('今日习惯')>=0})[0];
      var r2=rr.filter(function(r){return txt(r).indexOf('非今日')>=0})[0];
      var rk=rr.filter(function(r){return txt(r).indexOf('每周两次')>=0})[0];
      ck('⑩ 习惯表今日列：按钮 / — / 本周完成',
        !!r1&&!!r1.querySelector('[data-act="checkin"]')&&!!r2&&txt(r2).indexOf('—')>=0&&!!rk&&txt(rk).indexOf('本周完成')>=0,
        'r1='+!!r1+' btn='+!!(r1&&r1.querySelector('[data-act="checkin"]'))+' r2='+!!r2+' dash='+(r2&&txt(r2).indexOf('—')>=0)+' rk='+!!rk+' done='+(rk&&txt(rk).indexOf('本周完成')>=0)+' | '+(rk?txt(rk):''));
    }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
    var pre=document.createElement('pre');pre.id='__v111';pre.textContent=JSON.stringify(R);
    document.body.appendChild(pre);
  });
})();
`;

const tmp = path.join(os.tmpdir(), 'wbv111_' + Date.now());
fs.mkdirSync(tmp, { recursive: true });
const file = path.join(tmp, 'app.html');
let html = fs.readFileSync(APP, 'utf8');
const at = html.lastIndexOf('</body>');
html = html.slice(0, at) + '<script>' + PROBE + '</' + 'script>' + html.slice(at);
fs.writeFileSync(file, html, 'utf8');

const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox',
  '--user-data-dir=' + path.join(tmp, 'prof'), '--window-size=1440,900',
  '--virtual-time-budget=25000', '--dump-dom', 'file:///' + file.replace(/\\/g, '/') + '?qa=1'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
const chunks = [];
p.stdout.on('data', (x) => chunks.push(Buffer.from(x)));
setTimeout(() => { try { p.kill(); } catch (e) {} }, 120000);
p.on('close', () => {
  const dom = Buffer.concat(chunks).toString('utf8');
  const m = dom.match(/<pre id="__v111">([\s\S]*?)<\/pre>/);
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
