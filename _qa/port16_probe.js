// _qa/port16_probe.js —— 【2026-10-16】第九批·第二回探针：打卡拆分 / 完成联动自动关联日报 / 看板接入 VCFG
// 口径：① 导航拆两模块（行动/打卡）；侧栏徽标、checkin 页视图、pageForDs 跳过日历；
//   ② 勾选/推进完成 → 完成日期 + 关联日报自动挂当日日报（表格里两列可见）；取消成对清空；
//   ③ 看板随右上角「分组/排序」自动变化（VCFG 分列 + 未选择列 + 列内排序）。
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
  function goto(pid,vk){var api=A();api.ui.page=pid;api.ui.tab[pid]=vk;api.refreshAll();return $('#ntPage')}
  function findAct(id){var r=null;A().dsList('action').forEach(function(x){if(x.id===id)r=x});return r}
  function todayDaily(){var api=A(),t=api.todayStr(),id='';api.dsList('daily').forEach(function(d){if(!id&&d&&d.date===t)id=d.id});return id}

  // ===== ① 拆页结构 =====
  function splitChecks(){
    var api=A(),R={};
    goto('home','acttoday');
    R.navActionText=tx($('#ntTree .nav-link[data-page="action"]'));
    R.navCheckinText=tx($('#ntTree .nav-link[data-page="checkin"]'));
    R.navActionHasLabel=R.navActionText.indexOf('行动')>=0;
    R.navCheckinHasLabel=R.navCheckinText.indexOf('打卡')>=0;
    // checkin 徽标 = 今日待打卡数（无则无 .cnt）
    var und=0;
    (api.data.habit.defs||[]).forEach(function(hb){
      var hit=false;
      api.dsList('habitlog').forEach(function(l){if(l.habitId===hb.id&&l.date===api.todayStr())hit=true});
      if(!hit)und++;
    });
    var cntEl=$('#ntTree .nav-link[data-page="checkin"] .cnt');
    R.checkinBadgeExpect=und;
    R.checkinBadgeText=cntEl?tx(cntEl):'';
    R.checkinBadgeOk=(und>0)?(!!cntEl&&Number(tx(cntEl))===und):!cntEl;
    // action 页 5 标签 / checkin 页 2 标签
    goto('home','acttoday');
    R.actionVtabs=$$('#ntPage .nt-vtab').map(tx);
    R.actionBad=badTokens($('#ntPage'));
    goto('home','todaycheck');
    R.checkinHasBlock=tx($('#ntPage .page-primary')).indexOf('今日待打卡')>=0;
    R.checkinVtabs=$$('#ntPage .nt-vtab').map(tx);
    // 概览卡（overviewMetrics checkin 分支）
    R.checkinAside=tx($('#ntPage .page-aside'));
    R.checkinAsideHasWait=R.checkinAside.indexOf('今日待打卡')>=0;
    R.checkinAsideHasTotal=R.checkinAside.indexOf('打卡累计')>=0;
    R.checkinBad=badTokens($('#ntPage'));
    // pageForDs / viewForDs 跳过日历（habitlog 归属页 = checkin/logs）
    var pd=api.pageForDs('habitlog');
    R.pdPage=pd?pd.page:null;R.pdTab=pd?pd.tab:null;
    var vd=api.viewForDs('habitlog');
    R.vdKey=vd?vd.key:null;
    R.vdType=vd?vd.type:null;
    return R;
  }

  // ===== ② 完成联动：自动关联当日日报（勾选路径 + 表格显示）=====
  function linkDailyChecks(){
    var api=A(),R={};
    R.today=api.todayStr();
    R.todayDailyId=todayDaily();
    R.hasTodayDaily=!!R.todayDailyId;
    var rec={id:'ac16a',name:'ZZ联动16A',taskId:'',status:'待办',completedAt:'',dailyIds:'',note:''};
    api.dsList('action').push(rec);
    goto('action','act_tbl');
    var cb=$$('#ntPage input[data-chk="action"]').filter(function(e){return e.getAttribute('data-id')==='ac16a'})[0];
    R.cbFound=!!cb;
    if(cb){cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}))}
    R.onDate=rec.completedAt;
    R.onDaily=rec.dailyIds;
    R.onDailyIsToday=(rec.dailyIds===R.todayDailyId);
    // 表格里两个子字段的显示（用户点名场景：完成日期 + 关联日报）
    var tr=$$('#ntPage .nt-tbl tbody tr[data-ds="action"]').filter(function(e){return e.getAttribute('data-id')==='ac16a'})[0];
    R.rowText=tr?tx(tr):'';
    R.rowShowsDate=!!tr&&R.rowText.indexOf(api.todayStr().slice(5))>=0;
    R.rowShowsDaily=R.rowText.indexOf('日报 · ')>=0;
    // 取消勾选 → 成对清空
    var cb2=$$('#ntPage input[data-chk="action"]').filter(function(e){return e.getAttribute('data-id')==='ac16a'})[0];
    if(cb2){cb2.checked=false;cb2.dispatchEvent(new Event('change',{bubbles:true}))}
    R.offDate=rec.completedAt;
    R.offDaily=rec.dailyIds;
    // 推进路径（看板）：结束后应同样补日期+挂日报
    var rec2={id:'ac16b',name:'ZZ联动16B',taskId:'',status:'待办',completedAt:'',dailyIds:'',note:''};
    api.dsList('action').push(rec2);
    goto('action','act_brd');
    var c1=$('#ntPage .nt-card[data-id="ac16b"]');
    var b1=c1?c1.querySelector('[data-act="adv"]'):null;
    if(b1)b1.click();
    var c2=$('#ntPage .nt-card[data-id="ac16b"]');
    var b2=c2?c2.querySelector('[data-act="adv"]'):null;
    if(b2)b2.click();
    R.advStatus=rec2.status;
    R.advDate=rec2.completedAt;
    R.advDaily=rec2.dailyIds;
    R.advDailyIsToday=(rec2.dailyIds===R.todayDailyId);
    R.bad=badTokens($('#ntPage'));
    // 清理
    var arr=api.dsList('action');
    arr.splice(arr.indexOf(rec),1);arr.splice(arr.indexOf(rec2),1);
    api.refreshAll();
    return R;
  }

  // ===== ③ 看板随 VCFG 分组/排序变化 =====
  function boardVcfgChecks(){
    var api=A(),R={};
    var mk=function(id,st,pr){return {id:id,name:id,taskId:'',status:st,priority:pr,dueDate:'',completedAt:'',note:''}};
    // 【v71·四象限】分组列名 = PRIO_OPTS 全称（'Ⅱ 重要不紧急' / 'Ⅳ 不重要不紧急'）
api.dsList('action').push(mk('ac16c','待办','Ⅱ 重要不紧急'),mk('ac16d','待办','Ⅳ 不重要不紧急'),mk('ac16e','推进中','Ⅱ 重要不紧急'),mk('ac16f','暂停',''));
    goto('action','act_brd');
    function colLabels(){return $$('#ntPage .nt-col .nt-col-h').map(function(x){return tx(x.querySelector('span'))})}
    function colOf(label){return $$('#ntPage .nt-col').filter(function(c){var h=c.querySelector('.nt-col-h span');return h&&tx(h)===label})[0]}
    // 默认（无 VCFG）：状态五列
    R.defLabels=colLabels();
    R.defIsStatus=JSON.stringify(R.defLabels)===JSON.stringify(['待办','推进中','暂停','已完成','放弃']);
    // 分组 = 优先级 → 列按 priority + 未选择列
    api.ui.vcfg['act_brd']={groupBy:'priority'};
    api.refreshAll();
    R.grpLabels=colLabels();
    R.grpHasNone=R.grpLabels.indexOf('未选择')>=0;
    R.grpColCount=R.grpLabels.length;
    var cTodo=colOf('Ⅳ 不重要不紧急');
    R.p2Cards=cTodo?$$('.nt-card .ct',cTodo).map(tx):[];
    R.p2HasD=!!cTodo&&R.p2Cards.some(function(x){return x==='ac16d'});
    // 分组=status + 排序=priority desc → 「待办」列内 P2 在 P1 前
    api.ui.vcfg['act_brd']={groupBy:'status',sortBy:'priority',sortDir:'desc'};
    api.refreshAll();
    var cTd=colOf('待办');
    R.sortCards=cTd?$$('.nt-card .ct',cTd).map(tx):[];
    R.sortDescFirst=!!cTd&&(R.sortCards[0]==='ac16d');
    // 清空 → 回状态五列
    api.ui.vcfg['act_brd']={};
    api.refreshAll();
    R.resetLabels=colLabels();
    R.resetIsStatus=JSON.stringify(R.resetLabels)===JSON.stringify(['待办','推进中','暂停','已完成','放弃']);
    R.bad=badTokens($('#ntPage'));
    // 清理
    var arr=api.dsList('action');
    ['ac16c','ac16d','ac16e','ac16f'].forEach(function(id){var r=findAct(id);if(r)arr.splice(arr.indexOf(r),1)});
    api.ui.vcfg['act_brd']={};
    api.refreshAll();
    return R;
  }

  window.__port16probe={
    splitChecks:splitChecks,linkDailyChecks:linkDailyChecks,boardVcfgChecks:boardVcfgChecks
  };
})();
