// ============================================================================
var GRAN_OPTS=[{v:'day',label:'日'},{v:'month',label:'月'},{v:'year',label:'年'}];
function granKeyOf(gran,s){
  var d=String(s||'');
  if(d.length<10)return '';
  if(gran==='week')return weekKey(d);
  if(gran==='month')return d.slice(0,7);
  if(gran==='year')return d.slice(0,4);
  return d.slice(0,10);
}
function addMonthsKey(k,n){
  var y=Number(String(k).slice(0,4)),m=Number(String(k).slice(5,7));
  var t=new Date(y,m-1+n,1);
  return t.getFullYear()+'-'+('0'+(t.getMonth()+1)).slice(-2);
}
// 桶列表：升序、含空桶（空桶要占位，否则"这周没做"会被悄悄跳过、趋势变成假连续）
function reportBuckets(gran){
  var td=todayStr(),out=[],i,k,d;
  if(gran==='day'){
    for(i=29;i>=0;i--){k=addDays(td,-i);out.push({key:k,label:k.slice(5),end:k})}
  }else if(gran==='week'){
    var ws0=weekStartOf(td);
    for(i=11;i>=0;i--){d=addDays(ws0,-7*i);k=weekKey(d);out.push({key:k,label:'W'+k.slice(6),end:addDays(d,6)})}
  }else if(gran==='month'){
    var mk=td.slice(0,7);
    for(i=11;i>=0;i--){k=addMonthsKey(mk,-i);var yy=Number(k.slice(0,4)),mm=Number(k.slice(5,7)),last=new Date(yy,mm,0).getDate();out.push({key:k,label:Number(k.slice(5,7))+'月',end:k+'-'+pad(last)})}
  }else{
    var y=Number(td.slice(0,4));
    for(i=4;i>=0;i--){k=String(y-i);out.push({key:k,label:k,end:k+'-12-31'})}
  }
  return out;
}
function focusSeries(gran){
  var bs=reportBuckets(gran),idx={},vals=[],i;
  for(i=0;i<bs.length;i++){idx[bs[i].key]=i;vals.push(0)}
  focusLogsLive().forEach(function(r){var k=granKeyOf(gran,r.date);if(k&&k in idx)vals[idx[k]]+=fMinutes(r)});
  return {buckets:bs,series:{key:'focus',name:'专注时长',unit:'分钟',color:'var(--blue)',values:vals}};
}
// 【v121】复盘趋势：打卡 / 习惯 / 行动 / 任务 / 关卡；每域 done[] + active[]（桶末活跃）。
function reportSeries(gran){
  var bs=reportBuckets(gran),idx={},i;
  for(i=0;i<bs.length;i++)idx[bs[i].key]=i;
  function zeros(){var a=[];for(var q=0;q<bs.length;q++)a.push(0);return a}
  var done={log:zeros(),habit:zeros(),action:zeros(),task:zeros(),level:zeros()};
  var active={habit:zeros(),action:zeros(),task:zeros(),level:zeros()};
  var habitSeen=[];for(i=0;i<bs.length;i++)habitSeen.push({});
  function put(k,dateStr){var b=granKeyOf(gran,dateStr);if(b&&b in idx)done[k][idx[b]]++}
  data.habit.logs.forEach(function(l){
    if(isGone(l)||!l.date)return;
    put('log',l.date);
    var b=granKeyOf(gran,l.date);
    if(b&&b in idx&&l.habitId&&!habitSeen[idx[b]][l.habitId]){habitSeen[idx[b]][l.habitId]=1;done.habit[idx[b]]++}
  });
  data.dev.tasks.forEach(function(t){
    if(isGone(t))return;
    if(t.status==='已完成'&&t.completedAt)put('task',t.completedAt);
    var c=createdDateOf(t);if(!c)return;
    bs.forEach(function(b,bi){
      if(c>b.end)return;
      if(t.completedAt&&t.completedAt<=b.end)return;
      active.task[bi]++;
    });
  });
  data.dev.actions.forEach(function(a){
    if(isGone(a))return;
    if(a.status==='已完成'&&a.completedAt)put('action',a.completedAt);
    var c=createdDateOf(a);if(!c)return;
    bs.forEach(function(b,bi){
      if(c>b.end)return;
      if(a.completedAt&&a.completedAt<=b.end)return;
      if(a.abandonedAt&&a.abandonedAt<=b.end)return;
      active.action[bi]++;
    });
  });
  data.level.items.forEach(function(l){
    if(isGone(l))return;
    if(l.status==='done'&&l.achievedAt)put('level',l.achievedAt);
    var c=createdDateOf(l);if(!c)return;
    bs.forEach(function(b,bi){
      if(c>b.end)return;
      if(l.achievedAt&&l.achievedAt<=b.end)return;
      active.level[bi]++;
    });
  });
  data.habit.defs.forEach(function(h){
    if(isGone(h)||h.status==='已完成')return;
    var c=createdDateOf(h);if(!c)return;
    bs.forEach(function(b,bi){if(c<=b.end)active.habit[bi]++});
  });
  return {buckets:bs,series:[
    {key:'log',name:'打卡',unit:'次',color:'var(--amber)',done:done.log,active:null},
    {key:'habit',name:'习惯',unit:'个',color:'var(--blue)',done:done.habit,active:active.habit},
    {key:'action',name:'行动',unit:'条',color:'var(--purple)',done:done.action,active:active.action},
    {key:'task',name:'任务',unit:'条',color:'var(--green)',done:done.task,active:active.task},
    {key:'level',name:'关卡',unit:'个',color:'var(--blue)',done:done.level,active:active.level}
  ]};
}
// 双序列柱图：完成（实心）+ 期末活跃（浅色）
function reportDualBarSVG(bs,done,active,color,unit,name){
  var W=720,H=130,pl=44,pr=10,pt=12,pb=24;
  var n=(done.length||1),pw=W-pl-pr,ph=H-pt-pb,top=1,i,v;
  for(i=0;i<done.length;i++){v=Math.max(Number(done[i])||0,Number(active[i])||0);if(v>top)top=v}
  var slot=pw/n,bw=Math.max(2,Math.round(slot*0.30));
  function bars(vals,op,off){
    var x='',j;
    for(j=0;j<vals.length;j++){
      var vv=Number(vals[j])||0,hh=vv?Math.max(2,Math.round(vv/top*ph)):0;
      if(!hh)continue;
      var xx=Math.round(pl+slot*j+(slot-bw*2)/2+off);
      x+='<rect x="'+xx+'" y="'+Math.round(pt+ph-hh)+'" width="'+bw+'" height="'+hh+'" rx="2" fill="'+color+'" fill-opacity="'+op+'"><title>'+esc((bs[j]?bs[j].label:'')+' · '+vv+' '+unit)+'</title></rect>';
    }
    return x;
  }
  var svg='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" role="img" aria-label="'+esc(name)+'">';
  svg+='<line x1="'+pl+'" y1="'+(pt+ph)+'" x2="'+(W-pr)+'" y2="'+(pt+ph)+'" stroke="var(--bd)" stroke-width="1"/>';
  svg+='<text x="'+(pl-8)+'" y="'+(pt+ph+4)+'" text-anchor="end" font-size="11" fill="var(--tx3)">0</text>';
  svg+='<text x="'+(pl-8)+'" y="'+(pt+8)+'" text-anchor="end" font-size="11" fill="var(--tx3)">'+top+'</text>';
  svg+=bars(done,'.85',0)+bars(active,'.28',bw);
  if(bs.length){
    svg+='<text x="'+pl+'" y="'+(H-7)+'" font-size="11" fill="var(--tx3)">'+esc(bs[0].label)+'</text>';
    if(bs.length>2)svg+='<text x="'+(pl+pw/2)+'" y="'+(H-7)+'" text-anchor="middle" font-size="11" fill="var(--tx3)">'+esc(bs[Math.floor(bs.length/2)].label)+'</text>';
    svg+='<text x="'+(W-pr)+'" y="'+(H-7)+'" text-anchor="end" font-size="11" fill="var(--tx3)">'+esc(bs[bs.length-1].label)+'</text>';
  }
  svg+='</svg>';
  return svg;
}
// 单张柱状图：一条基线 + 一条虚线中线，X 只标首/中/末（30 根柱子标不下全部）
function reportBarSVG(bs,vals,color,unit,name){
  var W=720,H=120,pl=44,pr=10,pt=12,pb=22;
  var n=vals.length||1,pw=W-pl-pr,ph=H-pt-pb;
  var top=1,i,v;
  for(i=0;i<vals.length;i++){v=Number(vals[i]);if(isFinite(v)&&v>top)top=v}
  var slot=pw/n,bw=Math.max(3,Math.round(slot*0.62));
  var svg='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" role="img" aria-label="'+esc(name)+'">';
  svg+='<line x1="'+pl+'" y1="'+(pt+ph)+'" x2="'+(W-pr)+'" y2="'+(pt+ph)+'" stroke="var(--bd)" stroke-width="1"/>';
  svg+='<line x1="'+pl+'" y1="'+Math.round(pt+ph/2)+'" x2="'+(W-pr)+'" y2="'+Math.round(pt+ph/2)+'" stroke="var(--bd)" stroke-width="1" stroke-dasharray="3 4"/>';
  svg+='<text x="'+(pl-8)+'" y="'+(pt+ph+4)+'" text-anchor="end" font-size="11" fill="var(--tx3)">0</text>';
  svg+='<text x="'+(pl-8)+'" y="'+(pt+8)+'" text-anchor="end" font-size="11" fill="var(--tx3)">'+top+'</text>';
  for(i=0;i<vals.length;i++){
    v=Number(vals[i]);if(!isFinite(v)||v<0)v=0;
    var hh=v?Math.max(2,Math.round(v/top*ph)):0;
    if(!hh)continue;
    var x=Math.round(pl+slot*i+(slot-bw)/2);
    svg+='<rect x="'+x+'" y="'+Math.round(pt+ph-hh)+'" width="'+bw+'" height="'+hh+'" rx="2" fill="'+color+'" fill-opacity=".8">'
      +'<title>'+esc((bs[i]?bs[i].label:'')+' · '+v+' '+unit)+'</title></rect>';
  }
  if(bs.length){
    svg+='<text x="'+pl+'" y="'+(H-6)+'" font-size="11" fill="var(--tx3)">'+esc(bs[0].label)+'</text>';
    if(bs.length>2)svg+='<text x="'+(pl+pw/2)+'" y="'+(H-6)+'" text-anchor="middle" font-size="11" fill="var(--tx3)">'+esc(bs[Math.floor(bs.length/2)].label)+'</text>';
    svg+='<text x="'+(W-pr)+'" y="'+(H-6)+'" text-anchor="end" font-size="11" fill="var(--tx3)">'+esc(bs[bs.length-1].label)+'</text>';
  }
  svg+='</svg>';
  return svg;
}
function mstatTrendHTML(view){
  var rows=rowsOf(view).filter(function(r){return r&&r.date}).sort(function(a,b){return String(a.date).localeCompare(String(b.date))});
  if(!rows.length)return '<div class="empty" style="padding:14px 2px">还没有内容数据。先在「数据复盘」里记一条。</div>';
  var all=rows,sumViews=0,sumFans=0,sumEng=0;
  all.forEach(function(r){sumViews+=Number(r.views||0);sumFans+=Number(r.fans||0);sumEng+=engage(r)});
  var last=rows.slice(-12),max=1,maxF=1;
  last.forEach(function(r){max=Math.max(max,Number(r.views||0));maxF=Math.max(maxF,Number(r.fans||0))});
  var W=760,H=250,L=46,R=18,T=18,B=34,iw=W-L-R,ih=H-T-B,n=last.length,bw=Math.max(8,Math.min(28,iw/(n*1.8)));
  var bars='',line=[],labels='';
  last.forEach(function(r,i){
    var x=L+(n===1?iw/2:(iw*(i+0.5)/n)),v=Number(r.views||0),hgt=Math.round(ih*v/max);
    bars+='<rect x="'+Math.round(x-bw/2)+'" y="'+(T+ih-hgt)+'" width="'+Math.round(bw)+'" height="'+hgt+'" rx="3" fill="var(--amber,#d9a441)"><title>'+esc(String(r.date))+' · '+v+'</title></rect>';
    var fy=T+ih-Math.round(ih*Number(r.fans||0)/maxF);line.push([x,fy]);
    if(n<=8||i%2===0)labels+='<text x="'+Math.round(x)+'" y="'+(H-12)+'" text-anchor="middle" fill="var(--tx3,#8b8f98)" font-size="10">'+esc(String(r.date).slice(5))+'</text>';
  });
  var poly=line.map(function(p){return Math.round(p[0])+','+Math.round(p[1])}).join(' ');
  var kpi=function(t,v){return '<div style="border:1px solid var(--bd);border-radius:10px;padding:10px 12px;background:var(--surface)"><div class="hint" style="margin:0 0 4px">'+t+'</div><div style="font-size:22px;font-weight:700">'+v+'</div></div>'};
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px">'
    +kpi('内容数',all.length)+kpi('总阅读 / 播放',sumViews)+kpi('总涨粉',sumFans)+kpi('平均互动率',pct1(sumEng/all.length))+'</div>'
    +'<div style="border:1px solid var(--bd);border-radius:10px;padding:10px;background:var(--surface);overflow:auto">'
    +'<div class="hint" style="margin:0 0 6px">近 '+last.length+' 条 · 柱=阅读/播放，线=涨粉</div>'
    +'<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;min-width:560px;display:block" role="img" aria-label="内容数据趋势">'
    +'<line x1="'+L+'" y1="'+(T+ih)+'" x2="'+(W-R)+'" y2="'+(T+ih)+'" stroke="var(--bd)"/>'
    +bars+'<polyline points="'+poly+'" fill="none" stroke="var(--blue,#6aa8ff)" stroke-width="2"/>'
    +labels+'</svg></div>';
}
function reportStatHTML(view){
  var gran=(ui.reportGran==='day'||ui.reportGran==='month'||ui.reportGran==='year')?ui.reportGran:'month';
  var d=reportSeries(gran),bs=d.buckets,i;
  var sumDone=0,sumActive=0;
  d.series.forEach(function(s){s.done.forEach(function(v){sumDone+=v});if(s.active)s.active.forEach(function(v){sumActive+=v})});
  var h='<div class="gline" style="margin-bottom:12px;gap:6px"><span class="gt" style="font-size:13px">粒度</span>';
  GRAN_OPTS.forEach(function(o){h+='<button class="nchip'+(o.v===gran?' on':'')+'" data-act="rgran" data-v="'+o.v+'">'+o.label+'</button>'});
  h+='</div>';
  if(!sumDone&&!sumActive)return h+'<div class="empty" style="padding:14px 2px">这段时间还没有打卡 / 习惯 / 行动 / 任务 / 关卡记录。</div>';
  var gl={day:'近30天',week:'近12周',month:'近12月',year:'近5年'}[gran];
  h+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px">';
  d.series.forEach(function(s){
    var doneSum=0,actSum=0;s.done.forEach(function(v){doneSum+=v});if(s.active)s.active.forEach(function(v){actSum+=v});
    h+='<div style="border:1px solid var(--bd);border-radius:10px;padding:10px 12px;background:var(--surface)">'
      +'<div class="hint" style="margin-bottom:3px">'+gl+'·'+esc(s.name)+'</div>'
      +'<div style="font-size:22px;font-weight:600;line-height:1.2">'+doneSum+' <span style="font-size:11px;color:var(--tx3)">'+esc(s.unit)+'</span></div>'
      +(s.active?'<div class="hint" style="margin-top:2px">期末进行中 '+actSum+'</div>':'<div class="hint" style="margin-top:2px">本期打卡次数</div>')
      +'</div>';
  });
  h+='</div>';
  d.series.forEach(function(s){
    var chart=(s.active!=null)
      ?'<div class="hint" style="display:flex;gap:12px;margin-bottom:6px"><span>完成</span><span style="opacity:.55">期末活跃</span></div>'+reportDualBarSVG(bs,s.done,s.active,s.color,s.unit,s.name)
      :reportBarSVG(bs,s.done,s.color,s.unit,s.name);
    h+='<div style="border:1px solid var(--bd);border-radius:10px;padding:14px;margin-bottom:12px">'
      +'<div class="hint" style="margin-bottom:8px">'+esc(s.name)+'（'+esc(s.unit)+'）</div>'+chart+'</div>';
  });
  return h;
}
function viewBodyHTML(p,v){

  // 【v85】不再有形态分派：v.type 即渲染器，20 余条 if 链按声明类型直达。
  if(v.type==='focus')return focusHTML();
  if(v.type==='focusstat')return focusStatHTML(v);   // 【v78·F1】专注统计
  if(v.type==='reportstat')return reportStatHTML(v); // 【v84】复盘趋势
  if(v.type==='actToday')return actionTodayHTML(v);
  if(v.type==='dueTask')return dueTaskHTML(v);
  // 【2026-10-21】仪表盘新增三视图的分发（nearLevel 已删）
  if(v.type==='weekAction')return weekActionsHTML(v);
  if(v.type==='todayCheckin')return todayCheckinHTML();
  if(v.type==='weekHabits')return weekHabitsHTML();
  if(v.type==='mtrend')return mstatTrendHTML(v);
  if(v.type==='custom')return customHTML(v.custom);
  if(v.type==='review')return reviewHTML();
  if(v.type==='orphanSet')return orphanSetHTML(v);
  if(v.type==='progress')return progressHTML();
  // 【v72·需求 A1】两个卡片墙渲染器的取数已改为 rowsOf(view)，这两处必须把 v 传下去 ——
  //   漏传的后果很隐蔽：函数照样渲染（回落无参分支读 data.xxx.items），只是筛选永不生效。
  // 【v115】习惯清单（滴答式）
  if(v.type==='habitList')return habitListHTML(v);
  if(v.type==='board')return boardHTML(v);
  if(v.type==='gallery')return galleryHTML(v);   // 【v85】画廊从「形态」升为声明类型
  // 【v73·记账】四个新视图型。⚠️ 必须插在末条 return tblHTML(v) **之前** ——
  //   漏插的后果不是报错，而是被当成表格渲染（看起来正常、语义全错），不抛错不白屏。
  //   ⚠️ 也不要做成「临时形态」：v85 起视图只有声明类型这一条路径，
  //     上面这类特型界面必须显式声明 type 并在本处分发。
  // 【v94】四个记账渲染器（billflow/accountBal/billstat/books）随模块删除
  return tblHTML(v);
}
// 【B 期·6】正文 = （仪表盘：快速操作条）+ 卡片栅格（主区/侧区；侧区第一张卡固定是「概览」）
// 渲染器输出不变，仅在外层「加壳」：主区包 Section 卡片，侧区放辅助卡片。
// 【第八批·第三回·2026-10-15】原仪表盘底部「各模块摘要」瓷砖墙（summaryGridHTML，15 页入口网格）已删：
//   ① 页面入口在左侧导航里已有一条常驻且带徽标的路径，瓷砖是第二条 → 两处维护、两处易陈旧；
//   ② 它读的是 pageStats 首项，等于把每个模块的第一条指标又抄了一遍，信息不增量；
//   ③ 删页/删视图时它是必然失同步的一处。连带删除 summaryGridHTML 与 .summary-grid/.summary-tile 样式。
// 【第八批·第四回·2026-10-15】原「概览条」横排从主区上方挪到侧区第一张卡（14 页统一），
//   竖排 1×N；命令条 / 快速新增按钮（home 专用）保留在主区上方。
function bodyHTML(p,v){
  var h='';
  if(p.id==='quality')h+=qualityHeadHTML();   // 【v85】属性面板并入页头
  // 【v101】概览从右侧窄栏搬到页面主区上方（横排自动换行）。理由：侧栏 320px 被一张只读聚合卡占满，
  //   正文表格反而被挤窄；而概览只需要一行高度。
  h+=overviewStripHTML(p);
  if(p.id==='report')h+=reviewStaleReminderHTML();
  var main;
  if(p.id==='home'&&v.type==='actToday'&&!rowsOf(v).length){
    // 首页的「今日行动」清空后不再留一张大空卡；文案仍走统一 emptyText（筛选/搜索提示不丢）。
    main='<div class="home-empty-block empty">'+emptyText(v,'今天没有待做的行动，好轻松。')+'</div>';
  }else{
    main=secCard({title:v.label||p.label,desc:viewDesc(p,v),action:mainCardAction(p,v),body:viewBodyHTML(p,v)});
  }
  var out=h+pageGridHTML(main,asideHTML(p,v),p.id==='review'?'wide':'');
  // 【v92】角色素质：视图（列表/看板/画廊）在上面，趋势图在下面
  if(p.id==='quality')out+=qualityTrendHTML();
  return out;
}

// 【v73·记账】新增「生活」分组，只放「记账」一页。
//   ⚠️ 必须追加在**最末**：既有 4 组 / 20 页的位置与相对顺序逐字不动（PRD B-12 判据②）。
//   ⚠️ 本行是单行数组字面量且被 data.js 逐字锚定 → 改这里必须同步改断言。
var GROUPS=['成长','角色','内容','系统','生活'];

function sideBadge(id){
  var t=todayStr();
  if(id==='home'){var n=collectDue().filter(function(i){return i.date<=t}).length;return n||''}
  if(id==='level')return liveRows(data.level.items).filter(function(l){return l.status==='doing'}).length||'';
  if(id==='task')return liveRows(data.dev.tasks).filter(function(x){return x.status!=='已完成'}).length||'';
  if(id==='action')return openActionCount()||'';
  // 【v77·A】原 checkin 徽标（今日待打卡数）已随页面并入 action；两个数字单位不同，不合并成一个徽标，
  //   待打卡数改在页面概览条里显示（overviewMetrics 的「今日待打卡」）。
  // 【第十批·2026-10-19】「作息」徽标 = 今日适用表里「已到点、关联习惯还没打卡」的时段数
  if(id==='review')return orphanCount()||'';
  if(id==='media')return liveRows(data.media.schedule).filter(function(x){return x.status==='待发布'}).length||'';
  return '';
}
// 【v77·页面合并地基】旧 page id → 新页 的别名表。
//
// 为什么必须有它：两端原生都靠 document.querySelector('.nav-link[data-page=…]') 找入口
//   （Android MainActivity.applyPendingPage、鸿蒙 Index.ets）。页面合并后旧 id 不在侧栏，
//   深链就会**静默失效**——安卓只打一行 Log.w，鸿蒙更糟：打印「deep link -> page」的假成功。
//
// 做法：为新页额外渲染一个**隐藏锚点**承载旧 id。原生照旧 querySelector + click，
//   点击时按 data-alias 落到新页。这样 Kotlin / ArkTS 一行都不用改。
//
// 生效条件：仅当旧 id 已经不是真实页面时才输出（pageOf(old) 为空）。所以可以先加机制、后做合并。
var PAGE_ALIAS={checkin:'habit'};   // 【v108】打卡视图迁入习惯页
// 【v77】仍在、但不进侧栏的页面：需要隐藏锚点，否则深链找不到入口（原生靠 .nav-link[data-page]）。
//   ⚠️ renderSide 里只有 home 被硬编码单列，group:'' 的页面会**完全不渲染**——review 就是这种情况。
var HIDDEN_PAGES={review:1};
function sideItem(p){
  var b=sideBadge(p.id);
  // 【P3-C】导航项是**链接**不是 div：键盘 Tab 能到、回车能开、读屏能念（aria-current 标当前页）。
  //   href 用 '#页id' 只为语义；点击由 onClick 里的 data-page 分支接住并 preventDefault，
  //   所以不会改地址栏、不产生历史记录 —— 原生深链也是靠 .click() 打进来的，行为不变。
  var on=(p.id===ui.page);
  return '<a class="nav-link'+(on?' on':'')+'" href="#'+esc(p.id)+'" data-page="'+p.id+'"'
    +' aria-current="'+(on?'page':'false')+'" title="'+esc(p.label)+'">'
    +ic(p.icon)+'<span>'+esc(p.label)+'</span>'+(b!==''?'<span class="cnt">'+b+'</span>':'')+'</a>';
}
function renderSide(){
  var h='<div class="nav-group">'+sideItem(pageOf('home'))+'</div>';
  GROUPS.forEach(function(g){
    var ps=PAGES.filter(function(p){return p.group===g});
    if(!ps.length)return;
    h+='<div class="nav-group"><span class="nav-label">'+esc(g)+'</span>';
    ps.forEach(function(p){h+=sideItem(p)});
    h+='</div>';
  });
  // 【v77】被合并掉的旧 id：留一个隐藏锚点，供原生深链 querySelector 命中
  Object.keys(PAGE_ALIAS).forEach(function(old){
    if(pageOf(old))return;                 // 旧页仍在 → 不需要别名
    var to=PAGE_ALIAS[old];
    if(!pageOf(to))return;                 // 目标页也不存在 → 不生成死锚点
    h+='<span class="nav-link" data-page="'+old+'" data-alias="'+to+'" style="display:none" aria-hidden="true"></span>';
  });
  // 【v77】不进侧栏但仍存在的页面（如校准区）：也要留锚点，否则深链静默失效
  Object.keys(HIDDEN_PAGES).forEach(function(hid){
    if(!pageOf(hid))return;
    h+='<span class="nav-link" data-page="'+hid+'" style="display:none" aria-hidden="true"></span>';
  });
  $('#ntTree').innerHTML=h;
}
function renderTop(){
  var p=pageOf(ui.page);
  var ti=$('#topTitle');if(ti)ti.textContent=p.label;
  var td=$('#topDate');if(td)td.textContent=topDateStr();
  var icn=$('#topIcon');if(icn)icn.innerHTML=ic(p.icon);
}
function renderPage(){
  var p=pageOf(ui.page),v=curView(),h='';
  // 【v132.2】仪表盘不再渲染通用 page-header：首页自己有日条（日期/问候/今日统计），
  //   两套大标题叠在一起只会互相抢层级。其余页面仍用通用页头。
  if(p.id!=='home'){
    h+='<div class="page-header"><div class="page-heading">';
    if(p.eyebrow)h+='<span class="eyebrow">'+esc(p.eyebrow)+'</span>';
    h+='<h1>'+esc(p.label)+'</h1>';
    if(p.desc)h+='<p>'+esc(p.desc)+'</p>';
    h+='</div></div>';
  }
  if(p.id==='home'){
    // 首页只做执行台；完整列表回行动/任务/习惯各自模块，不再在首页重复一套页签与筛选。
    h+=homeDeskHTML();
  }else{
    h+=vtabsHTML(p)+toolbarHTML(p,v)+bodyHTML(p,v);
  }
  var el=$('#ntPage');
  el.innerHTML=h;
  if(el.classList){
    if(p.id==='home')el.classList.add('home-live');
    else el.classList.remove('home-live');
  }
}
function pickIcon(f){
  if(f.calc)return 'chart';
  if(f.key==='platformId')return 'db';
  if(f.type==='date')return 'clock';
  // 【第十批】time 字段（时段的开始/结束）同样用时钟图标
  if(f.type==='time')return 'clock';
  if(f.type==='number')return 'chart';
  // 【v73·记账】金额（整数分）与数值同类：都用柱状图标，不新造图标名
  if(f.type==='money')return 'chart';
  if(f.type==='select')return 'check';
  return 'tag';
}
function panelInput(ds,f,v,rec){
  var a=' data-pf="'+f.key+'"';
  if(isSysReadonlyField(ds,f))return roFieldHTML(ds,f,v);
  if(f.calc){
    var src=rec||{};
    var cv=f.calc(src),cc=f.color?f.color(src):'';
    return '<div class="npcalc"'+(cc?(' style="color:'+cc+'"'):'')+'>'+esc(cv)+'</div>';
  }
  // 【S2.5】手机端不可写字段：控件层隐藏，值以纯文本展示（值与结构照常可见可读）
  if(!fieldWritable(ds,f.key))return roFieldHTML(ds,f,v);
  // 【v102】下拉式多选（selbox）：同一份 tags 数组，换一套「收起只显示已选 + 点开勾选」的控件
  if(f.type==='tags'&&f.selbox)return multiSelectHTML(ds,f,isArr(v)?v:[]);
  if(f.type==='tags'){
    var tlist=fieldOpts(f);
    if(!tlist.length)return '<span class="muted">暂无可选项，先去对应页新建</span>';
    var tarr=isArr(v)?v:[];
    var q=ui.tagQ[f.key]||'';
    var groups=tagGroupedOpts(ds,f,q);
    var total=tlist.length;
    var h='';
    // 搜索框：候选多时的唯一出路。**只在有多个分组时显示**——
    // 单组（如主题库）本来就不长，再放个搜索框只是噪音。
    var grouped=groups.some(function(x){return !!x.group});
    if(grouped||total>12){
      h+='<input class="npin nt-tagq" data-tagq="'+esc(f.key)+'" value="'+esc(q)+'"'
        +' placeholder="搜索'+esc(SCHEMA[ds]&&SCHEMA[ds].label||'')+'的'+esc(f.label)+'…" autocomplete="off">';
    }
    if(!groups.length){
      h+='<span class="hint">没有匹配「'+esc(q)+'」的'+esc(f.label)+'</span>';
      return h;
    }
    h+='<span class="nt-tagwrap">';
    groups.forEach(function(g){
      if(g.group)h+='<span class="nt-taggrp">'+esc(g.label)+'</span>';
      g.opts.forEach(function(o){
        var on=tarr.indexOf(o.value)>=0;
        h+='<span class="nchip'+(on?' on':'')+'" data-act="tagtoggle" data-key="'+esc(f.key)+'" data-tagid="'+esc(o.value)+'">'
          +(on?'✓ ':'')+esc(g.group?String(o.label).slice(g.group.length+1):o.label)+'</span>';
      });
    });
    h+='</span>';
    return h;
  }
  if(f.type==='reqs'){
    var rq=isArr(v)?v:[];
    var qopts=fieldOpts(f);
    var fold=isMobileShell();
    var rh='<div class="reqrows'+(fold?' reqrows-fold':'')+'">';
    rq.forEach(function(it,i){
      var qlabel='未选属性';
      qopts.forEach(function(o){if(String(o.value)===String(it.qualityId||''))qlabel=o.label});
      var tlabel=(it.threshold==null||it.threshold==='')?'未设门槛':('≥ '+it.threshold);
      var row='<select class="npin" data-key="'+f.key+'" data-preq="qualityId" data-idx="'+i+'">'
        +'<option value=""'+((it.qualityId===''||it.qualityId==null)?' selected':'')+'></option>'
        +qopts.map(function(o){return '<option value="'+esc(o.value)+'"'+(String(o.value)===String(it.qualityId||'')?' selected':'')+'>'+esc(o.label)+'</option>'}).join('')
        +'</select>'
        +'<input class="npin" type="number" style="width:84px" data-key="'+f.key+'" data-preq="threshold" data-idx="'+i+'" value="'+esc(it.threshold==null?'':it.threshold)+'" placeholder="门槛">'
        +'<button class="nt-tb" data-act="reqdel" data-key="'+f.key+'" data-idx="'+i+'">'+ic('close')+'</button>';
      if(fold){
        rh+='<details class="reqrow reqfold" open><summary><span>门槛 '+(i+1)+'</span><b>'+esc(qlabel)+'</b><em>'+esc(tlabel)+'</em></summary><div class="reqrow-body">'+row+'</div></details>';
      }else{
        rh+='<div class="reqrow">'+row+'</div>';
      }
    });
    rh+='<button class="nt-tb" data-act="reqadd" data-key="'+f.key+'">＋ 添加门槛</button></div>';
    return rh;
  }
  if(f.type==='select'){
    // 【第八批·第五回·2026-10-15】空选项：未选择时显示空白（不再假显示第一项）。
    //   起因：HTML select 的固有行为——没有任何 option 带 selected 时，浏览器**默认显示第一项**；
    //   用户未选过的字段（如"优先级"）打开面板会显示成"P0"、看起来被选中，实际值仍是空 →
    //   "显示与数据不一致"（用户需求②：未选择则默认值为空）。修复：所有 select 首位补一个空值项。
    //   ⚠️ 若选项表本身声明了空串真值项（历史上 ACTION_STATUS 的 ''=正常推进，机制保留），则不重复添加。
    var rawOpts=fieldOpts(f);
    var hasEmptyOpt=rawOpts.some(function(o){var vv=(typeof o==='object')?o.value:o;return vv===''||vv==null});
    var opts=rawOpts.map(function(o){
      var val=(typeof o==='object')?o.value:o,lab=(typeof o==='object')?o.label:o;
      return '<option value="'+esc(val)+'"'+(String(v)===String(val)?' selected':'')+'>'+esc(lab)+'</option>';
    }).join('');
    var emptyOptSel=(v===''||v==null)?' selected':'';
    var emptyOpt=hasEmptyOpt?'':'<option value=""'+emptyOptSel+'></option>';
    var sh='<select class="npin"'+a+'>'+emptyOpt+opts+'</select>';
    // 【收藏合并 · 类型速加】f.addNew 声明「该选项集合可由用户扩展」。
    // 新增项写进 data.settings.collectKinds（唯一权威源），下次渲染由 collectKindOpts() 自动带出，
    // 因此表格列 / 分组下拉 / 导出**无需各自维护**。当前值若不在集合内（如删了类型），补一个孤儿项，
    // 否则 select 会静默回落到第一项、保存时把用户原值改掉 —— 那是数据被 UI 吃掉。
    if(f.addNew){
      var vals=fieldOpts(f).map(function(o){return String((typeof o==='object')?o.value:o)});
      if(v!=null&&v!==''&&vals.indexOf(String(v))<0){
        // 孤儿值补项并选中，别让 UI 悄悄改掉用户数据。
        // ⚠️ 必须**追加**一个真 option（不能用 replace('<option',…,1) 去顶替首项 —— 那会让首项的
        //    value 被顶成孤儿值、而首项的**文字**还挂在那一格上，等于把一个合法选项弄丢）。
        // ⚠️ 用函数式 replace：替代串里含用户提供的值，$& / $1 等「$ 序列」会被当成替换模式解释。
        sh=sh.replace('</select>',function(){return '<option value="'+esc(v)+'" selected>'+esc(v)+'</option></select>'});
      }
      sh+='<input class="npin nt-kindnew" data-kindnew="'+esc(f.key)+'" data-kindds="'+esc(ds)+'" placeholder="'+esc(f.addNew)+'"'
        +' style="max-width:120px;margin-left:6px" autocomplete="off">';
    }
    return sh;
  }
  if(f.type==='textarea')return '<textarea class="npin" rows="3"'+a+'>'+esc(v)+'</textarea>';
  // 【2026-10-28】url 字段：原生 type=url（浏览器自带格式校验）+ 右侧「打开」出口。
  //   编辑器（详情面板/弹窗）本质是表单，只有输入框的话用户存完链接也点不开，所以必须配一个可点锚点。
  if(f.type==='url'){
    var lk=linkHTML(v,false);
    return '<input class="npin" type="url" value="'+esc(v)+'"'+a+' placeholder="'+esc(f.placeholder||'https://…')+'">'
      +(lk?'<span style="margin-left:8px;font-size:12px">'+lk+'</span>':'');
  }
  // 【v73·记账】金额：**type="text"** 而不是 number —— number 会接受 1e3，
  //   且它的 .value 对非法输入返回 ''（等于静默清空用户输入）。拦截交给 parseCents。
  //   data-last 是「上一次合法值的整数分」，非法输入时 billFieldVal 靠它把控件还原成原值；
  //   首次渲染就必须输出，否则第一次输错会还原成空串（而不是原金额）。
  if(f.type==='money'){
    return '<input class="npin" type="text" inputmode="decimal" value="'+esc(fmtCents(v))+'"'+a
      +' data-last="'+esc(v===''||v==null?'':String(v))+'"'
      +' placeholder="'+esc(f.placeholder||'0.00')+'">';
  }
  var ty=f.type==='number'?'number':(f.type==='date'?'date':(f.type==='time'?'time':'text'));
  return '<input class="npin" type="'+ty+'" value="'+esc(v)+'"'+a+'>';
}

// ===== 【v102】下拉式多选（selbox）=====
// 用户要求：来源 / 参考文献 要长成「关联任务」那样的下拉框，但允许多选。
//   数据仍是字符串数组（type:'tags'）—— 表格列 / 反链 / 导出 / 同步 / 手机只读全部零改动。
// 列表为什么行内展开而不是浮层：详情面板与窄屏弹窗的滚动容器都是 overflow-y:auto，绝对定位会被裁。
function mselTriggerText(ds,f,arr){
  var out=[];
  (arr||[]).forEach(function(id){
    var n=fkName(f.key,id);
    if(n)out.push(n);
    else if(id!=null&&id!=='')out.push('（已删除）');
  });
  return out.join('、');
}
function mselRowsHTML(ds,f,arr){
  var q=String(ui.tagQ[f.key]||'').toLowerCase();
  var opts=fieldOpts(f),known={},rows=[];
  opts.forEach(function(o){known[String(o.value)]=true});
  opts.forEach(function(o){
    var lab=String(o.label);
    if(q&&lab.toLowerCase().indexOf(q)<0)return;
    var on=(arr||[]).indexOf(o.value)>=0;
    rows.push('<label class="msel-row'+(on?' on':'')+'"><input type="checkbox" class="msel-cb" data-msel="'+esc(f.key)+'" value="'+esc(o.value)+'"'+(on?' checked':'')+'>'+esc(lab)+'</label>');
  });
  // 孤儿值：记录里还挂着、但候选已被删（来源库删了某条）→ 也必须能取消，不能从界面上消失
  if(!q)(arr||[]).forEach(function(id){
    if(known[String(id)])return;
    rows.push('<label class="msel-row off"><input type="checkbox" class="msel-cb" data-msel="'+esc(f.key)+'" value="'+esc(id)+'" checked>（已删除）'+esc(String(id).slice(0,8))+'</label>');
  });
  if(!rows.length)return '<span class="hint">没有匹配的'+esc(f.label)+'</span>';
  return rows.join('');
}
function multiSelectHTML(ds,f,arr){
  var open=ui.msel===f.key,cur=isArr(arr)?arr:[];
  var txt=mselTriggerText(ds,f,cur)||('选择'+f.label+'…');
  var h='<div class="msel" data-mselwrap="'+esc(f.key)+'">';
  h+='<button type="button" class="npin nt-msel'+(open?' on':'')+'" data-act="mselopen" data-key="'+esc(f.key)+'" title="'+esc(txt)+'">'
    +'<span class="msel-tx" data-msel-tx="'+esc(f.key)+'">'+esc(txt)+'</span>'+ic(open?'chev':'chevd')+'</button>';
  if(open){
    h+='<div class="msel-list" data-msel-pop="'+esc(f.key)+'">';
    if(fieldOpts(f).length>12)h+='<input class="npin nt-mselq" data-mselq="'+esc(f.key)+'" value="'+esc(ui.tagQ[f.key]||'')+'" placeholder="搜索'+esc(f.label)+'…" autocomplete="off">';
    h+=mselRowsHTML(ds,f,cur);
    h+='</div>';
  }
  h+='</div>';
  return h;
}
