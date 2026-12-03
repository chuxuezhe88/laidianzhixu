// _qa/port21_probe.js —— 【2026-10-20】第十四批探针：结局门槛「按新分值重算」+ 属性页近 30 天历史趋势
// 口径：
//   ① 种子构成：qualOldComposition 按「旧口径 任务20 / 关卡100 / 打卡15」重建，新等价值 = 任务/2 + 关卡；
//   ② 构造三类边界属性：混合（任务+关卡+打卡）/ 只打卡（newEq=0 → factor=1）/ 无历史（total=0 → factor=0.5）；
//   ③ 预览只读：rows 逐条列出 old→new，不写 threshold、不写 marker；
//   ④ 应用幂等：首次写入 + 打 marker，二次返回 0；rows=0 仍写 marker（工程师当前行为，见报告「观察项」）；
//   ⑤ 成就预览只算不写（apply 才落库），成就阈值（次数口径）不参与换算；
//   ⑥ 趋势：按日重建三条计分路径（继承任务 / 直挂任务 / 关卡通关），均过 creditOnDate；
//      无完成日期的存量 → undated 起点基线；窗口前得分计入起点；末点恒 === qualRaw；
//   ⑦ SVG：720×240、5 网格、3 日期、每属性 1 polyline + 1 circle/title、空态/全 0/undated 提示、无 NaN。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
// ⚠️ 每段必须在同一函数内「快照 → 构造 → 断言 → 还原」，否则污染后续断言。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function r4(x){var n=Number(x);return isFinite(n)?Math.round(n*10000)/10000:null}
  function clone(x){return JSON.parse(JSON.stringify(x))}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]','Infinity'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function badStr(s){
    var out=[];
    ['undefined','NaN','[object Object]','Infinity'].forEach(function(b){if(String(s).indexOf(b)>=0)out.push(b)});
    return out;
  }
  // 【v71】设置页 3 视图 → 1 视图：旧键 pref/data/over 映射到页内左导航格 ui.setTab
  function goto(pid,vk){
    var api=A();
    if(pid==='settings'){api.ui.setTab=({pref:'def',data:'data',over:'over'})[vk]||'account';vk='set'}
    api.ui.page=pid;api.ui.tab[pid]=vk;api.ui.sel=null;api.ui.detail=null;api.ui.modal=null;
    api.refreshAll();return $('#ntPage');
  }

  // ===== 快照 / 还原：整段隔离（深拷贝，杜绝污染）=====
  function snap(){
    var d=A().data;
    return {ending:clone(d.ending.items),quality:clone(d.quality.items),level:clone(d.level.items),
      task:clone(d.dev.tasks),actions:clone(d.dev.actions),habit:clone(d.habit.defs),
      logs:clone(d.habit.logs),pomo:clone(d.report.pomodoro),achieve:clone(d.achieve.items),
      marker:String(d.settings.qualityMigratedAt||'')};
  }
  function unsnap(sv){
    var api=A(),d=api.data;
    d.ending.items=sv.ending;d.quality.items=sv.quality;d.level.items=sv.level;
    d.dev.tasks=sv.task;d.dev.actions=sv.actions;
    d.habit.defs=sv.habit;d.habit.logs=sv.logs;d.report.pomodoro=sv.pomo;
    d.achieve.items=sv.achieve;d.settings.qualityMigratedAt=sv.marker;
    api.ui.page='home';api.ui.tab.home='acttoday';api.ui.sel=null;api.ui.detail=null;api.ui.modal=null;
    api.refreshAll();
  }
  // 空世界：只留本段构造的数据
  function resetWorld(){
    var api=A();
    api.data.quality.items=[];api.data.level.items=[];api.data.dev.tasks=[];
    api.data.habit.defs=[];api.data.habit.logs=[];api.data.report.pomodoro=[];
    api.data.ending.items=[];api.data.achieve.items=[];
  }
  // ===== 构造器（返回记录本体）=====
  function mkQ(name){
    var api=A(),r={id:api.uid(),name:name,source:''};
    api.data.quality.items.push(r);return r;
  }
  function mkLevel(o){
    var api=A(),r={id:api.uid(),name:o.name||'__p21lv',status:o.status||'doing',qualityId:o.qualityId||'',
      startDate:'',targetDate:'',endingId:'',kind:'科研',priority:'P2',
      achievedAt:(o.achievedAt==null?'':o.achievedAt),note:''};
    api.data.level.items.push(r);return r;
  }
  function mkTask(o){
    var api=A(),r={id:api.uid(),title:o.title||'__p21t',status:o.status||'已完成',priority:'P2',due:'',
      levelId:o.levelId||'',qualityId:o.qualityId||'',
      completedAt:(o.completedAt==null?'':o.completedAt),monthlyIds:[],note:''};
    api.data.dev.tasks.push(r);return r;
  }
  function mkHabit(o){
    var api=A(),r={id:api.uid(),name:o.name||'__p21hb',icon:'dumb',freq:'daily',
      levelId:o.levelId||'',startDate:'',target:1,unit:'次',note:''};
    api.data.habit.defs.push(r);return r;
  }
  function mkLog(habitId,date){
    var api=A(),r={id:api.uid(),habitId:habitId,date:date||api.todayStr(),value:1,note:''};
    api.data.habit.logs.push(r);return r;
  }
  function mkPomo(date){
    var api=A(),r={id:api.uid(),date:date||api.todayStr(),minutes:25,actionId:'',habitlogId:'',note:'__p21'};
    api.data.report.pomodoro.push(r);return r;
  }
  function cap(c){
    return {task:c.task,level:c.level,habit:c.habit,total:c.total,newEq:c.newEq,
      factor:r4(c.factor),note:c.note};
  }
  function findQ(name){
    var api=A(),r=null;api.data.quality.items.forEach(function(q){if(!r&&q.name===name)r=q});return r;
  }

  // ===== ① 种子构成 + 种子预览（只读）=====
  function seedChecks(){
    var api=A(),R={};
    var qHead=findQ('头脑'),qPower=findQ('力量'),qCharm=findQ('魅力');
    R.hasSeed=!!(qHead&&qPower&&qCharm);
    if(!R.hasSeed)return R;
    R.markerInit=String(api.data.settings.qualityMigratedAt||'');
    // 头脑：关卡 v1.2(doing) 下 1 条已完成任务(旧 20) + 1 个习惯 3 次打卡(旧 45)，关卡未通关(0)
    R.head=cap(api.qualOldComposition(qHead.id));
    // 力量：关卡 doing、无任务、无习惯 → 无历史
    R.power=cap(api.qualOldComposition(qPower.id));
    R.charm=cap(api.qualOldComposition(qCharm.id));
    // 预览（只读）
    var before=JSON.stringify(api.data);
    var p=api.previewQualityRecalc();
    var after=JSON.stringify(api.data);
    R.pure=(before===after);
    R.at=p.at;
    R.rowCount=p.rows.length;
    R.noReqs=p.noReqs;
    R.achieveUnlockType=(typeof p.achieveUnlock);
    R.rows=p.rows.map(function(x){
      return {old:x.old,new:x.new,factor:r4(x.factor),idx:x.idx,
        endingName:x.endingName,qualityName:x.qualityName,note:x.note};
    });
    // 种子结局的门槛必须原封不动
    var en=null;api.data.ending.items.forEach(function(e){if(e.name==='成为独立开发者')en=e});
    R.thAfterPreview=(en&&en.qualityReqs&&en.qualityReqs[0])?en.qualityReqs[0].threshold:null;
    R.markerAfterPreview=String(api.data.settings.qualityMigratedAt||'');
    R.pureDone=(before===after);
    return R;
  }

  // ===== ② 构造三类属性：混合 / 只打卡 / 无历史 =====
  function compoChecks(){
    var api=A(),R={},sv=snap();
    try{
      resetWorld();
      // (a) 混合：5 条已完成任务(5×20=100) + 关卡通关(100) + 习惯 2 次打卡(2×15=30)
      var qM=mkQ('__p21mixed');
      var lvM=mkLevel({qualityId:qM.id,status:'done'});
      for(var i=0;i<5;i++)mkTask({levelId:lvM.id});
      var hbM=mkHabit({levelId:lvM.id});
      mkLog(hbM.id);mkLog(hbM.id);
      R.mixed=cap(api.qualOldComposition(qM.id));
      R.mixedRaw=api.qualRaw(qM.id);          // 新口径：5×10 + 100 = 150
      // (b) 只打卡：关卡 doing + 习惯 3 次打卡(45)，无任务、无关卡通关 → newEq=0
      var qH=mkQ('__p21habitonly');
      var lvH=mkLevel({qualityId:qH.id,status:'doing'});
      var hbH=mkHabit({levelId:lvH.id});
      mkLog(hbH.id);mkLog(hbH.id);mkLog(hbH.id);
      R.habitOnly=cap(api.qualOldComposition(qH.id));
      R.habitOnlyRaw=api.qualRaw(qH.id);       // 新口径：0
      // (c) 无历史：只有未通关关卡，无任务、无习惯
      var qE=mkQ('__p21empty');
      mkLevel({qualityId:qE.id,status:'plan'});
      R.empty=cap(api.qualOldComposition(qE.id));
      // (d) 属性不存在 → 全 0
      R.unknown=cap(api.qualOldComposition('no-such-quality'));
      R.cleaned=(api.data.quality.items.length===3&&api.data.level.items.length===3);
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ③ 预览：逐条 old→new、跳过非法 req、不写数据 =====
  function previewChecks(){
    var api=A(),R={},sv=snap();
    try{
      resetWorld();
      var qM=mkQ('__p21pvMixed');
      var lvM=mkLevel({qualityId:qM.id,status:'done'});
      for(var i=0;i<5;i++)mkTask({levelId:lvM.id});
      var hbM=mkHabit({levelId:lvM.id});mkLog(hbM.id);mkLog(hbM.id);       // total 230 / newEq 150 / 0.652
      var qH=mkQ('__p21pvHabit');
      var lvH=mkLevel({qualityId:qH.id,status:'doing'});
      var hbH=mkHabit({levelId:lvH.id});mkLog(hbH.id);mkLog(hbH.id);mkLog(hbH.id); // total 45 / newEq 0 / 1
      var qE=mkQ('__p21pvEmpty');
      mkLevel({qualityId:qE.id,status:'plan'});                            // total 0 / factor 0.5
      var e1={id:api.uid(),name:'__p21end',vision:'',year:2027,status:'进行中',levelIds:[],
        achievementIds:[],qualityReqs:[
          {qualityId:qM.id,threshold:230},
          {qualityId:qH.id,threshold:45},
          {qualityId:qE.id,threshold:20},
          {qualityId:'no-such-quality',threshold:50},
          {qualityId:qM.id,threshold:0}
        ],monthlyIds:[],note:''};
      api.data.ending.items=[e1];
      api.data.settings.qualityMigratedAt='';
      var before=JSON.stringify(api.data);
      var p=api.previewQualityRecalc();
      var after=JSON.stringify(api.data);
      R.pure=(before===after);
      R.n=p.rows.length;                       // 3（后两条 req 被跳过）
      R.noReqs=p.noReqs;                       // 2
      R.news=p.rows.map(function(x){return x.new});
      R.old=p.rows.map(function(x){return x.old});
      R.idx=p.rows.map(function(x){return x.idx});
      R.qnames=p.rows.map(function(x){return x.qualityName});
      R.ft=p.rows.map(function(x){return api.qFactorText(x.factor)});
      R.notes=p.rows.map(function(x){return x.note});
      R.endingNames=p.rows.map(function(x){return x.endingName});
      R.thAfter=p.rows.map(function(x){return api.data.ending.items[0].qualityReqs[x.idx].threshold}); // 原值
      R.markerAfter=String(api.data.settings.qualityMigratedAt||'');
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ④ 应用：写入 + 幂等 + rows=0 仍写 marker + 成就只算不写 =====
  function applyChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var qM=mkQ('__p21apMixed');
      var lvM=mkLevel({qualityId:qM.id,status:'done'});
      for(var i=0;i<5;i++)mkTask({levelId:lvM.id});
      var hbM=mkHabit({levelId:lvM.id});mkLog(hbM.id);mkLog(hbM.id);   // 230 → 150
      var qE=mkQ('__p21apEmpty');
      mkLevel({qualityId:qE.id,status:'plan'});                        // 20 → 10
      var e={id:api.uid(),name:'__p21apEnd',vision:'',year:2027,status:'进行中',levelIds:[],
        achievementIds:[],qualityReqs:[{qualityId:qM.id,threshold:230},{qualityId:qE.id,threshold:20}],
        monthlyIds:[],note:''};
      api.data.ending.items=[e];
      api.data.settings.qualityMigratedAt='';
      R.before=[e.qualityReqs[0].threshold,e.qualityReqs[1].threshold];
      R.n=api.applyQualityRecalc();                                    // 2
      R.after=[e.qualityReqs[0].threshold,e.qualityReqs[1].threshold]; // 150 / 10
      R.marker=String(api.data.settings.qualityMigratedAt||'');
      R.markerIsToday=(R.marker===td);
      R.touched=Number(e.updatedAt||0)>0;
      // 幂等：二次返回 0，阈值不再变化
      R.n2=api.applyQualityRecalc();
      R.after2=[e.qualityReqs[0].threshold,e.qualityReqs[1].threshold];
      R.marker2=String(api.data.settings.qualityMigratedAt||'');
      var p2=api.previewQualityRecalc();
      R.rowsWhenMigrated=p2.rows.length;                               // 0
      R.atWhenMigrated=p2.at;
      // marker 清空 → 预览恢复（证明闸门就是 marker 本身）
      api.data.settings.qualityMigratedAt='';
      R.rowsAfterMarkerClear=api.previewQualityRecalc().rows.length;    // 2
      // rows=0 时 apply 仍写 marker（当前行为）
      api.data.settings.qualityMigratedAt='';
      api.data.ending.items=[];
      R.nZero=api.applyQualityRecalc();                                 // 0
      R.markerZero=String(api.data.settings.qualityMigratedAt||'');
      R.markerZeroIsToday=(R.markerZero===td);
      // 成就：预览只算不写；apply 才 evalAchieve 落库
      api.data.settings.qualityMigratedAt='';
      api.data.ending.items=[];
      var a1={id:api.uid(),name:'__p21a1',desc:'',condType:'任务完成数',threshold:1,rarity:'普通',unlocked:false,unlockTime:''};
      var a2={id:api.uid(),name:'__p21a2',desc:'',condType:'任务完成数',threshold:1,rarity:'普通',unlocked:true,unlockTime:'2020-01-01'};
      api.data.achieve.items=[a1,a2];
      mkTask({completedAt:''});                                          // 已完成 1 个 → 满足 a1/a2 条件
      var snapAch=JSON.stringify(api.data.achieve.items);
      R.achPreview=api.previewAchieveUnlock();                           // 1（只数 locked）
      R.achPreviewPure=(JSON.stringify(api.data.achieve.items)===snapAch);
      R.achStillLocked=(a1.unlocked===false);
      R.achAutoUnlockTime=(a2.unlockTime==='2020-01-01');
      api.applyQualityRecalc();                                          // evalAchieve → 解锁 a1
      R.achUnlockedAfter=(api.data.achieve.items[0].unlocked===true);
      R.achThAfter=(api.data.achieve.items[0].threshold===1);            // 成就阈值（次数）不参与换算
      R.achAutoKept=(api.data.achieve.items[1].unlockTime==='2020-01-01');
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ⑤ 趋势数据：日期窗口 / 三路径 / 门槛 / undated / 纯派生 / 排序 =====
  function trendChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var qT=mkQ('__p21trend');
      var lvT=mkLevel({qualityId:qT.id,status:'doing'});
      var d0=api.qualTrendData(30);
      R.datesLen=d0.dates.length;
      R.datesAsc=d0.dates.every(function(x,i){return i===0||d0.dates[i-1]<x});
      R.firstDate=d0.dates[0];R.expFirst=api.addDays(td,-29);
      R.lastDate=d0.dates[d0.dates.length-1];R.expLast=td;
      R.seriesLen=d0.series.length;
      R.valuesLen=d0.series[0]?d0.series[0].values.length:null;
      R.baseLast=d0.series[0]?d0.series[0].last:null;
      R.baseRaw=api.qualRaw(qT.id);                 // 0
      R.baseUndated=d0.undated;                     // 0
      // 继承任务（今日完成）→ +10，曲线上升
      var tA=mkTask({levelId:lvT.id,completedAt:td});
      var d1=api.qualTrendData(30);
      R.inhLast=d1.series[0].last;                  // 10
      R.inhRaw=api.qualRaw(qT.id);                  // 10
      R.inhRise=(d1.series[0].values[29]>d1.series[0].values[28]);
      R.inhFlatBefore=(d1.series[0].values[0]===0);
      // 直挂同一任务 → 不双计（仍 10）
      tA.qualityId=qT.id;
      var d2=api.qualTrendData(30);
      R.directLast=d2.series[0].last;
      R.directRaw=api.qualRaw(qT.id);
      // 习惯打卡不计分（加 log → 趋势与总分都不变）
      var hbT=mkHabit({levelId:lvT.id});mkLog(hbT.id,td);
      var d3=api.qualTrendData(30);
      R.habitLast=d3.series[0].last;
      R.habitRaw=api.qualRaw(qT.id);
      // 无完成日期的存量 → 只体现在起点（undated），不产生日期突起
      var tB=mkTask({levelId:lvT.id,completedAt:''});
      var dB=api.qualTrendData(30);
      R.undatedSum=dB.undated;                      // 10
      R.undatedRaw=api.qualRaw(qT.id);              // 20
      R.undatedLast=dB.series[0].last;              // 20
      R.undatedFlatBeforeToday=dB.series[0].values.slice(0,29).every(function(v){return v===10});
      R.undatedToday=dB.series[0].values[29];       // 20
      // 窗口前（-40 天）计入起点
      var tC=mkTask({levelId:lvT.id,completedAt:api.addDays(td,-40)});
      var dC=api.qualTrendData(30);
      R.preWinStart=dC.series[0].values[0];         // 20（10 undated + 10 窗口前）
      R.preWinLast=dC.series[0].last;               // 30
      R.preWinRaw=api.qualRaw(qT.id);               // 30
      R.preWinUndated=dC.undated;                   // 10
      R.preWinNoSpike=(dC.series[0].values[0]===20&&dC.series[0].values[28]===20);
      // days 边界
      var d1d=api.qualTrendData(1);
      R.oneLen=d1d.dates.length;
      R.oneVals=d1d.series[0].values.length;
      R.oneLast=d1d.series[0].last;
      R.oneRaw=api.qualRaw(qT.id);
      R.zeroDefaultLen=api.qualTrendData(0).dates.length;
      R.negLen=api.qualTrendData(-7).dates.length;
      // 纯派生：调用前后 data 完全一致
      var sPure=JSON.stringify(api.data);
      api.qualTrendData(30);api.qualTrendSVG(30);
      R.pure=(sPure===JSON.stringify(api.data));
      // 排序：分高的排前面
      var qS=mkQ('__p21sortlow');
      var lvS=mkLevel({qualityId:qS.id,status:'plan'});
      var dS=api.qualTrendData(30);
      R.sortOk=dS.series.length===2&&dS.series[0].last>=dS.series[1].last&&dS.series[0].id===qT.id;
      R.sortLasts=dS.series.map(function(x){return x.last});
      // 门槛：8 个仍计分 / 9 个当天不计分 / 删 1 条即恢复
      resetWorld();
      var qG=mkQ('__p21gate');
      var lvG=mkLevel({qualityId:qG.id,status:'doing'});
      mkTask({levelId:lvG.id,completedAt:td});
      var added=[];
      for(var i=0;i<8;i++)added.push(mkPomo(td));
      R.gCount8=api.pomoCountOn(td);
      R.gOver8=api.dayOverCap(td);
      R.gRaw8=api.qualRaw(qG.id);                                  // 10
      R.gTrend8=api.qualTrendData(30).series[0].last;              // 10
      var p9=mkPomo(td);
      R.gCount9=api.pomoCountOn(td);
      R.gOver9=api.dayOverCap(td);
      R.gRaw9=api.qualRaw(qG.id);                                  // 0
      R.gTrend9=api.qualTrendData(30).series[0].last;              // 0
      R.gTrendNotRise=(api.qualTrendData(30).series[0].values[29]<=api.qualTrendData(30).series[0].values[28]);
      var parr=api.data.report.pomodoro;
      for(var k=parr.length-1;k>=0;k--){if(parr[k].id===p9.id)parr.splice(k,1)}
      R.gCountBack=api.pomoCountOn(td);                            // 8
      R.gRawBack=api.qualRaw(qG.id);                               // 10
      R.gTrendBack=api.qualTrendData(30).series[0].last;           // 10
      R.gTrendRiseBack=(api.qualTrendData(30).series[0].values[29]>api.qualTrendData(30).series[0].values[28]);
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ⑥ SVG 结构与文案 =====
  function svgChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      var qA=mkQ('__p21svga');
      var lvA=mkLevel({qualityId:qA.id,status:'doing'});
      mkTask({levelId:lvA.id,completedAt:td});                       // 10
      var qB=mkQ('__p21svgb');
      mkLevel({qualityId:qB.id,status:'done',achievedAt:td});        // 100
      var s=api.qualTrendSVG(30);
      var box=document.createElement('div');box.innerHTML=s;
      R.poly=box.querySelectorAll('polyline').length;
      R.circle=box.querySelectorAll('circle').length;
      R.title=box.querySelectorAll('title').length;
      R.grid=box.querySelectorAll('line').length;
      R.texts=box.querySelectorAll('text').length;
      R.hasVB=(s.indexOf('viewBox="0 0 720 240"')>=0);
      R.bad=badStr(s);
      R.legendHasName=(s.indexOf('__p21svga')>=0&&s.indexOf('__p21svgb')>=0);
      R.legendHasScore=(s.indexOf('>100<')>=0);
      R.noUndatedHint=(s.indexOf('无完成日期的历史记录已计入起点')<0);
      // 末点几何：circle.cy 必须由 last 算出（W720/H240 · pad 左52/右16/上14/下30 → pw652/ph196）
      // 本例 top=100：qB(last=100) → y=14+196-(100/100)*196=14；qA(last=10) → 14+196-19.6=190.4
      R.circles=$$('circle',box).map(function(c){return Number(c.getAttribute('cy'))});
      R.polyLast=$$('polyline',box).map(function(pl){
        var pts=String(pl.getAttribute('points')).split(' ');
        var last=pts[pts.length-1].split(',');
        return Number(last[1]);
      });
      R.expCy=[14,190.4];
      // 末点 circle 的 cy 必须由 last 决定（不做几何反算，改判「有 2 个 r=\"3\" 圆点」+ title 内分数）
      R.titleScores=(function(){
        var out=[];$$('title',box).forEach(function(t){out.push(tx(t))});return out;
      })();
      // undated 提示
      var qC=mkQ('__p21svgc');
      var lvC=mkLevel({qualityId:qC.id,status:'doing'});
      mkTask({levelId:lvC.id,completedAt:''});                        // 只有无日期存量
      var s2=api.qualTrendSVG(30);
      R.undatedHint=(s2.indexOf('无完成日期的历史记录已计入起点')>=0);
      // 全 0 空态：只留一个无数据的属性
      resetWorld();
      mkQ('__p21zero');
      var s3=api.qualTrendSVG(30);
      R.zeroHint=(s3.indexOf('还没有带完成日期的任务/关卡记录')>=0);
      R.zeroNoSvg=(s3.indexOf('<svg')<0);
      // 无属性：趋势块（v92 起独立于页头）在空态下只给提示、不出图
      resetWorld();
      var qh=api.qualityTrendHTML();
      R.noAttrEmpty=(qh.indexOf('还没有核心属性')>=0);
      R.noAttrNoTrend=(qh.indexOf('<svg')<0);
      // 超大值：10 个通关关卡 = 1000 分 → 轴上限 1000，标签 0/250/500/750/1000
      resetWorld();
      var qBig=mkQ('__p21big');
      for(var i=0;i<10;i++)mkLevel({qualityId:qBig.id,status:'done',achievedAt:td});
      var s4=api.qualTrendSVG(30);
      R.bigValue=api.qualRaw(qBig.id);
      R.bigTop=s4.indexOf('>1000<')>=0;
      R.bigQuarter=s4.indexOf('>250<')>=0;
      R.bigBad=badStr(s4);
      // 属性名含特殊字符 → esc 生效
      resetWorld();
      var qEsc=mkQ('A<b>&"x"');
      var lvEsc=mkLevel({qualityId:qEsc.id,status:'doing'});
      mkTask({levelId:lvEsc.id,completedAt:td});
      var s5=api.qualTrendSVG(30);
      R.escEscaped=(s5.indexOf('&lt;b&gt;')>=0);
      R.escNoRawTag=(s5.indexOf('<b>')<0);
      R.escQuot=(s5.indexOf('&quot;')>=0||s5.indexOf('&#39;')>=0||s5.indexOf('&amp;')>=0);
      // days=1 仍可用
      var s6=api.qualTrendSVG(1);
      R.day1HasSvg=(s6.indexOf('<svg')>=0);
      R.day1NoBad=(badStr(s6).length===0);
    }finally{unsnap(sv)}
    return R;
  }

  // ===== ⑦ 页面接线：quality 趋势段 + 设置页「数值口径重算」全流程 =====
  function uiChecks(){
    var api=A(),R={},sv=snap();
    try{
      var td=api.todayStr();
      resetWorld();
      // 两个属性 → 两条折线
      var q1=mkQ('__p21ui1');
      var lv1=mkLevel({qualityId:q1.id,status:'doing'});
      mkTask({levelId:lv1.id,completedAt:td});
      mkQ('__p21ui2');
      api.data.settings.qualityMigratedAt='';
      goto('quality','attrs');
      R.head=(tx($('#ntPage')).indexOf('历史趋势（近 30 天）')>=0);
      // ⚠️ #ntPage 里还有图标 svg → 必须锚到趋势图（role="img" + aria-label）
      R.poly=(function(){var sv=$('#ntPage svg[role="img"]');return sv?sv.querySelectorAll('polyline').length:-1})();
      R.qualCount=api.data.quality.items.length;
      R.attrsBad=badTokens($('#ntPage'));
      // 设置页迁移卡：未重算 → 只有「预览重算」按钮
      goto('settings','pref');
      var sec=function(){
        var out=null;$$('#ntPage section.sec-card').forEach(function(sc){
          if(tx(sc).indexOf('数值口径重算')>=0)out=sc;
        });return out;
      };
      R.cardShown=!!sec();
      R.cardHasPreviewBtn=!!$('#ntPage [data-act="qrecalcpreview"]');
      R.cardNoApplyBtn=!$('#ntPage [data-act="qrecalcapply"]');
      R.cardText=tx(sec()||document.createElement('div')).slice(0,200);
      // 一个门槛 30、旧构成 total20/newEq10 → factor 0.5 → 新 15
      var e={id:api.uid(),name:'__p21uiEnd',vision:'',year:2027,status:'进行中',levelIds:[],
        achievementIds:[],qualityReqs:[{qualityId:q1.id,threshold:30}],monthlyIds:[],note:''};
      api.data.ending.items=[e];
      goto('settings','pref');
      // 预览
      $('#ntPage [data-act="qrecalcpreview"]').click();
      var s1=sec();
      R.pvHasTable=!!(s1&&s1.querySelector('table.nt-tbl'));
      R.pvHeads=s1?$$('thead th',s1).map(tx):[];
      R.pvCells=s1?$$('tbody tr td',s1).map(tx):[];
      R.pvHasFactor=!!(s1&&tx(s1).indexOf('0.50')>=0);
      R.pvHasNew=!!(s1&&$$('tbody tr td',s1).length>=6&&$$('tbody tr td',s1)[4]&&tx($$('tbody tr td',s1)[4])==='15');
      R.pvThUnchanged=(e.qualityReqs[0].threshold===30);
      R.pvHasAchieveHint=!!(s1&&tx(s1).indexOf('预计解锁')>=0);
      R.pvHasApplyBtn=!!$('#ntPage [data-act="qrecalcapply"]');
      R.pvHasCancelBtn=!!$('#ntPage [data-act="qrecalccancel"]');
      R.pvNoBad=badTokens(s1||document.createElement('div'));
      // 取消 → 回到「预览重算」按钮，无表
      $('#ntPage [data-act="qrecalccancel"]').click();
      R.cancelBtnBack=!!$('#ntPage [data-act="qrecalcpreview"]');
      R.cancelNoTable=!(sec()&&sec().querySelector('table.nt-tbl'));
      R.cancelThUnchanged=(e.qualityReqs[0].threshold===30);
      R.cancelMarker=String(api.data.settings.qualityMigratedAt||'');
      // 再预览 → 确认写入
      $('#ntPage [data-act="qrecalcpreview"]').click();
      $('#ntPage [data-act="qrecalcapply"]').click();
      R.applyTh=(api.data.ending.items[0].qualityReqs[0].threshold===15);
      R.applyMarker=String(api.data.settings.qualityMigratedAt||'');
      R.applyMarkerToday=(R.applyMarker===td);
      var s2=sec();
      R.appliedText=tx(s2||document.createElement('div')).slice(0,160);
      R.appliedHint=!!(s2&&tx(s2).indexOf('已于 '+td+' 重算')>=0);
      R.appliedNoBtn=!$('#ntPage [data-act="qrecalcapply"]')&&!$('#ntPage [data-act="qrecalcpreview"]');
      R.appliedNoTable=!(s2&&s2.querySelector('table.nt-tbl'));
      R.appliedNoBad=badTokens(s2||document.createElement('div'));
      // 已重算状态下进页面不出现按钮（幂等闸门在渲染层同样生效）
      goto('settings','pref');
      R.reenterNoBtn=!$('#ntPage [data-act="qrecalcpreview"]');
      R.reenterHint=!!(sec()&&tx(sec()).indexOf('已于')>=0);
    }finally{unsnap(sv)}
    return R;
  }

  window.__port21probe={
    seedChecks:seedChecks,
    compoChecks:compoChecks,
    previewChecks:previewChecks,
    applyChecks:applyChecks,
    trendChecks:trendChecks,
    svgChecks:svgChecks,
    uiChecks:uiChecks
  };
})();
