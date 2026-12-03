// v130 数据契约：导出包装 / 旧格式兼容 / 未来版本拒绝 / UAT 夹具（7 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const FIX=JSON.parse(fs.readFileSync(path.join(ROOT,'demo','uat-v130.json'),'utf8'));
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,exportDocText:exportDocText,unwrapExportDoc:unwrapExportDoc,
    looksLikeDataDoc:looksLikeDataDoc,stageImport:stageImport,closeModal:closeModal});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var FIX=${JSON.stringify(FIX)};var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
ready(function(){var A=window.__api;try{
  var env=JSON.parse(A.exportDocText());
  ck('① 导出为 laidian/exportVersion=1 包装',env.format==='laidian'&&env.exportVersion===1,'');
  ck('② 包装 schemaVersion=7 且 data 不含 _export',env.schemaVersion===7&&env.data&&!Object.prototype.hasOwnProperty.call(env.data,'_export'),'');
  ck('③ 旧无包装文档仍被识别',A.looksLikeDataDoc({dev:{tasks:[]}}),'');
  ck('④ 未来 exportVersion 被拒绝',!A.looksLikeDataDoc({format:'laidian',exportVersion:99,data:{dev:{tasks:[]}}}),'');
  var raw=FIX.data||FIX;
  ck('⑤ 夹具可导入到预览',A.stageImport(FIX,'uat-v130','')===true,'');
  var p=A.ui.impPending||{},d=p.doc||{};
  ck('⑥ 夹具计数：任务6/行动4/收藏4/笔记3/主题3',((d.dev||{}).tasks||[]).length===6&&((d.dev||{}).actions||[]).length===4&&((d.content||{}).collection||[]).length===4&&((d.content||{}).notes||[]).length===3&&((d.content||{}).topics||[]).length===3,'');
  var tasks=((d.dev||{}).tasks||[]),doing=tasks.filter(function(x){return x.status==='进行中'}).length;
  var cols=((d.content||{}).collection||[]),kinds={};cols.forEach(function(x){kinds[x.kind]=(kinds[x.kind]||0)+1});
  ck('⑦ 夹具筛选基线：进行中3 / 书2 / 剧集1 / 电影1',doing===3&&kinds['书']===2&&kinds['剧集']===1&&kinds['电影']===1,'');
  A.closeModal();
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v130c';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv130c_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v130c">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
