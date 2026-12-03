// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut12.js —— 【第八批·第七回】报表自动创建 的**变异自证**（静态·进程内，跑 data.js 断言集）
// 手法：把主文件内容做指定替换后，在**本进程内**跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 日报判存改 liveList（墓碑被无视 → 删除后会被重建）',
   from:"  rawList('daily').forEach(function(d){if(d&&d.date===t)hit=true});",
   to:"  liveList('daily').forEach(function(d){if(d&&d.date===t)hit=true});"},
  {n:'M2 boot 挂点被删（自动创建不运行）',
   from:"\n  ensureAutoReports();                   // 【第八批·第七回】报表自动创建（日报=每日 / 月报=月末建下月+月初三天兜底）",
   to:""},
  {n:'M3 nextMonthStr 丢失 +1（建成本月）',
   from:"  d.setDate(1);d.setMonth(d.getMonth()+1);",
   to:"  d.setDate(1);"},
  {n:'M4 月末分支失效（月末不建下月）',
   from:"if(day===lastDay){\n    target=nextMonthStr(n);",
   to:"if(false){\n    target=nextMonthStr(n);"},
  {n:'M5 月报判存去掉（重复建下月月报）',
   from:"  var hit=false;\n  rawList('monthly').forEach(function(x){if(x&&x.month===target)hit=true});\n  if(hit)return false;",
   to:"  var hit=false;"},
  {n:'M6 月初兜底分支失效（前三天不补建）',
   from:"}else if(day<=3){\n    target=ymd(n).slice(0,7);",
   to:"}else if(false){\n    target=ymd(n).slice(0,7);"}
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
