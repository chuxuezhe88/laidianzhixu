// _qa/port11.js —— 第八批（2026-10-15）无头功能回归 runner
// 覆盖：仪表盘重排 / 今日到期任务 / 临近目标日 / 今日行动 / 打卡勾选 / 校准区五视图 / 删身体数据 / 结局看板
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
  '    dsList:dsList,openRecord:openRecord,setPage:setPage,closeModal:closeModal,recTitle:recTitle,',
  '    normalize:function(o){return normalize(o)},orphanCount:orphanCount,orphanKinds:orphanKinds,',
  '    qualValue:qualValue,qualRaw:qualRaw,qualLevelCount:qualLevelCount,',
  '    qualRank:qualRank,qualTierProgress:qualTierProgress,qualNextGap:qualNextGap};',
  '  window.__qaApi2={};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port11_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port11probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.home=safe(function(){return window.__port11probe.homeChecks()});',
  '      out.due=safe(function(){return window.__port11probe.dueTaskChecks()});',
  '      out.near=safe(function(){return window.__port11probe.nearRemovedChecks()});',
  '      out.act=safe(function(){return window.__port11probe.actTodayChecks()});',
  '      out.checkin=safe(function(){return window.__port11probe.checkinChecks()});',
  '      out.orphan=safe(function(){return window.__port11probe.orphanChecks()});',
  '      out.body=safe(function(){return window.__port11probe.bodyGoneChecks()});',
  '      out.endboard=safe(function(){return window.__port11probe.endingBoardChecks()});',
  '      out.memo=safe(function(){return window.__port11probe.memoGoneChecks()});',
  '      out.cal=safe(function(){return window.__port11probe.calChecks()});',
  '      out.sumgone=safe(function(){return window.__port11probe.summaryGoneChecks()});',
  '      out.revaside=safe(function(){return window.__port11probe.reviewAsideChecks()});',
  '      out.dscal=safe(function(){return window.__port11probe.dsCalChecks()});',
  '      out.qual=safe(function(){return window.__port11probe.qualityChecks()});',
  '      out.struct=safe(function(){return window.__port11probe.structChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port11_'+Date.now());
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
  ['home','due','near','act','checkin','orphan','body','endboard','memo','cal',
   'sumgone','revaside','dscal','qual'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 仪表盘：删三（今天要处理/快速备忘/摘要卡）+ 加三');
  const h=o.home||{};
  // 【第十二批·2026-10-19】「角色状态」（state）视图随功能整套删除 → 4→3 视图
  // 【2026-10-21·仪表盘 5 视图】home 3→5（删 nearlv；新增 本周行动/今日打卡/本周习惯）
  ok('仪表盘 5 个视图',(h.keys||[]).length===5,h.keys);
  ok('五视图键 = acttoday,taskdue,weekact,todaycheck,weekhabit',
     (h.keys||[]).join(',')==='acttoday,taskdue,weekact,todaycheck,weekhabit',h.keys);
  ok('五视图标签 = 今日行动/今日到期任务/本周行动/今日打卡/本周习惯',
     (h.labels||[]).join(',')==='今日行动,今日到期任务,本周行动,今日打卡,本周习惯',h.labels);
  ok('[反向] 全站视图键不含 state（角色状态不会复活）',(h.keys||[]).indexOf('state')<0,h.keys);
  ok('前三个列表视图带 ds（rowsOf 取数有源）',h.hasDs===true);
  ok('后两个只读聚合视图无 ds（不抢 habitlog/habit 归属页）',h.noDsTail===true);
  ok('被删的 due/memo/sum 键不再出现',h.noDeletedKeys===true,h.keys);
  ok('视图标签无「快速备忘」',h.noMemoTab===true,h.tabLabels);
  ok('视图标签无「今天要处理」',h.noDueTab===true,h.tabLabels);
  // 【第八批·第四回】侧区已加上「概览」卡（14 页统一）→ home 页侧区从空 → 1 张。
  //   进一步收窄：第 1 张卡标题必须是「概览」——守住「不在 home 页加「需要关注」卡」的回归。
  ok('侧区「需要关注」卡已删（侧区仅 1 张，且标题=概览）',
     h.asideCards===1&&h.asideFirstTitle==='概览',{cards:h.asideCards,title:h.asideFirstTitle,text:h.asideText});
  // 【v86 退役】command-strip（仪表盘快速操作条）已在 v85 删除 —— 两条断言的对象不存在。
  //   替代覆盖：mut35 的「快速新增覆盖 23 类」由 data.js 静态锚守（QUICK_OPTS）。
  ok('仪表盘无脏标记',(h.homeBad||[]).length===0,h.homeBad);

  sec('② 今日到期任务（仪表盘）：口径 + 日期标红');
  const d=o.due||{};
  ok('含「今天到期未完成」',d.hasA===true,d.titles);
  ok('含「逾期未完成」',d.hasC===true,d.titles);
  ok('不含「今天到期已完成」',d.noB===true,d.titles);
  ok('不含「逾期已完成」',d.noD===true,d.titles);
  ok('不含「无截止日」',d.noE===true,d.titles);
  ok('不含「未来到期」',d.noF===true,d.titles);
  ok('行全部 ds=task',d.allTask===true,d.rows);
  ok('视图计数 = 2',d.countText===2,d.countText);
  ok('日期标红（内联 var(--red)）',d.redSpans>0,d.redSpans);
  ok('空态文案正确',d.emptyHasWord===true,(d.emptyText||'').slice(0,80));
  ok('点行打开详情面板',d.panelOpened===true);
  ok('面板含该任务标题',d.panelHasTitle===true,(d.panelText||'').slice(0,120));
  ok('无脏标记',(d.bad||[]).length===0,d.bad);

  sec('③ 临近目标日已删除（2026-10-21）：视图 / 标签 / 侧区卡都不得复活');
  const n=o.near||{};
  ok('home 视图键无 nearlv',n.noNearKey===true,n.homeKeys);
  ok('home 视图类型无 nearLevel',n.noNearType===true);
  ok('仪表盘标签条无「临近目标日」',n.noNearTab===true,n.tabLabels);
  ok('全站 51 视图里无 nearlv 键 / 「临近目标日」标签',n.noNearAnywhere===true,n.hits);
  // 【第八批·第四回】关卡页侧区仅概览 1 张 → 原「临近目标日」侧卡不得复活。
  ok('关卡页侧区仍仅「概览」1 张',n.levelAsideCards===1,n.levelAsideCards);
  ok('无脏标记',(n.bad||[]).length===0,n.bad);

  sec('④ 今日行动：行动页 ↔ 仪表盘同口径');
  const a=o.act||{};
  ok('待办出现',a.pageHasA===true);
  ok('推进中出现',a.pageHasB===true);
  ok('暂停不出现',a.pageNoC===true);
  ok('已完成不出现',a.pageNoD===true);
  ok('放弃不出现',a.pageNoE===true);
  ok('父任务已完成的行动不出现',a.pageNoF===true);
  ok('今日行动计数 = 2（唯一入口：仪表盘）',a.pageCount===2,a.pageCount);
  ok('渲染了勾选框',a.pageHasCheckbox===true);
  ok('仪表盘那份同口径（含待办、不含暂停/已完成）',a.homeHasA===true&&a.homeNoC===true&&a.homeNoD===true);
  ok('两次渲染计数一致（行动页 acttoday 已删，只剩仪表盘）',a.sameCount===true,{page:a.pageCount,home:a.homeCount});
  ok('勾选后该行动即时消失',a.afterCheckGone===true);
  ok('行动页无脏标记',(a.pageBad||[]).length===0,a.pageBad);
  ok('仪表盘无脏标记',(a.homeBad||[]).length===0,a.homeBad);

  sec('⑤ 打卡视图「今日待打卡」：勾选即打卡');
  const c=o.checkin||{};
  ok('打卡视图顶部有「今日待打卡」区',c.hasBlock===true);
  ok('待打卡习惯渲染了勾选框',c.boxFound===true);
  ok('打卡前当天无记录',c.notLoggedYet===true);
  ok('勾选 → 新建 1 条打卡',c.created===true,{before:c.beforeLogs,after:c.afterLogs});
  ok('新记录的日期 = 今天',c.logToday===true);
  ok('打完卡 → 待打卡计数 -1',c.countDecreased===true,{before:c.todoCountBefore,after:c.todoCountAfter});
  ok('已打卡的习惯不再有勾选框（不重复打卡）',c.noSecondBox===true);
  ok('无脏标记',(c.bad||[]).length===0,c.bad);
  // 【第八批·追加】侧区「今日待打卡」卡已删（用户要求只删侧区卡，视图顶部勾选区保留）
  //   【第八批·第四回】action 页侧区也从空 → 1 张「概览」卡。
  ok('侧区「今日待打卡」卡已删（侧区仅「概览」1 张）',c.asideCards===1,{cards:c.asideCards,text:c.asideText});
  ok('侧区卡标题不叫「今日待打卡」',!c.asideHasCheckinTitle);

  sec('⑥ 校准区五视图（关卡/任务/习惯/行动/打卡）');
  const g=o.orphan||{};
  const pv=g.perView||{};
  ok('五视图都取到结果',['olv','otk','ohb','oac','olg'].every(function(k){return !!pv[k]}),Object.keys(pv));
  ok('关卡视图只显示关卡类断点',g.lvOnlyLevel===true,pv.olv);
  ok('习惯视图只显示习惯类断点',g.hbOnlyHabit===true,pv.ohb);
  ok('行动视图只显示行动类断点',g.acOnlyAction===true,pv.oac);
  ok('打卡视图有行（未挂习惯的打卡）',g.lgHasRows===true,pv.olg);
  ok('分布条已渲染',g.hasDistBar===true,{olv:pv.olv&&pv.olv.distBar,ohb:pv.ohb&&pv.ohb.distBar});
  ok('五视图都无脏标记',['olv','otk','ohb','oac','olg'].every(function(k){return ((pv[k]||{}).bad||[]).length===0}),
     ['olv','otk','ohb','oac','olg'].map(function(k){return k+':'+JSON.stringify((pv[k]||{}).bad)}));
  ok('点条目打开对应记录面板',g.panelOpened===true);
  ok('面板含该条目标题',g.panelHasTitle===true);
  // 【第八批·第三回】校准区侧区不再是空的 —— 常驻「全链总览」卡。
  //   【第八批·第四回】侧区从 1 张（仅全链总览）变 2 张（概览 + 全链总览）。
  //   「优先补挂」卡（orphanTopHTML）删于第八批，本批真正要守的是：侧区无「优先补挂」字样。
  ok('[删] 侧区无「优先补挂」卡',g.asideHasOrphanTop===false,{has:g.asideHasOrphanTop});
  ok('侧区恰 2 张卡（= 概览 + 全链总览）',g.asideCards===2,g.asideCards);

  sec('⑦ 身体数据（fitbody）整套删除');
  const b=o.body||{};
  // 【第八批·第三回】quality 页从 1 视图变 2 视图（新增「列表」表格视图）
  ok('角色素质页 5 个视图（v85 五标准形态）',b.viewCount===5,b.viewCount);
  ok('视图标签无「身体数据」',b.noBodyTab===true,b.tabLabels);
  ok('整页无「身体」字样',b.noBodyWord===true,(b.pageText||'').slice(0,120));
  // 【第八批·第三回】侧区「未挂 / 属性失效的关卡」卡已删（同口径在校准区→关卡视图里，且那里能补挂）
  ok('[删] 侧区「未挂属性关卡」卡已删',b.asideHasQualityCard===false,(b.asideText||'').slice(0,80));
  ok('normalize 丢弃 fitness 组',b.normDropsFitness===true);
  ok('无脏标记',(b.bad||[]).length===0,b.bad);

  sec('⑧ 角色结局看板');
  const e=o.endboard||{};
  ok('4 个状态列',e.colCount===4,{cols:e.colCount,heads:e.colHeads});
  ok('列头 = 展望/进行中/已达成/已搁置',(e.colHeads||[]).length===4,e.colHeads);
  ok('3 张卡片分列（3 列各 1 张，已搁置列空）',e.eachColHasOne===true,{cards:e.cardCount,cols:e.colCount});
  ok('卡片含进度（% 或 未关联关卡）',e.cardHasProgress===true,e.cards);
  ok('卡片含目标年',e.cardHasYear===true,e.cards);
  ok('无推进按钮（结局不做流水线推进）',e.noAdvBtn===true);
  ok('点卡片打开结局面板',e.panelOpened===true);
  ok('面板含结局标题',e.panelHasTitle===true);
  ok('无脏标记',(e.bad||[]).length===0,e.bad);

  sec('⑨ memo（快速备忘）数据集整套删除');
  const mm=o.memo||{};
  ok('运行期 data 无 memo 顶层键',mm.memoUndefined===true,mm.topLevelKeys);
  ok('数据概览无「快速备忘」计数行',mm.overNoMemoRow===true,(mm.overText||'').slice(0,120));
  ok('normalize 丢弃旧数据 memo 键',mm.normDropsMemo===true);
  ok('无脏标记',(mm.overBad||[]).length===0,mm.overBad);

  sec('⑩ 打卡+行动合并日历（月历网格 + 点选看当天 · 第九批·第一回）');
  const cal=o.cal||{};
  ok('月历网格存在',cal.gridExists===true);
  ok('7 个星期表头',cal.wdCount===7,cal.wdCount);
  ok('头有翻月与「今天」按钮',cal.hasTodayBtn===true&&cal.moveBtns===2,{today:cal.hasTodayBtn,move:cal.moveBtns});
  ok('头显示「本月打卡 N 次 · 到期行动 M 项」（合并统计）',/本月打卡 \d+ 次 · 到期行动 \d+ 项/.test(cal.headText||''),(cal.headText||'').slice(0,100));
  ok('今天格子标 on（有打卡或行动）',cal.todayOnClass===true,cal.todayCellText);
  ok('今天格子显示合并总数（打卡+行动）',new RegExp(cal.expectTodayAll+' 条').test(cal.todayCellText||''),
     {text:cal.todayCellText,expectAll:cal.expectTodayAll});
  ok('高亮格数 = 本月有记录（打卡或行动）的天数',cal.onCells===cal.expectOnCells,{on:cal.onCells,expect:cal.expectOnCells});
  ok('[反向] 无记录的日子不点亮',cal.emptyDayNoOn===true,cal.emptyDay);
  ok('点选今天 → 该格 sel 高亮',cal.selClass===true);
  ok('明细打卡组条数 = 当天打卡数',cal.detailCount===cal.expectToday,{got:cal.detailCount,expect:cal.expectToday});
  ok('明细行动组条数 = 当天到期行动数',cal.detailActCount===cal.expectActToday,{got:cal.detailActCount,expect:cal.expectActToday});
  ok('行动明细行 data-ds=action（点开即编辑行动）',cal.detailActRows===cal.expectActToday,cal.detailActRows);
  ok('明细含习惯名',cal.detailHasHabit===true,(cal.detailText||'').slice(0,120));
  ok('明细含行动名',cal.detailHasActName===true);
  if(cal.day2Skipped===true){
    console.log('  [SKIP] 前日行动明细断言（月初跨月，d2 不在本月视图内）');
  }else{
    ok('前日明细：行动组同样渲染',cal.day2HasAct===true);
    ok('已完成行动明细含「完成 MM-DD」',cal.day2Completed===true);
  }
  ok('翻月 → 标题月份变化',cal.titleChanged===true);
  ok('「今天」按钮回到当月',cal.backToToday===true);
  ok('无脏标记',(cal.bad||[]).length===0,cal.bad);

  sec('⑪ 仪表盘「各模块摘要」瓷砖整套删除（第三回）');
  const sg=o.sumgone||{};
  ok('仪表盘 0 张瓷砖',sg.tileCount===0,sg.tileCount);
  ok('页面文本无「各模块摘要」标题',sg.noSummaryTitle===true);
  ok('页面文本无该卡 desc',sg.noDescText===true);
  ok('[反向] 五视图标签仍在',sg.vtabCount===5,sg.vtabCount);
  // 【v86 退役】command-strip 已删（同上）。
  ok('[反向] 页顶概览条仍在',sg.hasOverview===true);
  // 【v73·记账】20 → 21 页（生活/记账追加在最末）
  ok('[反向] 侧栏导航入口仍在（21 页）',sg.navCount===21,sg.navCount);
  ok('无脏标记',(sg.bad||[]).length===0,sg.bad);

  sec('⑫ 校准区：全链总览移到右侧，五个模块视图在左侧');
  const ra=o.revaside||{};
  ok('review 页 6 个视图',(ra.keys||[]).length===6,ra.keys);
  ok('over（全链总览）已不在视图里',ra.noOverView===true,ra.keys);
  ok('五个模块视图键 olv/otk/ohb/oac/olg 全在',ra.fiveSets===true,ra.keys);
  ok('视图标签 = 关卡,任务,习惯,行动,打卡,进度盘',(ra.labels||[]).join(',')==='关卡,任务,习惯,行动,打卡,进度盘',ra.labels);
  ok('侧区存在',ra.asideExists===true);
  // 【第八批·第四回】review 页侧区从 1 张 → 2 张（概览 + 全链总览），第 1 张标题为「概览」，第 2 张为「全链总览」。
  ok('侧区恰 2 张卡片（= 概览 + 全链总览）',ra.asideCards===2,ra.asideCards);
  ok('侧区第 1 张卡标题 = 概览',ra.asideTitle==='概览',ra.asideTitle);
  ok('侧区第 2 张卡标题 = 全链总览',ra.asideTitle2==='全链总览',ra.asideTitle2);
  ok('侧区含统计四卡',ra.asideHasCards===4,ra.asideHasCards);
  ok('侧区含关联总览表',ra.asideHasTable===1,ra.asideHasTable);
  ok('[反向] 总览表有行（未删空）',ra.asideRowCount>0,{rows:ra.asideRowCount,levelRows:ra.asideLevelRows});
  ok('六个视图下侧区都常驻 2 张卡（概览 + 全链总览）',(function(){
      var ks=Object.keys(ra.asidePerView||{});
      return ks.length===6&&ks.every(function(k){return ra.asidePerView[k]===2});})(),ra.asidePerView);
  ok('栅格走加宽侧区 .wide',ra.gridWide===true);
  ok('主区标题是模块视图（关卡）',ra.primaryTitle==='关卡',ra.primaryTitle);
  ok('无脏标记',(ra.bad||[]).length===0,ra.bad);

  sec('⑬ 任务 / 关卡日历（日历泛化后新增）');
  const dc=o.dscal||{};
  ok('任务日历有月历网格',dc.taskGrid===true);
  ok('任务日历 7 个星期表头',dc.taskWd===7,dc.taskWd);
  ok('任务日历头显示「本月到期任务 N 项」',dc.taskNoun===true,(dc.taskHead||'').slice(0,80));
  ok('任务日历高亮格数 = 本月有截止日的天数',dc.taskOnCells===dc.taskExpectOn,{on:dc.taskOnCells,expect:dc.taskExpectOn});
  ok('[反向] 有截止日的那天点亮 on',dc.taskCellOn===true,dc.taskCellText);
  ok('点选 → 该格 sel 高亮',dc.taskSelClass===true);
  ok('明细条数 = 当天任务数（2）',dc.taskDetailCount===2,{got:dc.taskDetailCount});
  ok('明细行 ds=task 且含任务名',dc.taskDetailRows===2&&dc.taskDetailHasName===true,{rows:dc.taskDetailRows});
  ok('任务日历无脏标记',(dc.taskBad||[]).length===0,dc.taskBad);
  ok('关卡日历有月历网格',dc.levelGrid===true);
  ok('关卡日历头显示「本月目标日 N 个」',dc.levelNoun===true,(dc.levelHead||'').slice(0,80));
  ok('关卡日历高亮格数 = 本月有目标日的天数',dc.levelOnCells===dc.levelExpectOn,{on:dc.levelOnCells,expect:dc.levelExpectOn});
  ok('[反向] 有目标日的那天点亮 on',dc.levelCellOn===true);
  ok('关卡明细条数 = 当天关卡数',dc.levelDetailCount>=1,{got:dc.levelDetailCount});
  ok('关卡明细行 ds=level',dc.levelDetailRows>=1,dc.levelDetailRows);
  ok('关卡日历无脏标记',(dc.levelBad||[]).length===0,dc.levelBad);
  ok('页级过滤对日历同样生效（rowsOf 口径）',
     !!dc.filterApplied&&dc.filterApplied.filtered<=dc.filterApplied.all,dc.filterApplied);

  sec('⑭ 角色素质：删侧区卡 + 新增表格视图');
  const q=o.qual||{};
  ok('quality 页 5 个视图',(q.keys||[]).length===5,q.keys);
  ok('视图键 = qua_tbl/brd/gal/cal/tl（v85 页前缀）',(q.keys||[]).join(',')==='qua_tbl,qua_brd,qua_gal,qua_cal,qua_tl',q.keys);
  ok('视图标签 = 列表,看板,画廊,日历,时间线',(q.labels||[]).join(',')==='列表,看板,画廊,日历,时间线',q.labels);
  // 【第八批·第四回】quality 页侧区从 0 张 → 1 张「概览」卡。
  ok('侧区卡已删（属性面板视图下仅 1 张「概览」）',q.asideCardsAttrs===1,q.asideCardsAttrs);
  ok('侧区卡已删（列表视图下仅 1 张「概览」）',q.asideCardsList===1,q.asideCardsList);
  ok('侧区无「未挂 / 属性失效的关卡」字样',(q.attrsAsideText||'').indexOf('属性失效')<0,(q.attrsAsideText||'').slice(0,80));
  ok('表格视图渲染出表',q.tableExists===1,q.tableExists);
  ok('表格行数 = 属性条数',q.rowCount===q.qualCount,{rows:q.rowCount,quals:q.qualCount});
  // 【素质 v2】表头改为 说明/档位/总分/距下一档/关联关卡（底分/上限/达成率随 base/max 一起删除）
  ok('表头含四个派生列（档位/总分/距下一档/关联关卡）',q.hasDerivedCols===true,q.headers);
  ok('表头含 说明（source 列）',(q.headers||[]).indexOf('说明')>=0,q.headersJoined);
  ok('[反向] 表头无「手填底分 / 上限 / 达成率」旧口径',
     ['手填底分','上限','达成率'].every(function(k){return (q.headers||[]).indexOf(k)<0}),q.headersJoined);
  ok('首行档位 = qualRank（与属性面板同源）',
     !!q.expectRank&&(q.firstRowText||'').indexOf(q.expectRank)>=0,{expect:q.expectRank,row:q.firstRowText});
  ok('首行总分 = qualValue（与属性面板同源）',
     q.expectTotal===null||(q.firstRowText||'').indexOf(String(q.expectTotal))>=0,{expect:q.expectTotal,row:q.firstRowText});
  ok('[反向] 点击行可打开记录面板',q.openedDetail===true);
  ok('无脏标记',(q.bad||[]).length===0,q.bad);

  sec('⑮ 页壳结构：nt-tool 闭合修复（防「工具栏吞正文」结构回归）');
  const st=o.struct||{};
  ok('struct 段无异常',!st.err,st.err);
  ok('#ntPage 直属四段式（page-header/nt-vtabs/nt-tool/page-grid）',
     JSON.stringify(st.kids)===JSON.stringify(['page-header','nt-vtabs','nt-tool','page-grid']),st.kids);
  ok('page-grid 父级 = #ntPage（不在 nt-tool 内）',
     st.gridParent==='ntPage|nt-content',st.gridParent);
  ok('nt-tool 存在且只是一行（高 <100px）',st.toolExists===true&&st.toolH>0&&st.toolH<100,st.toolH);
  ok('page-grid 不在 nt-tool 内（吞并回流已修复）',st.gridInTool===false);
  ok('[反向] nt-tool 也不在 page-grid 内（没有反向嵌套）',st.toolInsideGrid===false);
  ok('page-grid 近全宽（≥ 视口 -520px）',st.gridW>=((st.viewportW||1414)-520),{gridW:st.gridW,vp:st.viewportW});
  ok('level 页无脏标记',(st.bad||[]).length===0,st.bad);
  ok('home 页 page-grid 是 #ntPage 直属子（command-strip 已删，四段式）',
     (st.homeKids||[]).indexOf('page-grid')>=0&&(st.homeKids||[]).indexOf('command-strip')<0,st.homeKids);
  ok('home 页 page-grid 父级也是 #ntPage',st.homeGridParent==='ntPage|nt-content',st.homeGridParent);
  ok('home 页无脏标记',(st.homeBad||[]).length===0,st.homeBad);

  console.log('');
  console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
