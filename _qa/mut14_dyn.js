// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut14_dyn.js —— 【2026-10-16】行动增强（第九批·第一回）的**动态变异自证**
// 变异副本交给 port15 实跑（D6 走 port11 的合并日历断言），对应断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 setDone 行动联动被删（勾选不写完成日期）',
   from:"    if(ds==='action'){\n      if(on)actionCompleteLink(r);\n      else{r.completedAt='';r.dailyIds='';}\n    }\n",
   to:"",
   expect:['勾选 → 完成日期=执行当天']},
  {n:'D2 ACTION_NEXT 推进链被砍（二段推进失效）',
   from:"var ACTION_NEXT={'待办':'推进中','推进中':'已完成'};",
   to:"var ACTION_NEXT={'待办':'推进中'};",
   expect:['按钮变为「推进到已完成」']},
  {n:'D3 adv 点击处理行动支线被删（看板推进无反应）',
   from:"\n      // 【第九批·第一回】行动看板推进：待办 → 推进中 → 已完成。\n      // 【第九批·第二回·2026-10-16】推进到「已完成」改走 actionCompleteLink 统一入口（补完成日期 + 自动关联当日日报）。\n      else if(kind==='action'){var ac=findById(data.dev.actions,id);if(ac){var an=ACTION_NEXT[ac.status||'待办'];if(an){ac.status=an;if(an==='已完成')actionCompleteLink(ac);scheduleSave();refreshAll();toast('已推进到「'+an+'」')}}}",
   to:"",
   expect:['点击推进 → 状态变「推进中」']},
  {n:'D4 acttoday 短版 newDef 首处改回空（全局新建默认待办失效）',
   from:"newDef:function(){return{status:'待办'}}}",
   to:"newDef:function(){return{}}}",
   expect:['全局新建的行动 status=待办']},
  {n:'D5 dailyIds 回退 tags（下拉变回芯片）',
   from:"{key:'dailyIds',label:'关联日报',type:'select',options:function(){return dailyOpts()}},",
   to:"{key:'dailyIds',label:'关联日报',type:'tags',options:function(){return dailyOpts()}},",
   expect:['面板中为 select 下拉']},
  {n:'D6 日历 calMerge 被删（行动不合并显示）', suite:'port11.js',
   from:"{key:'act_cal',label:'日历',type:'calendar',ds:'habitlog',calMerge:['action']}",
   to:"{key:'act_cal',label:'日历',type:'calendar',ds:'habitlog'}",
   expect:['明细行动组条数 = 当天到期行动数']}
];

function runOne(file,suite){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,suite||'port15.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut14_'));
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
