// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut5.js —— 第五批（行动状态合并 + 类型）新增断言的**变异自证**（静态·进程内）
// 手法：把主文件内容做指定替换后，在**本进程内**跑 data.js 的断言集（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 DONE_MAP.action.off 改成选项表外的值',
   from:"action:{on:'已完成',off:'待办'}",to:"action:{on:'已完成',off:'未完成'}"},
  {n:'M2 actionTodayHTML 去掉 isClosed 排除（已完成/放弃 重新进今日）',
   // 【第八批·2026-10-15】排除逻辑已从 actionTodayHTML 内联循环抽到共享谓词 actTodayFilter
   // （行动页视图与仪表盘「今日行动」视图共用同一份口径）→ 变异点随之迁移。
   from:"function actTodayFilter(r){\n  if(isClosed(r))return false;",to:"function actTodayFilter(r){"},
  {n:'M3 行内徽标丢失着色（STCOLOR 查询拿掉）',
   from:"if(r.status)s+=chipHTML(r.status,STCOLOR[r.status]||'');",to:"if(r.status)s+=chipHTML(r.status,'');"},
  {n:'M4 共用池分裂：task|kind 改指向独立存储键（三边不再同步）',
   from:"'task|kind':{s:'levelKinds',init:function(){return LEVEL_KINDS_INIT}}",
   to:"'task|kind':{s:'taskKinds',init:function(){return LEVEL_KINDS_INIT}}"},
  {n:'M5 删除 task|kind 注册（任务类型字段失去池）',
   from:"  'task|kind':{s:'levelKinds',init:function(){return LEVEL_KINDS_INIT}},\n",to:""},
  {n:'M6 emptyData 删 levelKinds 初值（共用池初值丢失）',
   from:"levelKinds:LEVEL_KINDS_INIT.slice(),",to:""},
  {n:'M7 pageStats 未完成行动回退到 !a.done（旧口径复活）',
   from:"out.push(['未完成行动',data.dev.actions.filter(function(a){return !isClosed(a)}).length+' 条']);",
   to:"out.push(['未完成行动',data.dev.actions.filter(function(a){return !a.done}).length+' 条']);"},
  {n:'M8 SCHEMA.action.status 改回旧「只存暂停」形态（双真相源复活）',
   from:"{key:'status',label:'状态',type:'select',options:ACTION_STATUS},",
   to:"{key:'status',label:'推进状态',type:'select',options:ACTION_STATUS},{key:'done',label:'是否完成',type:'select'},"},
  {n:'M9 kindUsedIn 回退单数据集计数（共池下跨表引用漏判）',
   from:"dsList(parts[0]).forEach(function(r){if(r&&r[parts[1]]===v)n++});",
   to:"dsList(ds).forEach(function(r){if(r&&r[key]===v)n++});"},
  {n:'M10 SCHEMA.task.kind 改挂收藏池（任务类型错池）',
   from:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'}",
   to:"{key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('collection','kind')},addNew:'新增类型…'}"}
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
