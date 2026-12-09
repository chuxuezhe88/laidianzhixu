// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut11.js —— 第八批（2026-10-15）新增断言的**变异自证**（静态·进程内）
// 手法：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 仪表盘「今天要处理」视图复活',
   from:"  {key:'acttoday',label:'今日行动',type:'actToday',ds:'action',filter:function(r){return actTodayFilter(r)},",
   to:"  {key:'due',label:'今天要处理',type:'today'},\n  {key:'acttoday',label:'今日行动',type:'actToday',ds:'action',filter:function(r){return actTodayFilter(r)},"},
  // 【2026-10-21·仪表盘 5 视图】home 末视图改为 weekhabit → 复活锚点同步到该行收尾。
  {n:'M2 仪表盘「快速备忘」视图复活',
   from:"  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   to:"  {key:'memo',label:'快速备忘',type:'memo'},\n  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},"},
  {n:'M3 仪表盘「摘要卡」视图复活',
   from:"  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   to:"  {key:'sum',label:'摘要卡',type:'summary'},\n  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},"},
  {n:'M4 今日到期任务放宽为「含已完成」（口径失真）',
   from:"filter:function(r){var td=todayStr();return !!r.due&&r.due<=td&&!isDone('task',r)}",
   to:"filter:function(r){var td=todayStr();return !!r.due&&r.due<=td}"},
  {n:'M7 今日到期任务日期不再标红',
   // 【v95】默认四件套被包进 else 分支（配了字段才走配置），锚点随新的行内结构
   from:"        +'<span class=\"meta\" style=\"color:var(--red)\">'+esc(r.due)+' · '+esc(cd(r.due))+'</span>'",
   to:"        +'<span class=\"meta\">'+esc(r.due)+' · '+esc(cd(r.due))+'</span>'"},
  {n:'M8 actTodayFilter 漏掉暂停（暂停项重新进今日）',
   from:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;",
   to:"function actTodayFilter(r){\n  if(isClosed(r))return false;"},
  {n:'M9 actTodayFilter 重新排除父任务已完成',
   from:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;\n  return true;\n}",
   to:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;\n  var tk=findById(data.dev.tasks,r.taskId);\n  if(tk&&tk.status==='已完成')return false;\n  return true;\n}"},
  {n:'M10 打卡视图关掉 checkin 勾选区',
   from:"  if(view.checkin)h+=checkinTodoHTML();",
   to:""},
  {n:'M11 onChange 的 checkin 拦截被删（勾选不再打卡）',
   from:"    if(chk==='checkin'){checkinHabit(el.getAttribute('data-id'));return}\n",
   to:""},
  {n:'M12 校准区退回单视图（orphan 复活）',
   from:"  {key:'olv',label:'关卡',type:'orphanSet',ds:'level'},",
   to:"  {key:'orphan',label:'未关联项',type:'orphan'},"},
  {n:'M13 校准区少一个数据集视图（只剩四视图）',
   from:"  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},",
   to:""},
  {n:'M14 orphanCount 退回自带清单（双口径）',
   from:"function orphanCount(){\n  var n=0;\n  orphanAll().forEach(function(g){n+=g[1].length});\n  return n;\n}",
   to:"function orphanCount(){\n  return data.level.items.filter(function(l){return !l.endingId}).length;\n}"},
  // 【第八批·第四回】锚点改 v45 后的「侧区先放概览」头部（原锚点 `if(p.id==='media')return...` 已被改写）
  {n:'M15 侧区「需要关注」卡复活（home 页不该有侧卡）',
   from:"function asideHTML(p,v){",
   to:"function asideHTML(p,v){\n  if(p.id==='home')return secCard({title:'需要关注',desc:'到期与临近事项',body:''});"},
  {n:'M17 身体数据 SCHEMA 复活',
   from:"// 【第八批·2026-10-15】SCHEMA.fitbody（身体数据）随子模块一并删除。",
   to:"fitbody:{label:'身体数据',list:function(){return []},fields:function(){return[]}},"},
  {n:'M18 身体数据 STRUCT 组复活',
   from:"    // 【第八批·2026-10-15】fitness 组（身体数据 body）已整体删除",
   to:"    fitness:['body'],"},
  // 【素质 v2·2026-10-19】身体数据视图复活的锚点：quality/attrs 的 newDef 已改为无 base/max。
  {n:'M19 身体数据视图复活',
   // 【v86】quality 页已扩到 5 视图，原「页面结尾」锚点消失 → 改成插在 qua_brd 之前
   from:"  {key:'qua_brd',label:'看板',type:'board',ds:'quality',boardBy:'kind'},",
   to:"  {key:'body',label:'身体数据',type:'table',ds:'fitbody',cols:['weight']},\n  {key:'qua_brd',label:'看板',type:'board',ds:'quality',boardBy:'kind'},"},
  {n:'M20 结局看板视图被删',
   from:"  {key:'end_brd',label:'看板',type:'board',ds:'ending',boardBy:'status',",
   to:"  {key:'end_brdx',label:'看板',type:'table',ds:'ending',cols:['year'],"},
  {n:'M21 cardMeta 的 ending 分支被删',
   from:"  }else if(ds==='ending'){\n    // 【第八批·2026-10-15】结局看板卡片元信息：目标年 / 总进度 / 属性门槛达成数\n    if(r.year)h+='<span class=\"pill blue\">'+esc(String(r.year))+'</span>';\n    var ep=endingProgress(r);\n    h+='<span class=\"pill'+(ep.total?' blue':'')+'\">'+(ep.total?(ep.pct+'%'):'未关联关卡')+'</span>';\n    if(ep.reqs)h+='<span class=\"pill purple\">门槛 '+ep.reqHit+' / '+ep.reqs+'</span>';\n  }",
   to:"  }"},
  {n:'M22 memo 数据集复活（STRUCT.lists 加回 memo）',
   from:"  lists:[],",
   to:"  lists:['memo'],"},
  {n:'M23 数据概览「快速备忘」计数行复活',
   from:"  var ov=[['关卡',liveCount(data.level.items)],",
   to:"  var ov=[['快速备忘',data.memo.length],['关卡',liveCount(data.level.items)],"},
  {n:'M24 种子重新播种 memo',
   from:"  var s=emptyData();\n  s.media.platforms=",
   to:"  var s=emptyData();\n  s.memo=[{id:uid(),text:'记得买牛奶',done:false}];\n  s.media.platforms="},
  {n:'M25 MOBILE_CREATE 加回 memo（永不命中的死键）',
   // 【v94】记账删除后 MOBILE_CREATE 收尾回到 qa:1}，锚点同步
   from:"var MOBILE_CREATE={action:1,habitlog:1,note:1,qa:1};",
   to:"var MOBILE_CREATE={memo:1,action:1,habitlog:1,note:1,qa:1};"},
  // 【v93 退役】M26 打卡日历视图已随「删全部日历/时间线视图」删除，变异对象不存在
  {n:'M27 侧区「今日待打卡」卡复活（action 页不该有侧卡）',
   from:"function asideHTML(p,v){",
   to:"function asideHTML(p,v){\n  if(p.id==='action')return secCard({title:'今日待打卡',desc:'今天还没打卡的习惯',body:miniList(data.habit.defs.filter(function(hb){return !hasLogToday(hb.id)}),'habit','今天该打的卡都打完啦')});"},
  // 【v93 退役】M28 月历高亮随日历渲染器一起删除
  {n:'M29 仪表盘「各模块摘要」卡复活',
   from:"  var out=h+pageGridHTML(main,asideHTML(p,v),p.id==='review'?'wide':'');",
   to:"  if(p.id==='home')h+=secCard({title:'各模块摘要',desc:'共 '+PAGES.length+' 个页面的入口与当前状态',body:''});\n  var out=h+pageGridHTML(main,asideHTML(p,v),p.id==='review'?'wide':'');"},
  {n:'M30 校准区 over 视图复活',
   from:"  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},",
   to:"  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},\n  {key:'over',label:'全链总览',type:'review'},"},
  {n:'M32 校准区不再走加宽侧区',
   from:"p.id==='review'?'wide':''",
   to:"''"},
  // 【v93 退役】M33 任务日历视图与 M34 关卡日历视图都已删除
  {n:'M36 素质表格视图被删',
   from:"{key:'qua_tbl',label:'列表',type:'table',ds:'quality',cols:['source'],",
   to:"{key:'qua_tblx',label:'列表',type:'quality',ds:'quality',"},
  // 【v93 退役】M37 日历取数断言随 calendarHTML 删除
  // 【第八批·第四回·续】结构回归：toolbarHTML 恢复漏闭 → 正文被吞进 nt-tool（视觉错乱布局回归）
  {n:'M38 toolbarHTML 漏闭 nt-tool（回退为裸 return h;，吞正文的结构 bug 回归）',
   from:"  return h+'</div>';\n}\n// —— 闸门：凡有数据源（view.ds）的视图都开放分组/排序配置 ——",
   to:"  return h;\n}\n// —— 闸门：凡有数据源（view.ds）的视图都开放分组/排序配置 ——"},
  // 【第八批·第五回】三需求回归变异
  {n:'M39 vcfgAllowed 退回关键词白名单（全站开放收窄）',
   from:"function vcfgAllowed(view){return !!view.ds&&view.type!=='reportstat'}",
   to:"function vcfgAllowed(view){return view.key==='qua_tbl'}"},
  {n:'M40 select 空选项补位被删（未选择假显示第一项）',
   from:"  var emptyOpt=hasEmptyOpt?'':'<option value=\"\"'+emptyOptSel+'></option>';\n",
   to:"  var emptyOpt='';\n"},
  {n:'M41 focus 页 id 被改（专注模块消失）',
   // 【v85】页面 label 已由「番茄钟」改为「专注」
   from:"{id:'focus',label:'专注',icon:'timer',group:'成长'",
   to:"{id:'focusx',label:'专注',icon:'timer',group:'成长'"},
  {n:'M42 rowsOf 丢掉 vcfg 排序分支（全站排序失效）',
   from:"  var vc=vcfgAllowed(view)?vcfgOf(view):null;\n  if(vc&&vc.sortBy)rows.sort(cmpBy(view.ds,vc.sortBy,vc.sortDir));\n  else if(view.sortFn)rows.sort(view.sortFn);",
   to:"  var vc=vcfgAllowed(view)?vcfgOf(view):null;\n  if(view.sortFn)rows.sort(view.sortFn);"}

];

function runData(mutated){
  const logs=[];
  const origLog=console.log,origExit=process.exit,origReadSync=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){
    if(String(p)===APP)return mutated;
    return origReadSync.apply(fs,arguments);
  };
  try{
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  }catch(e){
    if(!e||!e.__exit)code='THROW:'+(e&&e.message);
  }finally{
    fs.readFileSync=origReadSync;
    console.log=origLog;
    process.exit=origExit;
  }
  const failLine=(logs.filter(function(l){return l.indexOf('结果:')>=0}).pop())||'(无汇总行)';
  const fails=logs.filter(function(l){return l.indexOf('[FAIL]')>=0});
  return {code:code,failLine:failLine,fails:fails.slice(0,5)};
}

let bad=0;
console.log('===== 基线（未变异）应全绿 =====');
(function(){
  const r=runData(real);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
})();
console.log('');
mutations.forEach(function(m){
  console.log('===== '+m.n+' =====');
  if(real.indexOf(m.from)<0){bad++;console.log('  [!!] 变异源串找不到：'+m.n);return}
  const mutated=real.replace(m.from,function(){return m.to});
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！')}
  else{r.fails.forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())})}
  console.log('');
});
console.log(bad?('===== 变异自证: '+bad+' 处未咬合（需加固断言）====='):('===== 变异自证: '+mutations.length+'/'+mutations.length+' 变异均被断言捕获 ✅ ====='));
process.exit(bad?1:0);
