// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut27.js —— 【2026-10-28·终验】本轮三项收尾的**静态变异自证**
// 手法与 mut6 一致：把主文件内容做指定替换后，在**本进程内**跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条 data.js 断言变红，否则说明断言没咬合。
// 覆盖方向：① 候选取数口径 ② 去重 ③ 回写共用池 ④ 任务页 sel 回退纯池 ⑤ 竖线门槛 ⑥ 竖线位置
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'S1 vfilterKindOpts 去掉「与池去重」（候选出现重复项）',
   from:"    if(Object.prototype.hasOwnProperty.call(seen,k))return;",
   to:"    if(false)return;"},
  {n:'S2 vfilterKindOpts 回写 data.settings.levelKinds（污染持久化数据）',
   // 变异语义：把并集结果**写回共用池**。一次渲染就把用户没同意过的值永久塞进类型池 + 云端同步。
   from:"    if(r)push(r.kind,r.kind);\n  });\n  return out;\n}",
   to:"    if(r)push(r.kind,r.kind);\n  });\n"+
      "  data.settings.levelKinds=out.map(function(o){return o.value});\n  return out;\n}"},
  {n:'S3 任务页「全部类型」回退 v63 的纯池写法（历史自由值又筛不到）',
   from:"opts:function(){return kindFilterOpts('task')}",
   to:"opts:function(){return kindOptsOf('task','kind').map(function(k){return{value:k,label:k}})}"},
  {n:'S4 竖线门槛去掉 vcfgAllowed（无分组排序的视图冒出孤立竖线）',
   from:"((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')",
   to:"(fb?'<span class=\"vcfg-sep\"></span>':'')"},
  {n:'S5 竖线从 .right 首位挪到 .left 末尾（分组线读起来贴在左组右边缘）',
   // 【v85】形态条已删，.right 的内容回到 sep + vcfgBarHTML + poolBtnHTML —— 锚点同步去掉 modeBarHTML(v)
   from:"'<div class=\"right\">'+((fb&&vcfgAllowed(v))?'<span class=\"vcfg-sep\"></span>':'')+vcfgBarHTML(v)+poolBtnHTML()+'</div>'",
   to:"'<div class=\"right\">'+vcfgBarHTML(v)+poolBtnHTML()+'</div>'",
   also:[{from:"  h+=fb;",to:"  h+=fb+'<span class=\"vcfg-sep\"></span>';"}]},
  {n:'S6 vfilterDimsOf 的 kind 分支退回纯池（视图筛选条也筛不到历史值）',
   from:"      opts=vfilterKindOpts(ds);",
   to:"      opts=fieldOpts(f).map(function(o){return (o&&typeof o==='object')?o:{value:o,label:o}});"}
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
  let mutated=real.replace(m.from,function(){return m.to});
  if(m.also){
    let miss=false;
    m.also.forEach(function(x){
      if(mutated.indexOf(x.from)<0){miss=true;return}
      mutated=mutated.replace(x.from,function(){return x.to});
    });
    if(miss){bad++;console.log('  [!!] also 变异源串找不到');return}
  }
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！')}
  else{r.fails.forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim().slice(0,180))})}
  console.log('');
});
console.log(bad?('===== 变异自证: '+bad+' 处未咬合（需加固断言）====='):('===== 变异自证: '+mutations.length+'/'+mutations.length+' 变异均被断言捕获 ✅ ====='));
process.exit(bad?1:0);
