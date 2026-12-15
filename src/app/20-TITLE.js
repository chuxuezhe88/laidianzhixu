var TITLE={task:'title',release:'version',
  idea:'title',mplan:'title',mstat:'title',mediaplatform:'name',
  level:'name',action:'name',habit:'name',achieve:'name',ending:'name',
  quality:'name',aimodel:'name',collection:'name',note:'title',topic:'name',qa:'title',source:'name',
  // 【第三批·复盘】月报有真标题字段
  // 【v71】周报有真标题字段；纪念日有真名称字段（两者都不进 TITLEFN）
  // 【v84】年报有真标题字段（同月报/周报）
  monthly:'title',yearly:'title'};
var TITLEFN={
 habitlog:function(r){var n=habitName(r.habitId);return (n||'打卡')+(r.date?(' · '+r.date):'')},
 // 【第三批·复盘】日报 / 番茄钟没有标题字段 → 由日期派生显示名（同 habitlog 的处理方式）
 daily:function(r){return '日报 · '+(r.date||'无日期')},
 pomodoro:function(r){return '番茄钟 · '+(r.date||'无日期')},
};
function recTitle(ds,r){
  if(TITLEFN[ds])return TITLEFN[ds](r);
  var f=TITLE[ds];
  if(!f)return '';
  var v=r[f];
  if(v==null||v==='')return ds==='mstat'||ds==='mplan'||ds==='idea'?'未命名':(f==='name'||f==='title'?'未命名':'');
  return v;
}

function pct1(x){return (Math.round(x*10)/10)+'%'}
function engage(x){var v=Number(x.views||0);if(!v)return 0;return (Number(x.likes||0)+Number(x.comments||0)+Number(x.shares||0))/v*100}
function mc(k,v,s){return '<div class="mcard"><p class="k">'+esc(k)+'</p><p class="v">'+esc(v)+'</p><p class="s">'+esc(s||'')+'</p></div>'}
// 【v109】行动倒计时（派生列，不落库）：有截止日走 cd；只有开始日则按「距开始」算；都没有给 —。
function actionCountdown(r){
  if(!r)return '—';
  if(r.dueDate)return cd(r.dueDate);
  if(r.startDate){
    var d=Math.round((parseDay(r.startDate)-parseDay(todayStr()))/86400000);
    if(d>0)return d+' 天后开始';
    if(d===0)return '今天开始';
    return '已开始 '+Math.abs(d)+' 天';
  }
  return '—';
}

// 【2026-10-11 删待办数据集】原 memoToPlan()（备忘转今日待办，push 到 data.today）连同
// 按钮（memoHTML 的 data-act="memotoplan"）与事件分支一起删除 —— 三处成套，缺一处即留死入口。
function publishPlan(id){
  var p=findById(data.media.schedule,id);if(!p)return;
  p.status='已发布';p.planAt=p.planAt||todayStr();touch(p);
  // 【S1.8】去重由 platformId+title 改为按 mplanId（真外键）。
  // 原写法是同一"脆弱假设"的第二处：靠标题字符串比对，改名即失效。
  var has=false;
  data.media.stats.forEach(function(s){if(s.mplanId===p.id)has=true});
  if(!has)data.media.stats.push(touch({id:uid(),mplanId:p.id,ideaId:p.ideaId||'',topicIds:(p.topicIds||[]).slice(),
    title:p.title,platformId:p.platformId,date:todayStr(),views:0,likes:0,comments:0,shares:0,fans:0}));
  scheduleSave();refreshAll();toast('已标记发布，去「数据复盘」补数据');
}

function collectDueFor(doc,t){
  t=t||todayStr();
  var lim=addDays(t,3),out=[];
  // 【2026-10-11 删待办/缺陷】原 today 分支与 bug 分支已删；key:'today' / key:'bug' 也不再产生。
  ((doc&&doc.dev&&doc.dev.tasks)||[]).forEach(function(x){if(!isGone(x)&&x.status!=='已完成'&&x.due&&x.due<=lim)out.push({key:'task',id:x.id,title:x.title,src:'开发工作',date:x.due})});
  ((doc&&doc.dev&&doc.dev.releases)||[]).forEach(function(x){if(!isGone(x)&&x.status!=='已发布'&&x.planDate&&x.planDate<=lim)out.push({key:'release',id:x.id,title:x.version+' 计划发布',src:'开发工作 · 版本',date:x.planDate})});
  ((doc&&doc.media&&doc.media.schedule)||[]).forEach(function(x){if(!isGone(x)&&x.status==='待发布'&&x.planAt&&x.planAt<=lim)out.push({key:'mplan',id:x.id,title:'发布：'+x.title,src:(mediaPlatName(x.platformId)||'自媒体'),date:x.planAt})});
  out.sort(function(a,b){return a.date<b.date?-1:(a.date>b.date?1:0)});
  return out;
}
function collectDue(){
  return collectDueFor(data,todayStr());
}
function completeDue(key,id){
  // 【S2.5】手机端写权限：任务可完成（status 白名单）；版本/排期等完成动作留在电脑端
  if(!fieldWritable(key==='mplan'?'mplan':key,'_done')){toast('手机端此操作请到电脑上完成');return}
  var over=false;   // 【素质 v2】本次完成是否落在「当日超 8 番茄」的日期上（超限 → 不计分）
  if(key==='task'){var b=findById(data.dev.tasks,id);if(b){if(taskCompleteBlocked(b))return;b.status='已完成';over=taskCompleteLink(b)}}
  else if(key==='release'){var d=findById(data.dev.releases,id);if(d)d.status='已发布'}
  else if(key==='mplan'){publishPlan(id);return}
  scheduleSave();refreshAll();
  toast(over?'今日已超 8 个番茄，本次完成不计分':'已处理');
}
function postponeDue(key,id){
  var t=addDays(todayStr(),1);
  if(key==='task'){var b=findById(data.dev.tasks,id);if(b)b.due=t}
  else if(key==='release'){var d=findById(data.dev.releases,id);if(d)d.planDate=t}
  else if(key==='mplan'){var m=findById(data.media.schedule,id);if(m)m.planAt=t}
  scheduleSave();refreshAll();toast('已顺延到明天');
}

STCOLOR.P0='red';STCOLOR.P1='warn';STCOLOR.P2='blue';
STCOLOR['严重']='red';STCOLOR['高']='red';STCOLOR['中']='warn';STCOLOR['低']='gray';
// 【一期·1.6】新增状态/稀有度/类型的着色
STCOLOR['已通关']='ok';STCOLOR['已达成']='ok';STCOLOR['在读']='warn';STCOLOR['读完']='ok';
STCOLOR['想读']='gray';STCOLOR['弃读']='gray';STCOLOR['展望']='gray';STCOLOR['已搁置']='gray';
STCOLOR['普通']='gray';STCOLOR['稀有']='blue';STCOLOR['史诗']='purple';STCOLOR['传说']='red';
STCOLOR['全部']='';STCOLOR['每天']='blue';STCOLOR['每周']='purple';
// 【行动状态合并·2026-10-13】原 STCOLOR['未完成']（旧行动行内派生文案）已随状态合并移除；
// '已完成'='ok' 的首行声明仍在（STCOLOR 定义处），行动五态着色也在定义处统一登记。

// 【一期·1.6】导航重排：13 项。group:'' 为仪表盘（不分组），其余分「成长/角色/内容/系统」四组。
// 页面 id 尽量沿用旧 key（home/level/task/action/quality/achieve/ending/library/knowledge/content/media/settings/review）。
// 原「今日计划 plan」曾并入「任务&习惯」的「待办」视图与「行动&打卡」的「今日」视图；
// 2026-10-11 用户要求删除待办/缺陷两个数据集，「待办」视图随之移除，plan 口径只剩 action 页的「今日」视图。
var PAGES=[
// 【2026-10-15 第八批·仪表盘重排】原 4 视图（今天要处理 / 角色状态 / 快速备忘 / 摘要卡）改为：
//   ① 删除「今天要处理」（todayHTML 三段聚合：到期事项 + 关卡倒计时 + 未打卡）——与新增的②③重复，
//      用户确认「整个删除该视图」；
//   ② 删除「快速备忘」（memo 视图）；随后用户追加要求「连数据一起删」→ memo 数据集整套移除（见 STRUCT.lists 注释）。
//   ③ 删除「摘要卡」（summary 视图）；
//   ④ 新增 今日行动（与行动页同型，复制）· 今日到期任务（自任务页侧卡移入）· 临近目标日（自关卡页侧卡移入，日期标红）。
// 【2026-10-21 仪表盘 5 视图】删除「临近目标日」（nearLevel）——它只重复关卡页的倒计时；
//   改为「今日行动 / 今日到期任务 / 本周行动 / 今日打卡 / 本周习惯」：
//   前两者仍是可编辑的记录列表；后三者是只读聚合视图（**不挂 ds**，避免抢走 pageForDs('habitlog'/'habit')
//   的归属页 —— 打卡归属页仍是 checkin/logs、习惯归属页仍是 habit/habits）。
// ⚠️ 带 ds + filter 的视图（acttoday / taskdue / weekact）工具栏「共 N 条」与渲染器共用 rowsOf(view)，口径唯一。
{id:'home',label:'仪表盘',icon:'home',group:'',eyebrow:'今天',desc:'捕获、执行与汇总今天要处理的事',views:[
  {key:'acttoday',label:'今日行动',type:'actToday',ds:'action',filter:function(r){return actTodayFilter(r)},
    // 【2026-10-21】默认排序：截止日升序（逾期最早 → 今天 → 未来 → 无日期最后）。
    //   ⚠️ 只做默认值：rowsOf 里 VCFG 的 sortBy 分支先于 view.sortFn，用户显式选排序仍覆盖本处。
    sortFn:function(a,b){var x=a.dueDate||'9999',y=b.dueDate||'9999';return x<y?-1:(x>y?1:0)},
    // 【第九批·第一回·2026-10-16】⚠️ 这里是 pageForDs('action') 命中的首个视图——全局「新建」与 newRecForDs
    //   都从这里取 newDef，故行动默认值「状态=待办」必须在本处生效（漏此处＝全局新建不带默认值）。
    newDef:function(){return{status:'待办'}}},
  {key:'taskdue',label:'今日到期任务',type:'dueTask',ds:'task',
    filter:function(r){var td=todayStr();return !!r.due&&r.due<=td&&!isDone('task',r)},
    sortFn:function(a,b){var x=a.due||'9999',y=b.due||'9999';return x<y?-1:(x>y?1:0)}},
  // 【2026-10-21】本周行动：只取 dueDate 落在本周（周一至周日）的未关闭行动（过滤见 weekActionFilter）。
  {key:'weekact',label:'本周行动',type:'weekAction',ds:'action',filter:function(r){return weekActionFilter(r)}},
  // 【2026-10-21】今日打卡：只读聚合（不挂 ds）——勾选写 habit.logs，归属页仍是 checkin/logs。
  {key:'todaycheck',label:'今日打卡',type:'todayCheckin'},
  // 【2026-10-21】本周习惯：只读聚合（不挂 ds）——7 天 × 习惯的打卡矩阵，全部纯派生。
  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},

{id:'action',label:'行动',icon:'clock',group:'成长',eyebrow:'任务下的一步',desc:'行动＝任务下的一步',
  // 【2026-10-16】原「全部主题」页级过滤条（sel）随行动的主题字段一并删除——本页现无页级过滤条。
  // 【第九批·第二回·2026-10-16】原页名「行动&打卡」拆分：打卡侧（logs 视图）移入独立「打卡」页（checkin，
  //   见下方）——本页只管行动；日历保留 v52 的合并口径（打卡+行动）作为综合时间轴。
  views:[
  {key:'act_tbl',label:'表格',type:'table',ds:'action',check:true,
    // 【v103】默认列不再带 completedAt / dailyIds（系统自动写入，默认隐藏；要去列面板底部「系统字段」里勾）
    // 【v109】顺序 = 弹窗顺序：状态/优先级/类型/开始日/截止日/所属任务/角色素质/备注；末尾追加派生列「倒计时」
    cols:['status','priority','kind','startDate','dueDate','taskId','qualityId','note'],
    // 【v120】倒计时归核心组：固定在状态/优先级之后
    extra:[{label:'倒计时',core:true,get:function(r){return actionCountdown(r)}}],
    newDef:function(){return{taskId:'',startDate:todayStr(),status:'待办'}}},
  {key:'act_brd',label:'看板',type:'board',ds:'action',boardBy:'status',advance:'action',
    newDef:function(){return{taskId:'',startDate:todayStr(),status:'待办'}}},
  {key:'act_gal',label:'画廊',type:'gallery',ds:'action'}]},

// 【第九批·第二回·2026-10-16】从「行动&打卡」拆出的独立「打卡」模块：
//   ① 原 logs 视图（打卡列表 + 顶部「今日待打卡」勾选区）从行动页迁入；
//   ② 打卡日历（纯打卡，v43 的口径）——月历网格看「哪天打了卡」。
// 【v77·A】原独立「打卡」页已并入「行动」页（views 里那条 logs）。
//   并入理由：两页回答同一个问题（今天做了什么），分页只会让人来回切。
//   深链兼容：page id 'checkin' 已登记进 PAGE_ALIAS → 侧栏渲染隐藏锚点 → 原生 querySelector 照旧命中。

// 【第八批·第五回·2026-10-15】新增「番茄钟」独立模块（原复盘页的 pomo 表格视图已移走，见上方 report 页）：
//   ① 真计时器（番茄计时 45 分钟 / 正计时 两模式；开始/暂停/继续/结束；结束自动记一条）；
//   ② 记录可关联行动或打卡（actionId / habitlogId，回链边各自登记在 BACKLINKS.action / .habitlog）；
//   ③ 「概览」侧卡由 overviewMetrics('focus') 提供：今日番茄 / 今日专注 / 总番茄 / 总专注。
//   计时状态存 ui.fc（内存态）+ localStorage wb_xiren_focus_v1（刷新可续，见 fcState/fcPersist）。
{id:'focus',label:'专注',icon:'timer',group:'成长',eyebrow:'专注',desc:'专注计时与记录：番茄计时 / 正计时，可关联行动或打卡',views:[
  // ⚠️ timer 虽为计时器界面，仍需 newDef：viewForDs('pomodoro') 取全站**首个**匹配视图 =
  //    本视图 → 它是弹窗/新建的"代表视图"，无 newDef 时新建记录会缺 date（required）。
  {key:'timer',label:'番茄钟',type:'focus',ds:'pomodoro',newDef:function(){return{date:todayStr()}}},
  {key:'stats',label:'统计图表',type:'focusstat',ds:'pomodoro'},
  {key:'logs',label:'记录表格',type:'table',ds:'pomodoro',cols:['date','startAt','minutes','actionId','habitlogId','note'],
    newDef:function(){return{date:todayStr()}}}]},

// 【2026-10-11 · 用户要求删除「待办」与「缺陷」两个数据集】本页原 4 视图
// （待办 todo/ds:todayitem · 任务 tasks · 缺陷 bugs/ds:bug · 习惯 habits）现只剩 2 个：
// 任务 tasks 与 习惯 habits。视图 keys 保持原字面量不变，老用户 ui.tab.task 指向被删 key 时
// 由 resolveViewKey(p) 兜底回落 p.views[0]（即 tasks），不会白屏。
{id:'task',label:'任务',icon:'check',group:'成长',eyebrow:'关卡的子项',desc:'任务＝关卡下要交付的结果',
  // 【滴答一期·2026-10-13】页级过滤条支持**多维度**：关卡 + 类型同时生效（引擎见 rowsOf / toolbarHTML）。
  // 【第十一批·2026-10-19】「任务&习惯」拆分：习惯视图迁往独立「习惯」页（见 action 页之后的 habit 页）——
  //   本页过滤条只管 task，两个维度在 task 上都存在，不再需要「字段闸门兜底」的说明。
  // 【2026-10-16】原「全部主题」过滤条（topicIds）随任务的主题字段一并删除。
  // 【2026-10-28】「全部类型」的候选改走 kindFilterOpts = 共用池 ∪ 记录里的历史自由值
  //   （与视图筛选条同源）。原 kindOptsOf 只读池 → 池外的历史值在任务页永远筛不到。
  //   key 仍是 'kind'（pageSelKeys 靠 key 去重，改了会让本页冒出第 2 个类型下拉）；
  //   只读不写，不碰 data.settings.levelKinds。
  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}},
       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}],
  views:[
  // 【2026-10-27】表格已含 levelId（所属关卡列）/status/priority/due，只补缺的「类型」列 ——
  //   不重复渲染第二遍（需求：已有就保持，只补缺的）。
  {key:'tsk_tbl',label:'任务',type:'table',ds:'task',cols:['status','levelId','priority','kind','startDate','due'],check:true,
    // 【滴答一期】行内子行动：任务行展开后缩进显示该任务的行动（可就地勾选 / 回车速建，展开态存 ui.expand）
    subrows:{ds:'action',fk:'taskId'},
    extra:[{label:'倒计时',core:true,get:function(r){return cd(r.due)}},
      // 【第三批】子行动完成度进度条；无子项输出 — 占位（不画 0% 空条，避免与"真的 0/0"混淆）
      {label:'行动进度',html:function(r){
        var acts=childrenOf('action','taskId',r.id),n=acts.length,d=0;
        acts.forEach(function(a){if(isDone('action',a))d++});
        if(!n)return '<span class="muted">—</span>';
        var p=Math.round(d/n*100);
        return barHTML(p)+' '+d+' / '+n;
      }}],
    newDef:function(){return{}}},
  // 【2026-10-13 用户要求】新增两个任务视图：
  //  · 看板：按状态三列（待开始/进行中/已完成），卡片可「推进到 X」（advance:'task' → TASK_NEXT 链）；
  //  · 时间线：按截止日（due）升序，空值恒最后；逾期红/今天蓝着色，行点击开面板。
  {key:'tsk_brd',label:'看板',type:'board',ds:'task',boardBy:'status',advance:'task',
    newDef:function(){return{}}},
// 【第八批·第三回】任务日历：按**截止日**（due）落格 —— 时间线是「一条按日期排的流水」，
  //   日历是「一个月里哪天压了几个截止日」。同一字段两种视角，共用 rowsOf 口径（页级过滤同样生效）。
  {key:'tsk_gal',label:'画廊',type:'gallery',ds:'task'}]},

// 【第十一批·2026-10-19】「任务&习惯」拆分为两个模块：习惯从任务页迁出，成为独立「习惯」页。
//   ① 原 task/habits 视图（表格 + 连续天数 + 今日打卡状态）整体迁入，键仍为 habits；
//   ② 弹窗白名单 sections 随视图一起迁入 —— viewForDs('habit') 仍命中本视图，习惯弹窗三节结构不变；
//   ③ 本页只管**习惯定义**；打卡记录在「打卡」页（checkin），两处不重复造入口。
//   导航位置：「任务」之后、「作息」之前（成长组）；成长组顺序＝行动 → 打卡 → 番茄钟 → 任务 → 习惯 → 作息 → 关卡 → 复盘 → 校准区。
{id:'habit',label:'习惯',icon:'dumb',group:'成长',eyebrow:'要持续的日常',desc:'习惯＝关卡下要持续的日常；打卡在本页「打卡」视图',
  // 习惯没有 kind → 本页只保留「关卡」一维过滤（页级过滤条按字段闸门渲染）
  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}}],
  views:[
  // 【v115】默认视图改成滴答式清单：图标/名称/本周进度点/连续/圆圈打卡；表格保留为第二个视图。
  {key:'hab_tbl',label:'习惯',type:'habitList',ds:'habit',newDef:function(){return{freq:'daily',startDate:todayStr()}}},
  {key:'hab_tbl2',label:'表格',type:'table',ds:'habit',cols:['levelId','freq'],
    extra:[{label:'连续',get:function(r){return streakOf(r.id)+' '+habitStreakUnit(r)}},
      {label:'今日',html:function(r){
        var k=habitFreqInfo(r),q=habitQuotaText(r);
        if(r.status==='已完成')return '<span class="pill ok">已完成</span>';
        if(k.kind==='weeklyN'&&habitWeekCount(r.id,weekStartOf(todayStr()))>=k.n)return '<span class="pill ok">本周完成</span>';
        if(!habitDueOn(r,todayStr()))return '<span class="muted">—</span>';
        if(hasLogToday(r.id))return '<span class="pill ok">已打卡</span>';
        return (q?('<span class="meta" style="margin-right:6px">'+esc(q)+'</span>'):'')+
          '<button class="nt-tb" data-act="checkin" data-habit="'+r.id+'" style="color:var(--green)">打卡</button>';
      }}],
    newDef:function(){return{freq:'daily',startDate:todayStr()}}},
  {key:'hab_gal',label:'画廊',type:'gallery',ds:'habit'}]},


{id:'level',label:'关卡',icon:'game',group:'成长',eyebrow:'成长阶段',desc:'成长阶段：把目标拆成一关一关地推进（规划 / 进行中 / 已通关）',views:[
  {key:'lvl_tbl',label:'列表',type:'table',ds:'level',cols:['status','priority','startDate','targetDate','endingId','qualityId'],
    extra:[{label:'任务',get:function(r){return levelStats(r.id).done+' / '+levelStats(r.id).tasks}},
      {label:'剩余时间',get:function(r){return cd(r.targetDate)}},
      // 【第三批】进度条显示变体：pct 走 barHTML（0-100 钳制在 helper 内）
      {label:'进度',html:function(r){var p=levelStats(r.id).pct;return barHTML(p)+' '+p+'%'}}],
    newDef:function(){return{startDate:todayStr()}}},
  {key:'lvl_brd',label:'看板',type:'board',ds:'level',boardBy:'status',advance:'level',
    newDef:function(){return{startDate:todayStr(),endingId:''}},
    sections:[{title:'进度与统计',kind:'derived'},
      {title:'关卡信息',kind:'base',fields:['name','status','priority','kind','startDate','targetDate','endingId','qualityId','note','achievedAt','monthlyIds']},
      // 【S1.2】updatedAt/deletedAt 是记录身份元数据，不进弹窗（用户在界面上不该看到时间戳）
      // ⚠️ 本白名单是全站仅有的 2 处之一；另一处是 task/habit（下方）。改 SCHEMA 后必须同步复核。
      {title:'关联',kind:'links'}]},
  {key:'lvl_gal',label:'画廊',type:'gallery',ds:'level'},
]},

{id:'report',label:'复盘',icon:'chart',group:'成长',eyebrow:'日 / 周 / 月 / 年记录',desc:'日报 / 月报 / 年报 / 趋势：每天的记录、每月的复盘、每年的回看，以及五条趋势曲线',views:[
  {key:'daily',label:'日报',type:'table',ds:'daily',cols:['date','summary'],newDef:function(){return{date:todayStr()}}},
    {key:'monthly',label:'月报',type:'table',ds:'monthly',cols:['month','summary'],newDef:function(){return{month:todayStr().slice(0,7)}}},
  {key:'yearly',label:'年报',type:'table',ds:'yearly',cols:['year','summary'],
    newDef:function(){var y=todayStr().slice(0,4);return{title:y+' 年度复盘',year:y}}},
  // 无 ds 的聚合视图：noNew 必加 —— pageDsOf 会在 ds 为空时回落到本页首个 ds，
  //   否则这张卡的头部会冒出「新建 日报」（用户在地铁上点过一次就被坑到）
  {key:'rtrend',label:'趋势',type:'reportstat',noNew:true}]},
{id:'review',label:'校准区',icon:'sort',group:'',eyebrow:'关联校准',desc:'关联校准：按数据集看「未关联项」断在哪，再看全链总览与进度盘',views:[
  {key:'olv',label:'关卡',type:'orphanSet',ds:'level'},
  {key:'otk',label:'任务',type:'orphanSet',ds:'task'},
  {key:'ohb',label:'习惯',type:'orphanSet',ds:'habit'},
  {key:'oac',label:'行动',type:'orphanSet',ds:'action'},
  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},
  // 【第八批·第三回·2026-10-15】「全链总览」从视图标签条**移到右侧侧区常驻卡片**（见 asideHTML 的 review 分支）：
  //   它是「结局 → 关卡 → 任务/习惯 → 行动」的一条横向总览，与左列五个「按数据集查断点」的视图不是同一维度；
  //   放在标签条里等于让人在「查哪类断点」和「看全链」之间来回切，而侧区常驻则可与任一断点视图对照着看。
  {key:'prog',label:'进度盘',type:'progress'}]},

// 【第八批·2026-10-15】删除「身体数据」子模块：视图 + SCHEMA.fitbody + STRUCT.groups.fitness
// 三处成套删除（顺序见「删除数据集铁律」），种子/概览/侧区/同步类型同步清干净。本页只剩属性面板。
{id:'quality',label:'角色属性',icon:'star',group:'角色',eyebrow:'角色面板',
  // 文案里的分值与档差一律引用常量（QUAL_WEIGHT / QUAL_TIER_STEP），不在 UI 层写死数字。
  desc:'核心属性：任务 '+QUAL_WEIGHT.task+' 分 + 关卡 '+QUAL_WEIGHT.level+' 分自动累加，每 '+QUAL_TIER_STEP+' 分一档',views:[
  // 【第八批·第三回】增设表格视图：属性面板是「一张张卡 + 进度条」，看单个属性很直观，
  //   但**横向对比**（哪条属性产出最多、哪条离下一档最近）没处看。表格补的就是这个视角。
  //   ⚠️ 派生列（档位 / 总分 / 距下一档 / 关联关卡）一律走 qualValue/qualTierProgress/qualNextGap
  //      —— 与属性面板同源，不新造口径。
  {key:'qua_tbl',label:'列表',type:'table',ds:'quality',cols:['source'],
    extra:[{label:'档位',get:function(r){return qualTierProgress(qualValue(r)).rank}},
      {label:'总分',get:function(r){return qualValue(r)}},
      {label:'距下一档',get:function(r){var v=qualValue(r);return qualTierProgress(v).top?'已满级':(qualNextGap(v)+' 分')}},
      {label:'关联关卡',get:function(r){return qualLevelCount(r.id)+' 个'}}],
    newDef:function(){return{source:'由任务 / 关卡产出自动累加'}}},
  {key:'qua_brd',label:'看板',type:'board',ds:'quality',boardBy:'kind'},
  {key:'qua_gal',label:'画廊',type:'gallery',ds:'quality'},
]},

{id:'achieve',label:'角色成就',icon:'star',group:'角色',eyebrow:'成就墙',desc:'成就墙：已解锁 / 未解锁',views:[
  // 【v103】unlockTime 是系统写入 → 默认不显示（unlocked 属「状态结论」，保留为默认列）
  {key:'ach_tbl',label:'列表',type:'table',ds:'achieve',cols:['rarity','unlocked'],
    newDef:function(){return{unlocked:false}}},
  {key:'ach_brd',label:'看板',type:'board',ds:'achieve',boardBy:'rarity'},
  {key:'ach_gal',label:'画廊',type:'gallery',ds:'achieve',
    // 【v85】稀有度原来只在成就墙里，墙删了 → 改成画廊卡片的声明式钩子。
    cardMeta:function(r){return '<span class="pill">'+esc(String(r.rarity||'未定'))+'</span>'},
    cardDim:function(r){return !r.unlocked}},
]},

{id:'ending',label:'角色结局',icon:'brief',group:'角色',eyebrow:'人生愿景',desc:'人生愿景，关联关卡 + 成就',views:[
  {key:'end_tbl',label:'列表',type:'table',ds:'ending',check:true,cols:['status','year','priority','qualityReqs'],
    extra:[{label:'关联关卡',get:function(r){return endingProgress(r).total}},
      {label:'属性门槛',get:function(r){var p=endingProgress(r);return p.reqs?(p.reqHit+' / '+p.reqs):'—'}},
      // 【第三批】进度条显示变体
      {label:'进度',html:function(r){var p=endingProgress(r).pct;return barHTML(p)+' '+p+'%'}}],
    newDef:function(){return{}}},
  {key:'end_brd',label:'看板',type:'board',ds:'ending',boardBy:'status',
    newDef:function(){return{}}},
  {key:'end_gal',label:'画廊',type:'gallery',ds:'ending'},
]},

{id:'library',label:'图书馆',icon:'game',group:'内容',eyebrow:'影音与读物',desc:'读物与影音番剧合并为一个收藏表，类型可自扩展',views:[
  {key:'lib_tbl',label:'全部收藏',type:'table',ds:'collection',check:true,cols:['status','kind','total','done','rating','author','year'],
    // 【v99】进度条列：total≤0 时不画空条（显示 —），与详情里的 calc「进度」共用 progressPct
    extra:[{label:'进度',html:function(r){
      var pct=progressPct(r.done,r.total);
      if(pct==null)return '<span class="muted">—</span>';
      return barHTML(pct)+' '+Number(r.done||0)+' / '+Number(r.total||0);
    }}],
    newDef:function(){return{}}},
  {key:'lib_brd',label:'看板',type:'board',ds:'collection',boardBy:'status'},
  {key:'lib_gal',label:'画廊',type:'gallery',ds:'collection'},
]},

// 【v99】来源库页面：出版社 / 期刊 / 公众号。收藏的「来源」多选指向它，所以需要一张能分组/统计的表。
{id:'source',label:'来源',icon:'tag',group:'内容',eyebrow:'出版与出处',desc:'出版社 / 期刊 / 公众号：收藏与笔记的出处清单',views:[
  {key:'src_tbl',label:'来源列表',type:'table',ds:'source',cols:['kind','url'],
    extra:[{label:'引用',get:function(r){return childrenOf('collection','pubIds',r.id).length+' 条'}}],
    newDef:function(){return{}}},
  {key:'src_brd',label:'看板',type:'board',ds:'source',boardBy:'kind'},
  {key:'src_gal',label:'画廊',type:'gallery',ds:'source'}]},

{id:'knowledge',label:'知识库',icon:'page',group:'内容',eyebrow:'我的笔记',desc:'我的笔记',views:[
  {key:'kno_tbl',label:'笔记',type:'table',ds:'note',cols:['createdAt'],
    banner:function(){
      var un=data.content.notes.filter(function(x){return !isGone(x)&&emptyArr(x.topicIds)});
      if(!un.length)return '所有笔记都挂了主题';
      return '未挂主题笔记 '+un.length+' 篇：'+un.slice(0,4).map(function(x){return recTitle('note',x)}).join('、')+(un.length>4?' 等':'');
    },
    newDef:function(){return{createdAt:todayStr()}}},
  {key:'kno_brd',label:'看板',type:'board',ds:'note',boardBy:'kind'},
  {key:'kno_gal',label:'画廊',type:'gallery',ds:'note'},
]},

{id:'aimodel',label:'AI模型',icon:'chat',group:'内容',eyebrow:'模型清单',desc:'问答库使用的模型清单：名称 / 提供方 / 官网',views:[
  {key:'aim_tbl',label:'模型列表',type:'table',ds:'aimodel',cols:['vendor','url'],newDef:function(){return{}}},
  {key:'aim_gal',label:'画廊',type:'gallery',ds:'aimodel'} ]},

// 【第二批·问答库】新页插在 知识库 与 主题库 之间（视图数 31 → 32，页数 13 → 14）。
// sel 分组：内容组第 3 位，与 PAGES 顺序一致；_qa 里有按顺序对账的断言，勿随意挪位。
{id:'qa',label:'问答库',icon:'chat',group:'内容',eyebrow:'问答归档',desc:'向 AI 提问的问答归档：一个问题一条记录，可关联主题 / 选题 / 图书馆 / 关卡',views:[
  {key:'qa_tbl',label:'问答库',type:'table',ds:'qa',cols:['model','createdAt','topicIds'],
    newDef:function(){return{model:'',createdAt:todayStr()}}},
  {key:'qa_brd',label:'看板',type:'board',ds:'qa',boardBy:'model'},
  {key:'qa_gal',label:'画廊',type:'gallery',ds:'qa'},
]},

{id:'content',label:'主题库',icon:'tag',group:'内容',eyebrow:'主题词库',desc:'主题词库：给笔记 / 收藏打的主题标签',views:[
  {key:'cnt_tbl',label:'主题列表',type:'table',ds:'topic',cols:['desc'],
    extra:[{label:'笔记',get:function(r){return topicLinkText('note',r.id)}},
      {label:'收藏',get:function(r){return topicLinkText('collection',r.id)}},
      {label:'选题',get:function(r){return topicLinkText('idea',r.id)}},
      {label:'排期',get:function(r){return topicLinkText('mplan',r.id)}},
      {label:'数据',get:function(r){return topicLinkText('mstat',r.id)}},
      {label:'问答库',get:function(r){return topicLinkText('qa',r.id)}}],
    newDef:function(){return{}}},
  {key:'cnt_gal',label:'画廊',type:'gallery',ds:'topic'},
]},

{id:'media',label:'内容创作',icon:'pen',group:'内容',eyebrow:'创作流程',desc:'选题用看板走状态，排期看时间，复盘看数据',
  sel:{key:'platformId',label:'全部平台',opts:function(){return mpOpts()}},views:[
  {key:'med_tbl',label:'表格',type:'table',ds:'idea',cols:['platformId','stage'],newDef:function(){return{}}},
  {key:'med_brd',label:'选题库',type:'board',ds:'idea',boardBy:'stage',advance:'idea',newDef:function(){return{}}},
  {key:'med_gal',label:'画廊',type:'gallery',ds:'idea'},
  {key:'med_plan',label:'发布排期',type:'table',ds:'mplan',cols:['status','platformId','planAt','ideaId','topicIds'],extra:[{label:'倒计时',get:function(r){return cd(r.planAt)}}],newDef:function(){return{planAt:todayStr()}}},
  {key:'med_data',label:'数据复盘',type:'table',ds:'mstat',cols:['platformId','date','views','fans'],extra:[{label:'互动率',get:function(r){return pct1(engage(r))}}],newDef:function(){return{date:todayStr()}}},
  {key:'med_trend',label:'趋势',type:'mtrend',ds:'mstat',noNew:true},
  {key:'med_plat',label:'平台',type:'table',ds:'mediaplatform',cols:['account','url','followers','note'],newDef:function(){return{}}}]},

{id:'settings',label:'数据与设置',icon:'gear',group:'系统',eyebrow:'系统',desc:'数据文件、备份恢复、偏好与统计',views:[
  // 【v71】设置页由 3 视图收敛为 1 视图（页内左导航分 7 组，见 settingsHTML / SET_TABS）。
  //   视图数：51 − 2（data/pref/over 三合一）+ 1（周报）+ 1（纪念日）= 51，与 v70 持平。
  {key:'set',label:'设置',type:'custom',custom:'settings'}]},

// 【v94】记账模块整体删除（页面 / 4 视图 / 3 数据集 / 专用 slice 全删），
//   「生活」分组也随之消失 —— GROUPS 回到 4 组。
];

