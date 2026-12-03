// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut7_dyn.js —— 滴答二期的**动态变异自证**：变异副本（临时文件）交给 port7 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 openRecord 面板路由被拆（恒开弹窗）',
   from:"if(detailFits()){ui.detail={ds:ds,id:id};ui.modal=null;}",
   to:"if(false){ui.detail={ds:ds,id:id};ui.modal=null;}",
   expect:['点击行后进入面板态（#nt.detail-open）','面板主体已渲染']},
  {n:'D2 renderDetail 窄屏转换被删（回落失效）',
   from:"  if(ui.detail&&!detailFits()){ui.modal={type:'record',ds:ui.detail.ds,id:ui.detail.id};ui.detail=null}\n",
   to:"",
   expect:['宽度变窄 + resize 事件 → 自动转弹窗（回落）','转换后面板 DOM 已清空']},
  {n:'D3 rowSel 恒空（行高亮失效）',
   from:"function rowSel(ds,id){return (ui.detail&&ui.detail.ds===ds&&ui.detail.id===id)?' sel':''}",
   to:"function rowSel(ds,id){return ''}",
   expect:['打开行有唯一高亮 .sel','切换后行高亮跟随新记录']},
  {n:'D4 refreshAll 漏挂 renderDetail（面板永不渲染）',
   from:"renderSide();renderTop();renderPage();renderDetail();renderModal();statusUI();",
   to:"renderSide();renderTop();renderPage();renderModal();statusUI();",
   expect:['点击行后进入面板态（#nt.detail-open）','面板主体已渲染']}
];

function runOne(file){
  return new Promise(function(resolve){
    const p=spawn(process.execPath,[path.join(__dirname,'port7.js')],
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
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut7_'));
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
