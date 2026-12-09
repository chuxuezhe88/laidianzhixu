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
function reminderReady(now){
  now=now||new Date();
  return now.getHours()>=REMINDER_HOUR;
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
  if(!reminderEnabled()||!reminderSystemEnabled()||!reminderReady())return;
  var today=todayStr(),sum=reminderSummary(data,today),st=reminderState();
  if(!sum.total||st.lastNotifiedDate===today)return;
  var body='今天有 '+sum.total+' 个行动到期'+(sum.overdue?('，其中 '+sum.overdue+' 个已逾期'):'');
  if(!reminderSendSystem('行动提醒',body))return;
  st.lastNotifiedDate=today;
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
