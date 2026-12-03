// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut22_dyn.js —— 【2026-10-21】第十五批的**动态变异自证**：变异副本（临时文件）交给 port22 实跑，断言必须变红。
// 每条变异拆掉一处 isGone 守卫（覆盖 qualRaw / qualOldComposition / qualTrendData / qualLevelCount 四个函数）。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  // ---- qualRaw ----
  {n:'D1 qualRaw 关卡循环删掉墓碑闸门（墓碑关卡的 100 分与其任务仍计分）',
   from:"childrenOf('level','qualityId',qualityId).forEach(function(l){\n    if(isGone(l))return;",
   to:"childrenOf('level','qualityId',qualityId).forEach(function(l){",
   expect:['关卡墓碑：关卡 100 分与其继承任务 10 分一起消失（120→10）']},
  {n:'D2 qualRaw 继承任务删掉墓碑守卫（已删任务仍计 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   to:"if(t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   expect:['任务墓碑：继承任务 -10（120→110）']},
  {n:'D3 qualRaw 直挂任务删掉墓碑守卫（已删直挂任务仍计 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   to:"if(t.status==='已完成'&&qualTagOf(t)===qualityId&&creditOnDate(t.completedAt))sum+=QUAL_WEIGHT.task;",
   expect:['直挂任务墓碑：直挂任务 -10（120→110）']},
  // ---- qualLevelCount ----
  {n:'D4 qualLevelCount 删掉 filter（墓碑关卡仍计入「关联关卡」）',
   from:"childrenOf('level','qualityId',qualityId).filter(function(l){return !isGone(l)}).length",
   to:"childrenOf('level','qualityId',qualityId).length",
   expect:['qualLevelCount：墓碑关卡不计（3→2）']},
  // ---- qualOldComposition ----
  {n:'D5 旧构成·关卡循环删掉墓碑闸门（level/任务/打卡一起复活）',
   from:"childrenOf('level','qualityId',qid).forEach(function(l){\n    if(isGone(l))return;",
   to:"childrenOf('level','qualityId',qid).forEach(function(l){",
   expect:['旧构成·关卡墓碑：level 100 + 继承任务 20 + 习惯 30 一起消失']},
  {n:'D6 旧构成·习惯循环删掉墓碑闸门（已删习惯仍计打卡分）',
   from:"childrenOf('habit','levelId',l.id).forEach(function(hb){\n      if(isGone(hb))return;",
   to:"childrenOf('habit','levelId',l.id).forEach(function(hb){",
   expect:['旧构成·习惯墓碑：habit 30→0']},
  {n:'D7 旧构成·打卡计数删掉墓碑过滤（已删打卡仍计 15）',
   from:"childrenOf('habitlog','habitId',hb.id).filter(function(x){return !isGone(x)}).length*15",
   to:"childrenOf('habitlog','habitId',hb.id).length*15",
   expect:['旧构成·单条打卡墓碑：habit 30→15']},
  {n:'D8 旧构成·继承任务删掉墓碑守卫（已删任务仍计 20）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))task+=20",
   to:"if(t.status==='已完成'&&!qualTagOf(t))task+=20",
   expect:['旧构成·继承任务墓碑：task 40→20']},
  {n:'D9 旧构成·直挂任务删掉墓碑守卫（已删任务仍计 20）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qid)task+=20",
   to:"if(t.status==='已完成'&&qualTagOf(t)===qid)task+=20",
   expect:['旧构成·直挂任务墓碑：task 40→20']},
  // ---- qualTrendData ----
  {n:'D10 趋势·关卡循环删掉墓碑闸门（末点比 qualRaw 高 100）',
   from:"childrenOf('level','qualityId',q.id).forEach(function(l){\n      if(isGone(l))return;",
   to:"childrenOf('level','qualityId',q.id).forEach(function(l){",
   expect:['趋势·关卡墓碑：末点与 qualRaw 同步下降（120→10）']},
  {n:'D11 趋势·继承任务删掉墓碑守卫（末点比 qualRaw 高 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   expect:['任务墓碑：末点与 qualRaw 同步降至 110']},
  {n:'D12 趋势·直挂任务删掉墓碑守卫（末点比 qualRaw 高 10）',
   from:"if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===q.id&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(t.status==='已完成'&&qualTagOf(t)===q.id&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   expect:['直挂任务墓碑：末点与 qualRaw 同步降至 110']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port22.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut22_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,real.replace(m.from,function(){return m.to}),'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,5).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
