// _qa/v71b.js —— 【v71】历史映射的**端到端**验证：预置旧数据 → 真实 boot → 看值变没变
// 为什么还要这一套：v71f.js 是在内存里调 normalize()，证明了「函数会映射」；
//   但工程师当初踩的坑是**调用路径传错**（传 STRUCT 二级键 tasks 而非 dev/tasks），
//   表现为「映射一次都没命中、完全静默」。要证明这种失效不存在，必须走**真实启动链路**：
//     localStorage 里塞一份 v70 形状的旧数据（priority='P0'/'P1'/'P2'）
//       → boot = data=normalize(loadLocal()||seed())  ← 逐字真实
//       → 断言 data 里的值已变 / 表格 pill 已变 / 编辑器下拉已选中新值 / 已回写落盘
// 注入点在主 <script> 之前（主脚本在 <body> 后第一个 <script>），保证 boot 时数据已就位。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');
const LS_KEY='wb_xiren_data_v1';

// v70 形状的旧数据：四个带 priority 的数据集各埋一条历史值
const OLD={
  version:1,
  settings:{},
  dev:{
    tasks:[{id:'old-t1',title:'旧任务 P0',priority:'P0',due:'2026-11-20',status:'待开始',levelId:'',note:''},
           {id:'old-t2',title:'旧任务 P2',priority:'P2',due:'2026-11-21',status:'待开始',levelId:'',note:''}],
    releases:[],
    actions:[{id:'old-a1',name:'旧行动 P2',priority:'P2',status:'待办',dueDate:'2026-11-20'}]
  },
  level:{items:[{id:'old-l1',name:'旧关卡 P1',priority:'P1',status:'doing'}]},
  ending:{items:[{id:'old-e1',name:'旧结局 P0',priority:'P0',status:'doing'}]}
};

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    normalize:normalize,loadLocal:loadLocal,dsList:dsList,isGone:function(r){return false}};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');

// 1) 在 boot 末尾暴露探针句柄
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

// 2) 主脚本之前注入「旧数据落 localStorage」——必须早于 boot
const preset='<script>try{localStorage.setItem('+JSON.stringify(LS_KEY)+','+
  JSON.stringify(JSON.stringify(OLD))+
  ')}catch(e){document.title="PRESET_FAIL:"+e.message}</script>\n';
const mainScript='<body>';
if(s.indexOf(mainScript)<0)throw new Error('body anchor not found');
// 主 <script> 出现在 <body> 之后；在 <body> 后立刻插入（仍在主脚本之前执行）
s=s.replace(mainScript,mainScript+'\n'+preset);

// 3) 探针：读完 + 渲染取证
const probe=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var api=window.__api,out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message}}}',
  '      function tx(el){return (el&&el.textContent||"").replace(/\\s+/g," ").replace(/^\\s+|\\s+$/g,"")}',
  '      function $(s,r){return (r||document).querySelector(s)}',
  '      out.dataJson=safe(function(){',
  '        var d=api.data;',
  '        return {settingsKeys:Object.keys(d.settings).sort(),',
  '          task0:d.dev.tasks[0]&&d.dev.tasks[0].priority,',
  '          task1:d.dev.tasks[1]&&d.dev.tasks[1].priority,',
  '          action:d.dev.actions[0]&&d.dev.actions[0].priority,',
  '          level:d.level.items[0]&&d.level.items[0].priority,',
  '          ending:d.ending.items[0]&&d.ending.items[0].priority,',
  '          taskCount:d.dev.tasks.length};',
  '      });',
  '      out.idem=safe(function(){',
  '        var before=JSON.stringify(api.data.dev.tasks.map(function(r){return r.priority}));',
  '        var again=api.normalize(api.data);',
  '        var after=JSON.stringify(again.dev.tasks.map(function(r){return r.priority}));',
  '        return {same:before===after,before:before,after:after};',
  '      });',
  '      out.render=safe(function(){',
  '        api.setPage("task");api.ui.tab.task="tasks";api.refreshAll();',
  '        var pills=[].slice.call(document.querySelectorAll("#ntPage .pill"));',
  '        return pills.filter(function(p){return (p.getAttribute("title")||"").length>0})',
  '          .map(function(p){return {t:tx(p),ti:p.getAttribute("title"),c:p.className}});',
  '      });',
  '      out.editor=safe(function(){',
  '        var rec=api.data.dev.tasks[0];',
  '        api.ui.detail=null;',
  '        api.ui.modal={type:"record",ds:"task",id:rec.id};',
  '        api.refreshAll();',
  '        var sel=$("#modalRoot [data-pf=\\"priority\\"]");',
  '        var opts=sel?[].map.call(sel.options,function(o){return o.value}):null;',
  '        var val=sel?sel.value:null;',
  '        api.ui.modal=null;api.refreshAll();',
  '        return {value:val,options:opts};',
  '      });',
  '      out.persisted=safe(function(){',
  '        var d=api.loadLocal();',
  '        return {task0:d&&d.dev.tasks[0]&&d.dev.tasks[0].priority,',
  '          level:d&&d.level.items[0]&&d.level.items[0].priority,',
  '          ending:d&&d.ending.items[0]&&d.ending.items[0].priority,',
  '          action:d&&d.dev.actions[0]&&d.dev.actions[0].priority};',
  '      });',
  '      out.title=document.title;',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },1400);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v71b_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=40000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',errTxt='';
p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){errTxt+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(errTxt||'').slice(0,300));process.exit(1)}
  const txt2=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt2)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt2.slice(0,1200));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('A 预置旧数据真的进了 localStorage，且 boot 用的是它（不是 seed）');
  ok('页面无 PRESET_FAIL（localStorage 写入成功）',o.title!=='PRESET_FAIL','title='+o.title);
  const dj=o.dataJson||{};
  ok('boot 后数据 = 预置的旧数据（旧任务 2 条，没有被 seed 覆盖）',dj.taskCount===2,dj.taskCount);
  // 【v96.3】不再写死键数下限：改为「无历史野键 + 新键真的在」——加/删设置项都不必改这条
  ok('[v96.3] settings 白名单已生效（无历史野键，且番茄钟四项在库）',
   (dj.settingsKeys||[]).every(function(k){
     return ['dietTarget','memo','watch','bill','showWeekNo','showHoliday'].indexOf(k)<0;
   })
   &&['pomoFocus','pomoRest','pomoAutoRest','pomoAutoNext'].every(function(k){
     return (dj.settingsKeys||[]).indexOf(k)>=0;
   }),dj.settingsKeys);

  sec('B 历史值必须**真的变了**（这是当初静默失效的那一步）');
  ok('dev/tasks 第 1 条 P0 → Ⅰ 重要且紧急',dj.task0==='Ⅰ 重要且紧急',dj.task0);
  ok('dev/tasks 第 2 条 P2 → Ⅳ 不重要不紧急',dj.task1==='Ⅳ 不重要不紧急',dj.task1);
  ok('dev/actions 条 P2 → Ⅳ 不重要不紧急',dj.action==='Ⅳ 不重要不紧急',dj.action);
  ok('level/items 条 P1 → Ⅱ 重要不紧急',dj.level==='Ⅱ 重要不紧急',dj.level);
  ok('ending/items 条 P0 → Ⅰ 重要且紧急（第四个数据集）',dj.ending==='Ⅰ 重要且紧急',dj.ending);

  sec('C 幂等：再 normalize 一次结果不变');
  ok('同一份数据再 normalize 值不变',o.idem&&o.idem.same===true,o.idem);

  sec('D 界面跟着变（值变了但界面没变 = 还是白做）');
  const pills=(o.render||[]).filter(function(x){return x.ti==='Ⅰ 重要且紧急'});
  ok('任务表格出现 title=「Ⅰ 重要且紧急」的 pill',pills.length>=1,o.render);
  ok('该 pill 只显示罗马数字「Ⅰ」',pills.length>=1&&pills[0].t==='Ⅰ',pills[0]);
  ok('该 pill 带红色象限类',pills.length>=1&&/pill red/.test(pills[0].c),pills[0]&&pills[0].c);

  sec('E 编辑器下拉选中新值（旧值 P0 已不在选项里）');
  const ed=o.editor||{};
  ok('编辑器下拉已选中「Ⅰ 重要且紧急」',ed.value==='Ⅰ 重要且紧急',ed.value);
  ok('下拉选项里不再有 P0/P1/P2',!(ed.options||[]).some(function(v){return /^P\d$/.test(v)}),ed.options);

  sec('F 回写落盘（localStorage 里也必须是新值，否则刷新又回到旧值）');
  const ps=o.persisted||{};
  ok('落盘的 task 已是 Ⅰ',ps.task0==='Ⅰ 重要且紧急',ps.task0);
  ok('落盘的 level 已是 Ⅱ',ps.level==='Ⅱ 重要不紧急',ps.level);
  ok('落盘的 ending 已是 Ⅰ',ps.ending==='Ⅰ 重要且紧急',ps.ending);
  ok('落盘的 action 已是 Ⅳ',ps.action==='Ⅳ 不重要不紧急',ps.action);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
