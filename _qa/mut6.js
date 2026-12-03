// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut6.js —— 滴答一期新增断言的**变异自证**（静态·进程内，跑 data.js 断言集）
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
  {n:'M1 tasks 视图删掉 subrows 声明（行内子行动失去配置）',
   from:"subrows:{ds:'action',fk:'taskId'},",to:""},
  {n:'M2 分组头行渲染被删（表格分组只剩行序无分区）',
   from:"h+='<tr class=\"nt-grouprow\" data-act=\"grptoggle\" data-vk=\"'+esc(view.key)+'\" data-bk=\"'+esc(b.key)+'\" title=\"'+(shut?'展开':'收起')+'该分组\">",
   to:"h+='';"},
  {n:'M3 任务页过滤条去掉「类型」项（页面过滤维度缺失）',
   // 【2026-10-16】原 M3「VCFG 白名单去掉 task/tasks」的前提（VCFG_ALLOW 常量）已在 v46 删除，
   //   白名单收窄变异由 mut11 M39 承接；本条改锁任务页 sel 的 kind 项（滴答一期的页面过滤能力）。
   // 【2026-10-28】kind 项的 opts 已从纯池 kindOptsOf 改为并集 kindFilterOpts（池 ∪ 历史自由值），
   //   源串随之更新 —— 变异语义不变：删掉 kind 项必须让「任务页声明多维度过滤条」变红。
   from:"  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}},\n       {key:'kind',label:'全部类型',opts:function(){return kindFilterOpts('task')}}],",
   to:"  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}}],"},
  {n:'M4 rowsOf 字段闸门被删（类型过滤会清空习惯视图）',
   from:"if(!sl.test&&!fieldByKey(view.ds,sl.key))return;",to:"if(!sl.test&&false)return;"},
  {n:'M5 subQuickAdd 默认状态被改空（速建不写待办）',
   from:"name:v,taskId:taskId,status:'待办',kind:''",to:"name:v,taskId:taskId,status:'',kind:''"},
  {n:'M6 ui 初始化删掉 expand（展开态无处存）',
   from:"expand:{},",to:""},
  {n:'M7 折叠控件 data-act 被改名（点击不再触发展开）',
   from:"class=\"nt-caret\" data-act=\"rowexp\"",to:"class=\"nt-caret\" data-act=\"rowexp_broken\""},
  {n:'M8 pfVal 读取器语义错误（过滤值形状迁移被破坏）',
   from:"function pfVal(pg,key){var m=ui.filter[pg];return (m&&m[key])||''}",
   to:"function pfVal(pg,key){var m=ui.filter[pg];return m||''}"}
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
