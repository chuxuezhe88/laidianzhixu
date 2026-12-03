// _qa/port6_probe.js —— 滴答一期「任务行内子行动 / 表格分组 / 多维度过滤」功能探针
// ⚠️ 本文件内禁止出现 script 闭合标签样式的子串（会截断内联脚本块）——注释里也别写。
// ⚠️ 操作类断言全部走真实 DOM 事件（click / change / keydown Enter），不直调内部函数。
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
  function dispatchEnter(el){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    else if(document.createEvent){ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.keyCode=13;ev.key='Enter'}
    el.dispatchEvent(ev);
  }
  function fireChange(sel,val){
    sel.value=val;
    var ev;
    if(typeof Event==='function')ev=new Event('change',{bubbles:true});
    else{ev=document.createEvent('Event');ev.initEvent('change',true,false)}
    sel.dispatchEvent(ev);
  }
  function goto(pid,vkey){
    var api=A();
    api.setPage(pid);api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }
  function taskRows(){return $$('#ntPage .nt-tbl tbody tr.row')}
  function taskTitles(){return taskRows().map(function(tr){var n=tr.querySelector('.nt-nm-txt');return n?tx(n):''})}
  function subRows(){return $$('#ntPage .nt-tbl tbody tr.nt-subrow:not(.nt-subadd)')}

  // ===== ① 行内子行动：展开 / 收起 / 就地勾选 / 回车速建 =====
  function subrowChecks(){
    var api=A(),R={};
    var tk1=api.dsList('task')[0],tk2=api.dsList('task')[1];
    var acts1=api.childrenOf('action','taskId',tk1.id);
    R.actCount1=acts1.length;
    var act2=null;
    acts1.forEach(function(a){if(a.status==='推进中')act2=a});
    R.act2Found=!!act2;
    goto('task','tasks');
    R.initialSubRows=subRows().length;
    R.caretCount=$$('.nt-caret').length;
    R.rowCount=taskRows().length;
    // 展开 tk1
    var caret=$('.nt-caret[data-ds="task"][data-id="'+tk1.id+'"]');
    R.caretFound=!!caret;
    if(caret)caret.click();
    var subs=subRows();
    R.subCount=subs.length;
    R.subNames=subs.map(function(tr){var n=tr.querySelector('.nt-nm-txt');return n?tx(n):''});
    R.subAddInput=!!$('#ntPage input[data-subqadd="'+tk1.id+'"]');
    // 子行就地勾选（推进中 → 已完成）
    var cbs=$$('.nt-subrow input.nt-sub-check');
    R.subCbCount=cbs.length;
    var cb2=$('.nt-subrow[data-id="'+(act2?act2.id:'')+'"] input.nt-sub-check');
    R.subCbFound=!!cb2;
    if(cb2)cb2.click();
    R.subToggleStatus=act2?act2.status:null;
    var sr2=$('.nt-subrow[data-id="'+(act2?act2.id:'')+'"]');
    R.subRowDoneClass=!!(sr2&&sr2.className.indexOf('done')>=0);
    R.subRowHasDoneChip=!!(sr2&&tx(sr2).indexOf('已完成')>=0);
    var tr1=taskRows().filter(function(tr){return tr.getAttribute('data-id')===tk1.id})[0];
    R.progressAfterToggle=!!(tr1&&tx(tr1).indexOf('2 / 2')>=0);
    // 勾回（已完成 → 待办）
    var cb2b=$('.nt-subrow[data-id="'+(act2?act2.id:'')+'"] input.nt-sub-check');
    if(cb2b)cb2b.click();
    R.subToggleBack=act2?act2.status:null;
    // 收起
    var caret2=$('.nt-caret[data-ds="task"][data-id="'+tk1.id+'"]');
    if(caret2)caret2.click();
    R.collapsedSubRows=subRows().length;
    // 无行动任务：展开仅速建框
    var caret3=$('.nt-caret[data-ds="task"][data-id="'+tk2.id+'"]');
    if(caret3)caret3.click();
    R.emptyTaskSubRows=subRows().length;
    var addInput=$('#ntPage input[data-subqadd="'+tk2.id+'"]');
    R.emptyTaskAddInput=!!addInput;
    // 回车速建（真实 keydown → subQuickAdd）
    R.subCreated=false;R.subCreatedStatus=null;R.subCreatedDate=null;R.subVisible=false;R.subInputReset=false;R.subFocus=null;
    if(addInput){
      addInput.value='__port6子行动__';
      addInput.focus();
      dispatchEnter(addInput);
      var created=null;
      api.dsList('action').forEach(function(a){if(a.name==='__port6子行动__')created=a});
      R.subCreated=!!created;
      if(created){
        R.subCreatedStatus=created.status;
        R.subCreatedDate=created.startDate===api.todayStr();
        R.subCreatedTaskId=(created.taskId===tk2.id);
      }
      R.subVisible=(subRows().map(function(tr){return tx(tr)}).join('|').indexOf('__port6子行动__')>=0);
      var again=$('#ntPage input[data-subqadd="'+tk2.id+'"]');
      R.subInputReset=!!(again&&again.value==='');
      R.subFocus=!!(document.activeElement&&document.activeElement.getAttribute&&document.activeElement.getAttribute('data-subqadd')===tk2.id);
      // 清理创建的探针行动
      if(created){api.data.dev.actions=api.data.dev.actions.filter(function(x){return x!==created})}
    }
    // 收起 tk2 + 清展开态
    var caret4=$('.nt-caret[data-ds="task"][data-id="'+tk2.id+'"]');
    if(caret4)caret4.click();
    api.ui.expand={};
    api.refreshAll();
    R.cleaned=subRows().length===0&&api.dsList('action').filter(function(a){return a.name==='__port6子行动__'}).length===0;
    return R;
  }

  // ===== ② 任务页 VIEWCFG：分组 / 排序 / 回落 =====
  function taskVcfgChecks(){
    var api=A(),R={};
    goto('task','tasks');
    api.ui.vcfg['tasks']={groupBy:'levelId',sortBy:'',sortDir:'asc'};
    api.refreshAll();
    R.groupHeaders=$$('#ntPage .nt-grouprow').map(function(tr){return tx(tr)});
    R.groupHeaderCount=R.groupHeaders.length;
    R.groupRows=$$('#ntPage .nt-grouprow').length;
    // 排序 asc / desc（due：tk1=今天 < tk2=+4天；tk3 空恒最后）
    api.ui.vcfg['tasks']={groupBy:'',sortBy:'due',sortDir:'asc'};
    api.refreshAll();
    var asc=taskTitles();
    R.sortAscFirst=asc[0];R.sortAscLast=asc[asc.length-1];
    api.ui.vcfg['tasks']={groupBy:'',sortBy:'due',sortDir:'desc'};
    api.refreshAll();
    var desc=taskTitles();
    R.sortDescFirst=desc[0];R.sortDescLast=desc[desc.length-1];
    // 清除配置 → 回落视图默认（DATE_F=due 降序）
    delete api.ui.vcfg['tasks'];
    api.refreshAll();
    var dft=taskTitles();
    R.defaultFirst=dft[0];
    R.defaultCount=dft.length;
    return R;
  }

  // ===== ③ 多维度过滤：关卡 / 类型 / 字段闸门 / 媒体页回归 =====
  function filterChecks(){
    var api=A(),R={};
    var tk1=api.dsList('task')[0];
    var lvId=tk1.levelId;
    var oldKind=tk1.kind;
    goto('task','tasks');
    var sels=$$('#ntPage select[data-pgfilter]');
    R.filterSelectCount=sels.length;
    R.filterKeys=sels.map(function(s){return s.getAttribute('data-pgfilter')});
    R.filterLabels=sels.map(function(s){var o=s.options[0];return o?tx(o):''});
    // 关卡过滤
    var lvSel=$('#ntPage select[data-pgfilter="levelId"]');
    if(lvSel)fireChange(lvSel,lvId);
    R.levelRows=taskRows().length;
    R.levelHint=(function(){var h=$('#ntPage .nt-tool .hint');return h?tx(h):''})();
    // 类型过滤（组合）：先给 tk1 挂「科研」
    tk1.kind='科研';
    api.refreshAll();
    var kdSel=$('#ntPage select[data-pgfilter="kind"]');
    if(kdSel)fireChange(kdSel,'科研');
    R.comboRows=taskRows().length;
    // 习惯视图：类型过滤条被字段闸门隐藏；且该过滤不影响习惯（hb1 仍可见）
    goto('habit','habits');
    R.habitsFilterSelects=$$('#ntPage select[data-pgfilter]').length;
    R.habitsRows=taskRows().length;
    // 回到任务视图：清除两条过滤 → 全部恢复
    goto('task','tasks');
    var lv2=$('#ntPage select[data-pgfilter="levelId"]');if(lv2)fireChange(lv2,'');
    var kd2=$('#ntPage select[data-pgfilter="kind"]');if(kd2)fireChange(kd2,'');
    R.clearedRows=taskRows().length;
    // 媒体页回归：平台过滤仍生效（单对象 sel 兼容路径）
    var mp1=api.data.media.platforms[0].id;
    goto('media','ideas');
    var mpSel=$('#ntPage select[data-pgfilter="platformId"]');
    R.mediaSelFound=!!mpSel;
    if(mpSel)fireChange(mpSel,mp1);
    R.mediaFilteredCards=$$('#ntPage .nt-card').length;
    if(mpSel){var mp2=$('#ntPage select[data-pgfilter="platformId"]');if(mp2)fireChange(mp2,'')}
    R.mediaAllCards=$$('#ntPage .nt-card').length;
    // 平台表视图：无 platformId 字段 → 过滤条不渲染（字段闸门）
    goto('media','platform');
    R.mediaPlatformFilterSelects=$$('#ntPage select[data-pgfilter]').length;
    R.mediaPlatformRows=taskRows().length;
    // 清理
    tk1.kind=oldKind;
    api.ui.filter.task={};
    api.ui.filter.media={};
    api.refreshAll();
    R.cleaned=(function(){
      goto('task','tasks');
      // 【2026-10-16】任务页过滤条 3→2（「全部主题」随主题字段删除）
      return taskRows().length===3&&$$('#ntPage select[data-pgfilter]').length===2;
    })();
    return R;
  }

  // ===== ④ 弹窗抽查：任务 / 行动（含子行动相关字段无脏标记）=====
  function modalSweep(){
    var api=A(),R={};
    var tk1=api.dsList('task')[0];
    api.openRecord('task',tk1.id);
    var root=$('#detailPanel');
    R.taskOpen=!!root;
    R.taskLabels=$$('.npk',root).map(function(e){var sp=e.querySelector('span');return sp?tx(sp):tx(e)});
    R.taskBad=badTokens(root);
    api.closeModal();
    var ac=api.dsList('action')[0];
    api.openRecord('action',ac.id);
    R.actionOpen=!!$('#detailPanel .dp-body');
    R.actionBad=badTokens($('#detailPanel'));
    api.closeModal();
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

  window.__port6probe={
    subrowChecks:subrowChecks,
    taskVcfgChecks:taskVcfgChecks,
    filterChecks:filterChecks,
    modalSweep:modalSweep,
    traverseAll:traverseAll,
    ready:true
  };
})();
