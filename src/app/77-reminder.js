// ===== v134 行动提醒（MVP）=====
// 只读派生：不改 dueDate、不新增行动字段。提醒窗口是截止日当天 09:00 起，
// 当天只做一次汇总；应用关闭时错过，下次打开补提醒。
var REMINDER_LS_KEY='wb_action_reminder_v1';
var REMINDER_HOUR=9;

function reminderParentClosed(doc,a){
  if(!a||!a.taskId)return false;
  var t=findById(((doc&&doc.dev&&doc.dev.tasks)||[]),a.taskId);
  if(!t)return false;
  return isGone(t)||isAbandoned(t)||t.status==='已完成';
}
function reminderCandidates(doc,today){
  doc=doc||data;
  var out=[];
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){
    if(!a||isGone(a)||isAbandoned(a))return;
    if(a.status!=='待办'&&a.status!=='推进中')return;
    if(!a.dueDate||a.dueDate>today)return;
    if(reminderParentClosed(doc,a))return;
    out.push(a);
  });
  out.sort(function(a,b){
    var x=String(a.dueDate||''),y=String(b.dueDate||'');
    if(x!==y)return x<y?-1:1;
    return String(a.name||'').localeCompare(String(b.name||''));
  });
  return out;
}
function reminderSummary(doc,today){
  var rows=reminderCandidates(doc,today);
  var overdue=rows.filter(function(a){return a.dueDate<today}).length;
  return {total:rows.length,overdue:overdue,dueToday:rows.length-overdue,rows:rows};
}
function reminderState(){
  var s=null;
  try{s=JSON.parse(lsGet(REMINDER_LS_KEY)||'null')}catch(e){s=null}
  if(!s||typeof s!=='object')s={};
  return {
    lastNotifiedDate:typeof s.lastNotifiedDate==='string'?s.lastNotifiedDate:'',
    dismissedDate:typeof s.dismissedDate==='string'?s.dismissedDate:'',
    lastCount:Number(s.lastCount)||0
  };
}
function reminderSaveState(s){
  try{lsSet(REMINDER_LS_KEY,JSON.stringify(s))}catch(e){note('reminder.save')}
}
function reminderEnabled(){return String(data.settings&&data.settings.reminderOn||'0')==='1'}
function reminderSystemEnabled(){return String(data.settings&&data.settings.reminderSystem||'0')==='1'}
function reminderBackgroundEnabled(){return String(data.settings&&data.settings.reminderBackground||'0')==='1'}
function reminderRequestBackgroundPermission(){
  if(!reminderBackgroundEnabled())return;
  try{
    if(window.WBNotify&&typeof window.WBNotify.requestExact==='function')window.WBNotify.requestExact();
  }catch(e){note('reminder.exact')}
}
// W2：把「提醒所需的行动/任务快照 + 下一次 09:00」交给原生壳。
// 原生层只负责到点发通知；业务口径仍由 W1 的 reminderCandidates 保持。
function reminderSchedulePayload(doc){
  doc=doc||data;
  var actions=liveRows((doc.dev&&doc.dev.actions)||[]).filter(function(a){
    return a&&a.dueDate&&(a.status==='待办'||a.status==='推进中');
  }).map(function(a){
    return {id:a.id,status:a.status,dueDate:a.dueDate,taskId:a.taskId||''};
  });
  var tasks=liveRows((doc.dev&&doc.dev.tasks)||[]).map(function(t){
    return {id:t.id,status:t.status};
  });
  return JSON.stringify({actions:actions,tasks:tasks});
}
function reminderScheduleSync(){
  try{
    if(!window.WBNotify)return;
    var on=reminderEnabled()&&reminderSystemEnabled()&&reminderBackgroundEnabled();
    if(!on){
      if(typeof window.WBNotify.cancel==='function')window.WBNotify.cancel();
      return;
    }
    if(typeof window.WBNotify.setSchedule!=='function')return;
    window.WBNotify.setSchedule(reminderSchedulePayload(data),reminderNextAt(new Date()).getTime());
  }catch(e){note('reminder.schedule')}
}
// 09:00 后打开应用时补一次：闹钟被系统延后/杀掉时，用户仍能看到原生通知。
// 原生层用 last_posted_date 去重，同一天不会重复；09:00 前不补。
function reminderCatchUp(){
  try{
    if(!window.WBNotify||typeof window.WBNotify.postNow!=='function')return;
    if(!(reminderEnabled()&&reminderSystemEnabled()&&reminderBackgroundEnabled()))return;
    if(new Date().getHours()<REMINDER_HOUR)return;
    window.WBNotify.postNow(reminderSchedulePayload(data));
  }catch(e){note('reminder.catchup')}
}
// Windows：后台模式开关/开机启动交给 Tauri 命令；Web 与 Android 无操作。
function reminderSyncBackgroundMode(){
  try{
    if(!window.__TAURI__||!window.__TAURI__.core||typeof window.__TAURI__.core.invoke!=='function')return;
    var enabled=reminderEnabled()&&reminderSystemEnabled()&&reminderBackgroundEnabled();
    window.__TAURI__.core.invoke('set_background_mode',{enabled:!!enabled}).catch(function(){note('reminder.background')});
  }catch(e){note('reminder.background')}
}
function reminderSetAutostart(enabled){
  try{
    if(!window.__TAURI__||!window.__TAURI__.core||typeof window.__TAURI__.core.invoke!=='function')return;
    window.__TAURI__.core.invoke('set_autostart',{enabled:!!enabled}).catch(function(){note('reminder.autostart')});
  }catch(e){note('reminder.autostart')}
}
var _reminderNativeBound=false;
function reminderBindNativeEvents(){
  if(_reminderNativeBound)return;
  _reminderNativeBound=true;
  try{
    if(window.__TAURI__&&window.__TAURI__.event&&typeof window.__TAURI__.event.listen==='function'){
      window.__TAURI__.event.listen('reminder-check',function(){
        reminderNotifySystem();
        reminderScheduleSync();
      });
    }
  }catch(e){note('reminder.events')}
}
function reminderRefreshNativeStatus(){
  var el=document.getElementById('reminderNativeStatus');
  if(!el)return;
  try{
    if(window.WBNotify&&typeof window.WBNotify.status==='function'){
      var s=JSON.parse(window.WBNotify.status()||'{}');
      el.textContent='Android · 通知 '+(s.notification?'已授权':'未授权')
        +' · 精确闹钟 '+(s.exact?'已授权':'未授权/窗口降级');
      return;
    }
    if(window.__TAURI__&&window.__TAURI__.core&&typeof window.__TAURI__.core.invoke==='function'){
      var bg=reminderEnabled()&&reminderSystemEnabled()&&reminderBackgroundEnabled();
      window.__TAURI__.core.invoke('get_autostart').then(function(on){
        el.textContent='Windows · 托盘 '+(bg?'已启用':'未启用')+' · 开机启动 '+(on?'已开启':'关闭');
      }).catch(function(){el.textContent='Windows · 状态读取失败'});
      return;
    }
    el.textContent='浏览器 · 仅应用内提醒';
  }catch(e){el.textContent='状态读取失败'}
}
function reminderReady(now){
  now=now||new Date();
  return now.getHours()>=REMINDER_HOUR;
}
// W1：下一次 09:00（严格晚于 now；正好 09:00 时返回次日）。
// 用本地日期构造，跨月/跨年交给 Date；不手算天数。
function reminderNextAt(now){
  now=now||new Date();
  var t=new Date(now.getFullYear(),now.getMonth(),now.getDate(),REMINDER_HOUR,0,0,0);
  if(t.getTime()<=now.getTime())t.setDate(t.getDate()+1);
  return t;
}
function reminderShouldFire(sum,state,now){
  now=now||new Date();
  if(!sum||!sum.total||!reminderReady(now))return false;
  var day=ymd(now);
  return (state?state.lastNotifiedDate:'')!==day;
}
// W1 的唯一调度计划：日期/候选/是否应触发/下一次时刻。
// 原生层之后只需消费这个结果，不重复实现业务口径。
function reminderPlan(doc,now,state){
  now=now||new Date();
  var day=ymd(now),sum=reminderSummary(doc,day);
  return {day:day,summary:sum,shouldFire:reminderShouldFire(sum,state,now),nextAt:reminderNextAt(now)};
}
function reminderRequestSystemPermission(){
  if(!reminderSystemEnabled())return;
  try{
    if(window.WBNotify&&typeof window.WBNotify.request==='function')window.WBNotify.request();
  }catch(e){note('reminder.permission')}
}
function reminderSendSystem(title,body){
  try{
    if(window.WBNotify&&typeof window.WBNotify.notify==='function')return !!window.WBNotify.notify(title,body);
    if(window.__TAURI__&&window.__TAURI__.core&&typeof window.__TAURI__.core.invoke==='function'){
      window.__TAURI__.core.invoke('notify_action',{title:title,body:body}).catch(function(){note('reminder.notify')});
      return true;
    }
  }catch(e){note('reminder.notify')}
  return false;
}
function reminderTestUI(){
  if(reminderSendSystem('行动提醒','这是一条测试通知'))toast('已发送测试通知');
  else toast('当前客户端不支持系统通知');
}
function reminderNotifySystem(){
  if(!reminderEnabled()||!reminderSystemEnabled())return;
  var st=reminderState(),plan=reminderPlan(data,new Date(),st);
  if(!plan.shouldFire)return;
  var sum=plan.summary;
  var body='今天有 '+sum.total+' 个行动到期'+(sum.overdue?('，其中 '+sum.overdue+' 个已逾期'):'');
  if(!reminderSendSystem('行动提醒',body))return;
  st.lastNotifiedDate=plan.day;
  st.lastCount=sum.total;
  reminderSaveState(st);
}
function reminderBannerHTML(now){
  if(!reminderEnabled()||!reminderReady(now))return '';
  var today=todayStr(),sum=reminderSummary(data,today),st=reminderState();
  if(!sum.total||st.dismissedDate===today)return '';
  var extra=sum.overdue?(' · <b>'+sum.overdue+' 个已逾期</b>'):'';
  return '<div class="home-reminder" data-reminder-day="'+esc(today)+'" role="status">'
    +'<span class="home-reminder-ic">'+ic('clock')+'</span>'
    +'<span class="home-reminder-t">今天 <b>'+sum.total+'</b> 个行动到期'+extra+'</span>'
    +'<button class="home-reminder-go" data-act="reminderopen" type="button">查看</button>'
    +'<button class="home-reminder-x" data-act="reminderdismiss" type="button" aria-label="关闭今天提醒">'+ic('close')+'</button>'
    +'</div>';
}
var _reminderTimerBound=false;
function reminderTick(){
  if(!reminderEnabled()||!reminderReady())return;
  reminderNotifySystem();
  if(ui.page!=='home')return;
  var today=todayStr(),sum=reminderSummary(data,today),st=reminderState();
  if(!sum.total||st.dismissedDate===today)return;
  var el=document.querySelector('.home-reminder');
  if(el&&el.getAttribute('data-reminder-day')===today)return;
  refreshAll();
}
function reminderBindTimer(){
  if(_reminderTimerBound)return;
  _reminderTimerBound=true;
  setInterval(reminderTick,60000);
}
function reminderDismissUI(){
  var today=todayStr(),st=reminderState();
  st.dismissedDate=today;
  reminderSaveState(st);
  refreshAll();
}
function reminderOpenUI(){
  setPage('action');
  toast('已到行动页');
}
