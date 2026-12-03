// v123 角色属性：改名 / 属性类别选项 / 示例属性清空（5 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,refreshAll:refreshAll,dsFields:dsFields,fieldByKey:fieldByKey,fieldOpts:fieldOpts});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var R={checks:[],err:null};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
ready(function(){var A=window.__api;try{
  ck('① 模块名恢复为角色属性',A.SCHEMA.quality.label==='角色属性',A.SCHEMA.quality.label);
  var opts=A.fieldOpts(A.fieldByKey('quality','kind')).map(function(o){return o.value||o.label});
  ck('② 属性类别选项=力量/头脑/魅力',opts.join('|')==='力量|头脑|魅力',opts.join('|'));
  ck('③ 示例属性名称已删除',A.data.quality.items.length===0,'n='+A.data.quality.items.length);
  ck('④ 任务/关卡字段标签为角色属性',A.fieldByKey('task','qualityId').label==='角色属性'&&A.fieldByKey('level','qualityId').label==='角色属性','');
  var a=q('#ntTree a[data-page="quality"]');if(a)a.click();A.refreshAll();
  var rows=qa('#ntPage .nt-tbl tbody tr[data-ds="quality"]');
  ck('⑤ 角色属性页为空列表（无示例行）',rows.length===0,'rows='+rows.length);
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v123';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv123_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v123">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
