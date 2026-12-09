// ===== 【素质 v2 · 近 30 天趋势】纯派生：按日重建当前口径的得分（任务 10 / 关卡 100，均过 creditOnDate），
//   不缓存、不写回。无完成日期的存量（老数据）折算成「起点基线」，保证最后一点 = qualRaw。
function qualTrendData(days){
  var n=Math.max(1,Math.floor(Number(days)||30));
  var td=todayStr(),start=addDays(td,-(n-1));
  var dates=[],i=0;
  for(i=0;i<n;i++)dates.push(addDays(start,i));
  var series=[],undatedTotal=0;
  data.quality.items.forEach(function(q){
    var byDate={},dated=0;
    var addPt=function(date,pts){
      if(!date)return;
      byDate[date]=(byDate[date]||0)+pts;
      dated+=pts;
    };
    // ① 关卡继承的任务（未直挂才继承，与 qualRaw 互斥口径一致）
    childrenOf('level','qualityId',q.id).forEach(function(l){
      if(isGone(l))return;   // 墓碑关卡不计、其下任务不继承
      childrenOf('task','levelId',l.id).forEach(function(t){
        if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);
      });
      // ② 关卡通关
      if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))addPt(l.achievedAt,QUAL_WEIGHT.level);
    });
    // ③ 直挂到本属性的已完成任务
    data.dev.tasks.forEach(function(t){
      if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===q.id&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);
    });
    var raw=qualRaw(q.id);
    var undated=Math.max(0,raw-dated);        // 无日期存量（或未来日期导致的差额）→ 起点基线
    var preWin=0;
    Object.keys(byDate).forEach(function(d){if(d<start)preWin+=byDate[d]});
    var base=undated+preWin,cur=base,vals=[];
    dates.forEach(function(d){cur+=(byDate[d]||0);vals.push(cur)});
    var last=vals.length?vals[vals.length-1]:base;
    undatedTotal+=undated;
    series.push({id:q.id,name:q.name||'属性',values:vals,last:last,rank:qualRank(last)});
  });
  // 图例顺序 = 当前分数从高到低（同分保持属性原顺序）
  series.sort(function(a,b){return b.last-a.last});
  return {dates:dates,series:series,undated:undatedTotal};
}
// Y 轴上限：小数量级按 100 取整，大数量级按 500 取整；全 0 时用 100。
function qTrendTop(v){
  var n=Number(v)||0;
  if(n<=0)return 100;
  if(n<=500)return Math.ceil(n/100)*100;
  return Math.ceil(n/500)*500;
}
function qTrendR(v){return Math.round((Number(v)||0)*10)/10}
var QTREND_COLORS=['#34788D','#1F5F49','#7D5112','#A33F3A','#69729C','#6B7280'];
// SVG 折线：viewBox 720×240，左 52 / 右 16 / 上 14 / 下 30 内边距；5 条横向网格；X 轴 3 个日期。
function qualTrendSVG(days){
  if(!data.quality.items.length)return '<p class="hint">还没有核心属性，添加属性并关联任务后这里会出现趋势。</p>';
  var d=qualTrendData(days),s=d.series;
  var allZero=true;
  s.forEach(function(x){x.values.forEach(function(v){if(v>0)allZero=false})});
  if(!s.length||allZero)return '<p class="hint">还没有带完成日期的任务/关卡记录，完成任务后这里会出现趋势。</p>';
  var W=720,H=240,pl=52,pr=16,pt=14,pb=30;
  var pw=W-pl-pr,ph=H-pt-pb;
  var maxv=0;
  s.forEach(function(x){x.values.forEach(function(v){if(v>maxv)maxv=v})});
  var top=qTrendTop(maxv),n=d.dates.length;
  var xAt=function(i){return n<=1?(pl+pw/2):(pl+pw*i/(n-1))};
  var yAt=function(v){return pt+ph-(Math.max(0,Number(v)||0)/top)*ph};
  var svg='<svg viewBox="0 0 720 240" style="width:100%;height:auto" role="img" aria-label="近 30 天属性趋势">';
  // 网格 + Y 轴刻度（0 / 25% / 50% / 75% / 100%）
  var k=0,gy=0,gv=0;
  for(k=0;k<=4;k++){
    gv=top*k/4;gy=qTrendR(yAt(gv));
    svg+='<line x1="'+pl+'" y1="'+gy+'" x2="'+(W-pr)+'" y2="'+gy+'" stroke="var(--bd)" stroke-width="1"/>'
      +'<text x="'+(pl-8)+'" y="'+(gy+4)+'" text-anchor="end" font-size="11" fill="var(--tx3)">'+Math.round(gv)+'</text>';
  }
  // X 轴 3 个日期（起 / 中 / 今），只做 YYYY-MM-DD 字符串切片
  var xi=[0,Math.floor((n-1)/2),n-1],xa=['start','middle','end'];
  xi.forEach(function(ix,j){
    svg+='<text x="'+qTrendR(xAt(ix))+'" y="'+(H-10)+'" text-anchor="'+xa[j]+'" font-size="11" fill="var(--tx3)">'
      +esc(String(d.dates[ix]||'').slice(5))+'</text>';
  });
  // 折线
  s.forEach(function(x,ix){
    var pts=[];
    x.values.forEach(function(v,i){pts.push(qTrendR(xAt(i))+','+qTrendR(yAt(v)))});
    svg+='<polyline fill="none" stroke="'+QTREND_COLORS[ix%QTREND_COLORS.length]+'" stroke-width="2"'
      +' stroke-linejoin="round" stroke-linecap="round" points="'+pts.join(' ')+'"/>';
  });
  // 末点圆点（内含 title：属性 · 分数 · 档位）
  s.forEach(function(x,ix){
    svg+='<circle cx="'+qTrendR(xAt(n-1))+'" cy="'+qTrendR(yAt(x.last))+'" r="3" fill="'
      +QTREND_COLORS[ix%QTREND_COLORS.length]+'"><title>'+esc(x.name)+' · '+Number(x.last||0)+' 分 · '+esc(x.rank)
      +'</title></circle>';
  });
  svg+='</svg>';
  // 图例：色点 + 属性名 + 当前分数 + 档位（flex 换行，inline style，不新增 CSS）
  var lg='<div style="display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px">';
  s.forEach(function(x,ix){
    lg+='<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--tx2)">'
      +'<i style="width:8px;height:8px;border-radius:50%;display:inline-block;background:'
      +QTREND_COLORS[ix%QTREND_COLORS.length]+'"></i>'
      +esc(x.name)+' · <b style="color:var(--tx)">'+Number(x.last||0)+'</b> 分 · '+esc(x.rank)+'</span>';
  });
  lg+='</div>';
  return svg+lg+(d.undated>0?'<p class="hint" style="margin-top:8px">无完成日期的历史记录已计入起点</p>':'');
}

// 【v120】右下角系统信息（只读）：创建/更新日期始终显示，其余系统字段有值才显示。
function sysFieldText(ds,f,r){
  if(!f)return '';
  if(f.key==='createdAt')return createdDateOf(r);
  if(f.key==='updatedAt')return updatedDateOf(r);
  if(f.calc){var cv=f.calc(r);return cv==null?'':String(cv)}
  var v=r?r[f.key]:'';
  if(f.type==='date')return metaDateStr(v);
  if(v===''||v==null)return '';
  return String(v);
}
function sysMetaHTML(ds,r){
  if(!r)return '';
  var seen={},rows=[];
  dsFields(ds).forEach(function(f){
    if(!isSysReadonlyField(ds,f)||seen[f.key])return;seen[f.key]=1;
    var txt=sysFieldText(ds,f,r);
    if((f.key==='createdAt'||f.key==='updatedAt')&&!txt)txt='—';
    if(txt!=='')rows.push([f.label,txt]);
  });
  if(!rows.length)return '';
  return '<div class="nt-sysmeta"><div class="nt-sysmeta-h">系统信息</div><div class="nt-sysmeta-grid">'+
    rows.map(function(x){return '<span class="k">'+esc(x[0])+'</span><span class="v">'+esc(x[1])+'</span>'}).join('')+
    '</div></div>';
}
// 【反链引擎】四种模式统一查询；仅返回非空分组
function edgeRows(edge,parentRec,parentDs){
  // ids：父表持有数组（ending.levelIds 方向）
  if(edge.ids)return liveList(edge.ds).filter(function(r){return linkMatch(parentRec,edge.ids,r.id)});
  // 【S1.5】via + match2:'source'：sourceIds 编码为 "类型:id"，需按 id 段比较（不能走 linkMatch）
  if(edge.via&&edge.match2==='source')return liveList(edge.ds).filter(function(r){return sourceIdsMatch(r,edge.via,parentRec.id)});
  // fk：子表持有单值或数组外键（默认路径）
  return liveList(edge.ds).filter(function(r){return linkMatch(r,edge.fk,parentRec.id)});
}
function backlinksOf(ds,id){
  var parent=liveRec(ds,id);if(!parent)return [];
  var out=[];
  (BACKLINKS[ds]||[]).forEach(function(e){
    var rows=edgeRows(e,parent,ds);
    if(rows.length)out.push({label:e.label,ds:e.ds,rows:rows});
  });
  return out;
}

// 【外键名解析】供分组视图 / inline 条显示父项名称
function foreignName(fk,id){
  if(fk==='taskId')return devTaskName(id);
  if(fk==='habitId')return habitName(id);
  // 【第十批】作息时段的父外键
  if(fk==='levelId')return levelName(id);
  if(fk==='endingId')return endingName(id);
  if(fk==='platformId')return mediaPlatName(id);
  // 【S1.8】创作链
  if(fk==='ideaId')return ideaName(id);
  if(fk==='mplanId')return mplanName(id);
  // 【第三批】番茄钟 → 行动（单值外键，弹窗/表格显示行动名）
  if(fk==='actionId')return actionName(id);
  return '';
}

// 【三节制】派生行 / 默认分节 / 各节渲染
function derivedRows(ds,r){
  var out=[],fn=ROLLUPS[ds];
  if(fn&&r)fn(r).forEach(function(x){out.push(x)});
  if(r)dsFields(ds).forEach(function(f){if(f.calc&&!isSysReadonlyField(ds,f))out.push([f.label,String(f.calc(r))])});
  return out;
}
function defaultSections(ds,r){
  var secs=[];
  if(derivedRows(ds,r).length)secs.push({kind:'derived',title:'进度与统计'});
  secs.push({kind:'base',title:SECT2[ds]||'属性'});
  if(BACKLINKS[ds]&&BACKLINKS[ds].length)secs.push({kind:'links',title:'关联'});
  return secs;
}
function baseSectionHTML(ds,r,sec){
  var h='<div class="npsect">'+ic('page')+'<span style="flex:1">'+esc(sec.title||'属性')+'</span></div>';
  var fields;
  if(sec.fields)fields=sec.fields.map(function(k){return fieldByKey(ds,k)}).filter(Boolean);
  else fields=dsFields(ds).filter(function(f){return !f.calc});
  fields.forEach(function(f){
    // 【v120】系统生成字段不在表单里编辑，统一在右下角只读展示
    if(isSysReadonlyField(ds,f))return;
    // 【v111】条件字段：频率相关的星期几/N 只在对应频率下出现
    if(f.showIf&&!f.showIf(r))return;
    var val=r[f.key];if(val==null)val='';
    // 【v71·E1】标题字段大号化（对齐示例的信息层级）：标题单独占一行、19px 加粗、无边框，
    //   下面才是「标签 + 值」的属性行。**只改视觉层级**，DOM 结构不动、不新增字段。
    //   ⚠️ TITLE 里没有 daily / pomodoro / habitlog（它们的显示名由 TITLEFN 派生）→ TITLE[ds] 为
    //     undefined，判断自然不命中，不会把那三类的主字段误当成标题。
    if(f.key===TITLE[ds]){
      h+='<div class="nprow nprow-title"><div class="npv">'+panelInput(ds,f,val,r)+'</div></div>';
      return;
    }
    h+='<div class="nprow"><div class="npk">'+ic(pickIcon(f))+'<span>'+esc(f.label)+'</span></div><div class="npv">'+panelInput(ds,f,val,r)+'</div></div>';
  });
  return h;
}
function derivedSectionHTML(ds,r,sec){
  var rows=derivedRows(ds,r);if(!rows.length)return '';
  var h='<div class="npsect" style="color:var(--blue)">'+ic('chart')+'<span style="flex:1">'+esc(sec.title||'进度与统计')+'</span></div>';
  rows.forEach(function(x){
    h+='<div class="nprow"><div class="npk">'+ic('chart')+'<span>'+esc(x[0])+'</span></div>'
      +'<div class="npv" style="text-align:right;color:var(--blue)">'+esc(String(x[1]))+'</div></div>';
  });
  return h;
}
function linksSectionHTML(ds,r){
  var groups=backlinksOf(ds,r.id),sel=ui.sub[ds];
  if(sel&&sel!=='_all')groups=groups.filter(function(g){return g.ds===sel});
  var h='<div class="npsect" style="color:var(--purple)">'+ic('ext')+'<span style="flex:1">关联</span></div>';
  if(!groups.length){h+='<div class="nprow"><div class="npv muted">暂无反向链接</div></div>';return h}
  groups.forEach(function(g){
    var key='bl|'+ds+'|'+r.id+'|'+g.ds,open=!!ui.collapsed[key];
    h+='<div class="nprow" style="display:block"><div class="npk" style="flex:none">'+esc(g.label)+' <span class="hint">'+g.rows.length+'</span></div>';
    var show=(open||g.rows.length<=4)?g.rows:g.rows.slice(0,3);
    h+='<div class="nt-list" style="margin-top:2px">';
    show.forEach(function(cr){
      h+='<div class="nt-li" data-act="relopen" data-ds="'+g.ds+'" data-id="'+cr.id+'" style="padding:4px 2px;cursor:pointer">'
        +'<span class="t">'+esc(cut(recTitle(g.ds,cr),40))+'</span></div>';
    });
    h+='</div>';
    if(!open&&g.rows.length>4)
      h+='<button class="nt-tb" data-blmore="'+key+'" style="color:var(--purple)">其他 '+(g.rows.length-3)+' 项…</button>';
    h+='</div>';
  });
  return h;
}

// 【记录级子标签】两套视图标签之记录级，独立键 ui.sub[ds]
function subTabsHTML(ds){
  var edges=BACKLINKS[ds];if(!edges||!edges.length)return '';
  var cur=ui.sub[ds]||'_all';
  var h='<div class="nt-vtabs" style="border-bottom:0;margin-bottom:6px">';
  h+='<div class="nt-vtab'+(cur==='_all'?' on':'')+'" data-subtab="_all">全部</div>';
  edges.forEach(function(e){h+='<div class="nt-vtab'+(cur===e.ds?' on':'')+'" data-subtab="'+e.ds+'">'+esc(e.label)+'</div>'});
  h+='</div>';
  return h;
}

// 【inline 关联条】记录面板顶部的关键属性 chips（关联项可点击跳转）
function chipText(label,val){return '<span class="nchip">'+esc(label)+' <b>'+esc(val)+'</b></span>'}
function chipLink(label,ds,id){return '<span class="nchip" data-open="1" data-ds="'+ds+'" data-id="'+id+'" style="cursor:pointer">'+esc(label)+'</span>'}
function recordChips(ds,r){
  var c=[];
  if(ds==='level'){
    c.push(chipText('状态',labelOf('level','status',r.status)||'—'));
    if(r.endingId)c.push(chipLink('结局 · '+(endingName(r.endingId)||'未命名'),'ending',r.endingId));
    if(r.targetDate)c.push(chipText('截止',cd(r.targetDate)));
    c.push(chipText('进度',levelStats(r.id).pct+'%'));
  }else if(ds==='task'){
    c.push(chipText('状态',r.status||'—'));
    if(r.priority)c.push(chipText('优先级',r.priority));
    if(r.due)c.push(chipText('截止',cd(r.due)));
    if(r.levelId)c.push(chipLink('关卡 · '+(levelName(r.levelId)||'未命名'),'level',r.levelId));
  }else if(ds==='action'){
    // 【行动状态合并·2026-10-13】状态直接读五态字段（原由 done 派生的「已完成/未完成」文案已删）；
    // 类型仅在非空时显示（与关卡一致：类型是弹窗属性，不占行内徽标位）。
    if(r.taskId)c.push(chipLink('任务 · '+(devTaskName(r.taskId)||'未命名'),'task',r.taskId));
    c.push(chipText('状态',r.status||'—'));
    if(r.kind)c.push(chipText('类型',r.kind));
  }else if(ds==='habit'){
    c.push(chipText('频率',labelOf('habit','freq',r.freq)||'—'));
    c.push(chipText('连续',streakOf(r.id)+' 天'));
    if(r.levelId)c.push(chipLink('关卡 · '+(levelName(r.levelId)||'未命名'),'level',r.levelId));
  }else if(ds==='habitlog'){
    if(r.habitId)c.push(chipLink('习惯 · '+(habitName(r.habitId)||'未命名'),'habit',r.habitId));
    if(r.date)c.push(chipText('日期',r.date));
  }else if(ds==='ending'){
    c.push(chipText('状态',labelOf('ending','status',r.status)||'—'));
    if(r.year)c.push(chipText('目标年',r.year));
    c.push(chipText('进度',endingProgress(r).pct+'%'));
  }else if(ds==='collection'){
    if(r.kind)c.push(chipText('类型',r.kind));
    c.push(chipText('状态',r.status||'—'));
    // 【2026-10-16】topicIds 已改单选（select）：数组算个数、单值显示主题名（两形状兼容——历史内存态/同步在途）
    c.push(chipText('主题',isArr(r.topicIds)?(r.topicIds.length+' 个'):(r.topicIds?(topicName(r.topicIds)||'已挂'):'未挂')));
  }else if(ds==='note'){
    if(r.createdAt)c.push(chipText('创建',r.createdAt));
    c.push(chipText('主题',(isArr(r.topicIds)?r.topicIds.length:0)+' 个'));
  }else if(ds==='topic'){
    c.push(chipText('关联',backlinkCount(r.id)+' 项'));
  }else if(ds==='idea'){
    if(r.platformId)c.push(chipLink('平台 · '+(mediaPlatName(r.platformId)||'未命名'),'mediaplatform',r.platformId));
    c.push(chipText('阶段',r.stage||'—'));
  }else if(ds==='mplan'){
    if(r.status)c.push(chipText('状态',r.status));
    if(r.planAt)c.push(chipText('计划',r.planAt));
  }else if(ds==='mstat'){
    if(r.date)c.push(chipText('日期',r.date));
    c.push(chipText('阅读',num(r.views)));
  }else if(ds==='quality'){
    // 【素质 v2】属性面板顶部三枚 chip：档位 / 总分 / 距下一档（纯派生，S+ 显示「已满级」）
    var qv=qualValue(r),qp=qualTierProgress(qv);
    c.push(chipText('档位',qp.rank));
    c.push(chipText('总分',String(qv)));
    c.push(chipText('距下一档',qp.top?'已满级':(qualNextGap(qv)+' 分')));
  }
  if(!c.length)return '';
  return '<div class="nt-chips" style="margin:2px 0 10px">'+c.join('')+'</div>';
}

// 【状态 pill 通用器】
function labelOfArr(opts,val){
  var lab='';
  (opts||[]).forEach(function(o){var v=(typeof o==='object')?o.value:o;var l=(typeof o==='object')?o.label:o;if(String(v)===String(val))lab=l});
  return lab;
}
function statusPill(opts,val){
  var lab=labelOfArr(opts,val);
  if(!lab)return '<span class="muted">—</span>';
  return '<span class="pill '+(STCOLOR[lab]||'')+'">'+esc(lab)+'</span>';
}


