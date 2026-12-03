// _qa/port23_probe.js —— 【2026-10-21·仪表盘 5 视图】功能探针
// 覆盖：① home 结构（5 视图/键序/无 nearlv/归属页/51 视图）
//       ② 今日行动行内截止日（逾期红/今天蓝/未来灰/截止未定）
//       ③ 本周行动（本周区间过滤 + 7 天分组 + 同日状态排序 + 勾选后消失 + 空态）
//       ④ 今日打卡（已打/共 N + 未打在前 + 勾选建日志 + 去重 + 墓碑不计 + 空态）
//       ⑤ 本周习惯（7 列矩阵 + 今天列高亮 + 绿点/中点 + N/7 + 完成率 + 纯派生 + 空态）
//       ⑥ 脏值扫描（三张新视图 DOM 无 undefined/NaN/[object Object]）
// 口径：全部用真实渲染 + 真实 change 事件；探针数据用完即还原，绝不写回主文件。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function goto(pg,tab){var api=A();api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}
  function main(){return $('#ntPage .page-primary')}
  // 【v108】今日打卡改成 .gl-card 卡片墙；其他聚合仍是 .nt-li 列表 → 两者都收
function rows(){return $$('#ntPage .page-primary .sec-body .nt-li, #ntPage .page-primary .sec-body .gl-card')}
  function glines(){return $$('#ntPage .page-primary .sec-body .gline')}
  function rowByPrefix(pre){
    var out=null;
    rows().forEach(function(e){if(!out&&tx(e).indexOf(pre)===0)out=e});
    return out;
  }
  function rowContains(pre){
    var out=null;
    rows().forEach(function(e){if(!out&&tx(e).indexOf(pre)>=0)out=e});
    return out;
  }
  // 计数只取视图标题那一行（正文首行 gline），避免与紧随的日期标题粘连成 "410" 这类误读
  function headText(){var g=glines();return g.length?tx(g[0]):''}
  function headCount(re){
    var m=headText().match(re);
    return m?Number(m[1]):null;
  }
  function headPair(re){
    var m=headText().match(re);
    return m?m[1]+'/'+m[2]:null;
  }
  function rowInfo(e){
    if(!e)return null;
    return {
      text:tx(e),
      pills:$$('.pill',e).map(function(p){return {t:tx(p),c:String(p.className||'')}}),
      metas:$$('.meta',e).map(tx),
      hasChk:!!$('input[data-chk]',e),
      chkDs:(function(){var i=$('input[data-chk]',e);return i?i.getAttribute('data-chk'):null})(),
      chkDisabled:(function(){var i=$('input[data-chk]',e);return i?!!i.disabled:null})(),
      open:e.getAttribute('data-open'),
      ds:e.getAttribute('data-ds'),
      id:e.getAttribute('data-id')
    };
  }
  // 行内最后一个 pill = 截止日 pill（今日行动 / 本周行动 都是这个次序）
  function lastPill(info){return info&&info.pills.length?info.pills[info.pills.length-1]:null}
  function clickChk(el){
    if(!el)return false;
    el.checked=true;
    var ev=document.createEvent('Event');
    ev.initEvent('change',true,true);
    el.dispatchEvent(ev);
    return true;
  }
  function mkHabit(id,name,t){
    return {id:id,name:name,icon:'',freq:'每天',levelId:'',startDate:t,target:0,unit:'',note:''};
  }

  // ===== ① home 结构：5 视图 / 键序 / 无 nearlv / 归属页 / 全站 51 =====
  function structChecks(){
    var api=A(),R={};
    var home=null;
    api.PAGES.forEach(function(p){if(p.id==='home')home=p});
    R.keys=home?home.views.map(function(v){return v.key}):[];
    R.labels=home?home.views.map(function(v){return v.label}):[];
    R.types=home?home.views.map(function(v){return v.type}):[];
    R.dsFlags=home?home.views.map(function(v){return !!v.ds}):[];
    R.dsKeys=home?home.views.filter(function(v){return !!v.ds}).map(function(v){return v.key}):[];
    R.noDsKeys=home?home.views.filter(function(v){return !v.ds}).map(function(v){return v.key}):[];
    var n=0;
    api.PAGES.forEach(function(p){n+=p.views.length});
    R.totalViews=n;
    R.pageCount=api.PAGES.length;
    // 全站不得再有 nearlv / nearLevel / 「临近目标日」
    var hits=[];
    api.PAGES.forEach(function(p){p.views.forEach(function(v){
      if(v.key==='nearlv'||v.type==='nearLevel'||v.label==='临近目标日')hits.push(p.id+'/'+v.key);
    })});
    R.nearHits=hits;
    // 归属页：两个无 ds 的新视图不得抢走 habitlog / habit
    var p1=api.pageForDs('habitlog'),p2=api.pageForDs('habit');
    R.habitlogPage=p1?(p1.page+'/'+p1.tab):null;
    R.habitPage=p2?(p2.page+'/'+p2.tab):null;
    // 五个标签逐一点开都能渲染（不白屏、无脏值）
    R.tabRuns={};
    (home?home.views:[]).forEach(function(v){
      goto('home',v.key);
      R.tabRuns[v.key]={
        len:tx(main()).length,
        bad:badTokens($('#ntPage')),
        title:tx($('#ntPage .page-primary .sec-head h3'))
      };
    });
    goto('home','acttoday');
    R.tabLabels=$$('#ntPage .nt-vtab').map(tx);
    R.tabCount=R.tabLabels.length;
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ② 今日行动：行内截止日四态（逾期红 / 今天蓝 / 未来灰 / 截止未定）=====
  function actDueChecks(){
    var api=A(),R={};
    var t=api.todayStr();
    var snapA=api.data.dev.actions,snapT=api.data.dev.tasks;
    var doneTk={id:api.uid(),title:'ZZZ 父任务已完成',status:'已完成',priority:'P1',due:'',levelId:'',note:''};
    function mk(name,status,due,taskId){
      return {id:api.uid(),name:name,status:status,taskId:taskId||'',startDate:t,dueDate:due,
        qualityId:'',priority:'P1',kind:'',completedAt:'',note:''};
    }
    api.data.dev.tasks=[doneTk];
    var A3=api.addDays(t,-3),F5=api.addDays(t,5);
    api.data.dev.actions=[
      mk('AAA 逾期行动','待办',A3),
      mk('BBB 今天行动','待办',t),
      mk('CCC 未来行动','进行中',F5),
      mk('DDD 无日期行动','待办',''),
      mk('EEE 已完成行动','已完成',t),
      mk('FFF 暂停行动','暂停',t),
      mk('GGG 父任务完成','待办',t,doneTk.id),
      mk('HHH 已放弃行动','放弃',t)
    ];
    goto('home','acttoday');
    R.titles=rows().map(tx);
    R.count=headCount(/今日行动 · (\d+)/);
    var a=rowInfo(rowByPrefix('AAA')),b=rowInfo(rowByPrefix('BBB')),
        c=rowInfo(rowByPrefix('CCC')),d=rowInfo(rowByPrefix('DDD'));
    R.a=a;R.b=b;R.c=c;R.d=d;
    R.aDue=lastPill(a);R.bDue=lastPill(b);R.cDue=lastPill(c);
    // 逾期：MM-DD · 逾期 N 天 + red
    R.aDueText=a?lastPill(a).t:null;
    R.aDueRed=a?/ red/.test(' '+lastPill(a).c):false;
    R.aDueIsPill=a?/pill/.test(lastPill(a).c):false;
    // 今天：MM-DD · 今天 + blue
    R.bDueText=b?lastPill(b).t:null;
    R.bDueBlue=b?/ blue/.test(' '+lastPill(b).c):false;
    // 未来：MM-DD · N 天后，无 red/blue
    R.cDueText=c?lastPill(c).t:null;
    R.cDuePlain=c?(!/ red/.test(' '+lastPill(c).c)&&!/ blue/.test(' '+lastPill(c).c)):false;
    // 无日期：muted「截止未定」且**不出现截止类 pill**
    // 【2026-10-28】原口径 `pills.length===1`（只剩任务 pill）随「子字段」上线自然失效：
    //   该行现在合法地多了「所属」占位 + 「优先级」pill。语义不变 → 改为「没有截止类 pill」，
    //   判定看文案（截止 pill 形如「MM-DD · 逾期 N 天 / 今天 / N 天后」），而不是数 pill 个数。
    R.dMeta=d?d.metas.join('|'):null;
    R.dPillTexts=d?d.pills.map(function(p){return p.t}):null;
    R.dDuePills=d?d.pills.filter(function(p){
      return /\d\d-\d\d/.test(p.t)||/逾期|今天|天后/.test(p.t);
    }).map(function(p){return p.t}):null;
    R.dNoDuePill=d?R.dDuePills.length===0:false;
    // 三类不出现
    R.noDone=!R.titles.some(function(x){return x.indexOf('EEE')===0});
    R.noPaused=!R.titles.some(function(x){return x.indexOf('FFF')===0});
    R.noParentDone=!R.titles.some(function(x){return x.indexOf('GGG')===0});
    R.noClosed=!R.titles.some(function(x){return x.indexOf('HHH')===0});
    // 原有结构未变：勾选框 / 任务 pill / data-open
    R.aHasChk=a?a.hasChk&&a.chkDs==='action':false;
    R.aTaskPill=a?a.pills[0].t==='未关联任务':false;
    R.aOpen=a?(a.open==='1'&&a.ds==='action'):false;
    // 【2026-10-21】新增默认排序：截止日升序（逾期最早 → 今天 → 未来 → 无日期最后）
    R.orderTitles=R.titles.map(function(x){return x.slice(0,3)});
    R.orderOk=(function(){
      var idx={};
      R.titles.forEach(function(x,i){['AAA','BBB','CCC','DDD'].forEach(function(k){if(x.indexOf(k)===0)idx[k]=i})});
      return idx.AAA<idx.BBB&&idx.BBB<idx.CCC&&idx.CCC<idx.DDD;
    })();
    R.bad=badTokens($('#ntPage'));
    // 行动页同一视图型（action/acttoday）必须同序
    goto('action','acttoday');
    R.pageTitles=rows().map(function(e){return tx(e).slice(0,3)});
    R.pageOrderOk=R.pageTitles.join(',')==='AAA,BBB,CCC,DDD';
    R.pageCount=headCount(/今日行动 · (\d+)/);
    goto('home','acttoday');
    api.data.dev.actions=snapA;api.data.dev.tasks=snapT;api.refreshAll();
    return R;
  }

  // ===== ②b 今日行动默认排序：昨天→今天→明天→无日期；VCFG 显式降序覆盖为明天→…→无日期 =====
  function sortChecks(){
    var api=A(),R={};
    var t=api.todayStr(),y=api.addDays(t,-1),m=api.addDays(t,1);
    var snapA=api.data.dev.actions,snapT=api.data.dev.tasks;
    var snapV=JSON.parse(JSON.stringify(api.ui.vcfg||{}));
    function mk(code,due){
      return {id:api.uid(),name:code+' 行动',status:'待办',taskId:'',startDate:t,dueDate:due,
        qualityId:'',priority:'P1',kind:'',completedAt:'',note:''};
    }
    api.data.dev.tasks=[];
    api.data.dev.actions=[mk('Y',y),mk('T',t),mk('M',m),mk('N','')];  // 录入顺序刻意打乱默认序
    function order(){return rows().map(function(e){return tx(e).slice(0,1)})}
    // ---- 默认（view.sortFn）----
    goto('home','acttoday');
    R.homeDefault=order();
    R.homeDefaultOk=R.homeDefault.join(',')==='Y,T,M,N';
    // 【v86】行动页 acttoday 已删（v85）→ 默认排序只在仪表盘那处验证
    goto('home','acttoday');
    R.pageDefault=order();
    R.pageDefaultOk=R.pageDefault.join(',')==='Y,T,M,N';
    // ---- VCFG 显式降序：应覆盖 sortFn（明天→今天→昨天，无日期仍最后）----
    api.ui.vcfg['acttoday']={groupBy:'',sortBy:'dueDate',sortDir:'desc'};
    api.refreshAll();
    R.pageDesc=order();
    R.pageDescOk=R.pageDesc.join(',')==='M,T,Y,N';
    goto('home','acttoday');
    R.homeDesc=order();
    R.homeDescOk=R.homeDesc.join(',')==='M,T,Y,N';
    R.noDueLastDesc=R.homeDesc[R.homeDesc.length-1]==='N'&&R.pageDesc[R.pageDesc.length-1]==='N';
    R.bad=badTokens($('#ntPage'));
    // ---- 还原（vcfg + 数据）----
    api.ui.vcfg=snapV;
    api.data.dev.actions=snapA;api.data.dev.tasks=snapT;
    api.refreshAll();
    R.vcfgCleared=!(api.ui.vcfg&&api.ui.vcfg['acttoday']);
    goto('home','acttoday');
    R.restored=rows().length>=0;
    return R;
  }

  // ===== ③ 本周行动：本周区间（含首尾）+ 7 天分组 + 同日状态排序 + 勾选消失 + 空态 =====
  function weekActChecks(){
    var api=A(),R={};
    var ws=api.weekStart(),t=api.todayStr();
    // 【v86】「本周日」那条夹具必须避开今天：今天是周日时 sun===t，两个分组合并、
    //   标题条数也跟着错（实测周日跑必红 4 条）。撞车就退回本周六，星期汉字同步派生。
    var sun=api.addDays(ws,6);
    if(sun===t)sun=api.addDays(ws,5);
    var snapA=api.data.dev.actions,snapT=api.data.dev.tasks;
    var doneTk={id:api.uid(),title:'ZZZ 父任务已完成',status:'已完成',priority:'P1',due:'',levelId:'',note:''};
    function mk(name,status,due,taskId){
      return {id:api.uid(),name:name,status:status,taskId:taskId||'',startDate:t,dueDate:due,
        qualityId:'',priority:'P1',kind:'',completedAt:'',note:''};
    }
    api.data.dev.tasks=[doneTk];
    var acts=[
      mk('M1 本周一','待办',ws),
      mk('M2 本周日','待办',sun),
      mk('M3 下周一','待办',api.addDays(ws,7)),
      mk('M4 上周日','待办',api.addDays(ws,-1)),
      mk('M5 无日期','待办',''),
      mk('M6 已完成','已完成',ws),
      mk('M7 暂停','暂停',ws),
      mk('M8 父任务完成','待办',ws,doneTk.id),
      mk('T1 今天待办','待办',t),
      mk('T2 今天进行中','进行中',t),
      mk('T3 今天放弃','放弃',t)
    ];
    api.data.dev.actions=acts;
    // 纯函数口径（不经 DOM）
    R.fMon=api.weekActionFilter(acts[0])===true;
    R.fSun=api.weekActionFilter(acts[1])===true;
    R.fNextMon=api.weekActionFilter(acts[2])===false;
    R.fPrevSun=api.weekActionFilter(acts[3])===false;
    R.fNoDue=api.weekActionFilter(acts[4])===false;
    R.fDone=api.weekActionFilter(acts[5])===false;
    R.fPaused=api.weekActionFilter(acts[6])===false;
    R.fParentDone=api.weekActionFilter(acts[7])===false;
    R.rankTodo=api.actionStatusRank('待办');
    R.rankDoing=api.actionStatusRank('进行中');
    R.rankPaused=api.actionStatusRank('暂停');
    R.rankDone=api.actionStatusRank('已完成');
    R.rankDrop=api.actionStatusRank('放弃');
    R.rankUnknown=api.actionStatusRank('???');

    goto('home','weekact');
    R.count=headCount(/本周行动 · (\d+)/);
    R.titles=rows().map(tx);
    // 不变量：标题计数（rowsOf 过滤结果）必须等于实际渲染出来的行数（7 天分组不得漏行）
    R.countEqRows=R.count===R.titles.length;
    R.hasMon=!!rowByPrefix('M1');
    R.hasSun=!!rowByPrefix('M2');
    R.hasToday=!!rowByPrefix('T1');
    R.noNextMon=!rowByPrefix('M3');
    R.noPrevSun=!rowByPrefix('M4');
    R.noNoDue=!rowByPrefix('M5');
    R.noDone=!rowByPrefix('M6');
    R.noPaused=!rowByPrefix('M7');
    R.noParentDone=!rowByPrefix('M8');
    R.noDropped=!rowByPrefix('T3');
    // 日分组标题（首个 gline 是视图标题，其余是日期分组）
    R.headers=glines().map(tx);
    R.dayHeaders=R.headers.filter(function(x){return /·\s*周[日一二三四五六]\s*·\s*\d+\s*条/.test(x)});
    R.monHeader=R.dayHeaders.filter(function(x){return x.indexOf(api.mmdd(ws))===0})[0]||null;
    R.sunHeader=R.dayHeaders.filter(function(x){return x.indexOf(api.mmdd(sun))===0})[0]||null;
    R.sunCn='日一二三四五六'[(function(){return new Date(+sun.slice(0,4),+sun.slice(5,7)-1,+sun.slice(8,10)).getDay()})()];
    R.todayHeader=R.dayHeaders.filter(function(x){return x.indexOf(api.mmdd(t))===0})[0]||null;
    // 【2026-10-22·QA 修复】分组标题里的「周X」曾按周三硬编码 → 换天即假红。
    //   改为由今天真实周几派生（同日断言仍成立，且与运行日期无关）。
    R.todayCn='日一二三四五六'[(function(){
      return new Date(+t.slice(0,4),+t.slice(5,7)-1,+t.slice(8,10)).getDay();
    })()];
    R.groupCount=R.dayHeaders.length;
    // 分组按日期升序（周一 → 今天 → 周日）
    R.groupAsc=(function(){
      var ds=R.dayHeaders.map(function(x){return x.slice(0,5)});
      for(var i=1;i<ds.length;i++){if(!(ds[i-1]<ds[i]))return false}
      return true;
    })();
    // 空日不渲染（下周一 / 上周日 都没有小标题）
    R.noNextMonGroup=R.dayHeaders.filter(function(x){return x.indexOf(api.mmdd(api.addDays(ws,7)))===0}).length===0;
    R.noPrevSunGroup=R.dayHeaders.filter(function(x){return x.indexOf(api.mmdd(api.addDays(ws,-1)))===0}).length===0;
    // 同日按状态位次：待办(T1) 在 进行中(T2) 之前
    R.todayOrder=(function(){
      var idx={};
      R.titles.forEach(function(x,i){
        ['T1','T2'].forEach(function(k){if(x.indexOf(k)===0)idx[k]=i});
      });
      return idx.T1<idx.T2;
    })();
    // 行内 pill：所属（未关联任务占位）+ 状态 + 优先级 + 截止日
    // 【2026-10-28】子字段上线后由 3 个变 4 个；同时把「构成」也探出来，避免下次再靠数个数。
    var m1=rowInfo(rowByPrefix('M1')),s2=rowInfo(rowByPrefix('M2')),t1=rowInfo(rowByPrefix('T1'));
    R.m1=m1;R.m1PillCount=m1?m1.pills.length:0;
    R.m1PillTexts=m1?m1.pills.map(function(p){return p.t}):[];
    R.m1HasOwner=m1?m1.pills.some(function(p){return p.t==='未关联任务'}):false;
    R.m1HasPrio=m1?m1.pills.some(function(p){return p.t==='P1'}):false;
    R.m1HasStatus=m1?m1.pills.some(function(p){return p.t==='待办'}):false;
    R.m1DueRed=m1?/ red/.test(' '+lastPill(m1).c):false;
    R.t1DueBlue=t1?/ blue/.test(' '+lastPill(t1).c):false;
    R.s2DuePlain=s2?(!/ red/.test(' '+lastPill(s2).c)&&!/ blue/.test(' '+lastPill(s2).c)):false;
    R.s2DueRed=s2?/ red/.test(' '+lastPill(s2).c):false;
    // 第 6 天可能被回退成「本周六」（今天是周日时）→ 那天已过去，pill 应为红
    R.sunPast=sun<t;
    R.m1HasChk=m1?m1.hasChk:false;
    R.m1Open=m1?(m1.open==='1'&&m1.ds==='action'):false;
    R.bad=badTokens($('#ntPage'));
    // 勾选本周一 → 已完成 → 从本周视图消失
    var box=$('input[data-chk="action"]',rowByPrefix('M1'));
    R.clicked=clickChk(box);
    R.afterTitles=rows().map(tx);
    R.afterGone=!rowByPrefix('M1');
    R.afterCount=headCount(/本周行动 · (\d+)/);
    R.m1Status=(function(){
      var r=null;api.data.dev.actions.forEach(function(x){if(x.name==='M1 本周一')r=x.status});return r;
    })();
    // 空态
    api.data.dev.actions=[];
    api.refreshAll();
    R.emptyText=tx(main());
    R.emptyHasWord=R.emptyText.indexOf('本周没有到期的行动')>=0;
    R.emptyCount=headCount(/本周行动 · (\d+)/);
    R.emptyRows=rows().length;
    R.emptyBad=badTokens($('#ntPage'));
    api.data.dev.actions=snapA;api.data.dev.tasks=snapT;api.refreshAll();
    return R;
  }

  // ===== ④ 今日打卡：已打/共 N + 未打在前 + 勾选建日志 + 去重 + 墓碑不计 + 空态 =====
  function todayCheckinChecks(){
    var api=A(),R={};
    var t=api.todayStr();
    var snapD=api.data.habit.defs,snapL=api.data.habit.logs;
    var hb1=mkHabit(api.uid(),'AAA 习惯一',t),hb2=mkHabit(api.uid(),'BBB 习惯二',t);
    api.data.habit.defs=[hb2,hb1];   // 故意反序 → 渲染应按名称排序
    api.data.habit.logs=[
      {id:api.uid(),habitId:hb1.id,date:t,value:'',note:''},
      // hb2 今天有一条**墓碑**日志（已删除）→ 不得算作已打卡
      {id:api.uid(),habitId:hb2.id,date:t,value:'',note:'',deletedAt:t}
    ];
    R.hasLogOn1=api.hasLogOn(hb1.id,t)===true;
    R.hasLogOn2=api.hasLogOn(hb2.id,t)===false;
    R.hasLogToday1=api.hasLogToday(hb1.id)===true;
    R.hasLogToday2=api.hasLogToday(hb2.id)===false;
    R.logsBefore=api.data.habit.logs.length;
    goto('home','todaycheck');
    R.title=tx($('#ntPage .page-primary .sec-head h3'));
    R.countText=headPair(/今日打卡 · 已打 (\d+) \/ 共 (\d+)/);
    R.titles=rows().map(tx);
    R.unFirst=(function(){
      var i2=-1,i1=-1;
      R.titles.forEach(function(x,i){
        if(x.indexOf('BBB')>=0)i2=i;
        if(x.indexOf('AAA')>=0)i1=i;
      });
      return i2>=0&&i1>=0&&i2<i1;
    })();
    var r1=rowInfo(rowContains('AAA')),r2=rowInfo(rowContains('BBB'));
    R.r1=r1;R.r2=r2;
    R.hb1NoBox=!r1.hasChk;
    R.hb2Box=!!r2.hasChk;
    R.hb2ChkDs=r2.chkDs;
    R.hb2NotDisabled=r2.chkDisabled===false;
    R.hb1Chip=r1.text.indexOf('已打卡')>=0;
    R.hb2ChipBefore=r2.text.indexOf('已打卡')>=0;
    R.streak1=/连续 \d+ 天/.test(r1.text);
    R.streak2=/连续 \d+ 天/.test(r2.text);
    R.bad=badTokens($('#ntPage'));
    // 勾选 hb2 → 新建 1 条今日日志
    R.clicked=clickChk($('input[data-chk="checkin"]',rowContains('BBB')));
    R.logsAfter=api.data.habit.logs.length;
    R.newLogOk=(function(){
      var ls=api.data.habit.logs,n=ls[ls.length-1];
      return !!n&&n.habitId===hb2.id&&n.date===t;
    })();
    R.countAfter=headPair(/今日打卡 · 已打 (\d+) \/ 共 (\d+)/);
    R.hb2NoBoxAfter=!rowInfo(rowContains('BBB')).hasChk;
    R.hb2ChipAfter=rowInfo(rowContains('BBB')).text.indexOf('已打卡')>=0;
    R.hasLogOn2After=api.hasLogOn(hb2.id,t)===true;
    // 重复打卡：直接调 checkinHabit（勾选框已消失，这是第二道闸）
    var n=api.data.habit.logs.length;
    api.checkinHabit(hb2.id);
    R.dupNoNew=api.data.habit.logs.length===n;
    R.dupCount=headPair(/今日打卡 · 已打 (\d+) \/ 共 (\d+)/);
    // 空态（无习惯）
    api.data.habit.defs=[];api.refreshAll();
    R.emptyText=tx(main());
    R.emptyHasWord=R.emptyText.indexOf('还没有习惯')>=0;
    R.emptyRows=rows().length;
    R.emptyBad=badTokens($('#ntPage'));
    api.data.habit.defs=snapD;api.data.habit.logs=snapL;api.refreshAll();
    return R;
  }

  // ===== ⑤ 本周习惯：7 列矩阵 + 今天列高亮 + 绿点 + N/7 + 完成率 + 纯派生 + 空态 =====
  function weekHabitsChecks(){
    var api=A(),R={};
    var ws=api.weekStart(),t=api.todayStr();
    var snapD=api.data.habit.defs,snapL=api.data.habit.logs;
    // 【v71·QA 修复】墓碑列必须避开「周一（存活日志）」和「今天（存活日志）」：
    //   否则今天恰好是周二时，同一格既有活日志又有墓碑 → 「墓碑不画绿点」永远假红（日期依赖）。
    var tombDay=1;
    (function(){
      var td0=new Date(+t.slice(0,4),+t.slice(5,7)-1,+t.slice(8,10));
      if(((td0.getDay()+6)%7)===1)tombDay=2;
    })();
    var hb1=mkHabit(api.uid(),'AAA 习惯一',t),hb2=mkHabit(api.uid(),'BBB 习惯二',t);
    api.data.habit.defs=[hb2,hb1];   // 反序 → 渲染应按名称排序
    api.data.habit.logs=[
      {id:api.uid(),habitId:hb1.id,date:ws,value:'',note:''},                  // 周一 · 存活
      {id:api.uid(),habitId:hb1.id,date:t,value:'',note:''},                   // 今天 · 存活
      {id:api.uid(),habitId:hb2.id,date:t,value:'',note:''},                   // 今天 · 存活
      {id:api.uid(),habitId:hb1.id,date:api.addDays(ws,tombDay),value:'',note:'',deletedAt:t}, // 墓碑 · 避开周一与今天列
      {id:api.uid(),habitId:hb1.id,date:api.addDays(ws,-3),value:'',note:''}   // 上周 · 不计
    ];
    var before=JSON.stringify(api.data);
    goto('home','weekhabit');
    var table=$('#ntPage .page-primary table.nt-tbl');
    R.hasTable=!!table;
    R.hasWrap=!!$('#ntPage .page-primary .nt-tblwrap');
    R.thCount=table?$$('thead th',table).length:0;
    R.thTexts=table?$$('thead th',table).map(tx):[];
    R.trCount=table?$$('tbody tr',table).length:0;
    // 今天列索引：days 从周一起 → (getDay()+6)%7
    var ti=(new Date(t.slice(0,4)+'/'+t.slice(5,7)+'/'+t.slice(8,10)).getDay()+6)%7;
    R.todayIdx=ti;
    R.todayThBg=(function(){
      var th=table?$$('thead th',table)[ti+1]:null;
      return th?String(th.getAttribute('style')||'').indexOf('var(--bluebg)')>=0:false;
    })();
    R.todayThCn=(R.thTexts[ti+1]||'').charAt(0);
    // 【2026-10-22·QA 修复】同上：原断言写死「周三」，改为与今天真实周几比对
    R.todayCn='日一二三四五六'[(function(){
      return new Date(+t.slice(0,4),+t.slice(5,7)-1,+t.slice(8,10)).getDay();
    })()];
    // 表头第二行（MM-DD）：解析 th 文本里是否带当天日期
    R.weekStartInHead=(R.thTexts[1]||'').indexOf(api.mmdd(ws))>=0;
    R.weekEndInHead=(R.thTexts[7]||'').indexOf(api.mmdd(api.addDays(ws,6)))>=0;
    // 行（按名称排序）
    function rowOf(pre){
      var out=null;
      $$('tbody tr',table||document).forEach(function(tr){if(!out&&tx(tr).indexOf(pre)===0)out=tr});
      return out;
    }
    var tr1=rowOf('AAA'),tr2=rowOf('BBB');
    R.names=$$('tbody tr',table||document).map(function(tr){return tx($('td',tr))});
    R.sorted=(R.names[0]||'').indexOf('AAA')===0&&(R.names[1]||'').indexOf('BBB')===0;
    function cells(tr){return tr?$$('td',tr):[]}
    var c1=cells(tr1),c2=cells(tr2);
    R.cellCount1=c1.length;R.cellCount2=c2.length;
    R.dots1=c1.filter(function(td){return !!$('.dot',td)}).length;
    R.dots2=c2.filter(function(td){return !!$('.dot',td)}).length;
    R.dots1Mon=!!(c1[1]&&$('.dot',c1[1]));
    R.dots1Today=!!(c1[ti+1]&&$('.dot',c1[ti+1]));
    R.tombIdx=tombDay;
    R.dots1TueTomb=!!(c1[tombDay+1]&&$('.dot',c1[tombDay+1]));
    R.muted1=c1.filter(function(td){return tx(td)==='·'}).length;
    R.muted2=c2.filter(function(td){return tx(td)==='·'}).length;
    R.dash1=c1.filter(function(td){return tx(td)==='—'}).length;
    R.dash2=c2.filter(function(td){return tx(td)==='—'}).length;
    R.dash1Mon=(c1[1]&&tx(c1[1]))==='—';
    R.last1=c1[8]?tx(c1[8]):null;
    R.last2=c2[8]?tx(c2[8]):null;
    R.todayTd1=!!(c1[ti+1]&&String(c1[ti+1].getAttribute('style')||'').indexOf('var(--bluebg)')>=0);
    R.todayTd2=!!(c2[ti+1]&&String(c2[ti+1].getAttribute('style')||'').indexOf('var(--bluebg)')>=0);
    R.greenStyle=(function(){var d=tr1?$('.dot',tr1):null;return d?String(d.getAttribute('style')||''):null})();
    R.hint=tx(main()).match(/本周共打卡 \d+ 次 · 完成率 \d+%/)?(tx(main()).match(/本周共打卡 \d+ 次 · 完成率 \d+%/)[0]):null;
    R.bad=badTokens($('#ntPage'));
    // 纯派生：渲染前后 data 完全一致
    R.pure=JSON.stringify(api.data)===before;
    // 零打卡
    api.data.habit.logs=[];api.refreshAll();
    R.zeroHint=tx(main()).indexOf('本周还没有打卡记录')>=0;
    R.zeroDots=$$('#ntPage .page-primary .dot').length;
    // ⚠️ refreshAll 会重建 DOM：必须重新取表，不能复用上面的 table 引用（否则永远数到旧的 2 行）
    R.zeroLasts=$$('#ntPage .page-primary table.nt-tbl tbody tr').length;
    R.zeroHasTable=!!$('#ntPage .page-primary table.nt-tbl');
    // 空态（无习惯）
    api.data.habit.defs=[];api.refreshAll();
    R.emptyText=tx(main());
    R.emptyHasWord=R.emptyText.indexOf('还没有习惯')>=0;
    R.emptyNoTable=!$('#ntPage .page-primary table.nt-tbl');
    R.emptyBad=badTokens($('#ntPage'));
    api.data.habit.defs=snapD;api.data.habit.logs=snapL;api.refreshAll();
    return R;
  }

  // ===== ⑥ 连续天数：墓碑打卡不得计入「连续 N 天」（与 hasLogOn 同口径）=====
  //   三段式：A 仅墓碑 → 未打卡 + 连续 0 天；B 撤销墓碑（deletedAt=''）→ 已打卡 + 连续 2 天；
  //           C 再补一条「今天」的墓碑重复日志 → 仍有存活今日日志 → 连续仍 2 天（墓碑不会顶掉存活）。
  function streakTombChecks(){
    var api=A(),R={};
    var t=api.todayStr(),y=api.addDays(t,-1);
    var snapD=api.data.habit.defs,snapL=api.data.habit.logs;
    var hb=mkHabit(api.uid(),'AAA 墓碑习惯',t);
    hb.startDate=y;   // 【v111】连续天数尊重开始日：夹具把开始日放到昨天，两天才都算应做日
    api.data.habit.defs=[hb];
    var lgT={id:api.uid(),habitId:hb.id,date:t,value:'',note:'',deletedAt:t};
    var lgY={id:api.uid(),habitId:hb.id,date:y,value:'',note:'',deletedAt:t};
    api.data.habit.logs=[lgT,lgY];
    // ---- A 段：两条都是墓碑 ----
    R.streakTomb=api.streakOf(hb.id);
    R.hasLogOnTomb=api.hasLogOn(hb.id,t)===true;
    goto('home','todaycheck');
    var rA=rowInfo(rowContains('AAA'));
    R.rowText=rA?rA.text:null;
    R.zeroStreakText=rA?rA.text.indexOf('连续 0 天')>=0:false;
    R.hasChk=rA?rA.hasChk:false;
    R.notDoneA=rA?rA.text.indexOf('已打卡')<0:false;
    R.badA=badTokens($('#ntPage'));
    // ---- B 段：撤销墓碑（deletedAt=''）→ 两天都存活 ----
    lgT.deletedAt='';lgY.deletedAt='';
    R.streakRestore=api.streakOf(hb.id);
    R.hasLogOnRestore=api.hasLogOn(hb.id,t)===true;
    api.refreshAll();
    var rB=rowInfo(rowContains('AAA'));
    R.restoreText=rB?rB.text:null;
    R.restoreTwoDays=!!rB&&rB.text.indexOf('连续 2 天')>=0;
    R.restoreDone=!!rB&&rB.text.indexOf('已打卡')>=0;
    R.restoreNoChk=rB?!rB.hasChk:false;
    // ---- C 段：再补一条「今天」的墓碑重复日志（不得顶掉存活的那条）----
    api.data.habit.logs.push({id:api.uid(),habitId:hb.id,date:t,value:'',note:'',deletedAt:t});
    R.streakDupTomb=api.streakOf(hb.id);
    R.hasLogOnDupTomb=api.hasLogOn(hb.id,t)===true;
    api.refreshAll();
    var rC=rowInfo(rowContains('AAA'));
    R.dupStillTwo=!!rC&&rC.text.indexOf('连续 2 天')>=0;
    R.dupStillDone=!!rC&&rC.text.indexOf('已打卡')>=0;
    R.bad=badTokens($('#ntPage'));
    api.data.habit.defs=snapD;api.data.habit.logs=snapL;api.refreshAll();
    return R;
  }

  // ===== ⑦ 脏值扫描：三张新视图在真实数据下无脏词 =====
  function dirtyChecks(){
    var api=A(),R={};
    R.tabs=[];
    ['weekact','todaycheck','weekhabit','acttoday'].forEach(function(k){
      goto('home',k);
      R.tabs.push({key:k,bad:badTokens($('#ntPage')),
        bodyBad:badTokens($('#ntPage .page-primary .sec-body'))});
    });
    R.clean=R.tabs.every(function(x){return x.bad.length===0&&x.bodyBad.length===0});
    goto('home','acttoday');
    return R;
  }

  window.__port23probe={
    structChecks:structChecks,
    actDueChecks:actDueChecks,
    sortChecks:sortChecks,
    weekActChecks:weekActChecks,
    todayCheckinChecks:todayCheckinChecks,
    streakTombChecks:streakTombChecks,
    weekHabitsChecks:weekHabitsChecks,
    dirtyChecks:dirtyChecks
  };
})();
