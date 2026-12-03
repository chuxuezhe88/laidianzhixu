// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut21.js —— 【2026-10-20】第十四批（结局门槛重算 / 属性近 30 天趋势）静态断言的**变异自证**（进程内）
// 手法同 mut20：把主文件内容做指定替换后，在本进程内跑 data.js（fs.readFileSync 垫片替换返回值）。
// 主文件不落盘、零改动；每条变异必须让至少一条断言变红，否则说明断言没咬合。
'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const realRead=fs.readFileSync.bind(fs);
const real=realRead(APP,'utf8');

const mutations=[
  // ---- 旧口径重建（qualOldComposition）----
  // 【第十五批·墓碑】from 串跟上源码的 !isGone 前缀；分值变异语义不变。
  {n:'M1 旧任务分 20→10（与旧数据实际分值不符，系数全漂）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))task+=20",
   to:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))task+=10"},
  {n:'M2 旧打卡分 15→10（打卡占比重算错）',
   from:"childrenOf('habitlog','habitId',hb.id).filter(function(x){return !isGone(x)}).length*15",
   to:"childrenOf('habitlog','habitId',hb.id).filter(function(x){return !isGone(x)}).length*10"},
  {n:'M3 旧关卡分 100→10（通关占比失真）',
   from:"if(!isGone(l)&&l.status==='done')level+=100",
   to:"if(!isGone(l)&&l.status==='done')level+=10"},
  // ---- 新等价值 ----
  {n:'M4 newEq 任务不减半（task+level）',
   from:"var total=task+level+habit,newEq=task/2+level;",
   to:"var total=task+level+habit,newEq=task+level;"},
  {n:'M5 newEq 把打卡也算进去（task/2+level+habit）',
   from:"var total=task+level+habit,newEq=task/2+level;",
   to:"var total=task+level+habit,newEq=task/2+level+habit;"},
  {n:'M6 newEq 关卡也减半（task/2+level/2）',
   from:"var total=task+level+habit,newEq=task/2+level;",
   to:"var total=task+level+habit,newEq=task/2+level/2;"},
  // ---- 系数三分支 ----
  {n:'M7 factor 中间分支 1 → 0.5（只打卡属性的门槛被腰斩）',
   from:"factor: total>0 ? (newEq>0?newEq/total:1) : 0.5,",
   to:"factor: total>0 ? (newEq>0?newEq/total:0.5) : 0.5,"},
  {n:'M8 factor 无历史分支 0.5 → 1（老数据门槛不降）',
   from:"factor: total>0 ? (newEq>0?newEq/total:1) : 0.5,",
   to:"factor: total>0 ? (newEq>0?newEq/total:1) : 1,"},
  {n:'M9 新门槛 round → floor（每个门槛系统性偏低 1 分）',
   from:"new:Math.max(0,Math.round(th*c.factor))",
   to:"new:Math.max(0,Math.floor(th*c.factor))"},
  {n:'M10 note 三分支退成两分支（无历史/仍不可达合并）',
   from:"note: total===0?'无历史产出，按任务权重 0.5 估算':(newEq===0?'新口径下无产出，门槛保持原值（仍不可达）':'')",
   to:"note: total===0?'无历史产出，按任务权重 0.5 估算':''"},
  // ---- 预览只读 ----
  {n:'M11 预览顺手写 marker（预览即迁移，不可逆）',
   from:"  var rows=[],noReqs=0;",
   to:"  var rows=[],noReqs=0;data.settings.qualityMigratedAt='2020-01-01';"},
  {n:'M12 预览顺手改 threshold（预览即落库）',
   from:"      var c=qualOldComposition(q.id);",
   to:"      r.threshold=Math.max(0,Math.round(th*qualOldComposition(q.id).factor));\n      var c=qualOldComposition(q.id);"},
  {n:'M13 已重算仍参与重算（删 at 闸门 → 二次预览还会再乘一次系数）',
   from:"if(at)return {at:at,rows:rows,achieveUnlock:0,noReqs:noReqs};",
   to:"if(false)return {at:at,rows:rows,achieveUnlock:0,noReqs:noReqs};"},
  // ---- 应用幂等 ----
  {n:'M14 apply 幂等闸门删掉（重复点击二次换算）',
   from:"if(data.settings.qualityMigratedAt)return 0;",
   to:"if(false)return 0;"},
  {n:'M15 apply 不写 marker（永远可重算）',
   from:"data.settings.qualityMigratedAt=todayStr();",
   to:"data.settings.qualityMigratedAt='';"},
  {n:'M16 apply 不 touch 结局（更新时间不刷新）',
   from:"    r.threshold=row.new;\n    touch(e);",
   to:"    r.threshold=row.new;"},
  {n:'M17 apply 不重评成就（evalAchieve 删掉）',
   from:"  data.settings.qualityMigratedAt=todayStr();\n  evalAchieve();",
   to:"  data.settings.qualityMigratedAt=todayStr();"},
  // ---- 成就预览只算不写 ----
  {n:'M18 previewAchieveUnlock 顺手解锁（预览即落库）',
   from:"if(th>0&&v>=th)n++;",
   to:"if(th>0&&v>=th){n++;a.unlocked=true;}"},
  // ---- 趋势 ----
  {n:'M19 趋势继承路径删掉 creditOnDate（超限日照样计分）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t))addPt(t.completedAt,QUAL_WEIGHT.task);"},
  {n:'M20 趋势关卡路径删掉 creditOnDate',
   from:"if(!isGone(l)&&l.status==='done'&&creditOnDate(l.achievedAt))addPt(l.achievedAt,QUAL_WEIGHT.level);",
   to:"if(!isGone(l)&&l.status==='done')addPt(l.achievedAt,QUAL_WEIGHT.level);"},
  {n:'M21 趋势继承路径删掉「未直挂」互斥（直挂任务被双计）',
   from:"if(!isGone(t)&&t.status==='已完成'&&!qualTagOf(t)&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);",
   to:"if(!isGone(t)&&t.status==='已完成'&&creditOnDate(t.completedAt))addPt(t.completedAt,QUAL_WEIGHT.task);"},
  {n:'M22 undated 直接置 0（无日期存量凭空消失，末点 < qualRaw）',
   from:"var undated=Math.max(0,raw-dated);",
   to:"var undated=0;"},
  {n:'M23 窗口起点偏移一天（addDays(td,-n)）',
   from:"var td=todayStr(),start=addDays(td,-(n-1));",
   to:"var td=todayStr(),start=addDays(td,-n);"},
  {n:'M24 末点取 base 而非末值（末点 ≠ qualRaw）',
   from:"var last=vals.length?vals[vals.length-1]:base;",
   to:"var last=base;"},
  {n:'M25 趋势体内写回（touch 属性 → 纯派生被破坏）',
   from:"  data.quality.items.forEach(function(q){\n    var byDate={},dated=0;",
   to:"  data.quality.items.forEach(function(q){\n    touch(q);\n    var byDate={},dated=0;"},
  // ---- SVG ----
  {n:'M26 末点圆点纵坐标改用起点值（图形与末值不一致）',
   from:"cy=\"'+qTrendR(yAt(x.last))+'\" r=\"3\"",
   to:"cy=\"'+qTrendR(yAt(x.values[0]))+'\" r=\"3\""},
  {n:'M27 末点 title 不走 esc（属性名注入）',
   from:'"><title>\'+esc(x.name)+\' · ',
   to:'"><title>\'+x.name+\' · '},
  {n:'M28 网格 5 条退成 4 条（k<4）',
   from:"for(k=0;k<=4;k++){",
   to:"for(k=0;k<4;k++){"},
  // 【v86 退役】M29：qualityHTML 已在 v85 并入 qualityHeadHTML（属性面板视图删除），
  //   「趋势段没接进属性页」的变异对象不存在。趋势渲染由 data.js 的 qualTrendSVG 断言与 v73 探针覆盖。

  // {n:'M29 趋势段没接进属性页（qualityHTML 少一段）',
  //  from:"h+='<div class=\"sec\"><h3>历史趋势（近 30 天）</h3>'+qualTrendSVG(30)+'</div>';",
  //  to:"h+='';"}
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
  return {code:code,failLine:failLine,fails:fails.slice(0,4)};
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
