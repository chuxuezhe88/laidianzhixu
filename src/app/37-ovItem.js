// ============================================================================

// —— 概览条单元：大数字 + 单位 + 小标签（可带一条进度条）——
function ovItem(label,value,unit,pct){
  var h='<div class="ov-item"><span class="ov-k">'+esc(label)+'</span>'
    +'<span class="ov-v">'+esc(value)+(unit?'<small>'+esc(unit)+'</small>':'')+'</span>';
  if(pct!=null){
    var w=Number(pct);if(isNaN(w))w=0;w=Math.max(0,Math.min(100,w));
    h+='<span class="ov-bar"><i style="width:'+w+'%"></i></span>';
  }
  return h+'</div>';
}
// 【2026-10-11 删待办数据集】原 todayDoneTotal()（沿用 data.today 的今日计划完成度）已删除。
// 仪表盘「今日进度 / 已完成」改由下面两个**任务到期口径**的派生函数供给（纯派生，不写回记录）。
// ⚠️ task 没有 .done 布尔字段，完成态存 status 字符串 → 一律走唯一判定 isDone('task',r)（见 DONE_MAP）。
// 今天到期 / 已逾期 且未完成的任务 —— 任务页侧区「今日到期任务」卡片与仪表盘共用这一条口径。

// 今日到期任务的完成度：分母＝今天到期/已逾期（含已完成），分子＝其中已完成。
function taskDueTotalFor(doc,t){
  t=t||todayStr();
  var due=liveRows(((doc&&doc.dev&&doc.dev.tasks)||[])).filter(function(x){return x.due&&x.due<=t});
  return {done:due.filter(function(x){return isDone('task',x)}).length,total:due.length};
}
function taskDueTotal(){
  return taskDueTotalFor(data,todayStr());
}
// 校准区「待补挂类型」：ORPHAN_SETS 各检查点里非空的类数（与校准区五视图同源）
function orphanKinds(){
  var n=0;
  orphanAll().forEach(function(g){if(g[1].length)n++});
  return n;
}
// —— 逐页概览条指标（全部由现有派生函数 / 现有字段推得，不新造口径）——
// 【第八批·第五回·2026-10-15】专注时长格式化（分钟 → 「X 分钟」/「X 小时 Y 分」）——
// 供 focus 概览卡与计时器区共用（口径唯一：全部按分钟数派生，无额外存储）。
function fmtFocusMin(min){
  var v=Math.max(0,Math.round(Number(min)||0));
  if(v<60)return v+' 分钟';
  var h=Math.floor(v/60),r=v%60;
  return h+' 小时'+(r?(' '+r+' 分'):'');
}
function overviewMetrics(pid){
  var t=todayStr(),ws=weekStart(),m=[];
  if(pid==='home'){                                     // 今日进度% · 已完成/总数 · 待处理事项 · 连续打卡
    var dt=taskDueTotal(),prog=dt.total?Math.round(dt.done/dt.total*100):0;
    var best=0;liveRows(data.habit.defs).forEach(function(hb){var s=streakOf(hb.id);if(s>best)best=s});
    m.push({k:'今日进度',v:String(prog),u:'%',pct:prog});
    m.push({k:'已完成',v:String(dt.done),u:' / '+dt.total});
    m.push({k:'待处理事项',v:String(homeDueTotal()),u:'项'});
    m.push({k:'连续打卡',v:String(best),u:'天'});
  }else if(pid==='review'){                             // 未关联项 · 待补挂类型 · 全链条目
    var chain=liveCount(data.level.items)+liveCount(data.dev.tasks)+liveCount(data.habit.defs)+liveCount(data.dev.actions)+liveCount(data.habit.logs);
    m.push({k:'未关联项',v:String(orphanCount()),u:'处'});
    m.push({k:'待补挂类型',v:String(orphanKinds()),u:'类'});
    m.push({k:'全链条目',v:String(chain),u:'条'});
  }else if(pid==='level'){                              // 关卡总数 · 进行中 · 已通关 · 平均进度%
    var lv=liveRows(data.level.items),doing=0,done=0,sum=0;
    lv.forEach(function(l){if(l.status==='doing')doing++;if(l.status==='done')done++;sum+=levelStats(l.id).pct});
    var avg=lv.length?Math.round(sum/lv.length):0;
    m.push({k:'关卡总数',v:String(lv.length),u:'个'});
    m.push({k:'进行中',v:String(doing),u:'个'});
    m.push({k:'已通关',v:String(done),u:'个'});
    m.push({k:'平均进度',v:String(avg),u:'%',pct:avg});
  }else if(pid==='task'){                               // 【第十一批】任务未完成 · 逾期任务 · 任务总数
    // 【2026-10-11 删待办数据集】原「待办」指标（data.today.filter）已删。
    // 【第十一批·2026-10-19】习惯两项（习惯数/当日打卡缺口）随习惯模块拆出，迁往 habit 分支；
    //   本页补「逾期任务 / 任务总数」，保持三条任务口径。
    var tks=liveRows(data.dev.tasks);
    var tkAll=tks.length;
    var tk=tks.filter(function(x){return x.status!=='已完成'}).length;
    var tkLate=tks.filter(function(x){return x.status!=='已完成'&&x.due&&x.due<t}).length;
    m.push({k:'任务未完成',v:String(tk),u:'条'});
    m.push({k:'逾期任务',v:String(tkLate),u:'条'});
    m.push({k:'任务总数',v:String(tkAll),u:'条'});
  }else if(pid==='habit'){                              // 【第十一批】习惯 · 今日已打卡 · 关联关卡
    // 与 checkin 页的三项（今日待打卡/打卡累计/习惯）有意区分：本页看「定义」的健康度。
    var hDone=0,hDue=0,hLv={},td=todayStr();
    var hActive=0;
    var hbs=liveRows(data.habit.defs);
    hbs.forEach(function(hb){
      if(hb.status==='已完成')return;
      hActive++;
      // 【v111】分母只算「今天该做」的习惯；非今日频率不再稀释打卡率。
      if(habitDueOn(hb,td)){hDue++;if(hasLogToday(hb.id))hDone++;}
      if(hb.levelId)hLv[hb.levelId]=1;
    });
    m.push({k:'习惯',v:String(hActive),u:'个'});
    m.push({k:'今日已打卡',v:hDone+' / '+hDue,u:'项'});
    m.push({k:'关联关卡',v:String(Object.keys(hLv).length),u:'个'});
  }else if(pid==='action'){                             // 今日待做行动 · 行动总数
    var aTodo=0;
    // 【行动状态合并·2026-10-13】口径与「今日」视图对齐：已完成/放弃（归档）与暂停（主动搁置）都不算「今日待做」。
    // （合并前该指标只排除 done，暂停仍被计入 —— 属于两处口径不一致，本次一并收齐。）
    var acts=liveRows(data.dev.actions);
    acts.forEach(function(a){if(isClosed(a))return;if(isPaused(a))return;aTodo++});
    // 【v110】打卡/习惯三项已随 v108 的「打卡视图迁入习惯页」一起移走：
    //   行动页只回答行动自己的两个数，习惯数在习惯页概览里（习惯 / 今日已打卡 / 关联关卡）。
    m.push({k:'今日待做行动',v:String(aTodo),u:'条'});
    m.push({k:'行动总数',v:String(acts.length),u:'条'});
  }else if(pid==='quality'){                            // 核心属性 · 属性总产出 · 最高档位 · 未挂属性关卡
    // 【素质 v2】「平均达成率」随 max 字段一起删除；档位取代达成率。
    var qs=liveRows(data.quality.items),tot=qualTotal();
    var qOrph=liveRows(data.level.items).filter(qualityMissing).length;
    m.push({k:'核心属性',v:String(qs.length),u:'项'});
    m.push({k:'属性总产出',v:String(tot),u:'分'});
    m.push({k:'最高档位',v:qualTopRank()});
    m.push({k:'未挂属性关卡',v:String(qOrph),u:'个'});
  }else if(pid==='achieve'){                            // 已解锁 · 未解锁 · 解锁率%
    var ac=liveRows(data.achieve.items),un=ac.filter(function(a){return !!a.unlocked}).length;
    var rate=ac.length?Math.round(un/ac.length*100):0;
    m.push({k:'已解锁',v:String(un),u:'个'});
    m.push({k:'未解锁',v:String(ac.length-un),u:'个'});
    m.push({k:'解锁率',v:String(rate),u:'%',pct:rate});
  }else if(pid==='focus'){                              // 【第八批·第五回】今日番茄 · 今日专注 · 总番茄 · 总专注
    var ft=todayStr(),fCntT=0,fMinT=0,fMinAll=0;
    var pomos=liveRows(data.report.pomodoro);
    pomos.forEach(function(x){
      var v=Number(x.minutes||0);fMinAll+=v;
      if(x.date===ft){fCntT++;fMinT+=v}
    });
    // 【素质 v2】今日番茄改为「X / 8」口径，超限时后缀标注（不出现 NaN）。
    m.push({k:'今日番茄',v:String(fCntT)+' / '+POMO_CAP,u:fCntT>POMO_CAP?'个（超限）':'个'});
    m.push({k:'今日专注',v:fmtFocusMin(fMinT)});
    m.push({k:'总番茄',v:String(pomos.length),u:'个'});
    m.push({k:'总专注',v:fmtFocusMin(fMinAll)});
  }else if(pid==='ending'){                             // 结局数 · 关联关卡数 · 平均进度%
    var en=liveRows(data.ending.items),lk=0,s3=0,n3=0;
    en.forEach(function(e){var pr=endingProgress(e);lk+=pr.total;if(pr.total){s3+=pr.pct;n3++}});
    m.push({k:'结局',v:String(en.length),u:'个'});
    m.push({k:'关联关卡',v:String(lk),u:'个'});
    m.push({k:'平均进度',v:String(n3?Math.round(s3/n3):0),u:'%'});
  }else if(pid==='library'){                            // 收藏数 · 类型数 · 已完成（读物+影音合并口径）
    var cl=liveRows(data.content.collection),kn2={};
    cl.forEach(function(x){if(x.kind)kn2[x.kind]=true});
    var cDone=cl.filter(function(x){return x.status==='已完成'}).length;
    m.push({k:'收藏',v:String(cl.length),u:'条'});
    m.push({k:'类型',v:String(Object.keys(kn2).length),u:'种'});
    m.push({k:'已完成',v:String(cDone),u:'项'});
  }else if(pid==='knowledge'){                          // 笔记数 · 已挂主题 · 未挂主题
    var no=liveRows(data.content.notes);
    var noOrphan=no.filter(function(x){return emptyArr(x.topicIds)}).length;
    m.push({k:'笔记',v:String(no.length),u:'篇'});
    m.push({k:'已挂主题',v:String(no.length-noOrphan),u:'篇'});
    m.push({k:'未挂主题',v:String(noOrphan),u:'篇'});
  }else if(pid==='qa'){                                 // 问答总数 · 本周新增 · 覆盖模型（按模型去重）
    var qq=liveRows(data.content.qa),qm={};
    qq.forEach(function(x){if(x.model)qm[x.model]=true});
    m.push({k:'问答总数',v:String(qq.length),u:'条'});
    m.push({k:'本周新增',v:String(qq.filter(function(x){return x.createdAt&&x.createdAt>=ws}).length),u:'条'});
    m.push({k:'覆盖模型',v:String(Object.keys(qm).length),u:'种'});
  }else if(pid==='report'){                             // 【v121】复盘概览与趋势同口径：打卡 / 任务 / 关卡
    var rw=reportSeries('week'),rlast=rw.buckets.length-1;
    m.push({k:'本周打卡',v:String(rw.series[0].done[rlast]||0),u:'次'});
    m.push({k:'本周完成任务',v:String(rw.series[3].done[rlast]||0),u:'条'});
    m.push({k:'本周通关',v:String(rw.series[4].done[rlast]||0),u:'个'});
  }else if(pid==='content'){                            // 主题数 · 已关联项 · 空主题数
    var tp=liveRows(data.content.topics),linked=0,empty=0;
    tp.forEach(function(x){var n=backlinkCount(x.id);linked+=n;if(!n)empty++});
    m.push({k:'主题',v:String(tp.length),u:'个'});
    m.push({k:'已关联项',v:String(linked),u:'项'});
    m.push({k:'空主题',v:String(empty),u:'个'});
  }else if(pid==='media'){                              // 平台数 · 选题数 · 待发布 · 本月已发布
    var ms=liveRows(data.media.schedule),mm=t.slice(0,7);
    var pend=ms.filter(function(x){return x.status==='待发布'}).length;
    var mpub=ms.filter(function(x){return x.status==='已发布'&&x.planAt&&String(x.planAt).slice(0,7)===mm}).length;
    m.push({k:'平台',v:String(liveCount(data.media.platforms)),u:'个'});
    m.push({k:'选题',v:String(liveCount(data.media.ideas)),u:'条'});
    m.push({k:'待发布',v:String(pend),u:'条'});
    m.push({k:'本月已发布',v:String(mpub),u:'篇'});
  }else if(pid==='settings'){                           // 记录总数 · 数据体积 · 存储模式 / 最近备份
    var rec=0;
    STRUCT.lists.forEach(function(k){rec+=liveCount(data[k])});
    Object.keys(STRUCT.groups).forEach(function(g){STRUCT.groups[g].forEach(function(k){rec+=liveCount(data[g][k])})});
    var bytes=0;try{bytes=JSON.stringify(data).length}catch(e){bytes=0}
    var last=store.lastSaved?((store.lastSaved.getMonth()+1)+'月'+store.lastSaved.getDate()+'日'):'—';
    m.push({k:'记录总数',v:String(rec),u:'条'});
    m.push({k:'数据体积',v:String(Math.max(1,Math.round(bytes/1024))),u:'KB'});
    m.push({k:'存储模式',v:(store.mode==='file'||store.mode==='host')?'数据文件':'浏览器'});
    m.push({k:'最近备份',v:last});
  }
  return m;
}
// 【第八批·第四回·2026-10-15】原「概览条」横排放在主区上方 → 全部页面挪到右侧侧区
//   （共 14 页都有，原仅 level/task/action 三页用户截图，扩为全部以保持一致）。
//   竖排 1×N：每行「指标名 …… 大数字」，最贴合侧区 320–440px 宽度。
function overviewStripHTML(p){
  // 首页已有自己的日条统计（完成/待处理/收集箱/习惯），不再重复渲染页级概览条；
  // 其余页面保持 v101 的「概览在栅格之前」口径。
  if(p&&p.id==='home')return '';
  var m=overviewMetrics(p.id);
  if(!m.length)return '';
  return '<div class="overview-strip">'+m.map(function(x){return ovItem(x.k,x.v,x.u,x.pct)}).join('')+'</div>';
}
// —— Section 卡片：标题 + 描述 + 右上角 action + 内容 ——
function secCard(o){
  o=o||{};
  return '<section class="sec-card">'
    +'<div class="sec-head"><div class="sec-tx"><h3>'+esc(o.title||'')+'</h3>'+(o.desc?'<p>'+esc(o.desc)+'</p>':'')+'</div>'
    +(o.action?('<div class="sec-action">'+o.action+'</div>'):'')
    +'</div>'
    +'<div class="sec-body">'+(o.body||'')+'</div>'
    +'</section>';
}
// —— 主体栅格：主区 + 侧区（侧区空则单列铺满）——
// 【第八批·第三回】cls='wide' → 侧区加宽到 440px。唯一用家是校准区：
//   全链总览是一张 6 列表格，塞进 320px 只能靠横向滚动看，等于没看。
function pageGridHTML(primary,aside,cls){
  var h='<div class="page-grid'+(aside?'':' no-aside')+(aside&&cls?(' '+cls):'')+'">';
  h+='<div class="page-primary">'+(primary||'')+'</div>';
  if(aside)h+='<aside class="page-aside">'+aside+'</aside>';
  return h+'</div>';
}
// 视图级说明文案（卡片描述位，避免与页头 desc 重复）
function viewDesc(p,v){
  var m={table:'列表视图，点击任意一行打开编辑',board:'看板视图，按状态分列推进',
    group:'按父项分组查看子项',timeline:'按目标时间排列',achieve:'成就墙：已解锁 / 未解锁',
    quality:'角色属性达成进度',topicBack:'查看每个主题被哪些内容引用',
    // 【第八批】orphan（原单视图）→ orphanSet（按数据集分列的未关联项分布）
    orphanSet:'本类数据集的关联断点分布，点击条目即可跳转补挂',
    progress:'结局 → 关卡 → 任务/习惯 → 行动/打卡 逐层统计',
    actToday:'今天该做的行动（已完成 / 暂停的不进）',
    dueTask:'今天到期与已逾期、尚未完成的任务',
    // 【2026-10-21】nearLevel 随视图删除；新增三视图的描述
    weekAction:'本周到期的未关闭行动，按截止日分组',
    todayCheckin:'今天每个习惯的打卡状态，可直接勾选',
    weekHabits:'本周 7 天 × 每个习惯的打卡矩阵',
    calendar:'月历：按主日期高亮，点某天看当天的明细（可点开编辑）',
    // 【第八批·第五回】番茄钟计时视图
    focus:'番茄计时（45 分钟）或正计时，结束后自动记一条；可先关联一个行动或打卡',
    // 【v73·记账】四个新渲染器的描述（卡片描述位，与页头 desc 不重复）
    billflow:'按日期倒序的流水，组头是当天收支小计，页头是当月合计',
    accountBal:'每个账户的当前余额（期初 + 全部账本收支，纯派生，不手填）',
    billstat:'当月按分类 / 账户 / 账本看钱花在哪，占比由流水现算',
    books:'账本列表：一个账本是一组流水的归属，不等于一个账户',
    custom:'数据与偏好设置'};
  return m[v.type]||'';
}
// 卡片右上角 action（v72 起语义**对调**：卡片头 = 直达本视图数据集的新建编辑器）
// 【v72·需求 B】页头与卡片头两个按钮真·对调，两处职责按「作用域」划分，不再重复：
//   · 页头（pageActionBtn）= **快速新增**（弹面板，可跨数据集选）—— 它的作用域是整页；
//   · 卡片头（本函数）  = **新建<本视图数据集>**（直达编辑器）—— 它的作用域是这一张卡 /
//     这一个视图的数据集，语义上就该贴在卡片上。
//   v71 及以前两者是反的：页头直达、卡片头弹面板 → 卡片头那个「快速新增」在任意视图里
//   都是同一颗按钮，等于没跟着上下文走；而页头先弹面板、再选类型、再填内容，是三次点击。
//   ⚠️ 对调后可预期代价：新建「具体某类记录」在页头多一次点击（先弹面板选类型）。
//     这是用户 2026-11-xx 明确选定的方案，不是遗漏。
function mainCardAction(p,v){
  if(v&&v.noNew)return '';                        // 【v73】声明了 noNew 的视图不出通用新建钮（本页有专用录入入口）
  if(p.id==='home')return '';                     // 仪表盘顶部已有「快速操作」条，卡片头不再挂钮
  var ds=pageDsOf(p,v);                           // 与页头同一份「本页该操作哪个数据集」口径
  if(!ds)return '';                               // 无 ds 的聚合视图（进度盘 / 设置 / 主题反查…）不出钮
  if(!recordCreatable(ds))return '';              // 【S2.5】手机端对只读模块隐藏「新建」
  var label=(SCHEMA[ds]?SCHEMA[ds].label:'记录');
  return '<button class="nt-tb" data-act="new" data-ds="'+ds+'">'+ic('plus')+' 新建'+esc(label)+'</button>';
}
// —— 侧区辅助卡片的内容构造器（全部复用现有派生函数，零新增口径）——
// —— 侧区装配：先放「概览」卡（14 页都有），再按页给 0–1 张辅助卡片（可空）——
// 【第八批·第四回·2026-10-15】概览条从主区上方挪到这里，14 页统一用同一份 overviewMetrics 派生口径。
function asideHTML(p,v){
  // 【v128】右侧辅助卡全部移除：概览已在主区顶部，侧卡只会压缩表格宽度。
  return '';
}
function vtabsHTML(p){
  var on=resolveViewKey(p);
  return '<div class="nt-vtabs">'+p.views.map(function(v){
    return '<div class="nt-vtab'+(v.key===on?' on':'')+'" data-vtab="'+v.key+'">'+esc(v.label)+'</div>';
  }).join('')+'</div>';
}
function pageSelHTML(p,v){
  if(!p.sel)return '';
  // 【滴答一期】sel 可为单对象或数组；只渲染「当前视图有该字段」的过滤条
  var sels=isArr(p.sel)?p.sel:[p.sel],pmap=ui.filter[p.id]||{},h='';
  sels.forEach(function(sl){
    if(v&&v.ds&&!sl.test&&!fieldByKey(v.ds,sl.key))return;
    var cur=pmap[sl.key]||'';
    h+='<select class="nt-tsel" data-pgfilter="'+esc(sl.key)+'"><option value="">'+esc(sl.label)+'</option>'
      +sl.opts().map(function(o){return '<option value="'+esc(o.value)+'"'+(o.value===cur?' selected':'')+'>'+esc(o.label)+'</option>'}).join('')+'</select>';
  });
  return h;
}
function toolbarHTML(p,v){
  var h='<div class="nt-tool'+(ui.mfilterOpen?' mfilter-open':'')+'"><div class="left">';
  // 【v120】页级筛选（全部关卡/全部类型）移到右侧「筛选」标签之后
  var fb=vfilterBarHTML(v,pageSelHTML(p,v));
  if(p.dnav){
    var d=ui.pdate[p.dnav]||todayStr();
    h+='<button class="nt-tb" data-act="dprev">‹</button><span class="hint">'+esc(fmtCN(d))+'</span><button class="nt-tb" data-act="dnext">›</button>';
    if(d!==todayStr())h+='<button class="nt-tb" data-act="dtoday">回到今天</button>';
  }
  // 【第八批】原 v.type==='today' 分支随「今天要处理」视图删除；带 ds 的视图一律走 rowsOf（含 view.filter）。
  if(v.ds){
    h+='<span class="hint">共 '+rowsOf(v).length+' 条</span>';
  }
  h+='</div>';
  // 【VIEWCFG】视图级分组/排序菜单。**只对白名单视图开放**（2026-10-11 action/actions；2026-10-13 扩 task/tasks）——
  // 全站35 个视图全开会组合爆炸，且很多视图（如身体数据只有几行）根本不适用。
  // 【2026-10-28】筛选组与「分组 / 排序」组之间加一条竖线：两组分别吸在两端，没有线时窄屏容易看混。
  //   线放在 .right 组**首位**（不放 .left 末尾 —— 两端对齐下那会贴在左组右边缘，读起来不像分组线）。
  //   ⚠️ 判断里必须同时要 fb 与 vcfgAllowed(v)：无 ds 的视图 vcfgBarHTML 返回空串，
  //      只判 fb 会留下一条孤立竖线（一票否决条件）。
  // 【v72·需求 A2】形态下拉插在「竖线之后、分组排序条之前」：
  //   顺序 = 形态 → 分组/排序，因为形态决定「这张视图长什么样」，是更粗的一层；
  //   而分组/排序只影响形态内部的排列。放在最后会让人以为它们是同一层的并列选项。
  //   ⚠️ 竖线条件 (fb&&vcfgAllowed(v)) **一字未改**：它的语义是「筛选组 vs 配置组」的分界，
  //      随形态条的加入而变会破坏既有断言与视觉规则（形态条自带 .vcfg-lab 前缀，不缺标签）。
  var mfn=vfilterAllowed(v)?vfilterCount(v):0;
  h+='<div class="right">'
    +'<span class="vfilter-wrap">'
      +'<span class="mfilter-head"><b>筛选</b><button class="nt-tb" data-act="mfilterclose">关闭</button></span>'
      +fb
      +'<button class="nt-new mfilter-done" data-act="mfilterclose">查看结果</button>'
    +'</span>'
    +'<button class="nt-tb mfilter-btn" data-act="mfilter">'+ic('filter')+' 筛选'+(mfn?(' · '+mfn):'')+'</button>'
    +((fb&&vcfgAllowed(v))?'<span class="vcfg-sep"></span>':'')+vcfgBarHTML(v)+'</div>'
    +(ui.mfilterOpen?'<div class="mfilter-back" data-act="mfilterclose"></div>':'');
  // ⚠️【第八批·第四回·2026-10-15】此处原为 return h;（**从未闭合最外层 div.nt-tool**）！
  //   后果：renderPage 里 vtabs + toolbar + body 三段拼接后，HTML 解析器把整个 bodyHTML 输出
  //   （command-strip / page-grid 等）**吞进 .nt-tool 内部**成为其 flex 子项；而 .nt-tool 是
  //   display:flex; justify-content:space-between; flex-wrap:wrap —— 只要「left+right+page-grid」
  //   总宽 ≤ 容器宽（如 1440px 窗口），三者就**不换行**，视觉上工具栏 / 概览 / 主卡被挤成一行错乱布局。
  //   这是长期潜伏的结构 bug，本回连同「概览条移侧区」一并修复。修复后：
  //   #ntPage 直属子元素恢复「page-header / nt-vtabs / nt-tool（仅工具栏）/ page-grid」四段式。
  //   ⚠️ 这条闭合必须保留（data.js 有断言守着），删掉即回到错乱布局。
  return h+'</div>';
}
// —— 闸门：凡有数据源（view.ds）的视图都开放分组/排序配置 ——
// 【第八批·第五回·2026-10-15】原白名单常量 VCFG_ALLOW（只开 action/actions + task/tasks，2026-10-13 定）
//   **整体删除**，改「全站放开」：排序经由 rowsOf 取数层统一生效（表格/分组/日历/看板/时间线/今日行动等
//   **全部消费方自动获得**，不是每个渲染器各接一遍）；分组由渲染器决定：tblHTML（表内分组头行）与
//   groupHTML（分组列表）支持渲染分组，其余列表型视图选分组不生效（用户明确知晓并接受的"字面全部"口径）。
//   无 ds 的面板类视图（progress 进度盘 / settings 三个 custom 视图）没有字段可
//   分组排序 → 不显示条（这是唯一的闸门条件）。
function vcfgAllowed(view){return !!view.ds&&view.type!=='reportstat'}   // 【v84】聚合视图没有列可配
// 【v90】哪些视图开放「列 / 字段」配置。
//   表格 = 列显隐 + 顺序（v77）；看板 / 画廊 = 卡片上显示哪些字段 + 顺序（v90）。
//   ⚠️ 别把日历、打卡加进来：日历一个格子里塞不下多字段，打卡是习惯卡网格，
//      它们加了也只有一颗**点了没反应**的按钮 —— 那正是 v77 当初把入口限制在表格的理由。
// 【v95】仪表盘三张列表视图也开放「字段」配置（与行动/任务的字段显隐 + 拖动排序同一套 VIEWCFG.cols）。
//   它们是只读聚合视图（actToday/dueTask/weekAction），未配置时由各自渲染器输出默认四件套。
var COL_CFG_TYPES={table:1,board:1,gallery:1,actToday:1,dueTask:1,weekAction:1};
function colCfgOn(view){return !!(view&&view.ds&&COL_CFG_TYPES[view.type])}
// 【v91】哪些视图的渲染器**真的消费** groupBy。只有三处：
//   · table    → tblHTML 渲染表内分组头行（.nt-grouprow，可折叠）
//   · board    → boardHTML 用它替换分列依据
//   其余类型（画廊/日历/时间线/各类聚合）都不分组 —— 在那里留一个"选了不生效"的下拉，
//   等于让用户以为功能坏了；这正是 v77 把「列」限制在表格、v90 又按类型开「字段」的同一条理由。
var GROUP_CFG_TYPES={table:1,board:1,gallery:1};
function groupCfgOn(view){return !!(view&&GROUP_CFG_TYPES[view.type])}
// —— 工具栏右侧的配置条：两个<select> + 一个「清除配置」按钮
// 【v78·拖拽排序】列配置面板：勾选显示、拖动左侧 ⠿ 调顺序。名称列恒在且不可取消。
//   为什么用绝对定位浮层而不是整块重排：重排会把下面的表格往下推，用户每勾一次都要重新找位置。
//
//   ⚠️ 排序只有拖拽一种方式，▲▼ 已按用户要求彻底删除（2026-11-12）。
//     键盘用户因此无法调序 —— 这是**明确接受的取舍**。
//     不要以 a11y 名义补回 ▲▼；要补就补键盘拖拽方案，而不是恢复按钮。
//
//   ⚠️ 行序必须是 cols 序（不是字段定义序）：否则列顺序变了面板行序不变，拖动看起来"没反应"。
function vcolsArrOf(view){
  var vc=vcfgOf(view);
  // 【v118】读出来的列序也按类别重排：面板行序 = 表格列序 = 卡片字段序
  return sortKeysByCat(view.ds,((vc.cols&&vc.cols.length)?vc.cols:(view.cols||[])).slice());
}
function commitVcols(view,arr,focusKey){
  var p=$('[data-vcols-panel]'),st=p?p.scrollTop:0;
  setVcfg(view,{cols:arr});
  var np=$('[data-vcols-panel]');
  if(!np)return;
  np.scrollTop=st;
  if(focusKey){var cb=np.querySelector('input[data-colkey="'+focusKey+'"]');if(cb&&cb.focus)cb.focus()}
}
function vcolsPanelHTML(view){
  var ds=view.ds,vc=vcfgOf(view);
  var shown=vcolsArrOf(view);
  var tk=titleKeyOf(ds);
  var isTbl=(view.type==='table');
  var groupKey=isTbl?'':((vc&&vc.groupBy)||view.boardBy||'');
  var all=dsFields(ds).filter(function(f){
    if(!f||!f.key||f.key===tk||(f.calc&&!f.sys))return false;
    if(f.type==='textarea'&&!isTbl)return false;
    if(groupKey&&f.key===groupKey)return false;
    return true;
  });
  var norm=all.filter(function(f){return !f.sys});
  var sysFields=all.filter(function(f){return !!f.sys});
  var h='<div class="vcols-pop" data-vcols-panel="1">';
  h+='<div class="hint" style="margin-bottom:6px">'
    +(isTbl?'勾选显示 · 顺序由字段类别固定，不可拖动':'勾选显示在卡片上 · 顺序由字段类别固定，不可拖动')+'</div>';
  h+='<label class="vcols-row lock"><input type="checkbox" checked disabled> '+(isTbl?'名称（必选）':'标题（必选）')+'</label>';
  FIELD_CATS.forEach(function(cat){
    if(cat[0]==='sys')return;
    var fs2=norm.filter(function(f){return fieldCatOf(ds,f)===cat[0]});
    if(!fs2.length)return;
    // 【v120】组内顺序也按统一分类比较器：核心组状态永远在前
    var ord=sortKeysByCat(ds,fs2.map(function(f){return f.key}));
    fs2=ord.map(function(k){return fieldByKey(ds,k)}).filter(Boolean);
    h+='<div class="vcols-cat">'+esc(cat[1])+'</div>';
    fs2.forEach(function(f){
      var on=shown.indexOf(f.key)>=0;
      h+='<div class="vcols-row'+(on?'':' dim')+'"'+(on?' data-vck="'+esc(f.key)+'"':'')+'>'
        +'<label><input type="checkbox" data-colkey="'+esc(f.key)+'"'+(on?' checked':'')+'> '+esc(f.label)+'</label></div>';
    });
    // 【v120】核心派生列固定在核心组末尾，不可隐藏
    (view.extra||[]).forEach(function(x){
      if(!x.core||cat[0]!=='core')return;
      h+='<div class="vcols-row lock"><label><input type="checkbox" checked disabled> '+esc(x.label)+'（固定）</label></div>';
    });
  });
  if(sysFields.length){
    var shownSys=sysFields.filter(function(f){return shown.indexOf(f.key)>=0});
    var sysOpen=(ui.vcolsSys==null)?shownSys.length>0:!!ui.vcolsSys;
    h+='<div class="vcols-row sec" data-act="vcolssys" title="展开/收起系统字段">'
      +'<span style="display:flex;align-items:center;gap:4px;flex:1;min-width:0">'+ic(sysOpen?'chev':'chevd')
      +' 系统字段（'+sysFields.length+'）</span></div>';
    if(sysOpen)sysFields.forEach(function(f){
      var on=shown.indexOf(f.key)>=0;
      h+='<div class="vcols-row dim"'+(on?' data-vck="'+esc(f.key)+'"':'')+'>'
        +'<label><input type="checkbox" data-colkey="'+esc(f.key)+'"'+(on?' checked':'')+'> '+esc(f.label)+'</label></div>';
    });
  }
  if(!isTbl&&vc&&vc.cols&&vc.cols.length){
    h+='<button class="nt-tb" data-act="vccolsclr" style="margin-top:8px">恢复默认字段</button>';
  }
  h+='</div>';
  return h;
}
//   为什么用绝对定位浮层而不是整块重排：重排会把下面的表格往下推，用户每勾一次都要重新找位置。

function vcfgBarHTML(view){
  if(!vcfgAllowed(view))return '';
  var vc=vcfgOf(view),ds=view.ds;
  var canGroup=groupCfgOn(view);
  var gk=canGroup?groupableKeys(ds):[],sk=sortableKeys(ds);
  // 【v117】画廊只按单值 select 分组（多值字段一卡多组，语义会打架）
  if(canGroup&&view.type==='gallery')gk=gk.filter(function(k){return boardOptsOK(ds,k)});
  var h='<div class="vcfg">';
  // 【v91】分组只给真会分组的类型（table / board）—— 其余视图没有这个下拉
  if(canGroup){
    h+='<span class="vcfg-lab">分组</span><select class="vcfg-sel'+(vc.groupBy?' on':'')+'" data-vcfg="groupBy">';
    h+='<option value="off"'+((!vc.groupBy)?' selected':'')+'>不分组</option>';
    gk.forEach(function(k){
      var f=fieldByKey(ds,k);
      h+='<option value="'+esc(k)+'"'+((vc.groupBy===k)?' selected':'')+'>'+esc(f?f.label:k)+'</option>';
    });
    h+='</select>';
  }
  h+='<span class="vcfg-lab">排序</span><select class="vcfg-sel'+(vc.sortBy?' on':'')+'" data-vcfg="sortBy">';
  h+='<option value="off"'+((!vc.sortBy)?' selected':'')+'>默认</option>';
  sk.forEach(function(k){
    var f=fieldByKey(ds,k);
    h+='<option value="'+esc(k)+'"'+((vc.sortBy===k)?' selected':'')+'>'+esc(f?f.label:k)+'</option>';
  });
  h+='</select>';
  // 方向切换：仅在选了排序字段时才有意义
  if(vc.sortBy){
    h+='<button class="vcfg-btn" data-act="vcgdir" title="切换升序/降序">'
      +(vc.sortDir==='desc'?'降序':'升序')+'</button>';
  }
  // 清除：把两项都复位（不是逐个 off，直接删键最干净）
  if(vc.groupBy||vc.sortBy)h+='<button class="vcfg-btn" data-act="vcgclear" title="恢复默认">清除</button>';
  // 【v104】用户要求：视图里的「列」统一叫「字段」——表格与看板/画廊共用一个按钮文案。
  //   日历、打卡仍不开放（见 colCfgOn 头注释）。
  if(colCfgOn(view)){
    h+='<button class="vcfg-btn'+(ui.vcols?' on':'')+'" data-act="vccols" title="选择显示哪些字段">字段</button>';
    if(ui.vcols)h+=vcolsPanelHTML(view);
  }
  h+='</div>';
  return h;
}
