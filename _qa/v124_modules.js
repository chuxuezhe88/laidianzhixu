// v124 模块三批：勾选/去字段/AI模型/主题关联/排期平台（10 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,refreshAll:refreshAll,
    setDone:setDone,isDone:isDone,fieldByKey:fieldByKey,fieldOpts:fieldOpts,dsFields:dsFields,
    ideaName:ideaName,todayStr:todayStr,closeModal:closeModal});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
function go(id){var a=q('#ntTree a[data-page="'+id+'"]');if(a)a.click()}
ready(function(){var A=window.__api;try{
  var t=A.todayStr();
  // 结局勾选
  var en=A.data.ending.items[0];A.setDone('ending',en,true);
  var onOk=en.status==='已达成'&&en.achievedAt===t;
  A.setDone('ending',en,false);
  ck('① 结局勾选→已达成+抵达日期=今天；取消清空',onOk&&en.status!=='已达成'&&!en.achievedAt,'status='+en.status+' date='+en.achievedAt);
  // 图书馆勾选 + 字段
  var co=A.data.content.collection[0];A.setDone('collection',co,true);
  var cOn=co.status==='已完成'&&co.finishedAt===t;A.setDone('collection',co,false);
  ck('② 图书馆勾选→完成日=今天；取消清空',cOn&&!co.finishedAt,'status='+co.status+' date='+co.finishedAt);
  ck('③ 收藏日已删、完成日系统字段',!A.fieldByKey('collection','acquiredAt')&&A.fieldByKey('collection','finishedAt').sys===true,'');
  // 来源 URL 字段面板
  go('source');A.refreshAll();var vb=q('#ntPage [data-act="vccols"]');if(vb&&!q('[data-vcols-panel]'))vb.click();
  ck('④ 来源网址字段出现在字段面板',!!q('[data-vcols-panel] input[data-colkey="url"]'),'');
  // 图书馆侧卡删除
  go('library');A.refreshAll();
  ck('⑤ 图书馆「正在看/读」侧卡已删',txt(q('#ntPage')).indexOf('正在看')<0,'');
  // 知识库提示移入主区
  go('knowledge');A.refreshAll();
  var bn=q('#ntPage .nt-hintbar');
  ck('⑥ 未挂主题提示移到主区 hintbar',!!bn&&txt(bn).indexOf('主题')>=0,bn?txt(bn).slice(0,30):'none');
  // AI模型模块
  ck('⑦ AI模型独立模块且模型有种子',!!q('#ntTree a[data-page="aimodel"]')&&A.data.content.models.length>=6,'n='+A.data.content.models.length);
  ck('⑧ 设置类型选项不再有AI模型、qa.model走新选项',A.SCHEMA.qa.fields().filter(function(f){return f.key==='model'})[0].options().some(function(o){return o.value==='DeepSeek'})&&txt(q('#ntPage')).indexOf('AI 模型')<0,'');
  // 主题：删颜色/关联直显/无看板
  ck('⑨ 主题颜色字段与看板已删',!A.fieldByKey('topic','color')&&A.PAGES.filter(function(p){return p.id==='content'})[0].views.every(function(v){return v.key!=='cnt_brd'}),'');
  go('content');A.refreshAll();
  var ths=qa('#ntPage .nt-tbl th').map(txt);
  ck('⑩ 主题表直接显示关联列',['笔记','收藏','选题','排期','数据','AI问答'].every(function(x){return ths.indexOf(x)>=0}),ths.join('|'));
  // 选题关联图书馆多选
  var src=A.fieldByKey('idea','sourceIds');
  ck('⑪ 选题关联图书馆为多选下拉',src.label==='关联图书馆'&&src.type==='tags'&&src.selbox===true&&src.options().length>=0,'');
  // 排期/平台
  var mf=A.fieldByKey('mplan','ideaId'),rec=A.data.media.schedule[0];
  ck('⑫ 排期对应选题显示标题',mf.label==='对应选题'&&A.ideaName(rec.ideaId)===rec.title,'');
  var pf=['account','url','followers','note'].every(function(k){return !!A.fieldByKey('mediaplatform',k)});
  ck('⑬ 平台必要字段齐全',pf,'');
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v124';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv124_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v124">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
