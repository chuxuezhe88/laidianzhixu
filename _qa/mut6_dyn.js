// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut6_dyn.js —— 滴答一期的**动态变异自证**：变异副本（临时文件）交给 port6 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 折叠控件 data-act 被改名（点击不再触发展开）',
   from:"class=\"nt-caret\" data-act=\"rowexp\"",to:"class=\"nt-caret\" data-act=\"rowexp_broken\"",
   expect:['展开后子行数 = 行动数（2）','子行复选框数 = 2']},
  {n:'D2 页级过滤不再作用于行数据（关卡过滤失效）',
   from:"rows=rows.filter(sl.test?function(r){return sl.test(r,fv,view)}:function(r){return linkMatch(r,sl.key,fv)});",
   to:"void 0;",
   expect:['按关卡过滤 → 2 行']},
  {n:'D3 分组头行渲染被删（分区消失）',
   from:"h+='<tr class=\"nt-grouprow\" data-act=\"grptoggle\" data-vk=\"'+esc(view.key)+'\" data-bk=\"'+esc(b.key)+'\" title=\"'+(shut?'展开':'收起')+'该分组\">'",
   to:"h+='';",
   expect:['按关卡分组 → 恰 2 个分区']},
  {n:'D4 subQuickAdd 默认状态被改空',
   from:"name:v,taskId:taskId,status:'待办',kind:''",to:"name:v,taskId:taskId,status:'',kind:''",
   expect:['速建记录默认「待办」']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port6.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut6_'));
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
