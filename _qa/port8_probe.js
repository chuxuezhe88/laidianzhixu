// _qa/port8_probe.js —— 主题标签体系探针（三期建；【2026-10-16】task/action 卸载后重构）
// 口径：主题（content.topics）现由 note/collection/idea/mplan/mstat/qa 挂载；task/action 已卸外键。
//   本探针保留「tags 芯片挂/摘 + 反链渲染 + linkMatch 多值语义」的活体覆盖（载体换成 note/collection），
//   并对 task/action 侧加**负向防复活**检查（编辑器无芯片、页面无过滤条、反链无组）。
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
  function fireChange(el,v){
    if(v!==undefined)el.value=v;
    var ev;
    if(typeof Event==='function')ev=new Event('change',{bubbles:true,cancelable:true});
    else{ev=document.createEvent('Event');ev.initEvent('change',true,true)}
    el.dispatchEvent(ev);
  }
  function goto(pg,tab){var api=A();api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}

  // 探针主题（临时建，用后清理——不动种子，避免锚死 idx）
  function mkTopic(name){var t={id:'p8tp_'+Date.now()+'_'+Math.random().toString(36).slice(2,6),name:name,color:''};A().data.content.topics.push(t);return t}

  // ===== ① 主题挂载：note 编辑器 tags 芯片 真实点击挂 / 摘 =====
  function tagChipChecks(){
    var api=A(),R={};
    var nt1=api.dsList('note')[0],tp=mkTopic('__port8主题甲__');
    var orig=(nt1.topicIds||[]).slice();
    R.tpName=tp.name;
    api.openRecord('note',nt1.id);
    var chip=$('#detailPanel .nchip[data-act="tagtoggle"][data-key="topicIds"][data-tagid="'+tp.id+'"]');
    R.chipFound=!!chip;
    R.offInit=!!(chip&&!chip.classList.contains('on'));
    if(chip)chip.click();
    R.added=(nt1.topicIds||[]).indexOf(tp.id)>=0;
    var chip2=$('#detailPanel .nchip[data-act="tagtoggle"][data-key="topicIds"][data-tagid="'+tp.id+'"]');
    R.onAfterAdd=!!(chip2&&chip2.classList.contains('on'));
    R.checkMark=!!(chip2&&tx(chip2).indexOf('✓')>=0);
    if(chip2)chip2.click();
    R.removed=(nt1.topicIds||[]).indexOf(tp.id)<0;
    var chip3=$('#detailPanel .nchip[data-act="tagtoggle"][data-key="topicIds"][data-tagid="'+tp.id+'"]');
    R.offAfterRemove=!!(chip3&&!chip3.classList.contains('on'));
    R.panelBad=badTokens($('#detailPanel'));
    // 还原
    nt1.topicIds=orig;api.closeModal();api.refreshAll();
    R.tpId=tp.id;
    return R;
  }

  // ===== ② 反链：主题「关联」区出现「笔记 / 收藏」组（task/action 组必须**不存在**）=====
  function backlinkChecks(){
    var api=A(),R={};
    var nt1=api.dsList('note')[0],co1=api.dsList('collection')[0];
    var tp1=mkTopic('__port8主题乙__'),tp2=mkTopic('__port8主题丙__');
    var oNt=(nt1.topicIds||[]).slice(),oCo=(co1.topicIds||[]).slice();
    nt1.topicIds=[tp1.id,tp2.id];co1.topicIds=[tp1.id];   // note 双挂（linkMatch 多值），collection 单挂
    api.refreshAll();
    api.openRecord('topic',tp1.id);
    var npks=$$('#detailPanel .npk').map(tx);
    R.hasNoteEdge=npks.some(function(x){return x.indexOf('笔记')===0});
    R.hasCollEdge=npks.some(function(x){return x.indexOf('收藏')===0});
    R.noTaskEdge=!npks.some(function(x){return x.indexOf('任务')===0});
    R.noActionEdge=!npks.some(function(x){return x.indexOf('行动')===0});
    // 子标签条是**按 BACKLINKS 边无条件渲染**的（不看有无数据）→ 复活一条边必多一个子标签，
    // 这是比「关联组」更灵敏的卸载守卫（组依赖数据、标签不依赖）。
    R.noTaskSubtab=!$('#detailPanel [data-subtab="task"]');
    R.noActionSubtab=!$('#detailPanel [data-subtab="action"]');
    R.noteTitle=String(api.recTitle('note',nt1)||'');
    R.collTitle=String(api.recTitle('collection',co1)||'');
    var pt=tx($('#detailPanel'));
    R.showsNoteChild=pt.indexOf(R.noteTitle)>=0;
    R.showsCollChild=pt.indexOf(R.collTitle)>=0;
    R.panelBad=badTokens($('#detailPanel'));
    // 子标签过滤：点「笔记」→ 只剩笔记组
    var st=$('#detailPanel [data-subtab="note"]');
    R.subtabFound=!!st;
    if(st)st.click();
    var pt2=tx($('#detailPanel'));
    R.subtabNoteOnly=(pt2.indexOf(R.noteTitle)>=0)&&(pt2.indexOf(R.collTitle)<0);
    var stAll=$('#detailPanel [data-subtab="_all"]');
    if(stAll)stAll.click();
    api.closeModal();
    // 多值语义：tp2 的反链里也显示这条 note（linkMatch 数组命中）
    api.openRecord('topic',tp2.id);
    var pt3=tx($('#detailPanel'));
    R.multiHitShowsNote=pt3.indexOf(R.noteTitle)>=0;
    R.multiHitNoColl=pt3.indexOf(R.collTitle)<0;
    R.panelBad2=badTokens($('#detailPanel'));
    api.closeModal();
    // 还原
    nt1.topicIds=oNt;co1.topicIds=oCo;api.refreshAll();
    R.tpId1=tp1.id;R.tpId2=tp2.id;
    return R;
  }

  // ===== ③ task/action 卸载守卫：编辑器无主题芯片 =====
  function taskActionUnloadChecks(){
    var api=A(),R={};
    var tk1=api.dsList('task')[0],ac1=api.dsList('action')[0];
    api.openRecord('task',tk1.id);
    R.taskNoChip=!$('#detailPanel .nchip[data-key="topicIds"]');
    R.taskPanelBad=badTokens($('#detailPanel'));
    api.closeModal();
    api.openRecord('action',ac1.id);
    R.actionNoChip=!$('#detailPanel .nchip[data-key="topicIds"]');
    R.actionPanelBad=badTokens($('#detailPanel'));
    api.closeModal();
    // 页面级：task 页过滤条恰 2 条（levelId/kind），action 页 0 条
    goto('task','tasks');
    var sels=$$('#ntPage select[data-pgfilter]').map(function(e){return e.getAttribute('data-pgfilter')});
    R.taskSelKeys=sels;
    R.taskNoTopicSel=sels.indexOf('topicIds')<0;
    R.taskSelCount=sels.length;
    goto('action','actions');
    R.actionSelCount=$$('#ntPage select[data-pgfilter]').length;
    R.actionNoTopicSel=!$('#ntPage select[data-pgfilter="topicIds"]');
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ④ 字段闸门回归：无该字段的视图不出过滤条 =====
  function gateChecks(){
    var api=A(),R={};
    goto('checkin','logs');
    R.logsSelects=$$('#ntPage select[data-pgfilter]').length;   // habitlog 无页级 sel → 0
    R.logsHasRows=$$('#ntPage .nt-li').length>0;
    goto('habit','habits');
    R.habitsSelects=$$('#ntPage select[data-pgfilter]').length; // 习惯视图只有 levelId 字段命中 → 1
    return R;
  }

  // ===== ⑤ 脏标记扫描（主题编辑器 + task/action 卸载后）=====
  function sweepChecks(){
    var api=A(),R={};
    api.openRecord('topic',api.data.content.topics[0].id);
    R.topicBad=badTokens($('#detailPanel'));
    api.closeModal();
    goto('task','tasks');
    R.taskBad=badTokens($('#ntPage'));
    goto('action','acttoday');
    R.actionBad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ⑥ 清理：移除探针主题 + 还原挂载 =====
  function cleanup(){
    var api=A(),R={};
    // 主题：删探针建的
    api.data.content.topics=api.data.content.topics.filter(function(tp){
      return String(tp.name||'').indexOf('__port8')!==0;
    });
    // 记录侧残留引用清掉（防 normalize 兜底前的悬空）
    ['note','collection','task','action'].forEach(function(ds){
      api.dsList(ds).forEach(function(r){
        if(Array.isArray(r.topicIds))r.topicIds=r.topicIds.filter(function(id){
          return !/^p8tp_/.test(String(id));
        });
      });
    });
    api.refreshAll();
    R.topicsLeft=api.data.content.topics.filter(function(tp){return String(tp.name||'').indexOf('__port8')===0}).length;
    R.noProbeText=tx($('#ntPage')).indexOf('__port8')<0;
    goto('home','acttoday');   // 回首页（避免停在半清理态）
    R.homeBad=badTokens($('#ntPage'));
    return R;
  }

  window.__port8probe={
    tagChipChecks:tagChipChecks,backlinkChecks:backlinkChecks,
    taskActionUnloadChecks:taskActionUnloadChecks,
    gateChecks:gateChecks,sweepChecks:sweepChecks,cleanup:cleanup
  };
})();
