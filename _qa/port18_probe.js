// _qa/port18_probe.js —— 【2026-10-19】第十一批探针：任务 / 习惯拆分为两个模块
// 口径：① 导航与页面结构（task 4 视图 / habit 1 视图 / PAGES 顺序 / 归属页）；
//   ② 概览口径（task 只剩任务三项；habit 三项）；
//   ③ 习惯弹窗白名单随视图迁入（三节结构不变）；
//   ④ 页级过滤彼此独立（task 关卡+类型 / habit 仅关卡）；
//   ⑤ 习惯页新建与打卡入口仍可用。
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
  function rows(){return $$('#ntPage .nt-tbl tbody tr.row')}
  function liveHabits(){var api=A();return api.dsList('habit').filter(function(x){return !x.deletedAt})}
  function habitByName(n){var api=A(),r=null;api.data.habit.defs.forEach(function(h){if(!r&&h.name===n)r=h});return r}
  function fireChange(sel,val){
    if(!sel)return;
    sel.value=val;
    var ev;
    if(typeof Event==='function')ev=new Event('change',{bubbles:true});
    else{ev=document.createEvent('Event');ev.initEvent('change',true,false)}
    sel.dispatchEvent(ev);
  }
  function selKeys(){return $$('#ntPage select[data-pgfilter]').map(function(s){return s.getAttribute('data-pgfilter')})}

  // ===== ① 结构：导航 / 视图 / 归属页 / PAGES 顺序 =====
  function structureChecks(){
    var api=A(),R={};
    goto('home','acttoday');
    R.navTask=tx($('#ntTree .nav-link[data-page="task"]'));
    R.navHabit=tx($('#ntTree .nav-link[data-page="habit"]'));
    R.navTaskOk=R.navTask.indexOf('任务')>=0;
    R.navHabitOk=R.navHabit.indexOf('习惯')>=0;
    R.navTaskHasHabit=R.navTask.indexOf('习惯')>=0;   // 拆分后应为 false
    // task 页
    goto('task','tasks');
    R.taskVtabs=$$('#ntPage .nt-vtab').map(tx);
    R.taskFilterKeys=selKeys();
    R.taskAside=tx($('#ntPage .page-aside'));
    R.taskHead=tx($('#ntPage .page-primary')).slice(0,80);
    R.taskBad=badTokens($('#ntPage'));
    // habit 页
    goto('habit','habits');
    R.habitVtabs=$$('#ntPage .nt-vtab').map(tx);
    R.habitFilterKeys=selKeys();
    R.habitRows=rows().length;
    R.habitTitles=rows().map(function(tr){var n=$('.nt-nm-txt',tr);return n?tx(n):''});
    R.habitHead=$$('#ntPage .nt-tbl thead th').map(tx).join('|');
    R.habitAside=tx($('#ntPage .page-aside'));
    R.habitBad=badTokens($('#ntPage'));
    // 归属页
    var pd=api.pageForDs('habit');
    R.pdHabit=pd?(pd.page+'/'+pd.tab):null;
    var vd=api.viewForDs('habit');
    R.vdHabit=vd?(vd.key+'/'+vd.type):null;
    var pt=api.pageForDs('task');
    R.pdTask=pt?(pt.page+'/'+pt.tab):null;
    // PAGES 顺序：task → habit 相邻，且都在 checkin 之后
    // 【2026-10-28 QA 修复】原口径 ids.slice(indexOf('task'), indexOf('checkin')+1) 要求
    //   「task 在 checkin 之前、且两者之间只有 action/habit」——2026-10-22 成长组重排
    //   （action→checkin→focus→task→habit→routine→level→report）后该前提已废，切片恒为空串
    //   （在 v63 备份上同样红＝改动前就存在的陈旧断言，不是本回回归）。改为断言真实语义。
    var ids=api.PAGES.map(function(p){return p.id});
    R.order=ids.slice(ids.indexOf('task'),ids.indexOf('checkin')+1).join(',');
    R.orderIdx=[ids.indexOf('checkin'),ids.indexOf('task'),ids.indexOf('habit')];
    // 只锁「打卡在任务之前」+「任务与习惯相邻」（精确顺序由 port25 / data.js 的 ORDER 断言独家锁定，
    //   本处不重复锁位次，避免一次合法重排同时打红两处）
    R.orderOk=R.orderIdx[0]>=0&&R.orderIdx[0]<R.orderIdx[1]&&R.orderIdx[2]===R.orderIdx[1]+1;
    return R;
  }

  // ===== ② 概览口径 =====
  function metricChecks(){
    var api=A(),R={};
    goto('task','tasks');
    R.taskAside=tx($('#ntPage .page-aside'));
    goto('habit','habits');
    R.habitAside=tx($('#ntPage .page-aside'));
    return R;
  }

  // ===== ③ 习惯弹窗白名单（随视图迁入） =====
  function modalChecks(){
    var api=A(),R={};
    R.today=api.todayStr();
    var hb=habitByName('健身');
    R.hasHb=!!hb;
    if(!hb)return R;
    api.openRecord('habit',hb.id);
    var dt=tx($('#detailPanel'));
    R.detail=dt;
    R.hasHabitSet=dt.indexOf('习惯设置')>=0;
    // 【v71·E1】标题字段（TITLE[ds]）改成大号输入框、**不再渲染 .npk 标签行** → 少一个「名称」标签，
    //   其余七个标签仍必须全在。另补一条 titleBig 正面断言（新层级确实生效）。
    R.fields=['图标','频率','所属关卡','开始日','目标值','单位','备注'].every(function(k){return dt.indexOf(k)>=0});
    R.titleBig=!!$('#detailPanel .nprow-title .npin');
    R.hasLinks=dt.indexOf('关联')>=0;
    R.hasChips=dt.indexOf('频率')>=0&&dt.indexOf('连续')>=0;
    R.detailBad=badTokens($('#detailPanel'));
    api.closeModal();
    // 新建（habit 页的 newDef 仍然生效）
    goto('habit','habits');
    var before=liveHabits().length;
    var btn=$('#ntPage [data-act="new"]');
    R.hasNewBtn=!!btn;
    if(btn)btn.click();
    R.newDelta=liveHabits().length-before;
    R.newOpened=!!$('#detailPanel [data-pf="name"]');
    R.newStart=(function(){
      var rec=liveHabits()[liveHabits().length-1];
      return rec?rec.startDate:null;
    })();
    // 清理：墓碑掉测试记录
    var rec=liveHabits()[liveHabits().length-1];
    if(rec&&rec.id!==hb.id)rec.deletedAt='qa';
    api.closeModal();
    api.ui.sel=null;api.ui.detail=null;
    api.refreshAll();
    return R;
  }

  // ===== ④ 过滤互相独立 =====
  function filterChecks(){
    var api=A(),R={};
    var tasks=api.dsList('task');
    var tk=tasks[0]||null;
    var oldKind=tk?tk.kind:null;
    var lvId='';
    (api.data.habit.defs||[]).forEach(function(h){if(!lvId&&h.levelId)lvId=h.levelId});
    R.lvId=lvId;
    goto('task','tasks');
    R.taskSelCount=$$('#ntPage select[data-pgfilter]').length;
    R.taskSelKeys=selKeys();
    // 给首条任务挂「科研」并过滤
    if(tk){tk.kind='科研'}
    api.refreshAll();
    fireChange($('#ntPage select[data-pgfilter="kind"]'),'科研');
    R.taskComboRows=rows().length;
    // 切到习惯页：不继承任务页的过滤
    goto('habit','habits');
    R.habitRowsAfterTaskFilter=rows().length;
    // 习惯页按关卡过滤
    fireChange($('#ntPage select[data-pgfilter="levelId"]'),lvId);
    R.habitLevelRows=rows().length;
    // 回任务页：任务页过滤仍然保留
    goto('task','tasks');
    R.taskRowsBack=rows().length;
    R.taskKindKept=(function(){var s=$('#ntPage select[data-pgfilter="kind"]');return s?s.value:null})();
    // 清理
    fireChange($('#ntPage select[data-pgfilter="kind"]'),'');
    if(tk)tk.kind=oldKind;
    api.refreshAll();
    goto('habit','habits');
    fireChange($('#ntPage select[data-pgfilter="levelId"]'),'');
    return R;
  }

  // ===== ⑤ 习惯页打卡入口 =====
  function checkinChecks(){
    var api=A(),R={};
    var hb=null;
    api.data.habit.defs.forEach(function(h){if(!hb&&!api.hasLogToday(h.id))hb=h});
    R.target=hb?hb.name:null;
    if(!hb)return R;
    goto('habit','habits');
    var sel='#ntPage [data-act="checkin"][data-habit="'+hb.id+'"]';
    R.hasBtn=!!$(sel);
    var before=api.data.habit.logs.length;
    if($(sel))$(sel).click();
    R.logDelta=api.data.habit.logs.length-before;
    var log=api.data.habit.logs[api.data.habit.logs.length-1]||null;
    R.logOk=!!log&&log.habitId===hb.id&&log.date===api.todayStr();
    R.donePill=tx($('#ntPage')).indexOf('已打卡')>=0;
    R.btnGone=!$(sel);
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  window.__port18probe={
    structureChecks:structureChecks,
    metricChecks:metricChecks,
    modalChecks:modalChecks,
    filterChecks:filterChecks,
    checkinChecks:checkinChecks
  };
})();
