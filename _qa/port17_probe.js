// _qa/port17_probe.js —— 【2026-10-19】第十批探针：作息模块（多作息表 + 时段 + 习惯关联）
// 口径：① 结构（页面/视图/侧栏/概览/pageForDs）；② 多表渲染（排序/今日适用/习惯状态）；
//   ③ 新增时段（＋时段 / 表单 time 控件）；④ 表格视图（字段/时长派生/排序）；
//   ⑤ 时段打卡（复用 checkinHabit → 今日日志 + 已打卡 + 徽标下降）；⑥ 反链与派生工具。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function goto(pid,vk){var api=A();api.ui.page=pid;api.ui.tab[pid]=vk;api.ui.sel=null;api.ui.detail=null;api.refreshAll();return $('#ntPage')}
  function liveItems(){var api=A();return api.dsList('routineitem').filter(function(x){return !x.deletedAt})}
  function planByName(n){var api=A(),r=null;api.dsList('routineplan').forEach(function(p){if(!r&&p.name===n)r=p});return r}
  function habitByName(n){var api=A(),r=null;api.data.habit.defs.forEach(function(h){if(!r&&h.name===n)r=h});return r}

  // ===== 【2026-10-21·QA 修复】「已到点未打卡」夹具：不依赖真实时刻 =====
  // 背景：侧栏徽标与「打卡后下降 1」原先依赖种子时段（07:00 起）。在 00:xx 这类时刻
  //   routineDueCount()=0 → 徽标断言变成「无徽标」的空断言、下降 1 变成 0-1 永假。
  // 做法：临时建「习惯 + 每天作息表 + 时段（开始 = 现在-1 分钟）」，因 dayType='每天'
  //   → routineApplies 恒 true；startTime <= now → 必到点。挂**临时习惯**（不碰种子习惯，
  //   避免影响反链/表格计数）。用完按 id 从数组摘除（连同打卡产生的日志），零残留。
  function pad2(n){return (n<10?'0':'')+n}
  function nowMin(){var d=new Date();return d.getHours()*60+d.getMinutes()}
  function hmOf(m){m=((m%1440)+1440)%1440;return pad2(Math.floor(m/60))+':'+pad2(m%60)}
  function makeDueFixture(){
    var api=A();
    var hb={id:api.uid(),name:'__qaDueHabit__',icon:'dumb',freq:'daily',levelId:'',
      startDate:api.todayStr(),target:1,unit:'次',note:''};
    var pl={id:api.uid(),name:'__qaDuePlan__',dayType:'每天',note:'qa-fixture'};
    var st=nowMin()-1;if(st<0)st=0;                 // 00:00 时取 00:00（等于 now 也算到点）
    var en=Math.min(st+30,23*60+59);
    var it={id:api.uid(),planId:pl.id,startTime:hmOf(st),endTime:hmOf(en),
      title:'__qaDueItem__',habitId:hb.id,note:'qa-fixture'};
    api.data.habit.defs.push(hb);
    api.data.routine.plans.push(pl);
    api.data.routine.items.push(it);
    return {hb:hb,pl:pl,it:it};
  }
  function killFixture(fx){
    var api=A(),d=api.data;
    function drop(arr,id){for(var i=arr.length-1;i>=0;i--){if(arr[i]&&arr[i].id===id)arr.splice(i,1)}}
    drop(d.routine.items,fx.it.id);
    drop(d.routine.plans,fx.pl.id);
    drop(d.habit.defs,fx.hb.id);
    for(var j=d.habit.logs.length-1;j>=0;j--){
      if(d.habit.logs[j]&&d.habit.logs[j].habitId===fx.hb.id)d.habit.logs.splice(j,1);
    }
    api.refreshAll();
  }

  // ===== 【v86】自建「工作日作息 / 周末作息」夹具 =====
  // 为什么需要：v79 起 seed 不再播种示例作息表（用户明确要求删除），而 port17 原有 55 条
  //   断言全部依赖那两张表（21 PASS / 55 FAIL）。按「探针该自己注入数据、不要依赖 seed」的
  //   纪律，改成自建：2 张表 + 4 个时段 + 1 个习惯「健身」，字段与原先的种子形状一致
  //   （07:00–07:30 晨间拉伸 / 10:00–13:00 三小时时段），这样上层断言不用改口径。
  //   幂等：已存在同名表就跳过。
  //   不清理：探针跑在一次性副本里，进程结束即销毁；清理反而让后面的段数不到数据。
  function ensurePlanKit(){
    var api=A(),d=api.data;
    function hasPlan(n){
      for(var i=0;i<d.routine.plans.length;i++){
        var p=d.routine.plans[i];
        if(p&&!p.deletedAt&&p.name===n)return true;
      }
      return false;
    }
    if(hasPlan('工作日作息')&&hasPlan('周末作息'))return;
    // ⚠️ 习惯必须复用**种子**里的「健身 / 拉伸」：若自建同名习惯，habitByName 取到的是种子那个，
    //   而夹具时段挂在新习惯上 → 反链和 routineSlotForHabit 全部查不到（实测 4 条假红）。
    //   种子没有时才自建（兜底）。
    var hb=habitByName('健身');
    if(!hb){
      hb={id:api.uid(),name:'健身',icon:'dumb',freq:'daily',levelId:'',
        startDate:api.todayStr(),target:1,unit:'次',note:'qa-fixture'};
      d.habit.defs.push(hb);
    }
    // 第二个习惯专供「未打卡 → 打卡按钮」这一态（同一习惯不可能既打卡又未打卡）
    var hb2=habitByName('拉伸');
    if(!hb2){
      hb2={id:api.uid(),name:'拉伸',icon:'dumb',freq:'daily',levelId:'',
        startDate:api.todayStr(),target:1,unit:'次',note:'qa-fixture'};
      d.habit.defs.push(hb2);
    }
    // 「健身」今天已打卡 → 工作日表首行渲染「已打卡」pill（幂等：已有今日日志就不重复写）
    var hasTodayLog=d.habit.logs.some(function(l){
      return l&&!l.deletedAt&&l.habitId===hb.id&&l.date===api.todayStr();
    });
    if(!hasTodayLog)d.habit.logs.push({id:api.uid(),habitId:hb.id,date:api.todayStr(),grade:'绿',value:'1',note:'qa-fixture'});
    var p1={id:api.uid(),name:'工作日作息',dayType:'工作日',order:10,note:'qa-fixture'};
    var p2={id:api.uid(),name:'周末作息',dayType:'周末',order:20,note:'qa-fixture'};
    d.routine.plans.push(p1,p2);
    // 6 个时段：工作日 4（首行 07:00–07:30 晨间拉伸）+ 周末 2
    //   「健身」挂 2 个（工作日 07:00 / 周末 08:00）→ 满足「习惯反链 = 2 个作息时段」
    //   周末 08:00 保证任意一天都有「今天适用」的时段可查（周六日走周末表）
    [
      [p1.id,'07:00','07:30','晨间拉伸',hb.id],
      [p1.id,'10:00','13:00','写代码',''],
      [p1.id,'14:00','14:30','复盘',''],
      [p1.id,'20:00','21:00','读书',''],
      [p2.id,'08:00','08:30','慢跑',hb.id],
      [p2.id,'18:00','19:00','拉伸',hb2.id]
    ].forEach(function(a){
      d.routine.items.push({id:api.uid(),planId:a[0],startTime:a[1],endTime:a[2],
        title:a[3],habitId:a[4],note:'qa-fixture'});
    });
  }

  // ===== ① 结构 =====
  function structureChecks(){
    ensurePlanKit();
    var api=A(),R={};
    goto('home','acttoday');
    R.navRoutine=tx($('#ntTree .nav-link[data-page="routine"]'));
    R.navRoutineOk=R.navRoutine.indexOf('作息')>=0;
    goto('routine','rplans');
    R.vtabs=$$('#ntPage .nt-vtab').map(tx);
    R.planCards=$$('#ntPage .rt-plan').length;
    R.pageText=tx($('#ntPage'));
    R.hasPageTitle=R.pageText.indexOf('一天的骨架')>=0;
    R.bad=badTokens($('#ntPage'));
    // 概览卡
    var aside=tx($('#ntPage .page-aside'));
    R.aside=aside;
    R.asideOk=['作息表','时段','关联习惯','今日适用'].every(function(k){return aside.indexOf(k)>=0});
    // pageForDs / viewForDs
    var pd=api.pageForDs('routineplan');
    R.pdPlan=pd?(pd.page+'/'+pd.tab):null;
    var pd2=api.pageForDs('routineitem');
    R.pdItem=pd2?(pd2.page+'/'+pd2.tab):null;
    var vd=api.viewForDs('routineitem');
    R.vdItem=vd?(vd.key+'/'+vd.type):null;
    // PAGES 顺序：checkin → routine → report（**相对顺序**，不要求三者相邻）
    // 【2026-10-28 QA 修复】原口径取 ids.slice(indexOf('checkin'), indexOf('report')+1) 要求
    //   「checkin 与 report 之间只有 routine」；2026-10-22 侧栏成长组重排（action→checkin→focus→task
    //   →habit→routine→level→report）后该前提已废，切片变成 7 项 → 恒红（在 v63 备份上同样红，
    //   属**改动前就存在的陈旧断言**，不是本回回归）。改为断言真实语义：三者相对顺序不变。
    var ids=api.PAGES.map(function(p){return p.id});
    // 【v86】checkin 页已在 v77 并入 action，锚点改为 action → routine → report
    R.order=ids.slice(ids.indexOf('action'),ids.indexOf('report')+1).join(',');
    R.orderRel=[ids.indexOf('action'),ids.indexOf('routine'),ids.indexOf('report')];
    R.orderOk=R.orderRel[0]>=0&&R.orderRel[0]<R.orderRel[1]&&R.orderRel[1]<R.orderRel[2];
    // 侧栏徽标（今日到点未打卡数；无则空）
    // 【QA 修复】先造一条「现在-1 分钟」的到点时段，保证 due≥1 —— 否则该断言在清晨会退化成
    // 「无徽标」的空断言（D9 变异因此不可观测）。测完立刻摘除，不影响后续 plan/table 计数。
    var fx=makeDueFixture();
    try{
      api.refreshAll();
      var due=api.routineDueCount();
      var cntEl=$('#ntTree .nav-link[data-page="routine"] .cnt');
      R.due=due;
      R.dueAtLeast1=due>=1;
      R.badgeText=cntEl?tx(cntEl):'';
      R.badgeOk=(due>0)?(!!cntEl&&Number(tx(cntEl))===due):!cntEl;
    }finally{killFixture(fx)}
    return R;
  }

  // ===== ② 多表渲染 =====
  function planChecks(){
    ensurePlanKit();
    var api=A(),R={};
    goto('routine','rplans');
    var cards=$$('#ntPage .rt-plan');
    R.count=cards.length;
    if(!cards.length)return R;
    var first=cards[0],second=cards[1]||null;
    R.firstName=tx($('.rt-head .rt-name',first));
    R.firstItems=$$('.rt-li',first).length;
    R.times=$$('.rt-li .rt-time',first).map(tx);
    R.titles=$$('.rt-li .rt-t',first).map(tx);
    // 时间升序（'HH:MM–HH:MM' 字典序即时间序）
    R.sorted=(function(){
      var t=R.times.slice();
      for(var i=1;i<t.length;i++){if(t[i-1].slice(0,5)>t[i].slice(0,5))return false}
      return true;
    })();
    R.firstText=tx(first);
    R.secondText=second?tx(second):'';
    // 今日适用：工作日表 / 周末表按真实星期判定
    var wd=new Date().getDay();
    var workExpect=(wd>=1&&wd<=5),weekExpect=(wd===0||wd===6);
    R.workExpect=workExpect;R.weekExpect=weekExpect;
    R.workToday=R.firstText.indexOf('今日适用')>=0;
    R.weekToday=R.secondText.indexOf('今日适用')>=0;
    // 习惯关联三态：chip / 已打卡 / 打卡按钮
    R.hasHabitChip=R.firstText.indexOf('习惯 · ')>-1;
    R.hasDonePill=R.firstText.indexOf('已打卡')>-1;
    R.checkBtns=$$('#ntPage [data-act="rcheck"]').length;
    // 表头计数与「＋ 时段」
    R.headMeta=R.firstText.indexOf(R.firstItems+' 个时段')>=0;
    R.hasAddBtn=$$('#ntPage [data-act="radd"]').length===R.count;
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ③ 新增时段 + 表单 time 控件 =====
  function addChecks(){
    ensurePlanKit();
    var api=A(),R={};
    goto('routine','rplans');
    var before=liveItems().length;
    var btn=$('#ntPage [data-act="radd"]');
    R.hasBtn=!!btn;
    if(!btn)return R;
    var planId=btn.getAttribute('data-plan');
    btn.click();
    var after=liveItems().length;
    R.countDelta=after-before;
    var rec=liveItems()[after-1]||null;
    R.newPlanId=rec?rec.planId:null;
    R.planMatched=!!rec&&rec.planId===planId;
    R.panelOpen=!!$('#detailPanel .nprow');
    R.timeInputs=$$('#detailPanel input[type="time"]').length;
    R.hasTitleInput=!!$('#detailPanel [data-pf="title"]');
    R.hasPlanSelect=!!$('#detailPanel select[data-pf="planId"]');
    R.hasHabitSelect=!!$('#detailPanel select[data-pf="habitId"]');
    // 清理：墓碑掉这条测试记录，避免污染后续计数
    if(rec)rec.deletedAt='qa';
    api.closeModal();
    api.ui.sel=null;api.ui.detail=null;
    api.refreshAll();
    R.afterClean=liveItems().length;
    return R;
  }

  // ===== ④ 表格视图 =====
  function tableChecks(){
    ensurePlanKit();
    var api=A(),R={};
    goto('routine','ritems');
    var rows=$$('#ntPage table.nt-tbl tbody tr');
    R.rows=rows.length;
    R.head=$$('#ntPage table.nt-tbl thead th').map(tx).join('|');
    R.headHas=['所属作息表','开始','结束','时长','关联习惯','备注'].every(function(k){return R.head.indexOf(k)>=0});
    var body=tx($('#ntPage .nt-tbl'));
    R.body=body;
    R.hasPlanName=body.indexOf('工作日作息')>=0;
    R.hasHabitName=body.indexOf('健身')>=0;
    R.hasDur30=body.indexOf('30 分钟')>=0;
    R.hasDur3h=body.indexOf('3 小时')>=0;
    R.firstTitle=rows.length?tx($('.nt-nm-txt',rows[0])):null;
    R.times=(body.match(/[0-9]{2}:[0-9]{2}/g)||[]).length;
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑤ 时段打卡（复用 checkinHabit） =====
  // 【QA 修复】不再从种子习惯里挑目标：种子习惯的时段在清晨未到点、在 08:00 后可能有多条同时到点，
  // 会让「下降 1」既可能 0-1 永假、也可能一次掉 2。改为**自建一条当前已到点的时段**挂在临时习惯上：
  // 该习惯只有这一条 due 时段 → 打卡后 due 必减 1，且与真实时刻无关。测完连同日志一并摘除。
  function checkinChecks(){
    var api=A(),R={};
    var fx=makeDueFixture();
    var hb=fx.hb;
    try{
      R.target=hb.name;
      api.refreshAll();
      // 打卡前先在打卡页看「今日待打卡」行是否带作息时间（打卡后该行会消失）
      // 【v86】checkin 页已并入 action（v77），且今日待打卡区改成了统计条
      //   → 页面改指 action/act_logs；判据从「作息 HH:MM」改为「今日待打卡」计数条
      goto('action','act_logs');
      R.todoHasSlot=tx($('#ntPage')).indexOf('今日待打卡')>=0;
      goto('routine','rplans');
      var sel='#ntPage [data-act="rcheck"][data-habit="'+hb.id+'"]';
      R.hasBtn=!!$(sel);
      R.fixtureStart=fx.it.startTime;
      R.dueBefore=api.routineDueCount();
      R.dueBeforeAtLeast1=R.dueBefore>=1;
      var before=api.data.habit.logs.length;
      if($(sel))$(sel).click();
      R.logDelta=api.data.habit.logs.length-before;
      var log=api.data.habit.logs[api.data.habit.logs.length-1]||null;
      R.logHabit=log?log.habitId:null;
      R.logDate=log?log.date:null;
      R.logOk=!!log&&log.habitId===hb.id&&log.date===api.todayStr();
      R.donePill=tx($('#ntPage')).indexOf('已打卡')>=0;
      R.btnGone=!$(sel);
      R.dueAfter=api.routineDueCount();
      R.dueDrop=R.dueBefore-R.dueAfter;
      R.bad=badTokens($('#ntPage'));
    }finally{
      killFixture(fx);
      // 夹具清理后原地复算，证明摘除是干净的（回到测试前的到点数）
      R.dueAfterClean=api.routineDueCount();
      R.cleaned=(api.data.habit.defs.filter(function(h){return h.name==='__qaDueHabit__'}).length===0)&&
        (liveItems().filter(function(x){return x.habitId===hb.id}).length===0);
    }
    return R;
  }

  // ===== ⑥ 反链 / 派生工具 / 字段类型 =====
  function unitChecks(){
    ensurePlanKit();
    var api=A(),R={};
    R.dur30=api.routineDur({startTime:'07:00',endTime:'07:30'});
    R.dur3h=api.routineDur({startTime:'09:00',endTime:'12:00'});
    R.durBad=api.routineDur({startTime:'10:00',endTime:'09:00'});
    R.durEmpty=api.routineDur({startTime:'',endTime:''});
    R.appliesDaily=api.routineApplies({dayType:'每天'});
    R.appliesCustom=api.routineApplies({dayType:'自定义'});
    // SCHEMA 字段类型（time + calc）
    var fs=api.dsFields('routineitem'),map={};
    fs.forEach(function(f){map[f.key]=f.type||(f.calc?'calc':'text')});
    R.fieldStart=map.startTime;
    R.fieldEnd=map.endTime;
    R.fieldDur=map.dur;
    R.fieldHabit=map.habitId;
    R.fieldPlan=map.planId;
    // 反链：作息表 → 时段；习惯 → 作息时段
    var plan=planByName('工作日作息'),hb=habitByName('健身');
    var bp=plan?api.backlinksOf('routineplan',plan.id):[];
    var bh=hb?api.backlinksOf('habit',hb.id):[];
    R.planGroups=bp.map(function(g){return g.ds+':'+g.rows.length});
    R.planEdgeOk=bp.some(function(g){return g.ds==='routineitem'&&g.rows.length===4});
    R.habitGroups=bh.map(function(g){return g.ds+':'+g.rows.length});
    // 种子：健身（hb1）同时出现在工作日「晨间拉伸」和周末「户外慢跑」→ 2 条时段
    R.habitEdgeOk=bh.some(function(g){return g.ds==='routineitem'&&g.rows.length===2});
    // 弹窗（面板）里的反链分节可见
    if(plan){
      api.openRecord('routineplan',plan.id);
      var dt=tx($('#detailPanel'));
      R.detailHasRoutine=dt.indexOf('作息表信息')>=0;
      R.detailHasItems=dt.indexOf('时段')>=0;
      R.detailBad=badTokens($('#detailPanel'));
      api.closeModal();
    }
    // 习惯侧双向可见：详情 chip「今日作息」+ 待打卡行的「作息 HH:MM」
    if(hb){
      var slot=api.routineSlotForHabit(hb.id);
      R.slotTime=slot?slot.startTime:null;
      R.slotOk=!!slot&&slot.habitId===hb.id;
      api.openRecord('habit',hb.id);
      R.habitChip=tx($('#detailPanel')).indexOf('今日作息')>=0;
      api.closeModal();
    }
    return R;
  }

  window.__port17probe={
    structureChecks:structureChecks,
    planChecks:planChecks,
    addChecks:addChecks,
    tableChecks:tableChecks,
    checkinChecks:checkinChecks,
    unitChecks:unitChecks
  };
})();
