// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut7.js —— 滴答二期新增断言的**变异自证**（静态·进程内，跑 data.js 断言集）
// 手法：把主文件内容做指定替换后，在**本进程内**跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  {n:'M1 openRecord 面板路由被拆（恒开弹窗）',
   from:"if(detailFits()){ui.detail={ds:ds,id:id};ui.modal=null;}",
   to:"if(false){ui.detail={ds:ds,id:id};ui.modal=null;}"},
  {n:'M2 closeModal 不再联清面板（留隐身的开面板）',
   from:"function closeModal(){ui.modal=null;ui.detail=null;renderModal();renderDetail()}",
   to:"function closeModal(){ui.modal=null;renderModal();renderDetail()}"},
  {n:'M3 renderDetail 窄屏转换被删（回落失效）',
   from:"  if(ui.detail&&!detailFits()){ui.modal={type:'record',ds:ui.detail.ds,id:ui.detail.id};ui.detail=null}\n",
   to:""},
  {n:'M4 rowSel 恒空（行高亮失效）',
   from:"function rowSel(ds,id){return (ui.detail&&ui.detail.ds===ds&&ui.detail.id===id)?' sel':''}",
   to:"function rowSel(ds,id){return ''}"},
  {n:'M5 refreshAll 漏挂 renderDetail（面板永不渲染）',
   from:"renderSide();renderTop();renderPage();renderDetail();renderModal();statusUI();",
   to:"renderSide();renderTop();renderPage();renderModal();statusUI();"},
  {n:'M6 Esc 不收面板（只收弹窗）',
   from:"if(e.key==='Escape'&&(ui.modal||ui.detail)){e.preventDefault();closeModal();return}",
   to:"if(e.key==='Escape'&&ui.modal){e.preventDefault();closeModal();return}"},
  {n:'M7 detaildone 动作分发被删',
   from:"    if(a==='detaildone'){doSave();closeDetail();toast('已保存');return}\n",
   to:""},
  {n:'M8 第三列宽 400px 被改 320px（版面收缩）',
   from:".nt.detail-open{grid-template-columns:252px minmax(0,1fr) 400px}",
   to:".nt.detail-open{grid-template-columns:252px minmax(0,1fr) 320px}"},
  {n:'M9 resize 回落监听被删',
   from:"window.addEventListener('resize',function(){if(ui.detail&&!detailFits())refreshAll()});",
   to:""},
  {n:'M10 ui 初始化丢 detail（状态无处存）',
   // 【2026-10-16】v46 在 ui 初始化尾部加了 fc:null（番茄钟）→ 锚点同步
   from:"modal:null,detail:null,fc:null};",
   to:"modal:null,detail:null};"}
];

function runData(mutated){
  const logs=[];
  const origLog=console.log,origExit=process.exit,origReadSync=fs.readFileSync;
  console.log=function(){logs.push(Array.prototype.slice.call(arguments).join(' '))};
  let code=0;
  process.exit=function(c){code=(c==null?0:c);const e=new Error('__exit__');e.__exit=true;throw e};
  fs.readFileSync=function(p){
    if(String(p)===APP)return mutated;
    return origReadSync.apply(fs,arguments);
  };
  try{
    delete require.cache[require.resolve('./data.js')];
    require('./data.js');
  }catch(e){
    if(!e||!e.__exit)code='THROW:'+(e&&e.message);
  }finally{
    fs.readFileSync=origReadSync;
    console.log=origLog;
    process.exit=origExit;
  }
  const failLine=(logs.filter(function(l){return l.indexOf('结果:')>=0}).pop())||'(无汇总行)';
  const fails=logs.filter(function(l){return l.indexOf('[FAIL]')>=0});
  return {code:code,failLine:failLine,fails:fails.slice(0,5)};
}

let bad=0;
console.log('===== 基线（未变异）应全绿 =====');
(function(){
  const r=runData(real);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code!==0){bad++;console.log('  [!!] 基线不为 0 → 变异自证结果不可信')}
})();
console.log('');
mutations.forEach(function(m){
  console.log('===== '+m.n+' =====');
  if(real.indexOf(m.from)<0){bad++;console.log('  [!!] 变异源串找不到（主文件已变，无法变异）');return}
  const mutated=real.replace(m.from,function(){return m.to});
  const r=runData(mutated);
  console.log('  '+r.failLine+'  code='+r.code);
  if(r.code===0||r.code===null){bad++;console.log('  [!!] 变异后仍全绿 —— 断言对该变异不敏感！')}
  else{r.fails.forEach(function(l){console.log('  ↳ '+l.replace(/\s+/g,' ').trim())})}
  console.log('');
});
console.log(bad?('===== 变异自证: '+bad+' 处未咬合（需加固断言）====='):('===== 变异自证: '+mutations.length+'/'+mutations.length+' 变异均被断言捕获 ✅ ====='));
process.exit(bad?1:0);
