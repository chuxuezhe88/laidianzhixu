// ============================================================================

// —— 三节制：第 2 节业务名（全站统一「<名词>+信息/设定/详情/内容/档案」）——
var SECT2={
  task:'任务信息',release:'关卡信息',
  action:'行动信息',habit:'习惯设置',habitlog:'打卡内容',
  level:'关卡信息',ending:'愿景描述',quality:'属性设定',achieve:'成就说明',
  collection:'收藏信息',note:'笔记内容',topic:'主题信息',
  idea:'选题内容',mplan:'排期信息',mstat:'数据记录',mediaplatform:'平台信息',qa:'问答信息',aimodel:'模型信息',
  daily:'日报内容',monthly:'月报内容',yearly:'年度复盘内容',pomodoro:'专注信息',
  // 【v71】周报 / 纪念日（三节制第 2 节的业务名）
  // 【v99】来源库
  source:'来源信息'};

// —— Rollup 登记表：父表 → 汇总行生成器（每个返回 [label, value] 数组）——
var ROLLUPS={
  level:function(r){var s=levelStats(r.id);return [['任务数',s.tasks],['任务完成',s.done],['习惯数',s.habits],['习惯完成',s.habitsDone],['进度',s.pct+'%']]},
  // 【行动状态合并·2026-10-13】行动完成态由 isDone('action') 唯一判定（原 x.done 布尔已删）
  task:function(r){var a=childrenOf('action','taskId',r.id),d=0;a.forEach(function(x){if(isDone('action',x))d++});return [['行动数',a.length],['已完成',d]]},
  habit:function(r){return [['连续天数',streakOf(r.id)+' 天'],['累计打卡',rollupCount('habitlog','habitId',r.id)]]},
  ending:function(r){var p=endingProgress(r);return [['关联关卡',p.total],['总进度',p.pct+'%'],['属性门槛',p.reqs?(p.reqHit+' / '+p.reqs):'—']]},
  // 【素质 v2】属性弹窗派生区：档位 / 总分 / 距下一档 / 关联关卡（全部纯派生）。
  quality:function(r){var v=qualValue(r),t=qualTierProgress(v);
    return [['档位',t.rank],['总分',v],['距下一档',t.top?'已满级':(qualNextGap(v)+' 分')],['关联关卡',qualLevelCount(r.id)]]},
  // 【第三批·番茄钟】行动 → 专注汇总（口径唯一走 pomoMinutes）
  action:function(r){return [['番茄钟',rollupCount('pomodoro','actionId',r.id)+' 个'],['专注时长',pomoMinutes(r.id)+' 分钟']]}
};

