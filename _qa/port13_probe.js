// _qa/port13_probe.js —— 【第八批·第七回】报表自动创建 功能探针
// 口径：boot 后「今天的日报」必存在；「月末」调 ensureMonthReport(now) 建下月；
//   「月初前三天」调同函数补建本月（兜底）；幂等（已存在不重复建）；rawList 判定（墓碑=尊重删除）。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function F(){return window.__qaFc13}
  function today(){return A().todayStr()}
  function dailyByDate(d){return A().dsList('daily').filter(function(x){return x&&x.date===d})}
  function monthlyByMonth(m){return A().dsList('monthly').filter(function(x){return x&&x.month===m})}

  // ===== ① boot 自动建：今天的日报存在 =====
  function bootChecks(){
    var api=A(),R={};
    var t=today();
    var rows=dailyByDate(t);
    R.todayCount=rows.length;
    R.todayDate=t;
    R.rec=rows[0]?{date:rows[0].date,summary:rows[0].summary,id:!!rows[0].id,updatedAt:!!rows[0].updatedAt,deletedAt:rows[0].deletedAt}:null;
    // 页面上可见（日报视图行里能看到今天的）
    api.setPage('report');api.ui.tab.report='daily';api.refreshAll();
    R.pageHasToday=document.querySelector('#ntPage').textContent.indexOf(t)>=0;
    R.pageBad=(function(){var t2=document.querySelector('#ntPage').textContent;return ['undefined','NaN','[object Object]'].filter(function(b){return t2.indexOf(b)>=0})})();
    return R;
  }

  // ===== ② 月末建下月：10/31 → 2026-11；幂等；跨年 12/31 → 次年 01 =====
  function monthEndChecks(){
    var api=A(),Fc=F(),R={};
    // 【v71】夹具隔离：boot 的 ensureMonthReport 会在「月末」或「月初前三天」自动补建月报，
    //   于是「调用前应不存在」这类断言会随运行日期飘。先清空目标月份，断言才与日期无关。
    ['2026-11','2027-01'].forEach(function(m){
      var arr=api.data.report.monthly;
      for(var i=arr.length-1;i>=0;i--){if(arr[i]&&arr[i].month===m)arr.splice(i,1)}
    });
    R.before11=monthlyByMonth('2026-11').length;
    R.built1=Fc.ensureMonthReport(new Date(2026,9,31));       // 2026-10-31（月份 0-based）
    var m11=monthlyByMonth('2026-11');
    R.after11=m11.length;
    R.titleOk=!!(m11[0]&&/^2026-11/.test(m11[0].title||'')&&(m11[0].title||'').indexOf('月度复盘')>=0);
    R.monthOk=!!(m11[0]&&m11[0].month==='2026-11');
    R.summaryEmpty=!!(m11[0]&&m11[0].summary==='');
    R.hasMeta=!!(m11[0]&&m11[0].id&&m11[0].updatedAt);
    // 幂等：再调不重复
    R.built2=Fc.ensureMonthReport(new Date(2026,9,31));
    R.afterAgain=monthlyByMonth('2026-11').length;
    // 非月末：10/15 → 不动作（11 月已存在也不要紧，这里验证返回值 false）
    R.builtNonEnd=Fc.ensureMonthReport(new Date(2026,9,15));
    // 跨年：2026-12-31 → 2027-01
    R.builtXmas=Fc.ensureMonthReport(new Date(2026,11,31));
    R.janExists=monthlyByMonth('2027-01').length;
    R.janTitle=(monthlyByMonth('2027-01')[0]||{}).title||'';
    api.refreshAll();
    return R;
  }

  // ===== ③ 月初兜底：前三天（1/2/3）补建本月；第 4 天起/月中不补；月末正向仍工作 =====
  function monthStartChecks(){
    var api=A(),Fc=F(),R={};
    // 用 2027-05（全新空月）验证兜底：2027-05-01 → 建 2027-05
    R.before5=monthlyByMonth('2027-05').length;
    R.built051=Fc.ensureMonthReport(new Date(2027,4,1));     // 2027-05-01（月份 0-based）
    R.after051=monthlyByMonth('2027-05').length;
    R.title051=(monthlyByMonth('2027-05')[0]||{}).title||'';
    // 幂等：05-02 / 05-03 再调 → false（已存在）
    R.built052=Fc.ensureMonthReport(new Date(2027,4,2));
    R.built053=Fc.ensureMonthReport(new Date(2027,4,3));
    R.count5=monthlyByMonth('2027-05').length;
    // 「第 4 天起不补」：2027-06-04 → 不建 2027-06（全新空月，若误建则会露馅）
    R.built064=Fc.ensureMonthReport(new Date(2027,5,4));
    R.noJune=monthlyByMonth('2027-06').length;
    // 月中也不补
    R.builtMid=Fc.ensureMonthReport(new Date(2027,5,15));
    R.noJune2=monthlyByMonth('2027-06').length;
    // 月末正向仍工作：2027-06-30 → 建 2027-07
    R.built0630=Fc.ensureMonthReport(new Date(2027,5,30));
    R.july=monthlyByMonth('2027-07').length;
    api.refreshAll();
    return R;
  }

  // ===== ④ 墓碑尊重：删掉今天的日报 → 不重建 =====
  function tombstoneChecks(){
    var api=A(),Fc=F(),R={};
    var t=today();
    var rec=dailyByDate(t)[0];
    R.found=!!rec;
    if(!rec)return R;
    var origDel=rec.deletedAt;
    api.tomb(rec,true);                                            // 模拟用户删除
    R.deleted=api.isGone(rec);
    var built=Fc.ensureDailyReport();
    R.notRebuilt=(built===false);
    R.stillGone=api.isGone(rec)&&dailyByDate(t).length===1;        // 仍只有那条墓碑，没有新 live
    // 恢复（探针卫生）
    api.tomb(rec,!!origDel);
    R.restored=!api.isGone(rec);
    api.refreshAll();
    return R;
  }

  // ===== ⑤ 清理：移除探针建的月报（只删空 summary 的自动建记录）=====
  function cleanup(){
    var api=A(),R={};
    ['2026-11','2027-01','2027-05','2027-07'].forEach(function(m){
      var arr=api.data.report.monthly;
      for(var i=arr.length-1;i>=0;i--){
        if(arr[i]&&arr[i].month===m&&arr[i].summary==='')arr.splice(i,1);
      }
    });
    api.refreshAll();
    R.m11Left=monthlyByMonth('2026-11').length;
    R.janLeft=monthlyByMonth('2027-01').length;
    R.m05Left=monthlyByMonth('2027-05').length;
    R.julLeft=monthlyByMonth('2027-07').length;
    R.todayDailyLeft=dailyByDate(today()).length;
    api.setPage('home');api.ui.tab.home='acttoday';api.refreshAll();
    R.pageBad=(function(){var t2=document.querySelector('#ntPage').textContent;return ['undefined','NaN','[object Object]'].filter(function(b){return t2.indexOf(b)>=0})})();
    return R;
  }

  window.__port13probe={
    bootChecks:bootChecks,monthEndChecks:monthEndChecks,monthStartChecks:monthStartChecks,
    tombstoneChecks:tombstoneChecks,cleanup:cleanup
  };
})();
