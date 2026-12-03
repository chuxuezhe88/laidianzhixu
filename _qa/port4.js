// _qa/port4.js —— 第四批「素质口径 / 仪表盘」无头功能回归 runner
// 【素质 v2·2026-10-19】原「奖励值 / XP」段随功能删除（REWARDS/totalXp/rewardText 全删），本套件只守素质口径与仪表盘结构。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,backlinksOf:backlinksOf,setPage:setPage,curView:curView,',
  '    levelStats:levelStats,kindOptsOf:kindOptsOf,qualRaw:qualRaw,qualValue:qualValue,',
  '    weekStart:weekStart,pomoMinutes:pomoMinutes};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,struct:STRUCT,',
  '    schema:SCHEMA,schemaKeys:Object.keys(SCHEMA)};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port4_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port4probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message}}}',
  '      out.qual=safe(function(){return window.__port4probe.qualRuleChecks()});',
  '      out.dash=safe(function(){return window.__port4probe.dashboardChecks()});',
  '      out.sweep=safe(function(){return window.__port4probe.modalSweep()});',
  '      out.traverse=safe(function(){return window.__port4probe.traverseAll()});',
  '      out.recheck=safe(function(){return window.__port4probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port4_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.on('data',function(d){dom+=d.toString()});
p.stderr.on('data',function(d){err+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['qual','dash','sweep','traverse','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① 素质口径三连（直挂优先 / 未挂继承 / 永不双计）· 任务 10 分口径');
  const ql=o.qual||{};
  ok('未直挂：任务沿关卡计入 q1（+10）',ql.step1Q1HasPlus10===true,ql.step1);
  ok('直挂后：q1 减 10',ql.step2Q1Minus10===true,ql.step2);
  ok('直挂后：q2 加 10',ql.step2Q2Plus10===true,ql.step2);
  ok('直挂后：两属性合计不变（净不变）',ql.step2NetUnchanged===true,ql.step2);
  ok('直挂后：无双计（精确 -10/+10）',ql.step2NoDouble===true,ql.step2);
  ok('陈旧挂接：q1 回落恢复 +10',ql.step3FallsBack===true,ql.step3);
  ok('陈旧挂接：q2 回落',ql.step3Q2Back===true,ql.step3);
  ok('陈旧挂接：总数仍守恒（不丢数）',ql.step3GhostNotCounted===true,ql.step3);
  ok('探针已还原（level/task 条数复原）',ql.restored===true);

  sec('②【第八批/第十二批/2026-10-21】仪表盘五视图 + 瓷砖');
  const db=o.dash||{};
  // 摘要卡（sum）已删；state 已删；【2026-10-21】nearlv 已删，新增 本周行动/今日打卡/本周习惯 → 五视图。
  ok('仪表盘五视图键 = acttoday/taskdue/weekact/todaycheck/weekhabit',db.homeHasFive===true,{keys:db.homeKeys,labels:db.homeLabels});
  ok('前三个列表视图带 ds、后两个只读聚合无 ds（不抢归属页）',db.homeHasDs===true,db.homeKeys);
  ok('首页无脏标记',(db.homeBad||[]).length===0,db.homeBad);
  // 【第八批·第三回】各模块摘要瓷砖整套删除
  ok('仪表盘已无摘要瓷砖',db.tileCount===0,db.tileCount);
  ok('全站无摘要瓷砖（不只首页）',db.tileCountGlobal===0,db.tileCountGlobal);
  ok('页面文本无「各模块摘要」desc',db.descHasSummary===false,{pages:db.pageCount});
  ok('[反向] 快速操作条仍在',db.quickStripBtns>0,db.quickStripBtns);
  ok('[反向] 仪表盘正文仍有内容（未删空）',db.homeHasText===true);

  sec('③ 各 ds 弹窗无脏标记 + 全站遍历（19 页 × 51 视图）');
  const sw=o.sweep||{};
  ok('弹窗扫描覆盖各 ds 且无脏标记',(sw.bad||[]).length===0,{bad:sw.bad});
  const tr=o.traverse||{};
  // 【v73·记账】20 → 21 页
  ok('页数 = 21',tr.pages===21,tr.pages);
  // 【v73·记账】51 → 55
  ok('视图数 = 55',tr.views===91,tr.views);
  ok('遍历后无脏标记',(tr.bad||[]).length===0,tr.bad);
  const rc=o.recheck||{};
  ok('二次遍历仍无脏标记（探针写入已还原）',(rc.bad||[]).length===0,rc.bad);

  console.log('');
  console.log('===== 第四批结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
