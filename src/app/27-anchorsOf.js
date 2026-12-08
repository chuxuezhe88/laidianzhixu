// ============================================================================
// 【v108】原「档位 / 券池 / 周达标 / 阶梯」整段已删：作息模块删除后，绿/黄/红/灰
//   只剩手选壳子，没有自动判定来源；打卡改为二元（hasLogOn / streakOf 在 25-backlinks.js）。
// ============================================================================

// ============================================================================
// 【v111】习惯频率与「今天该不该做」：全部纯派生，不写日志。
//   freq 取值见 HABIT_FREQ；freqDays 存 ISO 星期（1=周一…7=周日），freqN/freqWeekN 为参数。
//   旧值 'weekly' 按每周 1 次兼容；'每天' 这类中文旧值也认。
// ============================================================================
function weekdayLabel(v){
  var s=String(v==null?'':v);
  for(var i=0;i<WEEKDAY_OPTS.length;i++){if(WEEKDAY_OPTS[i].value===s)return WEEKDAY_OPTS[i].label}
  return s;
}
function isoWeekday(dateStr){var d=parseDay(dateStr||todayStr()).getDay();return d===0?7:d}
function habitFreqInfo(hb){
  var f=String((hb&&hb.freq)||'daily');
  if(f==='每天'||f==='daily'||f==='')f='daily';
  else if(f==='每周'||f==='weekly')f='weeklyN';
  else if(['workday','weekend','custom','everyN','weeklyN','monthly'].indexOf(f)<0)f='daily';
  var raw=(f==='everyN')?hb.freqN:(f==='weeklyN'?hb.freqWeekN:null);
  var n=Math.round(Number(raw));
  if(!isFinite(n)||n<1)n=1;
  var days=(hb&&isArr(hb.freqDays))?hb.freqDays.map(function(x){return Number(x)}).filter(function(x){return x>=1&&x<=7}):[];
  return {kind:f,n:n,days:days};
}
function habitMonthDay(hb){return parseDay((hb&&hb.startDate)||todayStr()).getDate()}
function habitFreqText(hb){
  var k=habitFreqInfo(hb);
  if(k.kind==='workday')return '工作日';
  if(k.kind==='weekend')return '周末';
  if(k.kind==='custom')return k.days.length?k.days.map(weekdayLabel).join('、'):'未选星期';
  if(k.kind==='everyN')return '每隔 '+k.n+' 天';
  if(k.kind==='weeklyN')return '每周 '+k.n+' 次';
  if(k.kind==='monthly')return '每月 '+habitMonthDay(hb)+' 日';
  return '每天';
}
function habitWeekCount(habitId,ws){
  var n=0,we=addDays(ws,6);
  data.habit.logs.forEach(function(l){
    if(isGone(l)||l.habitId!==habitId||!l.date)return;
    if(l.date>=ws&&l.date<=we)n++;
  });
  return n;
}
function habitWeekGoal(hb){var k=habitFreqInfo(hb);return k.kind==='weeklyN'?k.n:0}
function habitQuotaText(hb){
  var goal=habitWeekGoal(hb);
  if(!goal)return '';
  return '本周 '+habitWeekCount(hb.id,weekStartOf(todayStr()))+'/'+goal;
}
function habitStreakUnit(hb){return habitFreqInfo(hb).kind==='weeklyN'?'周':'天'}
function habitDueOn(hb,dateStr){
  if(!hb)return false;
  if(hb.status==='已完成')return false;
  var t=dateStr||todayStr();
  if(hb.startDate&&t<hb.startDate)return false;          // 开始日之前不该做
  var k=habitFreqInfo(hb),iso=isoWeekday(t);
  if(k.kind==='daily')return true;
  if(k.kind==='workday')return iso<=5;
  if(k.kind==='weekend')return iso>=6;
  if(k.kind==='custom')return k.days.indexOf(iso)>=0;
  if(k.kind==='everyN'){
    var start=hb.startDate||t;
    var diff=Math.round((parseDay(t)-parseDay(start))/86400000);
    return diff>=0&&diff%k.n===0;
  }
  // 每周 N 次：本周做满就提前「今天不用再做」；没开始过的周也按剩余次数提醒。
  if(k.kind==='weeklyN')return habitWeekCount(hb.id,weekStartOf(t))<k.n;
  if(k.kind==='monthly'){
    var sd=parseDay(hb.startDate||t),td=parseDay(t);
    var dim=new Date(td.getFullYear(),td.getMonth()+1,0).getDate();
    return td.getDate()===Math.min(sd.getDate(),dim);
  }
  return true;
}
// 每周 N 次的连续周数：本周达标才算 1，否则归零（断了就断，与连续天数同一心智）。
function weekStreakOf(hb,goal){
  var ws=weekStartOf(todayStr()),n=0,guard=0;
  if(habitWeekCount(hb.id,ws)>=goal){n++;ws=addDays(ws,-7)}else return 0;
  while(guard++<520&&habitWeekCount(hb.id,ws)>=goal){n++;ws=addDays(ws,-7)}
  return n;
}

// 【一期·第四步 · 通用小工具】
function isArr(v){return Object.prototype.toString.call(v)==='[object Array]'}
function emptyArr(v){return !v||(isArr(v)&&!v.length)||v===''}
// 数组型外键 id → 名称（供 tags 字段在表格显示）
function fkName(key,id){
  if(key==='freqDays')return weekdayLabel(id);
  if(key==='topicIds')return topicName(id);
  if(key==='levelIds')return levelName(id);
  if(key==='achievementIds')return achieveName(id);
  if(key==='sourceIds')return collectionName(id);
  // 【v99】收藏的「来源」多选（pubIds）指向来源库；与上面的 sourceIds（选题灵感来源）是两件事
  if(key==='pubIds')return pubName(id);
  // 【S1.8】创作链真外键
  if(key==='ideaId')return ideaName(id);
  if(key==='mplanId')return mplanName(id);
  // 【Notion 移植·第一批】收藏/笔记 → 任务 / 内容选题 的 tags 字段名称解析
  if(key==='taskIds')return devTaskName(id);
  if(key==='ideaIds')return ideaName(id);
  // 【第二批·问答库】qa 的「关联图书馆」与 note 的「关联问答库」
  if(key==='collectionIds')return collectionName(id);
  if(key==='refIds')return collectionName(id);
  if(key==='qaIds')return qaName(id);
  // 【第三批·复盘】tags 字段名称解析
  if(key==='dailyIds')return dailyName(id);
  if(key==='monthlyIds')return monthlyName(id);
  return '';
}
// 临近目标日的关卡（含逾期；已通关的排除），按目标日升序
function nearLevels(days){
  var t=todayStr(),lim=addDays(t,days);
  return liveRows(data.level.items).filter(function(l){
    return l.status!=='done'&&l.targetDate&&l.targetDate<=lim;
  }).sort(function(a,b){return a.targetDate<b.targetDate?-1:(a.targetDate>b.targetDate?1:0)});
}
// 仪表盘徽标/概览统一口径：到期事项 + 临近关卡 + 习惯今日未打卡
function homeDueTotal(){
  return collectDue().length+nearLevels(7).length+liveRows(data.habit.defs).filter(function(hb){return !hasLogToday(hb.id)}).length;
}
// 校准区「未关联项」总数（供侧栏徽标）
// 【第八批】改为从 ORPHAN_SETS（五数据集检查点）派生，不再自带第二份清单。
// ⚠️ 旧实现末尾那句 qualityMissing 计数写在 return 之后 → 是**永不执行**的死代码，本次一并纠正。
function orphanCount(){
  var n=0;
  orphanAll().forEach(function(g){n+=g[1].length});
  return n;
}

// 【成就自动判定 · 跨表遍历】condType → 当前实测值
var ACHIEVE_COND=[
  {key:'关卡通关数',fn:function(){return data.level.items.filter(function(l){return l.status==='done'}).length}},
  {key:'关卡数',fn:function(){return data.level.items.length}},
  {key:'连续打卡',fn:function(){var m=0;data.habit.defs.forEach(function(h){var s=streakOf(h.id);if(s>m)m=s});return m}},
  {key:'打卡累计',fn:function(){return data.habit.logs.length}},
  {key:'任务完成数',fn:function(){return data.dev.tasks.filter(function(t){return t.status==='已完成'}).length}},
  // 【行动状态合并·2026-10-13】「行动完成数」走唯一判定 isDone('action')（原 a.done 布尔已删）
  {key:'行动完成数',fn:function(){return data.dev.actions.filter(function(a){return isDone('action',a)}).length}},
  {key:'习惯数',fn:function(){return data.habit.defs.filter(function(h){return h.status!=='已完成'}).length}},
  {key:'笔记数',fn:function(){return data.content.notes.length}},
  {key:'结局达成数',fn:function(){return data.ending.items.filter(function(e){return e.status==='已达成'}).length}}
];
function achieveValue(condType){
  var v=null;
  ACHIEVE_COND.forEach(function(c){if(c.key===condType)v=c.fn()});
  return v;
}
// 满足 condType + threshold → 自动置 unlocked + unlockTime（单调，不回转；返回是否有变更）
function evalAchieve(){
  var changed=false;
  data.achieve.items.forEach(function(a){
    if(!a||a.unlocked)return;
    var val=achieveValue(a.condType);
    if(val==null)return;
    var th=Number(a.threshold||0);
    if(th>0&&val>=th){a.unlocked=true;a.unlockTime=a.unlockTime||todayStr();changed=true}
  });
  return changed;
}

// 【角色属性 · 派生累加】纯派生、绝不写回记录：删掉任务/关卡，属性值自动回落。
// 归属规则：level.qualityId（关卡挂属性）→ 该关卡下的任务完成、关卡通关都计入该属性；习惯打卡不计分。
// 【第四批 · 素质口径】仅当挂接能解析到「现存属性」才算直挂；陈旧挂接（属性已删）→ 回落继承（不丢数、不静默吞掉）。
function qualTagOf(rec){
  var q=rec&&rec.qualityId;
  return (q&&findById(data.quality.items,q))?q:'';
}
function qualRaw(qualityId){
  var sum=0;
  // 【第四批·口径】①同一任务永远只计一次 ②直挂优先（计入所挂属性）③未直挂沿关卡继承
  // 【素质 v2】两条归属路径都保留；任务与关卡都要过「每日 8 番茄」门槛（creditOnDate）。
  childrenOf('level','qualityId',qualityId).forEach(function(l){
    if(isGone(l))return;   // 墓碑关卡（已删除）不计分、其下任务也不再继承计入
    childrenOf('task','levelId',l.id).forEach(function(t){
      if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;
    });
    if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))sum+=QUAL_WEIGHT.level;
  });
  // 直挂到本属性的已完成任务。⚠️ 上面第一段已用 !qualTagOf(t) 把「有直挂的任务」排除出继承计数，
  // 故这里**不会双计**：同一个任务要么因无直挂而计入其关卡的属性，要么因有直挂而计入所挂属性，二者互斥。
  data.dev.tasks.forEach(function(t){
    if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;
  });
  return sum;
}
// —— 每日行动力：1 条 pomodoro 记录 = 1 个番茄钟；只看 date；>8 才算超限（8 个仍计分）——
function pomoCountOn(date){
  if(!date)return 0;
  var n=0;
  data.report.pomodoro.forEach(function(p){if(p&&!isGone(p)&&p.date===date)n++});
  return n;
}
function dayOverCap(date){return pomoCountOn(date)>POMO_CAP}
// 完成日期为空 = 老数据 → 视为正常计分、不追溯；否则当天超限即不计分。
function creditOnDate(date){return !date||!dayOverCap(date)}

// —— 六档（D / C / B / A / S / S+）档位换算 ——
// 常量（QUAL_TIERS / QUAL_TIER_STEP）在文件顶部的常量区定义（须早于 SCHEMA / PAGES 求值）。
function qualTierIndex(v){var i=Math.floor(Math.max(0,Number(v)||0)/QUAL_TIER_STEP);return i>5?5:i}
function qualRank(v){return QUAL_TIERS[qualTierIndex(v)]}
// 距下一档还差多少分；S+ 已满级 → 0。
function qualNextGap(v){var i=qualTierIndex(v);return i>=5?0:(i+1)*QUAL_TIER_STEP-(Number(v)||0)}
// 当前档内进度：{idx,rank,cur,need,pct,top}。S+ → top=true、pct=100、need=0、cur=null。
function qualTierProgress(v){
  var n=Math.max(0,Number(v)||0),i=qualTierIndex(n);
  if(i>=5)return {idx:5,rank:'S+',cur:null,need:0,pct:100,top:true};
  var cur=n-i*QUAL_TIER_STEP;
  return {idx:i,rank:QUAL_TIERS[i],cur:cur,need:QUAL_TIER_STEP,pct:Math.round(cur/QUAL_TIER_STEP*100),top:false};
}
// 全部属性的总产出（纯派生展示值）。
function qualTotal(){var s=0;data.quality.items.forEach(function(q){s+=qualRaw(q.id)});return s}
// 全部属性里的最高档位（无属性 → '—'）。
function qualTopRank(){
  var best=-1;
  data.quality.items.forEach(function(q){var i=qualTierIndex(qualRaw(q.id));if(i>best)best=i});
  return best<0?'—':QUAL_TIERS[best];
}
// 【角色属性 · 缺失判定】唯一口径：未挂属性，或挂了但属性已不存在，都算「缺」。
// 供校准区 / 概览条 / 侧区共用，避免口径各写一份而漂移。
function qualityMissing(l){return !l||!l.qualityId||!findById(data.quality.items,l.qualityId)}
// 【素质 v2】无底分：属性值 = 纯派生产出（删记录即回落，绝不写回）。
function qualValue(q){return qualRaw(q?q.id:'')}
function qualLevelCount(qualityId){return childrenOf('level','qualityId',qualityId).filter(function(l){return !isGone(l)}).length}
function qualityName(id){var n='';data.quality.items.forEach(function(q){if(q.id===id)n=q.name});return n}

