// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut17.js —— 【2026-10-19】第十一批（任务/习惯拆分）的**静态变异自证**
// （静态·进程内，跑 data.js 断言集；每条变异都必须让断言集变红）
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 task 页标签退回「任务&习惯」',
   from:"{id:'task',label:'任务',icon:'check'",
   to:"{id:'task',label:'任务&习惯',icon:'check'"},
  {n:'M2 habit 页标签被改（模块名漂移）',
   from:"{id:'habit',label:'习惯',icon:'dumb'",
   to:"{id:'habit',label:'习惯库',icon:'dumb'"},
  {n:'M3 habit 页过滤键改成 kind（关卡维度丢失）',
   from:"  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}}],\n  views:[\n  {key:'hab_tbl'",
   to:"  sel:[{key:'kind',label:'全部类型',opts:function(){return levelOpts()}}],\n  views:[\n  {key:'hab_tbl'"},
  {n:'M4 habit 表格漏掉「频率」列',
   from:"cols:['levelId','freq']",
   to:"cols:['levelId']"},
  {n:'M5 habit 弹窗白名单被删（三节结构消失）',
   from:"    sections:[{title:'进度与统计',kind:'derived'},\n      {title:'习惯设置',kind:'base',fields:['name','icon','freq','levelId','startDate','target','unit','note']},\n      {title:'关联',kind:'links'}]},",
   to:"    sections:[]},"},
  {n:'M6 task 概览复活「习惯」指标',
   from:"    m.push({k:'任务总数',v:String(tkAll),u:'条'});",
   to:"    m.push({k:'任务总数',v:String(tkAll),u:'条'});\n    m.push({k:'习惯',v:String(data.habit.defs.length),u:'个'});"},
  {n:'M7 habit 概览分支被改名（三项指标消失）',
   from:"  }else if(pid==='habit'){",
   to:"  }else if(pid==='habitx'){"},
  {n:'M8 pageStats 的 task 分支复活「习惯」指标',
   from:"    out.push(['逾期任务',data.dev.tasks.filter(function(x){return x.status!=='已完成'&&x.due&&x.due<t}).length+' 条']);",
   to:"    out.push(['逾期任务',data.dev.tasks.filter(function(x){return x.status!=='已完成'&&x.due&&x.due<t}).length+' 条']);\n    out.push(['习惯',data.habit.defs.length+' 个']);"},
  {n:'M9 habit 新建不再默认开始日',
   from:"    newDef:function(){return{startDate:todayStr()}},\n    sections:[{title:'进度与统计'",
   to:"    newDef:function(){return{}},\n    sections:[{title:'进度与统计'"},
  {n:'M10 habit 视图类型从 table 退回 group（详细列消失）',
   from:"{key:'hab_tbl2',label:'表格',type:'table',ds:'habit'",
   to:"{key:'hab_tbl',label:'习惯',type:'gallery',ds:'habit'"}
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
