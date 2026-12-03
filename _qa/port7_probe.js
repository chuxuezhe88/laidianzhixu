// _qa/port7_probe.js —— 滴答二期「右侧详情面板」功能探针（注入到应用副本里运行）
// 口径：面板是**非模态就地编辑**：点行 → 第三列滑出（列表保持可见、无遮罩）；≤1080px 回落弹窗。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function Q(){return window.__qaApi2}
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function fireChange(el,v){
    if(v!==undefined)el.value=v;
    var ev;
    if(typeof Event==='function')ev=new Event('change',{bubbles:true,cancelable:true});
    else{ev=document.createEvent('Event');ev.initEvent('change',true,true)}
    el.dispatchEvent(ev);
  }
  function fireInput(el,v){
    el.value=v;
    var ev;
    if(typeof Event==='function')ev=new Event('input',{bubbles:true,cancelable:true});
    else{ev=document.createEvent('Event');ev.initEvent('input',true,true)}
    el.dispatchEvent(ev);
  }
  function fireEscape(){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
    else{ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.key='Escape'}
    document.dispatchEvent(ev);
  }
  function fireResize(){
    var ev;
    if(typeof Event==='function')ev=new Event('resize',{bubbles:false});
    else{ev=document.createEvent('Event');ev.initEvent('resize',false,false)}
    window.dispatchEvent(ev);
  }
  function panelOpen(){return $('#nt').classList.contains('detail-open')}
  function panelBody(){return $('#detailPanel .dp-body')}
  function modalOpen(){return !!(A().ui.modal&&$('#modalRoot .modal-backdrop'))}
  function gotoActionList(){var api=A();api.setPage('action');api.ui.tab.action='act_tbl';api.refreshAll()}
  function probeRecs(){return A().dsList('action').filter(function(x){return /^__port7/.test(String(x.name||''))})}
  function mkAction(name){
    var api=A();
    var t=api.dsList('task')[0];
    var r={id:api.uid(),name:name,taskId:t?t.id:'',status:'待办',kind:'',priority:'',
      startDate:'',dueDate:'',completedAt:'',note:'',updatedAt:Date.now(),deletedAt:''};
    api.dsList('action').push(r);
    api.refreshAll();
    return r;
  }
  function recOf(id){return A().dsList('action').filter(function(x){return x.id===id})[0]||null}

  // ===== ① 面板开启：真实点击行 → 第三列滑出、列表保持、无遮罩、行高亮 =====
  function openChecks(){
    var api=A(),R={};
    var a=mkAction('__port7行动甲__');
    R.made=!!a;
    gotoActionList();
    var row=$('#ntPage tr[data-id="'+a.id+'"]');
    R.rowFound=!!row;
    if(!row)return R;
    R.listHasName=tx(row).indexOf('__port7行动甲__')>=0;
    row.click();                                    // ★ 真实点击（走 onClick 委托）
    R.detailOpen=panelOpen();
    R.panelBody=!!panelBody();
    R.panelLabel=tx($('#detailPanel .dp-head h2'));
    R.panelHasTitle=tx($('#detailPanel')).indexOf('__port7行动甲__')>=0;
    R.noBackdrop=!$('.modal-backdrop');
    R.modalRootEmpty=($('#modalRoot').innerHTML==='');
    R.uiDetail=!!api.ui.detail;
    R.uiModalNull=!api.ui.modal;
    R.uiSelSame=!!(api.ui.sel&&api.ui.sel.id===a.id);
    // 列表保持可见（同一记录行仍在 #ntPage 里）
    var row2=$('#ntPage tr[data-id="'+a.id+'"]');
    R.listStillVisible=!!row2&&tx(row2).indexOf('__port7行动甲__')>=0;
    // 行高亮：唯一 sel，且恰是这一行
    R.selHighlight=!!$('#ntPage tr[data-id="'+a.id+'"].sel');
    R.selCount=$$('#ntPage .sel').length;
    // 结构：面板在正文右侧（左缘 ≥ 滚动列右缘），不遮罩
    var panel=$('#detailPanel'),sc=$('#ntScroll');
    if(panel&&sc){
      R.structureOK=(panel.getBoundingClientRect().left>=sc.getBoundingClientRect().right-2);
    }
    R.panelBad=badTokens($('#detailPanel'));
    R.recAId=a.id;
    return R;
  }

  // ===== ② 就地编辑：真实 change/input → 写记录、面板不关、行态联动 =====
  function editChecks(rid){
    var api=A(),R={};
    var a=recOf(rid);
    if(!a)return {err:'no rec'};
    // select 状态 → 已完成（真实 change 事件；onChange 里 select 分支会 refreshAll）
    var sel=$('#detailPanel select[data-pf="status"]');
    R.statusSelFound=!!sel;
    if(sel)fireChange(sel,'已完成');
    R.recStatus=(recOf(rid)||{}).status;
    R.stillOpen=panelOpen()&&!!panelBody();
    R.uiDetailKept=!!(api.ui.detail&&api.ui.detail.id===rid);
    R.rowDoneSel=!!$('#ntPage tr[data-id="'+rid+'"].sel.done')
      ||!!$('#ntPage tr[data-id="'+rid+'"].done.sel');
    // 文本字段：name（input 事件 → 直写记录，不重渲染）
    var nin=$('#detailPanel input[data-pf="name"]');
    R.nameInputFound=!!nin;
    if(nin){
      fireInput(nin,'__port7行动甲·改名__');
      R.recNameNow=(recOf(rid)||{}).name;
      fireInput(nin,'__port7行动甲__');            // 还原
      R.nameRestored=(recOf(rid)||{}).name==='__port7行动甲__';
    }
    // 编辑后行内徽标联动（切回列表重渲染后再看：已完成徽标）
    api.refreshAll();
    var row=$('#ntPage tr[data-id="'+rid+'"]');
    R.rowChipDone=!!(row&&tx(row).indexOf('已完成')>=0);
    R.panelBad2=badTokens($('#detailPanel'));
    return R;
  }

  // ===== ③ 面板内切换记录 + 关闭三途径（X / Esc / 完成） =====
  function switchAndCloseChecks(rid){
    var api=A(),R={};
    var b=mkAction('__port7行动乙__');
    api.openRecord('action',b.id);
    R.switched=tx($('#detailPanel')).indexOf('__port7行动乙__')>=0
      &&tx($('#detailPanel')).indexOf('__port7行动甲__')<0;
    R.switchHighlight=!!$('#ntPage tr[data-id="'+b.id+'"].sel');
    R.stillExactlyOnePanel=$$('#detailPanel .dp-body').length===1;
    // X 关闭
    var x=$('#detailPanel [data-act="detailclose"]');
    R.xBtnFound=!!x;
    if(x)x.click();
    R.xClosed=!panelOpen()&&!api.ui.detail&&$('#detailPanel').innerHTML==='';
    // Esc 关闭
    api.openRecord('action',b.id);
    R.escReopened=panelOpen();
    fireEscape();
    R.escClosed=!panelOpen()&&!api.ui.detail&&!api.ui.modal;
    // 「完成」关闭（落盘 + toast）
    api.openRecord('action',b.id);
    var done=$('#detailPanel [data-act="detaildone"]');
    R.doneBtnFound=!!done;
    if(done)done.click();
    R.doneClosed=!panelOpen()&&!api.ui.detail;
    R.doneToast=tx($('#toast'));
    R.bId=b.id;
    return R;
  }

  // ===== ④ 面板内删除 → 记录墓碑化、面板自愈关闭、行消失 =====
  function deleteChecks(rid,bid){
    var api=A(),R={};
    var origConfirm=window.confirm;
    window.confirm=function(){return true};
    try{
      api.openRecord('action',rid);
      var del=$('#detailPanel [data-act="modaldel"]');
      R.delBtnFound=!!del;
      if(del)del.click();
    }finally{window.confirm=origConfirm}
    R.afterDelPanelClosed=!panelOpen()&&!api.ui.detail;
    R.recTombstoned=(function(){var rr=recOf(rid);return !!(rr&&rr.deletedAt)})();
    R.rowGone=!$('#ntPage tr[data-id="'+rid+'"]');
    // 还原（清墓碑）
    var rr=recOf(rid);if(rr)rr.deletedAt='';
    api.refreshAll();
    R.restored=!!$('#ntPage tr[data-id="'+rid+'"]');
    // 乙记录仍在，供清理
    R.bExists=!!recOf(bid);
    return R;
  }

  // ===== ⑤ 窄屏回落：伪造 innerWidth → 弹窗（含 modal 旧语义不丢）+ 面板自动转弹窗 =====
  function narrowChecks(rid){
    var api=A(),R={};
    var origIW=window.innerWidth;
    function fakeW(v){
      try{Object.defineProperty(window,'innerWidth',{configurable:true,get:function(){return v}});return window.innerWidth===v}
      catch(e){return 'ERR:'+(e&&e.message)}
    }
    R.fakeWorks=fakeW(800);
    // a) 窄屏开记录 → 弹窗（带回退遮罩/表单/保存取消钮）
    api.closeModal();
    api.openRecord('action',rid);
    R.narrowModal=modalOpen();
    R.narrowPanelClosed=!panelOpen()&&!$('#detailPanel .dp-body');
    R.narrowUiModal=!!api.ui.modal;
    R.narrowUiDetail=!api.ui.detail;
    R.narrowModalHasForm=!!$('#modalRoot select[data-pf="status"]');
    R.narrowModalHasSave=!!$('#modalRoot [data-act="modalsave"]');
    R.narrowModalHasCancel=!!$('#modalRoot [data-act="modalcancel"]');
    fireEscape();
    R.narrowEscClosed=!modalOpen()&&!api.ui.modal;
    // b) 宽屏开面板 → 伪造窄屏 + resize 事件 → 自动转弹窗（窄屏回落）
    fakeW(origIW);
    api.openRecord('action',rid);
    R.widePanel=panelOpen()&&!!panelBody();
    fakeW(800);
    fireResize();
    R.convertedByResize=modalOpen()&&!api.ui.detail&&!panelOpen();
    R.convertedPanelCleared=($('#detailPanel').innerHTML==='');
    R.convertedModalHasForm=!!$('#modalRoot select[data-pf="status"]');
    // c) 还原
    fireEscape();
    fakeW(origIW);
    R.iwRestored=(window.innerWidth===origIW);
    R.cleanState=!api.ui.modal&&!api.ui.detail;
    return R;
  }

  // ===== ⑥ 页面/视图切换收面板 =====
  function pageSwitchChecks(rid){
    var api=A(),R={};
    gotoActionList();
    api.openRecord('action',rid);
    R.openBefore=panelOpen();
    api.setPage('home');
    R.closedBySetPage=!panelOpen()&&!api.ui.detail;
    // 视图标签切换（真实点击「今日」）
    gotoActionList();
    api.openRecord('action',rid);
    R.openBefore2=panelOpen();
    // 【v86】行动页的「今日行动」视图 v85 已删（今日行动只剩仪表盘）→ 用首个视图标签验证同一行为
    var vt=$$('#ntPage .nt-vtab')[0];
    R.vtabFound=!!vt;
    if(vt)vt.click();
    R.closedByViewTab=!panelOpen()&&!api.ui.detail;
    gotoActionList();
    return R;
  }

  // ===== ⑦ 面板打开时的脏标记扫描 =====
  function sweepChecks(rid){
    var api=A(),R={};
    api.openRecord('action',rid);
    R.bad=badTokens($('#detailPanel'));
    R.badList=badTokens($('#ntPage'));
    R.listIntact=!!$('#ntPage tr[data-id="'+rid+'"]');
    api.closeModal();
    R.closed=!panelOpen();
    return R;
  }

  // ===== ⑧ 布局测量（过渡结束后由 WRITER 第二阶段调用）：第三列 ≈400px、列表区未被压没 =====
  function layoutChecks(rid){
    var R={};
    R.open=panelOpen();
    var cols=getComputedStyle($('#nt')).gridTemplateColumns.split(' ').filter(function(x){return x});
    R.gridCols=cols.length;
    R.lastCol=cols[cols.length-1];
    R.lastColWidth=Math.round(parseFloat(cols[cols.length-1])||0);
    R.thirdColIs400=(R.lastColWidth>=395&&R.lastColWidth<=405);
    var sc=$('#ntScroll');
    R.scrollWidth=Math.round(sc.getBoundingClientRect().width);
    R.listAreaVisible=(R.scrollWidth>=360);
    var panel=$('#detailPanel');
    R.panelRightAligned=Math.abs((panel.getBoundingClientRect().right)-(window.innerWidth))<=3;
    return R;
  }

  // ===== 清理：移除全部 __port7 探针记录 =====
  function cleanup(){
    var api=A(),R={};
    var recs=probeRecs();
    R.removed=recs.length;
    recs.forEach(function(r){
      var arr=api.dsList('action');
      var i=arr.indexOf(r);
      if(i>=0)arr.splice(i,1);
    });
    api.refreshAll();
    R.cleaned=probeRecs().length===0;
    R.panelClosed=!panelOpen();
    return R;
  }

  window.__port7probe={
    openChecks:openChecks,editChecks:editChecks,switchAndCloseChecks:switchAndCloseChecks,
    deleteChecks:deleteChecks,narrowChecks:narrowChecks,pageSwitchChecks:pageSwitchChecks,
    sweepChecks:sweepChecks,layoutChecks:layoutChecks,cleanup:cleanup,
    prepareLayout:function(rid){A().openRecord('action',rid);return panelOpen()}
  };
})();
