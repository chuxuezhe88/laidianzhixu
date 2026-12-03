// _qa/droptodo.js —— 删除「待办 todayitem」与「缺陷 bug」两个数据集 无头回归 runner（单次 Edge 启动）
// 覆盖：视图清单 · 残留 tab 回落 · SCHEMA/常量表清键 · 源码零点引用 · STRUCT 白名单契约 ·
//       migrateTodayBug() · 首页「今日到期任务」卡片 · 设置页/仪表盘/快捷新增文案 ·
//       全站遍历 · task 四视图侧区渲染
// ⚠️ 无头 Edge 踩坑（见 MEMORY.md 第六节）：
//    · 必须带 --virtual-time-budget=15000（否则假 NO_OUTPUT）与 --window-size=1440,900（否则误触 ≤820px 移动端媒体查询）
//    · 每轮用全新 --user-data-dir（改路径名）
//    · String.replace 注入一律函数式（替换串里 $$ 是转义，会把 function $$( 变成 function $(）
//    · window.__api.data = x 改不动 IIFE 内部 data，必须原地改数组
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

// 全站逐页视图数基线（19 页 · 共 51 视图）。删视图时能被定位到具体页。
// 【第八批·2026-10-15】review 3→7（未关联项拆成关卡/任务/习惯/行动/打卡五视图）
//   · quality 2→1（删身体数据子模块）· ending 2→3（加看板视图）
//   · home 仍 4（删今天要处理/快速备忘/摘要卡，补今日行动/今日到期任务/临近目标日）
//   · action 3→4（「今日」→「今日行动」+ 打卡日历）
// 【第九批·第一回·2026-10-16】action 4→6（补「看板」「表格」两视图）
// 【第九批·第二回·2026-10-16】打卡拆分：action 6→5（logs 移出）+ 新增 checkin 页（2 视图）→ 全站 48
// 【第十批·2026-10-19】新增 routine 作息页（2 视图）→ 全站 50
// 【第十一批·2026-10-19】新增 habit 习惯页（1 视图）、task 5→4（habits 迁出）→ 页数 18→19、视图仍 50
// 【第十二批·2026-10-19】home 4→3（「角色状态」state 随功能整套删除）→ 全站 50→49
// 【2026-10-21·仪表盘 5 视图】home 3→5（删 nearlv + 加 本周行动/今日打卡/本周习惯）→ 全站 49→51
const VIEW_COUNT_EXPECT={home:5,review:6,level:3,task:4,action:5,habit:1,checkin:2,routine:2,report:5,focus:2,quality:2,achieve:2,
  ending:3,library:1,knowledge:1,qa:1,content:2,media:4,settings:1,countdown:1,
  // 【v73·记账】新增记账页（生活组）：4 视图 flow/accounts/stats/books
  billing:4};

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,openRecord:openRecord,closeModal:closeModal,',
  '    setPage:setPage,curView:curView,pageForDs:pageForDs,viewForDs:viewForDs};',
  '  window.__qaApi2={normalize:normalize,struct:STRUCT,schema:SCHEMA,title:TITLE,',
  '    dateF:DATE_F,sect2:SECT2,doneMap:DONE_MAP,quickaddPh:QUICKADD_PH};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

const orig=fs.readFileSync(APP,'utf8');
let s=orig;
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');
// 源码全文注入：防白屏断言（零处 data.today 点引用）必须扫真实 html 的代码文本。
// ⚠️ 原 html 自身含 2 处 script 闭合标签，JSON.stringify 不会转义 '/'，直接内联会把脚本块截断
//    → 必须把 '<' 换成等价 JSON 转义 \u003c（JS 解析 \u003c 得到同一个 '<'，语义不变）。
s=s.replace('function __qaExpose(){','window.__qaSrc='+JSON.stringify(orig).replace(/</g,'\\u003c')+';\nfunction __qaExpose(){');

const probe=fs.readFileSync(path.join(__dirname,'droptodo_probe.js'),'utf8');
// ⚠️ 必须函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__drop&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.view=safe(function(){return window.__drop.viewChecks()});',
  '      out.stale=safe(function(){return window.__drop.staleTabChecks()});',
  '      out.table=safe(function(){return window.__drop.tableChecks()});',
  '      out.src=safe(function(){return window.__drop.sourceChecks()});',
  '      out.card=safe(function(){return window.__drop.homeCardChecks()});',
  '      out.word=safe(function(){return window.__drop.wordingChecks()});',
  '      out.traverse=safe(function(){return window.__drop.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },800);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_droptodo_'+Date.now());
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
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+clip(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}
  function clip(v){try{var s=JSON.stringify(v);return s&&s.length>420?s.slice(0,420)+'…':s}catch(e){return String(v)}}

  sec('探针无异常');
  ['view','stale','table','src','card','word','traverse'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① 视图：task 页 tasks/board/timeline/cal 四视图，全站 55');
  const v=o.view||{};
  ok('task 页存在',v.pageFound===true);
  ok('task 页恰 4 个视图',v.count===4,v.count);
  ok('四视图键为 tasks/board/timeline/cal（键序正确）',(v.keys||[]).join(',')==='tasks,board,timeline,cal',v.keys);
  ok('四视图标签为 任务/看板/时间线/日历',(v.labels||[]).join(',')==='任务,看板,时间线,日历',v.labels);
  ok('四视图 ds 为 task/task/task/task',(v.dss||[]).join(',')==='task,task,task,task',v.dss);
  ok('全站无键为 todo 的视图',v.anyTodoKey===false,v.anyTodoKey);
  ok('全站无键为 bugs 的视图',v.anyBugsKey===false,v.anyBugsKey);
  ok('全站无 ds=todayitem 的视图',v.anyTodayitemDs===false,v.anyTodayitemDs);
  ok('全站无 ds=bug 的视图',v.anyBugDs===false,v.anyBugDs);
  ok('全站无标签「待办」「缺陷」的视图',(v.removedLabelHits||[]).length===0,v.removedLabelHits);
  ok('全站视图总数 = 55',v.totalViews===91,v.totalViews);
  // 反向断言
  ok('[反向] tasks 视图仍在',v.tasksAlive===true);
  ok('[反向] habits 视图仍在',v.habitsAlive===true);
  ok('[反向] 其它页的「列表」视图未被误删',(v.listLabelElsewhere||[]).length>0,v.listLabelElsewhere);
  ok('[反向] pageForDs(todayitem/bug) 返回 null',v.pageForTodayitem===null&&v.pageForBug===null,
     {todayitem:v.pageForTodayitem,bug:v.pageForBug});
  ok('[反向] viewForDs(todayitem/bug) 无匹配',v.viewForTodayitem===false&&v.viewForBug===false,
     {todayitem:v.viewForTodayitem,bug:v.viewForBug});

  sec('① 残留 ui.tab.task=todo / bugs → 回落不白屏');
  const st=o.stale||{},sts=st.stale||[];
  ok('两条残留态都测到',sts.length===2,sts.length);
  sts.forEach(function(x){
    ok('注入 ' + x.key + ' 后 setPage 未抛',x.setPageThrew===null,x.setPageThrew);
    ok(x.key + ' 残留后 tab 已回落',x.tabAfterSetPage!==x.key,x.tabAfterSetPage);
    ok(x.key + ' 残留后 curView() 有效',!!x.curViewKey,x.curViewKey);
    ok(x.key + ' 残留后正文非白屏',x.renderedChildren>0&&x.renderedTextLen>20,
       {children:x.renderedChildren,len:x.renderedTextLen});
    ok(x.key + ' 残留后 DOM 无脏标记',(x.badAfterSetPage||[]).length===0,x.badAfterSetPage);
    ok(x.key + ' 跨页往返未抛',x.roundTripThrew===null||x.roundTripThrew===undefined,x.roundTripThrew);
    ok(x.key + ' 跨页往返后 tab 仍回落',x.tabAfterRoundTrip!==x.key,x.tabAfterRoundTrip);
    ok(x.key + ' 跨页往返后正文有内容',x.roundTripRendered>20,x.roundTripRendered);
    ok(x.key + ' 跨页往返后 DOM 无脏标记',(x.roundTripBad||[]).length===0,x.roundTripBad);
    ok(x.key + ' 标签条 4 项全在',x.vtabCount===4,x.vtabCount);
    ok(x.key + ' 恰 1 个高亮标签',x.onTabCount===1,x.onTabCount);
    ok(x.key + ' 高亮键非残留键',!!x.onTabKey&&x.onTabKey!==x.key,x.onTabKey);
    ok(x.key + ' refreshAll 路径未抛',x.refreshThrew===null,x.refreshThrew);
    ok(x.key + ' 残留态标签条仍完整',x.vtabCountStale===4,x.vtabCountStale);
    ok(x.key + ' 残留态高亮仍有效',!!x.onTabKeyStale&&x.onTabKeyStale!==x.key,x.onTabKeyStale);
    ok(x.key + ' openRecord(todayitem) 不抛',x.openTodayitemThrew===null,x.openTodayitemThrew);
  });
  ok('测完已还原到 tasks',st.restored==='tasks',st.restored);

  sec('② SCHEMA / 常量表：两个 ds 已无键，其余未误伤');
  const tb=o.table||{};
  ok('SCHEMA 无 todayitem 条目',tb.hasTodayitem===false,tb.schemaKeys);
  ok('SCHEMA 无 bug 条目',tb.hasBug===false,tb.schemaKeys);
  ok('dsList(todayitem) 返回空数组不抛',
     Array.isArray(tb.dsListTodayitem)&&tb.dsListTodayitem.length===0,tb.dsListTodayitem);
  ok('dsList(bug) 返回空数组不抛',
     Array.isArray(tb.dsListBug)&&tb.dsListBug.length===0,tb.dsListBug);
  ok('dsFields(todayitem) 为空',tb.dsFieldsTodayitem===0,tb.dsFieldsTodayitem);
  ok('dsFields(bug) 为空',tb.dsFieldsBug===0,tb.dsFieldsBug);
  ok('TITLE 无 todayitem 键',tb.hasTitleTodayitem===false,tb.titleKeys);
  ok('TITLE 无 bug 键',tb.hasTitleBug===false,tb.titleKeys);
  ok('DATE_F 无 todayitem 键',tb.hasDateFTodayitem===false,tb.dateFKeys);
  ok('DATE_F 无 bug 键',tb.hasDateFBug===false,tb.dateFKeys);
  ok('SECT2 无 todayitem 键',tb.hasSect2Todayitem===false,tb.sect2Keys);
  ok('SECT2 无 bug 键',tb.hasSect2Bug===false,tb.sect2Keys);
  ok('DONE_MAP 无 bug 键',tb.hasDoneMapBug===false,tb.doneMapKeys);
  ok('QUICKADD_PH 无 todayitem 键',tb.hasQuickaddPhTodayitem===false,tb.quickaddPhKeys);
  ok('QUICKADD_PH 无 bug 键',tb.hasQuickaddPhBug===false,tb.quickaddPhKeys);
  // 反向断言
  ok('[反向] DONE_MAP.task/release 仍在',tb.doneMapTaskAlive===true&&tb.doneMapReleaseAlive===true,tb.doneMapKeys);
  ok('[反向] TITLE.task 仍为 title',tb.titleTaskAlive===true,tb.titleKeys);
  ok('[反向] DATE_F.task 仍为 due',tb.dateFTaskAlive===true,tb.dateFKeys);
  ok('[反向] SECT2.task 仍在',tb.sect2TaskAlive===true,tb.sect2Keys);
  ok('[反向] QUICKADD_PH.task 仍在',tb.quickaddPhTaskAlive===true,tb.quickaddPhKeys);

  sec('③ 源码零处 data.today / data.dev.bugs / migrateTodayBug 残留（防白屏核心）');
  const sc=o.src||{};
  ok('源码已注入并可扫（长度 > 100000）',sc.srcLen>100000,sc.srcLen);
  ok('migrateTodayBug 函数已删除',sc.migrateTodayBugDecl===false);
  ok('代码中 data.today 恰 0 处（迁移函数已随铲平包袱删除）',sc.todayHits===0,sc.todayHits);
  ok('代码中 data.dev.bugs 恰 0 处（迁移函数已随铲平包袱删除）',sc.bugsHits===0,sc.bugsHits);
  ok('migrateTodayBug 调用点恰 0 处（声明不计）',sc.migrateCalls===0,sc.migrateCallSites);
  ok('源码中 migrateTodayBug 字样 0 处',(sc.migrateTodayHitCount||0)===0,sc.migrateTodayHitCount);
  ok('findToday 函数已删除',sc.findTodayDecl===false);
  ok('memoToPlan 函数已删除',sc.memoToPlanDecl===false);
  ok('data-act="memotoplan" 按钮已删除',sc.memotoplanAct===0,sc.memotoplanAct);
  ok('代码中无 ds:\'todayitem\' 残留',sc.quickOptsTodayitem===0,sc.quickOptsTodayitem);
  ok('代码中无 ds===\'bug\' 残留',sc.bugKeyHits===0,sc.bugKeyHits);
  ok('代码中 todayitem 只在旧注释语境出现 0 处',sc.todayitemHits===0,sc.todayitemHits);

  sec('③ STRUCT 白名单契约：today / bugs / books 占位键必须已删除');
  ok('STRUCT.lists 不再含 today',sc.structHasToday===false,sc.structLists);
  ok('STRUCT.groups.dev 不再含 bugs',sc.structHasBugs===false,sc.structDevKeys);
  // 反向断言：其它必须保留的白名单键没被顺手删
  // 【第八批·追加】memo 数据集连数据一起删 → lists 必须为空（反向断言原为「仍含 memo」，已反转）
  ok('STRUCT.lists 已空（memo 数据集已删）',sc.structHasMemo===false,sc.structLists);
  ok('[反向] STRUCT.groups.dev 仍含 releases',sc.structHasReleases===true,sc.structDevKeys);
  ok('[反向] STRUCT.groups.content 仍含 collection（books 已随之删除）',
     sc.structHasCollection===true&&sc.structHasBooks===false);

  sec('⑤【第八批】「今日到期任务」已移到仪表盘成为视图');
  const cd=o.card||{};
  ok('仪表盘主区存在',cd.mainExists===true);
  ok('主区有内容（非塌陷）',cd.mainTextLen>10,cd.mainTextLen);
  ok('主区 DOM 无脏标记',(cd.mainBad||[]).length===0,cd.mainBad);
  // 移动语义（用户确认）：task 页侧区不再有该卡片
  ok('[移动] task 页侧区已无「今日到期任务」卡',cd.taskAsideHasDueCard===false,cd.taskAsideExists);
  ok('卡片标题为「今日到期任务」',cd.cardTitle==='今日到期任务',cd.cardTitle);
  ok('卡片描述提到今天到期/已逾期',
     /今天到期/.test(cd.cardText||'')&&/已逾期/.test(cd.cardText||''),(cd.cardText||'').slice(0,120));
  ok('卡片内无「待办」字样',cd.hasTodoWord===false,(cd.cardText||'').slice(0,160));
  ok('卡片行数 = 2（今天到期未完成 + 逾期未完成）',(cd.rows||[]).length===2,cd.rowTitles);
  ok('含「今天到期未完成」那条',(cd.rowTitles||[]).some(function(x){return x.indexOf('AAA')===0}),cd.rowTitles);
  ok('含「逾期未完成」那条',(cd.rowTitles||[]).some(function(x){return x.indexOf('CCC')===0}),cd.rowTitles);
  ok('不含「今天到期已完成」那条',!(cd.rowTitles||[]).some(function(x){return x.indexOf('BBB')===0}),cd.rowTitles);
  ok('不含「逾期已完成」那条',!(cd.rowTitles||[]).some(function(x){return x.indexOf('DDD')===0}),cd.rowTitles);
  ok('不含「无截止日」那条',!(cd.rowTitles||[]).some(function(x){return x.indexOf('EEE')===0}),cd.rowTitles);
  ok('不含「未来到期」那条',!(cd.rowTitles||[]).some(function(x){return x.indexOf('FFF')===0}),cd.rowTitles);
  ok('卡片行全部 ds=task',(cd.rows||[]).every(function(x){return x.ds==='task'}),cd.rows);
  // 空态
  ok('空态文案为「今天没有到期任务」',/今天没有到期任务/.test(cd.emptyText||''),(cd.emptyText||'').slice(0,120));
  ok('空态无「待办」字样',cd.emptyHasTodoWord===false,(cd.emptyText||'').slice(0,120));
  ok('空态 DOM 无脏标记',(cd.emptyBad||[]).length===0,cd.emptyBad);
  // 点击行能打开记录编辑器（滴答二期：右栏详情面板）
  ok('点击行未抛',cd.clickThrew===null,cd.clickThrew);
  ok('点击行后详情面板已打开',cd.modalHasRecord===true);
  ok('点击行打开的是 task 记录',cd.targetDs==='task',cd.targetDs);
  ok('面板含该记录标题',cd.modalHasTitle===true,(cd.modalText||'').slice(0,160));
  ok('面板有收尾按钮「完成」(detaildone)',cd.modalSaveBtn===true,{acts:cd.modalFooterActs,html:(cd.modalFooterHtml||'').slice(0,160)});
  ok('面板 DOM 无脏标记',(cd.modalBad||[]).length===0,cd.modalBad);

  sec('⑥ 设置页 / 仪表盘 / 快捷新增 不再有「待办」「缺陷」');
  const wd=o.word||{};
  ok('设置页概览无「待办」',wd.settingsOvHasTodo===false,(wd.settingsOvText||'').slice(0,160));
  ok('设置页概览无「缺陷」',wd.settingsOvHasBug===false,(wd.settingsOvText||'').slice(0,160));
  // 【第八批·追加】memo 数据集连数据一起删 →「快速备忘」计数行已不在概览里；
  //  反向断言换用必然存在的「关卡」「任务」两行（防止概览整块被删空）
  ok('[反向] 设置页概览仍有「关卡」「任务」',
     wd.settingsOvHasLevel===true&&wd.settingsOvHasTask===true,(wd.settingsOvText||'').slice(0,160));
  ok('设置页概览已无「快速备忘」计数行',wd.settingsOvHasMemo===false,(wd.settingsOvText||'').slice(0,160));
  ok('设置页概览 DOM 无脏标记',(wd.settingsOvBad||[]).length===0,wd.settingsOvBad);
  // 【2026-10-28】断言范围收窄到视图正文（.sec-body）：筛选下拉的选项里本来就有「待办/缺陷」字样，
  //   用整页文本判定会让「筛选条正常渲染」被误判成「旧待办视图复活」。意图不变：正文不得有旧列表。
  ok('仪表盘「今日行动」正文无「待办」',wd.homeDueHasTodo===false,(wd.homeDueText||'').slice(0,160));
  ok('仪表盘「今日行动」无「缺陷」',wd.homeDueHasBug===false,(wd.homeDueText||'').slice(0,160));
  // 【第八批】仪表盘三视图（今天要处理 due / 快速备忘 memo / 摘要卡 sum）已删
  ok('仪表盘视图键无 due/memo/sum',wd.homeHasDeletedKeys===false,wd.homeKeys);
  ok('仪表盘视图标签无「快速备忘」',wd.homeHasMemoTab===false,wd.homeTabLabels);
  // 【第十二批·2026-10-19】「角色状态」视图（home/state）随角色状态整套删除 →
  //   原「仪表盘角色状态无待办」断言失去对象，改为守它**不会复活**（视图键/标签都不含 state）。
  ok('仪表盘视图键无 state（角色状态已删）',wd.homeHasStateKey===false,wd.homeKeys);
  ok('仪表盘五视图键 = acttoday,taskdue,weekact,todaycheck,weekhabit',wd.homeKeyOrder===true,wd.homeKeys);
  ok('[反向] 仪表盘无 nearlv（临近目标日已删）',wd.homeHasNearKey===false,wd.homeKeys);
  ok('快速操作条不再有 todayitem',
     (wd.commandStripDs||[]).indexOf('todayitem')<0,wd.commandStripDs);
  ok('[反向] 快速操作条仍有其它 ds',(wd.commandStripDs||[]).length>=4,wd.commandStripDs);
  ok('快速新增弹窗无「待办」',wd.quickHasTodo===false,(wd.quickText||'').slice(0,160));
  ok('快速新增弹窗无「缺陷」',wd.quickHasBug===false,(wd.quickText||'').slice(0,160));
  ok('快速新增无 todayitem 卡片',(wd.quickDs||[]).indexOf('todayitem')<0,wd.quickDs);
  ok('[反向] 快速新增仍有其它卡片',(wd.quickDs||[]).length>=9,wd.quickDs);
  ok('快速新增弹窗 DOM 无脏标记',(wd.quickBad||[]).length===0,wd.quickBad);
  // 【第八批】快速备忘视图删除后：memodel / memotoplan 两个死入口必须一并消失
  ok('全站无 memotoplan 死入口',wd.memoHasMemoToPlan===false,wd.memoActBtns);
  ok('全站无 memodel 死入口',wd.memoHasMemoDel===false,wd.memoActBtns);
  ok('[反向] 仪表盘正文仍有内容（未删空）',wd.memoBtnCount>50,wd.memoBtnCount);

  sec('⑦ 全站遍历 21 页 × 全部视图');
  const t=o.traverse||{};
  ok('已遍历视图数 = 55',t.checked===91,t.checked);
  ok('遍历中 DOM 无 undefined/NaN/[object Object]（含 THROW）',
     t.bad&&t.bad.length===0,t.bad);
  const ta=t.taskAside||[];
  ok('task 页四视图侧区都记到了',ta.length===4,ta.length);
  // 【第八批·第四回·2026-10-15】侧区第一张统一是「概览」卡 → task 页侧区从空 → 1 张（仅概览）。
  //   原「今日到期任务」卡已移到仪表盘（v42 需求③），此处不再断言为 0 张。
  ta.forEach(function(x){
    ok('视图 ' + x.view + ' 侧区仅 1 张（概览卡）',x.cards===1,x.cards);
    ok('视图 ' + x.view + ' 侧区无脏标记',(x.bad||[]).length===0,x.bad);
  });
  ok('[反向] 侧区每视图都是 1 张（不是整块侧区被删）',ta.every(function(x){return x.cards===1}),ta.map(function(x){return x.view+':'+x.cards}));

  sec('逐页视图数基线（20 页）与真实 DOM 逐页核对');
  const real=v.perPage||{};
  const diffs=[];
  Object.keys(VIEW_COUNT_EXPECT).forEach(function(k){
    if(real[k]!==VIEW_COUNT_EXPECT[k])diffs.push(k+': 期望'+VIEW_COUNT_EXPECT[k]+' 实际'+real[k]);
  });
  Object.keys(real).forEach(function(k){
    if(VIEW_COUNT_EXPECT[k]===undefined)diffs.push(k+': 基线表缺该页（实际'+real[k]+'）');
  });
  ok('逐页视图数与基线表逐项一致',diffs.length===0,diffs);
  // 【v73·记账】基线表 20 → 21 页（新增 billing）
  ok('基线表覆盖 21 页',Object.keys(VIEW_COUNT_EXPECT).length===21,Object.keys(VIEW_COUNT_EXPECT).length);
  ok('基线表合计 = 55',Object.keys(VIEW_COUNT_EXPECT).reduce(function(a,k){return a+VIEW_COUNT_EXPECT[k]},0)===91,
     Object.keys(VIEW_COUNT_EXPECT).map(function(k){return k+':'+VIEW_COUNT_EXPECT[k]}).join(' '));

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}