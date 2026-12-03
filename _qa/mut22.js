// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut22.js —— 【2026-10-21】第十五批（派生数值过滤墓碑）静态断言的**变异自证**（进程内）
// 手法同 mut20/mut21：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  // ---- qualRaw：四个过滤点逐个拆 ----
  {n:'M1 qualRaw 关卡循环删掉墓碑闸门（墓碑关卡仍遍历其任务/自身通关）',
   from:"childrenOf('level','qualityId',qualityId).forEach(function(l){\n    if(isGone(l))return;",
   to:"childrenOf('level','qualityId',qualityId).forEach(function(l){"},
  {n:'M2 qualRaw 继承任务删掉墓碑守卫（已删任务仍计 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   to:"if(t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;"},
  {n:'M3 qualRaw 关卡通关删掉墓碑守卫（已删关卡仍计 100）',
   from:"if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))sum+=QUAL_WEIGHT.level;",
   to:"if(l.status==='done'&&creditOnDate(l.achievedAt))sum+=QUAL_WEIGHT.level;"},
  {n:'M4 qualRaw 直挂任务删掉墓碑守卫（已删直挂任务仍计 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   to:"if(t.status==='已完成'&&qualTagOf(t)===qualityId&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;"},
  // ---- qualLevelCount：过滤器整体删掉（退回旧 .length）----
  {n:'M5 qualLevelCount 删掉 filter（墓碑关卡仍计入「关联关卡」）',
   from:"childrenOf('level','qualityId',qualityId).filter(function(l){return !isGone(l)}).length",
   to:"childrenOf('level','qualityId',qualityId).length"},
  // ---- qualOldComposition：六个过滤点逐个拆 ----
  {n:'M6 旧构成·关卡循环删掉墓碑闸门',
   from:"childrenOf('level','qualityId',qid).forEach(function(l){\n    if(isGone(l))return;",
   to:"childrenOf('level','qualityId',qid).forEach(function(l){"},
  {n:'M7 旧构成·继承任务删掉墓碑守卫（已删任务仍计 20）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))task+=20",
   to:"if(t.status==='已完成'&&!qualTagOf(t))task+=20"},
  {n:'M8 旧构成·习惯循环删掉墓碑闸门（已删习惯仍计打卡分）',
   from:"childrenOf('habit','levelId',l.id).forEach(function(hb){\n      if(isGone(hb))return;",
   to:"childrenOf('habit','levelId',l.id).forEach(function(hb){"},
  {n:'M9 旧构成·打卡计数删掉墓碑过滤（已删打卡仍计 15）',
   from:"childrenOf('habitlog','habitId',hb.id).filter(function(x){return !isGone(x)}).length*15",
   to:"childrenOf('habitlog','habitId',hb.id).length*15"},
  {n:'M10 旧构成·关卡通关删掉墓碑守卫（已删关卡仍计 100）',
   from:"if(!isGone(l)&&l.status==='done')level+=100",
   to:"if(l.status==='done')level+=100"},
  {n:'M11 旧构成·直挂任务删掉墓碑守卫（已删任务仍计 20）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qid)task+=20",
   to:"if(t.status==='已完成'&&qualTagOf(t)===qid)task+=20"},
  // ---- qualTrendData：四个过滤点逐个拆 ----
  {n:'M12 趋势·关卡循环删掉墓碑闸门',
   from:"childrenOf('level','qualityId',q.id).forEach(function(l){\n      if(isGone(l))return;",
   to:"childrenOf('level','qualityId',q.id).forEach(function(l){"},
  {n:'M13 趋势·继承任务删掉墓碑守卫（曲线比 qualRaw 高 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);"},
  {n:'M14 趋势·关卡通关删掉墓碑守卫（曲线比 qualRaw 高 100）',
   from:"if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))addPt(l.achievedAt,QUAL_WEIGHT.level);",
   to:"if(l.status==='done'&&creditOnDate(l.achievedAt))addPt(l.achievedAt,QUAL_WEIGHT.level);"},
  {n:'M15 趋势·直挂任务删掉墓碑守卫（曲线比 qualRaw 高 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===q.id&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(t.status==='已完成'&&qualTagOf(t)===q.id&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);"}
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
  return {code:code,failLine:failLine,fails:fails.slice(0,4)};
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
