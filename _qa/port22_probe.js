// _qa/port22_probe.js —— 【2026-10-21】第十五批探针：派生数值过滤墓碑（deletedAt）
// 口径（与源码注释一一对应）：
//   ① qualRaw：墓碑关卡不计 100、其下任务不再继承；墓碑任务（继承/直挂）均不计 10；习惯打卡本就不计分。
//   ② qualLevelCount：墓碑关卡不计入「关联关卡 N 个」。
//   ③ qualOldComposition：墓碑关卡 → 其 level 100 / 任务 20 / 习惯打卡 15×N 全部不计；
//      墓碑任务 → 该任务 20 不计；墓碑习惯 → 该习惯打卡全不计；单条墓碑打卡 → 少 15。
//   ④ qualTrendData：上面三条计分路径同步过滤，末点恒等于 qualRaw；墓碑不得产生 undated 幻影。
//   ⑤ 边界：deletedAt 为 ''/null/undefined/0（假值）视为存活；撤销墓碑 → 分数精确复原；多条记录互不干扰。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
// ⚠️ 每段必须在同一函数内「快照 → 构造 → 断言 → 还原」，否则污染后续断言。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function clone(x){return JSON.parse(JSON.stringify(x))}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]','Infinity'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function goto(pid,vk){
    var api=A();api.ui.page=pid;api.ui.tab[pid]=vk;api.ui.sel=null;api.ui.detail=null;api.ui.modal=null;
    api.refreshAll();return $('#ntPage');
  }

  // ===== 快照 / 还原：整段隔离（深拷贝，杜绝污染；含 deletedAt）=====
  function snap(){
    var d=A().data;
    return {quality:clone(d.quality.items),level:clone(d.level.items),task:clone(d.dev.tasks),
      habit:clone(d.habit.defs),logs:clone(d.habit.logs),pomo:clone(d.report.pomodoro)};
  }
  function unsnap(sv){
    var api=A(),d=api.data;
    d.quality.items=sv.quality;d.level.items=sv.level;d.dev.tasks=sv.task;
    d.habit.defs=sv.habit;d.habit.logs=sv.logs;d.report.pomodoro=sv.pomo;
    api.ui.page='home';api.ui.tab.home='acttoday';api.ui.sel=null;api.ui.detail=null;api.ui.modal=null;
    api.refreshAll();
  }
  function resetWorld(){
    var api=A();
    api.data.quality.items=[];api.data.level.items=[];api.data.dev.tasks=[];
    api.data.habit.defs=[];api.data.habit.logs=[];api.data.report.pomodoro=[];
    api.data.ending.items=[];api.data.achieve.items=[];
  }
  // ===== 构造器（返回记录本体）=====
  function mkQ(name){
    var api=A(),r={id:api.uid(),name:name,source:'',deletedAt:''};
    api.data.quality.items.push(r);return r;
  }
  function mkLevel(o){
    var api=A(),r={id:api.uid(),name:o.name||'__p22lv',status:o.status||'doing',qualityId:o.qualityId||'',
      startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',
      achievedAt:(o.achievedAt==null?'':o.achievedAt),note:'',deletedAt:''};
    api.data.level.items.push(r);return r;
  }
  function mkTask(o){
    var api=A(),r={id:api.uid(),title:o.title||'__p22t',status:o.status||'已完成',priority:'P2',due:'',
      levelId:o.levelId||'',qualityId:o.qualityId||'',
      completedAt:(o.completedAt==null?'':o.completedAt),monthlyIds:[],note:'',deletedAt:''};
    api.data.dev.tasks.push(r);return r;
  }
  function mkHabit(o){
    var api=A(),r={id:api.uid(),name:o.name||'__p22hb',icon:'dumb',freq:'daily',
      levelId:o.levelId||'',startDate:'',target:1,unit:'次',note:'',deletedAt:''};
    api.data.habit.defs.push(r);return r;
  }
  function mkLog(habitId,date){
    var api=A(),r={id:api.uid(),habitId:habitId,date:date||api.todayStr(),value:1,note:'',deletedAt:''};
    api.data.habit.logs.push(r);return r;
  }
  function findQ(name){
    var api=A(),r=null;api.data.quality.items.forEach(function(q){if(!r&&q.name===name)r=q});return r;
  }
  function ser(d,id){      // series 按 last 降序，必须按 id 取而不是下标
    var r=null;(d.series||[]).forEach(function(s){if(s.id===id)r=s});return r;
  }
  function lastOf(d,id){var s=ser(d,id);return s?s.last:null}
  function tomb(rec,on){return A().tomb(rec,on)}
  function gone(rec){return A().isGone(rec)}

  // ===== ① qualRaw：四条路径逐个打墓碑 → 分数下降 → 撤销复原 =====
  function rawChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var q=mkQ('__p22raw');
      var L=mkLevel({qualityId:q.id,status:'done',achievedAt:td});
      var T1=mkTask({levelId:L.id,completedAt:td});       // 继承 10
      var T2=mkTask({qualityId:q.id,completedAt:td});     // 直挂 10
      var HB=mkHabit({levelId:L.id});mkLog(HB.id,td);mkLog(HB.id,td);
      R.base=api.qualRaw(q.id);                           // 100 + 10 + 10
      R.baseIs120=(R.base===120);
      // —— 继承任务墓碑（少 10）——
      tomb(T1,true);
      R.taskTombGone=gone(T1);
      R.taskTombDeletedAt=!!T1.deletedAt;
      R.taskTomb=api.qualRaw(q.id);
      R.taskTombDelta=R.taskTomb-R.base;                  // -10
      tomb(T1,false);
      R.taskRestore=api.qualRaw(q.id);
      R.taskRestoreExact=(R.taskRestore===R.base);        // 精确复原
      // —— done 关卡墓碑（少 100，且其继承任务 10 一起消失）——
      tomb(L,true);
      R.levelTomb=api.qualRaw(q.id);                      // 只剩直挂 10
      R.levelTombDelta=R.levelTomb-R.base;                // -110
      R.levelTombKeepsDirect=(R.levelTomb===10);
      R.levelTombKillsInherited=(R.levelTomb===10);
      tomb(L,false);
      R.levelRestore=api.qualRaw(q.id);
      R.levelRestoreExact=(R.levelRestore===R.base);
      // —— 直挂任务墓碑（少 10）——
      tomb(T2,true);
      R.directTomb=api.qualRaw(q.id);                     // 110
      R.directTombDelta=R.directTomb-R.base;              // -10
      tomb(T2,false);
      R.directRestore=api.qualRaw(q.id);                  // 120
      // —— 习惯/打卡墓碑对 qualRaw 无影响（打卡不计分）——
      tomb(HB,true);
      R.habitTomb=api.qualRaw(q.id);                      // 120
      tomb(HB,false);
      // —— 双任务墓碑 → 只剩关卡 100 ——
      tomb(T1,true);tomb(T2,true);
      R.bothTomb=api.qualRaw(q.id);                       // 100
      tomb(T1,false);tomb(T2,false);
      R.allRestore=api.qualRaw(q.id);                     // 120
      R.allAlive=(!gone(T1)&&!gone(T2)&&!gone(L)&&!gone(HB));

      // —— 直挂 / 继承互斥：同一任务既挂关卡又直挂，只计 10；墓碑后归零 ——
      resetWorld();
      var qM=mkQ('__p22mutex');
      var LM=mkLevel({qualityId:qM.id,status:'doing'});
      var TM=mkTask({levelId:LM.id,qualityId:qM.id,completedAt:td});
      R.mutexOnlyOnce=api.qualRaw(qM.id);                 // 10（不双计）
      tomb(TM,true);
      R.mutexTomb=api.qualRaw(qM.id);                     // 0
      tomb(TM,false);
      R.mutexRestore=api.qualRaw(qM.id);                  // 10
      LM.status='done';LM.achievedAt=td;
      R.mutexWithLevel=api.qualRaw(qM.id);                // 100 + 10（任务仍只计一次）
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ② qualLevelCount：墓碑关卡不计入「关联关卡 N 个」 =====
  function countChecks(){
    var api=A(),R={},sv=snap();
    try{
      resetWorld();
      var q=mkQ('__p22cnt');
      var L1=mkLevel({qualityId:q.id,status:'doing'});
      var L2=mkLevel({qualityId:q.id,status:'plan'});
      var L3=mkLevel({qualityId:q.id,status:'done',achievedAt:api.todayStr()});
      R.base=api.qualLevelCount(q.id);                     // 3
      tomb(L2,true);
      R.oneTomb=api.qualLevelCount(q.id);                  // 2
      tomb(L2,false);
      R.oneRestore=api.qualLevelCount(q.id);               // 3
      tomb(L1,true);tomb(L3,true);
      R.twoTomb=api.qualLevelCount(q.id);                  // 1
      tomb(L1,false);tomb(L3,false);
      R.twoRestore=api.qualLevelCount(q.id);               // 3
      tomb(L3,true);
      R.doneTomb=api.qualLevelCount(q.id);                 // 2（通关关卡同样不计）
      tomb(L3,false);
      // —— 与 qualRaw 的关卡部分解耦：L3 墓碑时 raw 少 100，count 少 1 ——
      var qR=mkQ('__p22cntraw');
      var LR=mkLevel({qualityId:qR.id,status:'done',achievedAt:api.todayStr()});
      var raw0=api.qualRaw(qR.id),cnt0=api.qualLevelCount(qR.id);
      tomb(LR,true);
      R.pairRawTomb=[api.qualRaw(qR.id),api.qualLevelCount(qR.id)];
      R.pairBase=[raw0,cnt0];
      tomb(LR,false);
      R.pairRestore=[api.qualRaw(qR.id),api.qualLevelCount(qR.id)];
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ③ qualOldComposition：任务 20 / 关卡 100 / 习惯 15×N 全部过滤墓碑 =====
  function compoChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var q=mkQ('__p22compo');
      var L=mkLevel({qualityId:q.id,status:'done',achievedAt:td});
      var T1=mkTask({levelId:L.id,completedAt:td});       // 继承 20
      var T2=mkTask({qualityId:q.id,completedAt:td});     // 直挂 20
      var HB=mkHabit({levelId:L.id});var G1=mkLog(HB.id,td);var G2=mkLog(HB.id,td);
      R.base=api.qualOldComposition(q.id);                // task40 / level100 / habit30 / total170
      R.baseNums=[R.base.task,R.base.level,R.base.habit,R.base.total,R.base.newEq];
      // —— 继承任务墓碑：task 40→20 ——
      tomb(T1,true);
      R.taskTomb=api.qualOldComposition(q.id);
      tomb(T1,false);
      R.taskRestore=api.qualOldComposition(q.id);
      // —— 关卡墓碑：level 100 / 继承任务 20 / 习惯 30 一起消失，只剩直挂 20 ——
      tomb(L,true);
      R.levelTomb=api.qualOldComposition(q.id);
      tomb(L,false);
      R.levelRestore=api.qualOldComposition(q.id);
      // —— 直挂任务墓碑：task 40→20 ——
      tomb(T2,true);
      R.directTomb=api.qualOldComposition(q.id);
      tomb(T2,false);
      R.directRestore=api.qualOldComposition(q.id);
      // —— 习惯墓碑：habit 30→0 ——
      tomb(HB,true);
      R.habitTomb=api.qualOldComposition(q.id);
      tomb(HB,false);
      R.habitRestore=api.qualOldComposition(q.id);
      // —— 单条打卡墓碑：habit 30→15 ——
      tomb(G1,true);
      R.logTomb=api.qualOldComposition(q.id);
      tomb(G1,false);
      R.logRestore=api.qualOldComposition(q.id);
      // —— 习惯墓碑（打卡仍存活）→ habit 0，不得从孤儿打卡里捡分 ——
      tomb(HB,true);tomb(G1,true);
      R.orphanLogs=api.qualOldComposition(q.id);
      tomb(G1,false);tomb(HB,false);
      // —— 六条路径全墓碑 → total 0（无历史分支）——
      tomb(L,true);tomb(T1,true);tomb(T2,true);tomb(HB,true);tomb(G1,true);tomb(G2,true);
      R.allTomb=api.qualOldComposition(q.id);
      tomb(L,false);tomb(T1,false);tomb(T2,false);tomb(HB,false);tomb(G1,false);tomb(G2,false);
      R.allRestore=api.qualOldComposition(q.id);
      // —— newEq 公式恒定 = task/2 + level（墓碑不改变口径）——
      R.newEqTaskTombOk=(R.taskTomb.newEq===R.taskTomb.task/2+R.taskTomb.level);
      R.newEqLevelTombOk=(R.levelTomb.newEq===R.levelTomb.task/2+R.levelTomb.level);
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ④ qualTrendData(30)：三条计分路径同步过滤，末点恒等于 qualRaw =====
  function trendChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var q=mkQ('__p22trend');
      var L=mkLevel({qualityId:q.id,status:'done',achievedAt:td});
      var T1=mkTask({levelId:L.id,completedAt:td});
      var T2=mkTask({qualityId:q.id,completedAt:td});
      var pairs=[];
      function grab(tag){
        var d=api.qualTrendData(30),s=ser(d,q.id),raw=api.qualRaw(q.id);
        pairs.push([tag,s?s.last:null,raw]);
        return {d:d,s:s,raw:raw};
      }
      var b=grab('base');
      R.baseLast=b.s.last;R.baseRaw=b.raw;                 // 120 / 120
      R.len=[b.d.dates.length,b.s.values.length];          // 30 / 30
      R.baseFirstPoint=b.s.values[0];                      // 0（全部发生在今天）
      R.baseLastPoint=b.s.values[29];                      // 120
      // —— 继承任务墓碑 ——
      tomb(T1,true);
      var a=grab('taskTomb');
      R.taskTombLast=a.s.last;R.taskTombRaw=a.raw;         // 110 / 110
      R.taskTombUndated=a.d.undated;                       // 0（墓碑不得变 undated）
      tomb(T1,false);
      // —— done 关卡墓碑（其继承任务一起消失）——
      tomb(L,true);
      var c=grab('levelTomb');
      R.levelTombLast=c.s.last;R.levelTombRaw=c.raw;       // 10 / 10
      R.levelTombUndated=c.d.undated;                      // 0
      tomb(L,false);
      // —— 直挂任务墓碑 ——
      tomb(T2,true);
      var e=grab('directTomb');
      R.directTombLast=e.s.last;R.directTombRaw=e.raw;     // 110 / 110
      tomb(T2,false);
      // —— 全墓碑 → 0 ——
      tomb(L,true);tomb(T1,true);tomb(T2,true);
      var f=grab('allTomb');
      R.allTombLast=f.s.last;R.allTombRaw=f.raw;           // 0 / 0
      tomb(L,false);tomb(T1,false);tomb(T2,false);
      var g=grab('restore');
      R.restoreLast=g.s.last;R.restoreRaw=g.raw;           // 120 / 120
      // —— undated 幻影：活着的无日期任务 → undated 10；墓碑后 undated 0 ——
      var T3=mkTask({levelId:L.id,completedAt:''});
      var h=grab('undatedAlive');
      R.undatedAlive=h.d.undated;R.undatedAliveRaw=h.raw;  // 10 / 130
      tomb(T3,true);
      var i=grab('undatedTomb');
      R.undatedTomb=i.d.undated;R.undatedTombRaw=i.raw;    // 0 / 120
      // —— 墓碑「有日期」任务不得折算成 undated（T3 保持墓碑 → undated 仍 0）——
      tomb(T2,true);
      var j=grab('datedTomb');
      R.datedTombUndated=j.d.undated;R.datedTombRaw=j.raw; // 0 / 110
      tomb(T2,false);tomb(T3,false);
      // —— 每步末点恒等于 qualRaw ——
      R.pairs=pairs;
      R.allLastEqRaw=pairs.every(function(p){return p[1]===p[2]});
      R.mismatch=pairs.filter(function(p){return p[1]!==p[2]});
      // —— 纯派生：调用前后 data 完全一致（墓碑过滤不得写回）——
      var sPure=JSON.stringify(api.data);
      api.qualTrendData(30);api.qualTrendData(7);
      R.pure=(sPure===JSON.stringify(api.data));
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ⑤ 边界：deletedAt 假值视为存活 / 多记录隔离 =====
  function boundaryChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var q=mkQ('__p22edge');
      var L=mkLevel({qualityId:q.id,status:'done',achievedAt:td});
      var T=mkTask({levelId:L.id,completedAt:td});
      R.aliveBase=api.qualRaw(q.id);                       // 110
      T.deletedAt=null;      R.nullAlive=api.qualRaw(q.id);
      T.deletedAt=undefined; R.undefAlive=api.qualRaw(q.id);
      T.deletedAt='';        R.emptyAlive=api.qualRaw(q.id);
      T.deletedAt=0;         R.zeroAlive=api.qualRaw(q.id);
      T.deletedAt='2026-10-21';R.strDead=api.qualRaw(q.id); // 100
      T.deletedAt=1;         R.numDead=api.qualRaw(q.id);   // 100
      T.deletedAt='';        R.backAlive=api.qualRaw(q.id);
      R.isGoneMatrix=[gone({deletedAt:''}),gone({deletedAt:null}),gone({deletedAt:undefined}),
        gone({}),gone({deletedAt:'x'}),gone({deletedAt:1})];

      // —— 同一属性两个关卡：墓碑一个不影响另一个 ——
      resetWorld();
      var q2=mkQ('__p22edge2');
      var A1=mkLevel({qualityId:q2.id,status:'done',achievedAt:td});
      var A2=mkLevel({qualityId:q2.id,status:'done',achievedAt:td});
      mkTask({levelId:A1.id,completedAt:td});
      mkTask({levelId:A2.id,completedAt:td});
      R.twoBase=[api.qualRaw(q2.id),api.qualLevelCount(q2.id)];   // 220 / 2
      tomb(A1,true);
      R.twoOneTomb=[api.qualRaw(q2.id),api.qualLevelCount(q2.id)];// 110 / 1
      tomb(A1,false);
      R.twoRestore=[api.qualRaw(q2.id),api.qualLevelCount(q2.id)];// 220 / 2

      // —— 两个属性：墓碑只影响自己 ——
      resetWorld();
      var qA=mkQ('__p22isoA'),qB=mkQ('__p22isoB');
      var LA=mkLevel({qualityId:qA.id,status:'done',achievedAt:td});
      var LB=mkLevel({qualityId:qB.id,status:'done',achievedAt:td});
      mkTask({levelId:LA.id,completedAt:td});
      mkTask({levelId:LB.id,completedAt:td});
      R.isoBase=[api.qualRaw(qA.id),api.qualRaw(qB.id)];          // 110 / 110
      tomb(LA,true);
      R.isoAfter=[api.qualRaw(qA.id),api.qualRaw(qB.id)];         // 0 / 110
      R.isoCount=[api.qualLevelCount(qA.id),api.qualLevelCount(qB.id)]; // 0 / 1
      R.isoCompo=[api.qualOldComposition(qA.id).total,api.qualOldComposition(qB.id).total]; // 0 / 120
      R.isoTrend=[lastOf(api.qualTrendData(30),qA.id),lastOf(api.qualTrendData(30),qB.id)]; // 0 / 110
      tomb(LA,false);
      R.isoRestore=[api.qualRaw(qA.id),api.qualRaw(qB.id)];       // 110 / 110
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ⑥ 页面接线：quality 页卡片值与关联关卡数同步（无脏值）=====
  function uiChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var q=mkQ('__p22ui');
      var L=mkLevel({qualityId:q.id,status:'done',achievedAt:td});
      mkTask({levelId:L.id,completedAt:td});                // 继承 10
      mkTask({qualityId:q.id,completedAt:td});              // 直挂 10
      goto('quality','attrs');
      var card=function(){return $('#ntPage .mcard[data-id="'+q.id+'"]')};
      R.cardShown=!!card();
      R.valueBase=tx($('.v',card()||document.createElement('div')));      // '120'
      R.rawBase=String(api.qualRaw(q.id));
      R.subBase=tx($('.s',card()||document.createElement('div')));        // 含「关联关卡 1 个」
      R.hasCountBase=(R.subBase.indexOf('关联关卡 1 个')>=0);
      tomb(L,true);
      goto('quality','attrs');
      R.valueTomb=tx($('.v',card()||document.createElement('div')));      // '10'
      R.rawTomb=String(api.qualRaw(q.id));
      R.subTomb=tx($('.s',card()||document.createElement('div')));
      R.hasCountTomb=(R.subTomb.indexOf('关联关卡 0 个')>=0);
      R.valueMatchesRaw=(R.valueBase===R.rawBase&&R.valueTomb===R.rawTomb);
      R.pageBad=badTokens($('#ntPage'));
      R.hasTrend=(tx($('#ntPage')).indexOf('历史趋势（近 30 天）')>=0);
      tomb(L,false);
      goto('quality','attrs');
      R.valueRestore=tx($('.v',card()||document.createElement('div')));   // '120'
      R.hasCountRestore=(tx($('.s',card()||document.createElement('div'))).indexOf('关联关卡 1 个')>=0);
    }finally{unsnap(sv)}
    return R;
  }

  window.__port22probe={
    rawChecks:rawChecks,
    countChecks:countChecks,
    compoChecks:compoChecks,
    trendChecks:trendChecks,
    boundaryChecks:boundaryChecks,
    uiChecks:uiChecks
  };
})();
