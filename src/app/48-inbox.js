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
function capturePanelHTML(){
  var list=inboxNotes();
  var h='<section class="sec-card" style="margin-bottom:16px"><div class="sec-head"><div class="sec-tx">'
    +'<h3>捕获</h3><p>一条文本 → 任务 / 行动 / 笔记；不确定的内容先进入收集箱</p></div></div><div class="sec-body">'
    +'<div class="row" style="align-items:flex-start;gap:8px">'
    +'<textarea id="captureText" class="npin" data-autofocus="1" rows="2" placeholder="例如：明天 写周报 #工作 !重要且紧急；或 记一下：想读《深度工作》" style="flex:1;min-height:52px"></textarea>'
    +'<button class="nt-new" data-act="captureadd">捕获</button></div>'
    +'<p class="hint" style="margin-top:6px">低置信度内容不会自动变成任务，只进收集箱。</p>';
  if(list.length){
    h+='<div style="display:grid;gap:6px;margin-top:12px">'+list.map(function(n){
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid var(--bd);padding:6px 0">'
        +'<div><b>'+esc(n.title||'')+'</b>'+(n.body&&n.body!==n.title?('<div class="hint">'+esc(n.body)+'</div>'):'')+'</div>'
        +'<span style="display:flex;gap:4px;flex-wrap:wrap">'
        +'<button class="nt-tb" data-act="inboxconvert" data-target="task" data-id="'+esc(n.id)+'">转任务</button>'
        +'<button class="nt-tb" data-act="inboxconvert" data-target="action" data-id="'+esc(n.id)+'">转行动</button>'
        +'<button class="nt-tb" data-act="inboxconvert" data-target="idea" data-id="'+esc(n.id)+'">转选题</button>'
        +'<button class="nt-tb" data-act="inboxconvert" data-target="note" data-id="'+esc(n.id)+'">转笔记</button>'
        +'</span></div>';
    }).join('')+'</div>';
  }else{
    h+='<p class="hint" style="margin-top:10px">收集箱为空。</p>';
  }
  h+='</div></section>';
  return h;
}
function captureSubmit(){
  var el=$('#captureText');if(!el)return;
  var p=parseCapture(String(el.value||''),todayStr());
  if(!p){toast('还没有可捕获的内容');return}
  var today=todayStr(),id=uid();
  if(p.inbox){
    data.content.notes.push(inboxNoteFromCapture(p,id,today));
    scheduleSave();refreshAll();toast('已放入收集箱');
    return;
  }
  if(p.kind==='note'){
    data.content.notes.push({id:id,title:p.title,body:p.body||p.title,kind:'未分类',createdAt:today,updatedAt:nowMs()});
    scheduleSave();refreshAll();toast('已保存为笔记');
    return;
  }
  var converted=inboxConversion({title:p.title,body:p.body,due:p.due,priority:p.priority},p.kind,id,today);
  if(!converted){toast('无法捕获这条内容');return}
  if(p.kind==='task')data.dev.tasks.push(converted.rec);
  else if(p.kind==='action')data.dev.actions.push(converted.rec);
  scheduleSave();refreshAll();toast(p.kind==='task'?'已创建任务':'已创建行动');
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
  return ((doc&&doc.habit&&doc.habit.logs)||[]).some(function(l){return l&&l.habitId===habitId&&l.date===date});
}
function executionNowItems(doc,today){
  doc=doc||data;
  var out=[];
  ((doc.dev&&doc.dev.tasks)||[]).forEach(function(t){
    if(t&&t.status!=='已完成'&&t.due&&t.due<=today)out.push({type:'task',id:t.id,title:t.title||'',due:t.due,priority:t.priority||''});
  });
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){
    if(a&&!isClosed(a)&&a.dueDate&&a.dueDate<=today)out.push({type:'action',id:a.id,title:a.name||'',due:a.dueDate,priority:a.priority||''});
  });
  ((doc.habit&&doc.habit.defs)||[]).forEach(function(hb){
    if(hb&&hb.status!=='暂停'&&!_execHasLog(doc,hb.id,today))out.push({type:'habit',id:hb.id,title:hb.name||'',due:'',priority:''});
  });
  out.sort(function(a,b){return String(a.due||'9999').localeCompare(String(b.due||'9999'))});
  return out;
}
function executionTimeline(doc,today){
  doc=doc||data;
  var out=[];
  ((doc.dev&&doc.dev.tasks)||[]).forEach(function(t){
    if(!t)return;
    if(t.completedAt===today)out.push({kind:'done',type:'task',id:t.id,title:t.title||'',label:'完成任务'});
    else if(t.due===today&&t.status!=='已完成')out.push({kind:'due',type:'task',id:t.id,title:t.title||'',label:'今日截止'});
  });
  ((doc.dev&&doc.dev.actions)||[]).forEach(function(a){
    if(!a)return;
    if(a.completedAt===today)out.push({kind:'done',type:'action',id:a.id,title:a.name||'',label:'完成行动'});
    else if(a.dueDate===today&&!isClosed(a))out.push({kind:'due',type:'action',id:a.id,title:a.name||'',label:'今日行动'});
  });
  ((doc.habit&&doc.habit.logs)||[]).forEach(function(l){
    if(!l||l.date!==today)return;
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
  var tasks=(doc.dev&&doc.dev.tasks)||[],actions=(doc.dev&&doc.dev.actions)||[],defs=(doc.habit&&doc.habit.defs)||[];
  var doneToday=tasks.filter(function(t){return t&&t.status==='已完成'&&t.completedAt===today}).length
    +actions.filter(function(a){return a&&(a.status==='已完成'||a.status==='放弃')&&a.completedAt===today}).length;
  var inbox=((doc.content&&doc.content.notes)||[]).filter(function(n){return n&&n.kind==='收集箱'&&!isGone(n)}).length;
  var habitsDone=defs.filter(function(hb){return hb&&_execHasLog(doc,hb.id,today)}).length;
  return {doneToday:doneToday,openNow:executionNowItems(doc,today).length,inbox:inbox,habitsDone:habitsDone,habitsTotal:defs.length};
}
function executionPanelHTML(){
  var today=todayStr(),now=executionNowItems(data,today),timeline=executionTimeline(data,today),sum=executionSummary(data,today);
  var h='<section class="sec-card" style="margin-bottom:16px"><div class="sec-head"><div class="sec-tx">'
    +'<h3>今日执行台</h3><p>现在做、今日时间线、日终收尾</p></div></div><div class="sec-body">';
  h+='<h4 style="margin:0 0 6px">现在做</h4>';
  if(now.length){
    h+='<div style="display:grid;gap:4px">'+now.slice(0,8).map(function(x){
      var btn=x.type==='habit'
        ?'<button class="nt-tb" data-act="checkin" data-habit="'+esc(x.id)+'">打卡</button>'
        :'<button class="nt-tb" data-act="execdone" data-type="'+esc(x.type)+'" data-id="'+esc(x.id)+'">完成</button>';
      return '<div style="display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--bd);padding:5px 0">'
        +'<span><b>'+esc(x.title)+'</b>'+(x.due?' <span class="hint">'+esc(x.due)+'</span>':'')+'</span>'+btn+'</div>';
    }).join('')+'</div>';
  }else h+='<p class="hint">现在没有待处理的行动。</p>';
  h+='<h4 style="margin:14px 0 6px">今日时间线</h4>';
  h+=timeline.length?('<div style="display:grid;gap:4px">'+timeline.slice(0,12).map(function(x){
    return '<div style="font-size:13px;border-bottom:1px dashed var(--bd);padding:4px 0"><span class="hint">'+esc(x.label)+'</span> '+esc(x.title)+'</div>';
  }).join('')+'</div>'):'<p class="hint">今天还没有记录。</p>';
  h+='<h4 style="margin:14px 0 6px">日终收尾</h4>'
    +'<p class="hint">完成 '+sum.doneToday+' · 待处理 '+sum.openNow+' · 收集箱 '+sum.inbox+' · 习惯 '+sum.habitsDone+'/'+sum.habitsTotal+'</p>'
    +'<button class="nt-tb" data-act="dayclose">生成今日收尾</button>';
  h+='</div></section>';
  return h;
}
function completeNow(type,id){
  var today=todayStr();
  if(type==='task'){
    var t=findById(data.dev.tasks,id);if(!t)return;
    t.status='已完成';taskCompleteLink(t);
  }else if(type==='action'){
    var a=findById(data.dev.actions,id);if(!a)return;
    a.status='已完成';actionCompleteLink(a);
  }else if(type==='habit'){
    checkinHabit(id);return;
  }else return;
  scheduleSave();refreshAll();toast('已完成');
}
function dayCloseFill(){
  var today=todayStr(),sum=executionSummary(data,today),txt='今日收尾：完成 '+sum.doneToday+' 项，待处理 '+sum.openNow+' 项，收集箱 '+sum.inbox+' 项。';
  var d=liveList('daily').filter(function(x){return x.date===today})[0];
  if(!d){ensureDailyReport();d=liveList('daily').filter(function(x){return x.date===today})[0];}
  if(!d){toast('无法创建今日日报');return}
  d.summary=d.summary?(String(d.summary).replace(/\s+$/,'')+'\n'+txt):txt;
  d.updatedAt=nowMs();scheduleSave();refreshAll();toast('已写入今日收尾');
}

