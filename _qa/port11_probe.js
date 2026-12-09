// _qa/port11_probe.js —— 第八批（2026-10-15）功能探针
// 覆盖：① 仪表盘三删三加 ② 今日到期任务（口径 + 日期标红）③ 临近目标日（口径 + 日期标红）
//       ④ 今日行动（行动页 ↔ 仪表盘同口径）⑤ 打卡视图「今日待打卡」勾选即打卡
//       ⑥ 校准区五视图（分数据集分布）⑦ 身体数据整套删除 ⑧ 结局看板
// 口径：真实点击 + 真实渲染断言；探针数据用完即清、现场还原。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  // 【v71】设置页 3 视图 → 1 视图：旧键 pref/data/over 映射到页内左导航格 ui.setTab
  function goto(pg,tab){var api=A();if(pg==='settings'){api.ui.setTab=({pref:'def',data:'data',over:'over'})[tab]||'account';tab='set'}api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}
  function today(){var d=new Date(),p=function(n){return n<10?'0'+n:''+n};return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}
  function addDays(s,n){var d=new Date(s+'T00:00:00');d.setDate(d.getDate()+n);var p=function(x){return x<10?'0'+x:''+x};return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}

  // ===== ① 仪表盘：三删（今要处理/快速备忘/摘要卡）+ 三加（今日行动/今日到期任务/临近目标日）=====
  function homeChecks(){
    var api=A(),R={};
    var home=null;
    api.PAGES.forEach(function(p){if(p.id==='home')home=p});
    R.keys=home?home.views.map(function(v){return v.key}):[];
    R.labels=home?home.views.map(function(v){return v.label}):[];
    R.types=home?home.views.map(function(v){return v.type}):[];
    // 【2026-10-21 5 视图】前三（acttoday/taskdue/weekact）带 ds，后两（todaycheck/weekhabit）不挂 ds
    R.hasDs=!!(home&&home.views[0].ds&&home.views[1].ds&&home.views[2].ds);
    R.noDsTail=!!(home&&!home.views[3].ds&&!home.views[4].ds);
    // 三个被删的键/文案都不复现
    R.noDeletedKeys=['due','memo','sum'].every(function(k){return R.keys.indexOf(k)<0});
    goto('home','acttoday');
    R.tabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.noMemoTab=(R.tabLabels||[]).indexOf('快速备忘')<0;
    R.noDueTab=(R.tabLabels||[]).indexOf('今天要处理')<0;
    R.homeBad=badTokens($('#ntPage'));
    // 侧区「需要关注」卡已删（仪表盘侧区应为空）
    R.asideText=tx($('#ntPage .page-aside'));
    R.asideCards=$$('#ntPage .page-aside .sec-card').length;
    R.asideFirstTitle=(function(){var e=$('#ntPage .page-aside .sec-card h3');return e?tx(e):null})();
    // 快速操作条不再有「记录备忘」
    R.commandOps=$$('#ntPage .dashboard-command-strip button').map(tx);
    R.noMemoOp=(R.commandOps||[]).filter(function(x){return x.indexOf('备忘')>=0}).length===0;
    return R;
  }

  // ===== ② 今日到期任务：口径（今天到期/已逾期 且 未完成）+ 日期标红 + 行可开面板 =====
  function dueTaskChecks(){
    var api=A(),R={};
    var tasks=api.dsList('task');
    var snap=tasks.slice();
    var t=today();
    function mk(due,status,title){return {id:api.uid(),title:title,priority:'P1',due:due,status:status,levelId:'',note:''}}
    api.data.dev.tasks=[
      mk(t,'进行中','AAA 今天到期未完成'),
      mk(t,'已完成','BBB 今天到期已完成'),
      mk(addDays(t,-3),'待开始','CCC 逾期未完成'),
      mk(addDays(t,-1),'已完成','DDD 逾期已完成'),
      mk('','待开始','EEE 无截止日'),
      mk(addDays(t,5),'待开始','FFF 未来到期')
    ];
    goto('home','taskdue');
    R.rows=$$('#ntPage .page-primary .sec-card .nt-li').map(function(e){
      return {ds:e.getAttribute('data-ds'),text:tx(e)}});
    R.titles=R.rows.map(function(x){return x.text});
    R.hasA=(R.titles||[]).filter(function(x){return x.indexOf('AAA')===0}).length===1;
    R.hasC=(R.titles||[]).filter(function(x){return x.indexOf('CCC')===0}).length===1;
    R.noB=!(R.titles||[]).some(function(x){return x.indexOf('BBB')===0});
    R.noD=!(R.titles||[]).some(function(x){return x.indexOf('DDD')===0});
    R.noE=!(R.titles||[]).some(function(x){return x.indexOf('EEE')===0});
    R.noF=!(R.titles||[]).some(function(x){return x.indexOf('FFF')===0});
    R.allTask=(R.rows||[]).length>0&&(R.rows||[]).every(function(x){return x.ds==='task'});
    // 日期标红：正文里必须有内联红色日期
    R.redSpans=$$('#ntPage .page-primary .sec-card .nt-li span').filter(function(e){
      return (e.getAttribute('style')||'').indexOf('var(--red)')>=0&&/\d{4}-\d{2}-\d{2}/.test(e.textContent||'')}).length;
    R.countText=(function(){
      var m=tx($('#ntPage .page-primary')).match(/今日到期任务 · (\d+)/);
      return m?Number(m[1]):null})();
    R.bad=badTokens($('#ntPage'));
    // 空态
    api.data.dev.tasks=[];api.refreshAll();
    R.emptyText=tx($('#ntPage .page-primary'));
    R.emptyHasWord=R.emptyText.indexOf('今天没有到期任务')>=0;
    // 点击行 → 打开详情面板（宽屏回落 #detailPanel）
    api.data.dev.tasks=[mk(t,'进行中','ZZZ 待点开的任务')];api.refreshAll();
    var row=$$('#ntPage .page-primary .sec-card .nt-li')[0];
    try{row.click()}catch(e){R.clickThrew=e.message}
    R.panelOpened=!!$('#detailPanel .dp-body');
    R.panelText=tx($('#detailPanel')).slice(0,200);
    R.panelHasTitle=R.panelText.indexOf('待点开')>=0;
    api.closeModal();
    // 还原
    api.data.dev.tasks=snap;api.refreshAll();
    return R;
  }

  // ===== ③ 临近目标日已删除（2026-10-21）：视图 / 标签 / 侧区卡都不得复活 =====
  function nearRemovedChecks(){
    var api=A(),R={};
    var home=null;api.PAGES.forEach(function(p){if(p.id==='home')home=p});
    R.homeKeys=home?home.views.map(function(v){return v.key}):[];
    R.noNearKey=(R.homeKeys||[]).indexOf('nearlv')<0;
    R.noNearType=home?home.views.every(function(v){return v.type!=='nearLevel'}):false;
    goto('home','acttoday');
    R.tabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.noNearTab=(R.tabLabels||[]).indexOf('临近目标日')<0;
    // 侧区仍是「概览」1 张（原「临近目标日」侧卡不得复活）
    api.setPage('level');api.refreshAll();
    R.levelAsideCards=$$('#ntPage .page-aside .sec-card').length;
    R.bad=badTokens($('#ntPage'));
    // 全站任何页面都不得再有 nearlv 键 / 「临近目标日」标签
    var hits=[];
    api.PAGES.forEach(function(p){p.views.forEach(function(v){
      if(v.label==='临近目标日'||v.key==='nearlv')hits.push(p.id+'/'+v.key)})});
    R.noNearAnywhere=hits.length===0;
    R.hits=hits;
    return R;
  }

  // ===== ④ 今日行动：行动页与仪表盘同口径（已完成/暂停/父任务已完成 都不出现）=====
  function actTodayChecks(){
    var api=A(),R={};
    var acts=api.dsList('action');
    var snap=acts.slice();
    var tk={id:api.uid(),title:'ZZZ 父任务已完成',status:'已完成',priority:'P1',due:'',levelId:'',note:''};
    api.data.dev.tasks.push(tk);
    var mk=function(name,status,taskId){return {id:api.uid(),name:name,status:status,taskId:taskId||'',startDate:today(),dueDate:'',qualityId:'',priority:'P1',kind:'',completedAt:'',note:''}};
    api.data.dev.actions=[
      mk('AAA 待办行动','待办',''),
      mk('BBB 推进中行动','推进中',''),
      mk('CCC 暂停行动','暂停',''),
      mk('DDD 已完成行动','已完成',''),
      mk('EEE 放弃行动','放弃',''),
      mk('FFF 父任务已完成下的行动','待办',tk.id)
    ];
    // 【v86】行动页 acttoday 已删（v85 并入标准表格）→ 唯一幸存处是仪表盘
    goto('home','acttoday');
    var t1=$$('#ntPage .page-primary .nt-li').map(tx);
    R.pageHasA=t1.filter(function(x){return x.indexOf('AAA')===0}).length===1;
    R.pageHasB=t1.filter(function(x){return x.indexOf('BBB')===0}).length===1;
    R.pageNoC=!t1.some(function(x){return x.indexOf('CCC')===0});
    R.pageNoD=!t1.some(function(x){return x.indexOf('DDD')===0});
    R.pageNoE=!t1.some(function(x){return x.indexOf('EEE')===0});
    R.pageHasF=t1.filter(function(x){return x.indexOf('FFF')===0}).length===1;
    R.pageCount=(function(){var m=tx($('#ntPage .page-primary')).match(/今日行动 · (\d+)/);return m?Number(m[1]):null})();
    R.pageHasCheckbox=$$('#ntPage input[data-chk="action"]').length>0;
    R.pageBad=badTokens($('#ntPage'));
    // 仪表盘那份：同口径
    goto('home','acttoday');
    var t2=$$('#ntPage .page-primary .nt-li').map(tx);
    R.homeHasA=t2.filter(function(x){return x.indexOf('AAA')===0}).length===1;
    R.homeNoC=!t2.some(function(x){return x.indexOf('CCC')===0});
    R.homeNoD=!t2.some(function(x){return x.indexOf('DDD')===0});
    R.homeCount=(function(){var m=tx($('#ntPage .page-primary')).match(/今日行动 · (\d+)/);return m?Number(m[1]):null})();
    R.sameCount=R.pageCount===R.homeCount&&R.pageCount===3;
    R.homeBad=badTokens($('#ntPage'));
    // 勾选 → 变已完成并消失
    // 【v86】行动页 acttoday 已删（v85 并入标准表格）→ 唯一幸存处是仪表盘
    goto('home','acttoday');
    var cb=$$('#ntPage input[data-chk="action"]')[0];
    if(cb){cb.click();}
    R.afterCheckGone=!tx($('#ntPage .page-primary')).match(/AAA 待办行动/)&&
                     $$('#ntPage .page-primary .nt-li').map(tx).filter(function(x){return x.indexOf('AAA')===0}).length===0;
    // 还原
    api.data.dev.tasks=api.data.dev.tasks.filter(function(x){return x.id!==tk.id});
    api.data.dev.actions=snap;api.refreshAll();
    return R;
  }

  // ===== ⑤ 打卡视图顶部「今日待打卡」：勾选即建当天打卡记录 =====
  function checkinChecks(){
    var api=A(),R={};
    var logs=api.dsList('habitlog').length;
    var defs=api.data.habit.defs;
    var hb={id:api.uid(),name:'ZZZ 待打卡习惯',icon:'food',freq:'daily',levelId:'',startDate:today(),target:1,unit:'次',note:''};
    api.data.habit.defs.push(hb);
    // 【v86】勾选框在 home/todaycheck（todayCheckinHTML），不是 act_logs ——
    //   act_logs 的 checkinTodoHTML 是绿/黄/红/灰四档区，没有勾选框。
    goto('home','todaycheck');
    R.hasBlock=tx($('#ntPage .page-primary')).indexOf('今日打卡')>=0;
    // 计数口径：'今日打卡 · 已打 N / 共 M' → 未打卡 = M - N
    R.todoCountBefore=(function(){
      var m=tx($('#ntPage .page-primary')).match(/已打 (\d+) \/ 共 (\d+)/);
      return m?(Number(m[2])-Number(m[1])):null})();
    var box=$$('#ntPage input[data-chk="checkin"]').filter(function(e){return String(e.getAttribute('data-id'))===String(hb.id)})[0];
    R.boxFound=!!box;
    R.beforeLogs=api.dsList('habitlog').length;
    R.notLoggedYet=(api.dsList('habitlog').filter(function(l){return l.habitId===hb.id&&l.date===today()}).length===0);
    if(box)box.click();
    R.afterLogs=api.dsList('habitlog').length;
    R.created=R.afterLogs===R.beforeLogs+1;
    R.logToday=(api.dsList('habitlog').filter(function(l){return l.habitId===hb.id&&l.date===today()}).length===1);
    // 打完卡 → 待打卡区计数 -1（⚠️ 不能用「页面里还有没有这个习惯名」判断：
    // 打卡后该习惯会以「分组头」的形式出现在下方打卡列表里，名字仍在，但不再属于待打卡区）
    R.todoCountAfter=(function(){
      var m=tx($('#ntPage .page-primary')).match(/已打 (\d+) \/ 共 (\d+)/);
      return m?(Number(m[2])-Number(m[1])):null})();
    R.countDecreased=(R.todoCountAfter===R.todoCountBefore-1);
    // 重复打卡有提示（不产生第二条）
    var box2=$$('#ntPage input[data-chk="checkin"]').filter(function(e){return String(e.getAttribute('data-id'))===String(hb.id)})[0];
    R.noSecondBox=!box2;
    R.bad=badTokens($('#ntPage'));
    // 【第八批·追加】侧区那张「今日待打卡」卡已删：侧区应 0 张卡片且不含「待打卡」
    // （视图顶部的勾选区保留 → 断言只锁 .page-aside，不锁整页）
    R.asideCards=$$('#ntPage .page-aside .sec-card').length;
    R.asideText=tx($('#ntPage .page-aside'));
    // 【第八批·第四回】侧区现在有「概览」卡（指标含"今日待打卡 1项"子串），不能再用 "text.indexOf('待打卡')<0" 守门；
    //   改为「侧区里没有「今日待打卡」卡标题」—— 口径更准。
    R.asideHasCheckinTitle=$$('#ntPage .page-aside .sec-card h3').some(function(h){return tx(h).indexOf('今日待打卡')>=0});
    // 还原
    api.data.habit.defs=defs.filter(function(x){return x.id!==hb.id});
    api.data.habit.logs=api.data.habit.logs.filter(function(l){return l.habitId!==hb.id});
    api.refreshAll();
    return R;
  }

  // ===== ⑥ 校准区五视图：按数据集分列 + 分布条 + 条目可点开 =====
  function orphanChecks(){
    var api=A(),R={};
    var lv=api.data.level.items,defs=api.data.habit.defs;
    var snapLv=lv.map(function(x){return {id:x.id,name:x.name,endingId:x.endingId,status:x.status,levelId:x.levelId}});
    // 造 4 类断点：关卡未挂结局 / 习惯未挂关卡 / 行动未挂任务 / 打卡未挂习惯
    var l1={id:api.uid(),name:'ZZZ 未挂结局关卡',status:'doing',targetDate:'',endingId:'',qualityId:'',priority:'P1',kind:'',startDate:today(),achievedAt:'',note:''};
    api.data.level.items.push(l1);
    var h1={id:api.uid(),name:'ZZZ 未挂关卡习惯',icon:'food',freq:'daily',levelId:'',startDate:today(),target:1,unit:'次',note:''};
    api.data.habit.defs.push(h1);
    var a1={id:api.uid(),name:'ZZZ 未挂任务行动',status:'待办',taskId:'',startDate:today(),dueDate:'',qualityId:'',priority:'P1',kind:'',completedAt:'',note:''};
    api.data.dev.actions.push(a1);
    var g1={id:api.uid(),habitId:'',date:today(),value:'',note:''};
    api.data.habit.logs.push(g1);

    var keys=['olv','otk','ohb','oac','olg'];
    R.perView={};
    keys.forEach(function(k){
      goto('review',k);
      var body=$('#ntPage .page-primary');
      R.perView[k]={
        text:tx(body).slice(0,160),
        hasLevel:tx(body).indexOf('ZZZ 未挂结局关卡')>=0,
        hasHabit:tx(body).indexOf('ZZZ 未挂关卡习惯')>=0,
        hasAction:tx(body).indexOf('ZZZ 未挂任务行动')>=0,
        distBar:$$('#ntPage .page-primary .nt-bar').length,
        rows:$$('#ntPage .page-primary .nt-li').length,
        bad:badTokens(body)
      };
    });
    // 归属断言：每个视图只显示自己那一类
    R.lvOnlyLevel=R.perView.olv.hasLevel&&!R.perView.olv.hasHabit&&!R.perView.olv.hasAction;
    R.hbOnlyHabit=R.perView.ohb.hasHabit&&!R.perView.ohb.hasLevel&&!R.perView.ohb.hasAction;
    R.acOnlyAction=R.perView.oac.hasAction&&!R.perView.oac.hasLevel&&!R.perView.oac.hasHabit;
    // 打卡视图：未挂习惯的打卡（无标题，靠条数体现）
    R.lgHasRows=R.perView.olg.rows>0;
    // 分布条已渲染
    R.hasDistBar=keys.every(function(k){return R.perView[k].distBar>0||R.perView[k].rows===0});
    // 点条目 → 打开对应记录
    goto('review','olv');
    var row=$$('#ntPage .page-primary .nt-li').filter(function(e){return tx(e).indexOf('ZZZ 未挂结局关卡')>=0})[0];
    try{if(row)row.click()}catch(e){R.clickThrew=e.message}
    R.panelOpened=!!$('#detailPanel .dp-body');
    R.panelHasTitle=tx($('#detailPanel')).indexOf('未挂结局关卡')>=0;
    api.closeModal();
    // 侧区「优先补挂」卡已删
    R.asideCards=$$('#ntPage .page-aside .sec-card').length;
    R.asideHasOrphanTop=tx($('#ntPage .page-aside')).indexOf('优先补挂')>=0;
    // 还原
    api.data.level.items=api.data.level.items.filter(function(x){return x.id!==l1.id});
    api.data.habit.defs=api.data.habit.defs.filter(function(x){return x.id!==h1.id});
    api.data.dev.actions=api.data.dev.actions.filter(function(x){return x.id!==a1.id});
    api.data.habit.logs=api.data.habit.logs.filter(function(x){return x.id!==g1.id});
    api.refreshAll();
    return R;
  }

  // ===== ⑦ 身体数据（fitbody）整套删除 =====
  function bodyGoneChecks(){
    var api=A(),R={};
    goto('quality','qua_tbl');
    R.viewCount=(function(){var n=0;api.PAGES.forEach(function(p){if(p.id==='quality')n=p.views.length});return n})();
    R.tabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.noBodyTab=(R.tabLabels||[]).indexOf('身体数据')<0;
    R.pageText=tx($('#ntPage')).slice(0,200);
    R.noBodyWord=tx($('#ntPage')).indexOf('身体')<0;
    // 侧区「身体趋势」分支已删 → 关卡未挂属性卡仍在
    // 【第八批·第四回】侧区现在有「概览」卡（指标含"未挂属性关卡 0 个"子串），
    //   不能再用 text.indexOf('未挂')>=0 守门（"未挂" 子串会出现），改为卡标题里不含「未挂」。
    R.asideText=tx($('#ntPage .page-aside'));
    R.asideHasQualityCard=$$('#ntPage .page-aside .sec-card h3').some(function(h){return tx(h).indexOf('未挂')>=0});
    // 数据层：normalize 丢弃 fitness 组
    R.normDropsFitness=(function(){
      var n=window.__api.normalize?window.__api.normalize({fitness:{body:[{id:'x'}]},level:{items:[]}}):null;
      return !!n&&n.fitness===undefined;})();
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑧ 角色结局看板：按状态分列 + 卡片进度 + 点开面板 =====
  function endingBoardChecks(){
    var api=A(),R={};
    var en=api.data.ending.items;
    var snap=en.map(function(e){return {id:e.id,name:e.name,status:e.status,year:e.year,levelIds:e.levelIds||[]}});
    var mk=function(name,status,year){return {id:api.uid(),name:name,vision:'',year:year,status:status,priority:'P1',levelIds:[],achievementIds:[],qualityReqs:[],achievedAt:'',monthlyIds:[],note:''}};
    api.data.ending.items=[
      mk('EEE 展望结局','展望',2030),
      mk('FFF 进行中结局','进行中',2029),
      mk('GGG 已达成结局','已达成',2028)
    ];
    goto('ending','end_brd');
    R.colHeads=$$('#ntPage .nt-col-h').map(tx);
    R.colCount=$$('#ntPage .nt-col').length;
    R.cardCount=$$('#ntPage .nt-card').length;
    R.cards=$$('#ntPage .nt-card').map(tx);
    // 三张卡分列在三个状态列里
    // ⚠️ 本探针的 $$ 是单参（document 级查询）→ 列内卡片必须用 c.querySelectorAll
    // 3 条结局分属 3 个状态 → 恰 3 列各 1 张卡，第 4 列（已搁置）为空
    R.eachColHasOne=(function(){
      var cols=$$('#ntPage .nt-col');
      var full=cols.filter(function(c){return c.querySelectorAll('.nt-card').length===1});
      return cols.length===4&&full.length===3;})();
    R.cardHasProgress=(R.cards||[]).every(function(x){return /%|未关联关卡/.test(x)});
    R.cardHasYear=(R.cards||[]).some(function(x){return /2030|2029|2028/.test(x)});
    // 不加 advance（结局不是流水线推进链）
    R.noAdvBtn=$$('#ntPage [data-act="adv"]').length===0;
    R.bad=badTokens($('#ntPage'));
    // 点卡片 → 打开结局面板
    var card=$$('#ntPage .nt-card')[0];
    try{if(card)card.click()}catch(e){R.clickThrew=e.message}
    R.panelOpened=!!$('#detailPanel .dp-body');
    R.panelHasTitle=tx($('#detailPanel')).indexOf('结局')>=0;
    api.closeModal();
    // 还原
    api.data.ending.items=snap;
    api.refreshAll();
    return R;
  }

  // ===== ⑩ 打卡日历（月历网格 + 点选看当天）=====
  function calChecks(){
    var api=A(),R={};
    goto('action','act_cal');
    R.gridExists=!!$('#ntPage .nt-calgrid');
    R.wdCount=$$('#ntPage .nt-calwd').length;
    R.headText=tx($('#ntPage .nt-calhead'));
    R.hasTodayBtn=!!$('#ntPage [data-act="caltoday"]');
    R.moveBtns=$$('#ntPage [data-act="calmove"]').length;
    var t=today(),hb=api.data.habit.defs[0],tk=api.data.dev.tasks[0];
    var snapLogs=api.data.habit.logs.slice(),snapActs=api.data.dev.actions.slice();
    var mk=function(id,d){return {id:id,habitId:hb?hb.id:'',date:d,value:'',note:''}};
    api.data.habit.logs.push(mk('c1',t),mk('c1b',t),mk('c2',addDays(t,-1)));
    // 【第九批·第一回·2026-10-16】合并日历：行动按 dueDate（DATE_F.action）落格 ——
    //   今天 1 条（推进中）+ 昨天 1 条（待办）+ 前日 1 条（已完成，带完成日期）
    var mkA=function(id,d,st,ca){return {id:id,name:'ZZ'+id,taskId:tk?tk.id:'',status:st,dueDate:d,completedAt:ca||'',note:''}};
    api.data.dev.actions.push(mkA('ac1',t,'推进中'),mkA('ac2',addDays(t,-1),'待办'),mkA('ac3',addDays(t,-2),'已完成',addDays(t,-2)));
    api.refreshAll();
    // ⚠️ 期望值一律**从现场数据派生**（种子本来就带打卡/行动，写死会被顶翻）；合并口径 = 打卡 + 行动
    var ym=t.slice(0,7),byDay={},expToday=0,actByDay={},expTodayAct=0;
    api.data.habit.logs.forEach(function(l){
      if((l.date||'').slice(0,7)===ym)byDay[l.date]=(byDay[l.date]||0)+1;
      if(l.date===t)expToday++;
    });
    api.data.dev.actions.forEach(function(a){
      if((a.dueDate||'').slice(0,7)===ym)actByDay[a.dueDate]=(actByDay[a.dueDate]||0)+1;
      if(a.dueDate===t)expTodayAct++;
    });
    R.expectToday=expToday;                 // 当天打卡数（打卡组）
    R.expectActToday=expTodayAct;           // 当天行动数（行动组）
    R.expectTodayAll=expToday+expTodayAct;  // 当天合并总数（格子「N 条」）
    var daySet={};Object.keys(byDay).forEach(function(k){daySet[k]=1});Object.keys(actByDay).forEach(function(k){daySet[k]=1});
    R.expectOnCells=Object.keys(daySet).length;
    // 找一个本月「无打卡且无行动」的日子，用来反证没记录的日子不点亮
    R.emptyDay=(function(){
      var i;for(i=1;i<=28;i++){var d=ym+'-'+(i<10?'0'+i:''+i);if(!byDay[d]&&!actByDay[d])return d}
      return null;})();
    function cellOf(d){return $$('#ntPage .nt-calcell').filter(function(e){return e.getAttribute('data-day')===d})[0]}
    var c=cellOf(t);
    R.todayOnClass=!!c&&c.className.indexOf(' on')>=0&&c.className.indexOf('today')>=0;
    R.todayCellText=c?tx(c):null;
    R.onCells=$$('#ntPage .nt-calcell.on').length;
    var ec=R.emptyDay?cellOf(R.emptyDay):null;
    R.emptyDayNoOn=!!ec&&ec.className.indexOf(' on')<0;
    if(c)c.click();
    c=cellOf(t);
    R.selClass=!!c&&c.className.indexOf('sel')>=0;
    R.detailText=tx($('#ntPage .page-primary'));
    // 明细按源分组：「的打卡 · N」+「的到期行动 · M」（行动名词与任务日历的「到期任务」平行）
    R.detailCount=(function(){var m=R.detailText.match(/的打卡 · ([0-9]+)/);return m?Number(m[1]):null})();
    R.detailActCount=(function(){var m=R.detailText.match(/的到期行动 · ([0-9]+)/);return m?Number(m[1]):null})();
    R.detailActRows=$$('#ntPage .page-primary .nt-li[data-ds="action"]').length;
    R.detailHasHabit=R.detailText.indexOf((hb&&hb.name)||'@@')>=0;
    R.detailHasActName=R.detailText.indexOf('ZZac1')>=0;
    // 前日：行动组同样渲染；已完成行动含「完成 MM-DD」说明文字
    var d2=addDays(t,-2);
    R.day2Skipped=(d2.slice(0,7)!==ym);
    if(!R.day2Skipped){
      var c2=cellOf(d2);
      if(c2)c2.click();
      var dt2=tx($('#ntPage .page-primary'));
      R.day2HasAct=dt2.indexOf('的到期行动')>=0;
      R.day2Completed=dt2.indexOf('完成 '+d2.slice(5))>=0;
    }
    var before=tx($('#ntPage .nt-caltitle'));
    var mv=$$('#ntPage [data-act="calmove"]')[0];
    if(mv)mv.click();
    R.titleChanged=tx($('#ntPage .nt-caltitle'))!==before;
    var tb=$('#ntPage [data-act="caltoday"]');
    if(tb)tb.click();
    R.backToToday=tx($('#ntPage .nt-caltitle'))===before;
    R.bad=badTokens($('#ntPage .page-primary'));
    api.data.habit.logs=snapLogs;api.data.dev.actions=snapActs;api.refreshAll();
    return R;
  }

  // ===== ⑨ memo（快速备忘）数据集整套删除 =====
  function memoGoneChecks(){
    var api=A(),R={};
    // ① 运行期：data 上不再派生 memo 顶层键（STRUCT.lists 已空 + normalize 白名单）
    R.memoUndefined=typeof api.data.memo==='undefined';
    R.topLevelKeys=Object.keys(api.data);
    // ② 数据概览表不再列「快速备忘」计数行
    goto('settings','over');
    R.overText=tx($('#ntPage .page-primary'));
    R.overNoMemoRow=R.overText.indexOf('快速备忘')<0;
    R.overBad=badTokens($('#ntPage .page-primary'));
    // ③ 旧数据文件里的 memo 顶层键：经 normalize 后被丢弃（不静默留存）
    R.normDropsMemo=(function(){
      var n=api.normalize({memo:[{id:'mm1',text:'旧备忘'}]});
      return typeof n.memo==='undefined';
    })();
    return R;
  }

  // ===== ⑩ 第八批·第三回：仪表盘「各模块摘要」瓷砖整套删除 =====
  function summaryGoneChecks(){
    var api=A(),R={};
    goto('home','acttoday');
    R.tileCount=$$('#ntPage .summary-tile').length;
    R.text=tx($('#ntPage'));
    R.noDescText=R.text.indexOf('个页面的入口与当前状态')<0;
    R.noSummaryTitle=R.text.indexOf('各模块摘要')<0;
    // 反向：仪表盘本身还在（四视图标签 + 快速操作条 + 概览条）
    R.vtabCount=$$('#ntPage .nt-vtab').length;
    R.stripBtns=$$('#ntPage .dashboard-command-strip button').length;
    R.hasOverview=$$('#ntPage .overview-strip .ov-item').length>0;
    // 反向：侧栏导航仍是页面入口（瓷砖删了不等于入口没了）
    R.navCount=$$('.nav-link').length;
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑪ 校准区：全链总览移到右侧侧区，五个模块视图留在左侧 =====
  function reviewAsideChecks(){
    var api=A(),R={};
    var rev=null;api.PAGES.forEach(function(p){if(p.id==='review')rev=p});
    R.keys=rev?rev.views.map(function(v){return v.key}):[];
    R.labels=rev?rev.views.map(function(v){return v.label}):[];
    R.noOverView=(R.keys||[]).indexOf('over')<0;
    R.fiveSets=['olv','otk','ohb','oac','olg'].every(function(k){return (R.keys||[]).indexOf(k)>=0});
    goto('review','olv');
    R.asideExists=!!$('#ntPage .page-aside');
    R.asideCards=$$('#ntPage .page-aside .sec-card').length;
    R.asideTitle=(function(){var e=$('#ntPage .page-aside .sec-card h3');return e?tx(e):null})();
    // 【第八批·第四回】侧区第 2 张卡 = 全链总览（第 1 张是新加的「概览」）
    R.asideTitle2=(function(){var hs=$$('#ntPage .page-aside .sec-card h3');return hs.length>=2?tx(hs[1]):null})();
    var aside=$('#ntPage .page-aside');
    R.asideText=tx(aside);
    // 全链总览三要素：统计四卡 + 关联总览表 + 表里能点到关卡
    R.asideHasCards=$$('#ntPage .page-aside .mcard').length;
    R.asideHasTable=$$('#ntPage .page-aside .nt-tbl').length;
    R.asideRowCount=$$('#ntPage .page-aside .nt-tbl tbody tr').length;
    R.asideLevelRows=$$('#ntPage .page-aside .nt-tbl tbody tr[data-ds="level"]').length;
    // 五个模块视图换一遍，侧区都必须常驻（不是只在某个视图下出现）
    R.asidePerView={};
    R.keys.forEach(function(k){
      goto('review',k);
      R.asidePerView[k]=$$('#ntPage .page-aside .sec-card').length;
    });
    // 加宽栅格
    goto('review','olv');
    R.gridWide=!!$('#ntPage .page-grid.wide');
    // 主区是模块视图（不是全链总览）
    R.primaryTitle=(function(){var e=$('#ntPage .page-primary .sec-card h3');return e?tx(e):null})();
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑫ 任务 / 关卡日历（日历泛化后新增的两个视图）=====
  function dsCalChecks(){
    var api=A(),R={},t=today(),ym=t.slice(0,7);
    // —— 任务日历（due）——
    goto('task','tsk_cal');
    R.taskGrid=!!$('#ntPage .nt-calgrid');
    R.taskWd=$$('#ntPage .nt-calwd').length;
    R.taskHead=tx($('#ntPage .nt-calhead'));
    R.taskNoun=R.taskHead.indexOf('到期任务')>=0&&R.taskHead.indexOf('项')>=0;
    var tkSnap=api.data.dev.tasks.slice();
    var lv0=api.data.level.items[0];
    var td=t.slice(0,8)+(t.slice(8)==='01'?'02':'01');   // 本月第一天（避开「今天」的其它种子数据）
    // ⚠️ TITLE.task='title'（不是 name）—— 建错字段会渲染成「未命名」，断言直接假红
    api.data.dev.tasks.push({id:'tkcal1',title:'ZZZ 日历任务A',due:td,status:'待开始',priority:'P1',levelId:lv0?lv0.id:'',note:''});
    api.data.dev.tasks.push({id:'tkcal2',title:'ZZZ 日历任务B',due:td,status:'待开始',priority:'P1',levelId:'',note:''});
    api.refreshAll();
    function cellOf(d){return $$('#ntPage .nt-calcell').filter(function(e){return e.getAttribute('data-day')===d})[0]}
    var byDay={};
    api.data.dev.tasks.forEach(function(x){if((x.due||'').slice(0,7)===ym)byDay[x.due]=(byDay[x.due]||0)+1});
    R.taskExpectOn=Object.keys(byDay).length;
    R.taskOnCells=$$('#ntPage .nt-calcell.on').length;
    var tc=cellOf(td);
    R.taskCellOn=!!tc&&tc.className.indexOf(' on')>=0;
    R.taskCellText=tc?tx(tc):null;
    if(tc)tc.click();
    R.taskSelClass=(function(){var c2=cellOf(td);return !!c2&&c2.className.indexOf('sel')>=0})();
    R.taskDetailText=tx($('#ntPage .page-primary'));
    R.taskDetailCount=(function(){var m=R.taskDetailText.match(/的到期任务 · ([0-9]+)/);return m?Number(m[1]):null})();
    R.taskDetailRows=$$('#ntPage .page-primary .nt-li[data-ds="task"]').length;
    R.taskDetailHasName=R.taskDetailText.indexOf('ZZZ 日历任务A')>=0;
    R.taskBad=badTokens($('#ntPage .page-primary'));
    api.data.dev.tasks=tkSnap;api.refreshAll();
    // —— 关卡日历（targetDate）——
    goto('level','lvl_cal');
    R.levelGrid=!!$('#ntPage .nt-calgrid');
    R.levelHead=tx($('#ntPage .nt-calhead'));
    R.levelNoun=R.levelHead.indexOf('目标日')>=0&&R.levelHead.indexOf('个')>=0;
    var lvSnap=api.data.level.items.slice();
    api.data.level.items.push({id:'lvcal1',name:'ZZZ 日历关卡',status:'plan',targetDate:td,startDate:t,priority:'P1',kind:'',endingId:'',qualityId:'',achievedAt:'',note:''});
    api.refreshAll();
    var lbyDay={};
    api.data.level.items.forEach(function(x){if((x.targetDate||'').slice(0,7)===ym)lbyDay[x.targetDate]=(lbyDay[x.targetDate]||0)+1});
    R.levelExpectOn=Object.keys(lbyDay).length;
    R.levelOnCells=$$('#ntPage .nt-calcell.on').length;
    var lc=cellOf(td);
    R.levelCellOn=!!lc&&lc.className.indexOf(' on')>=0;
    if(lc)lc.click();
    R.levelDetailText=tx($('#ntPage .page-primary'));
    R.levelDetailCount=(function(){var m=R.levelDetailText.match(/的目标日 · ([0-9]+)/);return m?Number(m[1]):null})();
    R.levelDetailRows=$$('#ntPage .page-primary .nt-li[data-ds="level"]').length;
    R.levelBad=badTokens($('#ntPage .page-primary'));
    api.data.level.items=lvSnap;api.refreshAll();
    // —— 页级过滤对日历同样生效（rowsOf 口径一致）——
    goto('task','tsk_cal');
    var lv1=api.data.level.items[0];
    R.filterApplied=(function(){
      if(!lv1)return null;
      var allN=$$('#ntPage .nt-calcell.on').length;
      api.ui.filter.task={levelId:lv1.id};
      api.refreshAll();
      var fN=$$('#ntPage .nt-calcell.on').length;
      api.ui.filter.task={};api.refreshAll();
      return {all:allN,filtered:fN};
    })();
    return R;
  }

  // ===== ⑬ 角色素质：删侧区「未挂/属性失效关卡」卡 + 新增表格视图 =====
  function qualityChecks(){
    var api=A(),R={};
    var q=null;api.PAGES.forEach(function(p){if(p.id==='quality')q=p});
    R.keys=q?q.views.map(function(v){return v.key}):[];
    R.labels=q?q.views.map(function(v){return v.label}):[];
    R.hasTable=(R.keys||[]).indexOf('list')>=0;
    // 侧区卡已删：两个视图下侧区都必须是空的
    goto('quality','qua_tbl');
    R.asideCardsAttrs=$$('#ntPage .page-aside').length?$$('#ntPage .page-aside .sec-card').length:0;
    R.attrsAsideText=tx($('#ntPage .page-aside'));
    goto('quality','list');
    R.asideCardsList=$$('#ntPage .page-aside').length?$$('#ntPage .page-aside .sec-card').length:0;
    // 表格视图渲染：表头 + 行 + 派生列
    R.tableExists=$$('#ntPage .nt-tbl').length;
    R.headers=$$('#ntPage .nt-tbl thead th').map(tx);
    R.rowCount=$$('#ntPage .nt-tbl tbody tr[data-ds="quality"]').length;
    R.qualCount=api.data.quality.items.length;
    R.headersJoined=(R.headers||[]).join('|');
    // 【素质 v2】派生列 = 档位 / 总分 / 距下一档 / 关联关卡（底分 / 上限 / 达成率已随 base/max 删除）
    R.hasDerivedCols=['档位','总分','距下一档','关联关卡'].every(function(k){return (R.headers||[]).indexOf(k)>=0});
    // 派生值与属性面板同源：取第一条属性比对 qualRank / qualValue
    var q0=api.data.quality.items[0];
    R.firstRowText=(function(){var tr=$$('#ntPage .nt-tbl tbody tr[data-ds="quality"]')[0];return tr?tx(tr):null})();
    R.expectRank=q0?api.qualRank(api.qualValue(q0)):null;
    R.expectTotal=q0?api.qualValue(q0):null;
    R.expectRaw=q0?api.qualRaw(q0.id):null;
    // 行点击可打开记录（表格视图的常规能力没被改坏）
    var tr0=$$('#ntPage .nt-tbl tbody tr[data-ds="quality"]')[0];
    if(tr0)tr0.click();
    R.openedDetail=!!($('#detailPanel')&&tx($('#detailPanel')).length>0);
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑮ 页壳结构（第八批·第四回·续）：防「toolbarHTML 漏闭 nt-tool」结构回归 =====
  //   修复前：page-grid 被 HTML 解析器吞进 .nt-tool（flex 行），视觉上工具栏/概览/主卡挤成一行。
  //   本检查锁定：#ntPage 直属「page-header / nt-vtabs / nt-tool / page-grid」四段式。
  function structChecks(){
    var api=A(),R={};
    function parentOf(sel,root){
      var g=(root||document).querySelector(sel);if(!g||!g.parentElement)return null;
      var pe=g.parentElement;return (pe.id||'')+'|'+(String(pe.className)||'');
    }
    function kidsOf(){return [].map.call(document.getElementById('ntPage').children,function(c){return String(c.className||c.tagName)})}
    goto('level','lvl_cal');
    R.kids=kidsOf();
    R.gridParent=parentOf('#ntPage .page-grid');
    var tool=$('#ntPage .nt-tool');
    R.toolExists=!!tool;
    R.toolH=tool?Math.round(tool.getBoundingClientRect().height):0;
    R.gridInTool=!!(tool&&tool.querySelector('.page-grid'));
    R.toolInsideGrid=!!(function(){var g=$('#ntPage .page-grid');return g&&g.querySelector('.nt-tool')})();
    var g=$('#ntPage .page-grid');
    R.gridW=g?Math.round(g.getBoundingClientRect().width):0;
    R.viewportW=window.innerWidth;
    R.bad=badTokens($('#ntPage'));
    goto('home','acttoday');
    R.homeKids=kidsOf();
    R.homeGridParent=parentOf('#ntPage .page-grid');
    R.homeBad=badTokens($('#ntPage'));
    return R;
  }

  window.__port11probe={
    structChecks:structChecks,
    homeChecks:homeChecks,
    summaryGoneChecks:summaryGoneChecks,
    reviewAsideChecks:reviewAsideChecks,
    dsCalChecks:dsCalChecks,
    qualityChecks:qualityChecks,
    dueTaskChecks:dueTaskChecks,
    nearRemovedChecks:nearRemovedChecks,
    actTodayChecks:actTodayChecks,
    checkinChecks:checkinChecks,
    orphanChecks:orphanChecks,
    bodyGoneChecks:bodyGoneChecks,
    endingBoardChecks:endingBoardChecks,
    memoGoneChecks:memoGoneChecks,
    calChecks:calChecks,
    summaryGoneChecks:summaryGoneChecks,
    reviewAsideChecks:reviewAsideChecks,
    dsCalChecks:dsCalChecks,
    qualityChecks:qualityChecks
  };
  window.__port11ready=true;
})();
