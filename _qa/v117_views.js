// v117 视图交互：画廊分组 / 筛选条在右 / 画廊倒计时 / 专注粒度（7 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');
const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const PROBE=`
(function(){
 var R={checks:[],err:null};
 function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
 function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
 function q(s){return document.querySelector(s)} function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
 function goPage(id){var a=q('#ntTree a.nav-link[data-page="'+id+'"]');if(a)a.click()}
 function goView(id,k){window.__api.ui.tab[id]=k;window.__api.refreshAll()}
 ready(function(){var A=window.__api;
  try{
   var t=(function(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})(),add=function(d,n){var x=new Date(d+'T00:00:00');x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
   // ① 任务画廊分组
   A.data.dev.tasks[0].due=add(t,2);
   A.ui.vcfg.tsk_gal={groupBy:'status',sortBy:'',sortDir:'asc',cols:null,collapsed:{}};
   goPage('task');goView('task','tsk_gal');
   var grps=qa('#ntPage .nt-grp');
   ck('① 任务画廊出现分组段',grps.length>=1,'groups='+grps.length);
   // ② 分组选项只含单值 select（无关联月报 tags）
   var gsel=q('#ntPage [data-vcfg="groupBy"]'),opts=gsel?Array.prototype.slice.call(gsel.options).map(function(o){return o.value}):[];
   ck('② 画廊分组候选不含 tags 字段',opts.indexOf('monthlyIds')<0&&opts.indexOf('status')>=0,opts.join(','));
   // ③ 筛选条在右侧，左侧无「筛选」
   var left=txt(q('#ntPage .nt-tool .left')),right=txt(q('#ntPage .nt-tool .right'));
   ck('③ 筛选在右侧配置组、左侧不再夹筛选',left.indexOf('筛选')<0&&right.indexOf('筛选')>=0,left.slice(0,40)+' | '+right.slice(0,40));
   // ④ 任务画廊卡片倒计时
   var cm=txt(q('#ntPage'));
   ck('④ 任务画廊卡片显示截止倒计时',cm.indexOf('2 天后')>=0,cm.slice(0,80));
   // ⑤ 关卡画廊倒计时
   A.data.level.items[0].targetDate=add(t,5);
   goPage('level');goView('level','lvl_gal');
   var lc=q('#ntPage .gl-card'),lm=lc?txt(lc.querySelector('.gl-m')):'';
   ck('⑤ 关卡画廊卡片显示目标倒计时',lm.indexOf('5 天后')>=0,lm);
   // ⑥ 专注 4 粒度（补一条当天记录，避免空态）
   A.data.report.pomodoro.push({id:'qa117p',date:t,minutes:30});
   goPage('focus');goView('focus','stats');
   var chips=qa('#ntPage [data-act="focusgran"]').map(txt);
   ck('⑥ 专注统计有日/月/年三个粒度（周已删除）',chips.join('|')==='日|月|年',chips.join('|'));
   // ⑦ 切到月后图表标题变近 12 月，且不存在周按钮
   var wk=q('#ntPage [data-act="focusgran"][data-v="month"]');if(wk)wk.click();
   var page=txt(q('#ntPage'));
   ck('⑦ 切月粒度后标题=近 12 月专注时长，且无周按钮',page.indexOf('近 12 月专注时长')>=0&&!q('#ntPage [data-v="week"]'),'');
  }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
  var pre=document.createElement('pre');pre.id='__v117';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
 });
})();`;
const tmp=path.join(os.tmpdir(),'wbv117_'+Date.now());fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');let html=fs.readFileSync(APP,'utf8');const at=html.lastIndexOf('</body>');
html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v117">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
