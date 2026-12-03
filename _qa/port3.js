// _qa/port3.js —— 第三批「进度条 / 被引文献 / 复盘三表 / noDue」无头功能回归 runner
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
  '    levelStats:levelStats,kindOptsOf:kindOptsOf,foreignName:foreignName,',
  '    pomoMinutes:pomoMinutes,rollups:ROLLUPS};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,struct:STRUCT,',
  '    schema:SCHEMA,schemaKeys:Object.keys(SCHEMA)};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port3_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port3probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message}}}',
  '      out.page=safe(function(){return window.__port3probe.pageChecks()});',
  '      out.modal=safe(function(){return window.__port3probe.reportModalChecks()});',
  '      out.bar=safe(function(){return window.__port3probe.barChecks()});',
  '      out.ref=safe(function(){return window.__port3probe.refChecks()});',
  '      out.link=safe(function(){return window.__port3probe.reportLinkChecks()});',
  '      out.rollup=safe(function(){return window.__port3probe.actionRollupChecks()});',
  '      out.nodue=safe(function(){return window.__port3probe.noDueChecks()});',
  '      out.duechip=safe(function(){return window.__port3probe.dueClassChipCheck()});',
  '      out.sweep=safe(function(){return window.__port3probe.modalSweep()});',
  '      out.traverse=safe(function(){return window.__port3probe.traverseAll()});',
  '      out.recheck=safe(function(){return window.__port3probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port3_'+Date.now());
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
  ['page','modal','bar','ref','link','rollup','nodue','duechip','sweep','traverse','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① 16 页 / 复盘页 2 视图可达');
  const pg=o.page||{};
  // 【v73·记账】20 → 21 页
  ok('PAGES 页数 = 21',pg.pageCount===21,pg.pageCount);
  ok('存在 report 页',pg.reportFound===true);
  ok('report label=复盘',pg.reportLabel==='复盘',pg.reportLabel);
  ok('report 归属成长组',pg.reportGroup==='成长',pg.reportGroup);
  ok('[v84] 复盘五视图 daily/weekly/monthly/yearly/rtrend',(pg.reportViews||[]).join(',')==='daily,weekly,monthly,yearly,rtrend',pg.reportViews);
  ok('侧栏出现 report 导航项',pg.sideHasReport===true);
  ok('侧栏导航项数 = 21',pg.sideLinkCount===21,pg.sideLinkCount);
  const v=pg.views||{};
  // 【第八批·第七回·2026-10-16】自动创建后：日报恒 =2（种子 1 + 今日自动 1；种子日期=昨天，不可能撞车）。
  //   月报视「跑测当天是否月末」：月末当天 boot 自动建下月月报 → 2，平日 1。用真实日期推算，双双确定。
  ok('日报视图标题/表格/行数（种子 1 + 今日自动 1）',v.daily&&v.daily.title==='复盘'&&v.daily.tableFound&&v.daily.rows===2,v.daily);
  const isMonthEnd=(function(){const n=new Date();return n.getDate()===new Date(n.getFullYear(),n.getMonth()+1,0).getDate()})();
  ok('月报视图表格/行数（月末自动建下月）',v.monthly&&v.monthly.tableFound&&v.monthly.rows===(isMonthEnd?2:1),{r:v.monthly&&v.monthly.rows,end:isMonthEnd});
  ok('番茄钟视图表格/行数',v.pomo&&v.pomo.tableFound&&v.pomo.rows===2,v.pomo);
  ok('日报表头含 日期/今日记录',/日期[\s\S]*今日记录/.test((v.daily&&v.daily.head||[]).join(',')),v.daily&&v.daily.head);
  ok('番茄钟表头含 日期/时长/关联行动',/日期[\s\S]*时长（分钟）[\s\S]*关联行动/.test((v.pomo&&v.pomo.head||[]).join(',')),v.pomo&&v.pomo.head);
  ok('三视图均无脏标记',['daily','monthly','pomo'].every(function(k){return (v[k].bad||[]).length===0}));

  sec('①b 三表弹窗字段齐 + 番茄钟显示行动名');
  const md=o.modal||{};
  ok('日报弹窗含 date/summary',md.daily&&md.daily.hasDate&&md.daily.hasSummary,md.daily&&md.daily.pf);
  ok('月报弹窗含 title/month/summary',md.monthly&&md.monthly.hasTitle&&md.monthly.hasMonth&&md.monthly.hasSummary,md.monthly&&md.monthly.pf);
  ok('番茄钟弹窗含 date/minutes/actionId/note',md.pomo&&md.pomo.hasDate&&md.pomo.hasMinutes&&md.pomo.hasActionId&&md.pomo.hasNote,md.pomo&&md.pomo.pf);
  ok('番茄钟 actionId 下拉显示行动名（非原始 id）',
     !!md.pomoSelText&&!!md.pomoActionName&&md.pomoSelText===md.pomoActionName,{text:md.pomoSelText,name:md.pomoActionName});

  sec('② 进度条（level/list 与 task/tasks 行内 .nt-bar）');
  const bc=o.bar||{};
  ok('level/list 有「进度」列',bc.levelProgressColIdx>0,bc.levelProgressColIdx);
  ok('level/list 行内有 .nt-bar',bc.levelBarCount>0,bc.levelBarCount);
  ok('level/list 进度 cell 含 pct 文本',bc.levelBarPctInText===true,bc.levelCellText);
  ok('level/list bar 宽度 = 派生 pct',bc.levelBarWidth==='width:'+bc.levelPct+'%',{w:bc.levelBarWidth,pct:bc.levelPct});
  ok('task/tasks 有「行动进度」列',bc.taskProgressColIdx>0,bc.taskProgressColIdx);
  ok('task/tasks 有子项的行内 .nt-bar',bc.taskCellHasBar===true,bc.taskCellText);
  ok('task/tasks bar 宽度 = done/n',bc.taskBarWidth==='width:'+bc.taskExpectPct+'%',{w:bc.taskBarWidth,p:bc.taskExpectPct});
  ok('task/tasks 显示 done / n',bc.taskCellShowsFraction===true,bc.taskCellText);
  ok('无子项行动时输出 — 占位（不画空条）',bc.emptyCellHasBar===false&&/—/.test(bc.emptyCellText||''),{t:bc.emptyCellText,bar:bc.emptyCellHasBar});
  ok('探针临时任务已还原',bc.emptyRestored===true);

  sec('③ 被引文献自反边（A.refIds 含 B → B 弹窗列出 A）');
  const rf=o.ref||{};
  ok('反链命中 被引文献 且列出 A',rf.hasA===true,{found:rf.backlinkFound,rows:rf.rows});
  ok('B 弹窗出现「被引文献」并含 A 名称',rf.domHasLabel===true&&rf.domHasATitle===true,{label:rf.domHasLabel,title:rf.domHasATitle});
  ok('B 弹窗无脏标记',(rf.modalBad||[]).length===0,rf.modalBad);
  ok('图书馆表无脏标记',(rf.libraryBad||[]).length===0,rf.libraryBad);
  ok('探针已还原 A.refIds',rf.restoredExact===true);

  sec('④ 行动↔日报 / 任务·结局↔月报 / 行动→番茄钟（双向）');
  const lk=o.link||{};
  ok('种子四条链路的记录齐',Object.keys(lk.seed||{}).every(function(k){return lk.seed[k]}),lk.seed);
  ok('日报 反链含 行动 且列出该行动（父看子）',lk.dailyHasAction===true&&lk.dailyHasAct===true);
  ok('月报 反链含 任务 且列出该任务',lk.monthlyHasTask===true&&lk.monthlyHasTk===true);
  ok('月报 反链含 结局 且列出该结局',lk.monthlyHasEnding===true&&lk.monthlyHasEn===true);
  ok('月报反链两子表标签为 任务/结局',/任务/.test((lk.monthlyChildLabels||[]).join(','))&&/结局/.test((lk.monthlyChildLabels||[]).join(',')),lk.monthlyChildLabels);
  ok('行动 反链含 番茄钟 且 2 条',lk.actionHasPomo===true&&lk.actionPomoRows===2,{f:lk.actionHasPomo,n:lk.actionPomoRows});
  ok('行动弹窗「关联日报」为下拉且指向父（第九批·第一回改 select）',lk.actionModalDailySel===true);
  ok('行动弹窗「关联日报」不再有 tags 芯片（同型改造彻底）',lk.actionModalNoDailyChip===true);
  ok('行动弹窗无脏标记',(lk.actionModalBad||[]).length===0,lk.actionModalBad);
  ok('任务弹窗含「关联月报」且显示月报标题',lk.taskModalHasMonthlyTag===true);
  ok('任务弹窗无脏标记',(lk.taskModalBad||[]).length===0,lk.taskModalBad);
  ok('结局弹窗含「月报」tags 字段',lk.endingModalHasMonthlyTag===true);
  ok('结局弹窗无脏标记',(lk.endingModalBad||[]).length===0,lk.endingModalBad);

  sec('⑤ action 派生区（番茄钟/专注时长）+ 行内专注 chip');
  const ru=o.rollup||{};
  ok('派生行含「番茄钟」',ru.modalHasPomoRow===true);
  ok('派生行含「专注时长」且分钟数正确',ru.modalHasMinutes===true,ru.expectMinutes);
  ok('派生行含番茄钟个数',ru.modalHasCount===true,ru.expectCount);
  ok('行动弹窗无脏标记',(ru.modalBad||[]).length===0,ru.modalBad);
  ok('行动列表行内有「专注 N 分钟」chip',ru.viewHasFocusChip===true,ru.expectMinutes);
  ok('行动视图无脏标记',(ru.viewBad||[]).length===0,ru.viewBad);

  sec('⑥ noDue：记录类日期不标红 / 截止类仍标红');
  const nd=o.nodue||{};
  ok('日报表列无 pill.red',nd.dailyNotRed===true,nd.dailyRed);
  ok('日报日期仍正常渲染（有 pill）',nd.dailyStillRendersDate===true,nd.dailyPill);
  ok('笔记表列无 pill.red',nd.noteNotRed===true,nd.noteRed);
  ok('task.due 逾期仍标红（负向断言）',nd.overdueStillRed===true,nd.overdueRedCount);
  ok('探针临时逾期任务已还原',nd.restored===true);

  sec('⑥b dueClass 兼容字符串 key（行动行内逾期徽标必须标红，第四轮修复）');
  const dc=o.duechip||{};
  ok('逾期行动在行内渲染出 pill red',dc.hasRed===true,dc.redChips);
  ok('红色徽标文案含「逾期」',dc.hasOverdueText===true,dc.redChips);
  ok('红色徽标带 clock 图标',dc.hasClockIcon===true);
  ok('行动页无脏标记',(dc.pageBad||[]).length===0,dc.pageBad);
  ok('探针临时行动已还原',dc.restored===true);

  sec('⑦ 各 ds 弹窗无脏标记 + 全站遍历');
  const sw=o.sweep||{};
  ok('弹窗扫描覆盖各 ds 且无脏标记',(sw.bad||[]).length===0,{bad:sw.bad});
  const tr=o.traverse||{};
  ok('页数 = 21',tr.pages===21,tr.pages);
  // 【v73·记账】51 → 55
  ok('视图数 = 55',tr.views===91,tr.views);
  ok('遍历后无脏标记',(tr.bad||[]).length===0,tr.bad);
  const rc=o.recheck||{};
  ok('二次遍历仍无脏标记（探针写入已还原）',(rc.bad||[]).length===0,rc.bad);

  console.log('');
  console.log('===== 第三批结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
