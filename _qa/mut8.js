// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut8.js —— 主题标签体系的**变异自证**（静态·进程内，跑 data.js 断言集）
// 【2026-10-16】task/action 卸载主题后重构：旧「卸载类」锚点已随功能删除失效 →
//   变异方向反转为「复活类」（把删掉的东西塞回去），由 data.js 的负向断言（mustNot/恰 6 条边）当场抓获。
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
  {n:'M1 task.topicIds 复活（任务又能挂主题）',
   from:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},",
   to:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},\n  {key:'topicIds',label:'主题',type:'tags',options:function(){return topicOpts()}},"},
  {n:'M2 action.topicIds 复活（行动又能挂主题）',
   from:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('action','kind')},addNew:'新增类型…'},",
   to:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('action','kind')},addNew:'新增类型…'},\n  {key:'topicIds',label:'主题',type:'tags',options:function(){return topicOpts()}},"},
  {n:'M3 BACKLINKS.topic 复活「任务」边（反链多一组 + 边数破 6）',
   from:"{label:'AI问答',ds:'qa',fk:'topicIds'}],",
   to:"{label:'AI问答',ds:'qa',fk:'topicIds'},\n         {label:'任务',ds:'task',fk:'topicIds'}],"},
  {n:'M4 rowsOf 回退单值比较（多值收窄引擎失效）',
   from:"rows=rows.filter(sl.test?function(r){return sl.test(r,fv,view)}:function(r){return linkMatch(r,sl.key,fv)});",
   to:"rows=rows.filter(sl.test?function(r){return sl.test(r,fv,view)}:function(r){return r[sl.key]===fv});"},
  {n:'M5 任务页复活「全部主题」过滤项',
   // 【2026-10-28】kind 项 opts 已改为并集 kindFilterOpts（池 ∪ 历史自由值）→ 源串同步更新，
   //   变异语义不变：多出一条 topicIds 过滤项必须被「任务页过滤条恰 2 条」类断言捕获。
   from:"       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}],",
   to:"       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}},\n       {key:'topicIds',label:'全部主题',opts:function(){return topicOpts()}}],"},
  {n:'M6 行动页复活页级 sel（主题收窄入口回归）',
   from:"  // 【第九批·第二回·2026-10-16】原页名「行动&打卡」拆分：打卡侧（logs 视图）移入独立「打卡」页（checkin，\n  //   见下方）——本页只管行动；日历保留 v52 的合并口径（打卡+行动）作为综合时间轴。\n  views:[",
   to:"  // 【第九批·第二回·2026-10-16】原页名「行动&打卡」拆分：打卡侧（logs 视图）移入独立「打卡」页（checkin，\n  //   见下方）——本页只管行动；日历保留 v52 的合并口径（打卡+行动）作为综合时间轴。\n  sel:[{key:'topicIds',label:'全部主题',opts:function(){return topicOpts()}}],\n  views:["},
  {n:'M7 旧「今日」死函数里的 tfv 主题过滤复活',
   from:"// 【2026-10-16】原无参版 actionTodayHTML() 已删除——第八批重构后它被下方带参版同名覆盖（函数声明提升，后者胜），属死代码；其内还挂着已卸的 topicIds 主题过滤。删它=消除双胞胎函数与沉睡引用。",
   to:"function actionTodayHTML(){var tfv=pfVal('action','topicIds');return ''}"},
  {n:'M8 ORPHAN 复活「未挂主题的行动」检查点',
   from:"    // 【2026-10-16】行动侧的原主题检查点已随主题字段一并删除（任务侧同）。\n    ['未挂任务的行动',data.dev.actions.filter(function(a){return !a.taskId||!findById(data.dev.tasks,a.taskId)})]]},",
   to:"    ['未挂主题的行动',data.dev.actions.filter(function(a){return emptyArr(a.topicIds)})],\n    ['未挂任务的行动',data.dev.actions.filter(function(a){return !a.taskId||!findById(data.dev.tasks,a.taskId)})]]},"}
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
