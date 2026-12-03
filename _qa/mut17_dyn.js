// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut17_dyn.js —— 【2026-10-19】第十一批（任务/习惯拆分）的**动态变异自证**
// 变异副本交给 port18 实跑，对应断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 task 页标签退回「任务&习惯」（模块暗示复活）',
   from:"{id:'task',label:'任务',icon:'check'",
   to:"{id:'task',label:'任务&习惯',icon:'check'",
   expect:['「任务」入口不再带「习惯」二字']},
  {n:'D2 task 概览复活「习惯」指标',
   from:"    m.push({k:'任务总数',v:String(tkAll),u:'条'});",
   to:"    m.push({k:'任务总数',v:String(tkAll),u:'条'});\n    m.push({k:'习惯',v:String(data.habit.defs.length),u:'个'});",
   expect:['task 概览不再含「习惯」']},
  {n:'D3 habit 概览分支被改名（指标消失）',
   from:"  }else if(pid==='habit'){",
   to:"  }else if(pid==='habitx'){",
   expect:['habit 概览含 习惯/今日已打卡/关联关卡']},
  {n:'D4 habit 页过滤键改成 kind（关卡维度丢失）',
   from:"  sel:[{key:'levelId',label:'全部关卡',opts:function(){return levelOpts()}}],\n  views:[\n  {key:'hab_tbl'",
   to:"  sel:[{key:'kind',label:'全部类型',opts:function(){return levelOpts()}}],\n  views:[\n  {key:'hab_tbl'",
   expect:['habit 页过滤仅关卡']},
  {n:'D5 habit 表格漏掉「频率」列',
   from:"cols:['levelId','freq']",
   to:"cols:['levelId']",
   expect:['habit 表格含 所属关卡/频率/连续/今日']},
  {n:'D6 habit 新建不再默认开始日',
   from:"    newDef:function(){return{startDate:todayStr()}},\n    sections:[{title:'进度与统计'",
   to:"    newDef:function(){return{}},\n    sections:[{title:'进度与统计'",
   expect:['新习惯默认开始日 = 今天']},
  {n:'D7 habit 行不再渲染「打卡」按钮',
   from:"{label:'今日',html:function(r){return hasLogToday(r.id)?'<span class=\"pill ok\">已打卡</span>':'<button class=\"nt-tb\" data-act=\"checkin\" data-habit=\"'+r.id+'\" style=\"color:var(--green)\">打卡</button>'}}",
   to:"{label:'今日',html:function(r){return hasLogToday(r.id)?'<span class=\"pill ok\">已打卡</span>':'—'}}",
   expect:['该行有「打卡」按钮']},
  {n:'D8 habit 页 id 被改（导航与归属页同时失效）',
   from:"{id:'habit',label:'习惯',icon:'dumb'",
   to:"{id:'habitx',label:'习惯',icon:'dumb'",
   expect:['侧栏「习惯」入口渲染（新模块）']}
];

function runOne(file,suite){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,suite||'port18.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut17_'));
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
