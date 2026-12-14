// ============================================================================
/* QA-EXPOSE-ANCHOR */
/* #if QA */
function qaOn(){
  try{return !!(window.__QA_FORCE||/[?&]qa=1/.test(location.search))}catch(e){return false}
}
// 暴露面：测试用的只读入口（含少量写回函数）。**不要在这里加业务逻辑**。
function qaExpose(){
  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,dsFields:dsFields,
    openRecord:openRecord,closeModal:closeModal,backlinksOf:backlinksOf,edgeRows:edgeRows,
    BACKLINKS:BACKLINKS,DATE_F:DATE_F,DEV_PREFIX:(typeof DEV_PREFIX=="undefined"?0:DEV_PREFIX),
    clearSample:clearSample,normalize:function(o){return normalize(o)},
    recTitle:recTitle,SECT2:SECT2,linkMatch:linkMatch,findById:findById,dsList:dsList,pageSelHTML:pageSelHTML,
    devId:(function(){try{return localStorage.getItem("wb_xiren_devid_v1")}catch(e){return null}})()};
  window.__qaApi2={tombstone:tomb,isGone:isGone,liveList:liveList,liveRec:liveRec,
    habitFreqInfo:habitFreqInfo,habitDueOn:habitDueOn,habitWeekCount:habitWeekCount,habitWeekGoal:habitWeekGoal,
    habitFreqText:habitFreqText,habitQuotaText:habitQuotaText,habitStreakUnit:habitStreakUnit,
    habitBestStreak:habitBestStreak,toggleHabitLog:toggleHabitLog,habitMonthStat:habitMonthStat,
    todayStr:todayStr,addDays:addDays,weekStartOf:weekStartOf,weekdayLabel:weekdayLabel,
    isPaused:isPaused,setDone:setDone,isDone:isDone,
    kindOptsOf:kindOptsOf,addKindTo:addKindTo,removeKindFrom:removeKindFrom,kindUsedIn:kindUsedIn,
    sourceOpts:sourceOpts,sourceName:sourceName,sourceIdsMatch:sourceIdsMatch,
    // 【P0-A】双槽与恢复态的可测面（startRecovery 会改 DOM，测试用完调 recoverHide）
    loadLocalStrict:loadLocalStrict,loadLocal:loadLocal,slotRead:slotRead,slotWrite:slotWrite,
    slotCur:slotCur,slotKey:slotKey,quarantineRaw:quarantineRaw,corruptKeys:corruptKeys,
    startRecovery:startRecovery,recoverRetry:recoverRetry,recoverHide:recoverHide,
    // 【P0-B/P0-C】错误留痕 / 快照 / 导入预览的可测面
    safe:safe,pushErr:pushErr,errList:errList,errClear:errClear,
    note:note,noteList:noteList,noteClear:noteClear,
    snapWrite:snapWrite,snapList:snapList,snapRestore:snapRestore,snapKeys:snapKeys,
    normalizeReport:normalizeReport,stageImport:stageImport,applyImport:applyImport,parseCapture:parseCapture,
    inboxNoteFromCapture:inboxNoteFromCapture,inboxConversion:inboxConversion,captureSubmit:captureSubmit,
    executionNowItems:executionNowItems,executionTimeline:executionTimeline,executionSummary:executionSummary,
    migrateReport:function(){return store.migrated},migrateParseProgress:migrateParseProgress,
    update:{check:updCheck,state:UPDATE,src:updSrc,setUrl:updSetUrl,compare:updIsNewer,major:updMajor,should:updShouldAutoCheck},
    cancelImport:cancelImport,setDiagHTML:setDiagHTML,
    // 注意：__api.data 是**暴露那一刻的引用**；导入/恢复会重新赋值 data，取最新值必须用它
    getData:function(){return data}};
  window.__qaReady=true;
}
/* #endif */
function boot(){
  applyTheme(themePref());   // 【v84】首帧脚本已落过一次，这里兜住「首帧读不到 localStorage」的情况
  applyHomeStyle(homeStylePref());   // 【v132.2】首页风格：根属性兜底（首帧不读它，避免多一次 localStorage 访问）
  bindSystemTheme();        // 【v84】跟随系统：只在 auto 下生效，幂等
  bindStatic();
  // 【P0-A】加载守卫：读不出来就进恢复态 —— 绝不 seed 顶替、绝不写盘、不连云。
  //   旧写法（loadLocal 为空就 seed）会把「坏数据」变成「示例数据」并在 500ms 后写回，
  //   那是唯一能一次性抹掉用户全部记录的路径（P0-A 就是为了掐断它）。
  //   bootForceSeed 只在恢复态「用示例数据开始」里置位，且立刻落盘（否则下次启动又会读到坏数据）。
  if(bootForceSeed){
    data=normalize(seed());
    bootForceSeed=false;
    doSave();
  } else if(HOST.recovery){
    // 【P0-A·桌面版】宿主数据文件坏了、本机也没有可用数据 → 进恢复态（不 seed、不写盘）
    var hr=HOST.recovery;
    HOST.recovery=null;
    startRecovery(hr);
    return;
  } else if(HOST.loaded){
    // 【M1】宿主数据优先：用 HOST.loaded 传递而不是给 boot 加参数 ——
    //   【B1 后】boot 已不再被 QA 注入（出口改走 qaExpose + ?qa=1），但"不加参数"仍是约定：
    //   签名和调用点是外部（bootWithHost / DOMContentLoaded）与探针共同的稳定面。
    data=normalize(HOST.loaded);
    HOST.loaded=null;
  } else {
    var ld=loadLocalStrict();
    if(!ld.ok){startRecovery(ld);return}
    var shadow=ld.data?null:nativeShadowRead();
    data=normalize(ld.data||shadow||seed());
  }
  // 【v106】迁移后立刻落盘：否则磁盘上的 version 永远是旧的，下次启动会再迁一遍
  //   （迁移是幂等的，但没必要），迁移快照也会被同一份旧原文反复覆盖。
  //   恢复态分支在上面已 return，不会走到这里。
  if(store.migrated)doSave();   // 迁移是一次性事件：立即落盘，不等 500ms 防抖（冒烟/短会话也留得下）
  ensureAutoReports();                   // 【第八批·第七回】报表自动创建（日报=每日 / 月报=月末建下月+月初三天兜底）
  ui.pdate={plan:todayStr()};
  ui.vcfg=loadVcfg();                 // 【VIEWCFG】视图分组/排序配置（独立存储，不进 data）
  fcRestore();                        // 【第八批·第五回】番茄钟计时器恢复（running 状态跨刷新续跑）
  PAGES.forEach(function(p){ui.tab[p.id]=p.views[0].key});
  syncAutoRun();                     // 【S2·云同步】开机自动拉取（全异步+静默，绝不阻塞启动）
  refreshAll();
  reminderNotifySystem();
  reminderScheduleSync();            // W2：启动即同步后台调度
  reminderCatchUp();                 // 09:00 后打开应用补发当天提醒
  reminderBindNativeEvents();        // W3：托盘「立即检查」事件
  reminderSyncBackgroundMode();      // W3：Windows 后台模式/关窗行为
  reminderBindTimer();               // 【v134】09:00 后到点补提醒；应用关闭时错过则下次启动
  // 【M1】首次迁移（浏览器数据搬进文件）→ 启动就落一次盘，别等用户改东西才写
  if(HOST.needFlush&&store.mode==='host')setTimeout(function(){scheduleSave()},0);
  widgetPublish('boot');             // 【v74】冷启动首帧就推一次；必须插在 tryReconnect 之前（qa 锚点 + 数据最终态见文档）
  /* #if QA */
  // 两条暴露路径并存：
  //   ① 老套件（_qa 里 51 个）仍把 __qaExpose 插到 QA-EXPOSE-ANCHOR 处 —— 它们靠"函数存在即调用"，
  //      页面不关心它叫什么都行，只要在 boot 末尾调用一次；
  //   ② 新出口 qaExpose（本文件自带），只在 ?qa=1 时执行，供 _qa/run.js 与后续套件使用。
  // 这样 boot 的内部结构怎么改都不影响任何一个套件（B1/B5 的解耦目标）。
  if(typeof __qaExpose==='function'){try{__qaExpose()}catch(e){note('qa.expose')}}
  if(qaOn())qaExpose();
  /* #endif */
  updBootCheck();                    // 【v107】有更新源且距上次 ≥24h → 静默检查一次
  tryReconnect();
}
document.addEventListener('DOMContentLoaded',bootWithHost);   // 【M1】先问宿主有没有数据文件
})();
