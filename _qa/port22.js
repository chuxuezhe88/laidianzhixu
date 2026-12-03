// _qa/port22.js —— 【2026-10-21】第十五批无头回归 runner：
//   派生数值过滤墓碑（deletedAt）—— 素质计分 / 旧构成 / 近 30 天趋势 / 关卡计数
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsList:dsList,dsFields:dsFields,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,pageForDs:pageForDs,viewForDs:viewForDs,',
  '    QUAL_WEIGHT:QUAL_WEIGHT,QUAL_TIERS:QUAL_TIERS,QUAL_TIER_STEP:QUAL_TIER_STEP,POMO_CAP:POMO_CAP,',
  '    qualRaw:qualRaw,qualValue:qualValue,qualLevelCount:qualLevelCount,qualRank:qualRank,',
  '    qualOldComposition:qualOldComposition,qualTrendData:qualTrendData,qualTrendSVG:qualTrendSVG,',
  '    qualityHeadHTML:qualityHeadHTML,qualityTrendHTML:qualityTrendHTML,customHTML:customHTML,',
  '    isGone:isGone,tomb:tomb,liveList:liveList,liveRec:liveRec};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port22_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port22probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.raw=safe(function(){return window.__port22probe.rawChecks()});',
  '      out.count=safe(function(){return window.__port22probe.countChecks()});',
  '      out.compo=safe(function(){return window.__port22probe.compoChecks()});',
  '      out.trend=safe(function(){return window.__port22probe.trendChecks()});',
  '      out.bound=safe(function(){return window.__port22probe.boundaryChecks()});',
  '      out.ui=safe(function(){return window.__port22probe.uiChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port22_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
// setEncoding：跨 chunk 拼接多字节中文（见 port6 的同类修复），避免 U+FFFD 造成假红。
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}
  function J(x){return JSON.stringify(x)}

  sec('探针无异常');
  ['raw','count','compo','trend','bound','ui'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  const rw=o.raw||{},ct=o.count||{},cp=o.compo||{},tr=o.trend||{},bd=o.bound||{},ui=o.ui||{};

  // ---------- ① qualRaw ----------
  sec('① qualRaw：墓碑任务/关卡不再计分，撤销后精确复原');
  ok('基线 = 120（关卡 100 + 继承任务 10 + 直挂任务 10）',rw.baseIs120===true,rw.base);
  ok('继承任务墓碑 → isGone = true',rw.taskTombGone===true,rw.taskTombGone);
  ok('任务墓碑：继承任务 -10（120→110）',rw.taskTomb===110&&rw.taskTombDelta===-10,{v:rw.taskTomb,d:rw.taskTombDelta});
  ok('撤销任务墓碑 → 精确复原 120',rw.taskRestoreExact===true,rw.taskRestore);
  ok('关卡墓碑：关卡 100 分与其继承任务 10 分一起消失（120→10）',
    rw.levelTomb===10&&rw.levelTombDelta===-110,{v:rw.levelTomb,d:rw.levelTombDelta});
  ok('关卡墓碑不误伤直挂任务（仍 10）',rw.levelTombKeepsDirect===true,rw.levelTomb);
  ok('撤销关卡墓碑 → 精确复原 120',rw.levelRestoreExact===true,rw.levelRestore);
  ok('直挂任务墓碑：直挂任务 -10（120→110）',rw.directTomb===110&&rw.directTombDelta===-10,{v:rw.directTomb,d:rw.directTombDelta});
  ok('撤销直挂任务墓碑 → 110→120',rw.directRestore===120,rw.directRestore);
  ok('习惯墓碑不影响 qualRaw（打卡本就不计分）',rw.habitTomb===120,rw.habitTomb);
  ok('两条任务同时墓碑 → 100（只剩关卡分）',rw.bothTomb===100,rw.bothTomb);
  ok('全部撤销 → 120',rw.allRestore===120,rw.allRestore);
  ok('撤销后四条记录均非墓碑',rw.allAlive===true);
  ok('直挂/继承互斥：同一任务只计一次（10）',rw.mutexOnlyOnce===10,rw.mutexOnlyOnce);
  ok('互斥任务墓碑 → 归零',rw.mutexTomb===0,rw.mutexTomb);
  ok('互斥任务撤销 → 复原 10',rw.mutexRestore===10,rw.mutexRestore);
  ok('互斥任务 + 关卡通关 = 110（任务不被双计）',rw.mutexWithLevel===110,rw.mutexWithLevel);

  // ---------- ② qualLevelCount ----------
  sec('② qualLevelCount：墓碑关卡不计入「关联关卡 N 个」');
  ok('基线 = 3 个关卡',ct.base===3,ct.base);
  ok('qualLevelCount：墓碑关卡不计（3→2）',ct.oneTomb===2,ct.oneTomb);
  ok('撤销墓碑 → 恢复 3',ct.oneRestore===3,ct.oneRestore);
  ok('两个关卡墓碑 → 1',ct.twoTomb===1,ct.twoTomb);
  ok('撤销两个 → 恢复 3',ct.twoRestore===3,ct.twoRestore);
  ok('通关（done）关卡墓碑同样不计',ct.doneTomb===2,ct.doneTomb);
  ok('关卡墓碑：qualRaw 少 100 / qualLevelCount 少 1 同步',J(ct.pairBase)===J([100,1])&&J(ct.pairRawTomb)===J([0,0]),{b:ct.pairBase,t:ct.pairRawTomb});
  ok('撤销 → [100,1] 复原',J(ct.pairRestore)===J([100,1]),ct.pairRestore);

  // ---------- ③ qualOldComposition ----------
  sec('③ qualOldComposition：任务 20 / 关卡 100 / 打卡 15×N 全部过滤墓碑');
  ok('基线 = task40 / level100 / habit30 / total170 / newEq120',
    J(cp.baseNums)===J([40,100,30,170,120]),cp.baseNums);
  ok('旧构成·继承任务墓碑：task 40→20',!!cp.taskTomb&&cp.taskTomb.task===20&&cp.taskTomb.total===150,cp.taskTomb);
  ok('撤销继承任务墓碑 → task 40 / total 170',!!cp.taskRestore&&cp.taskRestore.task===40&&cp.taskRestore.total===170,cp.taskRestore);
  ok('旧构成·关卡墓碑：level 100 + 继承任务 20 + 习惯 30 一起消失',
    !!cp.levelTomb&&cp.levelTomb.level===0&&cp.levelTomb.task===20&&cp.levelTomb.habit===0&&cp.levelTomb.total===20,cp.levelTomb);
  ok('撤销关卡墓碑 → 40/100/30/170 复原',
    !!cp.levelRestore&&J([cp.levelRestore.task,cp.levelRestore.level,cp.levelRestore.habit,cp.levelRestore.total])===J([40,100,30,170]),
    cp.levelRestore);
  ok('旧构成·直挂任务墓碑：task 40→20',!!cp.directTomb&&cp.directTomb.task===20&&cp.directTomb.total===150,cp.directTomb);
  ok('撤销直挂任务墓碑 → task 40',!!cp.directRestore&&cp.directRestore.task===40,cp.directRestore);
  ok('旧构成·习惯墓碑：habit 30→0',!!cp.habitTomb&&cp.habitTomb.habit===0&&cp.habitTomb.total===140,cp.habitTomb);
  ok('撤销习惯墓碑 → habit 30',!!cp.habitRestore&&cp.habitRestore.habit===30,cp.habitRestore);
  ok('旧构成·单条打卡墓碑：habit 30→15',!!cp.logTomb&&cp.logTomb.habit===15&&cp.logTomb.total===155,cp.logTomb);
  ok('撤销单条打卡墓碑 → habit 30',!!cp.logRestore&&cp.logRestore.habit===30,cp.logRestore);
  ok('习惯墓碑后孤儿打卡不得再计分（habit 0）',!!cp.orphanLogs&&cp.orphanLogs.habit===0,cp.orphanLogs);
  ok('全墓碑 → total 0（走「无历史产出」分支）',!!cp.allTomb&&cp.allTomb.total===0&&cp.allTomb.factor===0.5,cp.allTomb);
  ok('全部撤销 → 170 / newEq 120 复原',
    !!cp.allRestore&&cp.allRestore.total===170&&cp.allRestore.newEq===120,cp.allRestore);
  ok('newEq 口径恒定（任务墓碑后 = task/2 + level）',cp.newEqTaskTombOk===true);
  ok('newEq 口径恒定（关卡墓碑后 = task/2 + level）',cp.newEqLevelTombOk===true);

  // ---------- ④ qualTrendData ----------
  sec('④ qualTrendData(30)：三条计分路径同步过滤，末点恒等于 qualRaw');
  ok('窗口 30 天（dates/values 长度均 30）',J(tr.len)===J([30,30]),tr.len);
  ok('基线末点 = qualRaw = 120',tr.baseLast===120&&tr.baseRaw===120,{l:tr.baseLast,r:tr.baseRaw});
  ok('基线首点 = 0（当日之前的窗口内无得分）',tr.baseFirstPoint===0,tr.baseFirstPoint);
  ok('基线末值 = 120',tr.baseLastPoint===120,tr.baseLastPoint);
  ok('任务墓碑：末点与 qualRaw 同步降至 110',tr.taskTombLast===110&&tr.taskTombRaw===110,{l:tr.taskTombLast,r:tr.taskTombRaw});
  ok('任务墓碑不产生 undated 幻影（undated = 0）',tr.taskTombUndated===0,tr.taskTombUndated);
  ok('趋势·关卡墓碑：末点与 qualRaw 同步下降（120→10）',tr.levelTombLast===10&&tr.levelTombRaw===10,{l:tr.levelTombLast,r:tr.levelTombRaw});
  ok('关卡墓碑不产生 undated 幻影（undated = 0）',tr.levelTombUndated===0,tr.levelTombUndated);
  ok('直挂任务墓碑：末点与 qualRaw 同步降至 110',tr.directTombLast===110&&tr.directTombRaw===110,{l:tr.directTombLast,r:tr.directTombRaw});
  ok('全部墓碑：末点与 qualRaw 均为 0',tr.allTombLast===0&&tr.allTombRaw===0,{l:tr.allTombLast,r:tr.allTombRaw});
  ok('全部撤销 → 末点与 qualRaw 复原 120',tr.restoreLast===120&&tr.restoreRaw===120,{l:tr.restoreLast,r:tr.restoreRaw});
  ok('活着的无日期任务 → undated = 10',tr.undatedAlive===10,tr.undatedAlive);
  ok('无日期任务墓碑 → undated 归零（130→120）',tr.undatedTomb===0&&tr.undatedTombRaw===120,{u:tr.undatedTomb,r:tr.undatedTombRaw});
  ok('有日期任务墓碑不得折算成 undated（undated 仍 0）',tr.datedTombUndated===0&&tr.datedTombRaw===110,{u:tr.datedTombUndated,r:tr.datedTombRaw});
  ok('趋势·每步末点恒等于 qualRaw',tr.allLastEqRaw===true,tr.mismatch);
  ok('趋势是纯派生（打墓碑前后调用不写回）',tr.pure===true);

  // ---------- ⑤ 边界与隔离 ----------
  sec('⑤ 边界：deletedAt 假值视为存活 / 多记录互不干扰');
  ok('deletedAt = null 视为存活（110）',bd.nullAlive===110,bd.nullAlive);
  ok('deletedAt = undefined 视为存活（110）',bd.undefAlive===110,bd.undefAlive);
  ok("deletedAt = '' 视为存活（110）",bd.emptyAlive===110,bd.emptyAlive);
  ok('deletedAt = 0 视为存活（假值口径 110）',bd.zeroAlive===110,bd.zeroAlive);
  ok("deletedAt = '2026-10-21' 视为墓碑（100）",bd.strDead===100,bd.strDead);
  ok('deletedAt = 1 视为墓碑（100）',bd.numDead===100,bd.numDead);
  ok("撤销为 '' 后再次存活（110）",bd.backAlive===110,bd.backAlive);
  ok('isGone 真假矩阵 = [false,false,false,false,true,true]',
    J(bd.isGoneMatrix)===J([false,false,false,false,true,true]),bd.isGoneMatrix);
  ok('同属性两关卡基线 = [220,2]',J(bd.twoBase)===J([220,2]),bd.twoBase);
  ok('墓碑其中一个 → [110,1]（另一个不受影响）',J(bd.twoOneTomb)===J([110,1]),bd.twoOneTomb);
  ok('撤销 → [220,2] 复原',J(bd.twoRestore)===J([220,2]),bd.twoRestore);
  ok('两属性基线 = [110,110]',J(bd.isoBase)===J([110,110]),bd.isoBase);
  ok('墓碑 A 关卡 → qualRaw = [0,110]（B 不受影响）',J(bd.isoAfter)===J([0,110]),bd.isoAfter);
  ok('墓碑 A 关卡 → 关卡数 = [0,1]',J(bd.isoCount)===J([0,1]),bd.isoCount);
  ok('墓碑 A 关卡 → 旧构成 total = [0,120]',J(bd.isoCompo)===J([0,120]),bd.isoCompo);
  ok('墓碑 A 关卡 → 趋势末点 = [0,110]',J(bd.isoTrend)===J([0,110]),bd.isoTrend);
  ok('撤销 → [110,110] 复原',J(bd.isoRestore)===J([110,110]),bd.isoRestore);

  // ---------- ⑥ 页面接线 ----------
  sec('⑥ 页面接线：quality 卡片值与「关联关卡 N 个」同步，无脏值');
  ok('属性卡已渲染',ui.cardShown===true);
  ok('卡片分值 = qualRaw = 120（基线）',ui.valueBase==='120'&&ui.valueMatchesRaw===true,{dom:ui.valueBase,raw:ui.rawBase});
  ok('卡片副标题含「关联关卡 1 个」',ui.hasCountBase===true,ui.subBase);
  ok('关卡墓碑后卡片分值 = 10（= qualRaw）',ui.valueTomb==='10'&&ui.rawTomb==='10',{dom:ui.valueTomb,raw:ui.rawTomb});
  ok('关卡墓碑后副标题含「关联关卡 0 个」',ui.hasCountTomb===true,ui.subTomb);
  ok('quality 页无 undefined/NaN/[object Object]',(ui.pageBad||[]).length===0,ui.pageBad);
  ok('quality 页仍有历史趋势块',ui.hasTrend===true);
  ok('撤销墓碑后卡片分值复原 120',ui.valueRestore==='120',ui.valueRestore);
  ok('撤销墓碑后「关联关卡 1 个」复原',ui.hasCountRestore===true);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
