// _qa/port23.js —— 【2026-10-21·仪表盘 5 视图】无头回归 runner
//   ① home 结构（5 视图 / 键序 / 无 nearlv / 归属页 / 全站 51）
//   ② 今日行动行内截止日（逾期红 / 今天蓝 / 未来灰 / 截止未定）
//   ③ 本周行动（本周区间过滤 + 7 天分组 + 同日状态排序 + 勾选消失 + 空态）
//   ④ 今日打卡（已打/共 N + 未打在前 + 勾选建日志 + 去重 + 墓碑不计 + 空态）
//   ⑤ 本周习惯（7 列矩阵 + 今天列高亮 + 绿点/中点 + N/7 + 完成率 + 纯派生 + 空态）
//   ⑥ 三张新视图无脏值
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,weekStart:weekStart,mmdd:mmdd,cd:cd,dueClass:dueClass,',
  '    pageForDs:pageForDs,viewForDs:viewForDs,rowsOf:rowsOf,dsList:dsList,liveList:liveList,',
  '    isGone:isGone,tomb:tomb,findById:findById,recTitle:recTitle,closeModal:closeModal,',
  '    actTodayFilter:actTodayFilter,weekActionFilter:weekActionFilter,actionStatusRank:actionStatusRank,',
  '    hasLogOn:hasLogOn,hasLogToday:hasLogToday,checkinHabit:checkinHabit,streakOf:streakOf,',
  '    recordCreatable:recordCreatable,fieldWritable:fieldWritable,',
  '    actionTodayHTML:actionTodayHTML,weekActionsHTML:weekActionsHTML,',
  '    todayCheckinHTML:todayCheckinHTML,weekHabitsHTML:weekHabitsHTML};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port23_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port23probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.struct=safe(function(){return window.__port23probe.structChecks()});',
  '      out.act=safe(function(){return window.__port23probe.actDueChecks()});',
  '      out.sort=safe(function(){return window.__port23probe.sortChecks()});',
  '      out.week=safe(function(){return window.__port23probe.weekActChecks()});',
  '      out.checkin=safe(function(){return window.__port23probe.todayCheckinChecks()});',
  '      out.streak=safe(function(){return window.__port23probe.streakTombChecks()});',
  '      out.habits=safe(function(){return window.__port23probe.weekHabitsChecks()});',
  '      out.dirty=safe(function(){return window.__port23probe.dirtyChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port23_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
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
  function J(x){return JSON.stringify(x)}

  sec('探针无异常');
  ['struct','act','sort','week','checkin','streak','habits','dirty'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  const st=o.struct||{},ac=o.act||{},so=o.sort||{},wk=o.week||{},ck=o.checkin||{},sk=o.streak||{},hb=o.habits||{},dt=o.dirty||{};

  // ---------- ① home 结构 ----------
  sec('① home 结构：5 视图 / 键序 / 无 nearlv / 归属页 / 全站 51');
  ok('home 恰 5 个视图',(st.keys||[]).length===5,st.keys);
  ok('键序 = acttoday,taskdue,weekact,todaycheck,weekhabit',
    (st.keys||[]).join(',')==='acttoday,taskdue,weekact,todaycheck,weekhabit',st.keys);
  ok('标签 = 今日行动/今日到期任务/本周行动/今日打卡/本周习惯',
    (st.labels||[]).join(',')==='今日行动,今日到期任务,本周行动,今日打卡,本周习惯',st.labels);
  ok('类型 = actToday,dueTask,weekAction,todayCheckin,weekHabits',
    (st.types||[]).join(',')==='actToday,dueTask,weekAction,todayCheckin,weekHabits',st.types);
  ok('带 ds 的恰 3 个（acttoday/taskdue/weekact）',
    (st.dsKeys||[]).join(',')==='acttoday,taskdue,weekact',st.dsKeys);
  ok('无 ds 的恰 2 个（todaycheck/weekhabit）',
    (st.noDsKeys||[]).join(',')==='todaycheck,weekhabit',st.noDsKeys);
  // 【v73·记账】51→91 视图 / 20→21 页
  ok('全站 18 页 64 视图',st.totalViews===64&&st.pageCount===18,{views:st.totalViews,pages:st.pageCount});
  ok('[反向] 全站无 nearlv / nearLevel / 「临近目标日」',(st.nearHits||[]).length===0,st.nearHits);
  ok('[v108] pageForDs(habitlog) 现落 habit/hab_logs（打卡迁入习惯）',st.habitlogPage==='habit/hab_logs',st.habitlogPage);
  ok('pageForDs(habit) 仍是 habit/hab_tbl',st.habitPage==='habit/hab_tbl',st.habitPage);
  ok('标签条 5 个（页面 DOM 与 PAGES 一致）',st.tabCount===5,st.tabLabels);
  ok('标签条无「临近目标日」',(st.tabLabels||[]).indexOf('临近目标日')<0,st.tabLabels);
  ['acttoday','taskdue','weekact','todaycheck','weekhabit'].forEach(function(k){
    const r=(st.tabRuns||{})[k]||{};
    ok('视图 '+k+' 可渲染（非白屏）',r.len>20,r.len);
    ok('视图 '+k+' 无脏标记',(r.bad||[]).length===0,r.bad);
  });
  ok('acttoday 卡标题 = 今日行动',((st.tabRuns||{}).acttoday||{}).title==='今日行动',((st.tabRuns||{}).acttoday||{}).title);
  ok('weekact 卡标题 = 本周行动',((st.tabRuns||{}).weekact||{}).title==='本周行动',((st.tabRuns||{}).weekact||{}).title);
  ok('todaycheck 卡标题 = 今日打卡',((st.tabRuns||{}).todaycheck||{}).title==='今日打卡',((st.tabRuns||{}).todaycheck||{}).title);
  ok('weekhabit 卡标题 = 本周习惯',((st.tabRuns||{}).weekhabit||{}).title==='本周习惯',((st.tabRuns||{}).weekhabit||{}).title);
  ok('home 页无脏标记',(st.bad||[]).length===0,st.bad);

  // ---------- ② 今日行动截止日 ----------
  sec('② 今日行动：行内截止日（逾期红 / 今天蓝 / 未来灰 / 截止未定）');
  ok('计数「今日行动 · 4」（4 条未关闭行动，语义未按日期收窄）',ac.count===4,{count:ac.count,titles:ac.titles});
  ok('逾期行显示「MM-DD · 逾期 3 天」',/· 逾期 3 天$/.test(ac.aDueText||''),ac.aDueText);
  ok('逾期行截止 pill 为红色',ac.aDueRed===true,ac.a&&ac.a.pills);
  ok('逾期行截止是 pill（不是 meta）',ac.aDueIsPill===true);
  ok('今天行显示「MM-DD · 今天」',/· 今天$/.test(ac.bDueText||''),ac.bDueText);
  ok('今天行截止 pill 为蓝色',ac.bDueBlue===true,ac.b&&ac.b.pills);
  ok('未来行显示「MM-DD · 5 天后」',/· 5 天后$/.test(ac.cDueText||''),ac.cDueText);
  ok('未来行截止 pill 无红/蓝着色',ac.cDuePlain===true,ac.c&&ac.c.pills);
  ok('无日期行显示 muted「截止未定」',ac.dMeta==='截止未定',ac.dMeta);
  // 【2026-10-28】断言口径从「只剩 1 个 pill」改为「没有截止类 pill」（子字段上线后该行合法地
  //   多了 所属占位 + 优先级 pill；数个数会把「功能正常」判成红灯）。
  ok('无日期行不渲染截止 pill（无 MM-DD / 逾期 / 今天 / 天后 类 pill）',
    ac.dNoDuePill===true&&(ac.dDuePills||[]).length===0,{pills:ac.dPillTexts,due:ac.dDuePills});
  ok('已完成行动不出现',ac.noDone===true,ac.titles);
  ok('暂停行动不出现',ac.noPaused===true,ac.titles);
  ok('放弃行动不出现',ac.noClosed===true,ac.titles);
  ok('父任务已完成的行动不出现',ac.noParentDone===true,ac.titles);
  ok('行仍保留勾选框（data-chk=action）',ac.aHasChk===true,ac.a&&ac.a.chkDs);
  ok('行仍保留任务 pill',ac.aTaskPill===true,ac.a&&ac.a.pills);
  ok('行仍可点开（data-open=1 / data-ds=action）',ac.aOpen===true,ac.a&&{o:ac.a.open,ds:ac.a.ds});
  ok('今日行动默认按截止日升序：逾期 → 今天 → 未来 → 无日期最后',
    ac.orderOk===true,ac.orderTitles);
  // 【v86 退役】行动页 acttoday 已在 v85 删除（今日行动只剩仪表盘一处），
  //   「两页同序 / 同计数」的对象不存在。默认排序仍由上面的 orderOk 与 ②b 段守。
  ok('行动页（act_tbl）不再消费 actTodayFilter（今日行动唯一入口 = 仪表盘）',
    ac.pageCount===null,ac.pageCount);
  ok('今日行动无脏标记',(ac.bad||[]).length===0,ac.bad);

  // ---------- ②b 今日行动默认排序 + VCFG 覆盖 ----------
  sec('②b 今日行动排序：默认 昨天→今天→明天→无日期；VCFG 降序覆盖为 明天→今天→昨天→无日期');
  ok('仪表盘默认顺序 = 昨天 → 今天 → 明天 → 无日期',so.homeDefaultOk===true,so.homeDefault);
  ok('行动页默认顺序 = 昨天 → 今天 → 明天 → 无日期',so.pageDefaultOk===true,so.pageDefault);
  ok('VCFG 显式降序覆盖 sortFn（仪表盘）= 明天 → 今天 → 昨天 → 无日期',
    so.homeDescOk===true,so.homeDesc);
  ok('VCFG 显式降序覆盖 sortFn（行动页）= 明天 → 今天 → 昨天 → 无日期',
    so.pageDescOk===true,so.pageDesc);
  ok('两个方向下无日期都恒定排最后',so.noDueLastDesc===true,{h:so.homeDesc,p:so.pageDesc});
  ok('探针已还原 ui.vcfg（无 acttoday 残留）',so.vcfgCleared===true);
  ok('排序区无脏标记',(so.bad||[]).length===0,so.bad);

  // ---------- ③ 本周行动 ----------
  sec('③ 本周行动：本周区间（含首尾）+ 7 天分组 + 同日状态排序 + 勾选消失 + 空态');
  ok('weekActionFilter：本周一命中',wk.fMon===true,wk.fMon);
  ok('weekActionFilter：本周日命中（含上界）',wk.fSun===true,wk.fSun);
  ok('weekActionFilter：下周一不命中',wk.fNextMon===true,wk.fNextMon);
  ok('weekActionFilter：上周日不命中',wk.fPrevSun===true,wk.fPrevSun);
  ok('weekActionFilter：无 dueDate 不命中',wk.fNoDue===true,wk.fNoDue);
  ok('weekActionFilter：已完成不命中',wk.fDone===true,wk.fDone);
  ok('weekActionFilter：暂停不命中',wk.fPaused===true,wk.fPaused);
  ok('weekActionFilter：父任务已完成不命中',wk.fParentDone===true,wk.fParentDone);
  ok('actionStatusRank 五态位次 = 0/1/2/3/4',
    J([wk.rankTodo,wk.rankDoing,wk.rankPaused,wk.rankDone,wk.rankDrop])===J([0,1,2,3,4]),
    [wk.rankTodo,wk.rankDoing,wk.rankPaused,wk.rankDone,wk.rankDrop]);
  ok('actionStatusRank 未登记值排最后（9）',wk.rankUnknown===9,wk.rankUnknown);
  ok('计数「本周行动 · 4」（M1/M2/T1/T2）',wk.count===4,{count:wk.count,titles:wk.titles});
  ok('标题计数 = 实际渲染行数（7 天分组不漏行）',wk.countEqRows===true,{count:wk.count,rows:(wk.titles||[]).length});
  ok('本周一那条在视图里',wk.hasMon===true,wk.titles);
  ok('本周日那条在视图里',wk.hasSun===true,wk.titles);
  ok('今天那条在视图里',wk.hasToday===true,wk.titles);
  ok('下周一那条不在视图里',wk.noNextMon===true,wk.titles);
  ok('上周日那条不在视图里',wk.noPrevSun===true,wk.titles);
  ok('无日期那条不在视图里',wk.noNoDue===true,wk.titles);
  ok('已完成那条不在视图里',wk.noDone===true,wk.titles);
  ok('暂停那条不在视图里',wk.noPaused===true,wk.titles);
  ok('父任务已完成那条不在视图里',wk.noParentDone===true,wk.titles);
  ok('放弃那条不在视图里',wk.noDropped===true,wk.titles);
  ok('日分组恰 3 个（周一/今天/周'+wk.sunCn+'）',wk.groupCount===3,wk.dayHeaders);
  ok('分组按日期升序',wk.groupAsc===true,wk.dayHeaders);
  ok('周一分组标题 = MM-DD · 周一 · 1 条',/· 周一 · 1 条$/.test(wk.monHeader||''),wk.monHeader);
  ok('今天分组标题 = MM-DD · 周'+wk.todayCn+' · 2 条',
    new RegExp('· 周'+wk.todayCn+' · 2 条$').test(wk.todayHeader||''),wk.todayHeader);
  ok('周'+wk.sunCn+'分组标题 = MM-DD · 周'+wk.sunCn+' · 1 条',
    new RegExp('· 周'+wk.sunCn+' · 1 条$').test(wk.sunHeader||''),wk.sunHeader);
  ok('[反向] 下周一无分组标题（空日不渲染）',wk.noNextMonGroup===true,wk.dayHeaders);
  ok('[反向] 上周日无分组标题（空日不渲染）',wk.noPrevSunGroup===true,wk.dayHeaders);
  ok('同日按状态位次：待办在「进行中」之前',wk.todayOrder===true,wk.titles);
  // 【2026-10-28】子字段上线：行内 pill 3 → 4（所属占位 + 状态 + 优先级 + 截止日）。
  //   不只改数字：同时断言四个构成，防止「数量对但内容错」。
  ok('行内 pill = 所属 + 状态 + 优先级 + 截止日（4 个）',wk.m1PillCount===4,wk.m1&&wk.m1PillTexts);
  ok('行内 pill 含所属占位「未关联任务」',wk.m1HasOwner===true,wk.m1&&wk.m1PillTexts);
  ok('行内 pill 含优先级「P1」',wk.m1HasPrio===true,wk.m1&&wk.m1PillTexts);
  ok('行内含状态 pill（待办）',wk.m1HasStatus===true,wk.m1&&wk.m1.pills);
  ok('已过期的本周一截止 pill 为红色',wk.m1DueRed===true,wk.m1&&wk.m1.pills);
  ok('今天的截止 pill 为蓝色',wk.t1DueBlue===true);
  // 【v86】该条日期可能是本周六（今天恰是周日时回退）→ 已过去应为红；
  //   仍是本周日（未来）时无色。按日相对性判，不再写死「无色」。
  ok('周'+wk.sunCn+'那条的截止 pill 着色符合日相对性（过去=红 / 未来=无色）',
    wk.sunPast?wk.s2DueRed===true:wk.s2DuePlain===true,{past:wk.sunPast,red:wk.s2DueRed,plain:wk.s2DuePlain});
  ok('行内有勾选框',wk.m1HasChk===true);
  ok('行可点开（data-open / data-ds）',wk.m1Open===true);
  ok('本周行动无脏标记',(wk.bad||[]).length===0,wk.bad);
  ok('勾选本周一那条（真实 change 事件）',wk.clicked===true);
  ok('勾选后该行动状态写入已完成',wk.m1Status==='已完成',wk.m1Status);
  ok('勾选后该行从本周视图消失',wk.afterGone===true,wk.afterTitles);
  ok('勾选后计数 4 → 3',wk.afterCount===3,wk.afterCount);
  ok('空态：计数 0',wk.emptyCount===0,wk.emptyCount);
  ok('空态：0 行',wk.emptyRows===0,wk.emptyRows);
  ok('空态文案「本周没有到期的行动」',wk.emptyHasWord===true,(wk.emptyText||'').slice(0,80));
  ok('空态无脏标记',(wk.emptyBad||[]).length===0,wk.emptyBad);

  // ---------- ④ 今日打卡 ----------
  sec('④ 今日打卡：已打/共 N + 未打在前 + 勾选建日志 + 去重 + 墓碑不计 + 空态');
  ok('hasLogOn(已打卡习惯,今天) = true',ck.hasLogOn1===true);
  ok('hasLogOn 跳过墓碑（hb2 只有墓碑日志 → false）',ck.hasLogOn2===true);
  ok('hasLogToday 复用 hasLogOn（hb1 true / hb2 false）',ck.hasLogToday1===true&&ck.hasLogToday2===true);
  ok('标题「今日打卡 · 已打 1 / 共 2」',ck.countText==='1/2',ck.countText);
  ok('未打卡在前、已打卡在后（按名称）',ck.unFirst===true,ck.titles);
  ok('已打卡行无 checkbox',ck.hb1NoBox===true,ck.r1&&ck.r1.hasChk);
  ok('未打卡行有 checkbox（data-chk=checkin）',ck.hb2Box===true&&ck.hb2ChkDs==='checkin',ck.hb2ChkDs);
  ok('未打卡行 checkbox 可用（未 disabled）',ck.hb2NotDisabled===true,ck.r2&&ck.r2.chkDisabled);
  ok('已打卡行显示「已打卡」chip',ck.hb1Chip===true,ck.r1&&ck.r1.text);
  ok('未打卡行不显示「已打卡」',ck.hb2ChipBefore===false,ck.r2&&ck.r2.text);
  ok('两行都显示「连续 N 天」',ck.streak1===true&&ck.streak2===true);
  ok('今日打卡无脏标记',(ck.bad||[]).length===0,ck.bad);
  ok('勾选未打卡行（真实 change 事件）',ck.clicked===true);
  ok('勾选后日志 +1（2 → 3）',ck.logsAfter===ck.logsBefore+1,{before:ck.logsBefore,after:ck.logsAfter});
  ok('新日志 habitId/date 正确（写的是 habit.logs）',ck.newLogOk===true);
  ok('勾选后标题变「2 / 2」',ck.countAfter==='2/2',ck.countAfter);
  ok('勾选后该行变已打卡（chip）',ck.hb2ChipAfter===true);
  ok('勾选后该行 checkbox 消失（不重复打卡）',ck.hb2NoBoxAfter===true);
  ok('勾选后 hasLogOn = true',ck.hasLogOn2After===true);
  ok('再次 checkinHabit 不新增日志（去重）',ck.dupNoNew===true);
  ok('去重后计数仍 2 / 2',ck.dupCount==='2/2',ck.dupCount);
  ok('空态：0 行',ck.emptyRows===0,ck.emptyRows);
  ok('空态文案「还没有习惯」',ck.emptyHasWord===true,(ck.emptyText||'').slice(0,80));
  ok('空态无脏标记',(ck.emptyBad||[]).length===0,ck.emptyBad);

  // ---------- ④b 连续天数与 hasLogOn 同口径（墓碑不计） ----------
  sec('④b 连续天数：A 仅墓碑 → 未打卡+0 天；B 撤销墓碑 → 已打卡+2 天；C 补今天墓碑 → 仍 2 天');
  ok('A 仅有墓碑日志时 streakOf = 0',sk.streakTomb===0,sk.streakTomb);
  ok('A 仅有墓碑日志时 hasLogOn = false（与连续天数一致）',sk.hasLogOnTomb===false,sk.hasLogOnTomb);
  ok('A 未打卡行文案 = 「连续 0 天」（不再出现「未打卡 + 连续 N 天」矛盾）',
    sk.zeroStreakText===true,sk.rowText);
  ok('A 未打卡行不带「已打卡」chip',sk.notDoneA===true,sk.rowText);
  ok('A 未打卡行仍带勾选框',sk.hasChk===true,sk.hasChk);
  ok('A 段无脏标记',(sk.badA||[]).length===0,sk.badA);
  ok('B 撤销墓碑（deletedAt=\'\'）后 streakOf = 2',sk.streakRestore===2,sk.streakRestore);
  ok('B 撤销墓碑后 hasLogOn = true',sk.hasLogOnRestore===true,sk.hasLogOnRestore);
  ok('B 行内显示「连续 2 天」',sk.restoreTwoDays===true,sk.restoreText);
  ok('B 行转为「已打卡」chip',sk.restoreDone===true,sk.restoreText);
  ok('B 已打卡行不再有勾选框',sk.restoreNoChk===true,sk.restoreText);
  ok('C 追加「今天」墓碑重复日志后 streakOf 仍 = 2（墓碑不顶掉存活）',
    sk.streakDupTomb===2,sk.streakDupTomb);
  ok('C hasLogOn 仍为 true',sk.hasLogOnDupTomb===true,sk.hasLogOnDupTomb);
  ok('C 行内仍显示「连续 2 天」',sk.dupStillTwo===true);
  ok('C 行仍为「已打卡」',sk.dupStillDone===true);
  ok('连续天数区无脏标记',(sk.bad||[]).length===0,sk.bad);

  // ---------- ⑤ 本周习惯 ----------
  sec('⑤ 本周习惯：7 列矩阵 + 今天列高亮 + 绿点 + N/7 + 完成率 + 纯派生 + 空态');
  ok('表格已渲染（.nt-tblwrap > table.nt-tbl）',hb.hasTable===true&&hb.hasWrap===true);
  ok('表头 9 列 = 习惯 + 一..日 + 本周',hb.thCount===9,hb.thCounts||hb.thTexts);
  ok('表头首列 = 习惯',(hb.thTexts||[])[0]==='习惯',(hb.thTexts||[])[0]);
  ok('表头末列 = 本周',(hb.thTexts||[])[8]==='本周',(hb.thTexts||[])[8]);
  ok('表头第 1 天标的是本周一（MM-DD）',hb.weekStartInHead===true,(hb.thTexts||[])[1]);
  ok('表头第 7 天标的是本周日（MM-DD）',hb.weekEndInHead===true,(hb.thTexts||[])[7]);
  ok('今天列表头有 bluebg 高亮',hb.todayThBg===true);
  ok('今天列确实是「周'+hb.todayCn+'」（按真实周几，不写死）',hb.todayThCn===hb.todayCn,(hb.thTexts||[])[hb.todayIdx+1]);
  ok('两行习惯（按名称排序，忽略录入顺序）',hb.trCount===2&&hb.sorted===true,hb.names);
  ok('每行 9 个单元格（名称 + 7 天 + 本周）',hb.cellCount1===9&&hb.cellCount2===9,{r1:hb.cellCount1,r2:hb.cellCount2});
  ok('[v111] hb1 开始日前不是应做日：绿点只有今天',hb.dots1===1,hb.dots1);
  ok('[v111] hb1 周一（开始日前）显示「—」',hb.dash1Mon===true);
  ok('hb1 今天格是绿点',hb.dots1Today===true);
  ok('hb1 墓碑日志（非应做日）不画绿点',hb.dots1TueTomb===false,{tombIdx:hb.tombIdx});
  ok('[v111] hb1 开始日前的格子用「—」，其余应做日中点 = 4',hb.dash1===2&&hb.muted1===4,{dash:hb.dash1,muted:hb.muted1});
  ok('hb2 绿点数 = 1（今天）',hb.dots2===1,hb.dots2);
  ok('[v111] hb2 开始日前 2 格「—」、应做日中点 4',hb.dash2===2&&hb.muted2===4,{dash:hb.dash2,muted:hb.muted2});
  ok('[v111] 末列 hb1 = 1 / 5（开始日起的应做天数）',hb.last1==='1 / 5',hb.last1);
  ok('[v111] 末列 hb2 = 1 / 5',hb.last2==='1 / 5',hb.last2);
  ok('今天列数据格有 bluebg 高亮（两行）',hb.todayTd1===true&&hb.todayTd2===true);
  ok('绿点用 var(--green)',/var\(--green\)/.test(hb.greenStyle||''),hb.greenStyle);
  ok('[v111] 底部「本周共打卡 2 次 · 完成率 20%」（只算应做日）',hb.hint==='本周共打卡 2 次 · 完成率 20%',hb.hint);
  ok('本周习惯无脏标记',(hb.bad||[]).length===0,hb.bad);
  ok('纯派生：渲染前后 JSON.stringify(data) 不变',hb.pure===true);
  ok('零打卡：无绿点',hb.zeroDots===0,hb.zeroDots);
  ok('零打卡：提示「本周还没有打卡记录」',hb.zeroHint===true);
  ok('零打卡：表结构仍在（不是整块被删）',hb.zeroHasTable===true&&hb.zeroLasts===2,{t:hb.zeroHasTable,n:hb.zeroLasts});
  ok('空态：不渲染表格',hb.emptyNoTable===true);
  ok('空态文案「还没有习惯」',hb.emptyHasWord===true,(hb.emptyText||'').slice(0,80));
  ok('空态无脏标记',(hb.emptyBad||[]).length===0,hb.emptyBad);

  // ---------- ⑥ 脏值 ----------
  sec('⑥ 三张新视图 + 今日行动在真实数据下无脏值');
  ok('四个视图扫描都无脏词',dt.clean===true,dt.tabs);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
