// ============================================================================
function focusLogsLive(){
  return data.report.pomodoro.filter(function(r){return !isGone(r)&&r.date});
}
function fMinutes(r){var m=Number(r.minutes);return isFinite(m)&&m>0?m:0}
function fmtHM(mins){
  mins=Math.round(mins||0);
  var h=Math.floor(mins/60),m=mins%60;
  if(h&&m)return h+'h '+m+'m';
  if(h)return h+'h';
  return m+'m';
}
function focusDayMap(){
  var m={};
  focusLogsLive().forEach(function(r){m[r.date]=(m[r.date]||0)+fMinutes(r)});
  return m;
}
// 近 N 天柱状：柱高按当天分钟数归一，无记录的当天留空槽（不连成假趋势）

// 近一年热力图：按周分列（周一起），空槽不画。5 档由当天总分钟数决定。
function focusHeatSVG(map){
  var td=todayStr(),start=weekStartOf(addDays(td,-363));
  var cell=11,gap=2,cols=0,d=start,cur=0;
  var cells=[];
  while(d<=td){
    cells.push({d:d,col:cur,row:(parseDay(d).getDay()+6)%7,v:map[d]||0,skip:d<addDays(td,-363)});
    if(((parseDay(d).getDay()+6)%7)===6)cur++;
    d=addDays(d,1);
  }
  cols=cur+1;
  var W=cols*(cell+gap)+34,H=7*(cell+gap)+18;
  function op(v){if(!v)return '0.10';if(v<=30)return '.30';if(v<=60)return '.50';if(v<=120)return '.75';return '1'}
  var svg='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" role="img" aria-label="近一年专注热力图">';
  cells.forEach(function(c){
    if(c.skip)return;
    var x=30+c.col*(cell+gap),y=c.row*(cell+gap);
    svg+='<rect x="'+x+'" y="'+y+'" width="'+cell+'" height="'+cell+'" rx="2" fill="var(--blue)" fill-opacity="'+op(c.v)+'"><title>'+esc(c.d+' · '+c.v+' 分钟')+'</title></rect>';
  });
  svg+='<text x="0" y="'+(cell)+'" font-size="9" fill="var(--tx3)">一</text>';
  svg+='<text x="0" y="'+(3*(cell+gap)+cell)+'" font-size="9" fill="var(--tx3)">三</text>';
  svg+='<text x="0" y="'+(6*(cell+gap)+cell)+'" font-size="9" fill="var(--tx3)">日</text>';
  svg+='</svg>';
  var lg='<div class="hint" style="display:flex;align-items:center;gap:6px;margin-top:6px;justify-content:flex-end">少'
    +['0.10','.30','.50','.75','1'].map(function(o){return '<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:var(--blue);opacity:'+o+'"></span>'}).join('')
    +'多</div>';
  return svg+lg;
}
function focusStatHTML(view){
  var logs=focusLogsLive(),map=focusDayMap(),td=todayStr();
  var todayN=0,todayM=0,totalM=0;
  logs.forEach(function(r){var m=fMinutes(r);totalM+=m;if(r.date===td){todayN++;todayM+=m}});
  function card(t,v){
    return '<div style="border:1px solid var(--bd);border-radius:10px;padding:12px 14px;background:var(--surface)">'
      +'<div class="hint" style="margin-bottom:4px">'+t+'</div>'
      +'<div style="font-size:26px;font-weight:600;line-height:1.2">'+v+'</div></div>';
  }
  var h='<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:14px">'
    +card('今日番茄',String(todayN))+card('今日专注时长',fmtHM(todayM))
    +card('总番茄',String(logs.length))+card('总专注时长',fmtHM(totalM))+'</div>';
  // 【v122】日/月/年粒度（周粒度已删除）
  var gran=(ui.focusGran==='month'||ui.focusGran==='year')?ui.focusGran:'day',GRANS=[['day','日'],['month','月'],['year','年']];
  h+='<div class="ov-chips" style="margin-bottom:8px">'+GRANS.map(function(g){
    return '<button class="nt-tb'+(gran===g[0]?' on':'')+'" data-act="focusgran" data-v="'+g[0]+'" style="border:1px solid var(--bd2);padding:3px 12px;margin-right:6px'+(gran===g[0]?';background:var(--bluebg);color:var(--blue)':'')+'">'+g[1]+'</button>';
  }).join('')+'</div>';
  if(!logs.length)return h+'<p class="hint">还没有专注记录。去「专注」计时一次，这里就会出现统计。</p>';
  var rs=focusSeries(gran),ser=rs.series,gname={day:'近 30 天',month:'近 12 月',year:'近 5 年'}[gran];
  h+='<div style="border:1px solid var(--bd);border-radius:10px;padding:14px;margin-bottom:14px">'
    +'<div class="hint" style="margin-bottom:8px">'+gname+'专注时长</div>'
    +reportBarSVG(rs.buckets,ser.values,'var(--blue)','分钟','专注时长')+'</div>';
  h+='<div style="border:1px solid var(--bd);border-radius:10px;padding:14px">'
    +'<div class="hint" style="margin-bottom:8px">近一年热力图</div>'+focusHeatSVG(map)+'</div>';
  return h;
}
