// _qa/diag.js —— 一次性诊断：读真实 DOM 结构
'use strict';
const fs=require('fs'),path=require('path'),os=require('os');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');
const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,dsFields:dsFields,fieldByKey:fieldByKey,rowsOf:rowsOf,curView:curView,dsList:dsList};',
  '  window.__qaApi2={buildBuckets:buildBuckets,groupableKeys:groupableKeys,sortableKeys:sortableKeys};',
  '  window.__qaReady=true;}'
].join('\n');
let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');
const D=[
"(function(){",
"  var out={};",
"  function run(){setTimeout(function(){",
"    var api=window.__api,B=window.__qaApi2;",
"    var tp=(api.data.content.topics||[]).slice(0,2);",
"    var a1={id:api.uid(),name:'__A__',done:false,status:'',priority:'P0',sourceIds:tp.slice(0,2).map(function(t){return t.id}),dueDate:'2099-12-31',order:3,note:''};",
"    var a2={id:api.uid(),name:'__B__',done:false,status:'',priority:'',sourceIds:[],dueDate:'2099-06-01',order:1,note:''};",
"    api.data.dev.actions.push(a1);api.data.dev.actions.push(a2);",
"    api.ui.page='action';api.ui.tab.action='actions';api.refreshAll();",
"    out.pageAfterRefresh=api.ui.page;",
"    out.tabAfter=JSON.stringify(api.ui.tab);",
"    out.curViewAfter=(api.curView()&&api.curView().key)||'NONE';",
"    out.h1=((document.querySelector('#ntPage h1')||{}).textContent)||'NONE';",
"    out.glines2=Array.prototype.slice.call(document.querySelectorAll('#ntPage .gline')).map(function(g){return g.textContent.trim()});",
"    out.actionsLen=api.data.dev.actions.length;",
"    out.view=api.curView()?api.curView().key:'(none)';",
"    var v=api.curView();",
"    out.viewDs=v?v.ds:'(none)';out.viewGroupBy=v&&v.groupBy;",
"    out.rowsOfLen=api.rowsOf(v).length;",
"    out.rowsTitles=api.rowsOf(v).map(function(r){return r.name});",
"    out.groupable=B.groupableKeys('action');",
"    out.hasNLists=document.querySelectorAll('#ntPage .nt-list').length;",
"    out.glines=Array.prototype.slice.call(document.querySelectorAll('#ntPage .gline')).map(function(g){return g.textContent.trim()});",
"    out.liCount=document.querySelectorAll('#ntPage .nt-li').length;",
"    out.liInLists=document.querySelectorAll('#ntPage .nt-list > .nt-li').length;",
"    out.firstListChildren=(function(){var l=document.querySelector('#ntPage .nt-list');return l?l.children.length:-1})();",
"    out.htmlSample=(function(){var n=document.querySelector('#ntPage .nt-list');return n?n.outerHTML.slice(0,300):'(none)'})();",
"    var pre=document.createElement('pre');pre.id='__qa_out';pre.textContent=JSON.stringify(out);document.body.appendChild(pre);",
"  },500)}",
"  var t=0;(function p(){if(window.__qaReady&&window.__api&&window.__api.data){run();return}if(t++>200)return;setTimeout(p,20)})();",
"})();"
].join('\n');
s=s.replace('</body>','<script>'+D+'</'+'script>\n</body>');
const tmp=path.join(os.tmpdir(),'wbqa_diag_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox',
 '--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900',
 '--virtual-time-budget=6000','--dump-dom','file:///'+file.replace(/\\/g,'/')],
 {stdio:['ignore','pipe','pipe']});
let dom='';p.stdout.on('data',d=>dom+=d.toString());
p.on('close',()=>{
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUT');return}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  try{console.log(JSON.stringify(JSON.parse(txt),null,1))}catch(e){console.log(txt.slice(0,800))}
});
