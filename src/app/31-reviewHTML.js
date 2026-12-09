// ============================================================================

// 【v134】复盘提醒：父任务仍在进行中，但已经没有未完成行动（全部完成/放弃，或还没有行动）。
// 这不是「任务逾期」，而是「任务该收口或该补下一步」。
function reviewStaleParentTasks(doc){
  doc=doc||data;
  var out=[];
  liveRows((doc.dev&&doc.dev.tasks)||[]).forEach(function(t){
    if(!t||isGone(t)||isAbandoned(t))return;
    if(t.status!=='进行中'&&t.status!=='推进中')return;
    var kids=liveRows((doc.dev&&doc.dev.actions)||[]).filter(function(a){return a&&a.taskId===t.id});
    var open=kids.filter(function(a){return !isClosed(a)});
    if(open.length)return;
    out.push({task:t,actions:kids.length,done:kids.length});
  });
  return out;
}
function reviewStaleReminderHTML(){
  var rows=reviewStaleParentTasks(data);
  if(!rows.length)return '';
  var h='<div class="rv-reminder"><div class="rv-reminder-h">'+ic('chart')+'<b>复盘提醒 · '+rows.length+' 个任务待收口</b></div>'
    +'<div class="rv-reminder-sub">这些任务仍在进行中，但已没有未完成行动。完成它们，或补一个下一步行动。</div>';
  rows.slice(0,6).forEach(function(x){
    h+='<button class="rv-reminder-item" data-act="relopen" data-ds="task" data-id="'+esc(x.task.id)+'" type="button">'
      +'<span class="t">'+esc(cut(x.task.title||'未命名',40))+'</span>'
      +'<span class="m">'+(x.actions?('行动 '+x.actions+' / '+x.actions):'没有行动')+'</span>'+ic('chev')+'</button>';
  });
  if(rows.length>6)h+='<div class="rv-reminder-more">还有 '+(rows.length-6)+' 个，去任务页查看</div>';
  return h+'</div>';
}

// 校准区：全链总览（只读）
function reviewHTML(){
  var lv=data.level.items,en=data.ending.items;
  var h='<div class="mcards">'
    +mc('结局',en.length+' 个','角色愿景')
    +mc('关卡',lv.length+' 个','成长阶段')
    +mc('任务',data.dev.tasks.length+' 条','关卡的子项')
    +mc('习惯',data.habit.defs.length+' 个','关卡的子项')
    +'</div>';
  h+='<div class="sec"><h3>关卡 → 任务 / 习惯 关联总览</h3>';
  if(!lv.length){
    h+='<div class="empty">还没有关卡。去「关卡」页新建第一关。</div>';
  }else{
    h+='<div class="nt-tblwrap"><table class="nt-tbl"><thead><tr><th>关卡</th><th>状态</th><th>所属结局</th><th>任务</th><th>习惯</th><th>进度</th></tr></thead><tbody>';
    lv.forEach(function(l){
      var st=levelStats(l.id);
      h+='<tr class="row" data-open="1" data-ds="level" data-id="'+l.id+'">'
        +'<td class="nm" title="'+esc(l.name||'')+'">'+esc(cut(l.name||'未命名',40))+'</td>'
        +'<td>'+statusPill(LEVEL_STATUS,l.status)+'</td>'
        +'<td>'+(l.endingId?esc(endingName(l.endingId)||'未命名'):'<span class="muted">—</span>')+'</td>'
        +'<td>'+st.done+' / '+st.tasks+'</td>'
        +'<td>'+st.habits+'</td>'
        +'<td>'+st.pct+'%</td></tr>';
    });
    h+='</tbody></table></div>';
  }
  h+='</div>';
  return h;
}

// 【第八批·2026-10-15】未关联项改为「按数据集分五个视图」：关卡 / 任务 / 习惯 / 行动 / 打卡。
// ORPHAN_SETS 是**唯一口径源**：每个 ds 一组检查点，元素 = [标题, 命中的记录数组, ds]。
//   · 第 3 项是渲染时要跳去补挂的数据集（本视图内恒等于自己的 ds，故统一由视图 ds 提供）；
//   · 悬空外键（有值但指向已删记录）与「空」同罪 —— 都是链条断点，一并计入。
// ⚠️ 派生量（orphanCount / orphanKinds）只认这里，不再有第二个清单。
var ORPHAN_SETS={
  level:function(){return[
    ['未挂结局的关卡',data.level.items.filter(function(l){return !l.endingId||!findById(data.ending.items,l.endingId)})],
    ['未挂属性 / 属性已失效的关卡',data.level.items.filter(qualityMissing)],
    ['既无任务也无习惯的关卡',data.level.items.filter(function(l){
      return childrenOf('task','levelId',l.id).length===0&&childrenOf('habit','levelId',l.id).length===0})]]},
  task:function(){return[
    ['未挂关卡的任务',data.dev.tasks.filter(function(t){return !t.levelId||!findById(data.level.items,t.levelId)})],
    ['没有行动的任务',data.dev.tasks.filter(function(t){return childrenOf('action','taskId',t.id).length===0})]]},
  habit:function(){return[
    ['未挂关卡的习惯',data.habit.defs.filter(function(h){return !h.levelId||!findById(data.level.items,h.levelId)})],
    ['没有打卡的习惯',data.habit.defs.filter(function(h){return childrenOf('habitlog','habitId',h.id).length===0})]]},
  action:function(){return[
    // 【2026-10-16】行动侧的原主题检查点已随主题字段一并删除（任务侧同）。
    ['未挂任务的行动',data.dev.actions.filter(function(a){return !a.taskId||!findById(data.dev.tasks,a.taskId)})]]},
  habitlog:function(){return[
    ['未挂习惯的打卡',data.habit.logs.filter(function(l){return !l.habitId||!findById(data.habit.defs,l.habitId)})],
    ['没有日期的打卡',data.habit.logs.filter(function(l){return !l.date})]]}
};
// 五类清单的**派生顺序**固定（关卡→任务→习惯→行动→打卡），供总数/类数统计与遍历断言对账。
var ORPHAN_ORDER=['level','task','habit','action','habitlog'];
function orphanAll(){
  var out=[];
  ORPHAN_ORDER.forEach(function(ds){
    (ORPHAN_SETS[ds]||function(){return[]})().forEach(function(g){out.push([g[0],g[1],ds])});
  });
  return out;
}
// 校准区单个数据集的「未关联项分布」：概览两张卡 + 各检查点条数分布条 + 可点击补挂的条目清单
// 【v72·需求 A1】本渲染器原本**不走 rowsOf**，直接读 ORPHAN_SETS 的原始数组 ——
//   筛选放开后必须补上取数口径，否则会出现最糟的一种情况：「显示了筛选条，但列表一条不变」。
//   做法：先用 rowsOf(view) 拿到「本视图应当可见的记录 id 集合」，再按 id 过滤各检查点分组的行。
//   ⚠️ 只过滤行、不动 ORPHAN_SETS 本身（它是纯派生函数，每次调用重建数组，不存在缓存污染）。
function orphanSetHTML(view){
  var ds=view.ds;
  var groups=(ORPHAN_SETS[ds]||function(){return[]})();
  var keep={},kept=rowsOf(view);
  kept.forEach(function(r){if(r&&r.id)keep[r.id]=1});
  groups=groups.map(function(g){
    return [g[0],g[1].filter(function(r){return !!(r&&keep[r.id])})];
  });
  var filtered=vfilterCount(view)>0;
  var total=0,kinds=0,maxN=0;
  groups.forEach(function(g){var n=g[1].length;total+=n;if(n){kinds++;if(n>maxN)maxN=n}});
  var h='<div class="mcards">'
    +mc('未关联项',total+' 处',total?'点条目跳转，就地补挂':'链条完整')
    +mc('待补挂类型',kinds+' 类','共 '+groups.length+' 类检查点')+'</div>';
  if(!total){
    // 【v72】空态必须分流：有筛选时**不能**说「链条完整」—— 断点其实存在，只是没命中筛选条件。
    //   这是本渲染器最容易写错的一处（空态文案直接断言数据健康状况，谎报比空白严重得多）。
    //   ⚠️ 这里刻意**不复写**那句筛选提示：emptyText 是文案的唯一出口，复写一份等于制造
    //      「两处措辞各自漂移」的隐患（守门断言也咬不出谁对）。fallback 传 '' 是安全的 ——
    //      本分支的前提就是 vfilterCount>0，emptyText 必然返回筛选提示。
    if(filtered)return h+'<div class="empty">'+emptyText(view,'')+'</div>';
    return h+'<div class="sec"><div class="mcard" style="background:var(--greenbg)">'
      +'<p class="k" style="color:var(--green)">链条完整</p>'
      +'<p class="v" style="color:var(--green)">✓ 本类全部已挂载</p>'
      +'<p class="s">'+esc(SCHEMA[ds]?SCHEMA[ds].label:ds)+'这一类没有断点</p></div></div>';
  }
  // 分布条：各检查点条数相对最大值归一（只表达「哪儿最堵」，不表达占比）
  h+='<div class="sec"><h3>检查点分布</h3><div class="nt-list">';
  groups.forEach(function(g){
    var n=g[1].length;
    h+='<div class="nt-li" style="padding:5px 4px"><span class="t" style="flex:0 0 46%">'+esc(g[0])+'</span>'
      +barHTML(maxN?Math.round(n/maxN*100):0)+'<span class="meta">'+n+' 条</span></div>';
  });
  h+='</div></div>';
  h+='<div class="sec">';
  groups.forEach(function(g){
    if(!g[1].length)return;
    h+='<div class="gline"><span class="gt red">'+esc(g[0])+' · '+g[1].length+'</span></div><div class="nt-list">';
    g[1].forEach(function(r){
      h+='<div class="nt-li" data-open="1" data-ds="'+ds+'" data-id="'+r.id+'">'
        +'<span class="dot" style="background:var(--amber)"></span>'
        +'<span class="t">'+esc(cut(recTitle(ds,r),56))+'</span><span class="sp"></span>'
        +'<span class="nt-tb" style="color:var(--blue)">去挂载 ›</span></div>';
    });
    h+='</div>';
  });
  h+='</div>';
  return h;
}

// 【一期·第四步 · 校准区】进度盘：结局 → 关卡 → 任务/习惯 → 行动/打卡 逐层统计
function progressHTML(){
  var lv=data.level.items,en=data.ending.items,tk=data.dev.tasks,hb=data.habit.defs,ac=data.dev.actions,lg=data.habit.logs;
  var lvDone=lv.filter(function(l){return l.status==='done'}).length;
  var tkDone=tk.filter(function(t){return t.status==='已完成'}).length;
  // 【行动状态合并·2026-10-13】行动完成态唯一走 isDone('action')（原 a.done 布尔已删）
  var acDone=ac.filter(function(a){return isDone('action',a)}).length;
  var enSum=0,enN=0,enLink=0;
  en.forEach(function(e){var p=endingProgress(e);enLink+=p.total;if(p.total){enSum+=p.pct;enN++}});
  var enAvg=enN?Math.round(enSum/enN):0;
  var lvSum=0;lv.forEach(function(l){lvSum+=levelStats(l.id).pct});
  var lvAvg=lv.length?Math.round(lvSum/lv.length):0;
  var h='<div class="mcards">'
    +mc('结局层',en.length+' 个',enN?('平均进度 '+enAvg+'%'):'尚无关联关卡的结局')
    +mc('关卡层',lv.length+' 个',lvDone+' 已通关 · 平均 '+lvAvg+'%')
    +mc('任务 / 习惯层',tk.length+' / '+hb.length,tkDone+' 任务已完成')
    +mc('行动 / 打卡层',ac.length+' / '+lg.length,acDone+' 行动已完成')+'</div>';
  h+='<div class="sec"><h3>逐层链路</h3><div class="nt-list">'
    +'<div class="nt-li"><span class="gt blue">结局</span><span class="t">'+en.length+' 个 · 共关联关卡 '+enLink+' 个</span></div>'
    +'<div class="nt-li"><span class="gt">关卡</span><span class="t">'+lv.length+' 个 → 任务 '+tk.length+' 条 · 习惯 '+hb.length+' 个</span></div>'
    +'<div class="nt-li"><span class="gt">任务</span><span class="t">'+tkDone+' / '+tk.length+' 已完成 → 行动 '+ac.length+' 条</span></div>'
    +'<div class="nt-li"><span class="gt">习惯</span><span class="t">'+hb.length+' 个 → 打卡 '+lg.length+' 次</span></div>'
    +'</div></div>';
  return h;
}

// 行动&打卡：今日 —— 今天该做的行动 + 该打的卡
// 【2026-10-16】原无参版 actionTodayHTML() 已删除——第八批重构后它被下方带参版同名覆盖（函数声明提升，后者胜），属死代码；其内还挂着已卸的 topicIds 主题过滤。删它=消除双胞胎函数与沉睡引用。
function actionTodayCount(){
  var n=0;
  // 【行动状态合并】口径与 actionTodayHTML 一致：已完成 / 放弃 / 暂停 均不计入
  data.dev.actions.forEach(function(a){if(isGone(a))return;if(isClosed(a))return;if(isPaused(a))return;n++});
  data.habit.defs.forEach(function(hb){if(!isGone(hb)&&!hasLogToday(hb.id))n++});
  return n;
}
// 【v74·小组件】只数"开放行动"，不含习惯。
//   为什么不能直接用 actionTodayCount：它把"开放行动"和"今日未打卡习惯"加成一个数，
//   卡片要分行显示，混在一起的数拆不开。谓词仍复用 actTodayFilter，口径不会分叉。
function openActionCount(){
  var n=0;
  (data.dev.actions||[]).forEach(function(a){if(!isGone(a)&&actTodayFilter(a))n++});
  return n;
}
function childMetaHTML(ds,r){
  if(ds==='habitlog'){
    var s='';
    if(r.date)s+='<span class="meta">'+esc(r.date)+'</span>';
    if(r.value!==''&&r.value!=null)s+='<span class="pill">'+esc(String(r.value))+'</span>';
    return s;
  }
  // 【v117】任务/关卡卡片补倒计时（画廊与分组列表共用）
  if(ds==='task'){
    var ts='';
    if(r.status)ts+=chipHTML(r.status,STCOLOR[r.status]||'');
    if(r.priority)ts+=chipHTML(prioShort(r.priority),PRIO_COLOR[String(r.priority)]||'',{title:String(r.priority)});
    if(r.due&&!isDone(ds,r)&&!isAbandoned(r)){var tc=dueClass('task','due',r);ts+=chipHTML(cd(r.due),tc,{icon:tc==='red'?'clock':''})}
    return ts;
  }
  if(ds==='level'){
    var ls='';
    if(r.status)ls+=chipHTML(labelOf('level','status',r.status),STCOLOR[labelOf('level','status',r.status)]||'');
    if(r.targetDate&&!isDone(ds,r)&&!isAbandoned(r)){var lc=dueClass('level','targetDate',r);ls+=chipHTML(cd(r.targetDate),lc,{icon:lc==='red'?'clock':''})}
    return ls;
  }
  if(ds==='action'){
    var s='';
    // 【行动·①②③④⑤】状态 > 优先级 > 截止日（逾期红/今天蓝）。顺序按决策重要性：先看状态，再看轻重，最后看时间压力。
    // 【行动状态合并·2026-10-13】状态列单一真相：直接显示五态值并按 STCOLOR 着色（原 done 派生文案已删）。
    if(r.status)s+=chipHTML(r.status,STCOLOR[r.status]||'');
    // 【v71·四象限】pill 只显示罗马数字（四字全称在行内太宽），全称放进 title 供悬停查看
    if(r.priority)s+=chipHTML(prioShort(r.priority),PRIO_COLOR[String(r.priority)]||'',{title:String(r.priority)});
    // 【2026-10-27】类型（kind）：中性 pill，空值不渲染（行动页分组视图与任务行下子行动共用本函数）
    if(r.kind)s+=chipHTML(String(r.kind),'');
    if(r.dueDate&&!isDone(ds,r)&&!isAbandoned(r)){
      var cc=dueClass(ds,'dueDate',r);
      s+=chipHTML(cd(r.dueDate),cc,{icon:cc==='red'?'clock':''});
    }
    // 【第三批·番茄钟】有专注记录时补一枚汇总 chip（口径同 ROLLUPS.action 的 pomoMinutes）
    var pm=pomoMinutes(r.id);
    if(pm>0)s+=chipHTML('专注 '+pm+' 分钟','');
    return s;
  }
  return '';
}

// 角色结局：时间线 + 【2026-10-13】通用时间线（timeField 驱动，现服务于 task/timeline 按 due 升序）。
//  · ending 分支保持原渲染逐字不变（data.js 以「ending 行 rowSel」为稳定锚）；
//  · 通用分支：空值恒最后，YYYY-MM-DD 直接字典序比较（不开 new Date）；左列日期逾期红/今天蓝着色，行点击开面板。
function pageOf(id){var r=null;PAGES.forEach(function(p){if(p.id===id)r=p});return r}
// ⚠️ 视图失效兜底的**唯一口径**（curView / vtabsHTML 共用，禁止各写一份）：
// ui.tab[p.id] 可能指向一个**已经不存在的视图** —— 视图被删（如 2026-10-11 删掉 action/alist），
// 或老用户上次停留的键是从旧版本继承下来的。找不到对应视图必须回落到第一个视图并修正 ui.tab，
// 否则渲染层拿到 undefined 视图会整页白屏（历史上踩过两次 undefined.forEach）。
function resolveViewKey(p){
  if(!p||!p.views||!p.views.length)return '';
  var k=ui.tab[p.id],ok=false;
  p.views.forEach(function(v){if(v.key===k)ok=true});
  if(!ok){k=p.views[0].key;ui.tab[p.id]=k}
  return k;
}
function curView(){
  var p=pageOf(ui.page);
  if(!p)return null;
  var k=resolveViewKey(p),v=null;
  p.views.forEach(function(x){if(x.key===k)v=x});
  return v;
}
function fieldByKey(ds,key){var r=null;dsFields(ds).forEach(function(f){if(f.key===key)r=f});return r}
// 【S1.2】渲染取数：跳过墓碑记录（用户视角「已删除」= 不存在）
function liveList(ds){return dsList(ds).filter(function(r){return !isGone(r)})}
function liveRec(ds,id){var r=findById(dsList(ds),id);return (r&&!isGone(r))?r:null}
// 【滴答一期·2026-10-13】页级过滤值读取：ui.filter[page] 现为 {字段key: 值} 映射（原为单字符串）
function pfVal(pg,key){var m=ui.filter[pg];return (m&&m[key])||''}
