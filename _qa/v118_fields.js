// v118 字段分类：固定顺序 / 分类面板 / 无拖动 / 显隐仍生效（6 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const PROBE=`
(function(){
 var R={checks:[],err:null};
 function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
 function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
 function q(s){return document.querySelector(s)} function qa(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
 function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
 ready(function(){var A=window.__api;
  try{
   // 故意用倒序保存，验证显示顺序由类别决定而不是保存顺序
   A.ui.vcfg.act_tbl={cols:['abandonedAt','dailyIds','completedAt','note','qualityId','taskId','dueDate','startDate','kind','priority','status'],sortBy:'',sortDir:'asc',groupBy:'',collapsed:{}};
   var a=q('#ntTree a.nav-link[data-page="action"]');if(a)a.click();
   A.ui.tab.action='act_tbl';A.refreshAll();
   var hs=qa('#ntPage .nt-tbl thead th').map(txt).filter(Boolean);
   ck('① 倒序保存的列按 状态/优先级/时间/归属/内容 重排',
     hs.join('|')==='名称|状态|优先级|倒计时|开始日|截止日|类型|所属任务|角色属性|关联日报|备注|完成日期|放弃时间',hs.join('|'));
   // 打开字段面板
   var btn=q('#ntPage [data-act="vccols"]');if(btn)btn.click();
   var cats=qa('[data-vcols-panel] .vcols-cat').map(txt);
   ck('② 字段面板按 核心/时间/归属/内容 分组',cats.join('|')==='核心|时间|归属|内容',cats.join('|'));
   ck('③ 面板不再有 ⠿ 拖柄',qa('[data-vcols-panel] [data-vcdrag]').length===0&&qa('[data-vcols-panel] .vcols-grip').length===0,'');
   ck('④ 系统字段组仍在最后',qa('[data-vcols-panel] .vcols-row.sec').length===1&&txt(qa('[data-vcols-panel] .vcols-row.sec')[0]).indexOf('系统字段')>=0,'');
   // 取消备注显示
   var cb=q('[data-vcols-panel] input[data-colkey="note"]');if(cb)cb.click();
   hs=qa('#ntPage .nt-tbl thead th').map(txt).filter(Boolean);
   ck('⑤ 显隐仍可切换：取消备注后表头无备注',hs.indexOf('备注')<0,hs.join('|'));
   // 再勾回来，且顺序仍在内容类
   cb=q('[data-vcols-panel] input[data-colkey="note"]');if(cb)cb.click();
   hs=qa('#ntPage .nt-tbl thead th').map(txt).filter(Boolean);
   ck('⑥ 勾回后备注回到内容类位置',hs.indexOf('备注')===hs.length-3,hs.join('|'));
  }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
  var pre=document.createElement('pre');pre.id='__v118';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
 });
})();`;
const tmp=path.join(os.tmpdir(),'wbv118_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v118">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
