// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut21_dyn.js —— 【2026-10-20】第十四批的**动态变异自证**：变异副本（临时文件）交给 port21 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 newEq 任务不减半（换算系数整体偏高）',
   from:"var total=task+level+habit,newEq=task/2+level;",
   to:"var total=task+level+habit,newEq=task+level;",
   expect:['头脑：newEq = 10（任务/2 + 关卡）','混合：newEq = 150（100/2 + 100）']},
  {n:'D2 新门槛 round → floor（系统性偏低 1 分）',
   from:"new:Math.max(0,Math.round(th*c.factor))",
   to:"new:Math.max(0,Math.floor(th*c.factor))",
   expect:['row.new = 5（30 × 0.1538 四舍五入）']},
  {n:'D3 factor 中间分支 1 → 0.5（只打卡属性门槛被腰斩）',
   from:"factor: total>0 ? (newEq>0?newEq/total:1) : 0.5,",
   to:"factor: total>0 ? (newEq>0?newEq/total:0.5) : 0.5,",
   expect:['只打卡：factor = 1（新口径产出为 0 → 门槛保持原值）']},
  // ⚠️ 幂等是**双闸门**（apply 的 marker 判断 + preview 的 at 判断）——
  //    只拆一道仍幂等（另一道把 rows 清空 → 二次 apply 写 0 条），故必须两点同时拆才算「幂等失效」。
  {n:'D4 幂等双闸门同时删掉（二次点击再乘一次系数）',
   edits:[[
     "if(data.settings.qualityMigratedAt)return 0;",
     "if(false)return 0;"
   ],[
     "if(at)return {at:at,rows:rows,achieveUnlock:0,noReqs:noReqs};",
     "if(false)return {at:at,rows:rows,achieveUnlock:0,noReqs:noReqs};"
   ]],
   expect:['二次 apply 返回 0（幂等闸门生效）']},
  {n:'D5 apply 不写 marker（迁移永远可重放）',
   from:"data.settings.qualityMigratedAt=todayStr();",
   to:"data.settings.qualityMigratedAt='';",
   expect:['写入后 marker = today']},
  {n:'D6 趋势继承路径删掉 creditOnDate（超限日照样计分）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))addPt(t.completedAt,QUAL_WEIGHT.task);",
   expect:['9 个：趋势末点 = 0（曲线不上升）','9 个：末点不高于前一日']},
  {n:'D7 undated 置 0（无日期存量凭空消失）',
   from:"var undated=Math.max(0,raw-dated);",
   to:"var undated=0;",
   expect:['无日期存量：undated = 10','无日期存量：末点 = 20 = qualRaw']},
  {n:'D8 末点纵坐标改用起点值（图与末值不一致）',
   from:"cy=\"'+qTrendR(yAt(x.last))+'\" r=\"3\"",
   to:"cy=\"'+qTrendR(yAt(x.values[0]))+'\" r=\"3\"",
   expect:['末点圆点 cy 由 last 决定（100 → 14 · 10 → 190.4）']},
  {n:'D9 xAt 分母写成 (n-n) → 0/0 = NaN（SVG 出现 NaN）',
   from:"(pl+pw*i/(n-1))};",
   to:"(pl+pw*i/(n-n))};",
   expect:['SVG 无 undefined / NaN / Infinity']},
  {n:'D10 previewAchieveUnlock 顺手解锁（预览即落库）',
   from:"if(th>0&&v>=th)n++;",
   to:"if(th>0&&v>=th){n++;a.unlocked=true;}",
   expect:['预览后成就仍 locked','预览不写 achieve（JSON 前后一致）']},
  {n:'D11 窗口起点偏移一天（addDays(td,-n)）',
   from:"var td=todayStr(),start=addDays(td,-(n-1));",
   to:"var td=todayStr(),start=addDays(td,-n);",
   expect:['dates[0] = today-29']},
  {n:'D12 趋势继承删掉「未直挂」互斥（直挂任务被双计）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(!isGone(t)&&t.status==='已完成'&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   expect:['直挂同一任务不双计：last 仍 10 = qualRaw']},
  {n:'D13 预览顺手写 marker（预览即迁移，不可逆）',
   from:"  var rows=[],noReqs=0;",
   to:"  var rows=[],noReqs=0;data.settings.qualityMigratedAt='2020-01-01';",
   expect:['预览后 settings.qualityMigratedAt 仍为空']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port21.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.on('data',function(d){out+=d.toString()});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

// 变异可以是一处（from/to），也可以是两处（edits:[[from,to],...]）——
// 用于「双闸门」这类必须同时拆掉才可观测的幂等实现。
function applyMut(m){
  const pairs=m.edits||[[m.from,m.to]];
  for(const pr of pairs){if(real.indexOf(pr[0])<0)return null}
  let out=real;
  for(const pr of pairs)out=out.replace(pr[0],function(){return pr[1]});
  return out;
}

(async function(){
  let bad=0;
  for(const m of mutations){
    const mutated=applyMut(m);
    if(mutated===null){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut21_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,mutated,'utf8');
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
