// _qa/port17.js —— 【2026-10-19】第十批无头回归 runner（作息模块：多表 / 时段 / 习惯关联）
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,dsFields:dsFields,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    recTitle:recTitle,todayStr:todayStr,pageForDs:pageForDs,viewForDs:viewForDs,',
  '    backlinksOf:backlinksOf,hasLogToday:hasLogToday,routineDueCount:routineDueCount,',
  '    routineApplies:routineApplies,routineDur:routineDur,routineSlotForHabit:routineSlotForHabit};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port17_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port17probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.struct=safe(function(){return window.__port17probe.structureChecks()});',
  '      out.plan=safe(function(){return window.__port17probe.planChecks()});',
  '      out.add=safe(function(){return window.__port17probe.addChecks()});',
  '      out.tbl=safe(function(){return window.__port17probe.tableChecks()});',
  '      out.chk=safe(function(){return window.__port17probe.checkinChecks()});',
  '      out.unit=safe(function(){return window.__port17probe.unitChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port17_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
// setEncoding：跨 chunk 拼接多字节中文（同 port6 的夹具修复），避免中文相等断言随机假红。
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
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['struct','plan','add','tbl','chk','unit'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 结构：侧栏 / 页面 / 视图 / 归属页 / 概览');
  const s=o.struct||{};
  ok('侧栏「作息」入口渲染',s.navRoutineOk===true,s.navRoutine);
  ok('作息页 2 个标签',Array.isArray(s.vtabs)&&s.vtabs.length===2,s.vtabs);
  ok('标签 = 作息表/时段',JSON.stringify(s.vtabs)===JSON.stringify(['作息表','时段']),s.vtabs);
  ok('主视图渲染 2 张作息表卡',s.planCards===2,s.planCards);
  ok('页头带「一天的骨架」',s.hasPageTitle===true);
  ok('概览卡含四项（作息表/时段/关联习惯/今日适用）',s.asideOk===true,s.aside);
  ok('pageForDs(routineplan) → routine/rplans',s.pdPlan==='routine/rplans',s.pdPlan);
  ok('pageForDs(routineitem) → routine/ritems',s.pdItem==='routine/ritems',s.pdItem);
  ok('viewForDs(routineitem) → ritems/table',s.vdItem==='ritems/table',s.vdItem);
  // 【2026-10-28】原断言要求「checkin 与 report 之间只有 routine」（切片精确等于三项）——
  //   2026-10-22 成长组重排后该切片含 focus/task/habit/level，恒红（v63 备份上同样红＝陈旧断言）。
  //   语义断言不降级：改为「打卡 → 作息 → 复盘 的相对顺序不变」，并把实际切片打出来备查。
  ok('PAGES 相对顺序 = action → routine → report（不要求相邻；checkin 已并入 action）',
    s.orderOk===true,{order:s.order,idx:s.orderRel});
  ok('侧栏徽标 = 到点未打卡数（夹具保证 due≥1）',s.badgeOk===true,{due:s.due,badge:s.badgeText});
  // 【QA 修复】夹具必须真造出「已到点未打卡」：该前提成立，徽标断言与 D9 变异才有意义。
  ok('夹具生效：routineDueCount ≥ 1（与真实时刻无关）',s.dueAtLeast1===true,s.due);
  ok('作息页无脏标记',(s.bad||[]).length===0,s.bad);

  sec('② 多表渲染：表头 / 时段排序 / 今日适用 / 习惯状态');
  const p=o.plan||{};
  ok('渲染 2 张表',p.count===2,p.count);
  ok('第一张表名 = 工作日作息',p.firstName==='工作日作息',p.firstName);
  ok('第一张表 4 个时段',p.firstItems===4,p.firstItems);
  ok('时段按开始时间升序',p.sorted===true,p.times);
  ok('首行时间 = 07:00–07:30',p.times&&p.times[0]==='07:00–07:30',p.times&&p.times[0]);
  ok('首行事项 = 晨间拉伸',p.titles&&p.titles[0]==='晨间拉伸',p.titles&&p.titles[0]);
  ok('工作日表「今日适用」按星期正确',p.workToday===p.workExpect,{wd:p.workExpect,got:p.workToday});
  ok('周末表「今日适用」按星期正确',p.weekToday===p.weekExpect,{we:p.weekExpect,got:p.weekToday});
  ok('时段显示习惯关联 chip',p.hasHabitChip===true);
  ok('今日已打卡的习惯显示「已打卡」',p.hasDonePill===true);
  ok('未打卡的习惯显示「打卡」按钮',p.checkBtns>=1,p.checkBtns);
  ok('表头带「N 个时段」计数',p.headMeta===true);
  ok('每张表都有「＋ 时段」按钮',p.hasAddBtn===true);
  ok('主视图无脏标记',(p.bad||[]).length===0,p.bad);

  sec('③ 新增时段：从表内建记录 + 表单 time 控件');
  const a=o.add||{};
  ok('存在「＋ 时段」按钮',a.hasBtn===true);
  ok('点击后新增 1 条时段',a.countDelta===1,a.countDelta);
  ok('新时段的 planId = 点的那张表',a.planMatched===true,{plan:a.newPlanId});
  ok('新建后直接打开详情面板',a.panelOpen===true);
  ok('面板有 2 个原生 time 输入（开始/结束）',a.timeInputs===2,a.timeInputs);
  ok('面板有事项目名输入',a.hasTitleInput===true);
  ok('面板有「所属作息表」下拉',a.hasPlanSelect===true);
  ok('面板有「关联习惯」下拉',a.hasHabitSelect===true);
  ok('测试记录清理后回到 6 条',a.afterClean===6,a.afterClean);

  sec('④ 表格视图：详细字段 / 时长派生 / 默认排序');
  const t=o.tbl||{};
  ok('表格 6 行（墓碑不计）',t.rows===6,t.rows);
  ok('表头含所属表/起止/时长/习惯/备注',t.headHas===true,t.head);
  ok('表格显示所属作息表名',t.hasPlanName===true);
  ok('表格显示关联习惯名',t.hasHabitName===true);
  ok('时长派生：30 分钟',t.hasDur30===true);
  ok('时长派生：3 小时',t.hasDur3h===true);
  ok('默认排序首行 = 晨间拉伸（工作日 07:00）',t.firstTitle==='晨间拉伸',t.firstTitle);
  ok('表格无脏标记',(t.bad||[]).length===0,t.bad);

  sec('⑤ 时段打卡：复用 checkinHabit + 状态/徽标联动');
  const c=o.chk||{};
  ok('构造「当前已到点」的待打卡习惯（夹具，替代种子依赖）',!!c.target,c.target);
  ok('该习惯的时段上有「打卡」按钮',c.hasBtn===true);
  ok('待打卡列表显示「作息 HH:MM」',c.todoHasSlot===true);
  ok('点击后新增 1 条打卡记录',c.logDelta===1,c.logDelta);
  ok('新日志 habitId/date 正确',c.logOk===true,{h:c.logHabit,d:c.logDate});
  ok('重渲染后显示「已打卡」',c.donePill===true);
  ok('该习惯的「打卡」按钮消失',c.btnGone===true);
  ok('打卡前到点未打卡 ≥ 1（夹具使下降可观测）',c.dueBeforeAtLeast1===true,c.dueBefore);
  ok('侧栏统计（到点未打卡）下降 1',c.dueDrop===1,{before:c.dueBefore,after:c.dueAfter});
  ok('夹具已清理（无残留习惯/时段/日志）',c.cleaned===true);
  ok('打卡后无脏标记',(c.bad||[]).length===0,c.bad);

  sec('⑥ 反链 / 时间工具 / 字段类型');
  const u=o.unit||{};
  ok('routineDur 07:00–07:30 = 30 分钟',u.dur30==='30 分钟',u.dur30);
  ok('routineDur 09:00–12:00 = 3 小时',u.dur3h==='3 小时',u.dur3h);
  ok('[反向] 结束早于开始 → 空',u.durBad==='',u.durBad);
  ok('[反向] 空时间 → 空',u.durEmpty==='',u.durEmpty);
  ok('routineApplies 每天 = true',u.appliesDaily===true);
  ok('[反向] routineApplies 自定义 = false',u.appliesCustom===false);
  ok('startTime/endTime 字段类型 = time',u.fieldStart==='time'&&u.fieldEnd==='time',{s:u.fieldStart,e:u.fieldEnd});
  ok('dur 是 calc 派生字段',u.fieldDur==='calc',u.fieldDur);
  ok('habitId / planId 均为 select',u.fieldHabit==='select'&&u.fieldPlan==='select',{h:u.fieldHabit,p:u.fieldPlan});
  ok('作息表反链 = 4 个时段',u.planEdgeOk===true,u.planGroups);
  ok('习惯反链含 2 个作息时段',u.habitEdgeOk===true,u.habitGroups);
  ok('作息表详情含「作息表信息」分节',u.detailHasRoutine===true);
  ok('作息表详情含「时段」关联分节',u.detailHasItems===true);
  ok('详情面板无脏标记',(u.detailBad||[]).length===0,u.detailBad);
  ok('routineSlotForHabit 取到该习惯的今日时段',u.slotOk===true,u.slotTime);
  ok('习惯详情显示「今日作息」',u.habitChip===true);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
