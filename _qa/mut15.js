// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut15.js —— 【2026-10-16】第九批·第二回（打卡拆分/自动关联日报/看板VCFG）的**变异自证**
// （静态·进程内，跑 data.js 断言集）
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 autoLinkDaily 判存改 rawList（墓碑也会被挂回来）',
   from:"  liveList('daily').forEach(function(d){if(!id&&d&&d.date===t)id=d.id});",
   to:"  rawList('daily').forEach(function(d){if(!id&&d&&d.date===t)id=d.id});"},
  {n:'M2 actionCompleteLink 丢掉日报写入（只写日期）',
   from:"  var did=autoLinkDaily();\n  if(did)r.dailyIds=did;   // 今日日报被删过（墓碑）→ did 为空 → 不动既有值（尊重删除）",
   to:"  autoLinkDaily();"},
  {n:'M3 setDone 取消只清日期不清日报（成对回退破功）',
   from:"      else{r.completedAt='';r.dailyIds='';}",
   to:"      else{r.completedAt='';}"},
  {n:'M4 boardHTML 恒定忽略 VCFG 分组（回退固定 boardBy）',
   from:"  var useCfg=!!(vc&&vc.groupBy),by=useCfg?vc.groupBy:(view.boardBy||boardFieldOf(view));",
   to:"  var useCfg=false,by:(view.boardBy||boardFieldOf(view));"},
  {n:'M5 boardHTML「未选择」列被删（空值记录消失）',
   from:"    if(hasEmpty)colDefs.push({value:'__none__',label:'未选择'});\n",
   to:""},
  {n:'M6 pageForDs 丢掉聚合视图过滤（habitlog 落错页）',
   from:"    p.views.forEach(function(v){if(!found&&v.ds===ds&&v.type!=='calendar'&&v.type!=='orphanSet')found={page:p.id,tab:v.key}});",
   to:"    p.views.forEach(function(v){if(!found&&v.ds===ds)found={page:p.id,tab:v.key}});"},
  {n:'M7 viewForDs 丢掉聚合视图过滤',
   from:"  PAGES.forEach(function(p){p.views.forEach(function(x){if(!v&&x.ds===ds&&x.type!=='calendar'&&x.type!=='orphanSet')v=x})});",
   to:"  PAGES.forEach(function(p){p.views.forEach(function(x){if(!v&&x.ds===ds)v=x})});"},
  // 【v86 退役】M8：独立打卡页 v77 已并入 action，「拆页结构」不再存在；页面合并由 PAGE_ALIAS 静态锚守

  // {n:'M8 checkin 页被改名（拆页结构破）',
  //  from:"{id:'checkin',label:'打卡',icon:'check'",
  //  to:"{id:'checkin9',label:'打卡',icon:'check'"},

  // 【v86 退役】M9：sideBadge 的 checkin 分支随页面删除一并删除，无变异对象

  // {n:'M9 sideBadge 的 checkin 徽标行被删',
  //  from:"  // 【第九批·第二回·2026-10-16】「打卡」页徽标 = 今日待打卡习惯数（未打卡数），与视图顶部勾选区同口径\n  if(id==='checkin')return data.habit.defs.filter(function(hb){return !hasLogToday(hb.id)}).length||'';\n",
  //  to:""},

  // 【v86 退役】M10：overviewMetrics 的 checkin 分支已迁入 action，指标改名，变异无意义

  // {n:'M10 overviewMetrics 的 checkin 分支被改名（指标消失）',
  //  from:"  }else if(pid==='checkin'){                            // 今日待打卡 · 打卡累计 · 习惯（自 action 分支迁入）",
  //  to:"  }else if(pid==='checkinzz'){                          // 今日待打卡 · 打卡累计 · 习惯（自 action 分支迁入）"},

  {n:'M11 action 页 label 回退旧名（拆页回退）',
   from:"{id:'action',label:'行动',icon:'clock',group:'成长',eyebrow:'任务下的一步'",
   to:"{id:'action',label:'行动&打卡',icon:'clock',group:'成长',eyebrow:'任务下的一步'"}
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
  if(real.indexOf(m.from)<0){bad++;console.log('  [!!] 变异源串找不到（主文件已变，无法变异）');return}
  const mutated=real.replace(m.from,function(){return m.to});
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！')}
  else{r.fails.forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())})}
  console.log('');
});
console.log(bad?('===== 变异自证: '+bad+' 处未咬合（需加固断言）====='):('===== 变异自证: '+mutations.length+'/'+mutations.length+' 变异均被断言捕获 ✅ ====='));
process.exit(bad?1:0);
