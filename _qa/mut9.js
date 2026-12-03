// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut9.js —— 阶段2（云同步）新增断言的**变异自证**（静态·进程内，跑 data.js 断言集）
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
  {n:'M1 SYNC_TYPES 漏登记 dev/actions（数据集漏分型）',
   from:"'dev/tasks':'B','dev/releases':'B','dev/actions':'B',",
   to:"'dev/tasks':'B','dev/releases':'B',"},
  {n:'M2 墓碑粘滞被拆（删除可被另一端复活）',
   from:"if(l.deletedAt||r.deletedAt){",
   to:"if(false){"},
  {n:'M3 B 型冲突不再登记（静默丢一端修改）',
   from:"      conflicts.push({path:path,id:id,local:l,remote:r,base:b||null});",
   to:"      void 0;"},
  {n:'M4 CAS 的 rev 条件被删（并发覆盖不再拦截）',
   from:".eq('rev',fromRev).select().then(function(r){",
   to:".select().then(function(r){"},
  {n:'M5 syncOnline 恒真（file:// 门控失效）',
   from:"function syncOnline(){return protoOnline(location.protocol)}",
   to:"function syncOnline(){return true}"},
  {n:'M6 任务完成态白名单被删（手机勾选任务回归只读）',
   // 【v73·记账】MOBILE_WRITE 尾部新增了 entry:'*' → 锚点收窄到「task 那一段」。
   //   变异语义不变：仍然把 task 的完成态白名单整段删掉（手机勾选任务回归只读）。
   from:"collection:['status','progress','rating'],task:['status','completedAt'],",
   to:"collection:['status','progress','rating'],"},
  {n:'M7 编辑器只读注入口被删（手机仍渲染可写控件）',
   from:"  if(!fieldWritable(ds,f.key))return roFieldHTML(ds,f,v);",
   to:""},
  {n:'M8 未配置短路被删（缓存客户端绕过「未开通」）',
   from:"  if(!syncConfigured())return Promise.resolve(null);   // 未开通：一律短路（即便缓存过客户端）\n",
   to:""},
  {n:'M9 开机自动拉取被删',
   from:"  syncAutoRun();                     // 【S2·云同步】开机自动拉取（全异步+静默，绝不阻塞启动）\n",
   to:""},
  {n:'M10 「两个都留」的冲突副本后缀被删',
   from:"      if(tf&&cp[tf]!=null&&cp[tf]!=='')cp[tf]=String(cp[tf])+'（冲突副本）';",
   to:""}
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
