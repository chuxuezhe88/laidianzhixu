// v130 移动伴侣：筛选抽屉 + 任务卡片 + 无横向溢出（8 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const FIX=JSON.parse(fs.readFileSync(path.join(ROOT,'demo','uat-v130.json'),'utf8'));
const API=`function __qaExpose(){setTimeout(function(){
  window.__api=Object.assign(window.__api||{},{data:data,ui:ui,setPage:setPage,refreshAll:refreshAll,
    stageImport:stageImport,applyImport:applyImport,closeModal:closeModal,rowsOf:rowsOf});
  window.__qaReady=true;
},0);}`;
const PROBE=`
(function(){var FIX=${JSON.stringify(FIX)};var R={checks:[],err:null,info:{}};
function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
function q(s){return document.querySelector(s)}function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
ready(function(){var A=window.__api;try{
  A.stageImport(FIX,'uat-v130','');A.applyImport('overwrite',{confirmed:true});
  A.setPage('task');A.refreshAll();
  var btn=q('#ntPage [data-act="mfilter"]');
  R.info.viewport=window.innerWidth;R.info.btn=!!btn&&getComputedStyle(btn).display!=='none';
  ck('① 390px 下有筛选按钮',!!btn&&getComputedStyle(btn).display!=='none',R.info.viewport);
  btn.click();
  var tool=q('#ntPage .nt-tool'),wrap=q('#ntPage .vfilter-wrap');
  ck('② 点击后打开底部筛选抽屉',!!tool&&tool.classList.contains('mfilter-open')&&!!wrap&&getComputedStyle(wrap).display!=='none','');
  var sel=q('#ntPage select[data-vfilter="status"]');
  ck('③ 抽屉里保留任务状态筛选',!!sel,'');
  sel.value='进行中';sel.dispatchEvent(new Event('change',{bubbles:true}));
  var rows=qa('#ntPage .tbl-mcards tr.row');
  ck('④ 选进行中后结果 3 条且抽屉不关闭',rows.length===3&&q('#ntPage .nt-tool').classList.contains('mfilter-open'),'rows='+rows.length);
  ck('⑤ 筛选按钮显示已选 1 项',txt(q('#ntPage [data-act="mfilter"]')).indexOf('筛选 · 1')>=0,txt(q('#ntPage [data-act="mfilter"]')));
  var cardRow=q('#ntPage .tbl-mcards tr.row');
  ck('⑥ 任务行已卡片化且有字段标签',!!cardRow&&getComputedStyle(cardRow).display==='block'&&qa('#ntPage .tbl-mcards tr.row td[data-label]').length>0,'');
  q('#ntPage .mfilter-done').click();
  ck('⑦ 点「查看结果」关闭抽屉',!q('#ntPage .nt-tool').classList.contains('mfilter-open'),'');
  q('#ntPage [data-act="mfilter"]').click();
  window.__wbBackHandled=false;
  window.dispatchEvent(new Event('wb-back'));
  ck('⑧ 返回键先关闭筛选抽屉（页面不退出）',window.__wbBackHandled===true&&!q('#ntPage .nt-tool').classList.contains('mfilter-open'),'');
  q('#ntPage [data-act="mfilter"]').click();
  q('.nav-link[data-page="settings"]').click();
  ck('⑨ 换页自动关闭筛选抽屉（不留空抽屉）',!q('#ntPage .nt-tool').classList.contains('mfilter-open'),'');
  ck('⑩ 390px 页面无横向溢出',document.documentElement.scrollWidth<=window.innerWidth+1,document.documentElement.scrollWidth+'/'+window.innerWidth);
}catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
 var pre=document.createElement('pre');pre.id='__v130m';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
});})();`;
const tmp=path.join(os.tmpdir(),'wbv130m_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');html=html.replace('/* QA-EXPOSE-ANCHOR */',API+'\n/* QA-EXPOSE-ANCHOR */');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=390,844','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v130m">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
