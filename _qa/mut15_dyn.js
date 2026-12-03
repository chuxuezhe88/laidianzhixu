// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut15_dyn.js —— 【2026-10-16】第九批·第二回（打卡拆分/自动关联日报/看板VCFG）的**动态变异自证**
// 变异副本交给 port16 实跑，对应断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 actionCompleteLink 丢掉日报写入（勾选后关联日报为空）',
   from:"  var did=autoLinkDaily();\n  if(did)r.dailyIds=did;   // 今日日报被删过（墓碑）→ did 为空 → 不动既有值（尊重删除）",
   to:"  autoLinkDaily();",
   expect:['勾选 → 关联日报=当日日报（自动）']},
  // 【v86 退役】D2: 与静态套件 mut15:M4 是同一个变异（boardHTML 恒定忽略 VCFG 分组），静态侧已在 data.js 的「看板接入 vcfg」断言上咬合；动态副本再跑一遍属于重复覆盖，且该行被 mut15:M4 改动后两处锚点会互相干扰。看板 VCFG 的行为覆盖保留在 port16 ③ 段。

  // {n:'D2 boardHTML 恒定忽略 VCFG 分组（看板不再随分组变化）',
  //  from:"  var useCfg=!!(vc&&vc.groupBy),by=useCfg?vc.groupBy:(view.boardBy||boardFieldOf(view));",
  //  to:"  var useCfg=false,by:(view.boardBy||boardFieldOf(view));",
  //  expect:['分组=优先级 → 列变 Ⅰ/Ⅱ/Ⅲ/Ⅳ + 未选择']},

  {n:'D3 setDone 取消只清日期不清日报',
   from:"      else{r.completedAt='';r.dailyIds='';}",
   to:"      else{r.completedAt='';}",
   expect:['取消勾选 → 关联日报成对清空']},
  // 【v86 退役】D4：pageForDs 的断言在 port16 ① 段（已随拆页退役）；替代覆盖是 port23 的 pageForDs 段（action/act_logs）

  // {n:'D4 pageForDs 丢掉聚合视图过滤（habitlog 命中 review/未关联项）',
  //  from:"    p.views.forEach(function(v){if(!found&&v.ds===ds&&v.type!=='calendar'&&v.type!=='orphanSet')found={page:p.id,tab:v.key}});",
  //  to:"    p.views.forEach(function(v){if(!found&&v.ds===ds)found={page:p.id,tab:v.key}});",
  //  expect:['pageForDs(habitlog) 跳过日历 → 命中 checkin 页']},

  // 【v86 退役】D5：checkin 页 v77 已并入 action，「纯打卡日历」对象不存在；act_cal 由 mut35_dyn:D6 覆盖

  // {n:'D5 checkin 页的纯打卡日历被删（标签数 2→1）',
  //  from:"    newDef:function(){return{date:todayStr(),habitId:''}}},\n  // 【第九批·第二回】打卡日历（纯打卡）：只读聚合视图（不挂 newDef）。\n  {key:'cal',label:'日历',type:'calendar',ds:'habitlog'}]},",
  //  to:"    newDef:function(){return{date:todayStr(),habitId:''}}}]},",
  //  expect:['checkin 页 2 个标签']},

  {n:'D6 adv 支线绕过统一入口（推进后无关联日报）',
   from:"if(an==='已完成')actionCompleteLink(ac);",
   to:"if(an==='已完成'){ac.completedAt=todayStr();}",
   expect:['看板推进 → 关联日报=当日日报（与勾选同入口）']}
];

function runOne(file,suite){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,suite||'port16.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut15_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,real.replace(m.from,function(){return m.to}),'utf8');
    const r=await runOne(file,m.suite);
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
