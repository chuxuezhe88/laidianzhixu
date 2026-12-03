// ============================================================================
// 仪表盘的四张只读聚合视图渲染器：今日到期任务 / 本周行动 / 今日待打卡 / 本周习惯。
//   【v97】本片原名 43-routineDaySlots.js —— 作息模块删除后，只剩这四个渲染器，故改名。
//   ⚠️ 它们都是**只读派生**：不写 data、不加字段、不改 SCHEMA/SYNC。
// 今日到期任务（含已逾期、尚未完成）：日期一律标红 + 逾期天数（cd 已是全站唯一倒计时口径）
function dueTaskHTML(view){
  var rows=rowsOf(view);
  var h='<div class="gline"><span class="gt blue">今日到期任务 · '+rows.length+'</span></div>';
  if(!rows.length)return h+'<div class="empty" style="padding:10px 2px">'+emptyText(view,'今天没有到期任务。')+'</div>';
  h+='<div class="nt-list">';
  rows.forEach(function(r){
    var dn=isDone('task',r);
    // 【v95】配了「字段」就按配置渲染；没配（null）走原默认
    var cf=cardColsHTML(view,r);
    h+='<div class="nt-li'+(dn?' done':'')+'" data-open="1" data-ds="task" data-id="'+r.id+'">'
      +'<input type="checkbox" data-chk="task" data-id="'+r.id+'"'+(dn?' checked':'')+(fieldWritable('task','_done')?'':' disabled')+'>'
      +'<span class="t">'+esc(cut(recTitle('task',r),56))+'</span><span class="sp"></span>'
      +(cf!=null?cf:(
        // 【2026-10-27】子字段四件套：所属关卡（空值中性占位「未关联关卡」）→ 优先级 → 类型；截止日沿用下方红字 meta
        ownerPillHTML('task',r)
        +prioPillHTML(r.priority)
        +kindPillHTML(r.kind)
        +'<span class="meta" style="color:var(--red)">'+esc(r.due)+' · '+esc(cd(r.due))+'</span>'
      ))
      +'</div>';
  });
  return h+'</div>';
}
// 【2026-10-21】原「临近目标日」视图与 nearLevelHTML 已删除（只重复关卡页倒计时）；
//   下方的三张新视图全部是**只读派生**渲染器：不写 data、不加字段、不改 SCHEMA/SYNC。

// 本周行动：按 7 天分组（只渲染有行的日期），每日小标题「MM-DD · 周X · N 条」。
//   行 = 勾选框 + 标题 + 任务 pill + 状态 pill + 截止日 pill（颜色走 dueClass，与今日行动一致）。
function weekActionsHTML(view){
  var rows=rowsOf(view).slice();
  // 主序：截止日升序；同日：按状态位次（待办 → 进行中 → …）。同状态保持 rowsOf 的相对顺序。
  rows.sort(function(a,b){
    var x=a.dueDate||'',y=b.dueDate||'';
    if(x<y)return -1;
    if(x>y)return 1;
    var ra=actionStatusRank(a.status),rb=actionStatusRank(b.status);
    return ra===rb?0:(ra<rb?-1:1);
  });
  var h='<div class="gline"><span class="gt blue">本周行动 · '+rows.length+'</span></div>';
  if(!rows.length)return h+'<div class="empty">'+emptyText(view,'本周没有到期的行动。')+'</div>';
  var ws=weekStart(),wd='日一二三四五六',i;
  for(i=0;i<7;i++){
    var d=addDays(ws,i);
    var dayRows=rows.filter(function(r){return r.dueDate===d});
    if(!dayRows.length)continue;
    h+='<div class="gline"><span class="gt">'+esc(mmdd(d))+' · 周'+wd[parseDay(d).getDay()]+' · '+dayRows.length+' 条</span></div>';
    h+='<div class="nt-list">';
    dayRows.forEach(function(a){
      var adn=isDone('action',a);
      var dc=dueClass('action','dueDate',a);
      // 【v95】配了「字段」就按配置渲染；没配（null）走原默认
      var cfw=cardColsHTML(view,a);
      h+='<div class="nt-li'+(adn?' done':'')+'" data-open="1" data-ds="action" data-id="'+a.id+'">'
        +'<input type="checkbox" data-chk="action" data-id="'+a.id+'"'+(adn?' checked':'')+(fieldWritable('action','_done')?'':' disabled')+'>'
        +'<span class="t">'+esc(cut(recTitle('action',a),60))+'</span><span class="sp"></span>'
        +(cfw!=null?cfw:(
          ownerPillHTML('action',a)
          +valPill(a.status)
          // 【2026-10-27】补齐类型与优先级（空值不渲染 pill；截止日 pill 在下方，颜色走 dueClass）
          +prioPillHTML(a.priority)
          +kindPillHTML(a.kind)
          +'<span class="pill'+(dc?(' '+dc):'')+'">'+esc(mmdd(a.dueDate))+' · '+esc(cd(a.dueDate))+'</span>'
        ))
        +'</div>';
    });
    h+='</div>';
  }
  return h;
}
// 今日打卡：未打卡在前、已打卡在后（同组按名称）；未打卡行可直接勾选（写 habit.logs，走 checkinHabit）。
//   已打卡行**不给勾选框**——全站没有「取消打卡」链路，给个勾不掉的框只会制造假象。
function todayCheckinHTML(){
  var all=liveList('habit');
  if(!all.length)return '<div class="empty">还没有习惯，先去「习惯」页添加。</div>';
  var t=todayStr();
  // 【v111】只列今天该做的：工作日/周末/自定义周几/间隔/每月/每周 N 次都走 habitDueOn。
  var habits=all.filter(function(hb){return habitDueOn(hb,t)});
  if(!habits.length)return '<div class="empty">今天没有需要打卡的习惯。</div>';
  var done=0,un=[],yes=[];
  habits.forEach(function(hb){
    if(hasLogOn(hb.id,t)){done++;yes.push(hb)}else un.push(hb);
  });
  function byName(a,b){var x=a.name||'',y=b.name||'';return x<y?-1:(x>y?1:0)}
  un.sort(byName);yes.sort(byName);
  var h='<div class="gline"><span class="gt blue">今日打卡 · 已打 '+done+' / 共 '+habits.length+'</span></div>';
  // 【v108】画廊式卡片墙：未打卡卡可直接勾选；已打卡卡只显示状态，不给勾不掉的框。
  h+='<div class="nt-gl">';
  un.forEach(function(hb){
    var q=habitQuotaText(hb);
    h+='<div class="gl-card" data-open="1" data-ds="habit" data-id="'+hb.id+'">'
      +'<div class="gl-t"><label><input type="checkbox" data-chk="checkin" data-id="'+hb.id+'"'+(recordCreatable('habitlog')?'':' disabled')+'> '+esc(hb.name||'未命名')+'</label></div>'
      +'<div class="gl-m"><span class="meta">连续 '+streakOf(hb.id)+' '+habitStreakUnit(hb)+(q?(' · '+esc(q)):'')+'</span></div></div>';
  });
  yes.forEach(function(hb){
    var q=habitQuotaText(hb);
    h+='<div class="gl-card done" data-open="1" data-ds="habit" data-id="'+hb.id+'">'
      +'<div class="gl-t">'+chipHTML('已打卡','ok',{icon:'check'})+' '+esc(hb.name||'未命名')+'</div>'
      +'<div class="gl-m"><span class="meta">连续 '+streakOf(hb.id)+' '+habitStreakUnit(hb)+(q?(' · '+esc(q)):'')+'</span></div></div>';
  });
  return h+'</div>';
}
// 本周习惯：7 天 × 每个习惯的打卡矩阵（纯派生，不写数据）。
//   表头：习惯 + 一..日（下面 MM-DD）+ 本周；今天那列用 bluebg 底色标出；
//   格子：有打卡 → 绿点，否则 muted «·»；末列 N / 7；底部 hint 给本周次数与完成率。
function weekHabitsHTML(){
  var habits=liveList('habit');
  if(!habits.length)return '<div class="empty">还没有习惯，先去「习惯」页添加。</div>';
  habits=habits.slice().sort(function(a,b){
    var x=a.name||'',y=b.name||'';
    return x<y?-1:(x>y?1:0);
  });
  var ws=weekStart(),t=todayStr(),wd='日一二三四五六',days=[],i;
  for(i=0;i<7;i++)days.push(addDays(ws,i));
  var h='<div class="nt-tblwrap"><table class="nt-tbl"><thead><tr><th>习惯</th>';
  days.forEach(function(d){
    var today=(d===t);
    h+='<th style="text-align:center'+(today?';background:var(--bluebg)':'')+'">'+esc(wd[parseDay(d).getDay()])
      +'<br><span class="muted" style="font-size:10px">'+esc(mmdd(d))+'</span></th>';
  });
  h+='<th style="text-align:center">本周</th></tr></thead><tbody>';
  var logTotal=0,doneSum=0,goalSum=0;
  habits.forEach(function(hb){
    var k=habitFreqInfo(hb),goal=habitWeekGoal(hb),n=0,dueN=0,cells='';
    days.forEach(function(d){
      var due=habitDueOn(hb,d),has=hasLogOn(hb.id,d);
      if(due)dueN++;
      if(has&&(due||goal))n++;
      cells+='<td style="text-align:center'+(d===t?';background:var(--bluebg)':'')+'">'
        +(!due?'<span class="muted">—</span>':(has?'<span class="dot" style="background:var(--green);display:inline-block"></span>':'<span class="muted">·</span>'))+'</td>';
    });
    logTotal+=n;
    if(goal){doneSum+=Math.min(n,goal);goalSum+=goal}
    else{doneSum+=n;goalSum+=dueN}
    h+='<tr class="row" data-open="1" data-ds="habit" data-id="'+hb.id+'">'
      +'<td class="nm">'+esc(hb.name||'未命名')+'</td>'+cells
      +'<td style="text-align:center">'+(goal?n+' / '+goal:n+' / '+dueN)+'</td></tr>';
  });
  h+='</tbody></table></div>';
  if(logTotal){
    var rate=goalSum?Math.round(doneSum/goalSum*100):0;
    h+='<p class="hint" style="margin-top:10px">本周共打卡 '+logTotal+' 次 · 完成率 '+rate+'%</p>';
  }else{
    h+='<p class="hint" style="margin-top:10px">本周还没有打卡记录</p>';
  }
  return h;
}
// 【可自增类型 · 设置页】类型选项的唯一权威源 = data.settings[<存储键>]。
// 每节渲染一个 ds|key 的类型清单：每个 chip 带当前引用它的记录数；
// 删除时若仍有记录在用**明确提示并给出改挂办法**，绝不静默留悬空值。
