// v121 趋势：五域 / 完成+活跃 / 专注移出（8 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,refreshAll:refreshAll,
    reportSeries:reportSeries,focusSeries:focusSeries,todayStr:todayStr,dsFields:dsFields});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
ready(function(){var A=window.__api;
 try{
  var t=A.todayStr();
  A.data.dev.tasks.push({id:'tq1',title:'趋势完成任务',status:'已完成',completedAt:t,createdAt:t,due:t,levelId:''});
  A.data.dev.tasks.push({id:'tq2',title:'趋势进行任务',status:'进行中',createdAt:t,due:'',levelId:''});
  A.data.dev.actions.push({id:'aq1',name:'趋势完成行动',status:'已完成',completedAt:t,createdAt:t});
  A.data.dev.actions.push({id:'aq2',name:'趋势进行行动',status:'推进中',createdAt:t});
  A.data.level.items.push({id:'lq1',name:'趋势通关关卡',status:'done',achievedAt:t,createdAt:t});
  A.data.level.items.push({id:'lq2',name:'趋势进行关卡',status:'doing',createdAt:t});
  var hb=A.data.habit.defs[0];A.data.habit.logs.push({id:'hq1',habitId:hb.id,date:t,value:1});
  A.data.report.pomodoro.push({id:'pq1',date:t,minutes:50});
  var d=A.reportSeries('day'),keys=d.series.map(function(s){return s.key});
  ck('① 五个域且无专注',keys.join('|')==='log|habit|action|task|level',keys.join('|'));
  var last=d.buckets.length-1;
  ck('② 打卡/任务/行动/关卡完成数按桶统计',
    d.series[0].done[last]>=1&&d.series[3].done[last]>=1&&d.series[2].done[last]>=1&&d.series[4].done[last]>=1,
    d.series.map(function(s){return s.key+':'+s.done[last]}).join(','));
  ck('③ 任务/行动/关卡期末活跃数存在且含进行中记录',
    d.series[3].active[last]>=1&&d.series[2].active[last]>=1&&d.series[4].active[last]>=1,
    d.series.slice(2).map(function(s){return s.key+':'+s.active[last]}).join(','));
  ck('④ 习惯完成=有打卡的不同习惯数',d.series[1].done[last]>=1,'habit='+d.series[1].done[last]);
  ck('⑤ 习惯期末活跃=进行中习惯数',d.series[1].active[last]>=1,'active='+d.series[1].active[last]);
  ck('⑥ 打卡序列无 active',d.series[0].active===null,String(d.series[0].active));
  var fs=A.focusSeries('day');
  ck('⑦ 专注独立序列保留 50 分钟',fs.series.values[fs.buckets.length-1]===50,fs.series.values[fs.buckets.length-1]);
  var na=q('#ntTree a[data-page="report"]');if(na)na.click();A.ui.tab.report='rtrend';A.refreshAll();
  var page=txt(q('#ntPage'));
  ck('⑧ 趋势页显示打卡/习惯/行动/任务/关卡且不显示专注',
    ['打卡','习惯','行动','任务','关卡'].every(function(x){return page.indexOf(x)>=0})&&page.indexOf('专注时长')<0,page.slice(0,80));
 }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v121';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv121_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v121">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
