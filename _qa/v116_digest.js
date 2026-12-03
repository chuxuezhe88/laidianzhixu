// v116 复盘摘要：完成/超时/放弃 + 周期 + 填入不覆盖（6 条）
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const EDGE=require('./lib/edge');const ROOT=path.resolve(__dirname,'..'),APP=path.join(ROOT,'工作生活台.html');
const PROBE=`
(function(){
 var R={checks:[],err:null};
 function ready(cb){var t=0;(function p(){if(window.__qaReady&&window.__api){cb();return}if(t++>400)return;setTimeout(p,10)})()}
 function ck(n,ok,note){R.checks.push([n,!!ok,note||''])}
 function q(s){return document.querySelector(s)} function txt(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()}
 ready(function(){var A=window.__api;
  try{
   var d=new Date(),t=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
   function add(n){var x=new Date(t+'T00:00:00');x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}
   A.data.dev.tasks.push({id:'q1',title:'完成A',status:'已完成',completedAt:t,due:t,levelId:''});
   A.data.dev.tasks.push({id:'q2',title:'逾期B',status:'进行中',completedAt:'',due:add(-2),levelId:''});
   A.data.dev.tasks.push({id:'q6',title:'未来C',status:'进行中',completedAt:'',due:add(3),levelId:''});
   A.data.dev.actions.push({id:'q3',name:'完成行动',status:'已完成',completedAt:t});
   A.data.dev.actions.push({id:'q4',name:'放弃A',status:'放弃',abandonedAt:t});
   A.data.ending.items.push({id:'q5',name:'搁置A',status:'已搁置',shelvedAt:t});
   var mo=t.slice(0,7);
   A.data.report.monthly.push({id:'m-q',title:'测试月报',month:mo,summary:'手写内容'});
   A.ui.detail=null;A.ui.modal={type:'record',ds:'monthly',id:'m-q'};A.refreshAll();
   var page=txt(q('#modalRoot'));
   ck('① 月报详情出现复盘数据卡',!!q('#modalRoot .rd-card'),'');
   ck('② 完成段含已完成任务/行动',page.indexOf('完成A')>=0&&page.indexOf('完成行动')>=0,'');
   ck('③ 超时段含逾期未完成任务',page.indexOf('逾期B')>=0&&page.indexOf('未完成')>=0,'');
   ck('④ 放弃段含放弃行动与搁置结局',page.indexOf('放弃A')>=0&&page.indexOf('搁置A')>=0,'');
   ck('⑤ 周期显示为当月',page.indexOf(mo+'-01')>=0,'');
   ck('⑤b 未来截止日不算超时',page.indexOf('未来C')<0,'');
   var btn=q('#modalRoot [data-act="rdfill"]');if(btn)btn.click();
   var rec=A.data.report.monthly.filter(function(x){return x.id==='m-q'})[0],sum=rec?rec.summary:'';
   ck('⑥ 填入总结=追加且保留手写内容',sum.indexOf('手写内容')===0&&sum.indexOf('【完成】')>0&&sum.indexOf('【超时】')>0&&sum.indexOf('【放弃】')>0,sum.slice(0,40));
  }catch(e){R.err=(e&&e.name)+': '+(e&&e.message)}
  var pre=document.createElement('pre');pre.id='__v116d';pre.textContent=JSON.stringify(R);document.body.appendChild(pre);
 });
})();`;
const tmp=path.join(os.tmpdir(),'wbv116d_'+Date.now());fs.mkdirSync(tmp,{recursive:true});const file=path.join(tmp,'app.html');
let html=fs.readFileSync(APP,'utf8');const at=html.lastIndexOf('</body>');html=html.slice(0,at)+'<script>'+PROBE+'</'+'script>'+html.slice(at);fs.writeFileSync(file,html,'utf8');
const p=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--user-data-dir='+path.join(tmp,'prof'),'--window-size=1440,900','--virtual-time-budget=20000','--dump-dom','file:///'+file.replace(/\\/g,'/')+'?qa=1'],{stdio:['ignore','pipe','pipe']});
const chunks=[];p.stdout.on('data',x=>chunks.push(Buffer.from(x)));setTimeout(()=>{try{p.kill()}catch(e){}},120000);
p.on('close',()=>{const dom=Buffer.concat(chunks).toString('utf8');const m=dom.match(/<pre id="__v116d">([\s\S]*?)<\/pre>/);if(!m){console.log('✗ 探针无输出');process.exit(1)}const r=JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));if(r.err){console.log('✗ '+r.err);process.exit(1)}let bad=0;for(const [n,ok,note] of r.checks){if(!ok)bad++;console.log((ok?'  [PASS] ':'  [FAIL] ')+n+(note?'  → '+note:''))}console.log('===== 结果: '+(r.checks.length-bad)+' 通过 / '+bad+' 失败 =====');process.exit(bad?1:0)});
