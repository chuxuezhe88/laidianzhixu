// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut13.js —— 【2026-10-16】图书馆四字段改单选 的**变异自证**（静态·进程内，跑 data.js 断言集）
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
  {n:'M1 主题标签回退 tags（四字段之一破功）',
   from:"{key:'topicIds',label:'主题标签',type:'select',options:function(){return topicOpts()}}",
   to:"{key:'topicIds',label:'主题标签',type:'tags',options:function(){return topicOpts()}}"},
  {n:'M2 chips 收藏分支退回旧写法（单值显示 0 个）',
   from:"isArr(r.topicIds)?(r.topicIds.length+' 个'):(r.topicIds?(topicName(r.topicIds)||'已挂'):'未挂')",
   to:"(isArr(r.topicIds)?r.topicIds.length:0)+' 个'"},
  {n:'M3 normalize 丢掉规整调用（加载不再规整）',
   from:"      d[g][kk]=normList(src[kk]);\n      normSelectFields(kk,d[g][kk]);   // 【2026-10-16】单值字段的历史数组值规整（多选→单选的结构适配）",
   to:"      d[g][kk]=normList(src[kk]);"},
  {n:'M4 sourceIdsMatch 单值兼容被拆（回退数组专用）',
   from:"  var list=Object.prototype.toString.call(arr)==='[object Array]'?arr:[arr];",
   to:"  if(Object.prototype.toString.call(arr)!=='[object Array]')return false;\n  var list=arr;"},
  {n:'M5 LABELERS.collection 四枚名称解析被删',
   from:"  topicIds:topicName,sourceIds:sourceName,taskIds:devTaskName,ideaIds:ideaName}",
   to:"  }"}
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
