// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut20_dyn.js —— 【2026-10-19】第十三批的**动态变异自证**：变异副本（临时文件）交给 port20 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 档差 1000→999（六档边界全漂）',
   from:"var QUAL_TIER_STEP=1000;",
   to:"var QUAL_TIER_STEP=999;",
   expect:['qualTierIndex(999) = 0','qualNextGap(999) = 1']},
  {n:'D2 任务权重 10→20（单任务计分漂移）',
   from:"var QUAL_WEIGHT={task:10,level:100};",
   to:"var QUAL_WEIGHT={task:20,level:100};",
   expect:['一个关卡下 3 个已完成任务 = 30 分']},
  {n:'D3 关卡权重 100→10（通关计分漂移）',
   from:"var QUAL_WEIGHT={task:10,level:100};",
   to:"var QUAL_WEIGHT={task:10,level:10};",
   expect:['3 任务 + 关卡通关 = 130 分（3×10+100）']},
  {n:'D4 每日上限 8→9（8/9 边界漂移）',
   from:"var POMO_CAP=8;",
   to:"var POMO_CAP=9;",
   expect:['9 个：dayOverCap = true','9 个：creditOnDate = false']},
  {n:'D5 creditOnDate 恒 true（每日门槛形同虚设）',
   from:"function creditOnDate(date){return !date||!dayOverCap(date)}",
   to:"function creditOnDate(date){return true}",
   expect:['9 个：creditOnDate = false','9 个：当天完成的任务与关卡都不计分（0）']},
  {n:'D6 taskCompleteLink 不写完成日期',
   from:"  if(!r.completedAt)r.completedAt=todayStr();",
   to:"  if(false)r.completedAt=todayStr();",
   expect:['路径① setDone 完成 → completedAt 写今天','路径② completeDue → completedAt 写今天']},
  {n:'D7 习惯打卡计分复活（QUAL_WEIGHT.log 回流）',
   from:"  data.dev.tasks.forEach(function(t){\n    if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId",
   to:"  data.habit.logs.forEach(function(){sum+=10});\n  data.dev.tasks.forEach(function(t){\n    if(!isGone(t)&&t.status==='已完成'&&qualTagOf(t)===qualityId",
   expect:['习惯打卡不计分（加 log 后 qualRaw 不变）']},
  {n:'D8 仪表盘「角色状态」视图复活',
   from:"  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   to:"  {key:'state',label:'角色状态',type:'state'},\n  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   expect:['仪表盘 5 个视图标签','[反向] 标签条无「角色状态」']},
  {n:'D9 quality 表头退回旧口径（距下一档 → 达成率）',
   from:"{label:'距下一档',get:function(r){var v=qualValue(r);return qualTierProgress(v).top?'已满级':(qualNextGap(v)+' 分')}}",
   to:"{label:'达成率',get:function(r){return qualTierProgress(qualValue(r)).pct+'%'}}",
   expect:['quality/list 表头含 说明/档位/总分/距下一档/关联关卡']},
  {n:'D10 levelCompleteLink 不写达成日期',
   from:"  if(!r.achievedAt)r.achievedAt=todayStr();",
   to:"  if(false)r.achievedAt=todayStr();",
   expect:['路径③ 看板 level 推进到「已通关」→ 写达成日期（achievedAt）']},
  {n:'D11 pomoCountOn 把墓碑也算进当日番茄',
   from:"if(p&&!isGone(p)&&p.date===date)n++",
   to:"if(p&&p.date===date)n++",
   expect:['pomoCountOn 不计墓碑（打墓碑后 8→7）']},
  {n:'D12 qualTierProgress 的 S+ 满级判定失真（top=false）',
   from:"if(i>=5)return {idx:5,rank:'S+',cur:null,need:0,pct:100,top:true};",
   to:"if(i>=5)return {idx:5,rank:'S+',cur:null,need:0,pct:100,top:false};",
   expect:['5000 分：S+ 满级 · cur=null / need=0 / pct=100 / top=true']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port20.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.on('data',function(d){out+=d.toString()});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut20_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,real.replace(m.from,function(){return m.to}),'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,6).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
