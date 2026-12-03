// _qa/port25.js —— 【2026-10-22·侧栏成长组重排】无头回归 runner
//   ① #ntTree 导航顺序 = PAGES 顶层顺序；成长组 9 页 label 顺序精确；校准区在成长组最后
//   ② 逐页点击：20 页都不白屏 / 无脏值
//   ③ pageForDs 归属与重排前一致（全量 SCHEMA 均输出，重点 7 个逐一比对）
//   ④ action / checkin 侧栏徽标与 sideBadge 同口径（顺序不影响计数）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）；RAW=1 打印原始探针 JSON。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,refreshAll:refreshAll,setPage:setPage,',
  '    pageForDs:pageForDs,viewForDs:viewForDs,sideBadge:sideBadge,todayStr:todayStr};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port25_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port25probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.nav=safe(function(){return window.__port25probe.navChecks()});',
  '      out.pfd=safe(function(){return window.__port25probe.pageForDsChecks()});',
  '      out.badge=safe(function(){return window.__port25probe.badgeChecks()});',
  '      out.click=safe(function(){return window.__port25probe.clickChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port25_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=20000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1500));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  // 【v71】成长组末尾追加 countdown（倒数纪念日）→ 19 → 20 页
  // 【v86】DOM 序列 = 19 个可见页 + billing + 两个隐藏锚点（review 的 group 置空、checkin 走 PAGE_ALIAS）。
  const PAGES_TOP=['home','action','focus','task','habit','routine','level','report',
    'countdown','quality','achieve','ending','library','knowledge','qa','content','media','settings',
    'billing','checkin','review'];
  // 逐页点击只跑**有侧栏入口**的页（review 无入口、checkin 是别名锚点）。
  const CLICKABLE=PAGES_TOP.filter(function(id){return id!=='checkin'&&id!=='review'});
  const GROWTH=['action','focus','task','habit','routine','level','report','countdown'];
  const GROWTH_LABELS=['行动','专注','任务','习惯','作息','关卡','复盘','倒数纪念日'];
  const DS_EXPECT={
    action:'home/acttoday',
    task:'home/taskdue',
    habit:'habit/hab_tbl',
    habitlog:'habit/hab_logs',
    level:'level/lvl_tbl',
    routineplan:'routine/rplans',
    pomodoro:'focus/timer',
    quality:'quality/qua_tbl',
    ending:'ending/end_tbl'
  };

  sec('探针无异常');
  ['nav','pfd','badge','click'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 侧栏导航顺序 = PAGES 顶层顺序');
  const n=o.nav||{};
  // 【v73·记账】20 → 21（生活/记账）
  ok('nav-link 共 21 个',n.domCount===21,n.domCount);
  ok('data-page 序列精确 = PAGES_TOP',JSON.stringify(n.domIds)===JSON.stringify(PAGES_TOP),n.domIds);
  // 【v86】DOM 里多出两个隐藏锚点（checkin 是 PAGE_ALIAS、review 的 group 置空）→ 只比可见页子集。
  (function(){
    const domVis=(n.domIds||[]).filter(function(id){return id!=='checkin'&&id!=='review'});
    const pagesVis=(n.pagesIds||[]).filter(function(id){return id!=='review'});
    ok('DOM 可见页顺序 = api.PAGES 顺序（隐藏锚点除外）',JSON.stringify(domVis)===JSON.stringify(pagesVis),{dom:domVis,pages:pagesVis});
  })();
  ok('home 仍是第 1 个入口',n.homeFirst===true,n.domIds&&n.domIds[0]);
  // 【v73·记账】新增第 5 组「生活」，四组既有顺序与内容逐字不变
  ok('分组标题顺序 = 成长/角色/内容/系统/生活',
    JSON.stringify(n.groupLabels)===JSON.stringify(['成长','角色','内容','系统','生活']),n.groupLabels);
  ok('成长组 8 页 id 顺序精确（checkin 已并入 action、review 无侧栏入口）',JSON.stringify(n.growthIds)===JSON.stringify(GROWTH),n.growthIds);
  ok('成长组 8 个 label = 行动/专注/任务/习惯/作息/关卡/复盘/倒数纪念日',
    JSON.stringify(n.growthLabels)===JSON.stringify(GROWTH_LABELS),n.growthLabels);
  // 【v86 退役】review 的 group 已置空（入口在设置页），侧栏里不存在「校准区在成长组倒数第二」。
  ok('侧栏无脏值',(n.bad||[]).length===0,n.bad);

  sec('② pageForDs 归属不变（重排只改顺序，不改归属）');
  const pf=o.pfd||{},map=pf.map||{};
  // 【v71】+2：weekly（周报）/ anniversary（纪念日）
  ok('SCHEMA 数据集全量输出（29 个）',pf.count===29,pf.count);
  Object.keys(DS_EXPECT).forEach(function(ds){
    ok('pageForDs('+ds+') = '+DS_EXPECT[ds],map[ds]===DS_EXPECT[ds],map[ds]);
  });

  sec('③ 侧栏徽标不受顺序影响（action / checkin）');
  const b=o.badge||{};
  ok('action 徽标存在',!!(b.action&&b.action.has),b.action);
  ok('action 徽标 DOM = sideBadge 重算值',!!b.action&&b.action.dom===b.action.expect,{dom:b.action&&b.action.dom,exp:b.action&&b.action.expect});
  // 【v86 退役】checkin 页已并入 action，无独立徽标。

  ok('徽标总数 ≥ 1（action 在位，未串位）',b.cntNodes>=1,b.cntNodes);

  sec('④ 逐页点击：20 页都不白屏 / 无脏值');
  const ck=o.click||{},pages=ck.pages||{};
  ok('19 个可见入口全部可点（nav-link 存在）',CLICKABLE.every(function(id){return (ck.order||[])[PAGES_TOP.indexOf(id)]===true}),(ck.order||[]).length);
  CLICKABLE.forEach(function(id){
    const x=pages[id]||{};
    ok('点击「'+id+'」→ ui.page 正确',x.page===id,x.page);
    ok('点击「'+id+'」→ 页面有内容（len>60）',(x.len||0)>60,x.len);
    ok('点击「'+id+'」→ 无脏值',(x.bad||[]).length===0,x.bad);
  });

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
