// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut12_dyn.js —— 【第八批·第七回】报表自动创建 的**动态变异自证**（变异副本交给 port13 实跑）
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 日报不落记录（push 被摘）',
   from:"  data.report.daily.push(touch({id:uid(),date:t,summary:''}));\n  scheduleSave();\n  return true;",
   to:"  return false;",
   expect:['今天的日报恰 1 条']},
  {n:'D2 月末分支失效（月末不建 / 跨年断）',
   from:"if(day===lastDay){\n    target=nextMonthStr(n);",
   to:"if(false){\n    target=nextMonthStr(n);",
   expect:['10/31 调用 → 建出（返回 true）','跨年：12/31 → 2027-01 建出']},
  {n:'D2b 月初兜底分支失效（前三天不补建）',
   from:"}else if(day<=3){\n    target=ymd(n).slice(0,7);",
   to:"}else if(false){\n    target=ymd(n).slice(0,7);",
   expect:['05-01 调用 → 补建出（返回 true）']},
  {n:'D3 墓碑尊重失效（判存改 liveList → 删除后被重建）',
   from:"  rawList('daily').forEach(function(d){if(d&&d.date===t)hit=true});",
   to:"  liveList('daily').forEach(function(d){if(d&&d.date===t)hit=true});",
   expect:['再调 ensureDailyReport → 返回 false（不重建）','仍只有那条墓碑、无新 live 记录']},
  {n:'D4 nextMonthStr 丢 +1（建成本月月报）',
   from:"  d.setDate(1);d.setMonth(d.getMonth()+1);",
   to:"  d.setDate(1);",
   expect:['2026-11 月报恰 1 条','month 字段 = 2026-11 且 summary 空']},
  {n:'D5 月中也补建（越界分支）',
   from:"  }else{\n    return false;                    // 其它日期不动作",
   to:"  }else{\n    target=ymd(n).slice(0,7);",
   expect:['月中（06-15）不补、2027-06 仍不出现']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port13.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut12_'));
    const file=path.join(dir,'app.html');
    let mut=real.replace(m.from,function(){return m.to});
    if(m.also)m.also.forEach(function(x){mut=mut.replace(x.from,function(){return x.to})});
    fs.writeFileSync(file,mut,'utf8');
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
