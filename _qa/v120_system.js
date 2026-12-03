// v120 系统字段/创建规则/分类/筛选（10 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const API=`function __qaExpose(){
  setTimeout(function(){
    window.__api=Object.assign(window.__api||{},{data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,refreshAll:refreshAll,newRecForDs:newRecForDs,
      ensureRecordMeta:ensureRecordMeta,dsFields:dsFields,fieldByKey:fieldByKey,fieldCatOf:fieldCatOf,
      isSysReadonlyField:isSysReadonlyField,createdDateOf:createdDateOf,updatedDateOf:updatedDateOf,
      reportSeries:reportSeries,focusSeries:focusSeries,closeModal:closeModal,todayStr:todayStr,findById:findById});
    window.__qaReady=true;
  },0);
}`;
const PROBE=`
(function(){var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
ready(function(){var A=window.__api;
 try{
  var t=A.todayStr();
  // 行动新建
  A.newRecForDs('action');A.closeModal();
  var a=A.data.dev.actions[A.data.dev.actions.length-1];
  ck('① 行动新建：开始日期=创建日期',a.startDate===t&&a.createdAt===t,a.startDate+'/'+a.createdAt);
  ck('② 行动新建：不再默认写截止日',!a.dueDate,'due='+a.dueDate);
  // 任务新建
  A.newRecForDs('task');A.closeModal();
  var tk=A.data.dev.tasks[A.data.dev.tasks.length-1];
  ck('③ 任务新建：开始日期=创建日期',tk.startDate===t&&tk.createdAt===t,tk.startDate+'/'+tk.createdAt);
  // 字段标签/组
  ck('④ 关卡标签=通关日期/开始日期/截止日期',
    A.fieldByKey('level','achievedAt').label==='通关日期'&&A.fieldByKey('level','startDate').label==='开始日期'&&A.fieldByKey('level','targetDate').label==='截止日期','');
  ck('⑤ 关联日报/月报/年报归归属组',
    A.fieldCatOf('action',A.fieldByKey('action','dailyIds'))==='rel'&&A.fieldCatOf('task',A.fieldByKey('task','monthlyIds'))==='rel'&&A.fieldCatOf('ending',A.fieldByKey('ending','yearlyIds'))==='rel','');
  // 系统字段全数据集
  var miss=[];Object.keys(A.SCHEMA).forEach(function(ds){
    var fs=A.dsFields(ds),keys=fs.map(function(f){return f.key});
    if(keys.indexOf('createdAt')<0||keys.indexOf('updatedAt')<0)miss.push(ds);
  });
  ck('⑥ 所有数据集都有创建/更新日期',miss.length===0,miss.join(','));
  // 弹窗系统信息只读
  A.ui.modal={type:'record',ds:'task',id:tk.id};A.refreshAll();
  var meta=txt(q('#modalRoot .nt-sysmeta'));
  ck('⑦ 弹窗右下角显示系统信息',meta.indexOf('创建日期')>=0&&meta.indexOf('更新日期')>=0,meta.slice(0,40));
  ck('⑧ 系统字段不再有可编辑控件',!q('#modalRoot [data-pf="createdAt"]')&&!q('#modalRoot [data-pf="updatedAt"]')&&!q('#modalRoot [data-pf="completedAt"]'),'');
  // 任务筛选右侧
  var na=q('#ntTree a.nav-link[data-page="task"]');if(na)na.click();A.ui.tab.task='tsk_tbl';A.refreshAll();
  var left=txt(q('#ntPage .nt-tool .left')),right=txt(q('#ntPage .nt-tool .right'));
  ck('⑨ 任务页关卡/类型筛选在右侧',left.indexOf('全部关卡')<0&&left.indexOf('全部类型')<0&&right.indexOf('全部关卡')>=0&&right.indexOf('全部类型')>=0,left.slice(0,30)+' | '+right.slice(0,40));
 }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v120';pre.textContent=JSON.stringify(R); document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv120_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v120">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
