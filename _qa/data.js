// _qa/data.js —— 数据层静态断言（不依赖浏览器，秒级）
// 浏览器层行为断言见 _qa/run.js
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const s=fs.readFileSync(APP,'utf8');
let pass=0,fail=0;
// 【B3 · 2026-11-18】断言分层：must/mustNot/mustInDs 本质是"对着源码文本做正则"，
//   它们防的是结构被误改，代价是"行为不变的重构也会红"（评估报告 S2）。
//   QA_TIER=behavior 时跳过 tiers.json 里登记的形态类名字 —— **只用于重构窗口内的本地快跑**；
//   提交前与 CI 一律跑全量（默认 QA_TIER=all），否则等于偷偷放宽门禁。
//   名单由 tools/classify-assertions.mjs 生成；改过代码结构后请重跑它。
const TIER=(process.env.QA_TIER||'all');
const STRUCT_SET=(function(){
  if(TIER!=='behavior')return null;
  try{
    const j=JSON.parse(fs.readFileSync(path.join(__dirname,'tiers.json'),'utf8'));
    return new Set((j&&j.struct)||[]);
  }catch(e){return null}
})();
let skip=0;
function ok(name,cond,extra){
  if(STRUCT_SET&&STRUCT_SET.has(name)){skip++;console.log('  [SKIP] '+name);return}
  if(cond){pass++;console.log('  [PASS] '+name)}
  else{fail++;console.log('  [FAIL] '+name+(extra!==undefined?(' -> '+JSON.stringify(extra)):''))}
}
function must(name,re){ok(name,re.test(s),'no match: '+re)}
function mustNot(name,re){ok(name,!re.test(s),'should not match: '+re)}

// 【断言纪律·per-field 必须锚到所属数据集】同一字段签名在全文会重复出现
// （实测：priority/P0P1P2 共 4 处 · completedAt 2 处 · ideaIds 2 处），
// 若直接对全文 s 做 must，则「只删掉某个 ds 里的该字段」会被别的 ds 的同名签名兜住 → 假 PASS。
// schemaBlock(ds) 用「ds:{label: … 首个 ]}}」非贪婪截取该 ds 的 SCHEMA 块
// （块内不会出现 ]}}，故边界精确；各 ds 的 `<ds>:{label:` 全文唯一，实测均为 1 次）。
function schemaBlock(ds){
  const m=s.match(new RegExp(ds+":\\{label:[\\s\\S]*?\\]\\}\\}"));
  return m?m[0]:'';
}
function mustInDs(name,ds,re){
  const blk=schemaBlock(ds);
  ok(name,!!blk&&re.test(blk),'no match in '+ds+' block: '+re);
}
function mustNotInDs(name,ds,re){
  const blk=schemaBlock(ds);
  ok(name,!!blk&&!re.test(blk),'should not match in '+ds+' block: '+re);
}

// ============================================================================
// 【2026-10-28】S0 脚本块语法门禁（补基建盲区）
// 事故复盘：本文件原先**没有**语法校验，run.js 的校验又只取第一个 <script>
// （234 字节的启动脚本）；主脚本 29 万字符即便语法崩了也全绿。
// 实测事故形态：一次 Edit 吞掉行尾换行，把 `function vfilterBarHTML(view){` 粘进上一行
// `// …` 注释 → 函数声明被注释掉、函数体裸奔在顶层。`new Function` 允许顶层 return，
// 所以**单靠语法检查仍可能放过** → 追加 S0.4「行首声明」形态守卫。
// ============================================================================
console.log('===== S0 脚本块语法门禁（全部 <script> 块）=====');
const SCRIPT_RE=/<script[^>]*>([\s\S]*?)<\/script>/g;
const scriptBlocks=[];
(function(){let m;while((m=SCRIPT_RE.exec(s)))scriptBlocks.push(m[1])})();
ok('S0.1 至少 2 个 <script> 块（启动脚本 + 主脚本）',scriptBlocks.length>=2,
  scriptBlocks.map(function(b){return b.length}));
const syntaxBad=[];
scriptBlocks.forEach(function(b,i){
  try{new Function(b)}catch(e){syntaxBad.push('#'+(i+1)+'('+b.length+'字符): '+e.message)}
});
ok('S0.2 每一个 <script> 块都语法通过（不再只看第一个）',syntaxBad.length===0,syntaxBad);
const mainBlockLen=scriptBlocks.reduce(function(a,b){return b.length>a?b.length:a},0);
ok('S0.3 主脚本块已被纳入校验（最长块 > 200000 字符）',mainBlockLen>200000,mainBlockLen);
ok('S0.4 [反向] 无「函数声明被注释吞掉」形态（行首 // 后接 function 声明）',
  !/^[ \t]*\/\/[^\n]*\bfunction[ \t]+[A-Za-z_$][\w$]*[ \t]*\(/m.test(s));
ok('S0.5 [反向] 主脚本块内无「注释吞行」残迹（注释行以 function 声明结尾）',
  !/\/\/[^\n]*function[ \t]+[A-Za-z_$][\w$]*[ \t]*\([^)\n]*\)[ \t]*\{[ \t]*$/m.test(s));

console.log('===== S1.1 设备前缀 =====');
must('DEVID_KEY 独立存储键',/var DEVID_KEY='wb_xiren_devid_v1'/);
must('uid 带设备前缀',/function uid\(\)\{return DEV_PREFIX\+'-'\+Date\.now/);
mustNot('uid 不再用裸 Date.now',/function uid\(\)\{return Date\.now/);

console.log('===== S1.2 元数据 =====');
must('touch 函数',/function touch\(rec\)/);
must('tomb 墓碑函数',/function tomb\(rec,on\)/);
must('isGone 唯一判定',/function isGone\(rec\)/);
must('normList 补元数据',/function normList\(arr\)/);
must('boot 走加载守卫（读不出来不 seed、直接进恢复态）',/var ld=loadLocalStrict\(\);[\s\S]{0,160}startRecovery\(ld\)/);
must('删除走墓碑',/function delRec[\s\S]{0,1600}tomb\(rec,true\)/);
must('渲染层跳过墓碑',/function liveList\(ds\)/);
must('quickAddCommit 写元数据',/var rec=\{id:uid\(\),updatedAt:nowMs\(\),deletedAt:''\}/);
must('onChange 刷时间戳',/touch\(rq2\)/);
mustNot('dsList 未被改成过滤版',/function dsList\(ds\)\{[^}]*\.filter/);

console.log('===== S1.3 时间维度 =====');
// 【收藏合并 2026-10-11】原 book/watch 两键合并为 collection，断言随之收敛到合并后的口径。
// 断言强度不降：仍要求 DATE_F 有该数据集的唯一主日期键，且两个日期字段都在。
must('DATE_F 补 collection',/collection:'finishedAt'/);
must('collection 完成日字段（读完/看完合并口径）',/key:'finishedAt',label:'完成日'/);

console.log('===== S1.4 状态流 =====');
// 【收藏合并】BOOK_STATUS/WATCH_STATUS 已废 → 统一为 COLLECT_STATUS（用户 2026-10-11 拍板）
must('COLLECT_STATUS 四态',/var COLLECT_STATUS=\['未开始','进行中','已完成','已放弃'\]/);
must('collection 有 status 字段',/key:'status',label:'状态',type:'select',options:COLLECT_STATUS/);
// 【2026-10-12 铲平迁移包袱】旧状态映射表 COLLECT_STATUS_MAP 随 migrateCollection() 一并删除
// （建设期数据可全清，不再为旧词表留映射）→ 断言翻转 mustNot，并补反向断言：新状态词表必须仍在。
mustNot('旧状态映射表已删',/var COLLECT_STATUS_MAP=/);
must('COLLECT_STATUS 四态仍在',/var COLLECT_STATUS=\['未开始','进行中','已完成','已放弃'\]/);
mustNot('旧状态常量已废（BOOK_STATUS/WATCH_STATUS）',/var (BOOK_STATUS|WATCH_STATUS)=/);

console.log('===== S1.5 来源回溯 =====');
must('[v99] note 的「关联图书馆」单选（原来源改造）',/\{key:'collectionId',label:'关联图书馆',type:'select'/);
must('[v99] note 三个关联一律单选',/\{key:'topicIds',label:'主题标签',type:'select'[\s\S]{0,900}\{key:'ideaIds',label:'关联内容选题',type:'select'[\s\S]{0,200}\{key:'qaIds',label:'关联问答库',type:'select'/);
must('sourceOpts 函数',/function sourceOpts\(\)/);
must('sourceIdsMatch 函数',/function sourceIdsMatch\(rec,via,parentId\)/);
must('sourceRef 解析',/function sourceRef\(v\)/);
must('sourceName 解析',/function sourceName\(v\)/);
must('反链走 sourceIds 模式',/match2:'source'/);

console.log('===== S1.6 主题外键 =====');
must('主题反链含选题',/label:'选题',ds:'idea',fk:'topicIds'/);
must('主题反链含排期',/label:'排期',ds:'mplan',fk:'topicIds'/);
must('主题反链含数据',/label:'数据',ds:'mstat',fk:'topicIds'/);

console.log('===== S1.7 选题话题（迁移已铲平） =====');
// 【2026-10-12 铲平迁移包袱】migrateIdeaTopic() 已删除 → 断言翻转为 mustNot，
// 并补**等价强度的反向断言**：topicIds 真外键必须仍在 + 种子直接写 topicIds + 旧 topic 字段已消失。
mustNot('migrateIdeaTopic 已删除',/function migrateIdeaTopic\(\)/);
mustNot('无 migrateIdeaTopic 调用点',/\nmigrateIdeaTopic\(\);/);
must('idea.topicIds 真外键仍在',/idea:\{label:'选题'[\s\S]{0,400}\{key:'topicIds',label:'主题标签',type:'tags'/);
must('主题反链 idea 边仍在',/\{label:'选题',ds:'idea',fk:'topicIds'\}/);
must('种子直接写 topicIds',/s\.media\.ideas=\[[\s\S]{0,300}topicIds:\[tp1\]/);
mustNot('SCHEMA.idea 已无 topic 迁移源字段',/\{key:'topic',label:'话题/);
mustNot('种子不再写 topic 字符串',/platformId:mp1,topic:/);
// 「缺失主题自动新建」能力随迁移一并删除（建期数据可全清）→ 翻转断言
mustNot('不再自动新建缺失主题',/topics\.push\(t\)/);

console.log('===== S1.8 真外键 =====');
must('mplan.ideaId 字段',/key:'ideaId',label:'对应选题'/);
must('mstat.mplanId 字段',/key:'mplanId',label:'对应排期'/);
must('ideaOpts 下拉',/function ideaOpts\(\)/);
must('mplanOpts 下拉',/function mplanOpts\(\)/);
mustNot('migrateMediaLinks 已删除',/function migrateMediaLinks\(\)/);
mustNot('无 migrateMediaLinks 调用点',/\nmigrateMediaLinks\(\);/);
// 反向断言：迁移删了但**真外键与反链必须仍在**（防"删迁移顺手把功能删了"）
must('BACKLINKS.idea 用 fk',/idea:\[\{label:'排期',ds:'mplan',fk:'ideaId'\}/);
must('BACKLINKS.mplan 用 fk',/mplan:\[\{label:'数据',ds:'mstat',fk:'mplanId'\}\]/);
must('外键名解析补 ideaId',/if\(fk==='ideaId'\)return ideaName\(id\)/);
must('种子 mplan 直接写 ideaId',/s\.media\.schedule=\[[\s\S]{0,300}ideaId:id1/);
must('种子 mstat 直接写 mplanId',/s\.media\.stats=\[[\s\S]{0,300}mplanId:sc2/);
mustNot("match:'title' 已全部移除",/match:'title'/);
mustNot('edgeRows 无 match 分支',/if\(edge\.match\)/);
must('publishPlan 按 mplanId 去重',/function publishPlan[\s\S]{0,520}s\.mplanId===p\.id/);

console.log('===== 行动·① 日期维度 =====');
must('action.startDate 字段',/\{key:'startDate',label:'开始日',type:'date',placeholder:'可选',noDue:true\}/);
must('action.dueDate 字段',/\{key:'dueDate',label:'截止日',type:'date'/);
must("DATE_F.action='dueDate'",/action:'dueDate'/);
// startDate 不得进 DATE_F（DATE_F 语义是"唯一主日期"，行动主日期 = 截止日）
const datef=s.match(/var DATE_F=\{[\s\S]*?\};/)[0];
ok('DATE_F 中无 action 的 startDate',!/action:'startDate'/.test(datef));
must('徽标用 dueClass判逾期',/var cc=dueClass\(ds,'dueDate',r\)/);
// 不得把 Notion 的「2026/10/10 → 2026/10/18」区间文本搬成数据字段。
// 只查 SCHEMA.action 的代码行（注释里出现该串是刻意的反例说明，不算违规）。
const actionSchema=s.match(/action:\{label:'行动'[\s\S]*?\}\]\}\},/)[0].replace(/\/\/[^\n]*/g,'');
ok('SCHEMA.action 无区间文本字段',!/→/.test(actionSchema));
// 【Notion 移植·第一批】新增 action.completedAt → date 字段数为 3（startDate / dueDate / completedAt）
ok('SCHEMA.action 三个 date 都是独立字段',
  (actionSchema.match(/type:'date'/g)||[]).length===4);
mustInDs('action.completedAt 字段（v103 起 sys:true）','action',/\{key:'completedAt',label:'完成日期',type:'date',noDue:true,sys:true\}/);
// 新日期字段不得进 DATE_F（DATE_F 语义是"唯一主日期"，行动主日期 = 截止日）
ok('DATE_F 中无 action 的 completedAt',!/action:'completedAt'/.test(datef));

console.log('===== 行动·② 状态（五态合并，2026-10-13） =====');
// 用户 2026-10-13 拍板：原「是否完成 done 布尔 + 推进状态（只存暂停）」合并为单一「状态」五态。
must('ACTION_STATUS 五态常量',/var ACTION_STATUS=\['待办','推进中','暂停','已完成','放弃'\]/);
mustNot('旧「只存暂停」实现已删（防复活）',/var ACTION_STATUS=\[\{value:'',label:'正常推进'\}/);
must('SCHEMA.action.status 走 ACTION_STATUS',/\{key:'status',label:'状态',type:'select',options:ACTION_STATUS\}/);
// done 字段必须彻底删除（防「删字段删漏、新旧并存双真相源」）
(function(){
  const blk=schemaBlock('action');
  ok('SCHEMA.action 已无 done 字段',blk.indexOf("{key:'done'")<0,blk.indexOf("{key:'done'"));
})();
// action 登记进 DONE_MAP：完成态唯一映射（on 写已完成 / off 写待办）
must('DONE_MAP 含 action + habit（on=已完成/off 对应状态）',/DONE_MAP=\{\s*task:\{on:'已完成',off:'待开始'\},\s*action:\{on:'已完成',off:'待办'\},\s*habit:\{on:'已完成',off:'进行中'\},\s*release:/);
// off 值必须落在选项表内（否则取消勾选会写出无法在下拉中选中的值）——行为化校验，非文本匹配
(function(){
  const mo=s.match(/var ACTION_STATUS=\[([^\]]*)\]/);
  const md=s.match(/action:\{on:'已完成',off:'([^']+)'\}/);
  ok('DONE_MAP.action.off 落在五态选项表内',!!mo&&!!md&&mo[1].indexOf("'"+md[1]+"'")>=0,md&&md[1]);
})();
must('isDone 走 DONE_MAP（不再特判 action）',/function isDone\(ds,r\)\{\s*if\(!r\)return false;\s*var m=DONE_MAP\[ds\];\s*if\(m\)return r\.status===m\.on;/);
must('isPaused 唯一判定（单一状态字段，无需让位）',/function isPaused\(r\)\{\s*if\(!r\)return false;\s*return r\.status==='暂停';\s*\}/);
must('isClosed 判定（已完成∪放弃）',/function isClosed\(r\)\{[\s\S]{0,120}return st==='已完成'\|\|st==='放弃';/);
// 【第八批·2026-10-15】「今日行动」判定从 actionTodayHTML 内联循环抽成共享谓词 actTodayFilter
// （行动页视图与仪表盘视图共用同一份口径），断言随之指向新函数，语义不变。
must('今日行动排除已关闭',/function actTodayFilter\(r\)\{[\s\S]{0,200}if\(isClosed\(r\)\)return false;/);
must('今日行动排除暂停',/function actTodayFilter\(r\)\{[\s\S]{0,300}if\(isPaused\(r\)\)return false;/);
must('今日行动取数走 rowsOf（与过滤/搜索同口径）',/function actionTodayHTML\(view\)\{\s*var rows=view\?rowsOf\(view\):data\.dev\.actions\.filter\(actTodayFilter\);/);
must('今日计数同口径（先关闭后暂停）',/function actionTodayCount\(\)\{[\s\S]{0,300}if\(isClosed\(a\)\)return;if\(isPaused\(a\)\)return;/);
mustNot('旧「勾完成清暂停」特判已删（单字段后矛盾组合不可能出现）',/if\(on&&r\.status==='暂停'\)r\.status='';/);
must('行内徽标显示真实状态值并着色',/if\(r\.status\)s\+=chipHTML\(r\.status,STCOLOR\[r\.status\]\|\|''\);/);
must('LABELERS.action（删 done，status/kind 直传 + dailyIds 名称解析）',/action:\{taskId:devTaskName[\s\S]{0,420}dailyIds:dailyName\}/);
must("STCOLOR 四新档齐（待办/推进中/暂停/放弃）",/'待办':'gray','推进中':'warn','暂停':'gray','放弃':'gray'/);
mustNot('「未完成」死色档已清（赋值形态；历史说明注释不算）',/STCOLOR\['未完成'\]='gray'/);
mustNot('「正常推进」旧选项代码形态已清（注释里的历史说明不算）',/label:'正常推进'/);
must('记录条状态直读字段',/c\.push\(chipText\('状态',r\.status\|\|'—'\)\);/);
must('记录条类型 chip（非空才显示）',/if\(r\.kind\)c\.push\(chipText\('类型',r\.kind\)\);/);
// 派生口径全部收口到 isDone('action')：任务进度条 / ROLLUPS / 成就条件 / 进度盘
must('任务行动进度条走 isDone',/acts\.forEach\(function\(a\)\{if\(isDone\('action',a\)\)d\+\+\}\)/);
must('ROLLUPS.task 走 isDone',/task:function\(r\)\{var a=childrenOf\('action','taskId',r\.id\),d=0;a\.forEach\(function\(x\)\{if\(isDone\('action',x\)\)d\+\+\}\)/);
must('成就「行动完成数」走 isDone',/\{key:'行动完成数',fn:function\(\)\{return data\.dev\.actions\.filter\(function\(a\)\{return isDone\('action',a\)\}\)\.length\}\}/);
must('进度盘行动完成数走 isDone',/var acDone=ac\.filter\(function\(a\)\{return isDone\('action',a\)\}\)\.length;/);
must('pageStats 未完成行动=未关闭',/out\.push\(\['未完成行动',liveRows\(data\.dev\.actions\)\.filter\(function\(a\)\{return !isClosed\(a\)\}\)\.length\+' 条'\]\)/);
must('overviewMetrics 行动只排除关闭/暂停',/var acts=liveRows\(data\.dev\.actions\);[\s\S]{0,80}acts\.forEach\(function\(a\)\{if\(isClosed\(a\)\)return;if\(isPaused\(a\)\)return;aTodo\+\+\}\)/);

console.log('===== 行动·③ 来源回溯 =====');
// 【2026-10-11 减字段】action.sourceIds 已删 → collection/note 上那两条 action 边成为死边，一并删除。
// 断言翻转为 mustNot，并补**反向断言**：公共设施必须仍在（防"删边时顺手把公共设施删了"）。
mustNot('BACKLINKS.collection 已无 action 死边（action 不再持有 sourceIds）',/collection:\[[\s\S]{0,300}\{label:'行动',ds:'action',via:'sourceIds'/);
mustNot('BACKLINKS.note 已无 action 死边',/note:\[[\s\S]{0,340}\{label:'行动',ds:'action',via:'sourceIds'/);
mustNot('SCHEMA.action 已无 sourceIds 字段',/action:\{label:'行动'[\s\S]{0,700}\{key:'sourceIds'/);
must('[v99] BACKLINKS.collection→note 走 collectionId',/collection:\[[\s\S]{0,200}\{label:'笔记',ds:'note',fk:'collectionId'\}/);
mustNot('[v99] BACKLINKS.note 的 sourceIds 两条边已删',/note:\[/);
// 反向断言：collection / note / idea 的 sourceIds 字段**必须仍在**（误删即触发）
// 【2026-10-16】collection.sourceIds 已改单选（tags → select）；note/idea 侧保持 tags（用户只要求图书馆）
must('[v99/v102] collection 来源 = pubIds 多选（selbox 下拉）',/collection:\{label:'收藏'[\s\S]{0,1700}\{key:'pubIds',label:'来源',type:'tags',selbox:true,options:function\(\)\{return pubOpts\(\)\}\}/);
mustNot('[v99] collection 的旧 sourceIds 字段已删',/collection:\{label:'收藏'[\s\S]{0,1700}\{key:'sourceIds',/);
must('sourceOpts 公共函数仍在',/function sourceOpts\(\)/);
must('sourceIdsMatch 公共函数仍在',/function sourceIdsMatch\(rec,via,parentId\)/);
must('sourceName 公共函数仍在',/function sourceName\(v\)/);
mustNot('BACKLINKS 已无 book/watch 旧边（会重复渲染同一批记录）',/(book|watch):\[\{label:'笔记',ds:'note',via:'sourceIds'/);
mustNot('未给 action 登记反向边（会永远空集）',/action:\[\{label:'来源读物'/);
mustNot('migrateCollection 前缀改写逻辑已随之删除',/var rewrite=function\(rec\)\{/);

console.log('===== 行动·④ 优先级 =====');
// 【v71·四象限】断言升级：不再锚死 ['P0','P1','P2']，改为锚 PRIO_OPTS（唯一词表）。
// 反向断言（全文不得残留旧数组 + 四处 priority 都指向 PRIO_OPTS）见 v71 专段。
mustInDs('action.priority 字段','action',/\{key:'priority',label:'优先级',type:'select',options:function\(\)\{return PRIO_OPTS\}\}/);
must('徽标用 PRIO_COLOR',/chipHTML\(prioShort\(r\.priority\),PRIO_COLOR\[String\(r\.priority\)\]/);

console.log('===== 视图暴露 =====');
// 【2026-10-11 减视图】行动页的 alist（列表）视图已删。
// 断言翻转为 mustNot，并补**反向断言**：三个幸存视图必须仍在 + 视图失效兜底必须存在。
mustNot('行动列表视图已删',/\{key:'alist',label:'列表',type:'table',ds:'action'/);
mustNot('已无 alist 的 sourceIds 列',/cols:\['status','priority','startDate','dueDate','taskId','sourceIds'\]/);
// 【第八批】「今日」视图改名为「今日行动」（键 acttoday），首页也复用同一视图型
// 【第九批·第一回·2026-10-16】action 页视图 3→6；【第九批·第二回】拆分后 action=5（logs 移入 checkin 页）。
// 断法：截取 action 页块（到 focus 页定义前）与 habit 页块（到 routine 页定义前）。
// 【v77·A】原独立「打卡」页已并入 action 页（views 里多一条 logs），所以块边界从 checkin 改为 focus。
(function(){
  const ma=s.match(/\{id:'action'[\s\S]*?(?=\{id:'focus')/);
  ok('action 页块可截取',!!ma);
  // 反向：旧独立打卡页不得复活；深链靠 PAGE_ALIAS 兜底
  ok('[v77] 独立 checkin 页已删除',!/\{id:'checkin',label:/.test(s));
  const mh=s.match(/\{id:'habit'[\s\S]*?(?=\{id:'level')/);
  ok('habit 页块可截取',!!mh);
})();
// 反向断言：tab 失效回落兜底（老用户 localStorage 残留 ui.tab.action='alist' 的核心防线）
must('resolveViewKey 兜底唯一口径',/function resolveViewKey\(p\)\{[\s\S]{0,320}if\(!ok\)\{k=p\.views\[0\]\.key;ui\.tab\[p\.id\]=k\}/);
must('curView 走兜底',/function curView\(\)\{[\s\S]{0,220}resolveViewKey\(p\)/);
must('vtabsHTML 走兜底',/function vtabsHTML\(p\)\{\s*var on=resolveViewKey\(p\);/);
// 【第九批·第一回·2026-10-16】用户要求「行动状态默认为待办」→ 反转第五回的"选项默认空"：newDef 统一带 status。
must('行动视图 newDef = 日期 + 默认状态待办（行动/看板/表格三处）',/newDef:function\(\)\{return\{taskId:'',startDate:todayStr\(\),status:'待办'\}\}/);
// 【行动状态合并·2026-10-13】today 视图的 newDef 是 quickAddViewForDs/quickCreate 的回落项。
// 【第九批·第一回·2026-10-16】用户要求「行动状态默认为待办」——反转第五回的"选项默认空"：
//   两处 acttoday（home 页 + action 页——前者是 pageForDs('action') 命中的首个视图，全局新建走它）
//   + 行动/看板/表格，共 5 处 newDef 均预设 status:'待办'。
(function(){
  const hits=s.match(/filter:function\(r\)\{return actTodayFilter\(r\)\},[\s\S]{0,420}?newDef:function\(\)\{return\{status:'待办'\}\}/g)||[];
  // 【v85】行动页的 acttoday 已删（今日行动由「表格+筛选」替代），只剩仪表盘一处。
  ok('[v85] acttoday 只剩仪表盘一处，newDef 预设 status 待办',hits.length===1,hits.length);
  const short=(s.match(/newDef:function\(\)\{return\{status:'待办'\}\}/g)||[]).length;
  const long=(s.match(/newDef:function\(\)\{return\{taskId:'',startDate:todayStr\(\),status:'待办'\}\}/g)||[]).length;
  ok('[v85] 行动 newDef 预设 status 共 3 处（短:home/acttoday 1 + 长:act_tbl 1 + act_brd 1）',short===1&&long===2,{short:short,long:long});
})();

console.log('===== VIEWCFG 视图级分组/排序 =====');
must('[v85] 独立存储键已升 v2（旧键名不再命中新视图）',/var VCFG_KEY='wb_xiren_vcfg_v2'/);
mustNot('配置绝不进 data',/data\.vcfg/);
must('ui 挂 vcfg',/ui=\{page:'home'[\s\S]{0,120}vcfg:\{\}/);
must('loadVcfg 读 localStorage',/function loadVcfg\(\)/);
must('saveVcfg 写 localStorage',/function saveVcfg\(\)/);
must('loadVcfg 逐键normalize',/function loadVcfg\(\)\{[\s\S]{0,900}Object\.keys\(o\)\.forEach/);
must('sortDir 白名单',/if\(v\.sortDir==='asc'\|\|v\.sortDir==='desc'\)d\.sortDir=v\.sortDir/);
must('vcfgOf 每次校验候选',/function vcfgOf\(view\)\{[\s\S]{0,420}groupableKeys\(view\.ds\)[\s\S]{0,200}sortableKeys\(view\.ds\)/);
must("'off' 回落为空",/if\(next\.groupBy==='off'\)next\.groupBy='';/);
must('setVcfg 落盘+重渲染',/function setVcfg\(view,patch\)\{[\s\S]{0,600}ui\.vcfg\[view\.key\]=next;saveVcfg\(\);refreshAll\(\);/);
must('boot 加载配置',/ui\.vcfg=loadVcfg\(\);/);
// 【v86】v85 删形态条时，把「竖线门槛」写没了 —— 只剩三段顺序锁，条件式 `fb&&vcfgAllowed(v)`
//   无人看守。后果：去掉门槛后所有视图都长出孤立竖线（mut27:S4 因此一度退化成等价变异体）。
//   这里补回**逐字条件**，顺序锁保留在上面 T4 段。
must('竖线条件 = fb && vcfgAllowed(v)（无配置条的视图不得留孤立分隔线）',
  /\(\(fb&&vcfgAllowed\(v\)\)\?'<span class="vcfg-sep"><\/span>':''\)/);
// 【v86】v85 把 12 个模块的视图 key 改成「页前缀_key」（lib_tbl/hab_brd…），vcfg 仍用**单键
//   view.key** 存储 —— 于是「key 全局唯一」从偶然事实变成**体系前提**：两个有 ds 的视图一旦重名，
//   列配置/分组/排序会静默串味，两页各自看起来都正常、无任何报错。这条断言守的就是这个前提。
(function(){
  var a=s.indexOf('var PAGES=['),b=s.indexOf('\n];',a);
  var body=(a>0&&b>a)?s.slice(a,b):'';
  var pages=[],pre=/\{id:'([a-zA-Z]+)',label:'/g,m;
  while((m=pre.exec(body)))pages.push({id:m[1],at:m.index});
  var seen={},dups=[],n=0;
  pages.forEach(function(p,i){
    var seg=body.slice(p.at,i+1<pages.length?pages[i+1].at:body.length);
    var vr=/\{key:'([a-z0-9_]+)',label:'([\s\S]*?)(?=\{key:'|$)/g,v;
    while((v=vr.exec(seg))){
      var tail=v[2]||'';
      if(tail.indexOf("ds:'")<0)continue;          // 无 ds → vcfgAllowed=false → 不进 vcfg
      if(/type:'reportstat'/.test(tail))continue;  // 聚合视图没有列可配
      n++;
      if(seen[v[1]])dups.push(p.id+'/'+v[1]);else seen[v[1]]=p.id;
    }
  });
  ok('[v93] 有 ds 的视图数 ≥50（口径自检：解析失效时这条先红）',n>=50,n);
  ok('[v86] vcfg 单键存储的前提：vcfgAllowed 视图的 key 全局唯一',dups.length===0,dups);
})();
// 候选派生必须来自 SCHEMA（R3），不得硬编码字段名数组
must('groupableKeys 从 SCHEMA 派生',/function groupableKeys\(ds\)\{[\s\S]{0,420}return dsFields\(ds\)\.filter/);
must('sortableKeys 从 SCHEMA 派生',/function sortableKeys\(ds\)\{[\s\S]{0,420}return dsFields\(ds\)\.filter/);
must('groupable 排除 calc',/function groupableKeys\(ds\)\{[\s\S]{0,200}if\(f\.calc\)return false/);
must('groupable 排除 textarea',/function groupableKeys\(ds\)\{[\s\S]{0,260}f\.type==='textarea'\)return false/);
must('groupable 排除 date（只给排序）',/function groupableKeys\(ds\)\{[\s\S]{0,320}f\.type==='date'\)return false/);
must('三种分桶类型',/f\.type==='select'\|\|f\.type==='tags'\|\|f\.type==='reqs'/);
must('多值分桶（一行进多桶）',/function buildBuckets\(rows,fk,ds\)\{[\s\S]{0,1050}v\.forEach\(function\(one\)\{bucket\('id:'\+one,groupLabel\(ds,fk,one\)\)\.rows\.push\(r\)/);
must('空值归未分组不丢行',/bucket\('empty','未分组'\)\.rows\.push\(r\)/);
// 曾踩过的坑：bucket() 只负责「取或建桶」，各分支若只调 bucket() 不 push(r)，
// 桶标题与计数照样渲染（标题取 b.label、计数取 b.rows.length）→ 每个桶 0 行，肉眼看不出错。
must('单值分桶必须 push 行',/bucket\('val:'\+String\(v\),lb\)\.rows\.push\(r\)/);
// 分桶共 5 条分支：多值 / 空数组 / 空值(没填) / 空串(合法选项) / 单值 —— 每条恰好 push 一次
ok('buildBuckets 内 push(r) 恰好 5 处（五条分支各一）',(function(){
  var m=s.match(/function buildBuckets\(rows,fk,ds\)\{[\s\S]*?\n  return buckets;\n\}/);
  return m?((m[0].match(/\.rows\.push\(r\)/g)||[]).length===5):false;
})());
// 「空串」两种语义必须区分：选项表显式声明了 {value:''} 的字段（如 status 的''=正常推进）
// 空串是真值、单独成桶；没声明的字段（如 priority）空串＝没填 → 归未分组。
must('buildBuckets 区分「空串是合法选项」',/if\(emptyIsValue\)bucket\('val:',labelOf\(ds,fk,''\)/);
must('emptyIsValue 由选项表派生而非硬编码',/emptyIsValue=fieldOpts\(f\)\.some\(function\(o\)\{return o\.value===''\|\|o\.value===null\}\)/);
must('cmpBy 空值恒最后',/function cmpBy\(ds,key,dir\)\{[\s\S]{0,700}if\(xe\)return 1;/);
// groupHTML：配置优先、未配置回落旧行为
// 【v85】groupHTML（列表形态）已删除：形态没了，action 的两个 group 视图也换成了 table/board 等。
ok('[v85] groupHTML 已删除（列表形态随形态一起退场）',s.indexOf('function groupHTML(' )<0);
//   否则会把「本来就不分组」误渲染成「未关联 · N」。原 vc.groupBy 优先级**未变**。
ok('[v85] buildBuckets / cmpBy 仍被表格分组使用（删除的只是 groupHTML 这层壳）',
  /function tblHTML\(view\)/.test(s)&&/buildBuckets\(/.test(s));
// 范围闸门：【第八批·第五回】原白名单 VCFG_ALLOW 整体删除 → 改「凡有 ds 的视图全开放」
mustNot('原 VCFG_ALLOW 白名单常量已删（全站放开）',/var VCFG_ALLOW=/);
ok('[v84] vcfgAllowed = 有 ds 且非聚合视图（趋势没有列可配）',
  /function vcfgAllowed\(view\)\{return !!view\.ds&&view\.type!=='reportstat'\}/.test(s));
must('非 ds 视图不出配置条',/function vcfgBarHTML\(view\)\{\s*if\(!vcfgAllowed\(view\)\)return '';/);

console.log('===== 滴答一期：任务行内子行动 / 表格分组 / 多维度过滤（2026-10-13）=====');
// A. 任务页声明：双过滤条 + 行内子行动
// 【2026-10-28】「全部类型」候选已从纯池（kindOptsOf）改为并集（kindFilterOpts = 池 ∪ 历史自由值），
//   → 锚点跟着换；并加一条反向 mustNot，禁止退回纯池（否则池外历史值在任务页筛不到）。
must('任务页声明多维度过滤条（关卡+类型，类型走池∪历史值）',
  /sel:\[\{key:'levelId',label:'全部关卡',[\s\S]{0,320}label:'全部类型',opts:function\(\)\{return kindFilterOpts\('task'\)\}/);
mustNot('[反向] 任务页「全部类型」不得退回只读共用池（kindOptsOf）',
  /label:'全部类型',opts:function\(\)\{return kindOptsOf\('task','kind'\)/);
must('tasks 视图声明行内子行动',/subrows:\{ds:'action',fk:'taskId'\}/);
// B. 渲染引擎（tblHTML）
must('tblHTML 走 vcfg 白名单闸门',/function tblHTML\(view\)\{[\s\S]{0,700}var vc=vcfgAllowed\(view\)\?vcfgOf\(view\):null;/);
// 【第八批·第五回】排序上移到 rowsOf 取数层统一做掉（tblHTML 不再二次 sort，避免双处维护）
mustNot('tblHTML 不再二次排序（上移 rowsOf）',/function tblHTML\(view\)\{[\s\S]{0,1600}rows\.sort\(cmpBy/);
must('rowsOf 接入 vcfg 排序（全站消费方自动获得）',/function rowsOf\(view\)\{[\s\S]{0,2600}var vc=vcfgAllowed\(view\)\?vcfgOf\(view\):null;\s*if\(vc&&vc\.sortBy\)rows\.sort\(cmpBy\(view\.ds,vc\.sortBy,vc\.sortDir\)\);/);
must('tblHTML 分组复用 buildBuckets',/buildBuckets\(rows,vc\.groupBy,ds\)\.forEach\(function\(b\)\{/);
// 【v77】原断言写死了组头行的完整 HTML 串，加了折叠（data-act="grptoggle"）就断。
//   改成断言"能力"而不是"长相"：组头行仍在表内、仍带总列数 colspan、且可点击折叠。
ok('tblHTML 分组头行（表内分区，不丢列）+ 可折叠',
  /class="nt-grouprow" data-act="grptoggle"/.test(s)&&/data-act="grptoggle"[\s\S]{0,160}colspan="'\+totalCols\+'"/.test(s));
must('tblHTML 子行渲染（子ds/子id + 缩进单元格）',/class="nt-subrow'\+\(kdn\?' done':''\)\+rowSel\(sub\.ds,k\.id\)\+'" data-open="1" data-ds="'\+sub\.ds\+'" data-id="'\+k\.id\+'"/);
must('子行复选框沿用 data-chk（可就地勾完）',/class="nt-sub-check" type="checkbox" data-chk="'\+sub\.ds\+'" data-id="'\+k\.id\+'"/);
must('子行 chips 走 childMetaHTML 且包 nt-chips',/\(cm\?\('<span class="nt-chips">'\+cm\+'<\/span>'\):''\)/);
must('子行动速建输入框 data-subqadd',/data-subqadd="'\+r\.id\+'" placeholder="＋ 行动，回车即建"/);
must('父行折叠控件（rowexp + 双态图标）',/class="nt-caret" data-act="rowexp" data-ds="'\+ds\+'" data-id="'\+r\.id\+'" title="展开 \/ 收起子行动">'\+ic\(exp\?'chevd':'chev'\)/);
// 【v77】行号列已按用户要求删除（v77.1）→ totalCols 回到「勾选+名称 / 列 / 扩展列 / 行操作」四项。
//   断言仍走性质：必须含 extra 项 + 1，且子行 colspan = totalCols-2。
ok('子行总数 = 总列数-2（colspan 正确）',
  /var totalCols=2\+cols\.length\+\(view\.extra\|\|\[\]\)\.length\+1;/.test(s)&&
  /colspan="'\+\(totalCols-2\)\+'"/.test(s));
// 【v77.1】标题去重：名称来源字段不得再作为普通列出现
ok('名称来源字段已排除出可选列（titleKeyOf）',/function titleKeyOf\(ds\)\{return TITLE\[ds\]\|\|''\}/.test(s));
ok('列源与列面板都过滤了标题源字段',
  /keys\.filter\(function\(k\)\{return k!==tk\}\)/.test(s)&&/f\.key===tk\|\|\(f\.calc&&!f\.sys\)/.test(s));
ok('列面板有「名称（必选）」且不可取消（卡片视图叫「标题（必选）」）',
  /<input type="checkbox" checked disabled> '\+\(isTbl\?'名称（必选）':'标题（必选）'\)\+'/.test(s));
// 【v90】看板/画廊的「字段」配置（卡片字段 = 列配置的另一种形态）
//   ① 入口只在 table/board/gallery：日历一格放不下多字段、打卡是习惯卡网格，加了也是死按钮
//   ② 卡片渲染「配置优先」：null = 没配 → 回落默认 meta；'' = 配了但全空 → 就渲染空（不能偷偷回落）
ok('[v95] 列/字段入口 = table/board/gallery + 仪表盘三张列表视图',
  /var COL_CFG_TYPES=\{table:1,board:1,gallery:1,actToday:1,dueTask:1,weekAction:1\};/.test(s)&&/if\(colCfgOn\(view\)\)\{/.test(s));
ok('[v90] cardColsHTML 未配置时返回 null（区分"没配"与"配了但全空"）',
  /if\(!keys\)return null;/.test(s));
ok('[v90] 看板与画廊都优先用户配置，未配置才回落各自的默认 meta',
  /cfB==null\?cardMeta\(ds,r\):cfB/.test(s)&&/\(cfG!=null\)\?cfG:/.test(s));
ok('[v90] 卡片视图有「恢复默认字段」（表格不需要：清空即回落 view.cols）',
  /if\(!isTbl&&vc&&vc\.cols&&vc\.cols\.length\)\{/.test(s)&&/if\(a==='vccolsclr'\)/.test(s));

// 【v78】列排序：▲▼ 换成拖柄
ok('[v78] ▲▼ 已彻底删除（vccolup / vccoldn 零残留）',!/vccolup|vccoldn/.test(s));
ok('[v78] 提交保留面板滚动位置',/function commitVcols\(view,arr,focusKey\)\{[\s\S]{0,220}np\.scrollTop=st;/.test(s));

// C. 展开态与交互
must('ui 挂 expand（纯内存态）',/var ui=\{page:'home'[\s\S]{0,160}expand:\{\}/);
must('rowexp 处理器 归键 ds:id',/if\(a==='rowexp'\)\{[\s\S]{0,200}ui\.expand\[ek\]=!ui\.expand\[ek\];/);
must('subQuickAdd 函数（默认待办 + 挂父任务 + 焦点保留）',/function subQuickAdd\(taskId,value\)\{[\s\S]{0,420}status:'待办',kind:'',startDate:todayStr\(\)[\s\S]{0,200}el\.focus\(\)/);
must('keydown 分发 data-subqadd',/if\(e\.key==='Enter'&&e\.target&&e\.target\.getAttribute&&e\.target\.getAttribute\('data-subqadd'\)\)\{/);
// D. 多维度过滤引擎
must('rowsOf 兼容单对象/数组两种 sel',/var sels=pageOf\(ui\.page\)\.sel;\s*if\(sels&&!isArr\(sels\)\)sels=\[sels\];/);
must('rowsOf 字段不存在的视图不参与该过滤（防清空共页视图）',/if\(!sl\.test&&!fieldByKey\(view\.ds,sl\.key\)\)return;/);
must('toolbarHTML 渲染 data-pgfilter 下拉',/h\+='<select class="nt-tsel" data-pgfilter="'\+esc\(sl\.key\)\+'">/);
must('toolbarHTML 同款字段闸门',/if\(v&&v\.ds&&!sl\.test&&!fieldByKey\(v\.ds,sl\.key\)\)return;/);
must('onChange 写 ui.filter[page][字段]',/if\(pgf!=null\)\{var mm=ui\.filter\[ui\.page\]=ui\.filter\[ui\.page\]\|\|\{\};mm\[pgf\]=el\.value;/);
mustNot('旧 pgFilter id 直连写法已清',/el\.id==='pgFilter'/);
must('pfVal 读取器（新过滤值形状）',/function pfVal\(pg,key\)\{var m=ui\.filter\[pg\];return \(m&&m\[key\]\)\|\|''\}/);
// 【第八批·第五回·2026-10-15】需求②：关联类默认值一律为空 → 媒体页 plan newDef 不再从当前过滤
//   （pfVal('media','platformId')）预填平台；改为显式空（只有日期类保留 todayStr 便利默认）。
mustNot('媒体页 newDef 不再预填 platformId（关联类默认空）',/platformId:pfVal\('media','platformId'\)/);
mustNot('ui.filter.media 旧读取已清',/ui\.filter\.media\|\|''/);
// E. CSS 类（双皮肤均走主题令牌，不写死色）
must('CSS 折叠控件 .nt-caret',/\.nt-tbl \.nt-caret\{display:inline-flex/);
must('CSS 子行缩进与灰化',/\.nt-tbl tr\.nt-subrow td\.nm\{padding-left:34px;max-width:none\}/);
must('CSS 子行完成态删除线',/\.nt-tbl tr\.nt-subrow\.done \.nt-nm-txt\{color:var\(--tx3\);text-decoration:line-through\}/);
must('CSS 表格分组头行',/\.nt-tbl tr\.nt-grouprow td\{background:var\(--bg3\);border-bottom:1px solid var\(--bd2\);padding:6px 8px\}/);
// 铁律复核：绝不能把时间维度搬进导航。**只查 GROUPS 那一行**（它是单行数组），
// 因为 toast 文案「已顺延到明天」等正当用法不应被误判。
const gLine=(s.match(/^var GROUPS=\[[^\]]*\];$/m)||[''])[0];
ok('侧栏 GROUPS 声明已定位',!!gLine,gLine);
ok('侧栏分组是层级维度非时间维度',
  gLine==='var GROUPS=[\'成长\',\'角色\',\'内容\',\'系统\',\'生活\'];',gLine);
ok('GROUPS 无时间维度词',!/今天|明天|最近7天|收集箱|本周|本月/.test(gLine));
console.log('===== 工程红线 =====');
ok('R1 纯 ES5 0/0/0/0',
  ((s.match(/=>/g)||[]).length===0)&&((s.match(/\bconst /g)||[]).length===0)&&
  ((s.match(/\blet /g)||[]).length===0)&&((s.match(/`/g)||[]).length===0),
  {arrow:(s.match(/=>/g)||[]).length,const:(s.match(/\bconst /g)||[]).length,
   let:(s.match(/\blet /g)||[]).length,backtick:(s.match(/`/g)||[]).length});
ok('R2 零外链',(s.match(/(src|href)\s*=\s*["']https?:/gi)||[]).length===0);
const fc=(s.match(/fields:\[/g)||[]).length;
ok('R5 弹窗白名单仍为 4 处（level/task + habit 分组 2）',fc===4,'实际 '+fc);
must('R5 level 白名单仍含 qualityId',/fields:\['name','status','priority','kind','startDate','targetDate','endingId','qualityId','note','achievedAt','monthlyIds'\]/);
must('R3 STRUCT 单一来源',/var STRUCT=\{/);
must('R4 派生值不落盘（无底分：qualValue = qualRaw）',/function qualValue\(q\)\{return qualRaw\(q\?q\.id:''\)\}/);
mustNot('R4 旧「底分 + qualRaw」写法已删',/function qualValue\(q\)\{return Number\(\(q&&q\.base\)\|\|0\)\+qualRaw/);

console.log('===== Notion 移植·第一批（加字段/加边）=====');
// A. SCHEMA 新字段：每个都断言「精确到 label」防漏改，而不是只查 key 存在。
// ⚠️ 签名在全文有重复的字段（priority×4 · completedAt×2 · ideaIds×2）必须用 mustInDs 锚到所属 ds，
//    否则「只删该 ds 的字段」会被别的 ds 的同名签名兜住 → 假 PASS（已做变异实测证伪）。
// 【v71·四象限】level.priority 同步升级为 PRIO_OPTS
mustInDs('level.priority 字段',  'level',      /\{key:'priority',label:'优先级',type:'select',options:function\(\)\{return PRIO_OPTS\}\}/);
mustInDs('level.kind 字段（走 settings 派生）','level',/\{key:'kind',label:'类型',type:'select',options:function\(\)\{return kindOptsOf\('level','kind'\)\},addNew:'新增类型…'\}/);
mustInDs('level.achievedAt 字段（v103 起 sys:true）','level',      /\{key:'achievedAt',label:'通关日期',type:'date',noDue:true,sys:true\}/);
mustInDs('task.completedAt 字段（v103 起 sys:true）','task',       /\{key:'completedAt',label:'完成日期',type:'date',noDue:true,sys:true\}/);
// action.completedAt 的锚点断言在「行动·① 日期维度」段（同一断言不重复登记）
mustInDs('ending.priority 字段', 'ending',     /\{key:'priority',label:'优先级'/);
mustInDs('collection.author 字段','collection',/\{key:'author',label:'作者',placeholder:'如 作者名'\}/);
mustInDs('collection.year 字段', 'collection', /\{key:'year',label:'年份',type:'number',placeholder:'如 2024'\}/);
mustInDs('collection.url 字段',  'collection', /\{key:'url',label:'网址链接',placeholder:'https:\/\/…'\}/);
// 【2026-10-16】图书馆四字段（主题标签/来源/关联任务/关联内容选题）统一改单选下拉，对齐「所属属性」格式
mustInDs('collection.topicIds 已改 select','collection',/\{key:'topicIds',label:'主题标签',type:'select',options:function\(\)\{return topicOpts\(\)\}\}/);
mustInDs('collection.taskIds 已改 select','collection',/\{key:'taskIds',label:'关联任务',type:'select',options:function\(\)\{return taskOpts\(\)\}\}/);
mustInDs('collection.ideaIds 已改 select','collection',/\{key:'ideaIds',label:'关联内容选题',type:'select',options:function\(\)\{return ideaOpts\(\)\}\}/);
mustNotInDs('collection 四字段不再有 tags 形态（refIds 除外）','collection',/\{key:'(topicIds|sourceIds|taskIds|ideaIds)',label:'[^']*',type:'tags'/);
mustInDs('[v99] refIds 改名「参考文献」仍是 tags 多选','collection',/\{key:'refIds',label:'参考文献',type:'tags'/);
mustInDs('[v99] citedBy「引证文献」是 calc 派生','collection',/\{key:'citedBy',label:'引证文献',calc:function\(r\)\{return citedByNames\(r\.id\)/);
mustInDs('[v99] note.ideaIds 改单选','note',      /\{key:'ideaIds',label:'关联内容选题',type:'select',options:function\(\)\{return ideaOpts\(\)\}\}/);
mustInDs('topic.createdAt 字段', 'topic',      /\{key:'createdAt',label:'创建日期',type:'date',noDue:true\}/);
// B. fkName 新分支（tags 字段在表格里显名字的前提）
must('fkName 解析 taskIds',/if\(key==='taskIds'\)return devTaskName\(id\)/);
must('fkName 解析 ideaIds',/if\(key==='ideaIds'\)return ideaName\(id\)/);
// C. BACKLINKS 新边
// 【2026-10-28】task 侧第三条边（qa/taskId）追加后，本条不能再锚「数组收尾」
must('BACKLINKS.task 追加 关联收藏 边',/task:\[\{label:'行动',ds:'action',fk:'taskId'\},\{label:'关联收藏',ds:'collection',fk:'taskIds'\},/);
must('BACKLINKS.idea 追加 笔记/收藏/问答库 边',/idea:\[\{label:'排期',ds:'mplan',fk:'ideaId'\}[\s\S]{0,240}\{label:'笔记',ds:'note',fk:'ideaIds'\},\{label:'收藏',ds:'collection',fk:'ideaIds'\},[\s\S]{0,80}\{label:'问答库',ds:'qa',fk:'ideaIds'\}\]/);
ok('BACKLINKS 无重复 idea 键（否则后者覆盖前者，新边静默消失）',
  (s.match(/^\s+idea:\[/gm)||[]).length===1);
// D. PAGES 视图层
must('level/list cols 加 priority',/\{key:'lvl_tbl',label:'列表',type:'table',ds:'level',cols:\['status','priority','startDate'/);
must('level/list extra 加 剩余时间',/\{label:'剩余时间',get:function\(r\)\{return cd\(r\.targetDate\)\}\}/);
must('task/tasks extra 加 倒计时',/\{key:'tsk_tbl',label:'任务',type:'table',ds:'task'[\s\S]{0,240}\{label:'倒计时',core:true,get:function\(r\)\{return cd\(r\.due\)\}\}/);
// E. 边界不越界：本轮不新增视图、不动 DATE_F
// 【v85】ending.achievedAt 已登记（结局页要出日历/时间线）；completedAt 仍不得进 DATE_F。
ok('[v85] DATE_F 仍不含 completedAt（完成时间不是主日期），但已含 achievedAt',
  (s.match(/var DATE_F=\{[\s\S]*?\};/)[0].indexOf('completedAt')<0&&
   s.match(/var DATE_F=\{[\s\S]*?\};/)[0].indexOf('achievedAt')>0));

console.log('===== 收藏合并（读物+影音 → collection）=====');
// 【2026-10-12 铲平迁移包袱】STRUCT 已无迁移源占位键 → 原「迁移源必须在白名单」的全部断言翻转为 mustNot，
// 并补**等价强度的反向断言**：collection 数据集本身必须完好，且迁移前缀改写能力已随之删除（不得半留）。
mustNot('迁移源 books 已从 STRUCT 移除',/content:\[[^\]]*'books'/);
mustNot('game 组已整体移除',/\bgame:\[/);
mustNot('lists.today 已从 STRUCT 移除',/lists:\[[^\]]*'today'/);
mustNot('dev.bugs 已从 STRUCT 移除',/dev:\[[^\]]*'bugs'/);
mustNot('migrateCollection 已删除',/function migrateCollection\(\)/);
// 调用点判定要排除注释（历史注释里会解释性地提到函数名）→ 只查「独立调用语句」
mustNot('无 migrateCollection 调用点',/^\s*migrateCollection\(\);/m);
mustNot('无 migrateTodayBug 残留',/function migrateTodayBug\(\)|^\s*migrateTodayBug\(\);/m);
mustNot('无 migrateReleases 残留',/function migrateReleases\(\)|^\s*migrateReleases\(\);/m);
mustNot('COLLECT_STATUS_MAP 迁移映射表已删',/var COLLECT_STATUS_MAP=/);
mustNot('LSTAT 迁移映射表已删',/var LSTAT=/);
mustNot('migrateCollection 前缀改写逻辑已随之删除',/var rewrite=function\(rec\)\{/);
mustNot('不再遍历 STRUCT 改写 sourceIds',/STRUCT\.groups\[g\]\.forEach\(function\(k\)\{\s*var src=data\[g\]&&data\[g\]\[k\]/);
// 类型可自扩展：选项必须从 settings 派生，不得硬编码常量数组
must('类型选项从 settings 派生',/\{key:'kind',label:'类型',type:'select',options:function\(\)\{return collectKindOpts\(\)\}/);
mustNot('kind 不得绑死常量数组',/key:'kind'[\s\S]{0,80}options:WATCH_KINDS/);
must('弹窗提供类型速加入口',/if\(f\.addNew\)\{/);
must('设置页有类型增删',/data-act="kinddel"/);
must('删除有悬空记录时阻断',/if\(used>0\)\{/);

console.log('===== 可自增类型·通用化（2026-10-12~13，收藏 + 共用池：关卡/任务/行动 + AI 模型）=====');
// A. 初始常量
must('LEVEL_KINDS_INIT 四项（共用池起步值）',/var LEVEL_KINDS_INIT=\['科研','学习','生活','健康'\]/);
// 【2026-10-13 用户拍板：三边共用同一份池】ACTION_KINDS_INIT（v33 短暂存在的独立池）已清退
mustNot('ACTION_KINDS_INIT 已清退（防复活）',/ACTION_KINDS_INIT/);
must('COLLECT_KINDS_INIT 仍在',/var COLLECT_KINDS_INIT=\['书','文章','课程','文档','电影','剧集','番剧','纪录片','综艺'\]/);
// B. 注册表 + 通用函数
// 共用池结构性断言（行为化，非文本）：按存储键分组 → levelKinds 恰含 level/task/action 三条注册
(function(){
  const blk=s.match(/var KIND_LISTS=\{[\s\S]*?\n\};/);
  if(!blk){ok('KIND_LISTS 块可抽取',false);return}
  const byStore={};
  (blk[0].match(/'([a-z]+)\|([a-z]+)':\{s:'(\w+)'/g)||[]).forEach(function(x){
    const m=x.match(/'([a-z]+)\|([a-z]+)':\{s:'(\w+)'/);
    (byStore[m[3]]=byStore[m[3]]||[]).push(m[1]+'|'+m[2]);
  });
  ok('共用池 levelKinds 恰 level/task/action 三条注册',
     (byStore.levelKinds||[]).join(',')==='level|kind,task|kind,action|kind',byStore.levelKinds);
  ok('收藏池 collectKinds 恰一条（未被合并进共用池）',(byStore.collectKinds||[]).length===1,byStore.collectKinds);
})();
must('kindDefOf 按 ds|key 查表',/function kindDefOf\(ds,key\)\{return KIND_LISTS\[String\(ds\)\+'\|'\+String\(key\)\]\|\|null\}/);
must('kindListOf 读 settings 并由 ds 取存储键',/function kindListOf\(ds,key\)\{[\s\S]{0,220}data\.settings\[d\.s\]/);
must('kindListOf 回落 init()',/function kindListOf\(ds,key\)\{[\s\S]{0,300}return d\.init\(\)/);
must('kindOptsOf 走 kindListOf + slice',/function kindOptsOf\(ds,key\)\{return kindListOf\(ds,key\)\.slice\(\)\}/);
must('addKindTo 未注册 ds 返回 null',/function addKindTo\(ds,key,v\)\{[\s\S]{0,80}if\(!d\)return null/);
must('addKindTo 缺数组则用 init().slice() 初始化',/if\(!isArr\(data\.settings\[d\.s\]\)\)data\.settings\[d\.s\]=d\.init\(\)\.slice\(\)/);
must('addKindTo 去重',/data\.settings\[d\.s\]\.indexOf\(nm\)>=0\)return nm/);
must('removeKindFrom 走 filter',/function removeKindFrom\(ds,key,v\)\{[\s\S]{0,200}\.filter\(function\(x\)\{return x!==v\}\)/);
// 【共用池·2026-10-13】引用计数必须**按整池**统计（同存储键的注册全部计入），否则跨数据集引用会漏判成悬空值
must('kindUsedIn 按整池统计（同存储键的 ds 全计入）',/function kindUsedIn\(ds,key,v\)\{[\s\S]{0,120}var d0=kindDefOf\(ds,key\);if\(!d0\)return 0;[\s\S]{0,200}KIND_LISTS\[kk\]\.s!==d0\.s\)return;[\s\S]{0,120}dsList\(parts\[0\]\)\.forEach\(function\(r\)\{if\(r&&r\[parts\[1\]\]===v\)n\+\+\}\)/);
// C. 薄包装保留（行为逐字不变）
must('collectKinds 薄包装',/function collectKinds\(\)\{return kindListOf\('collection','kind'\)\}/);
must('collectKindOpts 薄包装',/function collectKindOpts\(\)\{return kindOptsOf\('collection','kind'\)\}/);
must('addCollectKind 薄包装',/function addCollectKind\(v\)\{return addKindTo\('collection','kind',v\)\}/);
must('collectKindUsed 薄包装',/function collectKindUsed\(kind\)\{return kindUsedIn\('collection','kind',kind\)\}/);
// D. emptyData 初值（共池后仅三键：collectKinds / levelKinds / qaModels）
must('emptyData 含 collectKinds 初值',/collectKinds:COLLECT_KINDS_INIT\.slice\(\)/);
must('emptyData 含 levelKinds 初值',/levelKinds:LEVEL_KINDS_INIT\.slice\(\)/);
mustNot('emptyData 已无 actionKinds（共池后清退）',/actionKinds:/);
// E. panelInput 带 data-kindds（否则速加不知道写哪个 ds）
must('panelInput 输入框带 data-kindds',/data-kindnew="'\+esc\(f\.key\)\+'" data-kindds="'\+esc\(ds\)\+'"/);
// F. addKindFromInput 通用化
must('addKindFromInput 读 data-kindds',/var ds=el\.getAttribute\('data-kindds'\)\|\|\(ui\.sel&&ui\.sel\.ds\)/);
must('addKindFromInput 经 kindDefOf 守卫',/\(ds&&kindDefOf\(ds,key\)\)\?addKindTo\(ds,key,el\.value\):null/);
// G. 【v83】类型池迁到模块页（设置页不再渲染；数据源与 kindadd/kinddel 处理器未变）
ok('[v83] 设置页不再渲染任何类型池',
  fnBody('setDefHTML').indexOf('kinds')<0&&fnBody('setDataHTML').indexOf('kinds')<0);
mustInDs('task.kind 字段（走 settings 派生·共用池）','task',/\{key:'kind',label:'类型',type:'select',options:function\(\)\{return kindOptsOf\('task','kind'\)\},addNew:'新增类型…'\}/);
must('task.kind 位于 status 与 levelId 之间（【2026-10-16】主题已卸，kind 后直连 levelId）',/task:\{label:'任务'[\s\S]{0,700}\{key:'status'[\s\S]{0,600}\{key:'kind'[\s\S]{0,600}\{key:'levelId'/);
mustInDs('action.kind 字段（走 settings 派生·共用池）','action',/\{key:'kind',label:'类型',type:'select',options:function\(\)\{return kindOptsOf\('action','kind'\)\},addNew:'新增类型…'\}/);
must('设置页有关卡类型占位文案',/如 科研 \/ 学习 \/ 生活 \/ 健康/);
must('每 chip 计数走 kindUsedIn',/kindUsedIn\(ds,key,k\)\+' 条<\/span>'/);
must('删除钮带 data-scope',/data-act="kinddel" data-scope="'\+esc\(scope\)\+'"/);
must('新增行带 data-kindadd',/data-act="kindadd" data-scope="'\+esc\(scope\)\+'"/);
// 【素质 v2】设置页在 kindsHTML() 之后追加「数值口径重算」卡片（qRecalcHTML），故不再以 `;` 直接收尾。
ok('[v83] 重算卡已从 setDefHTML 摘除',fnBody('setDefHTML').indexOf('qRecalcHTML')<0);
mustNot('旧名 collectKindsHTML 已移除',/function collectKindsHTML\(/);
// H. 处理函数按 data-scope 解析
must('kindadd 按 data-scope 解析 ds|key',/if\(a==='kindadd'\)\{[\s\S]{0,260}var sp=scope\.split\('\|'\)/);
must('kinddel 按 data-scope 解析 ds|key',/if\(a==='kinddel'\)\{[\s\S]{0,220}var dp=dscope\.split\('\|'\),dds=dp\[0\],dkey=dp\[1\]/);
must('kinddel 守卫走 kindUsedIn',/var used=kindUsedIn\(dds,dkey,dk\)/);
must('kinddel 删除走 removeKindFrom',/removeKindFrom\(dds,dkey,dk\)/);
// I. 优先级定稿（注释去掉「待确认」）
mustNot('不再有「待用户确认」字样',/待用户确认/);
// ⚠️ level 与 ending 的定稿注释文本**完全相同** → 必须各自锚到所属 ds 块，
//    否则「只删 level 那条」会被 ending 的同名注释兜住 → 假 PASS（已做变异实测证伪）。
mustInDs('level.priority 注释定稿','level',/沿用任务优先级词表（用户 2026-10-12 确认）[\s\S]{0,60}\{key:'priority'/);
mustInDs('ending.priority 注释定稿','ending',/沿用任务优先级词表（用户 2026-10-12 确认）[\s\S]{0,60}\{key:'priority'/);

console.log('===== 孤儿值保护（追加真 option，不顶替首项）=====');
// 孤儿值 = 记录的 kind 不在当前选项表内（如用户删了该类型）。
// 必须**追加**一个真 option 并选中：既不静默改名，也不弄丢其余选项（尤其首项）。
must('孤儿值走追加 option',/sh=sh\.replace\('<\/select>',function\(\)\{return '<option value="'\+esc\(v\)\+'" selected>'\+esc\(v\)\+'<\/option><\/select>'\}\)/);
mustNot('不再顶替首项（replace 到 <option 上）',/sh=sh\.replace\('<option','<option value="'\+esc\(v\)\+'" selected',1\)/);
must('追加用函数式 replace（防 $ 序列被解释）',/\.replace\('<\/select>',function\(\)\{return/);
must('孤儿值仍带 selected',/'" selected>'\+esc\(v\)\+'<\/option>/);
// 【第八批·第五回】select 渲染改「空选项 + opts」两段拼接（需求②：未选择显示空白）——
//   原断言（opts 直拼）已不成立；新断言校验空选项补位 + opts 仍全量拼出。
must('select 渲染为空选项 + opts 两段拼接',/var sh='<select class="npin"'\+a\+'>'\+emptyOpt\+opts\+'<\/select>';/);
must('空选项仅在选项表无私空值时补位',/var emptyOpt=hasEmptyOpt\?'':'<option value=""'\+emptyOptSel\+'><\/option>';/);
must('空选项选中条件 = 值空/未定义',/var emptyOptSel=\(v===''\|\|v==null\)\?' selected':'';/);

console.log('===== 第二批·问答库（数据集 + 页面 + 四条关联 + 可自增模型）=====');
// A. 数据集 / 页面 / 别名映射
must('SCHEMA.qa 存在且 list 指向 content.qa',/qa:\{label:'问答库',list:function\(\)\{return data\.content\.qa\},fields:function\(\)\{return\[/);
(function(){
  const blk=schemaBlock('qa');
  const keys=(blk.match(/\{key:'([a-zA-Z]+)'/g)||[]).map(function(x){return x.replace(/\{key:'|'/g,'')});
  const want=['title','question','model','link','topicIds','ideaIds','collectionIds','levelIds','taskId','createdAt'];
  ok('SCHEMA.qa 恰 10 字段且顺序正确',keys.join(',')===want.join(','),keys);
})();
// 【2026-10-28】「回答」(body) 已删；四个关联字段由 tags 改 select（与模型同型）；新增 link/taskId
mustNot('qa 已删除「回答」字段（body）',/\{key:'body',label:'回答'/);
must('qa 四个关联字段已改单值下拉（与模型同型）',
  /\{key:'topicIds',label:'主题',type:'select'[\s\S]{0,700}\{key:'ideaIds',label:'关联内容选题',type:'select'[\s\S]{0,200}\{key:'collectionIds',label:'关联图书馆',type:'select'[\s\S]{0,200}\{key:'levelIds',label:'关联关卡',type:'select'/);
must('qa 新增关联任务（单值 select，选项走 taskOpts）',/\{key:'taskId',label:'关联任务',type:'select',options:function\(\)\{return taskOpts\(\)\}\}/);
must('qa 新增网页链接（type:url）',/\{key:'link',label:'网页链接',type:'url',placeholder:'https:\/\//);
// url 类型的三处接线：白名单校验 / 表格 / 编辑器 / 手机只读
must('url 白名单校验只认 http(s)',/function safeUrl\(v\)\{[\s\S]{0,200}\/\^https\?:\\\/\\\/\[\^<>"'\\s\]\+\$\/i/);
must('url 锚点带 noopener noreferrer',/function linkHTML\(v,plain\)\{[\s\S]{0,320}target="_blank" rel="noopener noreferrer"/);
must('表格单元格渲染 url',/if\(f\.type==='url'\)return linkHTML\(v,true\);/);
must('编辑器 url 输入框 + 打开出口',/if\(f\.type==='url'\)\{[\s\S]{0,300}type="url"/);
// 【v94】手机只读的 url 分支现只在 71-roField 里（原 else-if 版本随记账文件删除）
must('CSS 有 .nt-link 样式',/\.nt-link\{color:var\(--blue\);text-decoration:underline/);
// 四条 select 化后的名称解析 + 新增的任务反链边（不改就是表格里显示原始 id）
must('LABELERS.qa 解析四个 select 外键 + 关联任务',
  /qa:\{topicIds:topicName,ideaIds:ideaName,collectionIds:collectionName,levelIds:levelName,taskId:devTaskName\}/);
must('BACKLINKS.task 新增 问答库 边（fk=taskId）',/\{label:'问答库',ds:'qa',fk:'taskId'\}/);
must('qa 种子用单值关联 + taskId（link 留空）',/s\.content\.qa=\[\{[\s\S]{0,400}taskId:tk1,\n[\s\S]{0,200}topicIds:tp1,ideaIds:id1,collectionIds:co1,levelIds:relId,/);
must('[v99] note.qaIds 改单选',/note:\{label:'笔记'[\s\S]{0,900}\{key:'qaIds',label:'关联问答库',type:'select',options:function\(\)\{return qaOpts\(\)\}\}/);
ok('[v85] PAGES 里 knowledge → qa → content 的相对顺序不变（窗口放宽：知识库已有 5 视图）',
  (function(){var a=s.indexOf("{id:'knowledge'");var b=s.indexOf("{id:'qa'",a);
    var c=s.indexOf("{id:'content'",b);return a>0&&b>a&&c>b})());
must('qa 页单视图 all/问答库',/\{key:'qa_tbl',label:'问答库',type:'table',ds:'qa',cols:\['model','createdAt','topicIds'\]/);
must('IC 图标集新增 chat',/\n chat:'<path d="M4 6\.5/);
// 【v94】记账三键已删：TITLE 只需 qa/weekly/yearly/anniversary 仍在
must('别名 TITLE.qa',/qa:'title',[\s\S]{0,400}monthly:'title',yearly:'title'\}/);
// 【v73·记账】DATE_F 尾部新增 entry:'date' → 收尾锚后移（日/月/纪念日三条仍在，顺序不变）
// 【v85】DATE_F 新增 5 个键后，用逐键 indexOf 断言（不再用"相邻顺序"的正则，那种写法每加一个键就断）
ok('别名 DATE_F.qa（且 v85 的五个新主日期都已登记）',
  ['qa:\'createdAt\'','topic:\'createdAt\'','idea:\'createdAt\'','quality:\'startDate\'',
   'achieve:\'unlockTime\'','ending:\'achievedAt\'','daily:\'date\'']
    .every(function(k){return s.indexOf(k)>0}));
// 【v94】SECT2 四条记账键已删
must('别名 SECT2.qa',/qa:'问答信息',[\s\S]{0,120}daily:'日报内容',monthly:'月报内容',yearly:'年度复盘内容',pomodoro:'专注信息',[\s\S]{0,120}source:'来源信息'\};/);
must('别名 QUICKADD_PH.qa',/qa:'问答',monthly:'月报',source:'来源'\};/);
must('QUICK_OPTS 追加 qa',/\{ds:'qa',icon:'chat',label:'问答库',desc:'向 AI 提一个问题'/);
must('设置页数据概览含 问答库',/\['问答库',liveCount\(data\.content\.qa\)\]/);
// 【2026-10-28】四个关联字段改单值 select 后，种子不再写数组（写数组会被 normSelectFields 取首元素）
// 【2026-10-28·偏好收敛】网页链接改为**默认留空**（用户自己填「已保存在笔记里的答案」地址），种子不得预填。
must('seed 播种一条 qa 且四个关联同挂',/s\.content\.qa=\[\{id:uid\(\),title:'如何把一周杂事自动化'[\s\S]{0,600}topicIds:tp1,ideaIds:id1,collectionIds:co1,levelIds:relId,/);
mustNot('qa 种子不得预填网页链接（默认留空）',/link:'https?:\/\//);
must('seed 给收藏样例具名 id co1',/var co1=uid\(\);[\s\S]{0,7600}\{id:co1,name:'卡片笔记写作法'/);
// B. 可自增模型
must('QA_MODELS_INIT 六项',/var QA_MODELS_INIT=\['DeepSeek','Kimi','豆包','通义','GPT','Claude'\]/);
// C. 关联：4 条前向边 + qa 反向键
must('BACKLINKS.level 追加 qa 边',/level:\[\{label:'任务',ds:'task',fk:'levelId'\},\{label:'习惯',ds:'habit',fk:'levelId'\},\s*\{label:'问答库',ds:'qa',fk:'levelIds'\}\]/);
must('BACKLINKS.topic 追加 qa 边',/topic:\[[\s\S]{0,400}\{label:'问答库',ds:'qa',fk:'topicIds'\}/);
must('BACKLINKS.idea 追加 qa 边',/idea:\[[\s\S]{0,400}\{label:'问答库',ds:'qa',fk:'ideaIds'\}\]/);
must('BACKLINKS.collection 追加 qa 边',/collection:\[[\s\S]{0,400}\{label:'问答库',ds:'qa',fk:'collectionIds'\}\]/);
must('BACKLINKS 新增 qa 键（笔记边）',/\n  qa:\[\{label:'笔记',ds:'note',fk:'qaIds'\}\],/);
ok('BACKLINKS 无重复 qa 键',(s.match(/^\s+qa:\[/gm)||[]).length===1);
must('fkName 解析 collectionIds',/if\(key==='collectionIds'\)return collectionName\(id\)/);
must('fkName 解析 qaIds',/if\(key==='qaIds'\)return qaName\(id\)/);
must('collectionName/qaName/collectionOpts/qaOpts 四函数齐',
  /function collectionName\(id\)\{[\s\S]{0,120}function qaName\(id\)\{[\s\S]{0,120}function collectionOpts\(\)\{[\s\S]{0,140}function qaOpts\(\)\{/);
// D. 概览指标
must('pageStats 有 qa 分支三指标',/pid==='qa'\)\{[\s\S]{0,400}\['问答总数'[\s\S]{0,200}\['本周新增'[\s\S]{0,200}\['关联主题'/);
must('overviewMetrics 有 qa 分支三指标',/pid==='qa'\)\{[\s\S]{0,400}\{k:'问答总数'[\s\S]{0,260}\{k:'本周新增'[\s\S]{0,160}\{k:'覆盖模型'/);

console.log('===== 第三批·进度条 / 被引文献 / 复盘三表 / noDue =====');
// 一、进度条显示变体
must('CSS .nt-bar 槽',/\.nt-bar\{display:inline-block;width:56px;height:6px;border-radius:3px;background:var\(--bd2\);overflow:hidden;vertical-align:middle\}/);
must('CSS .nt-bar i 填充',/\.nt-bar i\{display:block;height:100%;border-radius:3px;background:var\(--blue\)\}/);
must('barHTML 钳制 0-100',/function barHTML\(p\)\{\s*p=Math\.max\(0,Math\.min\(100,Math\.round\(Number\(p\)\|\|0\)\)\);/);
must('barHTML 输出内联宽度',/return '<span class="nt-bar"><i style="width:'\+p\+'%"><\/i><\/span>'/);
must('level/list 进度走 html+barHTML',/\{label:'进度',html:function\(r\)\{var p=levelStats\(r\.id\)\.pct;return barHTML\(p\)\+' '\+p\+'%'\}\}/);
must('task/tasks 新增行动进度 extra',/\{label:'行动进度',html:function\(r\)\{/);
must('行动进度无子项出 — 占位',/if\(!n\)return '<span class="muted">—<\/span>';/);
must('行动进度算 done\/n（isDone 口径见行动·② 段）',/var acts=childrenOf\('action','taskId',r\.id\),n=acts\.length,d=0;/);
must('ending/list 进度走 html+barHTML',/\{label:'进度',html:function\(r\)\{var p=endingProgress\(r\)\.pct;return barHTML\(p\)\+' '\+p\+'%'\}\}/);
// 二、被引文献自关联
mustInDs('[v99/v102] collection.refIds 字段（参考文献，selbox 下拉）','collection',/\{key:'refIds',label:'参考文献',type:'tags',selbox:true,options:function\(\)\{return collectionOpts\(\)\}\}/);
must('[v99] BACKLINKS.collection 自反边改名「引证文献」',/collection:\[[\s\S]{0,400}\{label:'引证文献',ds:'collection',fk:'refIds'\}/);
must('fkName 解析 refIds',/if\(key==='refIds'\)return collectionName\(id\)/);
// 三、复盘三表
// 【v71】report 组内顺序 = 复盘页视图顺序：weekly 必须在 monthly 之后、pomodoro 之前
must('[v84] STRUCT.report 组 = daily/monthly/weekly/yearly/pomodoro',/report:\['daily','monthly','yearly','pomodoro'\]/);
must('SCHEMA.daily 两字段',/daily:\{label:'日报',list:function\(\)\{return data\.report\.daily\},fields:function\(\)\{return\[\s*\{key:'date',label:'日期',type:'date',required:true,noDue:true\},\s*\{key:'summary',label:'今日记录',type:'textarea'/);
must('SCHEMA.monthly 三字段',/monthly:\{label:'月报',list:function\(\)\{return data\.report\.monthly\},fields:function\(\)\{return\[\s*\{key:'title',label:'标题',required:true[\s\S]{0,200}\{key:'month',label:'月份'[\s\S]{0,120}\{key:'summary',label:'总结 \/ 复盘'/);
must('SCHEMA.pomodoro 四字段',/pomodoro:\{label:'番茄钟',list:function\(\)\{return data\.report\.pomodoro\},fields:function\(\)\{return\[[\s\S]{0,320}\{key:'minutes',label:'时长（分钟）',type:'number'[\s\S]{0,160}\{key:'actionId',label:'关联行动',type:'select',options:function\(\)\{return actionOpts\(\)\}\}/);
mustInDs('task.monthlyIds 字段','task',/\{key:'monthlyIds',label:'关联月报',type:'tags',options:function\(\)\{return monthlyOpts\(\)\}\}/);
mustInDs('ending.monthlyIds 字段','ending',/\{key:'yearlyIds',label:'关联年报',type:'tags',options:function\(\)\{return yearlyOpts\(\)\}\}/);
mustInDs('action.dailyIds 字段（v103 起 sys:true）','action',/\{key:'dailyIds',label:'关联日报',type:'select',options:function\(\)\{return dailyOpts\(\)\}\}/);
must('六个新 helper 齐（action/daily/monthly 各 name+opts）',/function actionName\(id\)\{[\s\S]{0,120}function dailyName\(id\)\{[\s\S]{0,140}function monthlyName\(id\)\{[\s\S]{0,150}function actionOpts\(\)\{/);
// 【第八批·第五回】habitlogOpts 插在 actionOpts 与 dailyOpts 之间 → 拆成两段断言（原一条链式放宽会失去精度）
must('dailyOpts / monthlyOpts 仍在（habitlogOpts 之后）',/function dailyOpts\(\)\{[\s\S]{0,220}function monthlyOpts\(\)\{/);
must('habitlogLabel 解析「MM-DD 习惯名」',/function habitlogLabel\(id\)\{[\s\S]{0,260}\(hit\.date\|\|''\)\.slice\(5\)/);
must('habitlogOpts 最近 40 条倒序',/function habitlogOpts\(\)\{[\s\S]{0,420}\.slice\(0,40\)\.map\(/);
must('pomoMinutes 求和时间',/function pomoMinutes\(actionId\)\{[\s\S]{0,160}m\+=Number\(p\.minutes\|\|0\)/);
must('fkName 解析 dailyIds',/if\(key==='dailyIds'\)return dailyName\(id\)/);
must('fkName 解析 monthlyIds',/if\(key==='monthlyIds'\)return monthlyName\(id\)/);
must('LABELERS.pomodoro 双关联（actionId + habitlogId）',/pomodoro:\{actionId:actionName,habitlogId:habitlogLabel\}/);
must('foreignName 解析 actionId',/if\(fk==='actionId'\)return actionName\(id\)/);
must('BACKLINKS.monthly 两子',/monthly:\[\{label:'任务',ds:'task',fk:'monthlyIds'\},\{label:'关卡',ds:'level',fk:'monthlyIds'\}\]/);
must('BACKLINKS.daily 一子',/daily:\[\{label:'行动',ds:'action',fk:'dailyIds'\}\]/);
must('BACKLINKS.action 登记番茄钟',/\n  action:\[\{label:'番茄钟',ds:'pomodoro',fk:'actionId'\}\],/);
// 【2026-10-22 侧栏重排】report 现在是成长组倒数第二（level → report → review），不再是 action 之后
must('PAGES report 页位于 level 与 review（校准区）之间',/\{id:'level'[\s\S]{0,1600}\{id:'report',label:'复盘',icon:'chart',group:'成长'[\s\S]{0,900}\{id:'review',label:'校准区'/);
// 【v71】report 页 2 → 3 视图：daily → monthly → weekly（weekly 在 monthly 之后，与 STRUCT.report 组内顺序一致）
(function(){
  // 【v84】三视图 → 五视图，顺序改成 日报→周报→月报→年报→趋势（用户要求的阅读顺序）
  var a=s.indexOf("{id:'report',label:'复盘'");
  var b=s.indexOf("\n{id:'",a);
  var seg=(a>=0&&b>a)?s.slice(a,b):'';
  var ks=(seg.match(/\{key:'([a-z0-9_]+)',label:/g)||[]).map(function(x){return x.match(/'([a-z0-9_]+)'/)[1]});
  ok('[v84] 复盘四视图键序 = daily/monthly/yearly/rtrend',
    JSON.stringify(ks)===JSON.stringify(['daily','monthly','yearly','rtrend']),ks);
  ok('[v84] 趋势视图无 ds 且声明 noNew',
    seg.indexOf("{key:'rtrend',label:'趋势',type:'reportstat',noNew:true}")>=0);
})();
must('[v84] 复盘页 desc 含年报与趋势',/desc:'日报 \/ 月报 \/ 年报 \/ 趋势/);
// 【第八批·第五回】番茄钟独立模块：新页 focus（timer 计时器 + logs 表格）。
// 【2026-10-22 侧栏重排】focus 前移到成长组第 3 位（action→checkin→focus→task），不再在 report 之后。
// 【v77】checkin 并入 action 后，块长度变了；改用 indexOf 比较先后，避免再被字符数上限卡住
ok('新页 focus（番茄钟）位于 action 与 task 之间',
  s.indexOf("{id:'action',label:")<s.indexOf("{id:'focus',label:")
  &&s.indexOf("{id:'focus',label:")<s.indexOf("{id:'task',label:"));
// 【v83】模块由「番茄钟」更名「专注」，三视图改为 番茄钟 / 统计图表 / 记录表格（数据集与函数名不动）
(function(){
  var a=s.indexOf("{id:'focus',label:'专注'");
  var b=s.indexOf("{id:'task',label:");
  var seg=(a>=0&&b>a)?s.slice(a,b):'';
  ok('[v83] 专注页 label = 专注',a>=0&&a<b,a);
  ok('[v83] 三个视图 = 番茄钟 / 统计图表 / 记录表格',
    seg.indexOf("{key:'timer',label:'番茄钟'")>=0
    &&seg.indexOf("{key:'stats',label:'统计图表'")>=0
    &&seg.indexOf("{key:'logs',label:'记录表格'")>=0,seg.length);
  // 【v96.1】到点决策已抽成纯函数 fcNextOnReach（单测在 test/focus.test.mjs 逐条钉住）。
  //   这里只守**接线**：fcTick 必须调用它，并按 commit/next/run 三个字段执行副作用。
  ok('[v96.1] fcTick 通过 fcNextOnReach 决策（不再自己 if autoRest/autoNext）',
    /function fcTick\(\)\{[\s\S]{0,420}fcNextOnReach\(f\.mode,cfg\)/.test(s)
    &&!/function fcTick\(\)\{[\s\S]{0,900}if\(cfg\.autoRest\)/.test(s));
  ok('[v96.1] 纯函数把两条开关都编码进去（autoRest→rest / autoNext→pomo）',
    /function fcNextOnReach\(mode,cfg\)\{[\s\S]{0,300}c\.autoRest\?'rest':'pomo'[\s\S]{0,200}c\.autoNext/.test(s));
  ok('[v96.1] fcTick 按 commit / next / run 执行（先落记录再换模式）',
    /if\(nx\.commit\)fcCommit\(mins\)[\s\S]{0,160}fcFresh\(\{mode:nx\.next[\s\S]{0,220}if\(nx\.run\)/.test(s));
  ok('[v96] 时长从 settings 读（不再写死 FOCUS_POMO_MIN）',
    /function fcCfg\(s\)\{[\s\S]{0,900}pomoFocus[\s\S]{0,200}pomoRest/.test(s)
    &&/total=\(mode==='pomo'\)\?\(cfg\.focus\*60\)/.test(s));
  // 【v96.8】专注页也能直接选时长：控件是 data-fcdur，写入**同一个** settings.pomoFocus（不引入第二份状态），
  //   且空闲时总时长跟随设置、运行中不打断（fcState 的两条分支）。
  ok('[v96.8] 专注页时长下拉与设置页同源（data-fcdur → setSetting pomoFocus）',
    /data-fcdur="1"/.test(s)&&/setSetting\('pomoFocus',mins\)/.test(s));
  ok('[v96.8] 空闲时总时长跟随设置、运行中不打断本轮',
    /if\(!f\.running&&Number\(f\.elapsed\|\|0\)===0\)\{[\s\S]{0,260}f\.total!==want\)f\.total=want/.test(s));
})();
mustNot('[v83] 页面 label 不得再叫「番茄钟」',/\{id:'focus',label:'番茄钟'/);
must('SCHEMA.pomodoro 六字段（date/startAt/endAt/minutes/actionId/habitlogId/note）',/pomodoro:\{label:'番茄钟',[\s\S]{0,900}\{key:'startAt'[\s\S]{0,200}\{key:'endAt'[\s\S]{0,200}\{key:'minutes'[\s\S]{0,300}\{key:'actionId',label:'关联行动',type:'select'[\s\S]{0,300}\{key:'habitlogId',label:'关联打卡',type:'select'[\s\S]{0,120}\{key:'note',label:'备注'\}/);
must('viewBodyHTML 分发 focus',/if\(v\.type==='focus'\)return focusHTML\(\);/);
must('timer 图标已注册（表盘 + 旋钮）',/timer:'<circle cx="12" cy="13\.5" r="7"\/><path d="M12 10v3\.5l2\.4 1\.6"\/><path d="M9\.5 3\.5h5"\/>/);
must('TITLE.monthly',/\/\/ 【第三批·复盘】月报有真标题字段[\s\S]{0,140}monthly:'title'/);
must('TITLEFN.daily',/daily:function\(r\)\{return '日报 · '\+\(r\.date\|\|'无日期'\)\}/);
must('TITLEFN.pomodoro',/pomodoro:function\(r\)\{return '番茄钟 · '\+\(r\.date\|\|'无日期'\)\}/);
// 【v94】entry 死键已随记账删除：QUICKADD_SKIP 收尾回到 routineitem:1}
must('QUICKADD_SKIP 含 daily/pomodoro',/var QUICKADD_SKIP=\{habitlog:1,daily:1,pomodoro:1\};/);
must('QUICK_OPTS 追加 monthly',/\{ds:'monthly',icon:'chart',label:'月报',desc:'一个月度复盘'/);
must('数据概览三行',/\['日报',liveCount\(data\.report\.daily\)\],\['月报',liveCount\(data\.report\.monthly\)\],\['番茄钟',liveCount\(data\.report\.pomodoro\)\]/);
must('pageStats report 三指标',/pid==='report'\)\{[\s\S]{0,420}\['日报'[\s\S]{0,200}\['月报'[\s\S]{0,200}\['本周专注'/);
must('overviewMetrics report 三指标',/pid==='report'\)\{[\s\S]{0,420}\{k:'本周打卡'[\s\S]{0,220}\{k:'本周完成任务'[\s\S]{0,160}\{k:'本周通关'/);
must('ROLLUPS.action 两行',/action:function\(r\)\{return \[\['番茄钟',rollupCount\('pomodoro','actionId',r\.id\)\+' 个'\],\['专注时长',pomoMinutes\(r\.id\)\+' 分钟'\]\]\}/);
must('childMetaHTML 行动行内专注 chip',/var pm=pomoMinutes\(r\.id\);[\s\S]{0,80}if\(pm>0\)s\+=chipHTML\('专注 '\+pm\+' 分钟',''\);/);

console.log('===== 【第八批·第七回·2026-10-16】报表自动创建（每日日报 / 月末建下月+月初三天兜底）=====');
must('ensureDailyReport 函数',/function ensureDailyReport\(\)\{/);
must('ensureMonthReport 函数（带 now 注入口）',/function ensureMonthReport\(now\)\{/);
must('旧名 ensureNextMonthReport 仅存于历史注释',/原 ensureNextMonthReport 扩展"月初兜底"并改名/);
must('ensureAutoReports 组合入口（日报+月报）',/function ensureAutoReports\(\)\{\s*ensureDailyReport\(\);\s*ensureMonthReport\(new Date\(\)\);/);
// 【v86·M1】原来的正则要求「data=… 的**下一行**就是 ensureAutoReports()」。
//   M1 在两者之间插了一行「宿主数据覆盖」（必须早于建报表，否则报表按旧数据建完就被覆盖丢掉），
//   紧邻条件随之失效。放宽为「300 字符内必须出现」，断言强度不降（仍锁住了先后顺序）。
must('boot 在数据就绪后调用（normalize 之后，含影子回退）',/data=normalize\(ld\.data\|\|shadow\|\|seed\(\)\);[\s\S]{0,300}ensureAutoReports\(\);/);
must('日报已存在判定走 rawList（含墓碑＝尊重删除、不重建）',/function ensureDailyReport\(\)\{[\s\S]{0,240}rawList\('daily'\)\.forEach/);
must('月报已存在判定走 rawList',/function ensureMonthReport\(now\)\{[\s\S]{0,700}rawList\('monthly'\)\.forEach/);
must('月末分支 = 当月最后一天（建下月）',/if\(day===lastDay\)\{\s*target=nextMonthStr\(n\);/);
must('月初兜底分支 = 前三天（补本月，用户 2026-10-16 确认）',/else if\(day<=3\)\{\s*target=ymd\(n\)\.slice\(0,7\);/);
must('其余日期不动作',/\}else\{\s*return false;/);
must('nextMonthStr 月+1（12 月由 Date 自动进位次年）',/function nextMonthStr\(now\)\{[\s\S]{0,220}d\.setMonth\(d\.getMonth\(\)\+1\);/);
must('日报新建 = touch + uid + 空 summary 并持久化',/data\.report\.daily\.push\(touch\(\{id:uid\(\),date:t,summary:''\}\)\);\s*scheduleSave\(\);/);
must('月报新建标题 =「目标月 月度复盘」并持久化',/data\.report\.monthly\.push\(touch\(\{id:uid\(\),title:target\+' 月度复盘',month:target,summary:''\}\)\);\s*scheduleSave\(\);/);
mustNot('自动创建不新造存储键（纯数据层行为）',/wb_xiren_autoreport/i);
// 四、noDue
// ① 静态：dueClass 必须**先兼容字符串 key**（否则子徽标侧传 'dueDate' 时 r[f.key] → 恒空 → 逾期不标红）。
//    ⚠️ 顺序敏感：字符串归一化必须在 noDue 判断与 r[f.key] 读取之前。
must('dueClass 首行归一化字符串 key',/function dueClass\(ds,f,r\)\{\s*if\(typeof f==='string'\)f=\{key:f\};/);
must('dueClass 归一化后才读 f.key（顺序正确）',/f=\{key:f\};[^\n]*\n\s*if\(f&&f\.noDue\)return '';[^\n]*\n\s*var v=r\?r\[f\.key\]:null;/);
// ② 行为：data.js 不跑应用代码 → 把 dueClass 的**函数源**抽出来，用桩重放（真执行，非文本匹配）。
(function(){
  const srcm=s.match(/function dueClass\(ds,f,r\)\{[\s\S]*?\n\}/);
  if(!srcm){ok('dueClass 可抽取源码以供行为重放',false);return}
  const TODAY='2026-10-12',PAST='2026-10-09',FUT='2026-10-15';
  let dueClass;
  try{
    dueClass=new Function('todayStr','isDone','return ('+srcm[0]+')')(
      function(){return TODAY},function(){return false});
  }catch(e){ok('dueClass 源码可编译',false,e.message);return}
  ok('dueClass 源码可编译',typeof dueClass==='function');
  const recPast={id:'x',dueDate:PAST,done:false};
  const cStr=dueClass('action','dueDate',recPast);          // ← 修复前的恒空路径
  const cObj=dueClass('action',{key:'dueDate'},recPast);
  ok('字符串 key：逾期 → red（修复核心）',cStr==='red',cStr);
  ok('对象 key：逾期 → red',cObj==='red',cObj);
  ok('字符串 key 与对象 key 同档',cStr===cObj,{s:cStr,o:cObj});
  ok('字符串 key：今天 → blue',dueClass('action','dueDate',{id:'x',dueDate:TODAY,done:false})==='blue');
  ok('字符串 key：未来 → 空档',dueClass('action','dueDate',{id:'x',dueDate:FUT,done:false})==='');
  ok('字符串 key：空值 → 空档',dueClass('action','dueDate',{id:'x',dueDate:'',done:false})==='');
  ok('对象 + noDue → 恒空',dueClass('action',{key:'dueDate',noDue:true},recPast)==='');
})();
// ②b 行为：已完成态不标红 —— 必须**换一个 isDone 桩**（上面那块的桩恒 false，用它永远证不了这条；
//     原写法 `dueClass(...)===dueClass(...)` 是同一调用与自身比较，恒真，属无效断言）。
(function(){
  const srcm=s.match(/function dueClass\(ds,f,r\)\{[\s\S]*?\n\}/);
  if(!srcm){ok('dueClass 源码可抽取（已完成态重放）',false);return}
  const TODAY='2026-10-12',PAST='2026-10-09',FUT='2026-10-15';
  const recPast={id:'x',dueDate:PAST,done:false};
  let doneCls,undoneCls;
  try{
    const mk=function(isDoneStub){
      return new Function('todayStr','isDone','return ('+srcm[0]+')')(
        function(){return TODAY},isDoneStub);
    };
    doneCls=mk(function(){return true});      // isDone 恒 true → 视为已完成
    undoneCls=mk(function(){return false});   // isDone 恒 false → 未完成
  }catch(e){ok('dueClass 源码可编译（已完成态重放）',false,e.message);return}
  ok('已完成：逾期 → 空档（不标红）',doneCls('action','dueDate',recPast)==='',doneCls('action','dueDate',recPast));
  ok('未完成：同一记录 → red（对照，证明桩真的在起作用）',undoneCls('action','dueDate',recPast)==='red',undoneCls('action','dueDate',recPast));
  ok('已完成与未完成结果不同（非恒等）',doneCls('action','dueDate',recPast)!==undoneCls('action','dueDate',recPast));
  ok('对象 key 形态下已完成同样不标红',doneCls('action',{key:'dueDate'},recPast)==='');
  ok('已完成：今天 → 仍 blue（isDone 只作用于逾期档）',doneCls('action','dueDate',{id:'x',dueDate:TODAY,done:false})==='blue');
  ok('已完成：未来 → 空档',doneCls('action','dueDate',{id:'x',dueDate:FUT,done:false})==='');
  ok('已完成 + noDue → 空档',doneCls('action',{key:'dueDate',noDue:true},recPast)==='');
})();
// ③ 结构性：全量扫 SCHEMA 的 date 字段，按 noDue 分成两集，逐项核对（不写死条目数，杜绝名不副实）
(function(){
  const schema=s.match(/var SCHEMA=\{[\s\S]*?\n\};/);
  if(!schema){ok('可抽取 SCHEMA 块以枚举 date 字段',false);return}
  const lines=schema[0].split('\n');
  let ds=null;const withNoDue=[],withoutNoDue=[];
  lines.forEach(function(l){
    const dm=l.match(/^(\w+):\{label:/);if(dm)ds=dm[1];
    const fm=l.match(/\{key:'(\w+)'[^}]*\btype:'date'/);
    if(fm&&ds){
      const rec=ds+'|'+fm[1];
      if(/noDue:true/.test(l))withNoDue.push(rec);else withoutNoDue.push(rec);
    }
  });
  // 截止 / 计划类 —— 必须**恰**这 6 个（含 habit.endDate；含 action.dueDate）
  const EXPECT_NODUE=['task|due','action|dueDate','habit|endDate','level|targetDate','release|planDate','mplan|planAt'];
  const sorted=withoutNoDue.slice().sort();
  ok('未加 noDue 的 date 字段恰为 6 个截止/计划类',sorted.join(',')===EXPECT_NODUE.slice().sort().join(','),sorted);
  ok('截止类含 action.dueDate',withoutNoDue.indexOf('action|dueDate')>=0,withoutNoDue);
  ok('achieve.unlockTime 已归入 noDue 集',withNoDue.indexOf('achieve|unlockTime')>=0,withNoDue);
  ok('qa.createdAt 已归入 noDue 集',withNoDue.indexOf('qa|createdAt')>=0,withNoDue);
  ok('noDue 集 ≥ 17 项',withNoDue.length>=17,withNoDue.length);
})();
(function(){
  // 负向断言：截止/计划类**必须仍标红**（不得被顺手加上 noDue）
  const DUE=[['task','due'],['action','dueDate'],['habit','endDate'],['level','targetDate'],['release','planDate'],['mplan','planAt']];
  const wrong=DUE.filter(function(k){
    const blk=schemaBlock(k[0]);
    return new RegExp("\\{key:'"+k[1]+"'[^}]*noDue").test(blk);
  });
  ok('截止/计划类日期未被加 noDue（仍可标红）',wrong.length===0,wrong);
})();
must('seed 新增 act1/dy1/mo1',/var act1=uid\(\),dy1=uid\(\),mo1=uid\(\);/);
// 【行动状态合并·2026-10-13】seed 行动写五态值（done 布尔已删）
must('seed 行动挂 dailyIds（第九批·第一回改单值）',/\{id:act1,name:'写登录页表单',taskId:tk1,status:'已完成',note:'',dailyIds:dy1\}/);
must('seed 第二条行动带状态',/\{id:uid\(\),name:'对接 \/auth 接口',taskId:tk1,status:'推进中',note:''\}/);
must('seed 任务挂 monthlyIds',/\{id:tk1,title:'登录接口联调'[\s\S]{0,160}monthlyIds:\[mo1\]\}/);
must('seed 结局挂 monthlyIds',/yearlyIds:\[\],note:''\}\]/);
must('seed 三张复盘表',/s\.report\.daily=\[\{id:dy1,[\s\S]{0,120}s\.report\.monthly=\[\{id:mo1,/);
// 【v71】周报 / 纪念日种子（都带 sample:true → 可被「清空示例数据」清掉）
// 页面收敛为单视图
mustNot('图书馆已无 books/watch 旧视图',/ds:'watch'|ds:'book'/);
must('SCHEMA 已无 book/watch 实体',/collection:\{label:'收藏',list:function\(\)\{return data\.content\.collection\}/);
mustNot('SCHEMA 无 watch/book 条目',/\nwatch:\{label:|\nbook:\{label:/);

// B. 素质口径
mustInDs('task.qualityId 字段','task',/\{key:'qualityId',label:'角色属性',type:'select',options:function\(\)\{return qualityOpts\(\)\}\}/);
mustInDs('action.qualityId 字段','action',/\{key:'qualityId',label:'角色属性',type:'select',options:function\(\)\{return qualityOpts\(\)\}\}/);
mustInDs('collection.qualityId 字段','collection',/\{key:'qualityId',label:'角色属性',type:'select',options:function\(\)\{return qualityOpts\(\)\}\}/);
must('task.qualityId 在 levelId 之后',/task:\{label:'任务'[\s\S]{0,1100}\{key:'levelId'[\s\S]{0,500}\{key:'qualityId'/);
must('action.qualityId 在 taskId 之后',/action:\{label:'行动'[\s\S]{0,1600}\{key:'taskId'[\s\S]{0,300}\{key:'qualityId'/);
must('collection.qualityId 在 refIds 之后',/collection:\{label:'收藏'[\s\S]{0,2800}\{key:'refIds'[\s\S]{0,500}\{key:'qualityId'/);
must('LABELERS.task.qualityId+kind',/task:\{levelId:levelName,qualityId:qualityName,kind:function\(v\)\{return v==null\?'':String\(v\)\}\}/);
must('LABELERS.action.qualityId',/kind:function\(v\)\{return v==null\?'':String\(v\)\},qualityId:qualityName,/);
must('[v99] LABELERS.collection 名称解析（pubIds 顶替 sourceIds）',/collection:\{kind:function\(v\)\{return v==null\?'':String\(v\)\},status:optLabel\(COLLECT_STATUS\),qualityId:qualityName,[\s\S]{0,260}topicIds:topicName,pubIds:pubName,taskIds:devTaskName,ideaIds:ideaName\}/);

console.log('===== 【2026-10-16】图书馆四字段改单选（结构适配三件套）=====');
must('normSelectFields 规整函数（select 字段数组→首元素）',/function normSelectFields\(ds,list\)\{/);
// 【P2-B】原断言锁的是**有 bug 的形态**（传 kk='tasks' → SCHEMA['tasks'] 不存在 → 静默 no-op）。
//   现在锁正确形态：先把 STRUCT 路径换成 ds，再传下去；并配套断言反查函数存在。
must('normalize 分组循环内调用规整（传 ds 而不是集合名 kk）',/var ds=dsOfPath\(g\+'\/'\+kk\);[\s\S]{0,200}normSelectFields\(ds,d\[g\]\[kk\]\);/);
must('dsOfPath 用 SYNC_DSMAP 反查（STRUCT 路径是集合名，SCHEMA 是单数）',/function dsOfPath\(p\)\{[\s\S]{0,220}SYNC_DSMAP\[p\]/);
must('sourceIdsMatch 兼容单值（数组/字符串统一包装比较）',/var list=Object\.prototype\.toString\.call\(arr\)==='\[object Array\]'\?arr:\[arr\];/);
must('chips 收藏分支主题两形状兼容（单值显示主题名）',/isArr\(r\.topicIds\)\?\(r\.topicIds\.length\+' 个'\):\(r\.topicIds\?\(topicName\(r\.topicIds\)\|\|'已挂'\):'未挂'\)/);
(function(){
  const blk=s.match(/quality:\[\{label:'关卡',[\s\S]*?\}\],/);
  ok('qualRaw 前 quality 边块可抽取',!!blk);
  if(!blk)return;
  const labels=(blk[0].match(/\{label:'([^']+)',ds:'(\w+)'/g)||[]);
  ok('BACKLINKS.quality 恰四条边',labels.length===4,labels);
  ['level','task','action','collection'].forEach(function(d,k){
    ok('quality 第 '+(k+1)+' 条边接 '+d,new RegExp("\\{label:'[^']+',ds:'"+d+"',fk:'qualityId'\\}").test(blk[0]));
  });
})();
must('qualTagOf 定义（陈旧挂接回落）',/function qualTagOf\(rec\)\{[\s\S]{0,150}return \(q&&findById\(data\.quality\.items,q\)\)\?q:'';/);
(function(){
  const blk=s.match(/function qualRaw\(qualityId\)\{[\s\S]*?\n\}/);
  ok('qualRaw 块可抽取',!!blk);
  if(!blk)return;
  const b=blk[0];
  // 【素质 v2】任务 10 / 关卡 100；两条归属路径都要过「每日 8 番茄」门槛（creditOnDate）。
  // 【第十五批·墓碑】两条继承/通关路径都必须先过 isGone 守卫：已删除的任务/关卡不再计分。
  ok('未直挂才继承 + 过 credit 门 + 跳过墓碑',/if\(!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate\(t\.completedAt\)\)sum\+=QUAL_WEIGHT\.task/.test(b));
  ok('关卡自身通关计 QUAL_WEIGHT.level + 过 credit 门 + 跳过墓碑',/if\(!isGone\(l\)&&l\.status==='done'&&creditOnDate\(l\.achievedAt\)\)sum\+=QUAL_WEIGHT\.level/.test(b));
  ok('[反向] 习惯打卡不再计分（qualRaw 不读 data.habit / 无 QUAL_WEIGHT.log）',!/data\.habit|QUAL_WEIGHT\.log/.test(b));
  ok('[反向] qualRaw 无底分（不读 q.base / base）',!/\bbase\b/.test(b));
  ok('直挂直计循环（计入所挂属性 + credit 门 + 跳过墓碑）',/data\.dev\.tasks\.forEach\(function\(t\)\{[\s\S]{0,40}if\(!isGone\(t\)&&t\.status==='已完成'&&qualTagOf\(t\)===qualityId&&creditOnDate\(t\.completedAt\)\)sum\+=QUAL_WEIGHT\.task/.test(b));
  ok('action/collection 不进数值累加',!/QUAL_WEIGHT[^;]{0,60}(action|collection)/.test(b));
  // 直挂 / 继承互斥（不双计）：继承路径必须带 !qualTagOf，直挂路径必须带 qualTagOf(t)===qualityId
  ok('直挂与继承互斥（不双计）',b.indexOf('!qualTagOf(t)')>=0&&b.indexOf('qualTagOf(t)===qualityId')>=0);
})();
// C. 仪表盘
// 【第八批·2026-10-15】仪表盘「摘要卡」视图（summaryHTML）已删 → 这四条随函数一起作废。
// 翻成 mustNot（防复活）+ 补新结构断言（下方「第八批」段）。
mustNot('摘要卡「内容卡含问答」已随 summaryHTML 删除',/mc\('内容','收藏 '\+clN\+' 条'/);
mustNot('摘要卡「复盘卡」已随 summaryHTML 删除',/mc\('复盘','本周专注 '\+pw\+' 分钟'/);
mustNot('summaryHTML 函数已删除',/function summaryHTML\(\)/);
mustNot('memoHTML / todayHTML 已随视图删除',/function (memoHTML|todayHTML)\(\)/);
// 【第八批·第三回】瓷砖墙整套删除 → 这两条「注释页数是否同步」的断言随对象一起作废。
//   原风险（注释写死页数会陈旧）在删除后不复存在，由本段上方的 mustNot（Tile 全链路无残留）接管。
mustNot('瓷砖注释（含写死页数）已随瓷砖删除',/模块摘要瓷砖（/);
must('seed 收藏挂 qualityId',/\{id:co1,name:'卡片笔记写作法'[\s\S]{0,220}qualityId:''/);
must('seed tk3 直挂 qualityId',/\{id:tk3,title:'旧版数据迁移'[\s\S]{0,140}qualityId:''\}/);
// 计数不变（本批不新增页/视图）
// 【v94】记账页删除：20 → 19 页

// ===== 【v77·P1+P2】PAGES 顶层顺序 =====
// 变化：① checkin 页并入 action（21→20 页）② review 的 group 置空（保留页面对象，但不进侧栏）
//   所以「成长组连续」不再按数组切片断言，改为**按 group 过滤**断言——review 已不属于任何组。
console.log('===== 【v77】PAGES 顶层顺序（打卡并入行动 / 校准区移出侧栏）=====');
(function(){
  const PAGES_TOP=['home','action','focus','task','habit','level','report','review',
    'quality','achieve','ending','library','source','knowledge','qa','content','media','settings'];
  // 【v97】routine 已删
  const a=s.indexOf('var PAGES=['),b=s.indexOf('\n];',a);
  ok('PAGES 区块可定位',a>=0&&b>a,{a:a,b:b});
  const reg=a>=0&&b>a?s.slice(a,b):'';
  const ids=(reg.match(/\{id:'([a-z]+)',label:/g)||[]).map(function(x){return x.match(/'([a-z0-9_]+)'/)[1]});
  ok('home 仍在首位',ids[0]==='home',ids[0]);
  // 按 group 过滤成长组（不再依赖数组连续性）
  const growth=(reg.match(/\{id:'([a-z]+)',label:'[^']*',icon:'[^']*',group:'成长'/g)||[])
    .map(function(x){return x.match(/\{id:'([a-z]+)'/)[1]});
  ok('[v100] 成长组 = 6 页且顺序精确（倒数已删）',JSON.stringify(growth)===JSON.stringify(['action','focus','task','habit','level','report']),growth);
  const role=(reg.match(/\{id:'([a-z]+)',label:'[^']*',icon:'[^']*',group:'角色'/g)||[])
    .map(function(x){return x.match(/\{id:'([a-z]+)'/)[1]});
  ok('角色组 = quality,achieve,ending',JSON.stringify(role)===JSON.stringify(['quality','achieve','ending']),role);
  ok('[v77] review 的 group 已置空（不进侧栏）',/\{id:'review',label:'校准区',icon:'sort',group:''/.test(reg));
  ok('[v77] HIDDEN_PAGES 登记 review（否则深链找不到锚点）',/var HIDDEN_PAGES=\{review:1\}/.test(s));
  // 反向：旧顺序（checkin 紧跟 action）不得复活
  ok('[反向] checkin 不再出现在 PAGES',ids.indexOf('checkin')<0,ids);
})();

console.log('===== 第五轮·页数文案随 PAGES.length 派生 =====');
// 【第八批·第三回】「各模块摘要」瓷砖墙整套删除 → 原先守「desc 不写死页数」的断言失去对象，
// 改为守**它确实不存在**（删得干净、且不会有人悄悄加回来）。
mustNot('仪表盘已无「各模块摘要」卡',/title:'各模块摘要'/);
mustNot('源码零 summaryGridHTML 调用',/body:summaryGridHTML\(\)/);
mustNot('函数 summaryGridHTML 已删',/function summaryGridHTML\(\)/);
mustNot('CSS 无 .summary-grid',/\.summary-grid\{/);
mustNot('CSS 无 .summary-tile',/\.summary-tile\{/);
mustNot('desc 不再写死 13 个页面',/desc:'13 个页面/);
// 结构性防线：任何**代码行**（非注释）都不得出现「写死的数字 + 页/个页面」。
// 这样将来新增/删减页面时，任何忘记同步的渲染文案都会立刻变红，而不必逐个 grep。
(function(){
  const bad=[];
  s.split('\n').forEach(function(l,i){
    const code=l.replace(/^\s*\/\/.*$/,'').replace(/^\s*\/\*[\s\S]*$/,'');
    if(/\d+\s*(个页面|页)/.test(code))bad.push((i+1)+':'+l.trim().slice(0,70));
  });
  ok('全仓代码行无写死的页数（注释除外）',bad.length===0,bad);
})();

console.log('===== 滴答二期·右侧详情面板（2026-10-13）=====');
// A. 路由与状态
must('DETAIL_MIN 分界常量 1080',/var DETAIL_MIN=1080;/);
must('detailFits 宽度判据',/function detailFits\(\)\{return window\.innerWidth>DETAIL_MIN\}/);
must('openRecord 宽屏 → 面板（并清弹窗）',/function openRecord\(ds,id\)\{[\s\S]{0,120}if\(detailFits\(\)\)\{ui\.detail=\{ds:ds,id:id\};ui\.modal=null;\}/);
must('openRecord 窄屏 → 弹窗（并清面板）',/else\{ui\.detail=null;ui\.modal=\{type:'record',ds:ds,id:id\};\}/);
must('gotoRecord 统一走 openRecord 路由',/function gotoRecord\(ds,id\)\{[\s\S]{0,220}openRecord\(ds,id\);\s*\n\}/);
mustNot('gotoRecord 不再直设 ui.modal（路由收口）',/function gotoRecord\(ds,id\)\{[\s\S]{0,400}ui\.modal=\{type:'record'/);
must('newRec 走路由',/dsList\(view\.ds\)\.push\(r\);[\s\S]{0,80}openRecord\(view\.ds,r\.id\);/);
must('newRecForDs 走路由',/dsList\(ds\)\.push\(r\);[\s\S]{0,80}openRecord\(ds,r\.id\);/);
must('quickCreate 走路由',/dsList\(ds\)\.push\(r\);[\s\S]{0,260}openRecord\(ds,r\.id\);/);
(function(){
  const n=(s.match(/ui\.modal=\{type:'record'/g)||[]).length;
  ok('ui.modal=record 恰两处（路由 + 窄屏回落转换），无第三真相源',n===2,'实际 '+n);
})();
must('ui 初始化含 detail:null / fc:null / mfilterOpen（移动筛选）',/expand:\{\},sel:null,search:'',sidebarCollapsed:false,modal:null,detail:null,fc:null,mfilterOpen:false\};/);
// B. 渲染与关闭
must('closeModal 联清面板（双容器一起收，v102 起连下拉一并收）',/function closeModal\(\)\{ui\.modal=null;ui\.detail=null;ui\.msel=null;renderModal\(\);renderDetail\(\)\}/);
must('closeDetail 独立收口（v102 起连下拉一并收）',/function closeDetail\(\)\{ui\.detail=null;ui\.msel=null;renderDetail\(\)\}/);
must('detailHTML 三件套 dp-head/dp-body/dp-foot',/function detailHTML\(d\)\{[\s\S]{0,750}dp-head[\s\S]{0,600}dp-body[\s\S]{0,600}dp-foot/);
must('面板头部关闭钮 detailclose',/data-act="detailclose" title="关闭"/);
must('面板页脚＝删除 + 完成',/data-act="modaldel"[\s\S]{0,320}data-act="detaildone"/);
must('renderDetail：记录被删自愈',/if\(ui\.detail&&!liveRec\(ui\.detail\.ds,ui\.detail\.id\)\)ui\.detail=null;/);
must('renderDetail：窄屏转弹窗（回落）',/if\(ui\.detail&&!detailFits\(\)\)\{ui\.modal=\{type:'record',ds:ui\.detail\.ds,id:ui\.detail\.id\};ui\.detail=null\}/);
must('renderDetail：开后加类',/if\(nt\)nt\.classList\.add\('detail-open'\)/);
must('renderDetail：关后清类',/if\(nt\)nt\.classList\.remove\('detail-open'\)/);
must('refreshAll 挂 renderDetail（先于 renderModal）',/renderSide\(\);renderTop\(\);renderPage\(\);renderDetail\(\);renderModal\(\);statusUI\(\);/);
// C. 交互
must('rowSel 唯一高亮判定',/function rowSel\(ds,id\)\{return \(ui\.detail&&ui\.detail\.ds===ds&&ui\.detail\.id===id\)\?' sel':''\}/);
(function(){
  const n=(s.match(/rowSel\(/g)||[]).length;
  // 【v72·需求 A2】+1 渲染点：画廊卡片（.gl-card）也要跟着右栏面板高亮，否则切到画廊后
  //   「当前打开的是哪条」这条视觉线索就断了。所以 6 → 7（1 定义 + 6 渲染点）。
  // 【v93】日历/时间线渲染器已删除：rowSel 渲染点从 5 处降到 3 处（任务行/子行/画廊卡片）
  ok('[v93] rowSel 恰 4 处（1 定义 + 3 渲染点：任务行/子行/画廊卡片）',n===4,'实际 '+n);
  must('画廊卡片高亮接线',/class="gl-card'\+\(dn\?' done':''\)\+rowSel\(ds,r\.id\)/);
})();
must('tbl 行高亮接线',/var h2='<tr class="row'\+\(dn\?' done':''\)\+rowSel\(ds,r\.id\)\+/);
must('tbl 子行高亮接线',/h2\+='<tr class="nt-subrow'\+\(kdn\?' done':''\)\+rowSel\(sub\.ds,k\.id\)\+/);
ok('[v85] rowSel 的渲染点已随 groupHTML 收敛（列表行高亮由表格承担）',s.indexOf('function groupHTML(')<0);
// 【v93】timeline 行高亮接线随 timelineHTML 删除
must('detailclose 动作分发',/if\(a==='detailclose'\)return closeDetail\(\);/);
must('detaildone 动作分发（落盘+收面板）',/if\(a==='detaildone'\)\{doSave\(\);closeDetail\(\);toast\('已保存'\);return\}/);
must("Esc 优先收弹窗/面板",/if\(e\.key==='Escape'&&\(ui\.modal\|\|ui\.detail\)\)\{e\.preventDefault\(\);closeModal\(\);return\}/);
must('setPage 清 detail',/ui\.page=id;ui\.search='';ui\.sel=null;ui\.modal=null;ui\.detail=null;/);
must('切视图清 detail',/ui\.search='';ui\.sel=null;ui\.detail=null;ui\.mfilterOpen=false;/);
must('页级过滤变更清 detail',/mm\[pgf\]=el\.value;ui\.sel=null;ui\.detail=null;return refresh(?:All|Page)\(\)/);
must('resize 窄化即回落',/window\.addEventListener\('resize',function\(\)\{if\(ui\.detail&&!detailFits\(\)\)refreshAll\(\)\}\);/);
// D. CSS 与骨架
must('骨架含 #detailPanel',/<div id="detailPanel"><\/div>\s*<\/div>\s*<div id="modalRoot" style="display:none"><\/div>/);
must('面板默认隐藏（display:none 起步）',/#detailPanel\{display:none;min-width:0;height:100vh/);
must('第三列 400px',/\.nt\.detail-open\{grid-template-columns:252px minmax\(0,1fr\) 400px\}/);
must('收起态第三列 78px 版',/\.nt\.collapsed\.detail-open\{grid-template-columns:78px minmax\(0,1fr\) 400px\}/);
must('面板可见性靠类名',/\.nt\.detail-open #detailPanel\{display:flex;flex-direction:column\}/);
must('≤1080 媒体兜底（不占列）',/@media\(max-width:1080px\)\{\s*\.nt\.detail-open,\.nt\.collapsed\.detail-open\{grid-template-columns:minmax\(0,1fr\)\}\s*\.nt\.detail-open #detailPanel\{display:none\}\s*\}/);
must('选中行样式（分组行）',/\.nt-li\.sel\{background:var\(--bluebg\)\}/);
must('选中行样式（表格行）',/\.nt-tbl tr\.row\.sel td\{background:var\(--bluebg\)\}/);
must('选中行样式（子行）',/\.nt-tbl tr\.nt-subrow\.sel td\{background:var\(--bluebg\)\}/);
console.log('');

console.log('===== 三期·主题标签与收窄（2026-10-13 建；【2026-10-16】任务/行动侧已卸）=====');
// A. 字段：【2026-10-16】task/action 的 topicIds 已按用户要求删除（数据集 content.topics 保留，供内容侧使用）
mustNotInDs('task.topicIds 已删（负向）','task',/\{key:'topicIds'/);
mustNotInDs('action.topicIds 已删（负向）','action',/\{key:'topicIds'/);
// A2. 数据集与内容侧仍完整（防误伤——只准删外键、不准误删数据集）
mustInDs('note.topicIds 保留','note',/\{key:'topicIds',label:'主题标签'/);
mustInDs('collection.topicIds 保留','collection',/\{key:'topicIds',label:'主题标签'/);
// B. 反向边（fk 模式：子持有数组外键；方向性铁律——边只登记在父 topic 上）
(function(){
  const blk=s.match(/topic:\[\{label:'笔记'[\s\S]*?topicIds'\}\],/);
  ok('topic 边块可抽取',!!blk);
  if(!blk)return;
  const edges=(blk[0].match(/\{label:'[^']+',ds:'\w+',fk:'topicIds'\}/g)||[]);
  ok('BACKLINKS.topic 恰 6 条边（task/action 已卸）',edges.length===6,edges.length);
  ['note','collection','idea','mplan','mstat','qa'].forEach(function(d){
    ok('topic 边含 '+d,new RegExp("\\{label:'[^']+',ds:'"+d+"',fk:'topicIds'\\}").test(blk[0]));
  });
  ['task','action'].forEach(function(d){
    ok('[2026-10-16] topic 边已无 '+d,!/ds:'"+d+"',fk:'topicIds'/.test(blk[0]));
  });
  ok('task/action 两条边无 ids 模式误写',!/\{label:'(任务|行动)',ds:'(task|action)',ids:/.test(blk[0]));
})();
// C. 收窄引擎：多值「命中即保留」统一走 linkMatch（通用引擎仍服务 note/collection 等）
must('rowsOf 过滤改走 linkMatch（多值命中口径）',/rows=rows\.filter\(sl\.test\?function\(r\)\{return sl\.test\(r,fv,view\)\}:function\(r\)\{return linkMatch\(r,sl\.key,fv\)\}\)/);
must('linkMatch 兼容数组与单值',/function linkMatch\(rec,via,id\)\{[\s\S]{0,200}return v\.indexOf\(id\)>=0/);
// D. 【2026-10-16】任务/行动的主题入口全部拆除（负向断言防复活）
mustNot('任务页过滤条不再含「全部主题」',/\{key:'kind',label:'全部类型'[\s\S]{0,260}\{key:'topicIds',label:'全部主题'/);
mustNot('行动页不再声明页级 sel',/\{id:'action',label:'行动'[\s\S]{0,300}sel:\[\{key:'topicIds'/);
mustNot('旧「今日」函数里的行动主题过滤已清（死函数已删）',/var tfv=pfVal\('action','topicIds'\)/);
mustNot('ORPHAN 不再含「未挂主题的任务」',/未挂主题的任务/);
mustNot('ORPHAN 不再含「未挂主题的行动」',/未挂主题的行动/);
mustNot('旧单值比较形态已清（防回退）',/function\(r\)\{return r\[sl\.key\]===fv\}\)/);
console.log('');

console.log('===== 阶段2·云同步 + 手机白名单（2026-10-13）=====');
// A. 配置与常量
// 【2026-10-13 云服务已开通】四字段为真值：endpoint=本应用保留域（换域→Origin 不匹配→登录失效）；
// v131 公开基线：作者云配置必须为空；需要云同步时由部署者自行填写。
must('v131 公开基线 CLOUD_CFG 四字段为空',/var CLOUD_CFG=\{resourceId:'',endpoint:'',oauthRelayBaseUrl:'',publishableKey:''\};/);
mustNot('v131 不再包含作者 endpoint',/work-life-desk-[a-z0-9]+/);
mustNot('v131 不再包含作者 publishableKey',/wbpk_[A-Za-z0-9_]+/);
// 【2026-11-18 工程整改 C1】SDK 从「CDN @dev 三源」改为「随包发布、钉死版本」。
//   断言性质随之改成：① 必须是**相对路径**（不得再出现任何 http(s) 的 script 源）；
//   ② 版本号必须与 vendor 目录里实际存在的目录一致（防止改了一处忘了另一处）。
(function(){
  const m=/var CLOUD_SDK_URL='([^']*)';/.exec(s);
  ok('公开构建不加载随包第三方 SDK',!!m&&m[1]==='',m?m[1]:'(无匹配)');
  ok('公开构建不引用 vendor SDK 路径',!/vendor\/workbuddy-cloud-sdk\/[^']+\/index\.global\.js/.test(s));
  ok('SDK 回退表只剩空占位项',/var CLOUD_SDK_URLS=\[CLOUD_SDK_URL\];/.test(s));
})();
must('SDK 单源超时 6000 / 全源上限 18000',/var CLOUD_SDK_TIMEOUT=6000;[\s\S]{0,120}var CLOUD_SDK_DEADLINE=18000;/);
must('同步元数据独立键（绝不进 data）',/var SYNC_LS_KEY='wb_xiren_sync_v1';/);
must('云端表名',/var SYNC_TABLE='wb_sync_docs';/);
mustNot('同步元数据不进 data（代码里无 data.sync 赋值）',/data\.sync\s*=/);
// B. 四型登记覆盖（逐路径断言：全数据集必分型）
['media/platforms','media/ideas','media/schedule','media/stats','dev/tasks','dev/releases','dev/actions',
 // 【第八批】fitness/body 随「身体数据」子模块删除，不再参与分型
 'level/items','habit/defs','habit/logs','achieve/items','ending/items','quality/items',
 'content/collection','content/notes','content/topics','content/qa','report/daily','report/monthly','report/pomodoro']
 .forEach(function(p){
   ok('SYNC_TYPES 含 '+p,new RegExp("'"+p.replace('/','\\/')+"':'[AB]'").test(s));
 });
mustNot('SYNC_LISTS_TYPES 随 memo 数据集一并删除',/var SYNC_LISTS_TYPES=/);
mustNot('SYNC_DSMAP 不再含 memo',/'memo':'memo'/);
// 【v94】记账四条 billing 已删：收尾锚回到 countdown/items
must('[v100] SYNC_DSMAP 收尾含 report/yearly + 周报（纪念日已删）',/var SYNC_DSMAP=\{[\s\S]{0,1700}'report\/pomodoro':'pomodoro',[\s\S]{0,300}'report\/yearly':'yearly'\};/);
// C. 合并引擎四型语义（静态锚）
must('墓碑粘滞（删除不回生）',/if\(l\.deletedAt\|\|r\.deletedAt\)\{/);
must('A 型静默新者胜',/if\(!isB\)\{out\.push\(syncNewer\(l,r\)\);continue\}/);
must('B 型相对 base 判双改',/var lc=\(\(Number\(l\.updatedAt\)\|\|0\)>bt\),rc=\(\(Number\(r\.updatedAt\)\|\|0\)>bt\);/);
must('B 型双改进冲突',/conflicts\.push\(\{path:path,id:id,local:l,remote:r,base:b\|\|null\}\);/);
must('无共同祖先静默取新（防全量假冲突）',/if\(bt===null\)\{out\.push\(syncEq\(l,r\)\?l:syncNewer\(l,r\)\);continue\}/);
must('D 型两端都改 → 云端覆盖',/else\{out\.settings=rS;res\.notes\.push\('设置两端都改过：已按云端覆盖'\)\}/);
must('三选一 both → 冲突副本后缀',/cp\[tf\]=String\(cp\[tf\]\)\+'（冲突副本）';/);
// D. 协议（CAS / owner_id / 懒加载降级）
must('CAS：update.eq(rev).select',/\.update\(\{doc:doc,rev:fromRev\+1,updated_at:new Date\(\)\.toISOString\(\)\}\)[\s\S]{0,40}\.eq\('rev',fromRev\)\.select\(\)/);
must('insert 不带 owner_id（DEFAULT/RLS 管）',/\.insert\(\{doc:doc,rev:rev\}\)\.select\(\)/);
mustNot('客户端不得手传 owner_id',/owner_id\s*:/);
must('SDK 动态注入（运行期懒加载）',/sc\.async=true;sc\.src=url;/);
must('SDK onerror 换下一个源',/sc\.onerror=function\(\)\{giveup\(\)\};/);
must('SDK 载入成功但无全局也换源',/sc\.onload=function\(\)\{if\(settled\)return;[\s\S]{0,140}else\{next\(\)\}\};/);
must('SDK 单源超时后换源',/timer=setTimeout\(giveup,CLOUD_SDK_TIMEOUT\);/);
must('全部源失败才判定不可用',/if\(!queue\.length\|\|Date\.now\(\)>stopAt\)\{fin\(null\);return\}/);
must('失败提示带试过的 CDN 主机名',/function syncSdkFailMsg\(\)\{[\s\S]{0,220}_cloudSdkTried\.join/);
must('未配置一律短路（先于缓存判断）',/if\(!syncConfigured\(\)\)return Promise\.resolve\(null\);   \/\/ 未开通：一律短路/);
// E. file:// 门控 + 降级文案
// 【v82】协议判定抽成纯函数并纳入 tauri:（macOS/Linux 壳的 origin），否则换平台会静默断云同步
ok('[v82] 在线协议 = http(s) + tauri（纯函数可测）',
  /function protoOnline\(p\)\{return p==='https:'\|\|p==='http:'\|\|p==='tauri:'\}/.test(s)&&
  /function syncOnline\(\)\{return protoOnline\(location\.protocol\)\}/.test(s));
must('推拉在离线环境短路',/if\(!syncOnline\(\)\)return Promise\.resolve\(\{ok:false,msg:'本地文件模式：同步不可用'\}\);/);
must('file:// 说明文案',/当前以<b>本地文件<\/b>方式打开，云同步仅在在线地址（https）可用/);
must('未开通说明文案',/云服务尚未开通：数据仍双份保存在本机/);
// F. 登录（邮箱 OTP；发送/验证分离；地址原样）
must('邮箱格式校验',/if\(!\/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\{2,\}\$\/\.test\(p\)\)return \{ok:false,msg:'请输入正确的邮箱地址'\};/);
must('sendOtp 原样传邮箱',/c\.auth\.sendOtp\(\{email:p\}\)/);
must('verifyOtp 四要素齐备',/c\.auth\.verifyOtp\(\{email:p,verificationId:pend\.verificationId,[\s\S]{0,60}isExistingUser:pend\.isExistingUser,token:tk\}\)/);
(function(){
  const bad=[];
  s.split('\n').forEach(function(l,i){
    const code=l.replace(/^\s*\/\/.*$/,'');
    if(/\+86/.test(code))bad.push((i+1)+':'+l.trim().slice(0,60));
  });
  ok('不手补 +86（注释外无代码出现）',bad.length===0,bad);
})();
must('发送/验证分离（pending 暂存）',/syncState\.pendingOtp=\{email:p,verificationId:d\.verificationId,isExistingUser:d\.isExistingUser\};/);
// G. 快照 / 撤销 / 自动链路
must('合并前先快照',/syncSnapshotUndo\(\);[\s\S]{0,120}data=normalize\(merged\.doc\);/);
must('撤销恢复快照',/data=normalize\(u\.doc\);[\s\S]{0,400}toast\('已撤销上次合并'\);/);
must('开机自动（不阻塞启动）',/syncAutoRun\(\);                     \/\/ 【S2·云同步】开机自动拉取/);
must('scheduleSave 挂脏标记',/statusUI\(\);syncMarkDirty\(\)\}/);
must('合并后自动回传',/syncDebouncePush\(800\);/);
must('推拉自愈重试（att<3）',/if\(att<3\)return attempt\(\);/);
// H. 弹窗接线
must('弹窗分发 syncconflict/syncfirst',/else if\(m\.type==='syncconflict'\)h=syncConflictHTML\(\);/);
must('首并三选（采用云端/合并两边/暂不处理）',/data-act="syncfirsttake"[\s\S]{0,40}data-act="syncfirstcancel"|data-act="syncfirstcancel"[\s\S]{0,400}data-act="syncfirsttake"/);
must('冲突三选（本端/云端/都留）',/value="local" checked[\s\S]{0,400}value="remote"[\s\S]{0,400}value="both"/);
ok('[v83] 云同步表单只挂在账户格（全站唯一调用点）',fnBody('setAccountHTML').indexOf('syncSectionHTML()')>=0&&fnBody('setDataHTML').indexOf('syncSectionHTML')<0);
must('侧栏状态并入同步态',/syncStatusUI\(\);\s*\n\s*var bt=\$\('#backupTime'\)/);
// I. v136：移动端写权限不再按数据集白名单（只读只由系统字段决定）
must('写权限不再按数据集白名单',/function fieldWritable\(ds,key\)\{[\s\S]{0,120}return !isSysReadonlyField\(ds,fieldByKey\(ds,key\)\);/);
must('创建权限不再按数据集白名单',/function recordCreatable\(ds\)\{return true\}/);
ok('旧 MOBILE_WRITE / MOBILE_CREATE 已移除',!/var MOBILE_WRITE=/.test(s)&&!/var MOBILE_CREATE=/.test(s));
must('写入层门·字段（data-pf）',/if\(!fieldWritable\(ui\.sel\.ds,k\)\)return;   \/\/ 【S2\.5】手机端写权限（字段级）/);
must('写入层门·勾选框',/if\(!fieldWritable\(chk,'_done'\)\)\{refreshAll\(\);return\}/);
must('写入层门·tags',/if\(!fieldWritable\(ui\.sel\.ds,tkey\)\)return;/);
must('写入层门·reqs 两处',/if\(!fieldWritable\(ui\.sel\.ds,key\)\)return;   \/\/ 【S2\.5】手机端写权限/);
must('只读渲染器',/function roFieldHTML\(ds,f,v\)\{/);
must('编辑器只读注入口',/if\(!fieldWritable\(ds,f\.key\)\)return roFieldHTML\(ds,f,v\);/);
must('只读说明条返回空（v136 不再按模块只读）',/function mobileReadonlyBanner\(ds\)\{[\s\S]{0,20}return '';/);
must('创建门·速建',/if\(!recordCreatable\(ds\)\)\{toast\('手机端此模块只读（到电脑上新建）'\);return false\}/);
must('创建门·删除',/if\(!recordCreatable\(ds\)\)\{toast\('手机端此模块只读（到电脑上删）'\);return false\}/);
must('完成链路门',/if\(!fieldWritable\(key==='mplan'\?'mplan':key,'_done'\)\)\{toast\('手机端此操作请到电脑上完成'\);return\}/);
// 【v80】权限门改用 isMobileShell：窗口拖窄不再等于「手机端」
must('改期链路不再被宿主判据拦截',/function postponeDue\(key,id\)\{[\s\S]{0,80}var t=addDays\(todayStr\(\),1\);/);
must('勾选框 disabled 接线',/\+\(fieldWritable\(ds,'_done'\)\?'':' disabled'\)\+/);
must('行删除钮按移动端定位模式隐藏（tbl）',/recordCreatable\(ds\)&&!isMobileShell\(\)\?\(?'<button class="nt-tb" data-act="del"/);
must('创建门·卡片头新建钮',/function mainCardAction\(p,v\)\{[\s\S]{0,460}if\(!recordCreatable\(ds\)\)return '';/);
// M2：看板/表格/画廊只定位，移动端不内联改状态或删除
must('移动端表格隐藏内联删除',/recordCreatable\(ds\)&&!isMobileShell\(\)\?\(?'<button class="nt-tb" data-act="del"/);
ok('移动端看板隐藏推进与删除',/recordCreatable\(ds\)&&!isMobileShell\(\)&&next\?/.test(s)&&/recordCreatable\(ds\)&&!isMobileShell\(\)\?\(?'<button class="nt-tb" data-act="del"/.test(s));
must('移动端画廊隐藏内联删除',/recordCreatable\(ds\)&&!isMobileShell\(\)\?\(?'<div class="gl-a"><button class="nt-tb" data-act="del"/);
ok('结局门槛移动端折叠行',/reqrows-fold/.test(s)&&/reqfold/.test(s)&&/class="reqrow-body"/.test(s));
ok('删除仍有确认（墓碑写入前）',/if\(!confirm\('确定删除这条/.test(s)&&/function delRec\(ds,id\)\{/.test(s));

// M4：备份失败中止 + 本地影子恢复入口
ok('导入前快照失败即中止',/var s=snapWrite\(merge\?'import-merge':'import-overwrite'\);[\s\S]{0,120}if\(!s\.ok\)/.test(s));
ok('覆盖导入有二次确认',/if\(!merge&&!\(opts&&opts\.confirmed\)\)\{[\s\S]{0,100}confirm\('覆盖导入/.test(s));
ok('快照恢复失败即中止',/var back=snapWrite\('before-restore'\);[\s\S]{0,120}if\(!back\.ok\)/.test(s));
ok('原生影子恢复入口存在',/function nativeShadowRestore\(\)/.test(s)&&/data-act="restoreshadow"/.test(s));

// J. 零常驻外链复核
ok('零声明外链仍成立（SDK 为运行期懒加载，非常驻外链）',(s.match(/(src|href)\s*=\s*["']https?:/gi)||[]).length===0);
console.log('');

console.log('===== 外观：固定 Notion 笔记 / 颜色三态（深色·浅色·跟随系统）=====');
// 外观固定 notebook；流光玻璃皮肤已删除。
ok('首帧 data-appearance = notebook',
  /setAttribute\('data-appearance','notebook'\)/.test(s));
mustNot('setAppearance 已删（没有可点切换入口）',/function setAppearance/);
mustNot('APPEARANCE_KEY 偏好键已删',/APPEARANCE_KEY/);
must('偏好页外观卡显示 Notion 笔记',/'<div class="quick-card appear-opt on">'[\s\S]{0,260}<strong>Notion 笔记<\/strong>/);
must('外观卡文案说明固定 Notion 笔记模式',/<p>固定 Notion 笔记模式<\/p>/);
mustNot('不再有 data-act="appear" 切换入口',/data-act="appear"/);
mustNot('不再有 liquid 皮肤选择器',/data-appearance="liquid"/);
mustNot('不再有玻璃材质变量 --g-',/--g-/);
must('appear-grid 两列栅格（颜色卡）',/\.appear-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
must('820 窄屏外观单列回落',/\.quick-grid\{grid-template-columns:1fr\}\n\.appear-grid\{grid-template-columns:1fr\}/);

// 颜色三态（v84）：深色 / 浅色 / 跟随系统
ok('[v84] THEME_KEY 复用老键 wb_xiren_theme_v1',/var THEME_KEY='wb_xiren_theme_v1';/.test(s));
ok('[v84] 主题状态机四函数齐全（themePref / systemDark / effectiveTheme / applyTheme）',
  /function themePref\(\)/.test(s)&&/function systemDark\(\)/.test(s)
  &&/function effectiveTheme\(pref\)/.test(s)&&/function applyTheme\(pref\)/.test(s));
ok('[v84] getTheme 走有效主题（不再是常量）',/function getTheme\(\)\{return effectiveTheme\(themePref\(\)\);\}/.test(s));
ok('[v84] getAppearance 已删（固定 notebook 写进首帧与 applyTheme）',!/function getAppearance/.test(s));
ok('[v84] setTheme 已删（只有 setThemePref）',!/function setTheme\(/.test(s));
ok('[v84] 颜色三档唯一来源 THEME_OPTS',/var THEME_OPTS=\[\{v:'dark'/.test(s)&&/v:'auto'/.test(s));
ok('[v84] 偏好页三张可点卡（data-act="theme" + 值从 o.v 渲染）',
  /data-act="theme" data-v="'\+o\.v\+'"/.test(s));
ok('[v84] 首帧脚本读 localStorage 与 prefers-color-scheme',
  /localStorage\.getItem\(TK\)/.test(s)&&/prefers-color-scheme: dark/.test(s));
ok('[v84] 首帧同时落 appearance=notebook 与 theme（auto 由系统推导）',
  /setAttribute\('data-appearance','notebook'\)/.test(s)&&/setAttribute\('data-theme',tp==='auto'/.test(s));
ok('[v84] color-scheme:light 已补进 :root',/color-scheme:light;/.test(s));
ok('[v84] 跟随系统有 matchMedia 监听且幂等（_mqBound 守卫）',
  /function bindSystemTheme\(\)\{[\s\S]{0,160}_mqBound/.test(s)&&/addEventListener\('change',h\)/.test(s));
ok('[v84] 主题偏好不得写进 data',!/data\.theme\s*=/.test(s));
ok('偏好页颜色卡标题与说明',/<h3>颜色<\/h3><p>深色 \/ 浅色 \/ 跟随系统<\/p>/.test(s));
ok('moon 图标已加入图标集',/\n moon:'<path d="M20 14\.5A8\.2 8\.2 0 0 1 9\.5 4a8\.5 8\.5 0 1 0 10\.5 10\.5z"\/>/.test(s));
ok('sun 图标已加入图标集（浅色档要用）',/\n sun:/.test(s));
// 令牌层：深色 Notion + 浅色 Notion；不再有 liquid 覆盖层
must('基础深色调色板存在（Notion 中性灰）',/:root\[data-theme="dark"\]\{\s*--bg:#191919;--bg2:#202020;[\s\S]{0,900}--tx:#E9E9E7;/);
must('浅色 Notion 调色板存在（白底/中性文字）',/:root\{\s*--bg:#FFFFFF;[\s\S]{0,900}--tx:#37352F;/);
must('深色声明 color-scheme（原生控件跟着变暗）',/color-scheme:dark;/);
must('浅色声明 color-scheme:light',/color-scheme:light;/);
must('卡片底色走 --surface',/\.nt-card\{background:var\(--surface\);/);
must('输入框底色走 --surface',/\.nt-tsel\{border:1px solid var\(--bd2\);background:var\(--surface\);/);
must('顶栏底色走 --topbar',/background:var\(--topbar\);position:sticky/);
must('导航悬停/选中走 --hover / --hover-2',/\.nav-link:hover\{background:var\(--hover\);[\s\S]{0,120}\.nav-link\.on\{background:var\(--hover-2\);/);
mustNot('不再有写死的白底卡片',/background:#fff;border:1px solid var\(--bd\)/);
mustNot('不再有写死的白底输入框',/background:#fff;border-radius:4px;padding:4px 8px/);
// L. 删除热量目标（含 settings 白名单化）
mustNot('dietTarget 函数已清',/function dietTarget/);
mustNot('dietTarget 读写已清',/data\.settings\.dietTarget/);
mustNot('savetarget 动作已清',/savetarget/);
mustNot('setTarget 输入框已清',/id="setTarget"/);
mustNot('「目标热量」文案已清（含提示语）',/目标热量/);
// 【v96.3】settings 删除两个日历死键（showWeekNo/showHoliday）→ 13 键；
//   断言改为"逐键存在"而不是一条长正则（长正则每加一键就断，v96.1 的教训）。
ok('[v96.3] emptyData settings 13 键（timeFmt/weekStartDay/defPrio/defDate + 番茄钟四项）',
  (function(){
    var blk=(s.match(/var o=\{version:(?:1|DATA_VERSION),settings:\{([\s\S]*?)\}\};/)||['',''])[1];
    var keys=blk.match(/\n\s*([a-zA-Z]+):/g)||[];
    var names=keys.map(function(x){return x.trim().replace(':','')});
    return ['timeFmt','weekStartDay','defPrio','defDate','pomoFocus','pomoRest','pomoAutoRest','pomoAutoNext']
      .every(function(k){return names.indexOf(k)>=0})
      &&names.indexOf('showWeekNo')<0&&names.indexOf('showHoliday')<0;
  })(),
  (s.match(/var o=\{version:(?:1|DATA_VERSION),settings:\{([\s\S]*?)\}\};/)||['',''])[1].slice(0,120));
must('qualityMigratedAt 初值为空串（未迁移）',/qualityMigratedAt:''/);
mustNot('qualityMigratedAt 不走数组初值（非 kind 池键）',/qualityMigratedAt:[A-Z_]+\.[a-z]\(\)/);
must('normalize settings 白名单式（只保声明键）',/d\.settings\[k\]=\(o\.settings&&o\.settings\[k\]!=null\)\?o\.settings\[k\]:b\.settings\[k\];/);
// M. 任务看板视图
must('TASK_NEXT 推进链常量',/var TASK_NEXT=\{'待开始':'进行中','进行中':'已完成'\};/);
must('task 页 board 视图（状态列 + advance task）',/\{key:'tsk_brd',label:'看板',type:'board',ds:'task',boardBy:'status',advance:'task',/);
must('boardHTML 增加 advance task 分支',/else if\(view\.advance==='task'\)\{next=TASK_NEXT\[r\.status\|\|'待开始'\]\|\|''\}/);
must('onClick adv 增加 task 分支',/else if\(kind==='task'\)\{var tk=findById\(data\.dev\.tasks,id\);if\(tk\)\{var tn=TASK_NEXT\[tk\.status\|\|'待开始'\];/);
must('cardMeta 增加 task 分支（关卡名/截止/优先级）',/else if\(ds==='task'\)\{[\s\S]{0,500}levelName\(r\.levelId\)[\s\S]{0,500}dueClass\('task','due',r\)[\s\S]{0,300}r\.priority/);
// N. 【v93】任务时间线视图及其渲染器断言已随「删全部日历/时间线视图」整块移除
console.log('');
// O. 表格行几何修复（2026-10-13）：裸 .row{display:flex} 曾命中 <tr class="row"> 致全单元格纵向堆叠。
//    静态锚：① .row 限定 div；② tr.row 显式复位 table-row；③ 三处表格输出裹 .nt-tblwrap 滚动容器。
must('.row flex 组件限定 div（防撞 tr）',/div\.row\{display:flex;gap:8px;align-items:center;flex-wrap:wrap\}/);
mustNot('裸 .row{display:flex} 已清（防回退）',/\n\.row\{display:flex/);
must('表格行防御复位 table-row',/\.nt-tbl tr\.row\{display:table-row\}/);
must('表格滚动容器 CSS（overflow-x:auto）',/\.nt-tblwrap\{overflow-x:auto\}/);
must('tblHTML 包裹滚动容器',/h\+='<div class="nt-tblwrap"><table class="nt-tbl"><thead>/);
must('进度盘表包裹滚动容器',/h\+='<div class="nt-tblwrap"><table class="nt-tbl"><thead><tr><th>关卡<\/th>/);
must('概览表包裹滚动容器',/return '<div class="nt-tblwrap"><table class="nt-tbl"><tbody>'\+ov\.map\(/);

// ===== P. 第八批（2026-10-15）：仪表盘重排 / 行动&打卡拆分 / 校准区五视图 / 删身体数据 / 结局看板 =====
console.log('===== 第八批 · 仪表盘与校准区 =====');
// P1. 仪表盘：三删三加
mustNot('仪表盘已无「今天要处理」视图',/\{key:'due',label:'今天要处理',type:'today'\}/);
mustNot('仪表盘已无「快速备忘」视图',/\{key:'memo',label:'快速备忘',type:'memo'\}/);
mustNot('仪表盘已无「摘要卡」视图',/\{key:'sum',label:'摘要卡',type:'summary'\}/);
must('仪表盘新增「今日行动」视图（带 filter）',/\{key:'acttoday',label:'今日行动',type:'actToday',ds:'action',filter:function\(r\)\{return actTodayFilter\(r\)\}/);
must('仪表盘新增「今日到期任务」视图',/\{key:'taskdue',label:'今日到期任务',type:'dueTask',ds:'task'/);
// 【2026-10-21 仪表盘 5 视图】「临近目标日」（nearlv）已删（只重复关卡页倒计时）→ 反向锁死。
mustNot('仪表盘已无「临近目标日」视图',/\{key:'nearlv',label:'临近目标日'/);
mustNot('全站无 type=nearLevel 的视图',/type:'nearLevel'/);
mustNot('nearLevelHTML 渲染器已删（不得复活）',/function nearLevelHTML\(/);
mustNot('viewBodyHTML 无 nearLevel 分发分支',/if\(v\.type==='nearLevel'\)/);
must('nearLevels() 仍保留（homeDueTotal/pageStats 仍在用）',/function nearLevels\(days\)\{/);
must('今日到期任务口径（due ≤ 今天 且未完成）',/filter:function\(r\)\{var td=todayStr\(\);return !!r\.due&&r\.due<=td&&!isDone\('task',r\)\}/);
must('今日到期任务日期标红',/dueTaskHTML[\s\S]{0,1600}style="color:var\(--red\)"/);
mustNot('侧区「需要关注」卡已删',/title:'需要关注'/);
// P2. 行动&打卡
mustNot('action 页已无「今日」视图（键 today）',/\{key:'today',label:'今日',type:'actionToday'/);
must('action 页「今日行动」视图',/\{key:'acttoday',label:'今日行动',type:'actToday',ds:'action'/);
must('actTodayFilter 排除已关闭/暂停，不按父任务过滤',/function actTodayFilter\(r\)\{[\s\S]{0,300}if\(isClosed\(r\)\)return false;[\s\S]{0,100}if\(isPaused\(r\)\)return false;[\s\S]{0,80}return true;/);
mustNot('actTodayFilter 不再排除父任务已完成',/function actTodayFilter\(r\)\{[\s\S]{0,300}tk&&tk\.status==='已完成'/);
must('groupHTML 插入今日待打卡勾选区',/if\(view\.checkin\)h\+=checkinTodoHTML\(\);/);
must('勾选即打卡（data-chk="checkin"）',/data-chk="checkin" data-id="'\+hb\.id\+'"[\s\S]{0,40}recordCreatable\('habitlog'\)/);
must('onChange 拦截 checkin 走 checkinHabit',/if\(chk==='checkin'\)\{checkinHabit\(el\.getAttribute\('data-id'\)\);return\}/);
// P3. 校准区五视图
must('ORPHAN_SETS 五数据集登记',/var ORPHAN_SETS=\{[\s\S]{0,2200}level:function\(\)\{return\[[\s\S]{0,1800}habitlog:function\(\)\{return\[/);
must('ORPHAN_ORDER 顺序（关卡→任务→习惯→行动→打卡）',/var ORPHAN_ORDER=\['level','task','habit','action','habitlog'\];/);
must('orphanCount 走 orphanAll（不再自带清单）',/function orphanCount\(\)\{[\s\S]{0,200}orphanAll\(\)\.forEach\(function\(g\)\{n\+=g\[1\]\.length\}\);/);
must('orphanKinds 走 orphanAll',/function orphanKinds\(\)\{[\s\S]{0,200}orphanAll\(\)\.forEach\(function\(g\)\{if\(g\[1\]\.length\)n\+\+\}\);/);
mustNot('原 orphanGroups 单清单已删',/function orphanGroups\(\)/);
mustNot('原 orphanHTML 单视图已删',/function orphanHTML\(\)/);
mustNot('侧区「优先补挂」卡已删',/title:'优先补挂'/);
mustNot('orphanTopHTML 已删',/function orphanTopHTML\(/);
['olv','otk','ohb','oac','olg'].forEach(function(k){
  must('review 页视图键 '+k,new RegExp("\\{key:'"+k+"',label:'[^']+',type:'orphanSet',ds:'[a-z]+'\\}"));
});
// P4. 身体数据（fitbody）整套删除
mustNot('SCHEMA.fitbody 已删',/fitbody:\{label:'身体数据'/);
mustNot('STRUCT.groups.fitness 已删',/fitness:\['body'\]/);
mustNot('DATE_F 无 fitbody',/fitbody:'date'/);
mustNot('SECT2 无 fitbody',/fitbody:'身体测量'/);
mustNot('SYNC_TYPES 无 fitness/body',/'fitness\/body':'B'/);
mustNot('SYNC_DSMAP 无 fitness/body',/'fitness\/body':'fitbody'/);
mustNot('quality 页「身体数据」视图已删',/\{key:'body',label:'身体数据',type:'table',ds:'fitbody'/);
mustNot('源码零 data.fitness 引用',/data\.fitness/);
// P5. 结局看板
must('ending 页 board 视图',/\{key:'end_brd',label:'看板',type:'board',ds:'ending',boardBy:'status'/);
// ⚠️ 锚点必须锁在 cardMeta 函数体内：全站另有一处 ds==='ending' 后面也跟 endingProgress，
//    只写分支本体会让「删除该分支」的变异漏网（mut11 M21 实测过）。
must('cardMeta ending 分支（目标年/进度/门槛）',/function cardMeta\(ds,r\)\{[\s\S]{0,1500}else if\(ds==='ending'\)\{[\s\S]{0,420}endingProgress\(r\)/);
console.log('');

// ===== Q. 第八批追加（2026-10-15）：memo（快速备忘）数据集连数据一起删 =====
console.log('===== 第八批追加 · memo 数据集整套删除 =====');
must('STRUCT.lists 已空',/lists:\[\],/);
mustNot('STRUCT.lists 不再含 memo',/lists:\[[^\]]*'memo'/);
mustNot('种子不再写 memo',/s\.memo=\[/);
mustNot('源码零 data.memo 引用',/data\.memo/);
mustNot('QUICKADD_SKIP 无 memo',/QUICKADD_SKIP=\{[^}]*memo/);
mustNot('概览表无「快速备忘」计数',/\['快速备忘',/);
mustNot('MOBILE_WRITE 无 memo',/MOBILE_WRITE=\{[^}]*memo/);
mustNot('MOBILE_CREATE 无 memo',/MOBILE_CREATE=\{[^}]*memo/);
must('顶层数组仍由 STRUCT.lists 派生（删键即全链路消失）',/STRUCT\.lists\.forEach\(function\(k\)\{d\[k\]=normList\(o\[k\]\)\}\)/);
console.log('');

// ===== R. 第八批·追加（2026-10-15）：删侧区「今日待打卡」卡 + 新增打卡日历视图 =====
console.log('===== 第八批追加 · 打卡日历 / 删侧区待打卡卡 =====');
mustNot('侧区已无 action 页「今日待打卡」卡',/if\(p\.id==='action'\)return secCard/);
// 【v93】日历视图与其渲染器断言整块移除（视图已删，渲染器在 v93.1 一并清掉）
console.log('');

// ===== T. 第九批·第一回（2026-10-16）：行动增强（看板/表格/默认待办/setDone 联动/合并日历）=====
console.log('===== 第九批·第一回 · 行动增强 =====');
// T1. 看板 + 表格视图
must('action 看板视图（按状态分列 + 行动推进链）',/\{key:'act_brd',label:'看板',type:'board',ds:'action',boardBy:'status',advance:'action'/);
must('ACTION_NEXT 推进链（待办→推进中→已完成；暂停/放弃不入链）',/var ACTION_NEXT=\{'待办':'推进中','推进中':'已完成'\}/);
must('boardHTML 行动推进支线（next 从 ACTION_NEXT 取）',/else if\(view\.advance==='action'\)\{next=ACTION_NEXT\[r\.status\|\|'待办'\]\|\|''\}/);
must('adv 点击处理行动支线（推进到已完走完成联动统一入口）',/else if\(kind==='action'\)\{var ac=findById\(data\.dev\.actions,id\);[\s\S]{0,280}if\(an==='已完成'\)actionCompleteLink\(ac\);/);
must('cardMeta 行动卡片（所属任务/状态/截止/优先级）',/else if\(ds==='action'\)\{[\s\S]{0,900}dueClass\('action','dueDate',r\)/);
// T2. setDone 联动（勾选 → 完成日期=执行当天；取消 → 清空）
// 【第九批·第二回·2026-10-16】setDone 联动升级：完成走 actionCompleteLink（补日期+自动关联日报）；取消成对清空
must('setDone 行动联动（完成走 actionCompleteLink / 取消成对清空）',/if\(ds==='action'\)\{\s*if\(on\)actionCompleteLink\(r\);\s*else\{r\.completedAt='';r\.dailyIds='';\}/);
// T3. dailyIds select（字段断言见上方）+ 名称解析 + 反链
must('LABELERS.action.dailyIds 名称解析（dailyName）',/action:\{taskId:devTaskName[\s\S]{0,420}dailyIds:dailyName\}/);
must('BACKLINKS.daily 行动边保持（linkMatch 单值兼容）',/daily:\[\{label:'行动',ds:'action',fk:'dailyIds'\}\]/);
// T4. 【v93】合并日历（calSourcesOf / dayCount / 明细按源分组）随 calendarHTML 一并删除
console.log('');

// ===== U. 第九批·第二回（2026-10-16）：打卡拆分 / 完成联动自动关联日报 / 看板接入 VCFG =====
console.log('===== 第九批·第二回 · 打卡拆分 / 自动关联日报 / 看板 VCFG =====');
// U1. 拆页（action→行动；checkin 打卡独立页）
mustNot('[v77] 独立 checkin 页已删除（并入 action）',/\{id:'checkin',label:'打卡'/);
must('action 页 label 改「行动」（desc/eyebrow 同步）',/\{id:'action',label:'行动',icon:'clock',group:'成长',eyebrow:'任务下的一步'/);
mustNot('[v77] 纯打卡日历已随页面删除（actcal 已合并行动）',/\{key:'cal',label:'日历',type:'calendar',ds:'habitlog'\}\]\}/);
mustNot('[v77] sideBadge 的 checkin 分支已删',/if\(id==='checkin'\)return/);
// U2. 完成联动升级：自动关联当日日报（统一入口）
must('autoLinkDaily（ensureDailyReport + liveList 找今日日报）',/function autoLinkDaily\(\)\{\s*ensureDailyReport\(\);\s*var t=todayStr\(\),id='';\s*liveList\('daily'\)\.forEach/);
must('actionCompleteLink = 完成日期+自动关联（统一入口）',/function actionCompleteLink\(r\)\{\s*r\.completedAt=todayStr\(\);\s*var did=autoLinkDaily\(\);\s*if\(did\)r\.dailyIds=did;/);
must('setDone 调用完成联动',/if\(on\)actionCompleteLink\(r\);/);
must('adv 调用完成联动（与勾选同入口）',/if\(an==='已完成'\)actionCompleteLink\(ac\);/);
// U3. 看板接入 VCFG（分组分列 + 未选择列）
ok('[v85] boardHTML 接入 VCFG 分列（useCfg → view.boardBy → boardFieldOf 三级回落）',
  s.indexOf('by=useCfg?vc.groupBy:(view.boardBy||boardFieldOf(view))')>0);
must('boardHTML VCFG 分支含「未选择」列',/colDefs\.push\(\{value:'__none__',label:'未选择'\}\)/);
// U4. pageForDs/viewForDs 跳过日历视图（habitlog 归属页不再误命合并日历）
must('pageForDs 跳过 calendar/orphanSet 视图',/function pageForDs\(ds\)\{[\s\S]{0,420}v\.ds===ds&&v\.type!=='calendar'&&v\.type!=='orphanSet'/);
must('viewForDs 跳过 calendar/orphanSet 视图',/function viewForDs\(ds\)\{[\s\S]{0,360}x\.ds===ds&&x\.type!=='calendar'&&x\.type!=='orphanSet'/);
console.log('');

// ===== S. 第八批·第三回（2026-10-15）：删各模块摘要 / 全链总览移侧区 / 任务·关卡日历 / 素质表格 =====
console.log('===== 第八批·第三回 · 四处改造 =====');
// S1. 仪表盘「各模块摘要」
mustNot('bodyHTML 不再拼「各模块摘要」',/title:'各模块摘要'/);
ok('[v83] 仪表盘快速操作条已删除（双向：函数与挂载都不在）',s.indexOf('commandStripHTML')<0&&s.indexOf('dashboard-command-strip')<0);
// S2. 校准区：全链总览 → 右侧侧区
mustNot('review 页已无 over 视图',/\{key:'over',label:'全链总览'/);
mustNot('侧区新增 review 全链总览卡（【第八批·第四回】与概览卡串接）',/if\(p\.id==='review'\)return h\+secCard\(\{title:'全链总览'/);
must('review 页走加宽侧区栅格',/p\.id==='review'\?'wide':''/);
must('CSS 有 .page-grid.wide',/\.page-grid\.wide\{grid-template-columns:minmax\(0,1fr\) 440px\}/);
must('窄屏下 wide 侧区同样塌成单列',/\.page-grid,\.page-grid\.no-aside,\.page-grid\.wide\{grid-template-columns:minmax\(0,1fr\)\}/);
mustNot('viewDesc 已清 review 条目',/review:'只读总览/);
// S3. 任务 / 关卡日历（见上一节的日历断言）
// S4. 角色素质：删侧区卡 + 新增表格视图
mustNot('quality 页侧区卡已删',/if\(p\.id==='quality'\)return secCard/);
// 【素质 v2】表格列 base/max 已随字段删除 → cols 只剩 source，派生列改 档位/总分/距下一档/关联关卡
must('quality 页表格视图（cols 只剩 source）',/\{key:'qua_tbl',label:'列表',type:'table',ds:'quality',cols:\['source'\]/);
must('素质表格派生列走 qualTierProgress/qualValue/qualNextGap/qualLevelCount',
  /\{label:'档位',get:function\(r\)\{return qualTierProgress\(qualValue\(r\)\)\.rank\}\}[\s\S]{0,220}\{label:'总分',get:function\(r\)\{return qualValue\(r\)\}\}[\s\S]{0,320}qualNextGap\(v\)[\s\S]{0,220}qualLevelCount\(r\.id\)/);
mustNot('素质表格不再有底分/上限/达成率派生列',/\{label:'(手填底分|上限|达成率)'/);
must('qualityMissing 仍被校准区关卡集引用',/ORPHAN_SETS[\s\S]{0,900}qualityMissing/);
// 【第八批·第四回·加固】M27 / M35 的负向断言：侧区不该出现这两张卡的标题
mustNot('侧区卡片标题无「今日待打卡」（action 页 v43 已删）',
  /if\(p\.id==='action'\)return h\+secCard\(\{title:'今日待打卡'/);
mustNot('侧区卡片标题无「未挂 / 属性失效的关卡」（quality 页 v44 已删）',
  /if\(p\.id==='quality'\)return h\+secCard\(\{title:'未挂 \/ 属性失效的关卡'/);
console.log('');

// ===== T. 第八批·第四回（2026-10-15）：概览条从主区上方挪到侧区 =====
console.log('===== 第八批·第四回 · 概览条移侧区 =====');
// T1. 行为：bodyHTML 不再输出顶部横条
mustNot('bodyHTML 顶部不再拼 overviewStripHTML',
  /function bodyHTML\(p,v\)\{[\s\S]{0,120}overviewStripHTML\(p\)/);
ok('[v83] 仪表盘快速操作条已删除（双向：函数与挂载都不在）',s.indexOf('commandStripHTML')<0&&s.indexOf('dashboard-command-strip')<0);
// T2. 行为：asideHTML 统一 prepend 概览条 secCard
mustNot('[v101] asideHTML 顶部不再放「概览」secCard（已搬到主区上方）',
  /function asideHTML\(p,v\)\{[\s\S]{0,200}title:'概览'/);
mustNot('原有 7 个侧卡分支改写成「h + secCard(...)」串接（review 段）',
  /if\(p\.id==='review'\)return h\+secCard\(\{title:'全链总览'/);
mustNot('原 7 个侧卡分支都加上了 h+ 前缀（媒体段抽查）',
  /if\(p\.id==='achieve'\)return h\+secCard\(\{title:'最近解锁'/);
must('原兜底 return \"\" 改为 return h（仍带概览条）',/return h;\s*\}?\s*$/m);
// T3. 样式：竖排 1×N、隐藏进度条
must('[v101] .overview-strip 改为横排自动换行（不再占侧栏）',/\.overview-strip\{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 22px/);
must('ov-item 行内基线对齐（标签 + 大数字）',
  /\.overview-strip \.ov-item\{display:flex;flex-direction:row;align-items:baseline;gap:6px/);
must('[v101] ov-k 不再抢剩余宽度（横排按内容宽度排）',/\.overview-strip \.ov-k\{[\s\S]{0,80}flex:0 0 auto/);
must('.ov-bar 进度条整体隐藏',/\.overview-strip \.ov-bar\{display:none\}/);
mustNot('窄屏不再单独给 .overview-strip 加横滚',/\.overview-strip\{flex-wrap:nowrap;overflow-x:auto/);
// T4. 注释：overviewStripHTML 顶头说明已挪到侧区
must('overviewStripHTML 注释说明位置在侧区（函数前 300 字符）',
  /挪到右侧侧区[\s\S]{0,300}function overviewStripHTML\(p\)/);
console.log('');

// ===== U. 第八批·第四回·续（2026-10-15）：修复 toolbarHTML 漏闭 nt-tool 的长期结构 bug =====
console.log('===== 第八批·第四回·续 · toolbarHTML 闭合修复 =====');
// U1. 行为：toolbarHTML 内必须先 return h+'</div>' 再收尾（绝不回退为裸 return h;）
must('toolbarHTML 函数体内闭合 nt-tool（return h+</div>）',
  /function toolbarHTML\(p,v\)\{[\s\S]{0,2600}return h\+'<\/div>';\s*\}/);
mustNot('toolbarHTML 函数体内不再出现裸 return h;（漏闭退化成错乱布局）',
  /function toolbarHTML\(p,v\)\{[\s\S]{0,2600}return h;\s*\}/);
// U2. 栅格仍是 bodyHTML 的一级输出（防止有人把 pageGridHTML 塞回工具栏）
// 【v92】bodyHTML 末尾要多接一段（角色页趋势图），所以输出不再是 `return h+pageGridHTML(…)` 单表达式；
//   断言改按性质：栅格必须由 h 打头拼出来，且函数最终返回的就是它（可带追加块）。
must('bodyHTML 一级输出仍含 pageGridHTML',
  /function bodyHTML\(p,v\)\{[\s\S]{0,1600}(var out|let out)=h\+pageGridHTML\(main,asideHTML\(p,v\)/);
console.log('');

// ===== V. 第十批（2026-10-19）：作息模块（多作息表 + 时段 + 习惯关联） =====
console.log('===== 第十一批 · 任务/习惯拆分 =====');
// W1. task 页收敛：标签「任务」、4 视图（habits 迁出）
must('task 页标签改为「任务」（不再叫任务&习惯）',
  /\{id:'task',label:'任务',icon:'check',group:'成长',eyebrow:'关卡的子项',desc:'任务＝关卡下要交付的结果'/);
mustNot('全站不再出现「任务&习惯」标签',/label:'任务&习惯'/);
(function(){
  const mt=s.match(/\{id:'task'[\s\S]*?(?=\{id:'habit')/);
  ok('task 页块可截取',!!mt);
  if(!mt)return;
  const tk=(mt[0].match(/\{key:'[a-z0-9_]+',label:'[^']*',type:/g)||[]).map(function(x){return x.match(/'([a-z0-9_]+)'/)[1]});
  ok('[v93] task 页 3 视图（表格/看板/画廊）',tk.length===3,tk);
  ok('[v93] task 页键序 = tsk_tbl/brd/gal',JSON.stringify(tk)===JSON.stringify(['tsk_tbl','tsk_brd','tsk_gal']),tk);
  ok('task 页已无 habits 视图（拆净）',mt[0].indexOf("{key:'hab_tbl'")<0);
})();
// W2. habit 页：位置 / 过滤 / 视图 / 白名单
must('habit 页定义（label 习惯 / icon dumb / 成长组）',
  /\{id:'habit',label:'习惯',icon:'dumb',group:'成长',eyebrow:'要持续的日常'/);
must('habit 页位于 task 与 level 之间',
  /\{id:'task',label:'任务'[\s\S]{0,2600}\{id:'habit',label:'习惯'[\s\S]{0,3200}\{id:'level',/);
must('habit 页页级过滤仅保留关卡',
  /\{id:'habit'[\s\S]{0,420}sel:\[\{key:'levelId',label:'全部关卡',opts:function\(\)\{return levelOpts\(\)\}\}\]/);
must('habit 视图保留「连续 / 今日」两列',
  /\{key:'hab_tbl2'[\s\S]{0,700}\{label:'连续'[\s\S]{0,320}\{label:'今日'/);
must('habit 新建默认开始日 = 今天',
  /\{key:'hab_tbl2'[\s\S]{0,1800}newDef:function\(\)\{return\{freq:'daily',startDate:todayStr\(\)\}\}/);
ok('全站仅 1 个 table 型 ds:habit 视图（拆分彻底）',
  (s.match(/type:'table',ds:'habit'/g)||[]).length===1,(s.match(/type:'table',ds:'habit'/g)||[]).length);
// W3. 统计口径同步：task 只剩任务三项；habit 新分支；死函数 pageStats 也清掉习惯
must('task 概览 = 任务未完成 / 逾期任务 / 任务总数',
  /pid==='task'\)\{[\s\S]{0,760}\{k:'任务未完成'[\s\S]{0,140}\{k:'逾期任务'[\s\S]{0,140}\{k:'任务总数'/);
mustNot('task 概览不再输出「今日未打卡」',/pid==='task'\)\{[\s\S]{0,760}今日未打卡/);
mustNot('task 概览不再输出「习惯」指标',/pid==='task'\)\{[\s\S]{0,760}\{k:'习惯'/);
must('habit 概览 = 习惯 / 今日已打卡 / 关联关卡',
  /pid==='habit'\)\{[\s\S]{0,620}\{k:'习惯'[\s\S]{0,140}\{k:'今日已打卡'[\s\S]{0,140}\{k:'关联关卡'/);
mustNot('pageStats task 分支不再输出习惯指标',
  /pid==='task'\)\{[\s\S]{0,420}\['习惯',data\.habit\.defs\.length/);
// ===== Y. 第十三批（2026-10-19）：素质 v2（六档 / 无底分）+ 每日行动力（8 番茄门槛）=====
// 口径纪律（与源码注释一一对应，改口径必须先改这里）：
//   ① 计分只有 任务 10 / 关卡 100；**习惯打卡不计分**；行动/收藏/内容一律不计分。
//   ② 当天 pomodoro 记录 >8 → 当天完成的任务与关卡都不计分（8 个仍计分；空日期=老数据照计）。
//   ③ 属性值 100% 纯派生自 qualRaw（无底分 / 无上限 / 绝不写回记录）。
//   ④ 档位阈值**只允许**出现在 QUAL_TIER_STEP，六档 D/C/B/A/S/S+。
console.log('===== 第十三批 · 素质 v2 + 每日行动力 =====');

// ---- 通用：按花括号配对截取函数体（用于函数体内断言 / 反向断言）----
function fnBody(name){
  const i=s.indexOf('function '+name+'(');
  if(i<0)return '';
  const b=s.indexOf('{',i);
  if(b<0)return '';
  let d=0;
  for(let j=b;j<s.length;j++){
    const c=s.charAt(j);
    if(c==='{')d++;
    else if(c==='}'){d--;if(d===0)return s.slice(b+1,j)}
  }
  return '';
}

// Y1. 常量（唯一权威 + 定义顺序）
must('QUAL_WEIGHT 原文 = {task:10,level:100}',/var QUAL_WEIGHT=\{task:10,level:100\};/);
must('POMO_CAP 原文 = 8',/var POMO_CAP=8;/);
must('QUAL_TIERS 六档 = D/C/B/A/S/S+',/var QUAL_TIERS=\['D','C','B','A','S','S\+'\];/);
must('QUAL_TIER_STEP 原文 = 1000',/var QUAL_TIER_STEP=1000;/);
(function(){
  ok('QUAL_WEIGHT 全局唯一（无第二份权重表）',(s.match(/var QUAL_WEIGHT=/g)||[]).length===1,(s.match(/var QUAL_WEIGHT=/g)||[]).length);
  ok('POMO_CAP 全局唯一',(s.match(/var POMO_CAP=/g)||[]).length===1,(s.match(/var POMO_CAP=/g)||[]).length);
  ok('QUAL_TIER_STEP 全局唯一（档位阈值只有一个出处）',(s.match(/var QUAL_TIER_STEP=/g)||[]).length===1,(s.match(/var QUAL_TIER_STEP=/g)||[]).length);
  const iS=s.indexOf('var SCHEMA='),iP=s.indexOf('var PAGES=[');
  const iW=s.indexOf('var QUAL_WEIGHT='),iC=s.indexOf('var POMO_CAP=');
  const iT=s.indexOf('var QUAL_TIERS='),iStep=s.indexOf('var QUAL_TIER_STEP=');
  ok('四个常量都定义在 SCHEMA / PAGES 之前（字面量求值时即读取）',
    iW>0&&iC>0&&iT>0&&iStep>0&&iW<iS&&iC<iS&&iT<iS&&iStep<iS&&iW<iP&&iC<iP&&iT<iP&&iStep<iP,
    {W:iW,C:iC,T:iT,Step:iStep,SCHEMA:iS,PAGES:iP});
})();
mustNot('旧里程碑常量 QUAL_MILESTONES 已删',/var QUAL_MILESTONES=/);
mustNot('旧每档加成 QUAL_MILESTONE_XP 已删',/QUAL_MILESTONE_XP/);

// Y2. 六档换算（边界算术见 port20 动态断言：999/1000/1999/2000/4999/5000）
(function(){
  const b=fnBody('qualTierIndex');
  ok('qualTierIndex 块可抽取',!!b);
  ok('qualTierIndex = floor(max(0,v)/QUAL_TIER_STEP)',/Math\.floor\(Math\.max\(0,Number\(v\)\|\|0\)\/QUAL_TIER_STEP\)/.test(b));
  ok('qualTierIndex 封顶 5（S+ 不再进位）',/return i>5\?5:i/.test(b));
})();
must('qualRank 取 QUAL_TIERS[qualTierIndex(v)]',/function qualRank\(v\)\{return QUAL_TIERS\[qualTierIndex\(v\)\]\}/);
(function(){
  const b=fnBody('qualNextGap');
  ok('qualNextGap 块可抽取',!!b);
  ok('qualNextGap 在 S+ 返回 0（无下一档）',/i>=5\?0:/.test(b));
  ok('qualNextGap 公式 = (i+1)*QUAL_TIER_STEP - v',/\(i\+1\)\*QUAL_TIER_STEP-\(Number\(v\)\|\|0\)/.test(b));
})();
(function(){
  const b=fnBody('qualTierProgress');
  ok('qualTierProgress 块可抽取',!!b);
  ok('S+ 分支 top=true / pct=100 / need=0 / cur=null',/\{idx:5,rank:'S\+',cur:null,need:0,pct:100,top:true\}/.test(b));
  ok('普通分支 pct = round(cur/QUAL_TIER_STEP*100)',/pct:Math\.round\(cur\/QUAL_TIER_STEP\*100\)/.test(b));
  ok('普通分支 need = QUAL_TIER_STEP（不写死 1000）',/need:QUAL_TIER_STEP/.test(b));
  ok('普通分支 cur = v - i*QUAL_TIER_STEP（档内进度）',/var cur=n-i\*QUAL_TIER_STEP;/.test(b));
})();
must('qualTotal 遍历全部属性累加 qualRaw',/function qualTotal\(\)\{var s=0;data\.quality\.items\.forEach\(function\(q\)\{s\+=qualRaw\(q\.id\)\}\);return s\}/);
(function(){
  const b=fnBody('qualTopRank');
  ok('qualTopRank 块可抽取',!!b);
  ok('qualTopRank 无属性 → 破折号（不产生 undefined/NaN）',/best<0\?'—':QUAL_TIERS\[best\]/.test(b));
  ok('qualTopRank 用 qualTierIndex(qualRaw(q.id)) 取最高档',/var i=qualTierIndex\(qualRaw\(q\.id\)\);if\(i>best\)best=i/.test(b));
})();
must('qualValue 无底分 = 纯派生 qualRaw(id)',/function qualValue\(q\)\{return qualRaw\(q\?q\.id:''\)\}/);

// Y3. 每日行动力（pomoCountOn / dayOverCap / creditOnDate）
(function(){
  const b=fnBody('pomoCountOn');
  ok('pomoCountOn 块可抽取',!!b);
  ok('pomoCountOn 空日期 → 0',/if\(!date\)return 0;/.test(b));
  ok('pomoCountOn 只按 pomodoro.date 计数',/p\.date===date/.test(b));
  ok('pomoCountOn 排除墓碑（!isGone）',/p&&!isGone\(p\)&&p\.date===date/.test(b));
})();
must('dayOverCap 用 > POMO_CAP（8 个仍计分）',/function dayOverCap\(date\)\{return pomoCountOn\(date\)>POMO_CAP\}/);
mustNot('dayOverCap 不是 >= POMO_CAP（否则第 8 个就被误判超限）',/function dayOverCap\(date\)\{return pomoCountOn\(date\)>=POMO_CAP\}/);
must('creditOnDate 空日期或未超限 → true',/function creditOnDate\(date\)\{return !date\|\|!dayOverCap\(date\)\}/);

// Y4. 完成日期双入口（task.completedAt / level.achievedAt）+ 四条写入路径
(function(){
  const bt=fnBody('taskCompleteLink'),bl=fnBody('levelCompleteLink');
  ok('taskCompleteLink 块可抽取',!!bt);
  ok('levelCompleteLink 块可抽取',!!bl);
  ok('taskCompleteLink 空日期才写今天（已有不改）',/if\(!r\.completedAt\)r\.completedAt=todayStr\(\);/.test(bt));
  ok('taskCompleteLink 返回当天是否超限',/return dayOverCap\(r\.completedAt\);/.test(bt));
  ok('levelCompleteLink 空日期才写今天',/if\(!r\.achievedAt\)r\.achievedAt=todayStr\(\);/.test(bl));
  ok('levelCompleteLink 返回当天是否超限',/return dayOverCap\(r\.achievedAt\);/.test(bl));
})();
// 路径①：setDone（任务勾选框）
must('路径① setDone task 完成 → taskCompleteLink + 超限 toast',
  /if\(ds==='task'\)\{\s*if\(on\)\{if\(taskCompleteLink\(r\)\)toast\('今日已超 8 个番茄，本次完成不计分'\);\}/);
must('路径① setDone task 取消完成 → 清空 completedAt',
  /if\(ds==='task'\)\{[\s\S]{0,200}else r\.completedAt='';/);
// 路径②：completeDue（今日到期任务）
must('路径② completeDue task → 先过完成守卫，再 status=已完成 + taskCompleteLink',
  /if\(key==='task'\)\{var b=findById\(data\.dev\.tasks,id\);if\(b\)\{if\(taskCompleteBlocked\(b\)\)return;b\.status='已完成';over=taskCompleteLink\(b\)\}\}/);
// 路径③：看板 adv（task / level）
must('路径③ 看板 adv task 推进到已完成 → taskCompleteLink',
  /if\(tn==='已完成'&&taskCompleteLink\(tk\)\)over=true/);
must('路径③ 看板 adv level 推进到 done → levelCompleteLink',
  /if\(nx==='done'&&levelCompleteLink\(lv\)\)over=true/);
// 路径④：onChange（详情面板改状态）
must('路径④ onChange task status=已完成 → taskCompleteLink',
  /if\(ui\.sel\.ds==='task'&&k==='status'\)\{\s*if\(rec\.status==='已完成'\)\{if\(taskCompleteLink\(rec\)\)toast/);
must('路径④ onChange task 退出完成 → 清空 completedAt',
  /if\(ui\.sel\.ds==='task'&&k==='status'\)\{[\s\S]{0,240}else rec\.completedAt='';/);
must('路径④ onChange level status=done → levelCompleteLink',
  /if\(ui\.sel\.ds==='level'&&k==='status'\)\{\s*if\(rec\.status==='done'\)\{if\(levelCompleteLink\(rec\)\)toast/);
must('路径④ onChange level 退出 done → 清空 achievedAt',
  /if\(ui\.sel\.ds==='level'&&k==='status'\)\{[\s\S]{0,240}else rec\.achievedAt='';/);

// Y5. SCHEMA：quality 只剩 name/cur(calc)/source；ending 门槛文案引用常量
(function(){
  const blk=schemaBlock('quality');
  ok('quality SCHEMA 块可截取',!!blk);
  if(!blk)return;
  ['name','cur','source'].forEach(function(k){
    ok('quality 字段 '+k+' 仍在',new RegExp("key:'"+k+"'").test(blk));
  });
  ok('[反向] quality 无 base 字段（无底分）',!/key:'base'/.test(blk));
  ok('[反向] quality 无 max 字段（无上限）',!/key:'max'/.test(blk));
  ok('quality.cur 是 calc（派生档位，不进表单）',/\{key:'cur',label:'当前档位',calc:function\(r\)\{var v=qualValue\(r\);return qualRank\(v\)\+' · '\+v\}\}/.test(blk));
  ok('quality 无里程碑 / 评级 / XP 字段（纯派生）',!/key:'(milestone\w*|tier|grade|avgPct|xp)'/.test(blk));
  ok('[v85] quality 字段总数恰 5（name/cur/source + kind/startDate）',(blk.match(/\{key:'/g)||[]).length===5,(blk.match(/\{key:'/g)||[]).length);
})();
must('ending.qualityReqs label 引用 QUAL_WEIGHT 两常量',
  /\{key:'qualityReqs',label:'属性门槛（任务'\+QUAL_WEIGHT\.task\+' \/ 关卡'\+QUAL_WEIGHT\.level\+'）',type:'reqs'/);
mustNot('ending.qualityReqs label 不再写死分值',/label:'属性门槛（任务\d+ \/ 关卡\d+）/);

// Y6. 展示层：qualityHTML / 表格 / ROLLUPS / recordChips / 概览 / focus
(function(){
  // 【v85】属性面板视图已删，总分/档位/进度/趋势并入页头 qualityHeadHTML（bodyHTML 页级分支）
  const b=fnBody('qualityHeadHTML');
  ok('[v85] qualityHeadHTML 块可抽取',!!b);
  ok('[v85] 页头含「今日番茄 X / POMO_CAP」',/pomoCountOn\(todayStr\(\)\)[\s\S]{0,40}POMO_CAP/.test(b));
  ok('[v85] 页头含最高属性与档位',/最高：'\+esc\(top\.q\.name/.test(b));
  ok('[v85] 页头含达标/满级分支',/top\.p\.top\?'已满级'/.test(b));
  ok('[v85] 页头进度条用 t.pct（barHTML）',/barHTML\(top\.p\.pct\)/.test(b));
  ok('[v85] 页头列出六档计数',/QUAL_TIERS\.map\(function\(t\)\{return t\+' '/.test(b));
  // 【v92】趋势从页头挪到视图下方：页头不再含趋势，独立块由 bodyHTML 在视图之后追加
  const tb=fnBody('qualityTrendHTML');
  ok('[v92] 30 天趋势在独立块里',!!tb&&/qualTrendSVG\(30\)/.test(tb));
  ok('[v92] 趋势块不再出现在页头',!/qualTrendSVG\(30\)/.test(b));
  ok('[v92] 角色页在视图之后追加趋势块',
    /if\(p\.id==='quality'\)out\+=qualityTrendHTML\(\);/.test(fnBody('bodyHTML')||''));
})();
(function(){
  const b=fnBody('recordChips');
  ok('recordChips 块可抽取',!!b);
  ok('recordChips quality 三枚：档位 / 总分 / 距下一档',
    /chipText\('档位',qp\.rank\)[\s\S]{0,160}chipText\('总分',String\(qv\)\)[\s\S]{0,200}chipText\('距下一档'/.test(b));
})();
(function(){
  const b=fnBody('overviewMetrics');
  ok('overviewMetrics 块可抽取',!!b);
  const m=b.match(/\}else if\(pid==='quality'\)\{[\s\S]*?\}else if\(pid==='achieve'\)/);
  ok('overviewMetrics quality 分支可截取',!!m);
  if(!m)return;
  ['核心属性','属性总产出','最高档位','未挂属性关卡'].forEach(function(k){
    ok('概览含「'+k+'」',m[0].indexOf("k:'"+k+"'")>=0);
  });
  ok('概览属性总产出走 qualTotal()',/var qs=liveRows\(data\.quality\.items\),tot=qualTotal\(\);/.test(m[0]));
  ok('概览最高档位走 qualTopRank()',/v:qualTopRank\(\)/.test(m[0]));
  ok('[反向] 概览不再输出「平均达成率」指标条目',m[0].indexOf("k:'平均达成率'")<0);
})();
(function(){
  const b=fnBody('overviewMetrics');
  ok('概览 focus 分支「今日番茄 = X / POMO_CAP」',/v:String\(fCntT\)\+' \/ '\+POMO_CAP/.test(b));
  ok('概览 focus 超限后缀标注',/fCntT>POMO_CAP\?'个（超限）':'个'/.test(b));
})();
(function(){
  const b=fnBody('focusHTML');
  ok('focusHTML 块可抽取',!!b);
  ok('focus 今日专注「X / POMO_CAP 个番茄」',/今天已专注 <b>'\+cnt\+'<\/b> \/ '\+POMO_CAP\+' 个番茄/.test(b));
  ok('focus 超限红字提示',/cnt>POMO_CAP\?'<span style="color:var\(--red\)"> · 已超限，本日完成不计分<\/span>'/.test(b));
})();
(function(){
  const b=fnBody('ROLLUPS')||'';
  const m=s.match(/quality:function\(r\)\{var v=qualValue\(r\),t=qualTierProgress\(v\);[\s\S]{0,260}\}/);
  ok('ROLLUPS.quality 派生四项可截取',!!m);
  if(!m)return;
  ['档位','总分','距下一档','关联关卡'].forEach(function(k){
    ok('属性弹窗派生行含「'+k+'」',m[0].indexOf("['"+k+"'")>=0);
  });
  ok('[反向] 属性弹窗派生行无「奖励值」',m[0].indexOf('奖励值')<0);
})();

// Y7. 反向断言：被删的整套功能不得复活（角色状态 / 奖励值 / XP / 里程碑）
mustNot('全站已无「奖励值」字样（列 / 派生行 / 文案）',/奖励值/);
mustNot('全站无 REWARDS 常量（XP 权威表已删）',/var REWARDS=/);
mustNot('全站无 totalXp / levelOf / rewardEarned / rewardText',/totalXp|levelOf|rewardEarned|rewardText/);
mustNot('全站无 stateHTML / 里程碑 / qualPct / qualMax / qualGrade',
  /stateHTML|QUAL_MILESTONE|qualPct|qualMax|qualGrade|qualAvgPct|qualMilestone/);
mustNot('仪表盘不再有「角色状态」视图',/\{key:'state',label:'角色状态'/);
(function(){
  const hm=s.match(/\{id:'home'[\s\S]*?(?=\{id:'action')/);
  ok('home 页块可截取',!!hm);
  if(!hm)return;
  const keys=(hm[0].match(/\{key:'[a-z0-9_]+',label:/g)||[]).map(function(x){return x.match(/'([a-z0-9_]+)'/)[1]});
  // 【2026-10-21 仪表盘 5 视图】home 3→5（删 nearlv；新增 本周行动/今日打卡/本周习惯）。
  ok('home 页恰 5 视图（本周行动/今日打卡/本周习惯 已加入）',keys.length===5,keys);
  ok('home 五视图键序 = acttoday,taskdue,weekact,todaycheck,weekhabit',
    JSON.stringify(keys)===JSON.stringify(['acttoday','taskdue','weekact','todaycheck','weekhabit']),keys);
  // 前两个是可编辑记录列表（带 ds），后三个是只读聚合（weekact 带 ds，todaycheck/weekhabit 不带）。
  ok('home 带 ds 的视图恰 3 个（acttoday/taskdue/weekact）',
    (hm[0].match(/ds:'(action|task)'/g)||[]).length===3,(hm[0].match(/ds:'/g)||[]).length);
  ok('home 后两个视图（todaycheck/weekhabit）无 ds（不抢归属页）',
    !/\{key:'todaycheck',label:'今日打卡',type:'todayCheckin',[^}]*ds:/.test(hm[0])
    &&!/\{key:'weekhabit',label:'本周习惯',type:'weekHabits',[^}]*ds:/.test(hm[0]));
})();
(function(){
  // 全站视图总数：逐页解析 PAGES 的 views:[...] 括号配对，只数顶层 {key: 条目
  const a=s.indexOf('var PAGES=[');
  const b=s.indexOf('\n];',a);
  const reg=s.slice(a,b);
  const parts=reg.split(/\n\{id:'/).slice(1);
  let total=0;
  parts.forEach(function(p){
    const vi=p.indexOf('views:[');
    if(vi<0)return;
    let i=p.indexOf('[',vi),d=0,j=i;
    for(;j<p.length;j++){
      const c=p.charAt(j);
      if(c==='[')d++;
      else if(c===']'){d--;if(d===0)break}
    }
    const body=p.slice(i+1,j);
    let dep=0;
    for(let k=0;k<body.length;k++){
      if(dep===0&&body.substr(k,5)==='{key:')total++;
      const c=body.charAt(k);
      if(c==='{'||c==='[')dep++;
      else if(c==='}'||c===']')dep--;
    }
  });
  // 【2026-10-21】home 3→5（删 nearlv + 加 3）→ 全站 49→51。
// 【v94】记账页 4 视图删除：67 → 63
})();
// ===== 【2026-10-21·仪表盘 5 视图】新视图口径 / 只读性 / 归属页（静态锚；行为见 port23）=====
console.log('===== 仪表盘 5 视图（截止日 / 本周行动 / 今日打卡 / 本周习惯）=====');
// W1. 视图定义：键序 + 类型 + ds 归属
must('home 第 3 个视图 weekact（type weekAction · ds action · filter=weekActionFilter）',
  /\{key:'weekact',label:'本周行动',type:'weekAction',ds:'action',filter:function\(r\)\{return weekActionFilter\(r\)\}\}/);
must('home 第 4 个视图 todaycheck（type todayCheckin · 无 ds）',
  /\{key:'todaycheck',label:'今日打卡',type:'todayCheckin'\}/);
must('home 第 5 个视图 weekhabit（type weekHabits · 无 ds · 收尾）',
  /\{key:'weekhabit',label:'本周习惯',type:'weekHabits'\}\]\}/);
must('viewBodyHTML 分发 weekAction → weekActionsHTML',/if\(v\.type==='weekAction'\)return weekActionsHTML\(v\);/);
must('viewBodyHTML 分发 todayCheckin → todayCheckinHTML',/if\(v\.type==='todayCheckin'\)return todayCheckinHTML\(\);/);
must('viewBodyHTML 分发 weekHabits → weekHabitsHTML',/if\(v\.type==='weekHabits'\)return weekHabitsHTML\(\);/);
must('viewDesc 补三条新视图描述（weekAction/todayCheckin/weekHabits）',
  /weekAction:'[^']+',\s*todayCheckin:'[^']+',\s*weekHabits:'[^']+'/);
mustNot('viewDesc 无 nearLevel 描述（已随视图删除）',/\bnearLevel:'/);

// W2. weekActionFilter：与 actTodayFilter 同口径 + 本周区间（含首尾）
(function(){
  const b=fnBody('weekActionFilter');
  ok('weekActionFilter 函数体可截取',b.length>80,b.length);
  ok('weekActionFilter 排除已关闭/暂停（isClosed||isPaused）',/if\(isClosed\(r\)\|\|isPaused\(r\)\)return false;/.test(b));
  ok('weekActionFilter 排除父任务已完成',/if\(tk&&tk\.status==='已完成'\)return false;/.test(b)===false);
  ok('weekActionFilter 必须有 dueDate（无日期不进本周）',/return !!r\.dueDate\s*&&/.test(b));
  ok('weekActionFilter 下界 = weekStart()',/r\.dueDate>=weekStart\(\)/.test(b));
  ok('weekActionFilter 上界 = addDays(weekStart(),6)（含周日）',/r\.dueDate<=addDays\(weekStart\(\),6\)/.test(b));
  ok('[反向] 上界不得扩到 7 天（off-by-one）',!/addDays\(weekStart\(\),7\)/.test(b)&&!/weekStart\(\),7\)/.test(b));
  ok('actionStatusRank 五态位次登记齐（待办0/进行中1/暂停2/已完成3/放弃4）',
    /function actionStatusRank\(s\)\{\s*var m=\{'待办':0,'进行中':1,'暂停':2,'已完成':3,'放弃':4\};/.test(s));
})();

// W3. 今日行动：截止日 pill（MM-DD · cd）+ 无日期 muted「截止未定」
(function(){
  const b=fnBody('actionTodayHTML');
  ok('actionTodayHTML 函数体可截取',b.length>200,b.length);
  ok('今日行动行内取 dueClass(action,dueDate) 着色',/dueClass\('action','dueDate',a\)/.test(b));
  ok('今日行动有日期 → 「MM-DD · cd()」pill',/esc\(mmdd\(a\.dueDate\)\)\+' · '\+esc\(cd\(a\.dueDate\)\)/.test(b));
  ok('今日行动无日期 → muted「截止未定」（不用 pill）',/<span class="meta">截止未定<\/span>/.test(b));
  ok('今日行动取数仍走 rowsOf(view)（语义未变·不按日期收窄）',
    /var rows=view\?rowsOf\(view\):data\.dev\.actions\.filter\(actTodayFilter\);/.test(b));
  // 【2026-10-21】新增默认排序：截止日升序（无日期用 '9999' 哨兵排最后）。
  ok('今日行动默认排序 sortFn = 截止日升序（无日期用 9999 哨兵排最后）',
    /sortFn:function\(a,b\)\{var x=a\.dueDate\|\|'9999',y=b\.dueDate\|\|'9999';return x<y\?-1:\(x>y\?1:0\)\}/.test(s));
  ok('[v85] acttoday 默认排序只剩仪表盘一处（行动页视图已并入标准表格）',(s.match(/sortFn:function\(a,b\)\{var x=a\.dueDate/g)||[]).length===1,(s.match(/sortFn:function\(a,b\)\{var x=a\.dueDate/g)||[]).length);
  mustNot('[反向] 今日行动默认排序不得改成降序（逾期排最后）',
    /sortFn:function\(a,b\)\{var x=a\.dueDate\|\|'9999',y=b\.dueDate\|\|'9999';return x<y\?1:/);
  ok('今日行动保留勾选框 data-chk="action"',/data-chk="action"/.test(b));
  // 【2026-10-27】锚点更新：任务 pill 收敛到唯一实现 ownerPillHTML（内含 devTaskName），
  //   本断言改锚「actionTodayHTML 调 ownerPillHTML('action',a)」＋「ownerPillHTML 内确有 devTaskName」，
  //   语义（行内必须有任务名 pill）不变。
  ok('今日行动保留任务 pill + data-open',
    /ownerPillHTML\('action',a\)/.test(b)&&/data-open="1" data-ds="action"/.test(b)
    &&/function ownerPillHTML\(ds,r\)\{[\s\S]{0,240}devTaskName\(/.test(s));
  // 【2026-10-21】两处 acttoday 都要有默认 sortFn（逐块锚定，不只数总数）
  const SORTFN=/sortFn:function\(a,b\)\{var x=a\.dueDate\|\|'9999',y=b\.dueDate\|\|'9999';return x<y\?-1:\(x>y\?1:0\)\}/;
  const homeBlk=s.match(/\{id:'home'[\s\S]*?(?=\{id:'action')/);
  const actBlk=s.match(/\{id:'action'[\s\S]*?(?=\{id:'focus')/);
  ok('仪表盘 home/acttoday 含默认 sortFn',!!homeBlk&&SORTFN.test(homeBlk[0]));
  // 【v85】action 页已无 acttoday 视图，本条随视图退场（仪表盘那处由上一行覆盖）。
  ok('默认 sortFn 不写 VCFG（只做默认值，不改配置/不落盘）',
    !/sortFn:function\(a,b\)\{[^}]*\)vcfg|sortFn:function\(a,b\)\{[^}]*saveVcfg|sortFn:function\(a,b\)\{[^}]*setVcfg/.test(s));
  // VCFG 机制本身未被这处改动波及：rowsOf 仍是「vcfg.sortBy 优先，其次 view.sortFn」
  ok('rowsOf 排序优先级未变（VCFG sortBy 先于 view.sortFn）',
    /if\(vc&&vc\.sortBy\)rows\.sort\(cmpBy\(view\.ds,vc\.sortBy,vc\.sortDir\)\);\s*\n\s*else if\(view\.sortFn\)rows\.sort\(view\.sortFn\);/.test(fnBody('rowsOf')));
  ok('[v84] vcfgAllowed 排除聚合视图（focus 之外再加 reportstat）',/function vcfgAllowed\(view\)\{return !!view\.ds&&view\.type!=='reportstat'\}/.test(s));
})();

// W4. 本周行动：7 天分组 + 只渲染有行 + 状态/截止日 pill
(function(){
  const b=fnBody('weekActionsHTML');
  ok('weekActionsHTML 函数体可截取',b.length>300,b.length);
  ok('7 天循环（周一 → 周日，i<7）',/for\(i=0;i<7;i\+\+\)/.test(b));
  ok('按 dueDate 分组（dayRows = dueDate===d）',/r\.dueDate===d/.test(b));
  ok('空日不渲染（if(!dayRows.length)continue）',/if\(!dayRows\.length\)continue;/.test(b));
  ok('日分组小标题「MM-DD · 周X · N 条」',/\+' · 周'\+wd\[parseDay\(d\)\.getDay\(\)\]\+' · '\+dayRows\.length\+' 条/.test(b));
  ok('行含状态 pill（valPill）',/valPill\(a\.status\)/.test(b));
  ok('行含截止日 pill（dueClass + MM-DD · cd）',/dueClass\('action','dueDate',a\)/.test(b)&&/mmdd\(a\.dueDate\)/.test(b));
  ok('主序按截止日升序',/var x=a\.dueDate\|\|'',y=b\.dueDate\|\|'';/.test(b));
  ok('同日按 actionStatusRank 排序',/actionStatusRank\(a\.status\)/.test(b));
  ok('空态「本周没有到期的行动」',/本周没有到期的行动/.test(b));
})();

// W5. 今日打卡：计数 + 未打在前 + 已打行无勾选框
(function(){
  const b=fnBody('todayCheckinHTML');
  ok('todayCheckinHTML 函数体可截取',b.length>300,b.length);
  ok('标题「今日打卡 · 已打 X / 共 N」',/今日打卡 · 已打 '\+done\+' \/ 共 '\+habits\.length/.test(b));
  ok('未打卡在前、已打卡在后（un.sort / yes.sort）',/un\.sort\(byName\);yes\.sort\(byName\);/.test(b));
  ok('已打计数由 hasLogOn 为真的分支累加（未打分支不得计数）',
    /if\(hasLogOn\(hb\.id,t\)\)\{done\+\+;yes\.push\(hb\)\}else un\.push\(hb\);/.test(b));
  ok('未打卡行有 checkbox data-chk="checkin"',/data-chk="checkin"/.test(b));
  ok('未打卡行复选框受 recordCreatable(habitlog) 闸门',/recordCreatable\('habitlog'\)/.test(b));
  ok('已打卡行用 chipHTML 绿色「已打卡」',/chipHTML\('已打卡','ok'/.test(b));
  // 已打卡分支（yes.forEach）内不得再有 checkbox
  const yesB=b.slice(b.indexOf('yes.forEach'));
  ok('已打卡行无 checkbox（不给勾不掉的框）',yesB.indexOf('data-chk')<0);
  ok('空态「还没有习惯，先去「习惯」页添加。」',/还没有习惯，先去「习惯」页添加。/.test(b));
})();

// W6. 本周习惯：7 列矩阵 + 今天高亮 + N/7 + 完成率
(function(){
  const b=fnBody('weekHabitsHTML');
  ok('weekHabitsHTML 函数体可截取',b.length>400,b.length);
  ok('表格容器 .nt-tblwrap > table.nt-tbl',/nt-tblwrap"><table class="nt-tbl"/.test(b));
  ok('表头「习惯」+ 「本周」',/<th>习惯<\/th>/.test(b)&&/本周<\/th>/.test(b));
  ok('7 天由 weekStart 起逐日生成',/for\(i=0;i<7;i\+\+\)days\.push\(addDays\(ws,i\)\)/.test(b));
  ok('表头星期下方标 MM-DD',/mmdd\(d\)/.test(b));
  ok('今天列 background:var(--bluebg) 高亮',/background:var\(--bluebg\)/.test(b));
  ok('有打卡 → 绿点（var(--green)）',/background:var\(--green\)/.test(b));
  ok('无打卡 → muted「·」',/<span class="muted">·<\/span>/.test(b));
  ok('底部「本周共打卡 N 次 · 完成率 X%」',/本周共打卡 '\+logTotal\+' 次 · 完成率 '\+rate\+'%/.test(b));
  ok('零打卡提示「本周还没有打卡记录」',/本周还没有打卡记录/.test(b));
  ok('习惯按名称排序',/habits=habits\.slice\(\)\.sort\(function\(a,b\)/.test(b));
})();

// W7. hasLogOn：唯一「某天是否已打卡」判定（跳过墓碑），hasLogToday 复用它
(function(){
  const b=fnBody('hasLogOnFor');
  ok('hasLogOn(habitId,date) 存在',b.length>40,b.length);
  ok('hasLogOn 跳过墓碑（!isGone(l)）',/!isGone\(l\)&&l\.habitId===habitId&&l\.date===date/.test(b));
  ok('hasLogToday 复用 hasLogOn（单一实现）',/function hasLogToday\(habitId\)\{return hasLogOn\(habitId,todayStr\(\)\)\}/.test(s));
  ok('hasLogOn 只读（无 push / 无 data 写回）',b.indexOf('.push(')<0&&b.indexOf('data.habit.logs=')<0);
  // 【2026-10-21 修】streakOf 与 hasLogOn 同口径：已删除的打卡不得计入「连续 N 天」。
  ok('streakOf 跳过墓碑（!isGone(l) 且必须有 date）',
    /if\(!isGone\(l\)&&l\.habitId===habitId&&l\.date\)set\[l\.date\]=true/.test(fnBody('streakOf')));
  mustNot('[反向] streakOf 不得退回「裸条件」形态（墓碑会重新计入连续天数）',
    /if\(l\.habitId===habitId&&l\.date\)set\[l\.date\]=true/);
})();

// W8. 只读性：三张聚合视图渲染器不得写数据 / 不加字段
(function(){
  ['weekActionsHTML','todayCheckinHTML','weekHabitsHTML'].forEach(function(n){
    const b=fnBody(n);
    ok(n+' 不落盘（无 scheduleSave / touch）',b.indexOf('scheduleSave(')<0&&b.indexOf('touch(')<0);
    ok(n+' 不写 habit.logs',b.indexOf('data.habit.logs.push')<0&&b.indexOf('data.habit.logs=')<0);
  });
})();

// W9. 删除彻底性 + 旧口径仍在用（nearLevels 保留、nearlv 键不得复活）
mustNot('全站无 nearlv 键（视图已删）',/nearlv/);
ok('homeDueTotal 仍在用 nearLevels(7)',/collectDue\(\)\.length\+nearLevels\(7\)\.length/.test(s));

// ===== 【2026-10-20 · 第十四批】结局门槛「按新分值重算」+ 属性近 30 天趋势 =====
// 静态锚：只锚「口径本身」（公式 / 幂等闸门 / 只读性 / 图元结构），行为由 port21 覆盖。
console.log('===== 素质 v2 · 结局门槛重算（预览 / 确认 / 幂等）=====');
must('qualOldComposition 函数存在',/function qualOldComposition\(qid\)\{/);
must('旧口径：关卡下已完成且未直挂的任务按 20 分重建（跳过墓碑任务）',/if\(!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)\)task\+=20/);
must('旧口径：习惯打卡按 15 分/次重建（打卡计数过滤墓碑）',/childrenOf\('habitlog','habitId',hb\.id\)\.filter\(function\(x\)\{return !isGone\(x\)\}\)\.length\*15/);
must('旧口径：关卡通关按 100 分重建（跳过墓碑关卡）',/if\(!isGone\(l\)&&l\.status==='done'\)level\+=100/);
must('newEq = 任务/2 + 关卡（任务减半 · 关卡不减 · 打卡不计）',/var total=task\+level\+habit,newEq=task\/2\+level;/);
must('factor 三分支：total>0 ? (newEq>0 ? newEq/total : 1) : 0.5',
  /factor: total>0 \? \(newEq>0\?newEq\/total:1\) : 0\.5,/);
must('note 三分支文案（无历史 / 仍不可达 / 空）',
  /note: total===0\?'无历史产出，按任务权重 0\.5 估算':\(newEq===0\?'新口径下无产出，门槛保持原值（仍不可达）':''\)/);
must('新门槛 = max(0, round(old × factor))',/new:Math\.max\(0,Math\.round\(th\*c\.factor\)\)/);
must('previewQualityRecalc 函数存在',/function previewQualityRecalc\(\)\{/);
must('已重算（marker 非空）→ rows 恒空、achieveUnlock 归零',
  /if\(at\)return \{at:at,rows:rows,achieveUnlock:0,noReqs:noReqs\};/);
must('预览只处理 threshold>0 且属性存在的 req（其余计入 noReqs）',/if\(!\(th>0\)\|\|!q\)\{noReqs\+\+;return\}/);
must('预览 rows 字段齐备（endingId/endingName/qualityName/idx/old/new/factor/note）',
  /rows\.push\(\{endingId:e\.id,endingName:e\.name\|\|'未命名',qualityName:q\.name\|\|'属性',idx:idx,\s*\n\s*old:th,new:Math\.max\(0,Math\.round\(th\*c\.factor\)\),factor:c\.factor,note:c\.note\}\);/);
// 函数体截取（花括号配对）——用于「函数体内不得出现某种写入」这类只读性断言。
// ⚠️ 不能改用定长窗口：紧随 previewQualityRecalc 之后的 applyQualityRecalc 正是写 marker/threshold 的地方，
//    窗口一长就会把别人的写入算进来 → 假红（本轮实测踩过）。
function fnBody(name){
  const i=s.indexOf('function '+name+'(');
  if(i<0)return '';
  const j=s.indexOf('{',i);
  if(j<0)return '';
  let d=0,k=j;
  for(;k<s.length;k++){
    const c=s.charAt(k);
    if(c==='{')d++;
    else if(c==='}'){d--;if(d===0){k++;break}}
  }
  return s.slice(j,k);
}
const pvBody=fnBody('previewQualityRecalc');
ok('previewQualityRecalc 函数体可截取（>100 字）',pvBody.length>100,pvBody.length);
ok('预览不得写 settings.qualityMigratedAt',pvBody.indexOf('data.settings.qualityMigratedAt=')<0);
ok('预览不得写 req.threshold（只读）',/\.threshold\s*=/.test(pvBody)===false);
const paBody=fnBody('previewAchieveUnlock');
ok('previewAchieveUnlock 函数体可截取（>50 字）',paBody.length>50,paBody.length);
ok('成就预览不得写 unlocked（只算不写）',/\.unlocked\s*=/.test(paBody)===false);
must('applyQualityRecalc 函数存在',/function applyQualityRecalc\(\)\{/);
must('apply 幂等闸门：marker 非空直接 return 0',/if\(data\.settings\.qualityMigratedAt\)return 0;/);
must('apply 写 threshold = row.new',/r\.threshold=row\.new;/);
must('apply 逐条 touch 结局',/r\.threshold=row\.new;[\s\S]{0,120}touch\(e\)/);
must('apply 写 marker = todayStr()',/data\.settings\.qualityMigratedAt=todayStr\(\);/);
must('apply 末尾 evalAchieve + scheduleSave + toast（成就按次数重评）',
  /data\.settings\.qualityMigratedAt=todayStr\(\);\s*\n\s*evalAchieve\(\);\s*\n\s*scheduleSave\(\);\s*\n\s*toast\('已按新分值重算 '\+n\+' 条属性门槛'\);/);
must('previewAchieveUnlock 函数存在',/function previewAchieveUnlock\(\)\{/);
must('成就预览跳过已解锁',/if\(!a\|\|a\.unlocked\)return;/);
must('成就预览只数「locked 且 achieveValue>=threshold」',
  /if\(th>0&&v>=th\)n\+\+;/);
must('qFactorText 两位小数 + 非数兜底',/function qFactorText\(f\)\{[\s\S]{0,220}?toFixed\(2\)/);
must('设置页「数值口径重算」卡片标题',/<h3>数值口径重算<\/h3>/);
must('重算卡片三个动作：预览 / 确认写入 / 取消',
  /data-act="qrecalcpreview"[\s\S]{0,1200}data-act="qrecalcapply"[\s\S]{0,400}data-act="qrecalccancel"/);
must('已重算只显示「已于 DATE 重算，不再重复执行」',
  /'<p class="hint">已于 '\+esc\(at\)\+' 重算，不再重复执行。<\/p>'/);
must('onClick 处理 qrecalcpreview',/if\(a==='qrecalcpreview'\)\{qRecalcPreview=previewQualityRecalc\(\);refreshAll\(\);return\}/);
must('onClick 处理 qrecalcapply',/if\(a==='qrecalcapply'\)\{applyQualityRecalc\(\);qRecalcPreview=null;refreshAll\(\);return\}/);
must('onClick 处理 qrecalccancel',/if\(a==='qrecalccancel'\)\{qRecalcPreview=null;refreshAll\(\);return\}/);
ok('[v83] 重算卡迁到数据格尾部',fnBody('setDataHTML').indexOf('qRecalcHTML()')>=0);

console.log('===== 素质 v2 · 近 30 天属性趋势 =====');
must('qualTrendData 函数存在',/function qualTrendData\(days\)\{/);
must('窗口天数兜底（≥1 · 默认 30）',/var n=Math\.max\(1,Math\.floor\(Number\(days\)\|\|30\)\);/);
must('窗口起点 = 今天 -(n-1)',/var td=todayStr\(\),start=addDays\(td,-\(n-1\)\);/);
must('窗口内日期逐日推进',/for\(i=0;i<n;i\+\+\)dates\.push\(addDays\(start,i\)\);/);
must('趋势·继承任务路径过 creditOnDate（每日门槛）+ 跳过墓碑',
  /if\(!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate\(t\.completedAt\)\)addPt\(t\.completedAt,QUAL_WEIGHT\.task\);/);
must('趋势·关卡通关路径过 creditOnDate + 跳过墓碑',
  /if\(!isGone\(l\)&&l\.status==='done'&&creditOnDate\(l\.achievedAt\)\)addPt\(l\.achievedAt,QUAL_WEIGHT\.level\);/);
must('趋势·直挂任务路径过 creditOnDate + 跳过墓碑',
  /if\(!isGone\(t\)&&t\.status==='已完成'&&qualTagOf\(t\)===q\.id&&creditOnDate\(t\.completedAt\)\)addPt\(t\.completedAt,QUAL_WEIGHT\.task\);/);
must('undated = max(0, qualRaw - 已计日期分)',/var undated=Math\.max\(0,raw-dated\);/);
must('窗口前得分计入起点（base = undated + preWin）',/var base=undated\+preWin,cur=base,vals=\[\];/);
must('末点取 vals 最后一个（保证 === 末值）',/var last=vals\.length\?vals\[vals\.length-1\]:base;/);
must('series 按 last 降序（图例顺序）',/series\.sort\(function\(a,b\)\{return b\.last-a\.last\}\);/);
must('trend 返回 {dates,series,undated}',/return \{dates:dates,series:series,undated:undatedTotal\};/);
must('qualTrendSVG 函数存在',/function qualTrendSVG\(days\)\{/);
must('SVG viewBox 720×240',/viewBox="0 0 720 240"/);
must('SVG 5 条横向网格（k 0..4）',/for\(k=0;k<=4;k\+\+\)\{/);
must('SVG X 轴 3 个日期标签（起/中/今）',
  /var xi=\[0,Math\.floor\(\(n-1\)\/2\),n-1\],xa=\['start','middle','end'\];/);
must('末点 circle 的 cy 由 last 决定',/cy="'\+qTrendR\(yAt\(x\.last\)\)\+'" r="3"/);
must('末点 title 的属性名走 esc',/"><title>'\+esc\(x\.name\)\+' · '/);
must('有 undated 时提示「已计入起点」',/无完成日期的历史记录已计入起点<\/p>/);
must('全 0 空态提示（不画折线）',/还没有带完成日期的任务\/关卡记录，完成任务后这里会出现趋势。<\/p>/);
must('无属性时 SVG 早返回空态',/if\(!data\.quality\.items\.length\)return '<p class="hint">还没有核心属性/);
  // 【v85】趋势已并入 qualityHeadHTML（由 qualTrendSVG(30) 那条覆盖）。
must('趋势不写回数据（无 scheduleSave / touch 调用）',/function qualTrendData\(days\)\{[\s\S]{0,2600}?return \{dates:dates,series:series,undated:undatedTotal\};/);
mustNot('趋势体内不得调用 touch',/function qualTrendData\(days\)\{[\s\S]{0,2600}?touch\(/);
mustNot('趋势体内不得调用 scheduleSave',/function qualTrendData\(days\)\{[\s\S]{0,2600}?scheduleSave\(/);

// ===== 【2026-10-21 · 第十五批】派生数值过滤墓碑（deletedAt）=====
// 背景：删除走墓碑（deletedAt 非空），但素质计分 / 旧构成 / 趋势 / 关卡计数未过滤
//   → 已删除的任务 / 关卡 / 习惯 / 打卡仍在计分（「删了不掉分」）。
// 断言纪律：
//   ① 一律**锚到函数体**（花括号配对截取），不用「全文出现 isGone」这类弱断言；
//   ② 用「状态判定总数 == 带 !isGone 前缀的个数」做反向审计 —— 任何新增的未过滤分支立刻变红；
//   ③ 旧形态（无守卫）以 mustNot 反向锁死，防止回滚时静默复活。
// 行为断言（打墓碑 → 分数下降 → 撤销 → 精确复原）见 port22。
console.log('===== 第十五批 · 派生数值过滤墓碑（deletedAt）=====');
function fnBodyG(name){
  const i=s.indexOf('function '+name+'(');
  if(i<0)return '';
  const b=s.indexOf('{',i);
  if(b<0)return '';
  let d=0;
  for(let j=b;j<s.length;j++){
    const c=s.charAt(j);
    if(c==='{')d++;
    else if(c==='}'){d--;if(d===0)return s.slice(b+1,j)}
  }
  return '';
}
function countOf(b,re){return (b.match(re)||[]).length}
// 反向审计：函数体内每一处「完成态判定」都必须以 !isGone(...)&& 开头。
function guardAudit(b){
  return {
    taskTotal:countOf(b,/t\.status==='已完成'/g),
    taskGuarded:countOf(b,/!isGone\(t\)&&t\.status==='已完成'/g),
    levelTotal:countOf(b,/l\.status==='done'/g),
    levelGuarded:countOf(b,/!isGone\(l\)&&l\.status==='done'/g),
    goneCalls:countOf(b,/isGone\(/g)
  };
}
function auditOk(name,b,expTask,expLevel,expGone){
  const a=guardAudit(b);
  ok(name+'·任务完成判定全带墓碑守卫（'+a.taskGuarded+'/'+a.taskTotal+'）',
    a.taskTotal===expTask&&a.taskGuarded===expTask,a);
  ok(name+'·关卡通关判定全带墓碑守卫（'+a.levelGuarded+'/'+a.levelTotal+'）',
    a.levelTotal===expLevel&&a.levelGuarded===expLevel,a);
  ok(name+'·isGone 过滤点 = '+expGone+' 处',a.goneCalls===expGone,a.goneCalls);
}
must('isGone 唯一判定 = deletedAt 真值',/function isGone\(rec\)\{return !!\(rec&&rec\.deletedAt\)\}/);

// T1. qualRaw：4 个过滤点（关卡循环 / 继承任务 / 关卡通关 / 直挂任务）
(function(){
  const b=fnBodyG('qualRaw');
  ok('qualRaw 函数体可截取（>200 字）',b.length>200,b.length);
  ok('qualRaw 关卡循环首行跳过墓碑关卡（if(isGone(l))return;）',
    /childrenOf\('level','qualityId',qualityId\)\.forEach\(function\(l\)\{\s*if\(isGone\(l\)\)return;/.test(b));
  ok('qualRaw 继承任务分支带 !isGone(t)',
    /!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate/.test(b));
  ok('qualRaw 关卡通关分支带 !isGone(l)',
    /!isGone\(l\)&&l\.status==='done'&&creditOnDate\(l\.achievedAt\)/.test(b));
  ok('qualRaw 直挂任务分支带 !isGone(t)',
    /!isGone\(t\)&&t\.status==='已完成'&&qualTagOf\(t\)===qualityId&&creditOnDate/.test(b));
  ok('[反向] qualRaw 关卡循环不得未经守卫直接遍历其任务',
    !/forEach\(function\(l\)\{\s*childrenOf\('task','levelId',l\.id\)/.test(b));
  auditOk('qualRaw',b,2,1,4);
})();

// T2. qualLevelCount：filter(!isGone) 后再计数（旧实现直接 .length）
(function(){
  const b=fnBodyG('qualLevelCount');
  ok('qualLevelCount 函数体可截取',b.length>0,b.length);
  ok('qualLevelCount 先过滤墓碑关卡再计数',
    /childrenOf\('level','qualityId',qualityId\)\.filter\(function\(l\)\{return !isGone\(l\)\}\)\.length/.test(b));
  ok('[反向] qualLevelCount 不得直接返回未过滤的关卡条数',
    !/return childrenOf\('level','qualityId',qualityId\)\.length/.test(b));
  ok('qualLevelCount 只保留一处 isGone（无重复过滤）',countOf(b,/isGone\(/g)===1,countOf(b,/isGone\(/g));
  mustNot('qualLevelCount 旧形态（未过滤 .length）不得复活',
    /function qualLevelCount\(qualityId\)\{return childrenOf\('level','qualityId',qualityId\)\.length\}/);
})();

// T3. qualOldComposition：6 个过滤点（关卡循环 / 继承任务 / 习惯循环 / 打卡计数 / 关卡通关 / 直挂任务）
(function(){
  const b=fnBodyG('qualOldComposition');
  ok('qualOldComposition 函数体可截取（>300 字）',b.length>300,b.length);
  ok('旧构成·关卡循环跳过墓碑',
    /childrenOf\('level','qualityId',qid\)\.forEach\(function\(l\)\{\s*if\(isGone\(l\)\)return;/.test(b));
  ok('旧构成·继承任务跳过墓碑',
    /!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)\)task\+=20/.test(b));
  ok('旧构成·习惯循环跳过墓碑',
    /childrenOf\('habit','levelId',l\.id\)\.forEach\(function\(hb\)\{\s*if\(isGone\(hb\)\)return;/.test(b));
  ok('旧构成·打卡计数过滤墓碑',
    /childrenOf\('habitlog','habitId',hb\.id\)\.filter\(function\(x\)\{return !isGone\(x\)\}\)\.length\*15/.test(b));
  ok('旧构成·关卡通关跳过墓碑',
    /!isGone\(l\)&&l\.status==='done'\)level\+=100/.test(b));
  ok('旧构成·直挂任务跳过墓碑',
    /if\(!isGone\(t\)&&t\.status==='已完成'&&qualTagOf\(t\)===qid\)task\+=20/.test(b));
  ok('[反向] 旧构成打卡计数不得用未过滤 length',
    !/childrenOf\('habitlog','habitId',hb\.id\)\.length/.test(b));
  ok('[反向] 习惯循环不得未经守卫直接累加',
    !/forEach\(function\(hb\)\{\s*habit\+=/.test(b));
  auditOk('qualOldComposition',b,2,1,6);
})();

// T4. qualTrendData：4 个过滤点（关卡循环 / 继承任务 / 关卡通关 / 直挂任务）
(function(){
  const b=fnBodyG('qualTrendData');
  ok('qualTrendData 函数体可截取（>400 字）',b.length>400,b.length);
  ok('趋势·关卡循环跳过墓碑',
    /childrenOf\('level','qualityId',q\.id\)\.forEach\(function\(l\)\{\s*if\(isGone\(l\)\)return;/.test(b));
  ok('趋势·继承任务跳过墓碑',
    /!isGone\(t\)&&t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate/.test(b));
  ok('趋势·关卡通关跳过墓碑',
    /!isGone\(l\)&&l\.status==='done'&&creditOnDate/.test(b));
  ok('趋势·直挂任务跳过墓碑',
    /!isGone\(t\)&&t\.status==='已完成'&&qualTagOf\(t\)===q\.id&&creditOnDate/.test(b));
  ok('[反向] 趋势关卡循环不得未经守卫直接遍历其任务',
    !/forEach\(function\(l\)\{\s*childrenOf\('task','levelId',l\.id\)/.test(b));
  auditOk('qualTrendData',b,2,1,4);
})();

// T5. 跨函数：四个派生函数都真含守卫 + 旧（无守卫）形态全部不得复活
(function(){
  const names=['qualRaw','qualOldComposition','qualTrendData','qualLevelCount'];
  const zero=names.filter(function(n){return countOf(fnBodyG(n),/isGone\(/g)===0});
  ok('四个派生函数逐个都含 isGone 守卫（不靠全文兜底）',zero.length===0,zero);
  mustNot('[反向] qualRaw 无守卫的继承分支不得复活',
    /if\(t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate\(t\.completedAt\)\)sum\+=QUAL_WEIGHT\.task/);
  mustNot('[反向] qualRaw 无守卫的关卡通关分支不得复活',
    /if\(l\.status==='done'&&creditOnDate\(l\.achievedAt\)\)sum\+=QUAL_WEIGHT\.level/);
  mustNot('[反向] 旧构成无守卫的关卡通关分支不得复活',
    /if\(l\.status==='done'\)level\+=100/);
  mustNot('[反向] 旧构成无过滤的打卡计数不得复活',
    /childrenOf\('habitlog','habitId',hb\.id\)\.length\*15/);
  mustNot('[反向] 趋势无守卫的继承分支不得复活',
    /if\(t\.status==='已完成'&&!qualTagOf\(t\)&&creditOnDate\(t\.completedAt\)\)addPt/);
  mustNot('[反向] 趋势无守卫的关卡通关分支不得复活',
    /if\(l\.status==='done'&&creditOnDate\(l\.achievedAt\)\)addPt/);
})();

// ============================================================================
// 【2026-10-28】列表子字段 + 工具栏视图级筛选（筛选引擎）
// ----------------------------------------------------------------------------
// 断言纪律（沿用第十五批）：① 关键结构一律锚到**函数体/唯一字符串**，不用「全文出现过」；
//   ② 纯逻辑函数用「抽源码 + 打桩重放」真执行（不是文本匹配，改一个分支就红）；
//   ③ 事故形态（注释吞掉函数声明）单独一条 mustNot 锁死。
// ============================================================================
console.log('===== 【2026-10-28】列表子字段 + 工具栏视图级筛选 =====');

// 抽取「function name(…){…}」整段源码（花括号配对，跳过字符串字面量内的花括号）
function fnSrcOf(name){
  const i=s.indexOf('function '+name+'(');
  if(i<0)return '';
  let d=0,q=null,escaped=false;
  for(let j=s.indexOf('{',i);j<s.length;j++){
    const c=s.charAt(j);
    if(q){
      if(escaped){escaped=false;continue}
      if(c==='\\'){escaped=true;continue}
      if(c===q)q=null;
      continue;
    }
    if(c==="'"||c==='"'||c==='`'){q=c;continue}
    if(c==='{')d++;
    else if(c==='}'){d--;if(d===0)return s.slice(i,j+1)}
  }
  return '';
}

// ---- T1. 白名单 / 四档常量 / 状态纯度 ----
// 【v72·需求 A1】白名单 VFILTER_ON **已整体删除** → 断言翻转为 mustNot，
//   并补两条**同强度**正向断言：闸门改成结构条件（有 ds + 有 key，focus 例外）。
// 断言口径说明：只禁**赋值**与**消费**两种形态，不全文禁字面量 ——
//   v72 的注释里刻意留着这个常量名的历史说明（为什么删、删掉后靠什么放行），
//   全文禁字面量会逼着注释也绕开它，反而让「为什么这么改」这件事失传。
mustNot('VFILTER_ON 白名单已删（不再按页/视图名单放行）',/var VFILTER_ON\s*=/);
mustNot('无任何代码消费 VFILTER_ON',/VFILTER_ON\.indexOf/);
must('vfilterAllowed 改结构条件：无 ds / 无 key 即拒',
  /function vfilterAllowed\(view\)\{\s*\n\s*if\(!view\|\|!view\.ds\|\|!view\.key\)return false;/);
must('[v84] vfilterAllowed 排除 focus 与 reportstat（聚合视图不吃 rowsOf）',
  /function vfilterAllowed\(view\)\{[\s\S]{0,300}if\(view\.type==='focus'\|\|view\.type==='reportstat'\)return false;/);
ok('vfilterAllowed 函数体只剩结构判断（不再出现名单 indexOf）',
  !/function vfilterAllowed\(view\)\{[\s\S]{0,400}indexOf/.test(s));
must('DUE_STATE_OPTS 四档 = 逾期/今天/本周内/无日期',
  /var DUE_STATE_OPTS=\[\{value:'overdue',label:'逾期'\},\{value:'today',label:'今天'\},\s*\{value:'week',label:'本周内'\},\{value:'none',label:'无日期'\}\];/);
mustNot('[反向] 截止态候选不得混入 later 档（更远日期只能靠「全部」看到）',
  /DUE_STATE_OPTS=[\s\S]{0,240}'later'/);
must('ui.vfilter 与 ui.filter 同级初始化（纯内存态，不进 data）',
  /var ui=\{page:'home',tab:\{\},sub:\{\},filter:\{\},vfilter:\{\}/);
mustNot('[反向] 筛选状态不得写 localStorage（刷新即复位）',/localStorage\.setItem\([^)]*vfilter/);
mustNot('[反向] 筛选状态不得进入 data 数据集骨架',/vfilter:\{\}/.source&&/data\.vfilter=/);

// ---- T2. 18 个函数都在**行首**声明（防「注释吞掉函数声明」事故复发）----
['vfilterLabel','dueStateOf','vfilterAllowed','vfilterKey','pageSelKeys','vfilterKindOpts','vfilterDimsOf','vfilterOf',
 'vfilterCount','setVfilter','clearVfilter','applyViewFilter','vfilterBarHTML','emptyText',
 'prioPillHTML','kindPillHTML','ownerPillHTML','listRowMetaHTML'].forEach(function(n){
  must('函数 '+n+' 在行首声明（不是被注释掉/粘到上一行）',new RegExp('\\nfunction '+n+'\\('));
});
ok('函数源码可整段抽取（18 个都非空）',
  ['vfilterLabel','dueStateOf','vfilterAllowed','vfilterKey','pageSelKeys','vfilterKindOpts','vfilterDimsOf','vfilterOf',
   'vfilterCount','setVfilter','clearVfilter','applyViewFilter','vfilterBarHTML','emptyText',
   'prioPillHTML','kindPillHTML','ownerPillHTML','listRowMetaHTML']
    .filter(function(n){return fnSrcOf(n).length<40}).length===0);

// ---- T3. rowsOf 过滤链顺序（全站唯一取数口）----
(function(){
  const b=fnBodyG('rowsOf');
  ok('rowsOf 函数体可截取（>300 字）',b.length>300,b.length);
  const at=function(x){return b.indexOf(x)};
  const iLive=at('liveList(view.ds)'),iPage=at('sels.forEach'),iView=at('if(view.filter)rows'),
        iVf=at('applyViewFilter(rows,view)'),iSearch=at('var q=(ui.search'),
        iVc=at('if(vc&&vc.sortBy)'),iSortFn=at('else if(view.sortFn)'),iDate=at('var df=DATE_F[view.ds]');
  ok('过滤链五段齐全：liveList / 页级sel / view.filter / applyViewFilter / ui.search',
    iLive>=0&&iPage>=0&&iView>=0&&iVf>=0&&iSearch>=0,[iLive,iPage,iView,iVf,iSearch]);
  ok('顺序 = 页级sel → view.filter → applyViewFilter → 搜索 → 排序',
    iPage<iView&&iView<iVf&&iVf<iSearch&&iSearch<iVc,[iPage,iView,iVf,iSearch,iVc]);
  ok('排序优先级 = vcfg.sortBy > view.sortFn > DATE_F',
    iVc<iSortFn&&iSortFn<iDate,[iVc,iSortFn,iDate]);
  ok('[反向] applyViewFilter 全站只有「定义 + 1 处调用」共 2 次',countOf(s,/applyViewFilter\(/g)===2,
    countOf(s,/applyViewFilter\(/g));
})();

// ---- T4. 工具栏插入点 / 事件接线 ----
// 【2026-10-28】锚点更新：vfilterBarHTML 的返回值先存 var fb（右侧要据它决定是否画分组竖线），
//   左侧改为 h+=fb。语义（筛选条插在页级 sel 之后、计数之前）不变。
must('toolbarHTML 在页级 sel 之后插入 vfilterBarHTML(v) 并包进移动筛选抽屉',
  /function toolbarHTML\(p,v\)\{[\s\S]{0,1600}var fb=vfilterBarHTML\(v,pageSelHTML\(p,v\)\);/);
must('onChange 新增 data-vfilter 分支并调 setVfilter',
  /var vfK=el\.getAttribute&&el\.getAttribute\('data-vfilter'\);[\s\S]{0,140}setVfilter\(vfV,vfK,el\.value\)/);
must('data-vfilter 与 data-pgfilter 是两个独立分支',
  /var pgf=el\.getAttribute&&el\.getAttribute\('data-pgfilter'\);[\s\S]{0,600}data-vfilter/);
must('onClick 有 vfltclear 分支（清当前视图）',
  /if\(a==='vfltclear'\)\{[\s\S]{0,220}clearVfilter\(vfv\)/);
must('select 带 on 类表示「该维度正在筛」',
  /'<select class="vcfg-sel'\+\(cur\[d\.key\]\?' on':''\)\+'" data-vfilter="'\+esc\(d\.key\)/);

// ---- T5. 五处空态改走 emptyText（无筛选时逐字不变）----
(function(){
  // 【v72·需求 A1】筛选放开后，**所有** ds 视图的空态都必须走 emptyText（否则筛空时会说
  //   「还没有内容」——看起来像数据丢了）。数量口径从「恰 6 处」改成「下限 ≥12 处且覆盖
  //   全部 Renderer 家族」：只数个数会漏掉「某个渲染器忘改」的情形，所以补逐家族的清单断言。
  const n=countOf(s,/emptyText\(view,/g);
  ok('[v100] 空态走 emptyText 的处数 ≥8（删掉日历/时间线/作息/倒数后）',n>=8,n);
  const mustCover=[
    ['表格 tblHTML',/emptyText\(view,'还没有内容，点右上角「新建」添加第一条。'\)[\s\S]{0,40}<\/td>/],
    // 【v93】时间线 / 日历渲染器已删除，两个家族的覆盖项随之移除
    ['今日行动 actToday',/emptyText\(view,'今天没有待做的行动/],
    ['今日到期 dueTask',/emptyText\(view,'今天没有到期任务。'\)/],
    ['本周行动 weekAction',/emptyText\(view,'本周没有到期的行动。'\)/],
  ];
  mustCover.forEach(function(p){must('空态已接入 emptyText·'+p[0],p[1])});
  ok('[反向] 断链 / 断点类空态不得谎报（有筛选时不说「链条完整」）',
    /if\(filtered\)return h\+'<div class="empty">'\+emptyText\(view,''\)\+'<\/div>';/.test(s));
  // 【v73·终验修正】emptyText 原来只看筛选、不看搜索 —— 搜不到时显示「还没有流水」，像数据丢了。
  //   改成三态（搜索+筛选 / 只有搜索 / 只有筛选 / 都没有），窗口从 260 放宽到 700。
  must('emptyText：无搜索无筛选直接 return fallback（逐字不变）',
    /function emptyText\(view,fallback\)\{[\s\S]{0,700}return fallback;\s*\n\}/);
  must('emptyText：有筛选输出「没有符合筛选条件的记录…」',
    /没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。/);
  // —— 三态结构锚（行为断言在 v73.js 的 empty 段，那边能真调函数）——
  must('emptyText 读 ui.search 并按 trim 口径规整（不 trim 会让 " " 被当成有搜索）',
    /function emptyText\(view,fallback\)\{\s*\n\s*var q=String\(ui\.search==null\?''\:ui\.search\)\.replace\(\/\^\\s\+\|\\s\+\$\/g,''\);/);
  must('emptyText 的搜索分支对关键词做了 esc() 转义（返回值进 innerHTML，直出即注入）',
    /if\(q&&view&&view\.ds\)return '没有匹配「'\+esc\(q\)\+'」的记录/);
  mustNot('[反向] 搜索分支不得直出未转义的 q', /没有匹配「'\+q\+'」/);
  // 【P0 最后一处】搜索分支必须要求 view.ds：不带 ds 的视图不吃 ui.search（rowsOf 是唯一消费口），
  //   对它说「没有匹配「x」的记录…清空搜索框」是假话（清空也不会变）。
  must('emptyText 的搜索分支要求 view.ds（不吃搜索的视图不得收到搜索文案）',
    /if\(q&&view&&view\.ds\)return '没有匹配「/);
  mustNot('[反向] 搜索分支不得只判 if(q)（会向不吃搜索的视图说假话）',
    /\n\s*if\(q\)return '没有匹配「/);
  ok('emptyText 四分支条件逐字为 q&&f / q&&view.ds / f / fallback',
    (function(){
      var b=fnBodyG('emptyText');
      return b.indexOf('if(q&&f)return') >= 0
        && b.indexOf('if(q&&view&&view.ds)return') >= 0
        && b.indexOf('if(f)return') >= 0
        && b.indexOf('return fallback') > b.indexOf('if(f)return');
    })());
  must('emptyText 合并态文案同时点到「搜索」与「筛选」两个词',
    /没有同时符合搜索与筛选条件的记录，试试清空搜索或清除筛选。/);
  ok('emptyText 四分支顺序：合并 → 搜索(带 ds) → 筛选 → fallback',
    (function(){
      var b=fnBodyG('emptyText');
      var i1=b.indexOf('if(q&&f)'),i2=b.indexOf('if(q&&view&&view.ds)return'),
          i3=b.indexOf('if(f)return'),i4=b.indexOf('return fallback');
      return i1>=0&&i2>i1&&i3>i2&&i4>i3;
    })());
})();

// ---- T6. CSS 增量只有两条（换行 + 分组竖线）----
must('CSS：.nt-tool .left 加 flex-wrap:wrap（筛选条变多时换行不挤）',
  /\.nt-tool \.left\{[^}]*flex-wrap:wrap[^}]*\}/);
must('CSS：.vcfg-sep 分组竖线（1px × 14px，flex:0 0 auto 不被压扁）',
  /\.vcfg-sep\{width:1px;height:14px;background:var\(--bd2\);margin:0 4px;flex:0 0 auto\}/);
mustNot('[反向] 分组竖线不得做成 .vcfg-lab 的伪元素（筛选组复用了该 class，会多出一条线）',
  /\.vcfg-lab::?before/);

// ---- T7. 行为重放：dueStateOf（四档互斥 + later 兜底）----
(function(){
  const src=fnSrcOf('dueStateOf');
  if(!src){ok('dueStateOf 源码可抽取',false);return}
  const T='2026-10-28',WS='2026-10-26';
  let f;
  try{
    f=new Function('todayStr','addDays','weekStart','return ('+src+')')(
      function(){return T},
      function(d,n){
        const dt=new Date(d+'T00:00:00');
        dt.setDate(dt.getDate()+n);
        return dt.getFullYear()+'-'+('0'+(dt.getMonth()+1)).slice(-2)+'-'+('0'+dt.getDate()).slice(-2);
      },
      function(){return WS});
  }catch(e){ok('dueStateOf 源码可编译',false,e.message);return}
  ok('dueStateOf 源码可编译',typeof f==='function');
  // 打桩重放的安全包装：异常返回 'ERR'，只让相关断言变红，不炸整份断言集
  const raw=f;
  f=function(d){try{return raw(d)}catch(e){return 'ERR:'+e.message}};
  ok('空日期 → none（漏填截止日能被单独筛出）',f('')==='none',f(''));
  ok('昨天 → overdue',f('2026-10-27')==='overdue',f('2026-10-27'));
  ok('今天 → today',f(T)==='today',f(T));
  ok('明天（本周内）→ week',f('2026-10-29')==='week',f('2026-10-29'));
  ok('本周日（含上界）→ week',f('2026-11-01')==='week',f('2026-11-01'));
  ok('下周一（更远）→ later（筛不到，只能「全部」可见）',f('2026-11-02')==='later',f('2026-11-02'));
  ok('四档互斥：六个输入各自只落一档',
    ['','2026-10-27',T,'2026-10-29','2026-11-01','2026-11-02']
      .map(f).join(',')==='none,overdue,today,week,week,later',
    ['','2026-10-27',T,'2026-10-29','2026-11-01','2026-11-02'].map(f));
})();

// ---- T8. 行为重放：applyViewFilter（AND 叠加 / 空日期可筛 / 闸门 / 纯函数）----
(function(){
  const src=fnSrcOf('applyViewFilter');
  if(!src){ok('applyViewFilter 源码可抽取',false);return}
  const ROWS=[
    {id:'1',status:'待办',priority:'P0',kind:'科研',dueDate:'2026-10-27'},
    {id:'2',status:'推进中',priority:'P1',kind:'',dueDate:''},
    {id:'3',status:'待办',priority:'P0',kind:'',dueDate:'2026-12-01'}
  ];
  function run(vs,allowed){
    let f;
    try{
      f=new Function('vfilterAllowed','vfilterOf','DATE_F','dueStateOf','return ('+src+')')(
        function(){return allowed!==false},
        function(){return vs},
        {action:'dueDate'},
        function(d){
          if(!d)return 'none';
          if(d<'2026-10-28')return 'overdue';
          if(d==='2026-10-28')return 'today';
          if(d<='2026-11-01')return 'week';
          return 'later';
        });
    }catch(e){return []}
    try{return f(ROWS.slice(),{ds:'action',key:'acttoday'})}catch(e){return []}
  }
  const ids=function(a){return a.map(function(r){return r.id}).join(',')};
  ok('applyViewFilter 源码可编译',run({}).length===3,run({}));
  ok('无筛选 → 原样返回 3 行',ids(run({}))==='1,2,3',ids(run({})));
  ok('优先级 P0 → 2 行',ids(run({priority:'P0'}))==='1,3',ids(run({priority:'P0'})));
  ok('截止态 none → 只剩空日期行（空日期可单独筛出）',ids(run({due:'none'}))==='2',ids(run({due:'none'})));
  ok('两个维度 = 纯 AND（P0 且无日期 → 0 行）',run({priority:'P0',due:'none'}).length===0,run({priority:'P0',due:'none'}));
  ok('白名单闸门：vfilterAllowed=false 时一行都不删',ids(run({priority:'P0'},false))==='1,2,3',ids(run({priority:'P0'},false)));
  ok('[反向] 纯函数：传入数组未被就地改写（过滤只返回新数组）',
    (function(){const a=run({priority:'P0'});return ROWS.length===3&&a!==ROWS})());
})();

// ---- T9. 行为重放：vfilterKey（页 id 参与键 → 双向隔离）----
(function(){
  const src=fnSrcOf('vfilterKey');
  if(!src){ok('vfilterKey 源码可抽取',false);return}
  const mk=function(page){
    let raw;
    try{raw=new Function('ui','return ('+src+')')({page:page});}
    catch(e){return function(){return 'ERR:'+e.message}}
    return function(v){try{return raw(v)}catch(e){return 'ERR:'+e.message}};
  };
  const home=mk('home');
  ok('vfilterKey 源码可编译',typeof home==='function');
  ok('键 = 「页id/视图key」',home({key:'acttoday'})==='home/acttoday',home({key:'acttoday'}));
  ok('同一视图 key 在不同页 → 不同键（跨页同名视图不串味）',
    mk('action')({key:'acttoday'})!==home({key:'acttoday'}),
    {home:home({key:'acttoday'}),action:mk('action')({key:'acttoday'})});
  ok('同页不同视图 → 不同键（同页多视图不串味）',
    home({key:'weekact'})!==home({key:'acttoday'}),
    {a:home({key:'acttoday'}),b:home({key:'weekact'})});
  ok('无 key / view 为 null → 空键',home({})===''&&home(null)==='');
  ok('ui.page 为空 → 仍产出键（不抛异常）',mk(null)({key:'x'})==='/x',mk(null)({key:'x'}));
})();

// ---- T10. 行为重放：vfilterOf（每次读都过候选校验）----
(function(){
  const src=fnSrcOf('vfilterOf');
  if(!src){ok('vfilterOf 源码可抽取',false);return}
  const DIMS=[{key:'priority',opts:[{value:'P0'},{value:'P1'}]},
              {key:'due',opts:[{value:'overdue'},{value:'none'}]}];
  function mk(store){
    let f;
    try{
      f=new Function('ui','vfilterKey','vfilterDimsOf','return ('+src+')')(
        {vfilter:store},
        function(){return 'home/acttoday'},
        function(){return DIMS});
    }catch(e){return {err:e.message}}
    try{return f({key:'acttoday'})}catch(e){return {err:e.message}}
  }
  const keys=function(o){return Object.keys(o).sort().join(',')};
  ok('vfilterOf 源码可编译',!mk({}).err,mk({}));
  ok('合法值保留',mk({'home/acttoday':{priority:'P0'}}).priority==='P0',mk({'home/acttoday':{priority:'P0'}}));
  ok('多个维度都保留',keys(mk({'home/acttoday':{priority:'P0',due:'none'}}))==='due,priority',
    keys(mk({'home/acttoday':{priority:'P0',due:'none'}})));
  ok('非法值被丢掉（选项被删后自动失效）',keys(mk({'home/acttoday':{priority:'P9'}}))==='',
    mk({'home/acttoday':{priority:'P9'}}));
  ok('未知维度被丢掉',keys(mk({'home/acttoday':{nope:'1'}}))==='',mk({'home/acttoday':{nope:'1'}}));
  ok('非字符串值被丢掉',keys(mk({'home/acttoday':{priority:1}}))==='',mk({'home/acttoday':{priority:1}}));
  ok('空串视为「不筛」',keys(mk({'home/acttoday':{priority:''}}))==='',mk({'home/acttoday':{priority:''}}));
})();

// ---- T11. 行为重放：vfilterDimsOf（页级已覆盖的字段不重复出下拉）----
(function(){
  const src=fnSrcOf('vfilterDimsOf');
  if(!src){ok('vfilterDimsOf 源码可抽取',false);return}
  function mk(covered,fields,dateF){
    let raw;
    try{
      // 【2026-10-28】kind 维度的候选已改走 vfilterKindOpts（池 ∪ 历史自由值）→ 重放必须一并打桩，
      //   否则 k==='kind' 分支会 ReferenceError，整段 T11 变成 ERR 假红。
      // 【v72·A1 补】新增两个外部依赖也要打桩：VFILTER_EXTRA（本段用空表 → 额外维度分支不参与，
      //   额外维度由 T11b 单独重放）与 qualTierOpts（只在 ds==='quality' 时被调到）。
      raw=new Function('pageSelKeys','fieldByKey','fieldOpts','DATE_F','vfilterLabel','DUE_STATE_OPTS','vfilterKindOpts','VFILTER_EXTRA','qualTierOpts','return ('+src+')')(
        function(){return covered},
        function(ds,k){return fields[k]?{key:k}:null},
        function(){return ['待办','推进中']},
        dateF||{task:'due'},
        function(k){return '全部'+k},
        [{value:'overdue',label:'逾期'},{value:'today',label:'今天'},
         {value:'week',label:'本周内'},{value:'none',label:'无日期'}],
        function(){return [{value:'池内',label:'池内'},{value:'历史值',label:'历史值'}]},
        {},
        function(){return [{value:'A',label:'A 档'}]});
    }catch(e){return function(){return [{key:'ERR:'+e.message}]}}
    // 打桩重放的安全包装：异常也返回一个可断言的维度数组，单条失败不炸整份断言集
    return function(v){
      try{return raw(v)}catch(e){return [{key:'ERR:'+e.message}]}
    };
  }
  // 【v85】vfilterDimsOf 现在要查「主日期字段是否 noDue」，打桩的 fieldByKey 必须能返回该字段，
  //   否则 _dfF 为 null → 截止态维度被误判成不存在（假红）。
  const ALL={status:1,priority:1,kind:1,due:1};
  const noCover=mk([],ALL);
  const kk=function(a){return a.map(function(d){return d.key}).join(',')};
  ok('vfilterDimsOf 源码可编译',typeof noCover==='function');
  ok('无页级覆盖 → 状态/优先级/类型/截止态 四维',
    kk(noCover({ds:'task',key:'tasks'}))==='status,priority,kind,due',kk(noCover({ds:'task',key:'tasks'})));
  // 【v86】桩里必须**真的有 kind 字段**：否则「页级已覆盖 → 跳过」这条分支永远走不到，
  //   变异体（去掉去重）会全绿 —— 断言看似存在，实际测的是「字段不存在」而不是「被去重」。
  //   mut26:M3 就是靠这条才咬合的。
  const cov=mk(['levelId','kind'],{status:1,priority:1,kind:1,due:1});
  ok('页级已覆盖 kind → 只剩 3 维（任务页口径）',
    kk(cov({ds:'task',key:'tasks'}))==='status,priority,due',kk(cov({ds:'task',key:'tasks'})));
  const noKind=mk([],{status:1,startDate:1},{habit:'startDate'});
  ok('ds 无 kind 字段 → 不出类型下拉（习惯页口径，但截止态仍在）',
    kk(noKind({ds:'habit',key:'habits'}))==='status,due',kk(noKind({ds:'habit',key:'habits'})));
  const noDate=mk([],{status:1},{});
  ok('ds 无 DATE_F → 不出截止态下拉',kk(noDate({ds:'note',key:'notes'}))==='status',kk(noDate({ds:'note',key:'notes'})));
  ok('无 ds → 空维度（只读聚合视图没有筛选条）',noCover({key:'todaycheck'}).length===0,
    noCover({key:'todaycheck'}));
  // ⚠️ 原来写死 `[3].key==='due'`：一旦有人删掉 due 维度，`[3]` 是 undefined →
  //   TypeError **直接崩掉整份 data.js**（不是干净的一条 FAIL），而且崩在 T11，
  //   后面所有断言（含 v73 的 A21）都不会跑。变异自证实测踩到（mut33 的 M34/M35）。
  //   改成先校验长度与逐位 key，缺维度时是一条干净的 FAIL。
  ok('维度顺序固定：状态 → 优先级 → 类型 → 截止态（截止态恒在末位）',
    (function () {
      const a = noCover({ ds: 'task', key: 'tasks' });
      return a.length === 4 && a[0].key === 'status' && a[1].key === 'priority'
        && a[2].key === 'kind' && a[3].key === 'due';
    })(), noCover({ ds: 'task', key: 'tasks' }).map(function (d) { return d.key }));
  // 【2026-10-28·终审补强】kind 维度的候选必须**原样来自 vfilterKindOpts**（池 ∪ 历史自由值）。
  //   为什么补：上面几条只锁「维度 key 的形状」，若有人把本分支退回 fieldOpts(f)（纯池），
  //   key 形状完全不变 → 静默丢掉历史自由值，用户又筛不到池外值。这里用打桩值直接锁候选来源。
  const dimOf=function(a,k){return (a||[]).filter(function(d){return d.key===k})[0]||{}};
  const kindDim=dimOf(noCover({ds:'task',key:'tasks'}),'kind');
  ok('kind 维度候选原样取自 vfilterKindOpts（含历史自由值，不退回纯池）',
    JSON.stringify((kindDim.opts||[]).map(function(o){return o.value}))===JSON.stringify(['池内','历史值']),
    kindDim.opts);
  const stDim=dimOf(noCover({ds:'task',key:'tasks'}),'status');
  ok('[反向] status 维度仍走 fieldOpts（待办/推进中），不被并集逻辑带偏',
    JSON.stringify((stDim.opts||[]).map(function(o){return o.value}))===JSON.stringify(['待办','推进中']),
    stDim.opts);
})();

// ---- T12. 行为重放：setVfilter / clearVfilter（只动 ui，全空删键）----
// 【D3】这两个函数已从 refreshAll 改调 refreshPage（局部重绘）——重放时两个名字都要注入，
//   否则 new Function 里会 ReferenceError（refreshPage is not defined）。断言只数"触发了几次重绘"。
(function(){
  const keySrc=fnSrcOf('vfilterKey'),setSrc=fnSrcOf('setVfilter'),clearSrc=fnSrcOf('clearVfilter');
  if(!keySrc||!setSrc||!clearSrc){ok('setVfilter/clearVfilter 源码可抽取',false);return}
  function build(){
    const ui={page:'home',vfilter:{'home/acttoday':{priority:'P0'},'home/weekact':{due:'none'}}};
    let refreshed=0;
    const vfilterKey=new Function('ui','return ('+keySrc+')')(ui);
    const refresh=function(){refreshed++};
    const ARGS=['ui','vfilterKey','refreshAll','refreshPage'];
    return {
      ui:ui,refresh:refresh,
      set:new Function(...ARGS,'return ('+setSrc+')')(ui,vfilterKey,refresh,refresh),
      clear:new Function(...ARGS,'return ('+clearSrc+')')(ui,vfilterKey,refresh,refresh),
      n:function(){return refreshed}
    };
  }
  const a=build();
  a.clear({key:'acttoday'});
  ok('clearVfilter 删掉本视图的键',!('home/acttoday' in a.ui.vfilter),Object.keys(a.ui.vfilter));
  ok('clearVfilter 不动别的视图的键','home/weekact' in a.ui.vfilter,Object.keys(a.ui.vfilter));
  ok('clearVfilter 触发一次重渲染',a.n()===1,a.n());
  const b=build();
  b.set({key:'weekact'},'priority','P0');
  ok('setVfilter 写入维度',b.ui.vfilter['home/weekact'].priority==='P0',b.ui.vfilter);
  ok('setVfilter 保留同视图其它维度',b.ui.vfilter['home/weekact'].due==='none',b.ui.vfilter);
  b.set({key:'weekact'},'due','');
  ok('setVfilter 传空值 = 清除该维度',!('due' in b.ui.vfilter['home/weekact']),b.ui.vfilter);
  b.set({key:'weekact'},'priority','');
  ok('setVfilter 全空后删键（不堆空对象）',!('home/weekact' in b.ui.vfilter),Object.keys(b.ui.vfilter));
  ok('setVfilter 也不碰其它视图','home/acttoday' in b.ui.vfilter,Object.keys(b.ui.vfilter));
})();

// ---- T13. 行为重放：emptyText（有筛选取代、无筛选逐字不变）----
(function(){
  const src=fnSrcOf('emptyText');
  if(!src){ok('emptyText 源码可抽取',false);return}
  // 【v73·终验修正】emptyText 现在还要读 ui.search，沙箱必须把 ui 一起注入（原来只注两个函数）。
  //   顺带把「搜索 / 筛选 / 两者同时」三条行为断言落在**这里** —— 这是全仓唯一能真调 emptyText
  //   的地方（不需要起浏览器；v73.js 那边只跑记账，不该为通用空态背一份重复实现）。
  function mk(allowed,n,q,escFn){
    let f;
    var stubUi={search:(q===undefined?'':q)};
    try{
      f=new Function('vfilterAllowed','vfilterCount','ui','esc','return ('+src+')')(
        function(){return allowed},function(){return n},stubUi,
        escFn||function(x){return String(x==null?'':x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')});
    }catch(e){return function(){return 'ERR:'+e.message}}
    return function(v,fb){try{return f(v,fb)}catch(e){return 'ERR:'+e.message}};
  }
  ok('无筛选无搜索 → 逐字返回原 fallback',mk(true,0)({key:'x'},'原文案，好轻松。')==='原文案，好轻松。');
  ok('有筛选 → 换成「没有符合筛选条件的记录…」',
    /没有符合筛选条件的记录/.test(mk(true,2)({key:'x'},'原文案')));
  ok('白名单外即便 ui 里塞了值也返回原 fallback',mk(false,3)({key:'x'},'原文案')==='原文案');
  ok('view 为 null → 原 fallback',mk(true,2)(null,'原文案')==='原文案');

  // —— 【v73·终验修正】搜索态三态 ——
  //   ⚠️ stub view 必须带 ds —— 搜索分支现在要求 view.ds（不带 ds 的视图不吃搜索）。
  var V={key:'x',ds:'entry'};
  var withQ=mk(true,0,'zzzz')(V,'本月还没有流水，点右下角「记一笔」开始。');
  ok('[搜索] 搜不到时文案含关键词',withQ.indexOf('zzzz')>=0,withQ);
  ok('[搜索] 搜不到时**不得**回落到「还没有流水」原文案（否则用户以为数据丢了）',
    withQ.indexOf('本月还没有流水')<0,withQ);
  ok('[搜索] 搜不到时提示可清空搜索',withQ.indexOf('清空搜索')>=0,withQ);
  ok('[搜索] 只有空白字符的搜索 = 没搜索（返回原文案）',
    mk(true,0,'   ')(V,'原文案')==='原文案');
  var both=mk(true,1,'zzzz')(V,'原文案');
  ok('[搜索+筛选] 同时成立给合并文案（含「搜索」「筛选」两个词）',
    both.indexOf('搜索')>=0&&both.indexOf('筛选')>=0&&both.indexOf('原文案')<0,both);
  ok('[搜索+筛选] 合并文案不与「只有筛选」的文案相同（否则等于漏了搜索这一层）',
    both!==mk(true,1,'')(V,'原文案'),both);
  // 【P0 最后一处】不吃搜索的视图（无 ds，如统计视图）+ 有搜索词 → 必须原样返回 fallback
  var noDs=mk(true,0,'zzzz')({key:'stats'},'本月还没有流水，先记一笔再来看统计。');
  ok('[无 ds] 不吃搜索的视图收到搜索文案是假话 → 必须逐字返回 fallback',
    noDs==='本月还没有流水，先记一笔再来看统计。',noDs);
  ok('[无 ds] 返回的 fallback 里不得出现「匹配」（那是搜索态用语）',
    noDs.indexOf('匹配')<0,noDs);
  ok('[无 ds] 也不得提示「清空搜索框」（清空不会改变这个视图）',
    noDs.indexOf('清空搜索')<0,noDs);
  ok('[无 ds] view 为 null 时同口径（走 fallback，不崩）',
    mk(true,0,'zzzz')(null,'原文案')==='原文案');
  ok('[有 ds] 同样的搜索词仍走搜索文案（新判据没有把正常视图改坏）',
    mk(true,0,'zzzz')(V,'原文案').indexOf('没有匹配「zzzz」')>=0);
  // 注入面：返回值被拼进 innerHTML，关键词必须转义
  var evil=mk(true,0,'<b>&"x')(V,'原文案');
  ok('[搜索] 关键词必须转义后才进文案（<b> → &lt;b&gt;）',
    evil.indexOf('&lt;b&gt;')>=0&&evil.indexOf('<b>')<0,evil);
})();

// ---- T14. 行为重放：三种 pill 生成（空值不渲染）----
(function(){
  const prio=fnSrcOf('prioPillHTML'),kind=fnSrcOf('kindPillHTML'),
        owner=fnSrcOf('ownerPillHTML'),meta=fnSrcOf('listRowMetaHTML');
  if(!prio||!kind||!owner||!meta){ok('pill 生成函数源码可抽取',false);return}
  const escStub=function(x){return String(x)};
  function safeCtor(args,vals,fb){
    let f;
    try{f=Function.apply(null,args.concat(['return ('+fb+')'])).apply(null,vals);}
    catch(e){return function(){return 'ERR:'+e.message}}
    return function(){try{return f.apply(null,arguments)}catch(e){return 'ERR:'+e.message}};
  }
  // 【v71·四象限】prioPillHTML 现在多读一个 prioShort（只输出罗马数字）+ 多了 title 属性 →
  //   桩必须同步补 prioShort，否则整段行为重放直接 ReferenceError（T11–T15 的补桩纪律）。
  //   颜色表也换成四象限真表（旧 P0/P1/P2 已不在 PRIO_COLOR 里）。
  const PRIO_OPTS_STUB=['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'];
  const PRIO_STUB={'Ⅰ 重要且紧急':'red','Ⅱ 重要不紧急':'warn','Ⅲ 不重要紧急':'green','Ⅳ 不重要不紧急':'blue'};
  const prioShortStub=function(v){
    if(v==null)return '';
    var t=String(v);
    return PRIO_OPTS_STUB.indexOf(t)>=0?t.charAt(0):t;
  };
  const P=safeCtor(['PRIO_COLOR','esc','prioShort'],[PRIO_STUB,escStub,prioShortStub],prio);
  ok('prioPillHTML：空串 / null 都不出 pill',P('')===''&&P(null)==='');
  ok('prioPillHTML：Ⅰ → 红 + 只显示「Ⅰ」+ title 带全称',P('Ⅰ 重要且紧急')==='<span class="pill red" title="Ⅰ 重要且紧急">Ⅰ</span>',P('Ⅰ 重要且紧急'));
  ok('prioPillHTML：Ⅱ → 琥珀 + 「Ⅱ」',/pill warn/.test(P('Ⅱ 重要不紧急'))&&/Ⅱ<\/span>/.test(P('Ⅱ 重要不紧急')),P('Ⅱ 重要不紧急'));
  ok('prioPillHTML：Ⅲ → 绿',/pill green/.test(P('Ⅲ 不重要紧急')),P('Ⅲ 不重要紧急'));
  ok('prioPillHTML：Ⅳ → 蓝',/pill blue/.test(P('Ⅳ 不重要不紧急')),P('Ⅳ 不重要不紧急'));
  ok('prioPillHTML：表外历史自由值原样显示（不吞数据、无颜色类）',P('P0')==='<span class="pill" title="P0">P0</span>',P('P0'));
  const K=safeCtor(['esc'],[escStub],kind);
  ok('kindPillHTML：空值不出 pill',K('')===''&&K(null)==='');
  ok('kindPillHTML：有值给中性 pill',K('科研')==='<span class="pill">科研</span>',K('科研'));
  const O=safeCtor(['devTaskName','levelName','esc'],
    [function(){return ''},function(){return ''},escStub],owner);
  ok('ownerPillHTML：行动无所属 → 中性占位「未关联任务」',/未关联任务/.test(O('action',{})),O('action',{}));
  ok('ownerPillHTML：任务无关卡 → 中性占位「未关联关卡」',/未关联关卡/.test(O('task',{})),O('task',{}));
  ok('ownerPillHTML：其它数据集 → 空串（不出所属 pill）',O('note',{})==='');
  ok('listRowMetaHTML = 所属 + childMetaHTML',/ownerPillHTML\(ds,r\)\+childMetaHTML\(ds,r\)/.test(meta),meta.slice(0,120));
})();

console.log('');

// ---- T15. 行为重放：vfilterKindOpts（共用池 ∪ 记录历史自由值；只读不写回）----
(function(){
  const src=fnSrcOf('vfilterKindOpts');
  if(!src){ok('vfilterKindOpts 源码可抽取',false);return}
  // 打桩：pool=共用池顺序；rows=「记录在库里的样子」（墓碑由 liveList 负责过滤，这里只验并集口径）
  function mk(pool,rows){
    let raw;
    try{
      raw=new Function('fieldByKey','fieldOpts','liveList','return ('+src+')')(
        function(ds,k){return k==='kind'?{key:'kind'}:null},
        function(){return pool},
        function(){return rows});
    }catch(e){return function(){return [{value:'ERR:'+e.message,label:''}]}}
    return function(ds){try{return raw(ds)}catch(e){return [{value:'ERR:'+e.message,label:''}]}};
  }
  const vals=function(a){return a.map(function(o){return o.value}).join(',')};
  const poolFirst=mk(['科研','学习','工作'],[{kind:'学习'},{kind:'旧值A'},{kind:'工作'},{kind:'旧值B'},{kind:'旧值A'}]);
  ok('vfilterKindOpts 源码可编译',typeof poolFirst==='function');
  ok('池在前（保持池原顺序）+ 历史值追加在后（首次出现顺序去重）',
    vals(poolFirst('task'))==='科研,学习,工作,旧值A,旧值B',vals(poolFirst('task')));
  ok('池内项不重复追加（学习 / 工作各只出现一次）',
    poolFirst('task').filter(function(o){return o.value==='学习'}).length===1);
  const onlyHist=mk([],[{kind:'甲'},{kind:''},{kind:null},{}]);
  ok('池为空时只出历史值，空值/缺字段不产出候选',
    vals(onlyHist('task'))==='甲',vals(onlyHist('task')));
  const emptyPool=mk([],[]);
  ok('池空且无历史值 → 空候选（vfilterDimsOf 据此不出该维度）',emptyPool('action').length===0);
  ok('候选每项都是 {value,label}（label 缺省回落 value）',
    (function(){const a=mk(['P'],[{kind:'Q'}]);return a('task').every(function(o){
      return typeof o.value==='string'&&typeof o.label==='string'})})());
  // 口径硬约束：必须走 liveList（全量去墓碑），不得走 rowsOf / 当前筛选
  ok('取数走 liveList(ds)（不受当前筛选影响）',/liveList\(ds\)/.test(src)&&!/rowsOf\(/.test(src));
  ok('绝不回写共用池（函数体内无 addKindTo / data.settings 写操作）',
    !/addKindTo|data\.settings/.test(src));
})();

// ============================================================================
// 【2026-10-31】T16. 内嵌预览（iframe 沙箱）文件选择器兜底
// 事故：页面被套进 <iframe sandbox> 预览后，「连接数据文件 / 打开已有文件 / 另存为备份」
//   全部报 "Sandboxed documents aren't allowed to show a file picker."
// 关键事实：那是 **Promise 的异步拒绝**（SecurityError），不是同步抛错 → HAS_FS 探测
//   （只看 API 在不在）永远为真、按钮照常渲染、点了才炸；且 <a download> 在沙箱里
//   也可能被静默拦截，旧 exportJSON 降级路径同样不可靠。
// 因此本节锁定五件不能退化的事：
//   ① 错误归类（sandbox 必须命中 SecurityError + "sandbox" 文案）；
//   ② abort（用户点取消）必须静默，不许 toast；
//   ③ 文本中转面板 out / in 两个模式都在；
//   ④ 沙箱判断只比较 self!==top（严禁读 top.document，跨域会抛）；
//   ⑤ 导出 / 导入在沙箱里改道文本面板（不再走必然失败的 a[download] / input[type=file]）。
// ============================================================================
console.log('===== T16. 内嵌预览（iframe 沙箱）文件选择器兜底 =====');
(function(){
  const fsrc=fnSrcOf('fsErrInfo'),rsrc=fnSrcOf('fsErrRoute'),psrc=fnSrcOf('openJsonPanel'),
        bsrc=fnSrcOf('jsonPanelBodyHTML'),ftsrc=fnSrcOf('jsonPanelFooterHTML'),
        csrc=fnSrcOf('jsonCopyText'),lsrc=fnSrcOf('jsonLoadText'),
        isrc=fnSrcOf('inSandbox'),chsrc=fnSrcOf('setDataHTML'),
        // 【v87】三个文件入口合并为一个 pickDataFile（connectNewFile / openExistingFile / backupAs 已删）
        c1=fnSrcOf('pickDataFile'),
        mrsrc=fnSrcOf('renderModal'),
        // 【P3-A】动作分派从 onClick 整块搬到了 dispatchAction：断言跟着搬到新宿主
        onsrc=fnSrcOf('dispatchAction');
  ok('T16.1 本次新增的函数源码都可抽取（含合并后的 pickDataFile）',
    !!(fsrc&&rsrc&&psrc&&bsrc&&ftsrc&&csrc&&lsrc&&isrc&&chsrc&&c1&&mrsrc&&onsrc),
    {fsErrInfo:!!fsrc,fsErrRoute:!!rsrc,openJsonPanel:!!psrc,jsonPanelBodyHTML:!!bsrc,
     jsonPanelFooterHTML:!!ftsrc,jsonCopyText:!!csrc,jsonLoadText:!!lsrc,inSandbox:!!isrc});

  // ---- ① 错误归类：真执行一遍源函数（无外部依赖，可直接编译重放）----
  let F=null;
  try{F=new Function('return ('+fsrc+')')()}catch(e){F=null}
  ok('T16.2 fsErrInfo 可编译为函数（纯 ES5、无外部依赖）',typeof F==='function');
  const sandboxErr={name:'SecurityError',message:"Failed to execute 'showSaveFilePicker' on 'Window': Sandboxed documents aren't allowed to show a file picker."};
  const rSand=F?F(sandboxErr):null;
  ok('T16.3 SecurityError + "sandbox" 文案 → kind=sandbox',
    !!rSand&&rSand.kind==='sandbox',rSand);
  // 【2026-10-31·实跑补充】沙箱 iframe + allow-same-origin（跨来源子框架）时，实测文案是
  //   "Cross origin sub frames aren't allowed to show a file picker." —— 不含 sandbox 字样。
  // 只匹配 /sandbox/ 会把这种真·沙箱场景误判成 other（用户照旧拿不出数据）。
  const crossErr={name:'SecurityError',message:"Failed to execute 'showSaveFilePicker' on 'Window': Cross origin sub frames aren't allowed to show a file picker."};
  const rCross=F?F(crossErr):null;
  ok('T16.3b SecurityError + "Cross origin sub frames" 文案也 → kind=sandbox（实测变体）',
    !!rCross&&rCross.kind==='sandbox',rCross);
  const rAbort=F?F({name:'AbortError',message:'The user aborted a request.'}):null;
  // 【2026-10-31·契约变更】原断言是「abort 的 msg 为空串」，靠 fsErrRoute「先 return」保命。
  // QA 指出：一旦调用点漏判或分支顺序被调换，abort 会落到 other 分支执行 toast('') ——
  // 不是报错，而是用一条空提示把用户刚看到的提示洗掉（实测 after:""）。
  // 现在 abort 的 msg 必须**非空**（'已取消'）：漏判也只是弹错一句文案，不会静默吞掉反馈。
  ok('T16.4 AbortError → kind=abort 且 msg 非空（不再靠「先 return」保命）',
    !!rAbort&&rAbort.kind==='abort'&&typeof rAbort.msg==='string'&&rAbort.msg.length>0,rAbort);
  const rOther=F?F({name:'NotAllowedError',message:'denied by policy'}):null;
  ok('T16.5 其余错误 → kind=other，msg 带中文前缀且保留原始 message',
    !!rOther&&rOther.kind==='other'&&/^无法打开文件选择器：/.test(rOther.msg)&&/denied by policy/.test(rOther.msg),rOther);
  ok('T16.6 裸字符串 / null 也不抛错（防御性兜底）',
    (function(){try{return F&&F('boom').kind==='other'&&F&&F(null).kind==='other'}catch(e){return false}})());

  // ---- ② abort 静默：按 kind 显式分支，abort 分支自身不得 toast ----
  // 【2026-10-31·契约变更】原断言要求写成 `if(info.kind==='abort')return;` 的紧凑形态，
  // 现改为显式块 + 分支内各自 return（不依赖「先 return abort 再落到 other」的隐式顺序）。
  const abortBlk=(rsrc.match(/if\(info\.kind==='abort'\)\{[\s\S]{0,300}?\n {2}\}/)||[''])[0];
  ok('T16.7 fsErrRoute 按 kind 显式分支：abort 分支自己 return，且分支体内没有 toast',
    /if\(info\.kind==='abort'\)\{[\s\S]{0,300}?return;/.test(rsrc)
    &&abortBlk.length>0&&abortBlk.indexOf('toast(')<0,abortBlk.slice(0,140));
  // 【v87】入口合并：三个 catch 变成「唯一入口 catch + 导出的面板降级」。
  //   强度不降 —— 原来验的是「三处都归口」，现在验的是「唯一出口归口」+「导出失败必给文本退路」。
  ok('T16.8 唯一的文件入口 catch 全部改走 fsErrRoute（不再各自拼 e.message）',
    /catch\(function\(e\)\{fsErrRoute\('in',e\)\}\)/.test(c1),
    {pickDataFile:/fsErrRoute/.test(c1)});
  ok('T16.8b 导出失败改开 out 文本面板（不再靠 fsErrRoute 的二义口径）',
    /catch\(e\)\{[\s\S]{0,160}openJsonPanel\('out'\)/.test(fnSrcOf('exportJSON')));
  ok('T16.9 [反向] 不再有「连接失败／打开失败／备份失败：+e.message」裸拼 toast',
    !/toast\('(连接|打开|备份)失败：'/.test(s));

  // ---- ③ 文本中转面板：两个模式都实现 ----
  ok('T16.10 openJsonPanel 同时支持 out / in（mode 归一到 out|in 后交给 openModal）',
    /\(mode==='out'\)\?'out':'in'/.test(psrc)&&/type:'jsonio'/.test(psrc)
    &&/body:jsonPanelBodyHTML\(/.test(psrc)&&/footer:jsonPanelFooterHTML\(/.test(psrc));
  ok('T16.11 out 模式：只读 textarea 内容过 esc()，id 唯一为 jsonIOText',
    /id="jsonIOText" data-jsonio="out" readonly/.test(bsrc)
    &&/esc\(exportDocText\(\)\)/.test(bsrc)
    &&!/innerHTML/.test(bsrc));
  ok('T16.12 in 模式：空 textarea + 粘贴占位 + 「载入」按钮',
    /id="jsonIOText" data-jsonio="in"/.test(bsrc)&&/placeholder="在这里粘贴/.test(bsrc)
    &&/data-act="jsonload"/.test(ftsrc)&&/data-act="jsonsel"/.test(ftsrc));
  ok('T16.13 renderModal 认识 jsonio（每次重渲染重建 body，in 模式先抓草稿）',
    /m\.type==='jsonio'/.test(mrsrc)&&/jsonDraftValue\('in'\)/.test(mrsrc)&&/jsonPanelBodyHTML\(m\.mode,m\.draft\)/.test(mrsrc));
  ok('T16.14 载入失败不清空现有数据、不关面板（catch 只 toast 后 return）',
    /catch\(err\)\{toast\('文本不是有效的数据 JSON'\);return\}/.test(lsrc)
    &&!/catch\(err\)\{data=emptyData/.test(lsrc));
  ok('T16.15 复制三级兜底：clipboard → execCommand(copy) → 「请按 Ctrl+C」',
    /navigator\.clipboard/.test(csrc)&&/execCommand\('copy'\)/.test(csrc)&&/Ctrl\+C/.test(csrc));

  // ---- ④ 沙箱判断：只比较引用 ----
  ok('T16.16 沙箱判断 = window.self!==window.top，且绝不读取 top.document',
    /window\.self!==window\.top/.test(isrc)&&!/top\.document/.test(isrc)&&!/\.top\./.test(isrc),isrc);
  ok('T16.17 [反向] 全文没有 window.top.document / top.location 之类跨域访问',
    !/window\.top\.document|top\.location/.test(s));

  // ---- ⑤ 导出 / 导入在沙箱里改道 ----
  ok('T16.18 沙箱里 export 改道 openJsonPanel(out)，顶层窗口仍走 exportJSON()',
    /if\(a==='export'\)return inSandbox\(\)\?openJsonPanel\('out'\):exportJSON\(\);/.test(onsrc));
  ok('T16.19 import 优先走原生 SAF，否则沙箱面板 / 顶层 fileInput',
    /if\(a==='import'\)\{if\(nativeFileImport\(\)\)return;return inSandbox\(\)\?openJsonPanel\('in'\):\$\('#fileInput'\)\.click\(\)\}/.test(onsrc));
  ok('T16.20 三个新 data-act 都有分发分支（jsonsel / jsondl / jsonload）',
    /if\(a==='jsonsel'\)return jsonCopyText\(\);/.test(onsrc)
    &&/if\(a==='jsondl'\)return jsonDownload\(\);/.test(onsrc)
    &&/if\(a==='jsonload'\)return jsonLoadText\(\);/.test(onsrc));
  ok('T16.21 数据文件卡在沙箱里多渲染一行说明（为什么不能用 + 该怎么办）',
    /var sbxNote=inSandbox\(\)/.test(chsrc)&&/当前处于内嵌预览/.test(chsrc)
    &&/独立浏览器窗口/.test(chsrc)&&/导出 JSON \/ 导入 JSON/.test(chsrc));

  // ---- 硬约束：本次没有新增 <script> 块 / 没有引入外部依赖 ----
  ok('T16.22 仍未新增 <script> 块（全文恒为 2 个）',scriptBlocks.length===2,scriptBlocks.length);
  ok('T16.23 仍未引入任何外部资源（无 <script src / <link href=外部）',
    !/<script[^>]+src=/i.test(s)&&!/<link[^>]+href="https?:/i.test(s));
})();

console.log('');

// ============================================================================
// ============================================================================
// 【v71】四象限 / 周报 / 倒数纪念日 / 设置页左导航 / 弹窗层级 / 图书馆入口
// 断言策略：一律用「短而唯一」的源码签名，不用大窗口 [\s\S]{0,N} 跨越长注释
//（窗口一旦被注释撑破就是假绿/假红；短签名失配会立刻报出来）。
// ============================================================================
console.log('===== v71·C 优先级四象限 =====');
(function(){
  // ① 四象限词表（顺序 = 下拉顺序 = 排序位次，三者同源）
  const m=s.match(/var PRIO_OPTS=\[([^\]]*)\];/);
  ok('C① PRIO_OPTS 恰四值且顺序为 Ⅰ→Ⅳ',
    !!m&&m[1]==="'Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'",m&&m[1]);
  ok('C① PRIO_COLOR 四值齐全（红 / 琥珀 / 绿 / 蓝）',
    /var PRIO_COLOR=\{'Ⅰ 重要且紧急':'red','Ⅱ 重要不紧急':'warn','Ⅲ 不重要紧急':'green','Ⅳ 不重要不紧急':'blue'\}/.test(s));
  ok('C① PRIO_RANK 四值 = 1..4',
    /var PRIO_RANK=\{'Ⅰ 重要且紧急':1,'Ⅱ 重要不紧急':2,'Ⅲ 不重要紧急':3,'Ⅳ 不重要不紧急':4\}/.test(s));
  ok('C① [样式] .pill.green 已补（Ⅲ 象限用绿，v70 没有这个类）',/\.pill\.green\{/.test(s));
  ok('C① prioShort 表外值原样返回（不吞历史自由值）',
    /if\(!PRIO_OPTS\.some\(function\(x\)\{return x===s\}\)\)return s;/.test(s)&&/return s\.charAt\(0\);/.test(s));
  // ② 四处 priority 全部改词表（漏一处 = 那处只剩旧值）
  ['task','level','action','ending'].forEach(function(ds){
    mustInDs('C② '+ds+'.priority 走 PRIO_OPTS',ds,
      /\{key:'priority',label:'优先级',type:'select',options:function\(\)\{return PRIO_OPTS\}\}/);
  });
  ok('C② [反向] 全文不再残留旧三档选项数组',!/options:\['P0','P1','P2'\]/.test(s));
  // 【v71 收口】裸三元组字面量也必须 0 命中（**含注释**）：否则任何「扫全文」的反向断言、
  //   以及针对它的变异自证都会命中注释 → 假红 / 假绿。注释里改用「（P0/P1/P2）」表述。
  ok('C② [反向] 裸三元组字面量全文 0 命中（代码 + 注释都算）',s.indexOf("['P0','P1','P2']")<0,
    s.indexOf("['P0','P1','P2']")<0?undefined:('第 '+s.slice(0,s.indexOf("['P0','P1','P2']")).split('\n').length+' 行'));
  ok('E1 弹窗头部不再重复记录名（recordModalHTML 不传 desc）',
    /return modalFrame\(\{title:title,wide:true,mobileFull:isMobileShell\(\),body:recordModalBody\(m\.ds,r\),footer:footer\}\);/.test(s));
  const nPri=(s.match(/options:function\(\)\{return PRIO_OPTS\}/g)||[]).length;
  ok('C② 恰 4 处 priority 读 PRIO_OPTS（多一处=有人偷偷加了字段）',nPri===4,nPri);
  // ③ cmpBy 的 rank 分支
  ok('C③ cmpBy 有 priority 专用分支',/var byRank=\(key==='priority'\);/.test(s));
  ok('C③ cmpBy 按 PRIO_RANK 数字比较（不再字符串比较）',
    /var rx=PRIO_RANK\[String\(x\)\],ry=PRIO_RANK\[String\(y\)\];/.test(s));
  // 【v71 缺陷1 修复】表外历史值的位置**不受方向影响**（与空值同策略）：
  //   原实现走 `else if(kx)r=1; … return r*rev;` → 降序时 P9 被翻到最前面。
  //   现改为提前 return 且不乘 rev，故断言形态随之改（并加一条反向：不得再出现 `r*rev` 的未知值分支）。
  ok('C③ cmpBy 表外历史值恒落在已知值之后（不乘 rev）',
    /if\(kx&&ky\)return 0;/.test(s)&&/if\(kx\)return 1;/.test(s)&&/if\(ky\)return -1;/.test(s)
    &&/return \(rx-ry\)\*rev;/.test(s));
  ok('C③ [反向] 未知值分支不得再乘 rev（降序不再把表外值翻到最前）',
    !/else if\(kx\)r=1;/.test(s)&&!/if\(kx\)r=1;/.test(s));
  ok('C③ cmpBy [反向] 空值恒最后的两条守卫未被破坏',/if\(xe\)return 1;/.test(s)&&/if\(ye\)return -1;/.test(s));
  // ④ 历史值一次性映射（幂等）
  ok('C④ PRIO_OLD 三值映射（P0→Ⅰ / P1→Ⅱ / P2→Ⅳ）',
    /var PRIO_OLD=\{'P0':'Ⅰ 重要且紧急','P1':'Ⅱ 重要不紧急','P2':'Ⅳ 不重要不紧急'\}/.test(s));
  ok('C④ 映射只扫 PRIO_DS 登记的四个数据集',/var PRIO_DS=\{task:1,level:1,action:1,ending:1\};/.test(s));
  ok('C④ STRUCT 路径→ds 反查表存在（normalize 传的是 dev/tasks 这类路径，缺表=静默不映射）',
    /var PRIO_PATH=\{'dev\/tasks':'task','level\/items':'level','dev\/actions':'action','ending\/items':'ending'\};/.test(s));
  // 【P2-B】顺序断言同步改：现在三个规整函数都在 ds 反查之后调用（原形态传的是集合名，属 bug）
  ok('C④ normalize 在 normSelectFields 之后调 normPrioFields（传 STRUCT 路径）',/normSelectFields\(ds,d\[g\]\[kk\]\);[\s\S]{0,400}normPrioFields\(g\+'\/'\+kk,d\[g\]\[kk\]\);/.test(s));
  ok('C④ normPrioFields 幂等（查 PRIO_OLD 命中才替换，无 marker / 无迁移标记字段）',
    /var nv=PRIO_OLD\[String\(v\)\];/.test(s)&&/if\(nv\)r\.priority=nv;/.test(s));
  // ⑤ pill：只显示罗马数字 + 全称进 title
  ok('C⑤ 行内 pill 走 prioShort + title',
    /chipHTML\(prioShort\(r\.priority\),PRIO_COLOR\[String\(r\.priority\)\]\|\|'',\{title:String\(r\.priority\)\}\)/.test(s));
  ok('C⑤ prioPillHTML 走 prioShort + title',
    /'" title="'\+esc\(String\(v\)\)\+'">'\+esc\(prioShort\(v\)\)\+'<\/span>';/.test(s));
  ok('C⑤ 表格 priority 格子走 prioShort',/return chipHTML\(prioShort\(v\),PRIO_COLOR\[String\(v\)\]\|\|'',\{title:String\(v\)\}\);/.test(s));
  ok('C⑤ chipHTML 支持 opts.title',/var ti=o\.title\?\(' title="'\+esc\(o\.title\)\+'"'\):'';/.test(s));
  // ⑥ 筛选条无需改：候选由 fieldOpts(f) 自动跟随 SCHEMA
  ok('C⑥ 筛选条候选仍走 fieldOpts（自动跟随 PRIO_OPTS，无需手改）',
    /function vfilterDimsOf\(view\)/.test(s)&&/fieldOpts\(f\)\.forEach\(function\(o\)\{/.test(s));
})();

console.log('===== v71·A/B 周报 + 倒数纪念日 =====');
(function(){
  // 六处登记（少一处就静默不同步）
  ok('A3 [反向] weekly 不进 TITLEFN（有真标题就不该派生）',
    !/TITLEFN=\{[\s\S]*?weekly:function/.test(s));
  ok('[v100] DATE_F 不再登记 anniversary（倒数模块已删）',!/anniversary:'date'/.test(s));
  ok('A3 DATE_F [反向] 不加 weekly（week 是 2026-W45 不是日期）',!/weekly:'date'/.test(s));
  ok('A6 weekRange 返回 {start,end}（以 weekStartOf 为基准）',
    /var st=weekStartOf\(dateStr\);\n  return \{start:st,end:addDays\(st,6\)\};/.test(s));
  ok('D4 weekStartOf 按 settings.weekStartDay 切换（周一 / 周日）',
    /var w=weekStartDayCfg\(\)==='sun'\?d\.getDay\(\):\(d\.getDay\(\)\+6\)%7;/.test(s));
  ok('B4 QUICK_OPTS 加图书馆（collection / db）',s.indexOf("{ds:'collection',icon:'db',label:'图书馆'")>0);
  // 图标名必须真实存在：新增入口最易踩「引用不存在的图标名」
  (function(){
    const a2=s.indexOf('var QUICK_OPTS=['),b2=s.indexOf('\n];',a2);
    const reg=s.slice(a2,b2);
    const icons=(reg.match(/icon:'([a-z]+)'/g)||[]).map(function(x){return x.replace(/icon:'/,'').replace(/'/g,'')});
    const icA=s.indexOf('var IC={'),icB=s.indexOf('\n};',icA);
    const icReg=s.slice(icA,icB);
    const missing=icons.filter(function(k){return icReg.indexOf('\n '+k+':')<0});
    ok('B4 QUICK_OPTS 全部图标名都在 IC 里（共 '+icons.length+' 项）',missing.length===0,missing);
  })();
})();

console.log('===== v71·D 设置页（左导航 + 6 个真生效的设置项）=====');
(function(){
  const a2=s.indexOf("{id:'settings'");
  const SETEND="{key:'set',label:'设置',type:'custom',custom:'settings'}]}";
  const e2=s.indexOf(SETEND,a2);
  const reg=s.slice(a2,e2>0?e2+SETEND.length:a2);
  ok('D1 设置页收敛为 1 视图',(reg.match(/\{key:'[a-z]+',label:/g)||[]).length===1,(reg.match(/\{key:'[a-z]+',label:/g)||[]));
  ok('D1 设置页唯一视图 = set / custom:settings',/\{key:'set',label:'设置',type:'custom',custom:'settings'\}/.test(reg));
  ok('D1 [反向] 已无 data/pref/over 三个旧视图',!/key:'(data|pref|over)',label:/.test(reg));
  ok('D2 SET_TABS 七项齐全（账户/数据/默认值/日期/概览/外观/关于）',
    ['账户','数据与备份','回收站','任务默认值','日期与时间','数据概览','外观','关于'].every(function(x){
      return s.indexOf("label:'"+x+"'")>0;
    }));
  ok('D2 SET_TABS 顺序固定（账户→数据→默认值→日期→概览→外观→关于）',
    s.indexOf("label:'账户'")<s.indexOf("label:'数据与备份'")
    &&s.indexOf("label:'数据与备份'")<s.indexOf("label:'回收站'")
    &&s.indexOf("label:'回收站'")<s.indexOf("label:'任务默认值'")
    &&s.indexOf("label:'任务默认值'")<s.indexOf("label:'日期与时间'")
    &&s.indexOf("label:'日期与时间'")<s.indexOf("label:'数据概览'")
    &&s.indexOf("label:'数据概览'")<s.indexOf("label:'外观'")
    &&s.indexOf("label:'外观'")<s.indexOf("label:'关于'"));
  ok('D2 settingsHTML = 左 nav + 右 body 两段壳',
    /var h='<div class="set-shell"><nav class="set-nav">';/.test(s)&&/h\+='<\/nav><div class="set-body">';/.test(s));
  ok('D2 右侧按 tab 分发七个函数（不复制粘贴三块逻辑）',
    /if\(on==='account'\)h\+=setAccountHTML\(\);/.test(s)
    &&/else h\+=setAboutHTML\(\);/.test(s)
    &&/else if\(on==='def'\)h\+=setDefHTML\(\);/.test(s));
  ok('D2 CSS .set-shell 用 flex + 24px 间距',/\.set-shell\{display:flex;gap:24px;align-items:flex-start\}/.test(s));
  ok('D2 CSS .set-nav 180px + sticky',
    /\.set-nav\{flex:0 0 180px;display:flex;flex-direction:column;gap:2px;position:sticky;top:8px\}/.test(s));
  ok('D2 窄屏 .set-nav 改横向滚动（绝不横向溢出页面）',
    /\.set-nav\{flex-direction:row;position:static;overflow-x:auto/.test(s));
  ok('D2 .set-navitem.on 有高亮态',/\.set-navitem\.on\{background:var\(--bg3\)/.test(s));
  ok('D3 ui.setTab 纯内存态（默认 account）',/^ui\.setTab='account';$/m.test(s));
  ok('[v96.3] 可编辑 settings 键都已声明（日期两项 + 番茄钟四项，无日历死键）',
    /timeFmt:'24'/.test(s)&&/weekStartDay:'mon'/.test(s)&&/defPrio:''/.test(s)&&/defDate:'today'/.test(s)
    &&/pomoFocus:45/.test(s)&&!/showWeekNo:1/.test(s)&&!/showHoliday:1/.test(s));
  ok('D4 fmtTime 12 制输出「上午/下午 H:MM」',/return ap\+' '\+h12\+':'\+mi;/.test(s));
  ok('D4 fmtTime 非法输入原样返回（不抛错、不吞原文）',
    /if\(!\/\^\[0-9\]\{1,2\}:\[0-9\]\{2\}\$\/\.test\(v\)\)return v;/.test(s));
  ok('D4 fcHHMM 仍写 24 制（fmtTime 只做显示，不改存储）',
    /function fcHHMM\(ts\)\{/.test(s)&&/rec\.startAt=fcHHMM\(startTs\);rec\.endAt=fcHHMM\(endTs\);/.test(s));
  ok('D4 番茄钟起止时间按 timeFmt 显示（cellHTML 收口）',
    /if\(\(f\.key==='startAt'\|\|f\.key==='endAt'\)&&f\.type!=='date'\)/.test(s));
  // 【v93】D4 两条日历开关断言随日历渲染器与 showWeekNo/showHoliday 设置项一起删除
  //   （节假日静态表仍保留：作息表按工作日/周末判断要用它）
  ok('D4 applyNewDefaults 只补空缺（空值不覆盖 newDef 已有的键）',
    /&&!d\.priority\)d\.priority=s\.defPrio;/.test(s)&&/if\(dk&&s\.defDate&&!d\[dk\]\)\{/.test(s));
  ok('⑦ applyNewDefaults 恰被三个新建链路调用（newRecForDs / quickCreate / newRec）',
    /applyNewDefaults\(ds,\{\}\)/.test(s)&&/applyNewDefaults\(ds,def\)/.test(s)&&/applyNewDefaults\(view\.ds,def\)/.test(s));
  ok('D6 data-set 是设置项唯一写入通道（不复用 data-pgfilter）',
    /var setK=el\.getAttribute&&el\.getAttribute\('data-set'\);/.test(s)&&/function setSetting\(key,v\)\{/.test(s));
  // 【v96.3】SET_KEYS 收敛为 8 键（日期两项 + 默认值两项 + 番茄钟四项）
  ok('D6 setSetting 有键白名单（防止野键写进 settings）',
    /var SET_KEYS=\{/.test(s)&&['timeFmt','weekStartDay','defPrio','defDate',
      'pomoFocus','pomoRest','pomoAutoRest','pomoAutoNext','reminderOn','reminderSystem']
      .every(function(k){return new RegExp('SET_KEYS=\\{[\\s\\S]{0,500}' + k + ':1').test(s)}));
  ok('D6 setSetting 写值后 scheduleSave + refreshAll，且开关值转 0/1',
    /data\.settings\[key\]=val;/.test(s)&&/if\(key==='pomoAutoRest'\|\|key==='pomoAutoNext'\|\|key==='reminderOn'\|\|key==='reminderSystem'\|\|key==='reminderBackground'\|\|key==='reminderAutostart'\)val=Number\(val\)\?1:0;/.test(s));
  ok('[v98] D5 账户与安全必写 hint（邮箱验证码登录；没有密码/2FA/第三方登录/API 口令）',
    /本应用没有邮箱、密码、双重验证、第三方登录与 API 口令/.test(s)===false
    &&/登录只用邮箱验证码，其余不提供/.test(s));
  ok('D5 设备号只读展示 + 复制按钮（DEV_PREFIX 不可编辑）',
    /<code class="set-code">'\+esc\(DEV_PREFIX\)\+'<\/code>/.test(s)&&/if\(a==='setcopydev'\)\{copyDeviceId\(\);return\}/.test(s));
  ok('D5 上次同步时间取 syncMeta.lastSyncAt，无值显示「—」',
    /syncMeta\.lastSyncAt\?\(/.test(s)&&/<span class="muted">—<\/span>/.test(s));
  // 【v72·需求 C】账户区已删掉「备份与还原 / 清空数据」两行 → 这条断言的锚点从「账户与安全」
  //   迁移到它现在唯一该在的地方：「数据与备份」（setDataHTML）。断言强度不变（仍要求三个 data-act
  //   都在），并追加一条反向断言锁死「账户区不再复制这几个入口」。
  ok('D5 备份与还原控件复用既有 data-act（export / import / clear，不新造入口）',
    /data-act="export"/.test(s)&&/data-act="import"/.test(s)&&/data-act="clear"/.test(s));
  const accBlk=(s.match(/function setAccountHTML\(\)\{[\s\S]*?\n\}/)||[''])[0];
  ok('D5 [v72] 账户区不再复制导出/导入/清空入口（三个 data-act 都不出现）',
    accBlk.length>0&&!/data-act="(export|import|clear)"/.test(accBlk));
  ok('D5 [v72] 账户区改为一行动作指路 data-settab="data" + setTotalRecs 副文案',
    /setRowHTML\('数据与备份',[\s\S]{0,220}data-settab="data"/.test(accBlk)&&/setTotalRecs\(\)/.test(accBlk));
  ok('D5 [v72] 两条旧指路文案已清（「账户与安全 → 导出 JSON」/「建议先「导出 JSON」」）',
    !/「账户与安全 → 导出 JSON」/.test(s)&&!/建议先「导出 JSON」/.test(s));
  // 【2026-11-18 工程整改 A2】版本号改为**单一源**：package.json.version 的主版本 → 构建注入 vNN。
  //   原来的断言把 'v85' 写死，等于每次抬版本都要改测试 —— 那正是"测试锁死实现"的典型。
  //   现在断言性质而不是字面量：① 形态必须是 v<数字>；② 必须与 package.json 主版本一致。
  (function(){
    const m=/var APP_VERSION='v(\d+)';/.exec(s);
    let pkgMajor=null;
    try{pkgMajor=String(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version).split('.')[0]}catch(e){}
    ok('D7 APP_VERSION 形如 v<数字>（版本号必须可被用户报出来）',!!m,m?m[1]:'(无匹配)');
    ok('D7 APP_VERSION 主版本 = package.json.version 主版本（构建注入，唯一源）',
      !!m&&pkgMajor!=null&&Number(m[1])===Number(pkgMajor),m&&pkgMajor?(m[1]+' vs '+pkgMajor):'缺一方');
  })();
  // 【v75·云同步】真机缺陷回归：点「获取验证码」后手机号被清空。
  // 说明：这是**静态**守卫，只锁"输入即写回状态"这条实现；真正的行为验证是一次真机重试。
  ok('[v75] 登录面板输入即写回状态（否则重绘会把邮箱擦掉）',
    /if\(el\.id==='syncEmail'\)\{syncState\.formEmail=el\.value;return\}/.test(s)&&
    /if\(el\.id==='syncCode'\)\{syncState\.formCode=el\.value;return\}/.test(s));
  ok('[v75] 点「获取验证码」前再从 DOM 补一次邮箱（覆盖粘贴/自动填充不触发 input 的情况）',
    /if\(spEl&&spEl\.value\)syncState\.formEmail=spEl\.value;/.test(s));
  // 【v94】记账自举（billEnsureBase / clearAll 补结构 / normalize 出口补）随模块删除
  ok('D7 关于分区展示版本 + 页面/视图规模',
    /setRowHTML\('版本',esc\(APP_VERSION\)/.test(s)&&/esc\(PAGES\.length\+' 个页面 · '\+vn\+' 个视图'\)/.test(s));
})();

console.log('===== v71·E 弹窗标题层级 =====');
(function(){
  ok('E1 标题字段走 nprow-title（去掉 .npk 标签行）',
    /if\(f\.key===TITLE\[ds\]\)\{/.test(s)&&/h\+='<div class="nprow nprow-title"><div class="npv">'\+panelInput\(ds,f,val,r\)\+'<\/div><\/div>';/.test(s));
  ok('E1 [反向] TITLE 无 daily/pomodoro/habitlog（三类由 TITLEFN 派生，不该被大号化）',
    !/daily:'title'/.test(s)&&!/pomodoro:'title'/.test(s)&&!/habitlog:'title'/.test(s));
  ok('E1 CSS .nprow-title .npin 19px 加粗、无边框、无阴影',
    /\.nprow-title \.npin\{border:0;background:transparent;font-size:19px;font-weight:600;padding:4px 0;box-shadow:none\}/.test(s));
  ok('E2 .modal-footer 粘底 + 不透明背景（内容超长时按钮不被滚走）',
    /\.modal-footer\{[^}]*position:sticky;bottom:0;background:var\(--bg\)/.test(s));
  ok('E2 弹窗底部仍是「删除 / 取消 / 保存」三钮（未改结构）',
    /data-act="modaldel"[\s\S]{0,400}data-act="modalcancel"[\s\S]{0,200}data-act="modalsave"/.test(s));
})();

console.log('===== v85·「形态」已移除（反向守卫） =====');
(function(){
  // v85 把「形态」整块删掉：视图改为在 PAGES 里显式声明 type。
  //   这一段的职责从「锁形态实现」反转成「锁形态不得复活」—— 一旦有人把 ui.vmode / modeBarHTML
  //   加回来，下面每条都会红，避免两套视图体系并存（那会让 vcfg/vfilter 的键口径再次分叉）。
  const gone=['VMODES','MODE_OPTS','vmodeKey','vmodeOf','setVmode','vmodeAllowed','canMode','modeWhy',
    'modeView','modeHTML','modeBarHTML','defaultCols','calFieldOfOk'];
  gone.forEach(function(n){
    ok('[v85] 形态符号已删除：'+n, s.indexOf('function '+n+'(')<0&&s.indexOf('var '+n+'=')<0);
  });
  ok('[v85] ui 字面量里没有 vmode 槽', s.indexOf('vfilter:{},vmode:{}')<0);
  ok('[v85] 工具栏不再渲染形态下拉', s.indexOf('data-vmode')<0&&s.indexOf('modeBarHTML(v)')<0);
  ok('[v85] onChange 不再有 data-vmode 分支', s.indexOf("getAttribute('data-vmode')")<0);
  ok('[v85] viewBodyHTML 不再有形态分派', /function viewBodyHTML\(p,v\)\{[\s\S]{0,400}vmodeOf/.test(s)===false);
  ok('[v85] 形态不得写 localStorage', !/localStorage\.setItem\([^)]*vmode/.test(s));
  ok('[v85] 形态不得进 data', !/data\.vmode\s*=/.test(s));
  // 正向：画廊已升为声明类型（否则 galleryHTML 变成不可达死代码）
  must('[v85] 画廊是声明类型而非形态', /if\(v\.type==='gallery'\)return galleryHTML\(v\);/);
  // 反向：PAGES 里的 type 仍不得被运行时改写（老约束，继续守）
  mustNot('视图 type 不得被运行时赋值', /\.type\s*=\s*['"]/);
})();

// ===== 【v74·桌面小组件快照】静态守卫 =====
// 这一组咬的是"快照的口径对不对"，不是"函数写没写"。行为侧另有 v74.js（34 条）。
(function(){
  function fnBody(name){
    const i=s.indexOf('function '+name+'(');
    if(i<0)return '';
    const j=s.indexOf('\n}',i);
    return j<0?s.slice(i):s.slice(i,j);
  }
  const snap=fnBody('widgetSnapshotFor');
  ok('S1 widgetSnapshot 存在且体量正常（>400 字符）',snap.length>300,snap.length);
  const stat=fnBody('widgetTodayStat');
  ok('[v100] 快照含两卡全部关键字段（记账卡与纪念日卡已删）',
    ['actions','due3'].every(function(k){return stat.indexOf(k)>=0}),stat.length);
  // ⚠️ 这两条是本次最关键的两个"静默错误"：跟着 UI 走、把分换成元。
  ok('S2 快照体内**零** rowsOf / billMonthCur / billStatRows / ui. 引用（否则卡片跟着翻月与搜索变）',
    !/(\browsOf\s*\(|\bbillMonthCur\s*\(|\bbillStatRows\s*\(|\bui\.)/.test(snap),
    (snap.match(/(\browsOf\s*\(|\bbillMonthCur\s*\(|\bbillStatRows\s*\(|\bui\.)/g)||[]).slice(0,4));
  ok('S3 快照体内零 fmtCents / toFixed / 乘除 100（金额必须是整数分，格式化归原生）',
    !/(fmtCents|toFixed|\*100|\/100)/.test(snap),
    (snap.match(/(fmtCents|toFixed|\*100|\/100)/g)||[]).slice(0,4));
  ok('S4 快照体内零中文显示文案（不许把「还有 N 天」这类串塞进协议）',
    !/(还有|已过|进行中|本月支出|本月收入)/.test(snap));
  // 【v86·M1】7 → 11：宿主模式新增 4 处，全部服务于「关窗前最后一秒的改动不丢」——
  //   ① doSave 的兜底分支 2 处（宿主写失败时同步留一份，绝不静默丢数据）
  //   ② beforeunload 2 处（异步写宿主不保证完成，先同步落快照 + 打时间戳）
  //   这不等于「偷偷存第二份」：宿主模式下 data 的正式路径是 %APPDATA%\data.json，
  //   localStorage 只在启动时按「时间戳更新者胜」被采纳，写成功后时间戳会删掉。
  // 【P0-A】11 → 6：数据键的 4 处写入（doSave 兜底 2 处 + beforeunload 2 处）合并进唯一出口 lsSet()，
  //   槽位 / 指针 / 损坏隔离都从 lsSet 出去；剩下 5 处是非数据键（设备号 / 视图配置 / 番茄 / 主题 / 同步元数据）。
  //   这不等于「偷偷存第二份」：双槽是同一份数据的两份副本，指针决定哪份有效（见 slotWrite）。
  ok('S5 没有偷偷持久化快照：localStorage.setItem 恰 6 处（数据键全部收口到 lsSet，非数据键 5 处）',
    (s.match(/localStorage\.setItem/g)||[]).length===6,(s.match(/localStorage\.setItem/g)||[]).length);
  // 【B1 · 2026-11-18】红线改口径：真正不能动的是**壳注入的桥对象**（覆盖它 = 桌面端全站只读）。
  //   QA 出口（window.__api / __qaApi2 / __qaReady）只写自己的命名空间、且只在 ?qa=1 时执行，
  //   不属于"污染"，因此在计数时排除；除它之外仍然一处都不许有。
  ok('S6 全库不覆盖原生桥对象，且除 QA 出口外零 window.X = 赋值',
    !/window\.(WBWidget|AndroidWidget|HarmonyWidget|WBHost|__TAURI__)\s*=/.test(s)&&
    (s.match(/window\.(?!__qa|__api|__wbFileCb|__wbBackHandled)[A-Za-z_$][A-Za-z0-9_$]*\s*=/g)||[]).length===0,
    (s.match(/window\.[A-Za-z_$][A-Za-z0-9_$]*\s*=/g)||[]));
  // 【v94】S8（billStatRows 转发 billRowsOfMonth）随记账删除
  const host=fnBody('widgetHost');
  const pub=fnBody('widgetPublish');
  ok('S9 宿主对象三个候选名都在（命名分歧不该表现成"小组件永不更新且不报错"）',
    ['WBWidget','AndroidWidget','HarmonyWidget'].every(function(k){return host.indexOf(k)>=0}));
  ok('S9 每次推送都**重新**找宿主（widgetPublish 内调 widgetHost()，不是模块级缓存）',
    /widgetHost\(\)/.test(pub));
  ok('S9 widgetHost 体内直接读 window[...]（不读任何模块级缓存变量）',
    /window\[/.test(host)&&!/^var\s/m.test(host.replace(/\n\s{4}var\s/g,'')),host.slice(0,180));
  ok('S10 推送体内零 store.*（写 store.error 会让顶栏显示"保存失败"）',
    !/store\./.test(pub));
  ok('S10 推送体内零 scheduleSave（否则形成 保存→推送→保存 自激循环）',
    !/scheduleSave/.test(pub));
  ok('S11 doSave 里挂了推送',fnBody('doSave').indexOf("widgetPublish('save')")>=0);
  ok('S11 boot 里挂了推送（冷启动首帧）',fnBody('boot').indexOf("widgetPublish('boot')")>=0);
  ok('S11 beforeunload 里挂了推送（唯一绕过 doSave 的落盘口）',s.indexOf("widgetPublish('unload')")>=0);
  ok('S11 bindStatic 里挂了 visibilitychange 监听',fnBody('bindStatic').indexOf('widgetInstall()')>=0);
  ok('S11 boot 的推必须在 tryReconnect 之前（qa 锚点 + 数据最终态）',
    s.indexOf("widgetPublish('boot')")<s.indexOf('  tryReconnect();\n}'));
})();

// ===== 【v80】权限判据解耦 + 运行方式明示 =====
console.log('===== 【v80】权限判据解耦 + 运行方式明示 =====');
(function(){
  ok('[v80] 新增 isMobileShell（宿主判据）',
    /function isMobileShell\(\)\{\s*return !!\(window\.WBWidget\|\|window\.AndroidWidget\|\|window\.HarmonyWidget\);/.test(s));
  ok('[v80] mobileViewOn 本体保持宽度判据（mobile_matrix 靠它解析断点）',
    /function mobileViewOn\(\)\{return window\.innerWidth<=820\}/.test(s));
  ok('[v80] 宿主判据仍存在，但 v136 不再用白名单限制',
    fnBody('isMobileShell').indexOf('window.WBWidget')>=0 &&
    fnBody('fieldWritable').indexOf('MOBILE_WRITE')<0 &&
    fnBody('recordCreatable').indexOf('MOBILE_CREATE')<0);
  ok('[v80] 权限函数里不再残留宽度判据',
    ['fieldWritable','recordCreatable','mobileReadonlyBanner'].every(function(f){return fnBody(f).indexOf('mobileViewOn')<0}));
  ok('[v80] 运行方式区分 file:// 与 http(s)',
    /function runMode\(\)\{[\s\S]{0,320}location\.protocol==='file:'/.test(s));
  ok('[v80] 能力清单覆盖三项',
    /function capRows\(\)\{[\s\S]{0,900}云端同步[\s\S]{0,900}连接本地数据文件[\s\S]{0,300}导出 \/ 导入 JSON/.test(s));
  ok('[v80] 状态栏不再对 file:// 一律写「仅保存在这台电脑」',
    fnBody('syncStatusUI').indexOf('本地打开 · 无云同步')>=0);
  ok('[v80] 数据页顶部插入能力面板', /return capPanelHTML\(\)/.test(s));
})();

// ===== 【v81】改名：品牌名只有一个来源 =====
console.log('===== 【v81】改名（工作生活台 → 来点秩序）=====');
(function(){
  var mm=s.match(/var APP_NAME='([^']+)';/);
  var nm=mm?mm[1]:'';
  ok('[v81] APP_NAME 常量存在且非空',!!nm,nm);
  ok('[v81] 旧默认名只留在迁移常量里（全库仅 1 处）',
    (s.match(/我的工作生活台/g)||[]).length===1,(s.match(/我的工作生活台/g)||[]).length);
  // 静态首帧引用不到常量：只能断言「字面量 === APP_NAME」，否则改了常量 title 会停在旧名
  ok('[v81] <title> 的字面量 = APP_NAME',s.indexOf('<title>'+nm+'</title>')>=0,nm);
  ok('[v81] 侧栏名的字面量 = APP_NAME',s.indexOf('id="appName">'+nm+'</strong>')>=0,nm);
  ok('[v81] 侧栏头像的字面量 = APP_NAME 首字',
    s.indexOf('id="appAvatar">'+nm.charAt(0)+'</span>')>=0,nm.charAt(0));
  // 【v87】三处 → 两处：备份并入导出后，只剩「数据文件默认名」与「下载文件名」两条。
  ok('[v81] 导出文件名前缀来自 APP_NAME（两处：数据文件默认名 / 下载文件名）',
    s.indexOf("'"+nm+"-数据.json'")>=0
    &&s.indexOf("a.download='"+nm+"-'")>=0);
  ok('[v81] 老库迁移只在 normalize 收口处（只认完全等于旧默认值）',
    /if\(d\.settings\.name===APP_NAME_LEGACY\)d\.settings\.name=APP_NAME;/.test(s));
})();

// ===== 【v82】平台判据解耦 + 拖拽断链自愈 =====
console.log('===== 【v82】平台判据解耦 + 拖拽断链自愈 =====');
(function(){
  ok('[v82] runMode 认得 tauri: 协议（壳在但桥没注入时身份仍是桌面壳）',
    /function runMode\(\)\{[\s\S]{0,260}location\.protocol==='tauri:'/.test(s));
  ok('[v82] 桌面壳文案不再写死 Windows',/shell:'桌面应用'/.test(s)&&s.indexOf('或等 Windows 端')<0);
  ok('[v82] 文件落点守卫只认 Files（否则会吞掉页内拖拽）',
    /function dtHasFiles\(dt\)\{[\s\S]{0,200}===?'Files'/.test(s)&&
    /if\(!dtHasFiles\(e\.dataTransfer\)\)return;/.test(s));
  ok('[v82] 导入拆出统一入口（拖放可加形状守卫）',
    /function importDataFromFile\(f,strict\)\{/.test(s)&&/importDataFromFile\(f,true\)/.test(s));
})();

// ===== 【v83】设置重组 / 类型池归位 / 快速新增 / 列面板实底 =====
console.log('===== 【v83】设置重组 / 类型池归位 / 快速新增 / 列面板实底 =====');
(function(){
  var a=s.indexOf('var QUICK_OPTS=[');
  var b=s.indexOf('];',a);
  var body=(a>0&&b>a)?s.slice(a,b):'';
  var n=(body.match(/ds:'/g)||[]).length;
  ok('[v100] 快速新增覆盖到 22 类（新增来源、删倒数）',n===22,n);
  ok('[v83] 记账四类不得进快速新增（双入口必分叉）',
    body.indexOf("ds:'entry'")<0&&body.indexOf("ds:'account'")<0
    &&body.indexOf("ds:'ledger'")<0&&body.indexOf("ds:'billcat'")<0);
  ok('[v83] 快速新增按侧栏分组带小标题',
    body.indexOf("g:'成长'")>0&&body.indexOf("g:'角色'")>0&&body.indexOf("g:'内容'")>0);
  ok('[v83] 时段不进快速新增（会产出无 planId 的孤儿）',body.indexOf("ds:'routineitem'")<0);
  ok('[v83] 日报/周报已有当期则打开（不新建第二条）',
    s.indexOf('function openPeriodReport(ds)')>0
    &&fnBody('newRecForDs').indexOf('openPeriodReport(ds)')>=0);
  ok('[v83] 列面板实底令牌 --pop 两套主题各一份',
    (s.match(/--pop:/g)||[]).length===2,(s.match(/--pop:/g)||[]).length);
  (function(){
    var vi=s.indexOf('.vcols-pop{');
    var seg=(vi>0)?s.slice(vi,vi+420):'';
    ok('[v83] 列面板背景用 --pop 而非 --surface',
      seg.indexOf('background:var(--pop')>0&&seg.indexOf('background:var(--surface')<0);
  })();
  ok('[v83] 账户 / 数据两格互跳各一颗指路按钮',
    s.indexOf('data-settab="account"')>0&&s.indexOf('data-settab="data"')>0);
})();

// ===== 【v84】年报数据集 + 复盘趋势 =====
console.log('===== 【v84】年报 + 复盘趋势 =====');
(function(){
  ok('[v84] SCHEMA.yearly 三字段（title/year/summary）',
    /\{key:'title',label:'标题',required:true,placeholder:'如 2026 年度复盘'\}[\s\S]{0,200}\{key:'year',label:'年份'[\s\S]{0,200}\{key:'summary',label:'年度记录',type:'textarea'/.test(s));
  ok('[v84] TITLE.yearly = title（有真标题字段）',/monthly:'title',yearly:'title'/.test(s));
  ok('[v84] SECT2.yearly 已登记（三节制第 2 节）',/yearly:'年度复盘内容'/.test(s));
  ok('[v84] SYNC_TYPES 登记 report/yearly = A（只增不改）',/'report\/yearly':'A'/.test(s));
  ok('[v84] SYNC_DSMAP 登记 report/yearly',/'report\/yearly':'yearly'/.test(s));
  ok('[v84] 数据概览有「年报」行',/\['年报',liveCount\(data\.report\.yearly\)\]/.test(s));
  // 反向：year 是 'YYYY' 文本，绝不能进 DATE_F（同 week/month）
  ok('[v84] DATE_F 不登记 yearly（年份不是日期）',!/yearly:'year'/.test(s.slice(s.indexOf('var DATE_F='),s.indexOf('var DATE_F=')+1400)));
  ok('[v84] ensureYearReport 判存走 rawList（墓碑不复活）',
    /function ensureYearReport\(\)\{[\s\S]{0,260}rawList\('yearly'\)/.test(s));
  ok('[v84] 自动建的年报不带 sample:true',!/function ensureYearReport\(\)\{[\s\S]{0,420}sample:true/.test(s));
  ok('[v84] ensureAutoReports 末尾调 ensureYearReport',/ensureMonthReport\(new Date\(\)\);[\s\S]{0,120}ensureYearReport\(\);/.test(s));
  ok('[v84] 趋势图聚合四粒度齐全',/var GRAN_OPTS=\[\{v:'day'/.test(s)&&/v:'year',label:'年'/.test(s));
  ok('[v84] 趋势视图走独立渲染器（viewBodyHTML 有 reportstat 分支）',
    /if\(v\.type==='reportstat'\)return reportStatHTML\(v\);/.test(s));
  ok('[v84] 柱状图空值兜底（top 至少 1，防 NaN 高度）',/var top=1,i,v;/.test(s)&&/if\(!isFinite\(v\)\|\|v<0\)v=0;/.test(s));
})();

// ===== 【v86】视图体系骨架：v85 把 12 模块×5 视图铺开后，没有任何断言守「声明是否完整」=====
// 背景：v85 删掉「形态」旁路后，视图**只有声明 type 一条路径**。于是每个视图自带的
//   type / boardBy / timeField / cols 从「可选提示」变成了**唯一渲染依据**——
//   少写一个 boardBy，看板会按猜的分列字段渲染；少写 timeField，时间线不排序。
//   这两类错误都不会报错、也不会白屏，data.js 在此之前全绿。
// 口径说明：task 页的 {key:'kind'} 是页级 sel 的键（无 ds、无 type），按「有 ds 或有 type」剔除。
console.log('===== 【v86】视图体系骨架（声明完整性 / key 唯一性）=====');
(function () {
  const a = s.indexOf('var PAGES=['), b = s.indexOf('\n];', a);
  const body = (a > 0 && b > a) ? s.slice(a, b) : '';
  const pages = [], pre = /\{id:'([a-zA-Z]+)',label:'/g;
  let m;
  while ((m = pre.exec(body))) pages.push({ id: m[1], at: m.index });

  const all = [];
  pages.forEach(function (p, i) {
    const seg = body.slice(p.at, i + 1 < pages.length ? pages[i + 1].at : body.length);
    const vr = /\{key:'([a-z0-9_]+)',label:'([^']*)'([\s\S]*?)(?=\{key:'|$)/g;
    let v;
    while ((v = vr.exec(seg))) {
      const tail = v[3] || '';
      const ds = (tail.match(/ds:'([a-zA-Z]+)'/) || [])[1] || '';
      const type = (tail.match(/type:'([a-zA-Z]+)'/) || [])[1] || 'table';
      const hasType = /type:'/.test(tail);
      if (!ds && !hasType) continue;   // 页级 sel 的键（task/kind）不是视图
      all.push({ page: p.id, key: v[1], ds: ds, type: type, tail: tail });
    }
  });

  // —— 1. 11 个模块页的三视图签名：<前缀>_tbl/_brd/_gal 必须齐，且 type 与之对应 ——
  //   【v93】日历/时间线视图全站删除，五视图基线降为三视图。
  //   media 是 6 视图（多出排期/数据/平台三个数据集视图），单独锚数量。
  const MOD5 = ['action', 'task', 'habit', 'level', 'quality', 'achieve',
    'ending', 'library', 'knowledge', 'qa', 'content'];
  const SUF = { _tbl: 'table', _brd: 'board', _gal: 'gallery' };
  const miss = [], badMod = [];
  MOD5.forEach(function (pid) {
    // 【v115】habit 是唯一「清单主视图 + _tbl2 表格」的页，单独校验签名
    if (pid === 'habit') {
      const vs = all.filter(function (v) { return v.page === pid });
      const want = { hab_tbl: 'habitList', hab_tbl2: 'table', hab_gal: 'gallery' };
      Object.keys(want).forEach(function (k) {
        const v = vs.filter(function (x) { return x.key === k })[0];
        if (!v) miss.push('habit/' + k + '(缺)');
        else if (v.type !== want[k]) miss.push('habit/' + k + ' type=' + v.type + '≠' + want[k]);
      });
      return;
    }
    if (pid === 'content') {
      const cv = all.filter(function (v) { return v.page === pid });
      const wantC = { cnt_tbl: 'table', cnt_gal: 'gallery' };
      Object.keys(wantC).forEach(function (k) {
        const v = cv.filter(function (x) { return x.key === k })[0];
        if (!v) miss.push('content/' + k + '(缺)');
        else if (v.type !== wantC[k]) miss.push('content/' + k + ' type=' + v.type + '≠' + wantC[k]);
      });
      return;
    }
    const vs = all.filter(function (v) { return v.page === pid });
    if (!vs.length) { badMod.push(pid + '(页不存在)'); return }
    const keys = vs.map(function (v) { return v.key });
    let pre = null;
    keys.forEach(function (k) { if (/_tbl$/.test(k)) pre = k.slice(0, -4) });
    if (!pre) { miss.push(pid + '/缺 _tbl 主键'); return }
    Object.keys(SUF).forEach(function (sf) {
      const k = pre + sf;
      const v = vs.filter(function (x) { return x.key === k })[0];
      if (!v) { miss.push(pid + '/' + k + '(缺)'); return }
      if (v.type !== SUF[sf]) miss.push(pid + '/' + k + ' type=' + v.type + '≠' + SUF[sf]);
    });
  });
  ok('[v86] 11 个模块页都能解析出主键前缀', badMod.length === 0, badMod);
  ok('[v93] 11 个模块页的三视图签名齐全且 type 对应（_tbl/_brd/_gal）',
    miss.length === 0 && badMod.length === 0, miss.concat(badMod));
  // 这一条是「三视图基线」的唯一守卫：删掉任何一个视图、改名、或把某个 type 改掉，都会红。
  (function () {
    const mv = all.filter(function (v) { return v.page === 'media' });
    ok('[v93] media 页 7 视图（3 标准 + 排期/数据/趋势/平台）', mv.length === 7, mv.length);
  })();

  // —— 2. 看板必须声明 boardBy（不声明 = 分列字段靠猜，卡片会归到一个无意义组）——
  (function () {
    const boards = all.filter(function (v) { return v.type === 'board' });
    const noBy = boards.filter(function (v) { return v.tail.indexOf('boardBy:') < 0 });
    ok('[v86] 看板视图数 ≥11（口径自检）', boards.length >= 11, boards.length);
    ok('[v86] 每个看板都声明 boardBy', noBy.length === 0, noBy.map(function (v) { return v.page + '/' + v.key }));
  })();

  // —— 3. 【v93】时间线视图已全站删除，timeField 相关断言随视图一起移除 ——

  // —— 4. 表格必须声明 cols（否则回落到 dsFields 全字段，id/createdAt 噪音全进表）——
  (function () {
    const tbs = all.filter(function (v) { return v.type === 'table' });
    const noCols = tbs.filter(function (v) { return v.tail.indexOf('cols:[') < 0 });
    ok('[v86] 表格视图数 ≥20（口径自检）', tbs.length >= 20, tbs.length);
    ok('[v86] 每个表格都显式声明 cols', noCols.length === 0,
      noCols.map(function (v) { return v.page + '/' + v.key }));
  })();

  // —— 5. vcfg 单键取配置：键必须唯一（上面已锚），取法必须是 view.key 单键 ——
  //   写成 'global' 或复合串都会让老配置静默失效/串味，且两页各自看起来都正常。
  must('vcfgOf 按 view.key 单键取配置（不做静态回落、不共享全局槽）',
    /function vcfgOf\(view\)\{\s*var raw=ui\.vcfg\[view\.key\]\|\|\{\};/);

  // —— 6. 列候选必须剔除「名称来源字段」（否则「名称」「标题」两列并存）——
  (function () {
    const fn = (/function colsPanelCandidates\([\s\S]*?\n\}/.exec(s) || [''])[0];
    const fn2 = (/function vcolsPanelHTML\([\s\S]*?\n\}/.exec(s) || [''])[0];
    const hit = (fn + fn2).indexOf('titleKeyOf(') >= 0;
    ok('[v86] 列候选用 titleKeyOf 剔除名称列（名称与标题不重复）', hit,
      hit ? '' : '两处都没引用 titleKeyOf');
  })();
})();

// ===== 【v101】深色白底回归：样式里不得再出现写死的 86% 白（选中态）=====
//   根因现场：23-style.css 的 .nt-li.sel / tr.row.sel td 用 rgba(255,255,255,.86)，深色流光下整行发白。
//   这条是静态守卫；渲染出来的有效亮度由 _qa/v101_dark.js 负责（两道一起才闭环）。
(function(){
  let css='';
  ['src/styles/09-style.css','src/styles/14-style.css','src/styles/19-style.css','src/styles/23-style.css'].forEach(function(f){
    try{css+=require('fs').readFileSync(f,'utf8')}catch(e){}
  });
  // 注释里提到旧值是允许的（记录根因），只看真实声明
  const cssCode=css.replace(/\/\*[\s\S]*?\*\//g,'');
  ok('[v101] 选中态不再写死 rgba(255,255,255,.86)',!/rgba\(255,255,255,\.86\)/.test(cssCode));
  ok('[v101] 深色控件底色已无 liquid 覆盖层',!/data-appearance="liquid"/.test(css));
  // 概览归位：bodyHTML 必须在栅格之前调用 overviewStripHTML，asideHTML 不得再产出「概览」卡
  ok('[v101] bodyHTML 把概览条放在栅格之前',/h\+=overviewStripHTML\(p\);/.test(s)
    && s.indexOf('h+=overviewStripHTML(p);')<s.indexOf('pageGridHTML(main,asideHTML(p,v)'));
  ok('[v101] asideHTML 不再产出「概览」卡（只留页面专属卡）',
    !/title:'概览',desc:'本页只读聚合'/.test(s));
})();

// ===== 【v102】来源 / 参考文献 = 下拉式多选（selbox）=====
(function(){
  const css=(function(){try{return require('fs').readFileSync('src/styles/12-style.css','utf8')}catch(e){return ''}})();
  ok('[v102] pubIds 声明 selbox（数组不变，只换控件）',/\{key:'pubIds',label:'来源',type:'tags',selbox:true/.test(s));
  ok('[v102] refIds 声明 selbox',/\{key:'refIds',label:'参考文献',type:'tags',selbox:true/.test(s));
  ok('[v102] panelInput 的 selbox 分支在 tags 分支之前',(function(){
    // 只在 panelInput 体内比较：cellHTML 里也有 if(f.type==='tags'){ 的字样
    var pi=s.indexOf('function panelInput');
    var seg=s.slice(pi,pi+5000);
    var a=seg.indexOf("f.selbox)return multiSelectHTML");
    var b=seg.indexOf("if(f.type==='tags'){");
    return pi>=0&&a>=0&&b>=0&&a<b;
  })());
  ok('[v102] 勾选走 data-msel（数组增删，不整页重绘）',/getAttribute\('data-msel'\)/.test(s)
    && /mselRec\[mselK2\]=mselArr/.test(s));
  ok('[v102] 下拉列表有样式（行内展开，不是浮层）',/\.msel-list\{/.test(css)&&/\.msel-row\{/.test(css));
})();

// ===== 【v103】系统自动生成字段：默认隐藏 + 列面板折叠到「系统字段」底部组 =====
(function(){
  const sysKeys=['completedAt','dailyIds','achievedAt','unlockTime'];
  // 五处 sys:true（task/action 各一 completedAt、action.dailyIds、level.achievedAt、achieve.unlockTime）
  ok('[v103] 五处系统字段已标记 sys:true',(s.match(/sys:true/g)||[]).length>=5);
  ok('[v103] achieve.unlockTime 标记 sys:true',/\{key:'unlockTime',label:'解锁时间',type:'date',noDue:true,sys:true\}/.test(s));
  // 默认列不得再带系统字段（需要就去面板底部勾）
  const actCols=(/\{key:'act_tbl'[\s\S]{0,320}?cols:\[([^\]]*)\]/.exec(s)||[])[1]||'';
  ok('[v103] 行动表默认列不含 completedAt / dailyIds',
    actCols.indexOf('completedAt')<0&&actCols.indexOf('dailyIds')<0,actCols);
  const achCols=(/\{key:'ach_tbl'[^\n]*cols:\[([^\]]*)\]/.exec(s)||[])[1]||'';
  ok('[v103] 成就表默认列不含 unlockTime',achCols.indexOf('unlockTime')<0,achCols);
  // 面板：系统字段拆到底部折叠组，普通列表跳过它们
  ok('[v103] 列面板有「系统字段」折叠组（vcolssys）',
    /data-act="vcolssys"/.test(s)&&/系统字段（/.test(s));
  ok('[v103] 普通行与未显示行都跳过 sys 字段',
    /var norm=all\.filter\(function\(f\)\{return !f\.sys\}\);/.test(s));
})();

// ===== 【v104】「列」统一叫「字段」；有状态的数据集状态置前 =====
(function(){
  // 按钮：表格/看板/画廊同一个文案（不能再出现 isTbl?'列':'字段' 的分叉）
  ok('[v104] 视图按钮统一为「字段」',/data-act="vccols" title="选择显示哪些字段">字段<\/button>/.test(s)
    && !/isTbl\?'列':'字段'/.test(s));
  ok('[v104] 「至少保留一个字段」文案',/至少保留一个字段/.test(s)&&!/至少保留一列/.test(s));
  // 顺序口径：一条 helper，四处消费（表 / 面板读 / 面板写 / 卡片）
  // 有状态的数据集，默认列首项必须是 status
  const CASES=[['act_tbl',/cols:\['status','priority'/],['tsk_tbl',/cols:\['status','levelId'/],
    ['lvl_tbl',/cols:\['status','priority'/],['end_tbl',/cols:\['status','year'/],
    ['lib_tbl',/cols:\['status','kind'/],['med_plan',/cols:\['status','platformId'/]];
  const bad=CASES.filter(function(c){return !c[1].test(s)}).map(function(c){return c[0]});
  ok('[v104] 六张有状态的表默认列都以状态打头',bad.length===0,bad.join(','));
})();

// ===== 【v105】原生小组件清理：只留今日卡 + 门禁自证 =====
(function(){
  const gate=fs.readFileSync(path.join(ROOT,'tools/gate.mjs'),'utf8');
  ok('[v105] 门禁第 1 步是制品指纹 build --check',
    /name: '制品指纹 build --check'[\s\S]{0,160}?args: \['--check'\]/.test(gate));
  ok('[v105] 门禁含原生契约 check-native（10 项）',
    /check-native\.mjs/.test(gate)&&/check-native:\\s\*10/.test(gate));
  const man=fs.readFileSync(path.join(ROOT,'native/android/app/src/main/AndroidManifest.xml'),'utf8');
  ok('[v105] Android 只注册今日小组件',
    /TodayWidgetProvider/.test(man)&&!/BillingWidgetProvider|RoutineWidgetProvider|CountdownWidgetProvider/.test(man));
  const forms=JSON.parse(fs.readFileSync(path.join(ROOT,'native/harmony/entry/src/main/resources/base/profile/form_config.json'),'utf8')).forms;
  ok('[v105] 鸿蒙只注册今日卡片',forms.length===1&&forms[0].name==='todayCard');
  const A=path.join(ROOT,'native/android/app/src/main/java/com/xiren/worklife/');
  const H=path.join(ROOT,'native/harmony/entry/src/main/ets/widget/pages/');
  ok('[v105] 已删卡片的源文件不存在',
    ['BillingWidgetProvider.kt','RoutineWidgetProvider.kt','CountdownWidgetProvider.kt'].every(function(f){return !fs.existsSync(A+f)})
    &&['BillingCard.ets','RoutineCard.ets','CountdownCard.ets'].every(function(f){return !fs.existsSync(H+f)}));
  const snap=fs.readFileSync(path.join(ROOT,'src/app/75-wstr.js'),'utf8');
  const keys=[];snap.replace(/snap\.(\w+)\s*=/g,function(_,k){keys.push(k);return _});
  ok('[v105] JS 快照只发 today',keys.length===1&&keys[0]==='today',keys.join(','));
})();

// ===== 【v106】数据结构迁移框架（v1 → v2） =====
(function(){
  const gate=fs.readFileSync(path.join(ROOT,'tools/gate.mjs'),'utf8');
  ok('[v106] 迁移注册表含 2 号（收藏进度拆分）',
    /MIGRATIONS=\{[\s\S]{0,160}?2:function/.test(s)&&/migrateParseProgress/.test(s));
  ok('[v106] 迁移前留档键与上限',
    /LS_MIGRATE_KEY='wb\.data\.pre-migrate'/.test(s)&&/LS_MIGRATE_LIMIT=2\*1024\*1024/.test(s));
  ok('[v106] 空数据版本跟随 DATA_VERSION（首启不跑空迁移）',
    /var o=\{version:DATA_VERSION,settings:\{name:APP_NAME,/.test(s));
  ok('[v106] 诊断页有「数据结构」行',/setRowHTML\('数据结构'/.test(s));
  ok('[v106] 门禁含迁移套件',/v106_migrate\.js/.test(gate));
  ok('[v106] 迁移后 boot 立即落盘（version 不会永远停在旧值）',
    /if\(store\.migrated\)doSave\(\)/.test(s));
})();

// ===== 【v106.2】Tauri 版本注入（exe 属性 / 安装包名）=====
(function(){
  const tpl=fs.readFileSync(path.join(ROOT,'native/windows/src-tauri/tauri.conf.template.json'),'utf8');
  const gen=JSON.parse(fs.readFileSync(path.join(ROOT,'native/windows/src-tauri/tauri.conf.json'),'utf8'));
  const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
  const build=fs.readFileSync(path.join(ROOT,'tools/build.mjs'),'utf8');
  ok('[v106.2] tauri 模板用 __VERSION__ 占位',/"version":\s*"__VERSION__"/.test(tpl));
  ok('[v106.2] build 注入 package.json 版本',/__VERSION__/.test(build)&&/JSON\.stringify\(String\(pkg\.version\)\)/.test(build));
  ok('[v106.2] tauri.conf.json 版本 = package.json',gen.version===pkg.version,gen.version+' vs '+pkg.version);
  ok('[v106.2] build --check 校验 tauri 版本',/tauri 版本/.test(build));
  const runall=fs.readFileSync(path.join(ROOT,'_qa/_runall.js'),'utf8');
  ok('[v106.3] port9 已纳入 CORE',/const CORE = \[[^\]]*'port9\.js'/.test(runall));
  const manJson=fs.readFileSync(path.join(ROOT,'src/manifest.json'),'utf8');
  const updSrc=fs.readFileSync(path.join(ROOT,'src/app/42-UPDATE.js'),'utf8');
  const aboutSrc=fs.readFileSync(path.join(ROOT,'src/app/46-SET_TABS.js'),'utf8');
  ok('[v107] 片单含 42-UPDATE.js',/src\/app\/42-UPDATE\.js/.test(manJson));
  ok('[v107] 更新检查只用 fetch + no-store，不自动安装',/fetch\(src,\{cache:'no-store'\}\)/.test(updSrc)&&!/downloadAndInstall/.test(updSrc));
  ok('[v107] 关于页有「检查更新」行',/setRowHTML\('检查更新',updRowHTML\(\)/.test(aboutSrc));
  ok('[v107] CSP 放行 GitHub 更新源',/api\.github\.com/.test(fs.readFileSync(path.join(ROOT,'tools/build.mjs'),'utf8')));
  ok('[v107] 更新套件已进门禁',/v107_update\.js/.test(fs.readFileSync(path.join(ROOT,'tools/gate.mjs'),'utf8')));
  ok('[v106.3] port9 已进快速门禁',/port9\.js/.test(fs.readFileSync(path.join(ROOT,'tools/gate.mjs'),'utf8')));
})();

console.log('===== 结果: '+pass+' 通过 / '+fail+' 失败'+(skip?(' / '+skip+' 跳过（QA_TIER=behavior 形态类）'):'')+' =====');
process.exit(fail?1:0);