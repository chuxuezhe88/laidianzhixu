// _qa/port24_probe.js —— 【2026-10-21】第十一批·追补探针：适用日「法定工作日 / 非法定工作日」
// 口径：① 选项（ROUTINE_DAYS 六档 / 下拉 / hint / 空列表 hint）；② isStatutoryWorkday 显式日期 + 全年扫描；
//   ③ routineApplies 两新档 + 旧档语义不变 + date 参数；④ 与 routineDueCount / routineSlotForHabit / 渲染联动。
// ⚠️ 独立 oracle：本文件**自带**一份 2026 放假安排与「周一至周五」规则（不复用应用的常量/函数），
//    以免「断言与被测代码同源」→ 源码写错时两边一起错，断言假绿。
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

  // ===== 独立 oracle（与被测代码不同源）=====
  var HOLI=['2026-01-01','2026-01-02','2026-01-03',
    '2026-02-15','2026-02-16','2026-02-17','2026-02-18','2026-02-19','2026-02-20','2026-02-21','2026-02-22','2026-02-23',
    '2026-04-04','2026-04-05','2026-04-06',
    '2026-05-01','2026-05-02','2026-05-03','2026-05-04','2026-05-05',
    '2026-06-19','2026-06-20','2026-06-21',
    '2026-09-25','2026-09-26','2026-09-27',
    '2026-10-01','2026-10-02','2026-10-03','2026-10-04','2026-10-05','2026-10-06','2026-10-07'];
  var WORK=['2026-01-04','2026-02-14','2026-02-28','2026-05-09','2026-09-20','2026-10-10'];
  function inSet(arr,v){return arr.indexOf(v)>=0}
  function ymdOf(d){
    function p2(n){return (n<10?'0':'')+n}
    return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
  }
  function daysOf(year){
    var out=[],d=new Date(year,0,1);
    while(d.getFullYear()===year){out.push({s:ymdOf(d),wd:d.getDay()});d.setDate(d.getDate()+1)}
    return out;
  }
  // 独立判定：2026 走内置表；其他年份回落周一至周五
  function oracle(s){
    if(!s)return null;
    var wd=(function(){var p=String(s).split('-');return new Date(+p[0],+p[1]-1,+p[2]).getDay()})();
    if(s.slice(0,4)==='2026'){
      if(inSet(WORK,s))return true;
      if(inSet(HOLI,s))return false;
    }
    return wd>=1&&wd<=5;
  }

  // ===== 夹具：临时习惯 + 表 + 时段（零残留）=====
  function pad2(n){return (n<10?'0':'')+n}
  function nowMin(){var d=new Date();return d.getHours()*60+d.getMinutes()}
  function hmOf(m){m=((m%1440)+1440)%1440;return pad2(Math.floor(m/60))+':'+pad2(m%60)}
  function makeFixture(dayType){
    var api=A();
    var hb={id:api.uid(),name:'__qaStatHabit__',icon:'dumb',freq:'daily',levelId:'',
      startDate:api.todayStr(),target:1,unit:'次',note:'qa-fixture'};
    var pl={id:api.uid(),name:'__qaStatPlan__',dayType:dayType,note:'qa-fixture'};
    var st=nowMin()-1;if(st<0)st=0;                 // 已到点（00:00 时取 00:00）
    var en=Math.min(st+30,23*60+59);
    var it={id:api.uid(),planId:pl.id,startTime:hmOf(st),endTime:hmOf(en),
      title:'__qaStatItem__',habitId:hb.id,note:'qa-fixture'};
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
  function cardTextOfPlan(planId){
    var cards=$$('#ntPage .rt-plan'),out=null;
    cards.forEach(function(c){
      var h=$('.rt-head',c);
      if(h&&h.getAttribute('data-id')===planId)out=tx(c);
    });
    return out;
  }

  // ===== ① 选项 / 下拉 / hint =====
  function optionChecks(){
    var api=A(),R={};
    R.days=(api.ROUTINE_DAYS||[]).slice();
    // 新建/编辑弹窗里的「适用日」下拉
    var p={id:api.uid(),name:'__qaOptPlan__',dayType:'法定工作日',note:'qa-fixture'};
    api.data.routine.plans.push(p);
    try{
      api.openRecord('routineplan',p.id);
      var sel=$('#detailPanel select[data-pf="dayType"]');
      R.hasSel=!!sel;
      R.opts=sel?$$('option',sel).map(function(o){return o.value}):[];
      R.optTexts=sel?$$('option',sel).map(tx):[];
      R.selValue=sel?sel.value:null;
      R.dirty=badTokens($('#detailPanel'));
      // 下拉可切换：改成「非法定工作日」后回读（证明 option 真可选中，不是死文本）
      if(sel){
        sel.value='非法定工作日';
        R.switchVal=sel.value;
      }
      api.closeModal();
      api.ui.sel=null;api.ui.detail=null;
    }finally{
      for(var i=api.data.routine.plans.length-1;i>=0;i--){
        if(api.data.routine.plans[i].id===p.id)api.data.routine.plans.splice(i,1);
      }
      api.refreshAll();
    }
    // 作息页 hint（页面上可能有多条 .hint，取「含 2026」的那条）
    goto('routine','rplans');
    R.hints=$$('#ntPage .hint').map(tx);
    R.hint=(R.hints.filter(function(h){return h.indexOf('2026')>=0})[0])||'';
    R.pageBad=badTokens($('#ntPage'));
    // 空列表时 hint 仍须出现（早退分支不能吃掉 hint）
    var saved=api.data.routine.plans;
    try{
      api.data.routine.plans=[];
      api.refreshAll();
      R.emptyText=tx($('#ntPage'));
      R.emptyHints=$$('#ntPage .hint').map(tx);
      R.emptyHint=(R.emptyHints.filter(function(h){return h.indexOf('2026')>=0})[0])||'';
      R.emptyBad=badTokens($('#ntPage'));
    }finally{
      api.data.routine.plans=saved;
      api.refreshAll();
    }
    return R;
  }

  // ===== ② isStatutoryWorkday =====
  function statChecks(){
    var api=A(),R={};
    R.d={};
    ['2026-10-22','2026-10-24','2026-10-10','2026-10-01','2026-10-04',
     '2026-01-04','2026-02-15','2026-02-14','2026-02-28','2026-05-09','2026-09-20',
     '2026-04-04','2026-05-01','2026-06-19','2026-09-25','2026-01-01','2026-12-31',
     '2027-03-05','2027-03-06'].forEach(function(d){R.d[d]=api.isStatutoryWorkday(d)});
    // 2026 全年逐日比对 oracle
    var y26=daysOf(2026),diff=[],weekendTrue=[],weekdayFalse=[];
    y26.forEach(function(x){
      var got=api.isStatutoryWorkday(x.s),exp=oracle(x.s);
      if(got!==exp)diff.push({d:x.s,got:got,exp:exp});
      if((x.wd===0||x.wd===6)&&got===true)weekendTrue.push(x.s);
      if(x.wd>=1&&x.wd<=5&&got===false)weekdayFalse.push(x.s);
    });
    R.y2026Days=y26.length;
    R.y2026Diff=diff.slice(0,6);
    R.y2026DiffN=diff.length;
    R.weekendTrue=weekendTrue;
    R.weekdayFalse=weekdayFalse;
    R.weekdayFalseExpect=HOLI.filter(function(d){
      var p=d.split('-');var wd=new Date(+p[0],+p[1]-1,+p[2]).getDay();
      return wd>=1&&wd<=5;                       // 节假日中落在周一至周五的那些
    });
    // 两份内置表逐日判定（集合口径：节假日全休 / 调休全上班）
    R.holiBad=HOLI.filter(function(d){return api.isStatutoryWorkday(d)!==false});
    R.workBad=WORK.filter(function(d){return api.isStatutoryWorkday(d)!==true});
    R.holiN2=HOLI.length;R.workN2=WORK.length;
    // 【v86·2026-11-16】2027 已内置年表 → 「无表回落」的样本年改用 2028（仍无表）。
    //   原来这里扫 2027，补表后必然从 0 差异变成 23 差异 —— 不是回归，是断言样本过期。
    var diff28=[];
    daysOf(2028).forEach(function(x){
      var got=api.isStatutoryWorkday(x.s),exp=(x.wd>=1&&x.wd<=5);
      if(got!==exp)diff28.push({d:x.s,got:got});
    });
    R.y2028DiffN=diff28.length;
    R.y2028Diff=diff28.slice(0,4);
    // 反向守卫：2027 必须**不再是**纯回落 —— 差异天数应恰为 18（落在工作日的节假日）+ 5（落在周末的调休）
    var off27=0;
    daysOf(2027).forEach(function(x){
      if(api.isStatutoryWorkday(x.s)!==(x.wd>=1&&x.wd<=5))off27++;
    });
    R.y2027OffN=off27;
    // 空参 / null / undefined / 乱码 → 取今天，且必须是布尔、无 NaN
    R.today=api.todayStr();
    R.oracleToday=oracle(R.today);
    R.noArg=api.isStatutoryWorkday();
    R.noArgType=typeof R.noArg;
    R.nullArg=api.isStatutoryWorkday(null);
    R.emptyArg=api.isStatutoryWorkday('');
    R.undefArg=api.isStatutoryWorkday(undefined);
    R.badArg=(function(){
      try{var v=api.isStatutoryWorkday('oops');return {t:typeof v,v:String(v)}}
      catch(e){return {err:e.message}}
    })();
    // 三份内置表规模（应用侧与 oracle 侧对齐）
    R.holiN=HOLI.length;R.workN=WORK.length;
    return R;
  }

  // ===== ③ routineApplies =====
  function appliesChecks(){
    var api=A(),R={};
    function ap(dt,d){return api.routineApplies({dayType:dt},d)}
    R.d={};
    ['2026-10-22','2026-10-24','2026-10-10','2026-10-01','2026-02-15','2026-10-04'].forEach(function(d){
      R.d[d]={legal:ap('法定工作日',d),illegal:ap('非法定工作日',d)};
    });
    // 2026 全年：法定 = oracle，非法定 = !oracle
    var lDiff=0,iDiff=0;
    daysOf(2026).forEach(function(x){
      var exp=oracle(x.s);
      if(ap('法定工作日',x.s)!==exp)lDiff++;
      if(ap('非法定工作日',x.s)!==!exp)iDiff++;
    });
    R.legalYearDiff=lDiff;R.illegalYearDiff=iDiff;
    // 旧档语义不变（只看周几）
    R.l1010work=ap('工作日','2026-10-10');     // 周六调休上班 → 旧档不认 → false
    R.l1010weekend=ap('周末','2026-10-10');    // 周六 → true
    R.l1022work=ap('工作日','2026-10-22');     // 周四 → true
    R.l1001work=ap('工作日','2026-10-01');     // 国庆周四 → 旧档 true（不识别节假日）
    R.l1001weekend=ap('周末','2026-10-01');    // 周四 → false
    R.l1004weekend=ap('周末','2026-10-04');    // 国庆周日 → true
    R.l0215work=ap('工作日','2026-02-15');     // 春节周日 → false
    R.l0110work=ap('工作日','2027-03-05');     // 回落年份周五 → true
    R.l0110weekend=ap('周末','2027-03-06');    // 回落年份周六 → true
    // 其余档
    R.dailyDated=ap('每天','2026-10-24');
    R.dailyNoDate=api.routineApplies({dayType:'每天'});
    R.emptyDated=ap('','2026-10-24');
    R.customDated=ap('自定义','2026-10-22');
    R.unknownDated=ap('不存在','2026-10-24');
    R.nullPlan=(function(){try{return api.routineApplies(null)}catch(e){return 'THROW:'+e.message}})();
    // date 参数：不传 = 今天；传了必须用传入值（不能偷偷用今天）
    R.noDateLegal=api.routineApplies({dayType:'法定工作日'});
    R.noDateIllegal=api.routineApplies({dayType:'非法定工作日'});
    R.noDateWork=api.routineApplies({dayType:'工作日'});
    R.today=api.todayStr();
    R.todayWd=new Date().getDay();
    R.oracleToday=oracle(R.today);
    return R;
  }

  // ===== ④ 与徽标 / 习惯时段 / 渲染联动 =====
  function wiringChecks(){
    var api=A(),R={};
    goto('routine','rplans');
    R.base=api.routineDueCount();
    // 【v86】夹具自适应：原来写死「法定工作日表今天适用」，但今天是不是法定工作日
    //   取决于跑测试的那一天（周末 / 节假日就跑不了）—— 实测周日必崩 7 条。
    //   改成先判今天，再决定哪一档当「适用档」、哪一档当「不适用档」。断言口径不变：
    //   一档必须适用、另一档必须不适用。
    R.today=api.todayStr();
    R.legalToday=api.isStatutoryWorkday(R.today);
    R.applyType=R.legalToday?'法定工作日':'非法定工作日';
    R.skipType=R.legalToday?'非法定工作日':'法定工作日';
    // A. 适用档：今天适用 → 到点未打卡计入
    var fx=makeFixture(R.applyType);
    try{
      api.refreshAll();
      R.dueLegal=api.routineDueCount();
      var slot=api.routineSlotForHabit(fx.hb.id);
      R.slotLegal=slot?slot.startTime:null;
      R.slotLegalOk=!!slot&&slot.planId===fx.pl.id;
      goto('routine','rplans');
      R.cardLegal=cardTextOfPlan(fx.pl.id);
      R.cardLegalToday=(R.cardLegal||'').indexOf('今日适用')>=0;
      R.badLegal=badTokens($('#ntPage'));
      // B. 同一夹具改成不适用档 → 今天不适用 → 不计入
      fx.pl.dayType=R.skipType;
      api.refreshAll();
      R.dueIllegal=api.routineDueCount();
      R.slotIllegal=api.routineSlotForHabit(fx.hb.id)?'HIT':null;
      goto('routine','rplans');
      R.cardIllegal=cardTextOfPlan(fx.pl.id);
      R.cardIllegalToday=(R.cardIllegal||'').indexOf('今日适用')>=0;
      R.badIllegal=badTokens($('#ntPage'));
    }finally{
      killFixture(fx);
      R.afterClean=api.routineDueCount();
      R.cleaned=(api.data.habit.defs.filter(function(h){return h.name==='__qaStatHabit__'}).length===0)&&
        (api.data.routine.plans.filter(function(p){return p.name==='__qaStatPlan__'}).length===0)&&
        (api.data.routine.items.filter(function(it){return it.title==='__qaStatItem__'}).length===0);
    }
    return R;
  }

  window.__port24probe={
    optionChecks:optionChecks,
    statChecks:statChecks,
    appliesChecks:appliesChecks,
    wiringChecks:wiringChecks,
    oracle:oracle
  };
})();
