// _qa/port4_probe.js —— 第四批「奖励值 / 素质口径 / 仪表盘」功能探针
// ⚠️ 记录编辑器默认在 #detailPanel（滴答二期）；标量字段带 data-pf，tags 字段是 .nchip[data-key]。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(sel,root){return (root||document).querySelector(sel)}
  function $$(sel,root){return Array.prototype.slice.call((root||document).querySelectorAll(sel))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function goto(pid,vkey){
    var api=A();
    api.setPage(pid);api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }
  function derivedPairs(ds,id){
    var api=A();
    api.openRecord(ds,id);
    var sc=$('#detailPanel');
    var rows=$$('.nprow',sc).map(function(r){
      var k=r.querySelector('.npk'),v=r.querySelector('.npv');
      return [tx(k),tx(v)];
    });
    var bad=badTokens(sc);
    api.closeModal();
    return {rows:rows,bad:bad};
  }
  function findPair(rows,label){var hit=null;rows.forEach(function(r){if(r[0]===label)hit=r});return hit}

  // ---------- ① 素质口径三连（核心 · 任务 10 分 / 关卡 100 分） ----------
  function qualRuleChecks(){
    var api=A(),R={};
    var q1=api.dsList('quality').filter(function(q){return !q._port4})[0];
    var q2=api.dsList('quality').filter(function(q){return q.id!==q1.id})[0];
    if(!q1||!q2)return {err:'need 2 quality'};
    R.q1={id:q1.id,name:q1.name};
    R.q2={id:q2.id,name:q2.name};
    // ① 新建 level 挂 q1 + 其下 task（未直挂、已完成）
    var lvId=api.uid(),tkId=api.uid();
    api.dsList('level').push({id:lvId,name:'__port4_level__',status:'doing',qualityId:q1.id,startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',achievedAt:'',note:''});
    api.dsList('task').push({id:tkId,title:'__port4_task__',status:'已完成',priority:'P1',due:'',levelId:lvId,qualityId:'',completedAt:'',monthlyIds:[],note:''});
    api.refreshAll();
    var base1=api.qualRaw(q1.id),base2=api.qualRaw(q2.id);
    R.step1={q1:base1,q2:base2};
    // 【素质 v2】任务权重 10（原 20）；关卡 100 不变。新 task 的 completedAt 为空 → 过 credit 门。
    R.step1Q1HasPlus10=(base1>=10);
    // 记录「不带新 task 时」的基线，便于精确比对增量
    // ② 把该 task 直挂 q2 → q1 减 10、q2 加 10（净不变、无双计）
    var tk=null;api.dsList('task').forEach(function(t){if(t.id===tkId)tk=t});
    tk.qualityId=q2.id;
    api.refreshAll();
    var after1=api.qualRaw(q1.id),after2=api.qualRaw(q2.id);
    R.step2={q1:after1,q2:after2};
    R.step2Q1Minus10=(after1===base1-10);
    R.step2Q2Plus10=(after2===base2+10);
    R.step2NetUnchanged=((after1+after2)===(base1+base2));
    R.step2NoDouble=(after1===base1-10&&after2===base2+10);
    // ③ 改成不存在的 id → 回落继承（q1 恢复 +10）
    tk.qualityId='__ghost_quality__';
    api.refreshAll();
    var after2b=api.qualRaw(q1.id),after2c=api.qualRaw(q2.id);
    R.step3={q1:after2b,q2:after2c};
    R.step3FallsBack=(after2b===base1);
    R.step3Q2Back=(after2c===base2);
    R.step3GhostNotCounted=((after2b+after2c)===(base1+base2));
    // 还原
    var lv=api.dsList('level'),ts=api.dsList('task');
    for(var i=lv.length-1;i>=0;i--){if(lv[i].id===lvId)lv.splice(i,1)}
    for(var j=ts.length-1;j>=0;j--){if(ts[j].id===tkId)ts.splice(j,1)}
    api.refreshAll();
    R.restored=(api.dsList('level').length===3&&api.dsList('task').length===3);
    return R;
  }

  // ---------- ② 仪表盘（5 视图） ----------
  function dashboardChecks(){
    var api=A(),R={};
    // 【2026-10-21·仪表盘 5 视图】删「临近目标日」，新增 本周行动/今日打卡/本周习惯。
    // 断言**五视图结构**（今日行动 / 今日到期任务 / 本周行动 / 今日打卡 / 本周习惯），顺序敏感。
    var host=goto('home','acttoday'),t=tx(host);
    R.homeKeys=[];R.homeLabels=[];
    api.PAGES.forEach(function(p){if(p.id==='home')p.views.forEach(function(v){
      R.homeKeys.push(v.key);R.homeLabels.push(v.label)})});
    R.homeHasFive=R.homeKeys.join(',')==='acttoday,taskdue,weekact,todaycheck,weekhabit';
    // 前三个是可编辑记录列表（带 ds）；后两个是只读聚合（不挂 ds，避免抢归属页）。
    R.homeHasDs=(function(){
      var ds=[],nod=[];
      api.PAGES.forEach(function(p){if(p.id!=='home')return;p.views.forEach(function(v){
        if(v.ds)ds.push(v.key);else nod.push(v.key)})});
      return ds.join(',')==='acttoday,taskdue,weekact'&&nod.join(',')==='todaycheck,weekhabit'})();
    // 【第八批·第三回】仪表盘「各模块摘要」瓷砖墙整套删除（页面入口在左侧导航，瓷砖是第二处）。
    //   原「瓷砖含 AI问答/复盘 且可点击进页」「desc 页数不写死」两组断言随对象作废，
    //   改为守**删除本身**：全站 0 张瓷砖 + 页面文本不再出现那段 desc。
    R.tileCount=$$('.summary-tile',host).length;
    R.tileCountGlobal=$$('.summary-tile').length;
    R.descHasSummary=t.indexOf('个页面的入口与当前状态')>=0;
    R.pageCount=api.PAGES.length;
    R.homeBad=badTokens($('#ntPage'));
    // 反向断言：删除的是瓷砖，不是仪表盘本身 —— 四视图与快速操作条都还在
    R.quickStripBtns=$$('#ntPage .dashboard-command-strip button').length;
    R.homeHasText=tx($('#ntPage')).length>200;
    return R;
  }

  // ---------- ④ 遍历 + 弹窗扫 ----------
  function traverseAll(){
    var api=A(),R={pages:0,views:0,bad:[]};
    (api.PAGES||[]).forEach(function(p){
      R.pages++;
      p.views.forEach(function(v){
        R.views++;
        try{api.setPage(p.id);api.ui.tab[p.id]=v.key;api.refreshAll()}catch(e){R.bad.push(p.id+'/'+v.key+':threw:'+e.message)}
        var b=badTokens($('#ntPage')||document.body);
        if(b.length)R.bad.push(p.id+'/'+v.key+':'+b.join(','));
      });
    });
    R.dirty=R.bad.length;
    return R;
  }
  function modalSweep(){
    var api=A(),R={ds:[],bad:[]};
    ((window.__qaApi2&&window.__qaApi2.schemaKeys)||[]).forEach(function(ds){
      var rec=null;
      try{rec=api.dsList(ds)[0]}catch(e){}
      if(!rec){R.ds.push(ds+':empty');return}
      try{
        api.openRecord(ds,rec.id);
        var b=badTokens($('#detailPanel'));
        if(b.length)R.bad.push(ds+':'+b.join(','));
        api.closeModal();R.ds.push(ds+':ok');
      }catch(e){R.bad.push(ds+':threw:'+e.message)}
    });
    R.dirty=R.bad.length;
    return R;
  }

  window.__port4probe={
    qualRuleChecks:qualRuleChecks,dashboardChecks:dashboardChecks,
    traverseAll:traverseAll,modalSweep:modalSweep
  };
})();
