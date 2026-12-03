// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut28_dyn.js —— 【2026-10-28·AI问答字段重构】动态变异自证
// 口径：变异副本交给 port2 实跑（QA_APP 指向副本，不动主文件），对应断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

function rep(src,from,to){
  if(src.indexOf(from)<0)throw new Error('源串找不到：'+from.slice(0,60));
  return src.split(from).join(to);
}

const mutations=[
  {n:'D1 四个关联字段退回多选 tags（真实形态：改回 chips）',
   apply:function(src){return rep(src,"{key:'topicIds',label:'主题',type:'select'","{key:'topicIds',label:'主题',type:'tags'")},
   expect:['单值下拉字段 topicIds/ideaIds/collectionIds/levelIds/taskId']},

  {n:'D2 删掉 LABELERS.qa（表格里主题列显示原始 id）',
   apply:function(src){
     return rep(src,"  qa:{topicIds:topicName,ideaIds:ideaName,collectionIds:collectionName,levelIds:levelName,taskId:devTaskName},\n","");
   },
   expect:['主题列显示主题名（LABELERS.qa 已挂）']},

  {n:'D3 linkHTML 永远返回空串（填了地址也点不开）',
   apply:function(src){return rep(src,"function linkHTML(v,plain){\n  var s=safeUrl(v);","function linkHTML(v,plain){\n  var s='';")},
   expect:['填了地址才渲染可点锚点']},

  {n:'D4 删掉 BACKLINKS.task 的 AI问答 边（任务详情看不到相关问答）',
   apply:function(src){return rep(src,"        {label:'AI问答',ds:'qa',fk:'taskId'}]","]")},
   expect:['task 反链命中 qa 且列出该记录']}
  // 【2026-10-28·偏好收敛】原 D5「种子里去掉网页链接」已删除：
  //   种子现在**默认就不填链接**（用户要求），这条变异已无对象可改，属于过期变异。
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port2.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data',function(d){out+=d});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
}

(async function(){
  let bad=0;
  console.log('===== 基线（未变异）应全绿 =====');
  const base=await runOne(APP);
  // port2 的汇总行是中文口径（「AI问答批次结果: 71 通过 / 0 失败」），不是 PASS n / FAIL n
  const baseM=base.out.match(/(\d+) 通过 \/ (\d+) 失败/)||base.out.match(/PASS (\d+) \/ FAIL (\d+)/);
  console.log('  exit='+base.code+'  '+(baseM?('通过 '+baseM[1]+' / 失败 '+baseM[2]):'(无汇总)'));
  if(base.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}

  for(const m of mutations){
    let mutated;
    try{mutated=m.apply(real)}catch(e){console.log('[!!] '+m.n+' 构造失败: '+e.message);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut28_'));
    const file=path.join(dir,'app.html');
    fs.writeFileSync(file,mutated,'utf8');
    const r=await runOne(file);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK] ':'[!!] ')+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,4).forEach(function(l){console.log('  ↳ '+l.trim().slice(0,150))});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
})();
