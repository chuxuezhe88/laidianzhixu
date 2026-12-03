// _qa/port12_probe.js —— 第八批·第五回 专项探针（番茄钟 / 空选项 / VCFG 全站开放）
// ⚠️ 本文件禁止出现 script 闭合标签样式子串（会截断内联脚本块）。
(function(){
  'use strict';
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function A(){return window.__api}
  function F(){return window.__qaFc}
  function goto(pg,tab){var api=A();api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}

  // ===== ① 番茄钟渲染 =====
  function focusRenderChecks(){
    var api=A(),R={};
    F().fcReset();
    goto('focus','timer');
    R.pageFound=!!api.PAGES.filter(function(p){return p.id==='focus'})[0];
    R.tabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.hasWrap=$$('#ntPage .fc-wrap').length===1;
    R.modeBtns=$$('#ntPage .fc-mode').map(tx);
    R.pomoOn=(function(){var b=$$('#ntPage .fc-mode')[0];return !!b&&b.className.indexOf('on')>=0})();
    R.clock=tx($('#fcClock'));
    R.btnTexts=$$('#ntPage .fc-btns .fc-btn').map(tx);
    R.hasLinkSel=!!$('#ntPage select[data-fclink]');
    R.linkFirstValue=(function(){var o=$('#ntPage select[data-fclink] option');return o?o.getAttribute('value'):null})();
    R.linkFirstText=(function(){var o=$('#ntPage select[data-fclink] option');return o?tx(o):null})();
    R.linkGroups=$$('#ntPage select[data-fclink] optgroup').map(function(g){return g.getAttribute('label')});
    R.todayLine=tx($('#ntPage .fc-today'));
    // 概览卡（侧区第一张恒为「概览」；focus 页四项指标）
    R.ovTitles=$$('#ntPage .page-aside .ov-item .ov-k').map(tx);
    R.ovValues=$$('#ntPage .page-aside .ov-item .ov-v').map(function(e){return tx(e)});
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // 计时流程：伪造 elapsed=125 秒 → 结束 → 应记一条 2 分钟（带关联与时间段的完整记录）
  function focusFlowChecks(){
    var api=A(),R={},f=F();
    f.fcReset();goto('focus','timer');
    var id0='p12_act_'+Date.now();
    api.data.dev.actions.push({id:id0,name:'ZZZ 关联目标行动',status:'待办',taskId:'',updatedAt:0,deletedAt:''});
    api.refreshAll();
    var before=api.data.report.pomodoro.length;
    var st=f.fcState();
    st.link='action:'+id0;
    st.elapsed=125;st.running=false;st.wall0=0;
    f.fcFinish();
    R.added=api.data.report.pomodoro.length-before;
    var rec=api.data.report.pomodoro[api.data.report.pomodoro.length-1];
    R.minutes=rec?rec.minutes:null;
    R.dateToday=!!rec&&rec.date===api.todayStr();
    R.hasStart=!!rec&&/^\d{2}:\d{2}$/.test(rec.startAt||'');
    R.hasEnd=!!rec&&/^\d{2}:\d{2}$/.test(rec.endAt||'');
    R.actionLinked=!!rec&&rec.actionId===id0;
    R.noHabitlog=!!rec&&!rec.habitlogId;
    R.clockAfter=tx($('#fcClock'));
    R.elapsedAfter=f.fcElapsed();
    // habitlog 关联：再记一条挂打卡的
    var hl=api.data.habit.logs[0];
    if(hl){
      var before2=api.data.report.pomodoro.length;
      var st2=f.fcState();
      st2.link='habitlog:'+hl.id;
      st2.elapsed=61;st2.running=false;st2.wall0=0;
      f.fcFinish();
      var rec2=api.data.report.pomodoro[api.data.report.pomodoro.length-1];
      R.habitlinked=!!rec2&&rec2.habitlogId===hl.id&&rec2.minutes===1;
      R.added2=api.data.report.pomodoro.length-before2;
      // 供后续概览校验：记录引用留一份计数基准（先别清）
    }
    // 清理测试数据
    api.data.dev.actions=api.data.dev.actions.filter(function(x){return x.id!==id0});
    f.fcReset();
    api.refreshAll();
    return R;
  }

  // 模式切换 + 不足 1 分钟不记
  function focusModeChecks(){
    var api=A(),R={},f=F();
    f.fcReset();
    f.fcSetMode('stop');
    R.modeStop=f.fcState().mode;
    goto('focus','timer');
    R.clockStop=tx($('#fcClock'));
    // 正计时下 clock 应为 00:00
    var before=api.data.report.pomodoro.length;
    var st=f.fcState();
    // ⚠️ 用 20 秒（<30）：fcFinish 的 mins=Math.round(e/60)，30 秒会被四舍五入记 1 分钟——
    //    实现的有意设计（"不足 1 分钟"实为"不足半分钟"），测试值必须落在 29 秒以内。
    st.elapsed=20;st.running=false;st.wall0=0;
    f.fcFinish();
    R.shortNotRecorded=(api.data.report.pomodoro.length===before);
    // 计时中拒绝切换模式
    f.fcSetMode('pomo');
    R.modeBack=f.fcState().mode;
    f.fcReset();
    api.refreshAll();
    return R;
  }

  // ===== ② 空选项（未选择 → select 显示空白） =====
  function emptyOptChecks(){
    var api=A(),R={};
    var id='p12t_'+Date.now(),idb=id+'_b';
    api.data.dev.tasks.push({id:id,title:'ZZZ 空选项任务',status:'',priority:'',levelId:'',kind:'',updatedAt:0,deletedAt:''});
    api.refreshAll();
    api.openRecord('task',id);
    R.hostIsDetail=!!$('#detailPanel select[data-pf="status"]');
    function readSel(k){
      var s=document.querySelector('#detailPanel select[data-pf="'+k+'"]');
      if(!s)return null;
      var o=s.querySelector('option');
      return {v:o?o.getAttribute('value'):null,sel:!!(o&&o.selected),cur:s.value,optCount:s.querySelectorAll('option').length};
    }
    R.status=readSel('status');
    R.priority=readSel('priority');
    R.levelId=readSel('levelId');
    // 有值对照：status='已完成' → 空项不被选中，选中值=已完成
    api.data.dev.tasks.push({id:idb,title:'ZZZ 有值任务',status:'已完成',updatedAt:0,deletedAt:''});
    api.refreshAll();
    api.openRecord('task',idb);
    R.statusValued=readSel('status');
    // 清理
    api.data.dev.tasks=api.data.dev.tasks.filter(function(x){return x.id!==id&&x.id!==idb});
    api.closeModal();api.refreshAll();
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ③ VCFG 全站开放 =====
  function vcfgAllChecks(){
    var api=A(),R={};
    // 原白名单之外的视图：level/board（看板）
    goto('level','board');
    R.boardHasBar=!!$('#ntPage .vcfg');
    R.boardSelCount=$$('#ntPage .vcfg select').length;
    R.boardOptions=$$('#ntPage .vcfg select[data-vcfg="groupBy"] option').map(tx);
    // 无 ds 视图：review/prog（进度盘，纯面板）→ 无配置条
    // （【第十二批】home/state 已删；改用同属「无 ds 面板类」的 review/prog 守同一闸门）
    goto('review','prog');
    R.stateHasBar=!!$('#ntPage .vcfg');
    // quality/list（原非白名单表格）
    goto('quality','list');
    R.qualHasBar=!!$('#ntPage .vcfg');
    // 排序生效（level/list，name 降序）：行序 = 名称倒序
    goto('level','list');
    var pgv=null;
    api.PAGES.forEach(function(p){if(p.id==='level')p.views.forEach(function(x){if(x.key==='list')pgv=x})});
    R.viewFound=!!pgv;
    window.__qaVcfg.setVcfg(pgv,{sortBy:'name',sortDir:'desc'});
    R.vcfgStored=JSON.stringify(api.ui.vcfg[pgv.key]||{});
    R.firstRow=(function(){var tr=$$('#ntPage .nt-tbl tbody tr')[0];return tr?tx(tr).slice(0,50):null})();
    R.expectFirstName=(function(){
      var arr=api.data.level.items.map(function(l){return l.name||''}).sort();
      return arr[arr.length-1];
    })();
    R.lastFirstName=(function(){var arr=api.data.level.items.map(function(l){return l.name||''}).sort();return arr[0]})();
    // 分组生效（level/list，按状态分组 → 表内分组头行）
    window.__qaVcfg.setVcfg(pgv,{groupBy:'status'});
    R.grouprows=$$('#ntPage .nt-tbl .nt-grouprow').length;
    // 清除 → 分组头行消失、vcfg 复位
    window.__qaVcfg.setVcfg(pgv,{groupBy:'off',sortBy:'off'});
    R.grouprowsAfterClear=$$('#ntPage .nt-tbl .nt-grouprow').length;
    R.vcfgAfterClear=JSON.stringify(api.ui.vcfg[pgv.key]||{});
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  window.__port12probe={
    focusRenderChecks:focusRenderChecks,
    focusFlowChecks:focusFlowChecks,
    focusModeChecks:focusModeChecks,
    emptyOptChecks:emptyOptChecks,
    vcfgAllChecks:vcfgAllChecks
  };
  window.__port12ready=true;
})();
