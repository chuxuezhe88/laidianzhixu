// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut14.js —— 【2026-10-16】行动增强（第九批·第一回）的**变异自证**（静态·进程内，跑 data.js 断言集）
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
  {n:'M1 ACTION_NEXT 推进链被砍（只剩待办→推进中）',
   from:"var ACTION_NEXT={'待办':'推进中','推进中':'已完成'};",
   to:"var ACTION_NEXT={'待办':'推进中'};"},
  {n:'M2 setDone 行动联动被删（勾选不再写完成日期）',
   from:"    if(ds==='action'){\n      if(on)actionCompleteLink(r);\n      else{r.completedAt='';r.dailyIds='';}\n    }\n",
   to:""},
  {n:'M3 行动看板视图被删',
   from:"  {key:'act_brd',label:'看板',type:'board',ds:'action',boardBy:'status',advance:'action',\n    newDef:function(){return{taskId:'',startDate:todayStr(),status:'待办'}}},\n",
   to:""},
  {n:'M4 行动表格 cols 少一列（dailyIds 丢了）',
   from:"cols:['taskId','status','priority','startDate','dueDate','completedAt','kind','qualityId','dailyIds'],",
   to:"cols:['taskId','status','priority','startDate','dueDate','completedAt','kind','qualityId'],"},
  {n:'M5 action.dailyIds 回退 tags（同型改造破功）',
   from:"{key:'dailyIds',label:'关联日报',type:'select',options:function(){return dailyOpts()}},",
   to:"{key:'dailyIds',label:'关联日报',type:'tags',options:function(){return dailyOpts()}},"},
  // 【v93 退役】M6/M7 日历 calMerge 与其渲染器已随「删全部日历/时间线视图」删除
  {n:'M8 acttoday 短版 newDef 首处改回空（默认待办失效）',
   from:"newDef:function(){return{status:'待办'}}}",
   to:"newDef:function(){return{}}}"},
  {n:'M9 adv 点击处理行动支线被删（看板推进无反应）',
   from:"\n      // 【第九批·第一回】行动看板推进：待办 → 推进中 → 已完成。\n      // 【第九批·第二回·2026-10-16】推进到「已完成」改走 actionCompleteLink 统一入口（补完成日期 + 自动关联当日日报）。\n      else if(kind==='action'){var ac=findById(data.dev.actions,id);if(ac){var an=ACTION_NEXT[ac.status||'待办'];if(an){ac.status=an;if(an==='已完成')actionCompleteLink(ac);scheduleSave();refreshAll();toast('已推进到「'+an+'」')}}}",
   to:""},
  {n:'M10 cardMeta 行动分支的截止日行空壳化',
   from:"    if(r.dueDate){var adc=dueClass('action','dueDate',r);h+='<span class=\"pill'+(adc?(' '+adc):'')+'\">'+esc(cd(r.dueDate))+'</span>'}",
   to:"    if(r.dueDate){}"},
  {n:'M11 calRowMeta 行动明细的完成日期行被删',
   from:"    if(r.completedAt)ah+='<span class=\"meta\">完成 '+esc(String(r.completedAt).slice(5))+'</span>';\n",
   to:""},
  {n:'M12 boardHTML 行动推进支线被删（看板不出推进按钮）',
   from:"\n      // 【第九批·第一回·2026-10-16】行动看板：同一套「推进到 X」机制（链见 ACTION_NEXT）\n      else if(view.advance==='action'){next=ACTION_NEXT[r.status||'待办']||''}",
   to:""},
  {n:'M13 LABELERS.action.dailyIds 名称解析被删（改键名）',
   from:"  dailyIds:dailyName},",
   to:"  zzzIds:dailyName},"}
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
