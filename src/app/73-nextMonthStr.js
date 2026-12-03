// ============================================================================
function nextMonthStr(now){
  var d=now?new Date(now.getTime()):new Date();
  d.setDate(1);d.setMonth(d.getMonth()+1);
  var mm=d.getMonth()+1;
  return d.getFullYear()+'-'+(mm<10?'0':'')+mm;
}
function ensureDailyReport(){
  var t=todayStr(),hit=false;
  rawList('daily').forEach(function(d){if(d&&d.date===t)hit=true});
  if(hit)return false;
  data.report.daily.push(touch({id:uid(),date:t,summary:''}));
  scheduleSave();
  return true;
}
// 【2026-10-16】统一月报保障（原 ensureNextMonthReport 扩展"月初兜底"并改名）：
//   月末 → target=下月；月初前三天 → target=本月（补上月末缺口）；其余 → 不动作。
function ensureMonthReport(now){
  var n=now?now:new Date();
  var lastDay=new Date(n.getFullYear(),n.getMonth()+1,0).getDate();
  var day=n.getDate(),target='';
  if(day===lastDay){
    target=nextMonthStr(n);          // 月末：提前建下月
  }else if(day<=3){
    target=ymd(n).slice(0,7);        // 月初前三天：补建本月（= 上月末应建而未建的那份）
  }else{
    return false;                    // 其它日期不动作
  }
  var hit=false;
  rawList('monthly').forEach(function(x){if(x&&x.month===target)hit=true});
  if(hit)return false;
  data.report.monthly.push(touch({id:uid(),title:target+' 月度复盘',month:target,summary:''}));
  scheduleSave();
  return true;
}
function ensureAutoReports(){
  ensureDailyReport();
  ensureMonthReport(new Date());
  ensureYearReport();
}
// 【v84·年报自动建】当年没有年报就建一条空年报。
//   · 判存走 rawList（原始数组，不过滤墓碑）—— 用户删掉的年报不该被自动复活。
//   · **不加 sample:true**：这是真实记录（同日报/周报），加了会被「清空示例数据」误删。
//   · 只按 year 精确命中，只增不改 —— 跨年时旧年报一个字都不会动。
function ensureYearReport(){
  var y=String(new Date().getFullYear()),hit=false;
  rawList('yearly').forEach(function(x){if(x&&String(x.year)===y)hit=true});
  if(hit)return false;
  data.report.yearly.push(touch({id:uid(),title:y+' 年度复盘',year:y,summary:''}));
  scheduleSave();
  return true;
}

