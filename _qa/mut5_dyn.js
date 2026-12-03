// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut5_dyn.js —— 第五批的**动态变异自证**：把变异副本（临时文件）交给 port5 实跑，断言必须变红。
// 与 mut5.js（静态·in-process）互补：静态证「文本断言」有牙齿，动态证「行为断言」有牙齿。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 行动行内徽标丢着色（STCOLOR 查询拿掉）',
   from:"if(r.status)s+=chipHTML(r.status,STCOLOR[r.status]||'');",to:"if(r.status)s+=chipHTML(r.status,'');",
   expect:['「待办」徽标 gray','「已完成」徽标 ok']},
  {n:'D2 DONE_MAP.action.off 改成选项表外的值',
   from:"action:{on:'已完成',off:'待办'}",to:"action:{on:'已完成',off:'未完成'}",
   expect:['setDone 取消 → 待办','取消勾选后回到待办']},
  {n:'D3 actionTodayCount 去掉 isClosed 排除（计数层与视图层口径分裂）',
   // 【2026-10-16】原「今日视图去掉 isClosed 排除」的锚点（旧无参版 actionTodayHTML 里的
   //   if(isClosed(a))return;）随死函数删除消失——现该模式的首个匹配落在 actionTodayCount（计数层），
   //   变异语义随之改为「计数层不排除已完成」→ 三口径一致性断言变红。
   from:"if(isClosed(a))return;",to:"",
   expect:['待办：三口径各 +1','推进中：三口径各 +1','暂停：今日计数 0 / 未完成行动 +1 / 今日待做 0']},
  {n:'D4 kindUsedIn 回退单数据集计数（共池下跨表引用漏判 → 删除守卫放行）',
   from:"dsList(parts[0]).forEach(function(r){if(r&&r[parts[1]]===v)n++});",
   to:"dsList(ds).forEach(function(r){if(r&&r[key]===v)n++});",
   expect:['被任务引用的类型删除被阻断（跨数据集计数）']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port5.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut5_'));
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
