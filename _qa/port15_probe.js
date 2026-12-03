// _qa/port15_probe.js —— 【2026-10-16】行动增强（第九批·第一回）探针
// 口径：① 看板视图（状态五列 + 「推进到 X」链 + 已完成补完成日期）；
//   ② 表格视图（详细字段列 + 勾选列）；③ 新建默认 status=待办（全局新建 + 输入条两条路径）；
//   ④ 关联日报 = select 下拉（选中/改选/还原，非芯片）；⑤ 勾选联动（勾选→完成日期=执行当天；取消→清空）。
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

  // ===== ① 看板视图：五列 + 推进链 + 完成日期联动 =====
  function boardChecks(){
    var api=A(),R={};
    var tk=api.dsList('task')[0];
    api.dsList('action').push({id:'ad15x',name:'ZZ看板行动',taskId:tk?tk.id:'',status:'待办',priority:'P1',dueDate:'',completedAt:'',note:''});
    var host=goto('action','act_brd');
    R.boardExists=!!$('#ntPage .nt-board');
    R.colCount=$$('#ntPage .nt-col').length;
    R.colLabels=$$('#ntPage .nt-col .nt-col-h').map(function(x){return tx(x.querySelector('span'))});
    var card=$('#ntPage .nt-card[data-id="ad15x"]');
    R.cardFound=!!card;
    R.cardMeta=card?tx(card.querySelector('.cm')):'';
    var adv=card?card.querySelector('[data-act="adv"]'):null;
    R.advText1=adv?tx(adv):'';
    if(adv)adv.click();
    var a1=findAct('ad15x');
    R.step1=a1?a1.status:null;
    R.step1Date=a1?a1.completedAt:null;
    var card2=$('#ntPage .nt-card[data-id="ad15x"]');
    var adv2=card2?card2.querySelector('[data-act="adv"]'):null;
    R.advText2=adv2?tx(adv2):'';
    if(adv2)adv2.click();
    var a2=findAct('ad15x');
    R.step2=a2?a2.status:null;
    R.step2Date=a2?a2.completedAt:null;
    R.today=api.todayStr();
    R.step2HasAdv=(function(){var c3=$('#ntPage .nt-card[data-id="ad15x"]');return !!(c3&&c3.querySelector('[data-act="adv"]'))})();
    R.bad=badTokens(host);
    var arr=api.dsList('action');arr.splice(arr.indexOf(a2),1);api.refreshAll();
    return R;
  }

  // ===== ② 表格视图：详细字段列 + 勾选列 + 关联日报显示名称 =====
  function tableChecks(){
    var api=A(),R={};
    var host=goto('action','act_tbl');
    R.tblExists=!!$('#ntPage .nt-tbl');
    R.headers=$$('#ntPage .nt-tbl thead th').map(tx);
    R.rows=$$('#ntPage .nt-tbl tbody tr[data-ds="action"]').length;
    R.expectRows=api.dsList('action').length;
    R.hasCheckCol=$$('#ntPage .nt-tbl thead th.cb svg').length>0;
    R.hasCheckboxes=$$('#ntPage .nt-tbl tbody input[data-chk="action"]').length>0;
    var t=tx($('#ntPage .nt-tbl'));
    var actA=null;api.dsList('action').forEach(function(x){if(!actA&&x.dailyIds)actA=x});
    R.actHasDaily=!!actA;
    R.rendersDailyLabel=t.indexOf('日报 · ')>=0;
    R.noRawDailyId=!!(actA&&actA.dailyIds&&t.indexOf(String(actA.dailyIds))<0);
    R.bad=badTokens($('#ntPage .nt-tbl'));
    return R;
  }

  // ===== ③ 新建默认：全局新建 + 输入条快速添加 → status=待办 =====
  function defaultChecks(){
    var api=A(),R={};
    var arr=api.dsList('action'),n0=arr.length;
    api.newRecForDs('action');
    R.newRecAdded=api.dsList('action').length===n0+1;
    var last=api.dsList('action')[api.dsList('action').length-1];
    R.newRecStatus=last?last.status:null;
    api.closeModal();
    api.dsList('action').splice(api.dsList('action').indexOf(last),1);
    api.refreshAll();
    goto('action','act_tbl');
    api.quickAddCommit('action','ZZ快速行动15');
    var arr2=api.dsList('action');
    var last2=arr2[arr2.length-1];
    R.quickAdded=!!(last2&&last2.name==='ZZ快速行动15');
    R.quickStatus=last2?last2.status:null;
    arr2.splice(arr2.indexOf(last2),1);
    api.refreshAll();
    return R;
  }

  // ===== ④ 关联日报：select 下拉（选中/改选/还原）=====
  function dailyChecks(){
    var api=A(),R={};
    var actA=null;api.dsList('action').forEach(function(x){if(!actA&&x.dailyIds)actA=x});
    if(!actA){actA={id:'ad15d',name:'ZZ日报行动',taskId:'',status:'待办',dailyIds:'',note:''};api.dsList('action').push(actA);R.pushed=true}
    var orig=actA.dailyIds;
    api.openRecord('action',actA.id);
    var sel=$('#detailPanel select[data-pf="dailyIds"]');
    R.selExists=!!sel;
    R.selValue=sel?sel.value:null;
    R.selMatch=!!(sel&&orig&&sel.value===orig);
    R.selHasLabel=!!(sel&&Array.prototype.slice.call(sel.options).some(function(o){return (o.textContent||'').indexOf('日报 · ')>=0}));
    R.noChip=$$('#detailPanel .nchip[data-act="tagtoggle"][data-key="dailyIds"]').length===0;
    var others=sel?Array.prototype.slice.call(sel.options).filter(function(o){return o.value&&o.value!==orig}):[];
    R.hasSecondDaily=others.length>0;
    if(sel&&others.length){
      sel.value=others[0].value;
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      R.changed=(actA.dailyIds===others[0].value);
      var sel2=$('#detailPanel select[data-pf="dailyIds"]');
      if(sel2){sel2.value=orig;sel2.dispatchEvent(new Event('change',{bubbles:true}))}
      R.restored=(actA.dailyIds===orig);
    }
    R.bad=badTokens($('#detailPanel'));
    api.closeModal();
    if(R.pushed){var arr=api.dsList('action');arr.splice(arr.indexOf(actA),1);api.refreshAll()}
    return R;
  }

  // ===== ⑤ 勾选联动：表格勾选框（真实 DOM 路径）→ 完成日期=执行当天；取消→清空 =====
  function toggleChecks(){
    var api=A(),R={};
    var rec={id:'ad15t',name:'ZZ联动行动',taskId:'',status:'待办',completedAt:'',note:''};
    api.dsList('action').push(rec);
    goto('action','act_tbl');
    var cb=$$('#ntPage input[data-chk="action"]').filter(function(e){return e.getAttribute('data-id')==='ad15t'})[0];
    R.cbFound=!!cb;
    if(cb){cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}))}
    R.onStatus=rec.status;
    R.onDate=rec.completedAt;
    R.today=api.todayStr();
    var cb2=$$('#ntPage input[data-chk="action"]').filter(function(e){return e.getAttribute('data-id')==='ad15t'})[0];
    R.cb2Found=!!cb2;
    if(cb2){cb2.checked=false;cb2.dispatchEvent(new Event('change',{bubbles:true}))}
    R.offStatus=rec.status;
    R.offDate=rec.completedAt;
    R.bad=badTokens($('#ntPage'));
    var arr=api.dsList('action');arr.splice(arr.indexOf(rec),1);api.refreshAll();
    return R;
  }

  window.__port15probe={
    boardChecks:boardChecks,tableChecks:tableChecks,defaultChecks:defaultChecks,
    dailyChecks:dailyChecks,toggleChecks:toggleChecks
  };
})();
