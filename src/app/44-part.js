// ============================================================================
// 【v115】习惯：参考滴答清单的清单视图 + 详情弹窗（月历 / 统计 / 设置）
//   · 清单：图标 + 名称 + 频率/配额 + 本周进度点 + 连续 + 右侧圆圈打卡
//   · 弹窗：顶部名称与今日打卡、当月打卡月历（可点过去补/取消）、连续/累计/最长/本月完成率、
//     底部沿用原字段表单（频率、星期几、间隔、关卡、开始日、目标、单位、备注）+ 关联
//   · 纯派生展示；写操作只走 checkinHabit / tomb（与打卡记录表同一套数据）
// ============================================================================
// 本周 7 个点：完成=实心，应做未做=空心绿边，非应做=浅灰
function habitWeekDotsHTML(hb){
  var ws=weekStartOf(todayStr()),t=todayStr(),h='<span class="hb-week">';
  for(var i=0;i<7;i++){
    var d=addDays(ws,i),done=hasLogOn(hb.id,d),due=habitDueOn(hb,d);
    h+='<span class="hb-dot'+(done?' on':'')+(due?' due':'')+(d===t?' today':'')+'" title="'+esc(d)+'"></span>';
  }
  return h+'</span>';
}

function habitListHTML(view){
  var rows=rowsOf(view);
  if(!rows.length)return '<div class="empty">'+emptyText(view,'还没有习惯，点右上角「新建」添加第一条。')+'</div>';
  var t=todayStr(),h='<div class="hb-list">';
  rows.forEach(function(hb){
    var done=hasLogToday(hb.id),due=habitDueOn(hb,t),q=habitQuotaText(hb);
    h+='<div class="hb-row'+(done?' done':'')+'" data-open="1" data-ds="habit" data-id="'+hb.id+'">'
      +'<div class="hb-main"><div class="hb-name">'+esc(hb.name||'未命名')+'</div>'
      +'<div class="hb-sub">'+(hb.status==='已完成'?'已完成 · ':'')+esc(habitFreqText(hb))+(q?(' · '+esc(q)):'')+'</div></div>'
      +habitWeekDotsHTML(hb)
      +'<div class="hb-streak"><b>'+streakOf(hb.id)+'</b><small>'+esc(habitStreakUnit(hb))+'</small></div>'
      +'<div class="hb-act">'+(done?chipHTML('已打卡','ok',{icon:'check'})
        :(due?'<button class="hb-check" data-act="checkin" data-habit="'+hb.id+'" title="打卡">'+ic('check')+'</button>'
          :'<span class="muted">—</span>'))+'</div>'
      +'</div>';
  });
  return h+'</div>';
}

// 当前显示月（弹窗月历 + 本月完成率共用；纯内存态）
function habitMonthKey(){return ui.hbMonth||todayStr().slice(0,7)}
function habitMonthStat(hb,ym){
  var y=Number(ym.slice(0,4)),m=Number(ym.slice(5,7));
  var dim=new Date(y,m,0).getDate(),t=todayStr(),due=0,done=0;
  for(var d=1;d<=dim;d++){
    var ds=ym+'-'+(d<10?'0'+d:String(d));
    if(ds>t)break;
    if(habitDueOn(hb,ds)){due++;if(hasLogOn(hb.id,ds))done++}
  }
  return {due:due,done:done,rate:due?Math.round(done/due*100):0};
}
// 最长连续：日频率按应做日；每周 N 次按达标周
function habitBestStreak(hb){
  var k=habitFreqInfo(hb),best=0,run=0,guard=0;
  if(k.kind==='weeklyN'){
    var ws=weekStartOf(hb.startDate||todayStr()),cur=weekStartOf(todayStr());
    while(ws<=cur&&guard++<520){
      if(habitWeekCount(hb.id,ws)>=k.n){run++;if(run>best)best=run}else run=0;
      ws=addDays(ws,7);
    }
    return best;
  }
  var start=hb.startDate||todayStr();
  data.habit.logs.forEach(function(l){if(!isGone(l)&&l.habitId===hb.id&&l.date&&l.date<start)start=l.date});
  var d=start;
  while(d<=todayStr()&&guard++<3700){
    if(habitDueOn(hb,d)){
      if(hasLogOn(hb.id,d)){run++;if(run>best)best=run}else run=0;
    }
    d=addDays(d,1);
  }
  return best;
}
function habitStatsHTML(hb){
  var total=0;
  data.habit.logs.forEach(function(l){if(!isGone(l)&&l.habitId===hb.id)total++});
  var ms=habitMonthStat(hb,habitMonthKey());
  var unit=habitStreakUnit(hb);
  var cards=[
    ['连续',streakOf(hb.id),unit],
    ['累计',total,'次'],
    ['最长',habitBestStreak(hb),unit],
    ['本月完成',ms.done+' / '+ms.due,ms.rate+'%']
  ];
  if(Number(hb.targetCount)>0)cards.push(['截止次数',total+' / '+hb.targetCount,'次']);
  if(hb.endDate)cards.push(['截止日期',hb.endDate,'']);
  return '<div class="hb-stats">'+cards.map(function(c){
    return '<div class="hb-stat"><div class="k">'+esc(c[0])+'</div><div class="v">'+esc(String(c[1]))+'<small>'+esc(c[2])+'</small></div></div>';
  }).join('')+'</div>';
}
// 当月月历：完成=实心、应做未做=空心、非应做=浅色、未来=更浅；过去应做日可点补打卡
function habitCalendarHTML(hb){
  var ym=habitMonthKey(),t=todayStr();
  var y=Number(ym.slice(0,4)),m=Number(ym.slice(5,7));
  var dim=new Date(y,m,0).getDate(),lead=isoWeekday(ym+'-01')-1;
  var h='<div class="hb-cal"><div class="hb-calhead">'
    +'<button class="nt-tb" data-act="hbprev" title="上个月">'+ic('chevd')+'</button>'
    +'<b>'+ym.slice(0,4)+' 年 '+Number(ym.slice(5,7))+' 月</b>'
    +'<button class="nt-tb" data-act="hbnext" title="下个月">'+ic('chev')+'</button></div>'
    +'<div class="hb-calgrid">'+['一','二','三','四','五','六','日'].map(function(w){return '<span class="hb-wd">'+w+'</span>'}).join('');
  for(var i=0;i<lead;i++)h+='<span class="hb-cell blank"></span>';
  for(var d=1;d<=dim;d++){
    var ds=ym+'-'+(d<10?'0'+d:String(d));
    var future=ds>t,due=habitDueOn(hb,ds),done=hasLogOn(hb.id,ds);
    var cls='hb-cell'+(future?' future':(!due?' off':(done?' on':' due')))+(ds===t?' today':'');
    var clickable=(!future&&due);
    h+='<span class="'+cls+'"'+(clickable?(' data-act="hbtoggle" data-habit="'+hb.id+'" data-date="'+ds+'" title="'+(done?'取消打卡':'补打卡')+'"'):'')+'>'+d+'</span>';
  }
  h+='</div><div class="hb-callegend"><span><i class="dot on"></i>已完成</span><span><i class="dot due"></i>应做</span><span><i class="dot off"></i>非应做</span></div></div>';
  return h;
}
function habitGoalSummaryHTML(hb){
  var bits=[habitFreqText(hb)||'按频率打卡'];
  if(hb.target)bits.push('每次 '+hb.target+(hb.unit?' '+hb.unit:''));
  if(hb.targetCount)bits.push('累计 '+hb.targetCount+' 次后自动完成');
  if(hb.endDate)bits.push('目标截止日 '+hb.endDate);
  return '<div class="hb-goal">'+ic('check')+'<span>'+esc(bits.join('；'))+'</span></div>';
}
function habitModalBody(hb){
  var t=todayStr(),done=hasLogToday(hb.id),due=habitDueOn(hb,t);
  var h='<div class="hb-mhead">'
    +'<div class="hb-mmain"><input class="npin hb-mname" data-pf="name" value="'+esc(hb.name||'')+'" placeholder="习惯名称">'
    +'<div class="hb-msub">'+esc(habitFreqText(hb))+' · 开始日 '+esc(hb.startDate||'—')+'</div></div>'
    +'<div class="hb-mact">'+(done?chipHTML('已打卡','ok',{icon:'check'})
      :(due?'<button class="nt-new hb-mcheck" data-act="checkin" data-habit="'+hb.id+'">'+ic('check')+' 打卡</button>'
        :'<span class="muted">'+(habitFreqInfo(hb).kind==='weeklyN'?'本周已完成':'今天不用打卡')+'</span>'))+'</div></div>';
  h+=habitCalendarHTML(hb);
  h+=habitStatsHTML(hb);
  h+=baseSectionHTML('habit',hb,{title:'频率与时间',fields:['freq','freqDays','freqN','freqWeekN','startDate','endDate']});
  h+=baseSectionHTML('habit',hb,{title:'打卡目标',fields:['target','unit','targetCount']});
  h+=habitGoalSummaryHTML(hb);
  h+=baseSectionHTML('habit',hb,{title:'所属与状态',fields:['levelId','status','note']});
  if(BACKLINKS.habit&&BACKLINKS.habit.length)h+=linksSectionHTML('habit',hb);
  h+=sysMetaHTML('habit',hb);
  return mobileReadonlyBanner('habit')+h;
}
// 月历补/取消打卡：写操作与打卡记录表同一套数据（新增日志 / 墓碑）
function habitLogOn(habitId,date){
  var out=null;
  data.habit.logs.forEach(function(l){if(!out&&!isGone(l)&&l.habitId===habitId&&l.date===date)out=l});
  return out;
}
function toggleHabitLog(habitId,date){
  if(!recordCreatable('habitlog')){toast('手机端此模块只读');return}
  if(!date||date>todayStr())return;
  var lg=habitLogOn(habitId,date);
  if(lg){
    if(!confirm('取消 '+date+' 的打卡吗？'))return;
    tomb(lg,true);
    scheduleSave();refreshAll();toast('已取消 '+date+' 的打卡');
    return;
  }
  data.habit.logs.push({id:uid(),habitId:habitId,date:date,value:'',note:''});
  var auto=maybeCompleteHabit(habitId);
  scheduleSave();refreshAll();
  toast(auto?'已补打卡 · 习惯达到截止次数，已标记完成':'已补打卡 '+date);
}
