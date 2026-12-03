// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut20.js —— 【2026-10-19】第十三批（素质 v2 / 每日行动力）静态断言的**变异自证**（进程内）
// 手法同 mut11：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  // ---- 常量漂移 ----
  {n:'M1 任务权重 10→20（口径漂移）',
   from:"var QUAL_WEIGHT={task:10,level:100};",
   to:"var QUAL_WEIGHT={task:20,level:100};"},
  {n:'M2 关卡权重 100→10（口径漂移）',
   from:"var QUAL_WEIGHT={task:10,level:100};",
   to:"var QUAL_WEIGHT={task:10,level:10};"},
  {n:'M3 档差 1000→999（六档边界全漂）',
   from:"var QUAL_TIER_STEP=1000;",
   to:"var QUAL_TIER_STEP=999;"},
  {n:'M4 每日上限 8→9（第 9 个不再超限）',
   from:"var POMO_CAP=8;",
   to:"var POMO_CAP=9;"},
  {n:'M5 六档退成五档（S+ 消失）',
   from:"var QUAL_TIERS=['D','C','B','A','S','S+'];",
   to:"var QUAL_TIERS=['D','C','B','A','S'];"},
  // ---- 门槛判定漂移 ----
  {n:'M6 dayOverCap 用 >=（第 8 个就被误判超限）',
   from:"function dayOverCap(date){return pomoCountOn(date)>POMO_CAP}",
   to:"function dayOverCap(date){return pomoCountOn(date)>=POMO_CAP}"},
  {n:'M7 creditOnDate 恒 true（门槛形同虚设）',
   from:"function creditOnDate(date){return !date||!dayOverCap(date)}",
   to:"function creditOnDate(date){return true}"},
  // 【第十五批·墓碑】from 串已跟上源码的 !isGone 前缀（变异体仍删 credit 门，语义不变）
  {n:'M8 qualRaw 继承路径删掉 credit 门（超限日照计分）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   to:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))sum+=QUAL_WEIGHT.task;"},
  {n:'M9 qualRaw 关卡路径删掉 credit 门',
   from:"if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))sum+=QUAL_WEIGHT.level;",
   to:"if(!isGone(l)&&l.status==='done')sum+=QUAL_WEIGHT.level;"},
  {n:'M10 pomoCountOn 把墓碑也算进当日番茄',
   from:"if(p&&!isGone(p)&&p.date===date)n++",
   to:"if(p&&p.date===date)n++"},
  // ---- 计分口径漂移 ----
  {n:'M11 qualValue 复活底分（纯派生被破坏）',
   from:"function qualValue(q){return qualRaw(q?q.id:'')}",
   to:"function qualValue(q){return Number((q&&q.base)||0)+qualRaw(q?q.id:'')}"},
  {n:'M12 qualRaw 复活「习惯打卡计分」',
   from:"  data.dev.tasks.forEach(function(t){\n    if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId",
   to:"  data.habit.logs.forEach(function(){sum+=10});\n  data.dev.tasks.forEach(function(t){\n    if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId"},
  {n:'M13 qualTierIndex 去掉封顶（S+ 之后继续进位）',
   from:"return i>5?5:i}",
   to:"return i}"},
  {n:'M14 qualTierProgress 的 S+ 分支 top 改 false（满级判定失真）',
   from:"if(i>=5)return {idx:5,rank:'S+',cur:null,need:0,pct:100,top:true};",
   to:"if(i>=5)return {idx:5,rank:'S+',cur:null,need:0,pct:100,top:false};"},
  // ---- 完成日期写入漂移 ----
  {n:'M15 taskCompleteLink 不写完成日期',
   from:"  if(!r.completedAt)r.completedAt=todayStr();",
   to:"  if(false)r.completedAt=todayStr();"},
  {n:'M16 levelCompleteLink 不写达成日期',
   from:"  if(!r.achievedAt)r.achievedAt=todayStr();",
   to:"  if(false)r.achievedAt=todayStr();"},
  // ---- 结构性复活（反向断言）----
  {n:'M17 仪表盘「角色状态」视图复活',
   from:"  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   to:"  {key:'state',label:'角色状态',type:'state'},\n  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},"},
  {n:'M18 quality SCHEMA 复活「底分」字段',
   from:"  {key:'cur',label:'当前档位',calc:function(r){var v=qualValue(r);return qualRank(v)+' · '+v}},",
   to:"  {key:'base',label:'底分',type:'number'},\n  {key:'cur',label:'当前档位',calc:function(r){var v=qualValue(r);return qualRank(v)+' · '+v}},"},
  {n:'M19 「奖励值」派生列复活（XP 展示口径回流）',
   from:"    extra:[{label:'档位',get:function(r){return qualTierProgress(qualValue(r)).rank}},",
   to:"    extra:[{label:'奖励值',get:function(r){return 0}},{label:'档位',get:function(r){return qualTierProgress(qualValue(r)).rank}},"},
  {n:'M20 结局属性门槛文案退回写死数字',
   from:"label:'属性门槛（任务'+QUAL_WEIGHT.task+' / 关卡'+QUAL_WEIGHT.level+'）'",
   to:"label:'属性门槛（任务10 / 关卡100）'"}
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
