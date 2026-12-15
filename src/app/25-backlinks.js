// ============================================================================


// —— 反向链接登记表：父表 → 出边清单（运行时反转成「子表→入边」）——
// 三种模式：fk（子表单值外键 === 父 id）· ids（父持有数组，子 id 在其中，走 linkMatch）· match（子字段 === 父标题，弱关联）
var BACKLINKS={
  // 【第二批·问答库】qa 持 topicIds/ideaIds/collectionIds/levelIds 四个数组外键（子持外键）
  // → 按方向铁律，四条边只登记在**父**（level/topic/idea/collection）上，qa 侧不反向登记。
  level:[{label:'任务',ds:'task',fk:'levelId'},{label:'习惯',ds:'habit',fk:'levelId'},
         {label:'问答库',ds:'qa',fk:'levelIds'}],
  task:[{label:'行动',ds:'action',fk:'taskId'},{label:'关联收藏',ds:'collection',fk:'taskIds'},
        // 【2026-10-28】qa 新增 taskId（子持外键）→ 按方向铁律，边登记在父（task）侧，
        //   任务详情里能看到「从这条任务发散出去问了哪些问题」。
        {label:'问答库',ds:'qa',fk:'taskId'}],
  habit:[{label:'打卡',ds:'habitlog',fk:'habitId'}],
  // 【第四批·素质口径】直挂优先：子持 qualityId 指向本属性 → 边登记在属性侧（父看子）。
  // task 参与数值累加（直挂时计入本属性）；action / collection 仅作归属关联，不计数值。
  quality:[{label:'关卡',ds:'level',fk:'qualityId'},
           {label:'任务',ds:'task',fk:'qualityId'},
           {label:'行动',ds:'action',fk:'qualityId'},
           {label:'收藏',ds:'collection',fk:'qualityId'}],
  ending:[{label:'关联关卡',ds:'level',ids:'levelIds'}],
  // 注意：note/book 的 topicIds 是「子表持有的数组外键」，属 fk 模式（linkMatch 内部吃数组）；
  // 而 ending 的 levelIds 是「父表持有的数组」，才用 ids 模式。二者方向相反，勿混。
  // 【S1.6】创作侧三表接入主题。此前只有 note/book/watch，主题反链永远看不到创作侧。
  // 【收藏合并】读物+影音已并为 collection → 主题反链只有一条「收藏」边（不再分读物/影音两条）。
  // 【2026-10-16】任务/行动两条边（三期·2026-10-13 加的）已删——用户要求卸掉行动/任务的主题子字段。
  topic:[{label:'笔记',ds:'note',fk:'topicIds'},{label:'收藏',ds:'collection',fk:'topicIds'},
         {label:'选题',ds:'idea',fk:'topicIds'},
         {label:'排期',ds:'mplan',fk:'topicIds'},{label:'数据',ds:'mstat',fk:'topicIds'},
         {label:'问答库',ds:'qa',fk:'topicIds'}],
  // 【S1.5】来源回溯反链：sourceIds 编码为 "类型:id"，走自定义匹配 sourceIdsMatch（非 linkMatch）
  // 【收藏合并】原 book/watch 两条边合并为一条 collection：同一批记录合并后不应在弹窗里出现
  // 「笔记 / 收藏 / 收藏」这种重复项。note 侧的 book+watch 两条同理收敛为一条。
  // ⚠️ 2026-10-11：原这两条里的 {label:'行动',ds:'action',via:'sourceIds'} 已随 action.sourceIds
  // 字段一起删除 —— sourceIds 由**子**（行动）持有，删掉子字段后这条边永远是空集（死边，必须删）。
  // 反向边方向性铁律仍然成立：sourceIds 由子持有 → 边只登记在父（collection/note）上。
  // 【v99】笔记的「来源」改为「关联图书馆」单选（子持 collectionId → 边登记在父 collection 侧）
  collection:[{label:'笔记',ds:'note',fk:'collectionId'},
        // 【v99】自反边语义随字段改名：refIds 是「参考文献」，反查出来的就是「引证文献」
        {label:'引证文献',ds:'collection',fk:'refIds'},
        {label:'问答库',ds:'qa',fk:'collectionIds'}],
  // 【v99】来源库 ← 收藏的「来源」多选（pubIds）
  source:[{label:'收藏',ds:'collection',fk:'pubIds'}],
  // ⚠️ 行动侧**不**登记反向边。sourceIds 由子（收藏/笔记/选题）持有，父不持有，
  // 因此「这本书带来了哪些行动」这类关系当前不存在；给 action 加边只会去找「父持有指向行动的外键」，
  // 永远为空集。给行动加反链只能靠真正的父持有数组型外键，当前没有这种关系。
  // 【Notion 移植·第一批】内容选题反链：笔记 / 收藏 均持 ideaIds 数组外键（fk 模式，linkMatch 内部吃数组）
  idea:[{label:'排期',ds:'mplan',fk:'ideaId'},
        {label:'笔记',ds:'note',fk:'ideaIds'},{label:'收藏',ds:'collection',fk:'ideaIds'},
        {label:'问答库',ds:'qa',fk:'ideaIds'}],
  // 【第二批·问答库】qa 侧只登记「笔记」一条入边：反向由 note.qaIds 持有（同 idea 侧的道理）。
  qa:[{label:'笔记',ds:'note',fk:'qaIds'}],
  // 【第三批·复盘】日报 / 月报 / 番茄钟 的反向边（一律「子持外键 → 边登记在父」）
  monthly:[{label:'任务',ds:'task',fk:'monthlyIds'},{label:'关卡',ds:'level',fk:'monthlyIds'}],
 yearly:[{label:'结局',ds:'ending',fk:'yearlyIds'}],
  daily:[{label:'行动',ds:'action',fk:'dailyIds'}],
  // ⚠️ 此前「action 侧不加边」只针对**已删 sourceIds** 的那两条死边（子字段被删 → 边永远为空集）。
  // 番茄钟是 action 的**真子表**：pomodoro.actionId 由子持有、父不持有，方向正确（同 task→action），
  // 因此这条边合法且必须加，与前一条铁律不冲突。
  action:[{label:'番茄钟',ds:'pomodoro',fk:'actionId'}],
  // 【第八批·第五回·2026-10-15】打卡侧回链：pomodoro.habitlogId 由子持有 → 边登记在 habitlog（父）。
  //   效果：打卡记录的详情面板能看到「关联的番茄钟」，与行动侧的 rollup（pomoMinutes）对称。
  habitlog:[{label:'番茄钟',ds:'pomodoro',fk:'habitlogId'}],
  mplan:[{label:'数据',ds:'mstat',fk:'mplanId'}],
  mediaplatform:[{label:'选题',ds:'idea',fk:'platformId'},{label:'排期',ds:'mplan',fk:'platformId'}]
};

// 【Rollup 通用器】按外键统计子项；linkMatch 内部同时吃单值与数组两种外键形态
// 【v99】引证文献：反查谁把我的记录写进了「参考文献」（refIds 含本 id 的收藏，排除自身与墓碑）
function citedByNames(id){
  return liveList('collection').filter(function(c){return c.id!==id&&linkMatch(c,'refIds',id)})
    .map(function(c){return recTitle('collection',c)});
}
function childrenOf(dsKey,fkField,parentId){
  return dsList(dsKey).filter(function(r){return linkMatch(r,fkField,parentId)});
}
function rollupCount(dsKey,fkField,parentId){return childrenOf(dsKey,fkField,parentId).length}


// v134：习惯累计打卡次数 / 达到截止次数后自动完成（状态=已完成才计入关卡进度）。
// 截止日期只作为时间目标，不自动改状态；完成与否仍由状态字段表达。
function habitLogCount(habitId){
  return liveRows(data.habit.logs).filter(function(l){return l&&l.habitId===habitId}).length;
}
function habitReachedTarget(h){
  var n=Number(h&&h.targetCount)||0;
  return n>0&&habitLogCount(h.id)>=n;
}
function maybeCompleteHabit(habitId){
  var h=findById(data.habit.defs,habitId);
  if(!h||isGone(h)||isAbandoned(h)||h.status==='已完成')return false;
  if(!habitReachedTarget(h))return false;
  h.status='已完成';
  touch(h);
  return true;
}
// 关卡统计：任务完成度 + 已完成的习惯（状态=已完成）；无任何项目时退化为状态折算。
function levelStats(levelId){
  var tasks=liveRows(data.dev.tasks).filter(function(t){return t.levelId===levelId});
  var habits=liveRows(data.habit.defs).filter(function(h){return h.levelId===levelId});
  var done=0,habitsDone=0;
  tasks.forEach(function(t){if(t.status==='已完成')done++});
  habits.forEach(function(h){if(h.status==='已完成')habitsDone++});
  var total=tasks.length+habits.length;
  var pct=total?Math.round((done+habitsDone)/total*100):statusPctOfLevel(levelId);
  return {tasks:tasks.length,done:done,habits:habits.length,habitsDone:habitsDone,pct:pct};
}
function statusPctOfLevel(levelId){
  var l=findById(data.level.items,levelId);if(!l)return 0;
  if(l.status==='done')return 100;if(l.status==='doing')return 50;return 0;
}
// 结局进度：关卡完成度为主；有属性门槛时，门槛达成率占 30% 权重
function endingProgress(e){
  var ids=(e&&e.levelIds)?e.levelIds:[];if(!isArr(ids))ids=[];
  var sum=0,n=0;
  ids.forEach(function(id){var l=findById(data.level.items,id);if(l){sum+=levelStats(id).pct;n++}});
  var levelPct=n?Math.round(sum/n):0;
  var reqs=(e&&e.qualityReqs)?e.qualityReqs:[];
  if(!isArr(reqs)||!reqs.length)return {total:n,pct:levelPct,reqs:0,reqHit:0};
  var hit=0;
  reqs.forEach(function(r){
    var q=findById(data.quality.items,r&&r.qualityId);
    if(q&&qualValue(q)>=Number((r&&r.threshold)||0))hit++;
  });
  var qpct=Math.round(hit/reqs.length*100);
  return {total:n,pct:Math.round(levelPct*0.7+qpct*0.3),reqs:reqs.length,reqHit:hit};
}
// 反链总数（供主题库「关联 N 项」列，避免引入新的汇总字段）
function backlinkCount(id){
  var p=findById(data.content.topics,id);if(!p)return 0;
  var n=0;n+=childrenOf('note','topicIds',id).length;n+=childrenOf('collection','topicIds',id).length;return n;
}
// 习惯连续天数：从今天（或昨天）向前数连续有打卡记录的天数
// 【2026-10-21】跳过墓碑（与 hasLogOn/hasLogToday 同一口径）：已删除的打卡不算连续，
//   否则「今天/昨天只有墓碑打卡」会得到 streak>0 却 hasLogToday=false 的矛盾。
function streakOf(habitId){
  var hb=null;
  data.habit.defs.forEach(function(x){if(!hb&&x.id===habitId)hb=x});
  if(!hb)return 0;
  var k=habitFreqInfo(hb);
  if(k.kind==='weeklyN')return weekStreakOf(hb,k.n);
  var set={};
  data.habit.logs.forEach(function(l){if(!isGone(l)&&l.habitId===habitId&&l.date)set[l.date]=true});
  var cur=todayStr();
  // 今天该做却没打：从昨天起算，保留「当前仍在延续」的连续数（与旧口径一致）
  if(habitDueOn(hb,cur)&&!set[cur])cur=addDays(cur,-1);
  var n=0,guard=0;
  while(guard++<3650){
    if(hb.startDate&&cur<hb.startDate)break;
    // 频率外的日子直接跳过：工作日习惯不会因为周末没打卡而断
    if(habitDueOn(hb,cur)){if(set[cur])n++;else break}
    cur=addDays(cur,-1);
  }
  return n;
}
// 【2026-10-21 本周习惯】「某习惯某天是否已打卡」的唯一判定：跳过墓碑（已删除的打卡不算）。
//   hasLogToday 复用它，保证「今日」与「本周矩阵」两处口径只有一个实现。
function hasLogOnFor(doc,habitId,date){
  var has=false;
  (((doc&&doc.habit&&doc.habit.logs)||[])).forEach(function(l){if(!isGone(l)&&l.habitId===habitId&&l.date===date)has=true});
  return has;
}
function hasLogOn(habitId,date){
  return hasLogOnFor(data,habitId,date);
}
function hasLogToday(habitId){return hasLogOn(habitId,todayStr())}
// 【v108】打卡只有「打没打」两态：档位/实际关机/券池/周统计全部移除。
function checkinHabit(habitId){
  if(!recordCreatable('habitlog')){toast('手机端此模块只读');return}   // 【S2.5】
  if(hasLogToday(habitId)){toast('今天已经打过卡了');return}
  data.habit.logs.push({id:uid(),habitId:habitId,date:todayStr(),value:'',note:''});
  var auto=maybeCompleteHabit(habitId);
  scheduleSave();refreshAll();
  toast(auto?'已打卡 · 习惯达到截止次数，已标记完成':'已打卡');
}
