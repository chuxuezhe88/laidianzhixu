// _qa/port20_probe.js —— 【2026-10-19】第十三批探针：素质 v2（六档 / 无底分）+ 每日行动力（8 番茄门槛）
// 口径：
//   ① 六档边界算术（0/999/1000/1999/2000/2999/3000/3999/4000/4999/5000/9999 + 容错入参）；
//   ② 计分：任务 10 / 关卡 100；直挂与继承互斥不双计；同一任务只计一次；习惯打卡不计分；
//   ③ 每日门槛：当天 8 条 pomodoro 正常计分、9 条 → 当天完成的 task/level 均不计分、删 1 条即恢复；
//      空 completedAt/achievedAt（老数据）照计分；pomoCountOn 不计墓碑；
//   ④ 完成日期四条写入路径（setDone / completeDue / 看板 adv / onChange）；
//   ⑤ 展示层：quality 页首「今日行动力 X / 8」、超限红字、属性卡档位、list 表头、focus X/8、
//      概览四项、recordChips 三枚、弹窗派生行、全站无「奖励值」；结局门槛文案与 endingProgress。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
// ⚠️ 所有构造数据必须在同一函数内清理干净（splice / 墓碑还原），否则污染后续断言。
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
  function find(arr,id){var r=null;arr.forEach(function(x){if(x&&x.id===id)r=x});return r}
  function rows(){return $$('#ntPage .nt-tbl tbody tr.row')}
  function heads(){return $$('#ntPage .nt-tbl thead th').map(tx)}
  function fireChange(el,val){
    el.value=val;
    var ev;
    if(typeof Event==='function')ev=new Event('change',{bubbles:true});
    else{ev=document.createEvent('Event');ev.initEvent('change',true,false)}
    el.dispatchEvent(ev);
  }
  function clickAdv(kind,id){
    var b=$('#ntPage [data-act="adv"][data-kind="'+kind+'"][data-id="'+id+'"]');
    if(!b)return false;
    b.click();
    return true;
  }
  // 用「临时 select + data-pf」驱动 onChange（等价于详情面板改下拉，走同一条链路）
  function changeStatus(ds,id,val){
    var api=A();
    api.ui.sel={ds:ds,id:id};
    var el=document.createElement('input');
    el.setAttribute('data-pf','status');
    el.style.display='none';
    document.body.appendChild(el);
    fireChange(el,val);
    document.body.removeChild(el);
    api.ui.sel=null;
    return el.value;
  }

  // ===== ① 六档边界算术（纯函数，不动数据）=====
  function tierChecks(){
    var api=A(),R={};
    R.tiers=api.QUAL_TIERS?api.QUAL_TIERS.slice():null;
    R.idx={};
    [0,999,1000,1999,2000,2999,3000,3999,4000,4999,5000,9999].forEach(function(v){R.idx[v]=api.qualTierIndex(v)});
    R.rank={};
    [0,999,1000,1999,2000,4000,4999,5000,9999].forEach(function(v){R.rank[v]=api.qualRank(v)});
    R.gap={};
    [0,999,1000,1999,2500,4999,5000,9999].forEach(function(v){R.gap[v]=api.qualNextGap(v)});
    R.prog={
      v0:api.qualTierProgress(0),
      v999:api.qualTierProgress(999),
      v1500:api.qualTierProgress(1500),
      v4999:api.qualTierProgress(4999),
      v5000:api.qualTierProgress(5000),
      v9999:api.qualTierProgress(9999)
    };
    // 容错入参：负数 / null / 字符串 / undefined 一律落回 D（不抛错、不产生 NaN 档）
    R.tolerant={
      neg:api.qualRank(-1),
      zero:api.qualRank(0),
      nul:api.qualRank(null),
      nan:api.qualRank('abc'),
      und:api.qualRank(undefined),
      progNaN:api.qualTierProgress('abc'),
      gapNaN:api.qualNextGap('abc')
    };
    return R;
  }

  // ===== ② 计分：任务 10 / 关卡 100 / 习惯不计分 / 不双计 =====
  function scoreChecks(){
    var api=A(),R={};
    var q1=api.uid(),q2=api.uid(),lvId=api.uid();
    var tids=[api.uid(),api.uid(),api.uid()];
    api.dsList('quality').push({id:q1,name:'__p20q1',source:''});
    api.dsList('quality').push({id:q2,name:'__p20q2',source:''});
    api.dsList('level').push({id:lvId,name:'__p20lv',status:'doing',qualityId:q1,
      startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',achievedAt:'',note:''});
    tids.forEach(function(id,i){
      api.dsList('task').push({id:id,title:'__p20t'+i,status:'已完成',priority:'P2',due:'',
        levelId:lvId,qualityId:'',completedAt:'',monthlyIds:[],note:''});
    });
    api.refreshAll();
    R.rawThreeTasks=api.qualRaw(q1);                 // 3 × 10 = 30（completedAt 空 → 过 credit 门）
    R.rawQ2Base=api.qualRaw(q2);                     // 0
    // 关卡通关 → +100
    var lv=find(api.dsList('level'),lvId);
    lv.status='done';lv.achievedAt='';
    api.refreshAll();
    R.rawPlusLevel=api.qualRaw(q1);                  // 130
    R.sumTotal=api.qualTotal();
    // 直挂：把一条任务直挂 q2 → q1 减 10、q2 加 10（净不变、不双计）
    var t0=find(api.dsList('task'),tids[0]);
    t0.qualityId=q2;
    api.refreshAll();
    R.rawAfterDirectQ1=api.qualRaw(q1);              // 120
    R.rawAfterDirectQ2=api.qualRaw(q2);              // 10
    R.pairSum=api.qualRaw(q1)+api.qualRaw(q2);       // 130（同一任务只计一次）
    // 习惯打卡：加一条今天的 log → qualRaw 完全不变（打卡不计分）
    var hb=api.dsList('habit')[0];
    var logId=api.uid();
    if(hb){
      api.dsList('habitlog').push({id:logId,habitId:hb.id,date:api.todayStr(),done:true,note:''});
      api.refreshAll();
    }
    R.hasHabit=!!hb;
    R.rawAfterHabit=api.qualRaw(q1);                 // 仍 120
    R.qualTotalAfterHabit=api.qualTotal();
    // 清理（倒序 splice + 重置直挂）
    t0.qualityId='';
    var tasks=api.dsList('task');
    for(var i=tasks.length-1;i>=0;i--){if(tids.indexOf(tasks[i].id)>=0)tasks.splice(i,1)}
    var lvs=api.dsList('level');
    for(var j=lvs.length-1;j>=0;j--){if(lvs[j].id===lvId)lvs.splice(j,1)}
    var qs=api.dsList('quality');
    for(var k=qs.length-1;k>=0;k--){if(qs[k].id===q1||qs[k].id===q2)qs.splice(k,1)}
    if(hb){
      var logs=api.dsList('habitlog');
      for(var n=logs.length-1;n>=0;n--){if(logs[n].id===logId)logs.splice(n,1)}
    }
    api.refreshAll();
    R.cleaned=(find(api.dsList('task'),tids[0])===null)&&(find(api.dsList('level'),lvId)===null)&&(find(api.dsList('quality'),q1)===null);
    return R;
  }

  // ===== ③ 每日行动力门槛（8 / 9 边界、删记录恢复、墓碑、空日期豁免）=====
  function gateChecks(){
    var api=A(),R={};
    var td=api.todayStr();
    var qId=api.uid(),lvId=api.uid(),tId=api.uid();
    api.dsList('quality').push({id:qId,name:'__p20gq',source:''});
    api.dsList('level').push({id:lvId,name:'__p20glv',status:'done',qualityId:qId,
      startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',achievedAt:td,note:''});
    api.dsList('task').push({id:tId,title:'__p20gt',status:'已完成',priority:'P2',due:'',
      levelId:lvId,qualityId:'',completedAt:td,monthlyIds:[],note:''});
    api.refreshAll();
    R.baseCount=api.pomoCountOn(td);
    // 补到当天恰 8 条
    var added=[];
    for(var i=api.pomoCountOn(td);i<8;i++){
      var id=api.uid();
      api.dsList('pomodoro').push({id:id,date:td,minutes:25,actionId:'',habitlogId:'',note:'__p20gate'});
      added.push(id);
    }
    api.refreshAll();
    R.count8=api.pomoCountOn(td);                    // 8
    R.overAt8=api.dayOverCap(td);                    // false（8 个仍计分）
    R.creditAt8=api.creditOnDate(td);                // true
    R.rawAt8=api.qualRaw(qId);                       // 110（10 + 100）
    // 加到第 9 条 → 当天完成的任务与关卡都不计分
    var rec9=api.uid();
    api.dsList('pomodoro').push({id:rec9,date:td,minutes:25,actionId:'',habitlogId:'',note:'__p20gate'});
    api.refreshAll();
    R.count9=api.pomoCountOn(td);                    // 9
    R.overAt9=api.dayOverCap(td);                    // true
    R.creditAt9=api.creditOnDate(td);                // false
    R.rawOverCap=api.qualRaw(qId);                   // 0
    // 空完成日期（老数据）不受门槛影响：超限态下新加一条 completedAt='' 的任务 → 仍计 10
    var tEmpty=api.uid();
    api.dsList('task').push({id:tEmpty,title:'__p20gempty',status:'已完成',priority:'P2',due:'',
      levelId:lvId,qualityId:'',completedAt:'',monthlyIds:[],note:''});
    api.refreshAll();
    R.rawOverCapEmptyDate=api.qualRaw(qId);          // 10（仅空日期任务计分）
    // 移除该老数据任务，回到「只有被门槛拦下的 10+100」
    var et=find(api.dsList('task'),tEmpty);
    if(et){var tasks0=api.dsList('task');tasks0.splice(tasks0.indexOf(et),1)}
    api.refreshAll();
    // 删掉第 9 条 → 立刻恢复
    var pomos=api.dsList('pomodoro');
    for(var j=pomos.length-1;j>=0;j--){if(pomos[j].id===rec9)pomos.splice(j,1)}
    api.refreshAll();
    R.countAfterDel=api.pomoCountOn(td);             // 8
    R.rawRestored=api.qualRaw(qId);                  // 110
    // 墓碑不计入（把补的第 1 条打墓碑 → 7）
    var tombId=added[0];
    if(tombId){
      var tp=find(api.dsList('pomodoro'),tombId);
      if(tp)tp.deletedAt='qa';
      api.refreshAll();
    }
    R.hasTombTarget=!!tombId;
    R.countWithTomb=api.pomoCountOn(td);             // 7
    R.creditWithTomb=api.creditOnDate(td);           // true
    // 清理：还原墓碑 + 删掉本段新增的全部番茄/任务/关卡/属性
    var tp2=find(api.dsList('pomodoro'),tombId);
    if(tp2)tp2.deletedAt='';
    pomos=api.dsList('pomodoro');
    for(var k=pomos.length-1;k>=0;k--){if(added.indexOf(pomos[k].id)>=0)pomos.splice(k,1)}
    var tasks=api.dsList('task');
    for(var m=tasks.length-1;m>=0;m--){if(tasks[m].id===tId||tasks[m].id===tEmpty)tasks.splice(m,1)}
    var lvs=api.dsList('level');
    for(var n=lvs.length-1;n>=0;n--){if(lvs[n].id===lvId)lvs.splice(n,1)}
    var qs=api.dsList('quality');
    for(var p=qs.length-1;p>=0;p--){if(qs[p].id===qId)qs.splice(p,1)}
    api.refreshAll();
    R.cleaned=api.pomoCountOn(td)===R.baseCount;
    return R;
  }

  // ===== ④ 完成日期四条写入路径 =====
  function dateChecks(){
    var api=A(),R={};
    var td=api.todayStr();
    var lvId=api.uid();
    api.dsList('level').push({id:lvId,name:'__p20dlv',status:'plan',qualityId:'',
      startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',achievedAt:'',note:''});
    // 路径①：setDone（勾选框）
    var t1=api.uid();
    api.dsList('task').push({id:t1,title:'__p20d1',status:'待开始',priority:'P2',due:'',
      levelId:'',qualityId:'',completedAt:'',monthlyIds:[],note:''});
    api.refreshAll();
    var r1=find(api.dsList('task'),t1);
    api.setDone('task',r1,true);
    R.setDoneOn={status:r1.status,completedAt:r1.completedAt};
    api.setDone('task',r1,false);
    R.setDoneOff={status:r1.status,completedAt:r1.completedAt};
    // 路径②：completeDue（今日到期任务）
    var t2=api.uid();
    api.dsList('task').push({id:t2,title:'__p20d2',status:'待开始',priority:'P2',due:td,
      levelId:'',qualityId:'',completedAt:'',monthlyIds:[],note:''});
    api.refreshAll();
    api.completeDue('task',t2);
    var r2=find(api.dsList('task'),t2);
    R.completeDue={status:r2.status,completedAt:r2.completedAt};
    // 路径③：看板 adv（task 待开始 → 进行中 → 已完成）
    var t3=api.uid();
    api.dsList('task').push({id:t3,title:'__p20d3',status:'待开始',priority:'P2',due:'',
      levelId:'',qualityId:'',completedAt:'',monthlyIds:[],note:''});
    api.refreshAll();
    goto('task','board');
    R.advTaskBtn1=clickAdv('task',t3);
    var r3=find(api.dsList('task'),t3);
    R.advTaskMid={status:r3.status,completedAt:r3.completedAt};
    R.advTaskBtn2=clickAdv('task',t3);
    var r3b=find(api.dsList('task'),t3);
    R.advTaskDone={status:r3b.status,completedAt:r3b.completedAt};
    // 路径③：看板 adv（level plan → doing → done）
    goto('level','board');
    R.advLevelBtn1=clickAdv('level',lvId);
    var lv=find(api.dsList('level'),lvId);
    R.advLevelMid={status:lv.status,achievedAt:lv.achievedAt};
    R.advLevelBtn2=clickAdv('level',lvId);
    var lvb=find(api.dsList('level'),lvId);
    R.advLevelDone={status:lvb.status,achievedAt:lvb.achievedAt};
    // 路径④：onChange（详情面板改状态）
    changeStatus('task',t1,'已完成');
    var o1=find(api.dsList('task'),t1);
    R.onChangeTaskOn={status:o1.status,completedAt:o1.completedAt};
    changeStatus('task',t1,'待开始');
    var o2=find(api.dsList('task'),t1);
    R.onChangeTaskOff={status:o2.status,completedAt:o2.completedAt};
    changeStatus('level',lvId,'plan');
    var l1=find(api.dsList('level'),lvId);
    R.onChangeLevelOff={status:l1.status,achievedAt:l1.achievedAt};
    changeStatus('level',lvId,'done');
    var l2=find(api.dsList('level'),lvId);
    R.onChangeLevelOn={status:l2.status,achievedAt:l2.achievedAt};
    // 清理
    var tasks=api.dsList('task');
    [t1,t2,t3].forEach(function(id){
      for(var i=tasks.length-1;i>=0;i--){if(tasks[i].id===id)tasks.splice(i,1)}
    });
    var lvs=api.dsList('level');
    for(var j=lvs.length-1;j>=0;j--){if(lvs[j].id===lvId)lvs.splice(j,1)}
    api.ui.sel=null;
    goto('home','acttoday');
    R.cleaned=find(api.dsList('task'),t3)===null&&find(api.dsList('level'),lvId)===null;
    return R;
  }

  // ===== ⑤ 展示层：结构 / 页首 / 表头 / 卡片 / focus / 概览 / 弹窗 =====
  function uiChecks(){
    var api=A(),R={};
    var td=api.todayStr();
    // home 只剩 3 个标签且无「角色状态」
    goto('home','acttoday');
    R.homeTabs=$$('#ntPage .nt-vtab').map(tx);
    var home=null;api.PAGES.forEach(function(p){if(p.id==='home')home=p});
    R.homeKeys=home?home.views.map(function(v){return v.key}):[];
    R.cnt=pomoCountOnSafe();
    // quality 页首
    goto('quality','attrs');
    var qtext=tx($('#ntPage'));
    R.qualHeader=(function(){
      var h=$('#ntPage .page-primary p.hint');
      return h?tx(h):'';
    })();
    R.qualText=qtext;
    R.qualHasAction= qtext.indexOf('今日行动力')>=0;
    R.qualHasCap= qtext.indexOf('/ '+api.POMO_CAP+' 番茄')>=0;
    R.qualHasTop= qtext.indexOf('最高档位')>=0;
    R.qualBad=badTokens($('#ntPage'));
    // 属性卡
    R.cardCount=$$('#ntPage .mcard').length;
    R.qualCount=api.dsList('quality').length;
    R.card0=(function(){var c=$$('#ntPage .mcard')[0];return c?tx(c):''})();
    R.card0RankPill=!!(function(){var c=$$('#ntPage .mcard')[0];return c&&c.querySelector('.pill')})();
    R.card0Rank=(function(){
      var qq=api.dsList('quality')[0];
      return qq?api.qualRank(api.qualValue(qq)):null;
    })();
    // list 表头
    goto('quality','list');
    R.qualHeads=heads();
    R.qualRows=rows().length;
    R.listBad=badTokens($('#ntPage'));
    // focus X / 8
    goto('focus','timer');
    R.focusText=tx($('#ntPage'));
    R.focusHasCap=R.focusText.indexOf('/ '+api.POMO_CAP+' 个番茄')>=0;
    R.focusBad=badTokens($('#ntPage'));
    // task / level 表无「奖励值」列
    goto('task','tasks');
    R.taskHeads=heads();
    R.taskBad=badTokens($('#ntPage'));
    goto('level','list');
    R.levelHeads=heads();
    // 概览四项（quality）
    R.ov=api.overviewMetrics('quality').map(function(x){return x.k});
    // recordChips 三枚
    var q0=api.dsList('quality')[0];
    R.chips=q0?api.recordChips('quality',q0):'';
    R.chipsHasReward=String(R.chips).indexOf('奖励值')>=0;
    // 弹窗派生行（档位 / 总分 / 距下一档 / 关联关卡；无奖励值）
    R.dlgRows=[];
    R.dlgBad=[];
    if(q0){
      api.openRecord('quality',q0.id);
      var sc=$('#detailPanel');
      R.dlgRows=$$('.nprow',sc).map(function(r){
        var k=r.querySelector('.npk'),v=r.querySelector('.npv');
        return [tx(k),tx(v)];
      });
      R.dlgBad=badTokens(sc);
      api.closeModal();
    }
    // 超限：补到 9 条 → 页首红字
    var added=[];
    for(var i=api.pomoCountOn(td);i<9;i++){
      var id=api.uid();
      api.dsList('pomodoro').push({id:id,date:td,minutes:25,actionId:'',habitlogId:'',note:'__p20ui'});
      added.push(id);
    }
    api.refreshAll();
    goto('quality','attrs');
    R.overCount=api.pomoCountOn(td);
    R.overHeader=(function(){var h=$('#ntPage .page-primary p.hint');return h?tx(h):''})();
    R.overHint=R.overHeader.indexOf('今日已超限')>=0;
    R.overRed=!!$('#ntPage .page-primary p.hint span[style*="color"]');
    goto('focus','timer');
    R.focusOverText=tx($('#ntPage'));
    // 清理
    var pomos=api.dsList('pomodoro');
    for(var j=pomos.length-1;j>=0;j--){if(added.indexOf(pomos[j].id)>=0)pomos.splice(j,1)}
    api.refreshAll();
    R.cleaned=api.pomoCountOn(td)===R.cnt;
    goto('home','acttoday');
    return R;

    function pomoCountOnSafe(){return api.pomoCountOn(td)}
  }

  // ===== ⑥ 结局：门槛文案引用常量 + endingProgress 仍可算 =====
  function endingChecks(){
    var api=A(),R={};
    var f=null;
    api.dsFields('ending').forEach(function(x){if(x.key==='qualityReqs')f=x});
    R.hasField=!!f;
    R.label=f?f.label:null;
    R.labelHasTask10=f?(f.label.indexOf('任务'+api.QUAL_WEIGHT.task)>=0):false;
    R.labelHasLevel100=f?(f.label.indexOf('关卡'+api.QUAL_WEIGHT.level)>=0):false;
    R.weight=api.QUAL_WEIGHT;
    var e=api.dsList('ending')[0];
    R.hasEnding=!!e;
    try{
      var p=e?api.endingProgress(e):null;
      R.prog=p?{total:p.total,pct:p.pct,reqs:p.reqs,reqHit:p.reqHit}:null;
      R.progOk=!!p&&typeof p.pct==='number'&&isFinite(p.pct)&&typeof p.total==='number';
      R.progNoNaN=!!p&&String(p.pct).indexOf('NaN')<0;
    }catch(err){R.progErr=err.message}
    return R;
  }

  window.__port20probe={
    tierChecks:tierChecks,
    scoreChecks:scoreChecks,
    gateChecks:gateChecks,
    dateChecks:dateChecks,
    uiChecks:uiChecks,
    endingChecks:endingChecks
  };
})();
