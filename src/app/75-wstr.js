// ============================================================================
function wstr(v,n){
  var s=(v==null?'':String(v)),lim=n||24;
  return s.length>lim?s.slice(0,lim):s;
}
// 单卡兜底：一张卡算炸了只让这张卡变 null，不许拖垮整包
function widgetCard(fn){
  try{return fn()}catch(e){pushErr('widget.card',e);return null}
}
function widgetTodayStat(doc,today){
  doc=doc||data;
  var acts=0;
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){if(actTodayFilter(a))acts++});
  var hab=liveRows((doc.habit&&doc.habit.defs)||[]);
  var hd=0;
  hab.forEach(function(h){if(hasLogOnFor(doc,h.id,today))hd++});
  var td=taskDueTotalFor(doc,today);
  return {actions:acts,habitsDone:hd,habitsTotal:hab.length,
    tasksDone:td.done,tasksTotal:td.total,due3:collectDueFor(doc,today).length};
}
function widgetSnapshotFor(doc,now){
  var nowMs=(now&&now.getTime)?now.getTime():(typeof now==='number'?now:Date.now());
  var today=ymd(new Date(nowMs));
  var nowHM=fcHHMM(nowMs);
  var snap={v:1,generatedAt:nowMs,date:today,time:nowHM};

  // 【v94】snap.billing（记账小组件卡）随记账模块删除

  snap.today=widgetCard(function(){
    return widgetTodayStat(doc,today);
  });

  return snap;
}
function widgetSnapshot(){
  return widgetSnapshotFor(data,Date.now());
}
// 找原生宿主。每次调用都**重新读** window，绝不缓存：
//   ① 原生注入可能晚于脚本执行；② 测试会在 boot 之后塞假宿主，缓存会让它永远看不见。
// 依次试三个名字：命名分歧不该表现成"小组件永远不更新，而且没有任何报错"。
function widgetHost(){
  try{
    var names=['WBWidget','AndroidWidget','HarmonyWidget'],i,h;
    for(i=0;i<names.length;i++){
      h=window[names[i]];
      if(h&&typeof h.publish==='function')return h;
    }
  }catch(e){note('widget.host')}
  return null;
}
var widgetLastJson='';
// 推送。必须是**同步 void**：不进 doSave 的 Promise 链、不写 store.*、不调 scheduleSave。
//   进了 Promise 链 → 宿主一卡，顶栏就永远停在"保存中"；调了 scheduleSave → 保存/推送互相触发。
function widgetPublish(reason){
  try{
    var host=widgetHost();
    if(!host)return;                 // 无宿主（网页版）→ 静默 no-op
    var str=JSON.stringify(widgetSnapshot());
    if(str===widgetLastJson)return;  // 内容没变不重推（省掉一次落盘 + 一次卡片刷新）
    host.publish(str);
    widgetLastJson=str;              // 只在推送成功后才记：宿主临时不可用不会被永久去重掉
  }catch(e){pushErr('widget.push',e)}
}
function widgetInstall(){
  try{
    document.addEventListener('visibilitychange',function(){
      if(document.visibilityState==='hidden')widgetPublish('hidden');
    });
  }catch(e){note('widget.install')}
}
