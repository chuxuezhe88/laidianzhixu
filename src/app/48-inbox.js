// v132 收集箱：低置信度捕获复用 note；转任务/行动/选题/笔记。
function inboxNoteFromCapture(p,id,date){
  return {
    id:id,
    title:(p&&p.title)||((p&&p.raw)||''),
    body:(p&&p.body)||((p&&p.raw)||''),
    kind:'收集箱',
    createdAt:date,
    updatedAt:nowMs()
  };
}
function inboxConversion(note,target,id,today){
  if(!note)return null;
  var title=note.title||'';
  var body=note.body||'';
  if(target==='task'){
    return {target:'task',rec:{id:id,title:title,status:'待开始',due:note.due||'',priority:note.priority||'',startDate:today,note:body,createdAt:today,updatedAt:nowMs()}};
  }
  if(target==='action'){
    return {target:'action',rec:{id:id,name:title,status:'待办',dueDate:note.due||'',priority:note.priority||'',startDate:today,note:body,createdAt:today,updatedAt:nowMs()}};
  }
  if(target==='idea'){
    return {target:'idea',rec:{id:id,title:title,stage:'灵感',platformId:'',note:body,createdAt:today,updatedAt:nowMs()}};
  }
  if(target==='note'){
    return {target:'note',rec:{id:note.id,kind:'未分类'},note:note};
  }
  return null;
}
function inboxNotes(){
  return (data.content.notes||[]).filter(function(n){return n&&!isGone(n)&&n.kind==='收集箱'});
}
// 捕获预览：把 parseCapture 的结果翻成 chips。纯函数（输入已解析对象，输出 HTML），
// 供输入时局部刷新 —— 不整页重绘，避免打断中文输入法。
function capturePreviewHTML(p){
  if(!p)return '<span>支持 #标签 / 明天 / !重要且紧急；低置信度只进收集箱</span>';
  if(p.inbox)return '<span class="cap-chip warn">收集箱</span>'
    +'<span>低置信度：先收着，之后再归到任务 / 行动</span>';
  var lab={task:'任务',action:'行动',note:'笔记'}[p.kind]||'笔记';
  var h='<span class="cap-chip k-'+esc(p.kind)+'">'+esc(lab)+'</span>';
  if(p.due)h+='<span class="cap-chip">截止 '+esc(mmdd(p.due))+'</span>';
  if(p.priority)h+='<span class="cap-chip">'+esc(p.priority)+'</span>';
  (p.tags||[]).forEach(function(t){h+='<span class="cap-chip">#'+esc(t)+'</span>'});
  h+='<span>按 Enter 直接捕获</span>';
  return h;
}
function capturePanelHTML(){
  return '<div class="home-composer">'
    +'<div class="home-compose">'
    +'<span class="home-compose-ic">'+ic('pen')+'</span>'
    +'<input id="captureText" class="home-compose-input" type="text" autocomplete="off" aria-label="捕获内容" placeholder="记一条：任务 / 行动 / 笔记…">'
    +'<button class="home-compose-btn" data-act="captureadd" type="button">捕获<kbd>Enter</kbd></button>'
    +'</div>'
    +'<div class="home-compose-hint" id="capturePreview" aria-live="polite">'+capturePreviewHTML(null)+'</div>'
    +'</div>';
}
// 捕获后把焦点还给输入框：连续记几条时不用每次重新点一下。
function focusCapture(){
  var el=$('#captureText');
  if(el&&el.focus){try{el.focus()}catch(e){note('capture.focus')}}
}
function captureSubmit(){
  var el=$('#captureText');if(!el)return;
  var p=parseCapture(String(el.value||''),todayStr());
  if(!p){toast('还没有可捕获的内容');return}
  var today=todayStr(),id=uid();
  if(p.inbox){
    data.content.notes.push(inboxNoteFromCapture(p,id,today));
    scheduleSave();refreshAll();focusCapture();toast('已放入收集箱');
    return;
  }
  if(p.kind==='note'){
    data.content.notes.push({id:id,title:p.title,body:p.body||p.title,kind:'未分类',createdAt:today,updatedAt:nowMs()});
    scheduleSave();refreshAll();focusCapture();toast('已保存为笔记');
    return;
  }
  var converted=inboxConversion({title:p.title,body:p.body,due:p.due,priority:p.priority},p.kind,id,today);
  if(!converted){toast('无法捕获这条内容');return}
  if(p.kind==='task')data.dev.tasks.push(converted.rec);
  else if(p.kind==='action')data.dev.actions.push(converted.rec);
  scheduleSave();refreshAll();focusCapture();toast(p.kind==='task'?'已创建任务':'已创建行动');
}
function inboxConvertUI(id,target){
  var note=null;
  (data.content.notes||[]).some(function(n){if(n.id===id){note=n;return true}return false});
  if(!note){toast('收集箱记录不存在');return}
  var today=todayStr(),r=inboxConversion(note,target,uid(),today);
  if(!r){toast('不支持的转换类型');return}
  if(target==='task')data.dev.tasks.push(r.rec);
  else if(target==='action')data.dev.actions.push(r.rec);
  else if(target==='idea')data.media.ideas.push(r.rec);
  note.kind='未分类';
  note.updatedAt=nowMs();
  scheduleSave();refreshAll();
  toast('已转换');
}

// ===== v132 今日执行台 =====
function _execHasLog(doc,habitId,date){
  return ((doc&&doc.habit&&doc.habit.logs)||[]).some(function(l){return l&&!isGone(l)&&l.habitId===habitId&&l.date===date});
}
function executionNowItems(doc,today){
  doc=doc||data;
  var out=[];
  // 首页执行台只放「最小执行单元」：行动 + 未打卡习惯。任务属于计划，不进入这里。
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){
    if(a&&!isGone(a)&&!isClosed(a)&&a.dueDate&&a.dueDate<=today)out.push({type:'action',id:a.id,title:a.name||'',due:a.dueDate,priority:a.priority||''});
  });
  ((doc.habit&&doc.habit.defs)||[]).forEach(function(hb){
    if(hb&&!isGone(hb)&&hb.status!=='暂停'&&habitDueOn(hb,today)&&!_execHasLog(doc,hb.id,today))out.push({type:'habit',id:hb.id,title:hb.name||'',due:'',priority:''});
  });
  out.sort(function(a,b){return String(a.due||'9999').localeCompare(String(b.due||'9999'))});
  return out;
}
function executionTimeline(doc,today){
  doc=doc||data;
  var out=[];
  // 执行时间线只记录行动与打卡；任务截止不再混入执行流水。
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){
    if(!a||isGone(a))return;
    if(a.completedAt===today)out.push({kind:'done',type:'action',id:a.id,title:a.name||'',label:'完成行动'});
    else if(a.dueDate===today&&!isClosed(a))out.push({kind:'due',type:'action',id:a.id,title:a.name||'',label:'今日行动'});
  });
  ((doc.habit&&doc.habit.logs)||[]).forEach(function(l){
    if(!l||isGone(l)||l.date!==today)return;
    var hb=((doc.habit.defs)||[]).filter(function(x){return x.id===l.habitId})[0];
    out.push({kind:'habit',type:'habit',id:l.habitId,title:(hb&&hb.name)||'习惯',label:'打卡'});
  });
  ((doc.content&&doc.content.notes)||[]).forEach(function(n){
    if(n&&n.kind==='收集箱'&&!isGone(n))out.push({kind:'inbox',type:'note',id:n.id,title:n.title||'',label:'收集箱'});
  });
  return out;
}
function executionSummary(doc,today){
  doc=doc||data;
  var actions=(doc.dev&&doc.dev.actions)||[],defs=(doc.habit&&doc.habit.defs)||[];
  var doneToday=actions.filter(function(a){return a&&!isGone(a)&&a.status==='已完成'&&a.completedAt===today}).length;
  var actionOpen=actions.filter(function(a){return a&&!isGone(a)&&!isClosed(a)&&a.dueDate&&a.dueDate<=today}).length;
  var dueDefs=defs.filter(function(hb){return hb&&!isGone(hb)&&habitDueOn(hb,today)});
  var inbox=((doc.content&&doc.content.notes)||[]).filter(function(n){return n&&n.kind==='收集箱'&&!isGone(n)}).length;
  var habitsDone=dueDefs.filter(function(hb){return _execHasLog(doc,hb.id,today)}).length;
  return {doneToday:doneToday,actionOpen:actionOpen,openNow:executionNowItems(doc,today).length,inbox:inbox,habitsDone:habitsDone,habitsTotal:dueDefs.length};
}
// ——— 首页执行台（v132.2 重排）———
// 三种风格共用这一份 DOM 语义：home-top（日期/统计）→ 捕获 → 现在做 + 今日时间线 + 收集箱 → 日终收尾。
// 风格只换 .home 容器上的 hs-* class（见 27-home-desk.css），不改数据、不复制渲染逻辑。
function homeGreeting(){
  var hr=new Date().getHours();
  if(hr<5)return '夜深了';
  if(hr<9)return '早上好';
  if(hr<12)return '上午好';
  if(hr<14)return '中午好';
  if(hr<18)return '下午好';
  return '晚上好';
}
function homeNowHTML(now){
  var t=todayStr();
  var h='<div class="home-panel-h"><span class="home-panel-t">'+ic('check')+'现在做</span>'
    +'<span class="home-panel-c">'+(now.length?(now.length+' 项'):'清空')+'</span></div>';
  if(!now.length)return h+'<div class="home-empty">现在没有待办行动或打卡。</div>';
  h+='<div class="home-list">';
  now.slice(0,5).forEach(function(x){
    var isH=x.type==='habit',meta='';
    if(isH)meta='<span>习惯 · 今日待打卡</span>';
    else{
      var dc=(x.due&&x.due<t)?'over':(x.due===t?'today':'');
      meta='<span class="home-kind">行动</span>'
        +'<span class="'+dc+'">'+esc(cd(x.due))+'</span>';
      if(x.priority){
        var pc=PRIO_COLOR[String(x.priority)]||'';
        meta+='<span class="home-prio'+(pc?' p-'+pc:'')+'" title="'+esc(String(x.priority))+'"><i></i>'+esc(prioShort(x.priority))+'</span>';
      }
    }
    var act=isH
      ?'<button class="home-check" data-act="checkin" data-habit="'+esc(x.id)+'" type="button" title="打卡" aria-label="打卡：'+esc(x.title||'')+'">'+ic('check')+'</button>'
      :'<button class="home-check" data-act="execdone" data-type="'+esc(x.type)+'" data-id="'+esc(x.id)+'" type="button" title="完成" aria-label="完成：'+esc(x.title||'')+'">'+ic('check')+'</button>';
    h+='<div class="home-item">'+act
      +'<span class="home-item-main">'
      +'<button class="home-item-t" data-open="1" data-ds="'+esc(x.type)+'" data-id="'+esc(x.id)+'" type="button">'+esc(x.title||'未命名')+'</button>'
      +'<span class="home-item-meta">'+meta+'</span></span></div>';
  });
  h+='</div>';
  if(now.length>5)h+='<div class="home-more">还有 '+(now.length-5)+' 项，完整列表在「行动」模块</div>';
  return h;
}
function homeTimelineHTML(list){
  var h='<div class="home-panel-h"><span class="home-panel-t">'+ic('clock')+'今日时间线</span>'
    +'<span class="home-panel-c">'+(list.length?(list.length+' 条'):'空')+'</span></div>';
  if(!list.length)return h+'<div class="home-empty">今天还没有记录。</div>';
  h+='<div class="home-tl">';
  list.slice(0,6).forEach(function(x){
    var k=(x.kind==='done'||x.kind==='due'||x.kind==='habit')?x.kind:'inbox';
    h+='<div class="home-tl-row '+k+'"><span class="home-tl-dot"></span>'
      +'<button class="home-tl-main" data-open="1" data-ds="'+esc(x.type)+'" data-id="'+esc(x.id)+'" type="button">'
      +'<span class="home-tl-label">'+esc(x.label)+'</span>'
      +'<span class="home-tl-t">'+esc(x.title||'未命名')+'</span></button></div>';
  });
  h+='</div>';
  if(list.length>6)h+='<div class="home-more">还有 '+(list.length-6)+' 条，完整记录见「行动 / 习惯」模块</div>';
  return h;
}
function inboxPanelHTML(list){
  var h='<div class="home-panel-h"><span class="home-panel-t">'+ic('db')+'收集箱</span>'
    +'<span class="home-panel-c">'+(list.length?(list.length+' 条待整理'):'空')+'</span></div>';
  if(!list.length)return h+'<div class="home-empty">收集箱是空的。低置信度的捕获会先落到这里。</div>';
  h+='<div class="home-inbox-list">';
  list.forEach(function(n){
    h+='<div class="home-inbox-item">'
      +'<button class="home-inbox-t" data-open="1" data-ds="note" data-id="'+esc(n.id)+'" type="button" title="打开这条笔记">'+esc(n.title||'未命名')+'</button>'
      +'<span class="home-inbox-acts">'
      +'<button class="home-inbox-btn" data-act="inboxconvert" data-target="task" data-id="'+esc(n.id)+'" type="button" title="转成任务">任务</button>'
      +'<button class="home-inbox-btn" data-act="inboxconvert" data-target="action" data-id="'+esc(n.id)+'" type="button" title="转成行动">行动</button>'
      +'<button class="home-inbox-btn" data-act="inboxconvert" data-target="idea" data-id="'+esc(n.id)+'" type="button" title="转成选题">选题</button>'
      +'<button class="home-inbox-btn" data-act="inboxconvert" data-target="note" data-id="'+esc(n.id)+'" type="button" title="标为普通笔记">笔记</button>'
      +'</span></div>';
  });
  return h+'</div>';
}
function homeCloseHTML(sum){
  return '<div class="home-close">'
    +'<div class="home-close-main"><b>日终收尾</b><span>行动完成 '+sum.doneToday+' · 待办行动 '+sum.actionOpen+' · 收集箱 '+sum.inbox+' · 打卡 '+sum.habitsDone+'/'+sum.habitsTotal+'</span></div>'
    +'<button class="home-close-btn" data-act="dayclose" type="button">生成今日收尾</button></div>';
}
function homeLinksHTML(){
  return '<nav class="home-links" aria-label="完整列表入口">'
    +'<a class="home-link" href="#action" data-page="action">完整行动<span>→</span></a>'
    +'<a class="home-link" href="#task" data-page="task">任务计划<span>→</span></a>'
    +'<a class="home-link" href="#habit" data-page="habit">打卡记录<span>→</span></a>'
    +'</nav>';
}
function homeDeskHTML(){
  var today=todayStr(),style=homeStylePref();
  var now=executionNowItems(data,today),timeline=executionTimeline(data,today),sum=executionSummary(data,today),inbox=inboxNotes();
  var h='<section class="home hs-'+style+'" data-hs="'+style+'">';
  h+='<header class="home-top"><div class="home-day">'
    +'<h1 class="home-day-date">'+esc(topDateStr())+'</h1><span class="home-day-hi">'+homeGreeting()+'</span></div>'
    +'<div class="home-figures">'
    +'<span class="home-fig"><b>'+sum.doneToday+'</b><small>行动完成</small></span>'
    +'<span class="home-fig"><b>'+sum.actionOpen+'</b><small>待办行动</small></span>'
    +'<span class="home-fig"><b>'+sum.habitsDone+'/'+sum.habitsTotal+'</b><small>打卡</small></span>'
    +'<span class="home-fig"><b>'+sum.inbox+'</b><small>收集箱</small></span>'
    +'</div></header>';
  h+=reminderBannerHTML();
  h+=capturePanelHTML();
  h+='<div class="home-main"><section class="home-panel home-now">'+homeNowHTML(now)+'</section>'
    +'<div class="home-side"><section class="home-panel home-timeline">'+homeTimelineHTML(timeline)+'</section>'
    +'<section class="home-panel home-inbox">'+inboxPanelHTML(inbox)+'</section></div></div>';
  h+=homeCloseHTML(sum);
  h+=homeLinksHTML();
  return h+'</section>';
}
function completeNow(type,id){
  var today=todayStr();
  if(type==='task'){
    var t=findById(data.dev.tasks,id);if(!t)return;
    if(taskCompleteBlocked(t))return;
    t.status='已完成';taskCompleteLink(t);
  }else if(type==='action'){
    var a=findById(data.dev.actions,id);if(!a)return;
    a.status='已完成';actionCompleteLink(a);
  }else if(type==='habit'){
    checkinHabit(id);return;
  }else return;
  scheduleSave();refreshAll();toast('已完成');
}
function dayCloseText(sum){
  return '今日收尾：完成 '+sum.doneToday+' 项，待处理 '+sum.openNow+' 项，收集箱 '+sum.inbox+' 项。';
}
// 同一日报里只保留一条今日收尾：重复点击只更新那一行，不追加。
function mergeDayCloseSummary(summary,txt){
  var old=String(summary==null?'':summary);
  var lines=old.split(/\r?\n/),out=[],placed=false;
  lines.forEach(function(line){
    if(/^今日收尾：/.test(line)){
      if(!placed){out.push(txt);placed=true}
      return;
    }
    out.push(line);
  });
  if(!placed)out.push(txt);
  return out.join('\n').replace(/\s+$/,'');
}
function dayCloseFill(){
  var today=todayStr(),sum=executionSummary(data,today),txt=dayCloseText(sum);
  var d=liveList('daily').filter(function(x){return x.date===today})[0];
  if(!d){ensureDailyReport();d=liveList('daily').filter(function(x){return x.date===today})[0];}
  if(!d){toast('无法创建今日日报');return}
  var next=mergeDayCloseSummary(d.summary,txt);
  if(next===String(d.summary==null?'':d.summary).replace(/\s+$/,'')){toast('今日收尾已是最新');return}
  d.summary=next;
  d.updatedAt=nowMs();scheduleSave();refreshAll();toast('已写入今日收尾');
}

