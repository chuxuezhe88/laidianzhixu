// v125 单一快速新增 / 排期数据主题多选 / 数据趋势（8 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,setPage:setPage,refreshAll:refreshAll,fieldByKey:fieldByKey,closeModal:closeModal});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
ready(function(){var A=window.__api;try{
  ck('① 只剩侧栏一个快速新增',!!q('#btnQuickSide')&&!q('#btnQuickTop')&&qa('[data-act="quick"]').length===0,'quick='+qa('[data-act="quick"]').length);
  q('#btnQuickSide').click();
  var cards=qa('#modalRoot .quick-card'),labels=cards.map(function(e){return txt(e)}),dss=cards.map(function(e){return e.getAttribute('data-ds')});
  ck('② 快捷面板无死入口（无版本）',dss.indexOf('release')<0,dss.join(','));
  ck('③ 快捷面板含 AI模型 / 角色属性',dss.indexOf('aimodel')>=0&&labels.join(' ').indexOf('角色属性')>=0,dss.join(','));
  A.closeModal();
  var mp=A.fieldByKey('mplan','topicIds'),ms=A.fieldByKey('mstat','topicIds');
  ck('④ 排期主题标签为下拉多选',mp.type==='tags'&&mp.selbox===true,'');
  ck('⑤ 数据复盘主题标签为下拉多选',ms.type==='tags'&&ms.selbox===true,'');
  var media=A.PAGES.filter(function(p){return p.id==='media'})[0];
  var tv=media.views.filter(function(v){return v.key==='med_trend'})[0];
  ck('⑥ 数据复盘新增趋势视图',!!tv&&tv.type==='mtrend'&&tv.noNew===true,tv&&tv.type);
  A.setPage('media');A.ui.tab.media='med_trend';A.refreshAll();
  ck('⑦ 趋势视图渲染 KPI + SVG',!!q('#ntPage svg[role="img"]')&&txt(q('#ntPage')).indexOf('总阅读')>=0,'');
  ck('⑧ 趋势页不再出现页头快速新增',!!q('#btnQuickSide')&&!q('#btnQuickTop')&&qa('#ntPage .page-actions [data-act="quick"]').length===0,'');
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v125';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv125_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v125">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
