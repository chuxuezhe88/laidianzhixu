// _qa/port5_probe.js —— 第五批「行动：状态五态合并 + 类型字段」功能探针
// ⚠️ 本文件内禁止出现 script 闭合标签样式的子串（会截断内联脚本块）——注释里也别写。
// ⚠️ 标量字段带 data-pf，tags 字段是 .nchip[data-key]（无 data-pf）；记录编辑器默认在 #detailPanel。
(function(){
  'use strict';
  function A(){return window.__api}
  function B(){return window.__qaApi2}
  function $(sel,root){return (root||document).querySelector(sel)}
  function $$(sel,root){return Array.prototype.slice.call((root||document).querySelectorAll(sel))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function dispatchEnter(el){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    else if(document.createEvent){ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.keyCode=13;ev.key='Enter'}
    el.dispatchEvent(ev);
  }
  // 【v71】设置页 3 视图 → 1 视图：旧键 pref/data/over 映射到页内左导航格 ui.setTab
  function goto(pid,vkey){
    var api=A();
    if(pid==='settings'){api.ui.setTab=({pref:'def',data:'data',over:'over'})[vkey]||'account';vkey='set'}
    api.setPage(pid);api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }
  function mkTemp(name,status,extra){
    var api=A();
    var r={id:api.uid(),name:name,status:status,taskId:'',priority:'',startDate:'',dueDate:'',
           completedAt:'',note:'',updatedAt:Date.now(),deletedAt:''};
    if(extra){for(var k in extra){if(Object.prototype.hasOwnProperty.call(extra,k))r[k]=extra[k]}}
    api.dsList('action').push(r);
    return r;
  }
  function rmTemp(r){
    var api=A();
    api.data.dev.actions=api.data.dev.actions.filter(function(x){return x!==r});
    api.refreshAll();
  }

  // ===== ① 状态五态：行内徽标 / 判定函数 / 勾选框真实点击 / 今日视图过滤 =====
  function statusChipChecks(){
    var api=A(),q=B(),R={};
    var temp=mkTemp('__port5行动__','待办',{priority:'P1'});
    var gotoActions=function(){api.setPage('action');api.ui.tab.action='actions';api.refreshAll()};
    var pillsOf=function(){
      var li=$('.nt-li[data-id="'+temp.id+'"]');
      if(!li)return null;
      return $$('.pill',li).map(function(p){return {t:tx(p),c:p.className}});
    };
    gotoActions();
    // 五态徽标 + 着色（STCOLOR：待办灰 / 推进中琥珀 / 暂停灰 / 已完成 ok / 放弃灰）
    R.chips={};
    ['待办','推进中','暂停','已完成','放弃'].forEach(function(st){
      temp.status=st;api.refreshAll();
      var cs=pillsOf()||[],hit=null;
      cs.forEach(function(x){if(x.t.indexOf(st)>=0)hit=x.c});
      R.chips[st]=hit;
    });
    // 判定函数（唯一口径）
    temp.status='暂停';R.pausedTrue=q.isPaused(temp);R.closedPaused=q.isClosed(temp);R.donePaused=q.isDone('action',temp);
    temp.status='已完成';R.doneTrue=q.isDone('action',temp);R.pausedWhenDone=q.isPaused(temp);R.closedDone=q.isClosed(temp);
    temp.status='放弃';R.doneDropped=q.isDone('action',temp);R.closedDropped=q.isClosed(temp);R.pausedWhenDropped=q.isPaused(temp);
    temp.status='待办';R.closedTodo=q.isClosed(temp);R.pausedTodo=q.isPaused(temp);
    // setDone 双向（DONE_MAP.action：on=已完成 / off=待办）
    q.setDone('action',temp,true);R.setDoneOn=temp.status;
    q.setDone('action',temp,false);R.setDoneOff=temp.status;
    // 真实勾选框点击往返（走 onChange → setDone；必须重新查询节点——refresh 会重建 DOM）
    temp.status='待办';gotoActions();
    var cb1=$('input[data-chk="action"][data-id="'+temp.id+'"]');
    R.cbFound=!!cb1;
    if(cb1){cb1.click()}
    R.afterClick1=temp.status;
    var li1=$('.nt-li[data-id="'+temp.id+'"]');
    R.rowDoneAfterClick=li1?(li1.className.indexOf('done')>=0):null;
    var cb2=$('input[data-chk="action"][data-id="'+temp.id+'"]');
    R.cbCheckedAfter=cb2?cb2.checked:null;
    if(cb2){cb2.click()}
    R.afterClick2=temp.status;
    // 今日视图过滤：仅 待办/推进中 出现（每次读取前必须重渲染——否则读到上一状态的残留 DOM）
    var gotoToday=function(){api.setPage('action');api.ui.tab.action='acttoday';api.refreshAll()};
    var inToday=function(){api.refreshAll();var el=$('#ntPage');return !!el&&el.textContent.indexOf('__port5行动__')>=0};
    gotoToday();
    temp.status='已完成';R.todayDone=inToday();
    temp.status='放弃';R.todayDropped=inToday();
    temp.status='暂停';R.todayPaused=inToday();
    temp.status='待办';R.todayTodo=inToday();
    temp.status='推进中';R.todayDoing=inToday();
    // 今日视图里点勾选框 → 变已完成并即时消失
    var tcb=$('#ntPage input[data-chk="action"][data-id="'+temp.id+'"]');
    R.todayCbFound=!!tcb;
    if(tcb){tcb.click()}
    R.todayClickStatus=temp.status;
    R.todayGoneAfterClick=!inToday();
    // 清理
    rmTemp(temp);
    R.cleaned=(api.data.dev.actions||[]).indexOf(temp)<0;
    return R;
  }

  // ===== ② 指标口径：今日计数 / 未完成行动 / 今日待做行动（差分法，隔离存量数据） =====
  function metricDiffChecks(){
    var api=A(),R={};
    var temp=mkTemp('__port5指标__','放弃');   // 基线用「放弃」：三个口径都应计 0
    var cnt=function(){return api.actionTodayCount()};
    var ps=function(){var v=null;api.pageStats('action').forEach(function(x){if(x[0]==='未完成行动')v=parseInt(x[1],10)});return v};
    var om=function(){var v=null;api.overviewMetrics('action').forEach(function(x){if(x.k==='今日待做行动')v=Number(x.v)});return v};
    api.refreshAll();
    var base=cnt(),psb=ps(),omb=om();
    temp.status='待办';api.refreshAll();
    R.todo={a:cnt()-base,p:ps()-psb,o:om()-omb};
    temp.status='推进中';api.refreshAll();
    R.doing={a:cnt()-base,p:ps()-psb,o:om()-omb};
    temp.status='暂停';api.refreshAll();
    R.paused={a:cnt()-base,p:ps()-psb,o:om()-omb};
    temp.status='已完成';api.refreshAll();
    R.done={a:cnt()-base,p:ps()-psb,o:om()-omb};
    temp.status='放弃';api.refreshAll();
    R.dropped={a:cnt()-base,p:ps()-psb,o:om()-omb};
    rmTemp(temp);
    return R;
  }

  // ===== ③ 类型：三边共用同一份池 —— 任一处速加三边同步 + 设置页合并一节 + 跨数据集防悬空 =====
  function kindFlowChecks(){
    var api=A(),q=B(),R={};
    var origConfirm=window.confirm;
    window.confirm=function(){return true};   // 删除流程的确认框在无头下会阻塞 → 桩掉
    try{
      var rec=api.dsList('action').filter(function(x){return !x.deletedAt})[0];
      var taskRec=api.dsList('task').filter(function(x){return !x.deletedAt})[0]||null;
      R.recFound=!!rec;
      R.taskRecFound=!!taskRec;
      var origKind=rec?rec.kind:undefined;
      var origTaskKind=taskRec?taskRec.kind:undefined;
      // A. 在「行动」弹窗速加（写共用池 + 选中 + toast）→ 关卡/任务两侧同步
      if(rec){
        api.openRecord('action',rec.id);
        var sel=$('#detailPanel select[data-pf="kind"]');
        R.popupOptsBefore=sel?sel.options.length:null;
        var inp=$('#detailPanel input[data-kindnew="kind"][data-kindds="action"]');
        R.popupInputFound=!!inp;
        if(inp){
          inp.value='__port5类型__';
          dispatchEnter(inp);
          R.popupAdded=(q.kindOptsOf('action','kind').indexOf('__port5类型__')>=0);
          R.popupRecordKind=rec.kind;
          R.popupToast=tx($('#toast'));
          var sel2=$('#detailPanel select[data-pf="kind"]');
          R.popupSelectValue=(function(){if(!sel2)return null;var v=null;$$('option',sel2).forEach(function(o){if(o.selected)v=o.value});return v})();
        }
        api.closeModal();
      }
      R.syncLevel=(q.kindOptsOf('level','kind').indexOf('__port5类型__')>=0);
      R.syncTask=(q.kindOptsOf('task','kind').indexOf('__port5类型__')>=0);
      // B. 任务弹窗：类型下拉含行动侧新值；且任务侧速加同样三边同步
      if(taskRec){
        api.openRecord('task',taskRec.id);
        var tsel=$('#detailPanel select[data-pf="kind"]');
        R.taskModalHasKindSelect=!!tsel;
        R.taskModalHasNewKind=(function(){
          if(!tsel)return false;var has=false;$$('option',tsel).forEach(function(o){if(o.value==='__port5类型__')has=true});return has;
        })();
        var tinp=$('#detailPanel input[data-kindnew="kind"][data-kindds="task"]');
        R.taskInputFound=!!tinp;
        if(tinp){tinp.value='__port5任务类型__';dispatchEnter(tinp)}
        R.taskAddWorks=(q.kindOptsOf('task','kind').indexOf('__port5任务类型__')>=0);
        R.taskAddSyncLevel=(q.kindOptsOf('level','kind').indexOf('__port5任务类型__')>=0);
        R.taskAddSyncAction=(q.kindOptsOf('action','kind').indexOf('__port5类型__')>=0&&q.kindOptsOf('action','kind').indexOf('__port5任务类型__')>=0);
        api.closeModal();
      }
      // C. 设置页：三处合并为「共用池」一节（level|kind 作用域）+ 用量 + 跨数据集防悬空 + 新增
      var main=goto('settings','pref');
      var secAdd=$('[data-kindadd="level|kind"]',main);
      R.sharedSecFound=!!secAdd;
      R.noActionSec=!$('[data-kindadd="action|kind"]',main);
      var sec=secAdd&&secAdd.closest?secAdd.closest('.sec-card'):null;
      R.secTitle=sec?tx($('h3',sec)):'';
      if(sec){
        R.settingsChipCount=$$('.nt-kindchip',sec).length;
        var chips={};
        $$('.nt-kindchip',sec).forEach(function(c){
          var n=$('.n',c),u=$('.c',c);
          chips[tx(n)]=tx(u);
        });
        R.settingsUsedCount=chips['__port5类型__']||'';
        // 跨数据集阻断：'__port5任务类型__' 由「任务」引用 → 在设置页（level|kind 作用域）删除必须被拦
        if(taskRec){taskRec.kind='__port5任务类型__';api.refreshAll()}
        var sec2=$('[data-kindadd="level|kind"]',main);
        sec2=sec2&&sec2.closest?sec2.closest('.sec-card'):null;
        var delBtn=sec2?$('[data-act="kinddel"][data-scope="level|kind"][data-v="__port5任务类型__"]',sec2):null;
        R.delBtnFound=!!delBtn;
        if(delBtn)delBtn.click();
        R.guardStillThere=q.kindOptsOf('level','kind').indexOf('__port5任务类型__')>=0;
        R.guardToast=tx($('#toast'));
        // 清任务引用后删除成功（且三边同步消失）
        if(taskRec){taskRec.kind='';api.refreshAll()}
        var sec3=$('[data-kindadd="level|kind"]',main);
        sec3=sec3&&sec3.closest?sec3.closest('.sec-card'):null;
        var delBtn2=sec3?$('[data-act="kinddel"][data-scope="level|kind"][data-v="__port5任务类型__"]',sec3):null;
        if(delBtn2)delBtn2.click();
        R.afterDelGone=q.kindOptsOf('task','kind').indexOf('__port5任务类型__')<0&&q.kindOptsOf('action','kind').indexOf('__port5任务类型__')<0;
        // 设置页「添加」按钮走同一份池
        var sec4=$('[data-kindadd="level|kind"]',main);
        if(sec4){
          sec4.value='__port5设置新增__';
          var addBtn=$('[data-act="kindadd"][data-scope="level|kind"]',main);
          if(addBtn)addBtn.click();
        }
        R.settingsAdded=q.kindOptsOf('level','kind').indexOf('__port5设置新增__')>=0
          &&q.kindOptsOf('task','kind').indexOf('__port5设置新增__')>=0;
        R.settingsAddNoBleed=(api.data.settings.collectKinds||[]).indexOf('__port5设置新增__')<0;
      }
      // 清理：移除全部探针类型 + 还原记录 kind + 确认桩还原
      q.removeKindFrom('action','kind','__port5类型__');
      q.removeKindFrom('level','kind','__port5设置新增__');
      if(rec){if(origKind===undefined){delete rec.kind}else{rec.kind=origKind}}
      if(taskRec){if(origTaskKind===undefined){delete taskRec.kind}else{taskRec.kind=origTaskKind}}
      api.refreshAll();
      var clean=function(ds){return q.kindOptsOf(ds,'kind').filter(function(x){return x.indexOf('__port5')===0}).length===0};
      R.kindCleaned=clean('action')&&clean('level')&&clean('task');
      R.kindListRestored=(q.kindOptsOf('level','kind').join(',')==='科研,学习,生活,健康')
        &&(q.kindOptsOf('task','kind').join(',')==='科研,学习,生活,健康')
        &&(q.kindOptsOf('action','kind').join(',')==='科研,学习,生活,健康');
    }finally{
      window.confirm=origConfirm;
    }
    R.settingsBad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ④ 弹窗：状态 select 五态 + 选中值 + 类型字段在位 =====
  function modalSweep(){
    var api=A(),R={};
    var temp=mkTemp('__port5弹窗__','暂停');
    api.refreshAll();
    api.openRecord('action',temp.id);
    var root=$('#detailPanel');
    R.open=!!root;
    R.labels=$$('.npk',root).map(function(e){var sp=e.querySelector('span');return sp?tx(sp):tx(e)});
    var stSel=$('select[data-pf="status"]',root);
    R.statusSelectFound=!!stSel;
    R.statusOpts=stSel?$$('option',stSel).map(function(o){return o.value}):null;
    R.statusSelected=(function(){if(!stSel)return null;var v=null;$$('option',stSel).forEach(function(o){if(o.selected)v=o.value});return v})();
    R.kindSelectFound=!!$('select[data-pf="kind"]',root);
    R.bad=badTokens(root);
    api.closeModal();
    rmTemp(temp);
    R.cleaned=(api.data.dev.actions||[]).indexOf(temp)<0;
    return R;
  }

  // ===== ⑤ 全站遍历（15 页 × 37 视图）=====
  function traverseAll(){
    var api=A(),R={checked:0,bad:[]};
    (api.PAGES||[]).forEach(function(p){
      p.views.forEach(function(v){
        try{
          api.setPage(p.id);api.ui.tab[p.id]=v.key;api.refreshAll();
          R.checked++;
          var hits=badTokens($('#ntPage'));
          if(hits.length)R.bad.push({at:p.id+'/'+v.key,hits:hits});
        }catch(e){R.bad.push({at:p.id+'/'+v.key,hits:['THROW:'+e.message]})}
      });
    });
    return R;
  }

  window.__port5probe={
    statusChipChecks:statusChipChecks,
    metricDiffChecks:metricDiffChecks,
    kindFlowChecks:kindFlowChecks,
    modalSweep:modalSweep,
    traverseAll:traverseAll,
    ready:true
  };
})();
