// _qa/port20.js —— 【2026-10-19】第十三批无头回归 runner：素质 v2（六档 / 无底分）+ 每日行动力（8 番茄门槛）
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
  '    todayStr:todayStr,pageForDs:pageForDs,viewForDs:viewForDs,',
  '    QUAL_TIERS:QUAL_TIERS,QUAL_WEIGHT:QUAL_WEIGHT,QUAL_TIER_STEP:QUAL_TIER_STEP,POMO_CAP:POMO_CAP,',
  '    qualRaw:qualRaw,qualValue:qualValue,qualRank:qualRank,qualTierIndex:qualTierIndex,',
  '    qualNextGap:qualNextGap,qualTierProgress:qualTierProgress,qualTopRank:qualTopRank,qualTotal:qualTotal,',
  '    pomoCountOn:pomoCountOn,dayOverCap:dayOverCap,creditOnDate:creditOnDate,',
  '    setDone:setDone,completeDue:completeDue,',
  '    taskCompleteLink:taskCompleteLink,levelCompleteLink:levelCompleteLink,',
  '    overviewMetrics:overviewMetrics,recordChips:recordChips,endingProgress:endingProgress};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port20_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port20probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.tier=safe(function(){return window.__port20probe.tierChecks()});',
  '      out.score=safe(function(){return window.__port20probe.scoreChecks()});',
  '      out.gate=safe(function(){return window.__port20probe.gateChecks()});',
  '      out.date=safe(function(){return window.__port20probe.dateChecks()});',
  '      out.ui=safe(function(){return window.__port20probe.uiChecks()});',
  '      out.ending=safe(function(){return window.__port20probe.endingChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port20_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.on('data',function(d){dom+=d.toString()});
p.stderr.on('data',function(d){err+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},240000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['tier','score','gate','date','ui','ending'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  // ---------- ① 六档边界 ----------
  sec('① 六档边界（0/999/1000/1999/2000/2999/3000/3999/4000/4999/5000/9999）');
  const t=o.tier||{};
  ok('QUAL_TIERS = D/C/B/A/S/S+',JSON.stringify(t.tiers)===JSON.stringify(['D','C','B','A','S','S+']),t.tiers);
  const idx=t.idx||{};
  [[0,0],[999,0],[1000,1],[1999,1],[2000,2],[2999,2],[3000,3],[3999,3],[4000,4],[4999,4],[5000,5],[9999,5]].forEach(function(pair){
    ok('qualTierIndex('+pair[0]+') = '+pair[1],idx[pair[0]]===pair[1],idx[pair[0]]);
  });
  const rk=t.rank||{};
  [[0,'D'],[999,'D'],[1000,'C'],[1999,'C'],[2000,'B'],[4000,'S'],[4999,'S'],[5000,'S+'],[9999,'S+']].forEach(function(pair){
    ok('qualRank('+pair[0]+') = '+pair[1],rk[pair[0]]===pair[1],rk[pair[0]]);
  });
  const gp=t.gap||{};
  [[0,1000],[999,1],[1000,1000],[1999,1],[2500,500],[4999,1],[5000,0],[9999,0]].forEach(function(pair){
    ok('qualNextGap('+pair[0]+') = '+pair[1],gp[pair[0]]===pair[1],gp[pair[0]]);
  });
  const pg=t.prog||{};
  ok('0 分：档内进度 0% · need 1000 · 非满级',
    !!pg.v0&&pg.v0.idx===0&&pg.v0.cur===0&&pg.v0.pct===0&&pg.v0.need===1000&&pg.v0.top===false,pg.v0);
  ok('999 分：D 档末 · pct 四舍五入 100% · 仍未升档',
    !!pg.v999&&pg.v999.rank==='D'&&pg.v999.cur===999&&pg.v999.pct===100&&pg.v999.top===false,pg.v999);
  ok('1500 分：C 档 · 档内 500/1000 = 50%',
    !!pg.v1500&&pg.v1500.idx===1&&pg.v1500.rank==='C'&&pg.v1500.cur===500&&pg.v1500.need===1000&&pg.v1500.pct===50&&pg.v1500.top===false,pg.v1500);
  ok('4999 分：S 档末（未到 S+）',!!pg.v4999&&pg.v4999.rank==='S'&&pg.v4999.idx===4&&pg.v4999.top===false,pg.v4999);
  ok('5000 分：S+ 满级 · cur=null / need=0 / pct=100 / top=true',
    !!pg.v5000&&pg.v5000.rank==='S+'&&pg.v5000.idx===5&&pg.v5000.cur===null&&pg.v5000.need===0&&pg.v5000.pct===100&&pg.v5000.top===true,pg.v5000);
  ok('9999 分：仍在 S+（封顶不进第 7 档）',
    !!pg.v9999&&pg.v9999.rank==='S+'&&pg.v9999.idx===5&&pg.v9999.top===true,pg.v9999);
  const tol=t.tolerant||{};
  ok('容错：-1 / 0 / null / "abc" / undefined 一律 D 档',
    tol.neg==='D'&&tol.zero==='D'&&tol.nul==='D'&&tol.nan==='D'&&tol.und==='D',tol);
  ok('容错：qualTierProgress("abc") 落回 D · pct 0（不出 NaN）',
    !!tol.progNaN&&tol.progNaN.rank==='D'&&tol.progNaN.pct===0,tol.progNaN);
  ok('容错：qualNextGap("abc") = 1000',tol.gapNaN===1000,tol.gapNaN);

  // ---------- ② 计分 ----------
  sec('② 计分：任务 10 / 关卡 100 / 习惯不计分 / 直挂与继承不双计');
  const sc=o.score||{};
  ok('一个关卡下 3 个已完成任务 = 30 分',sc.rawThreeTasks===30,sc.rawThreeTasks);
  ok('新属性基线 0（无底分）',sc.rawQ2Base===0,sc.rawQ2Base);
  ok('3 任务 + 关卡通关 = 130 分（3×10+100）',sc.rawPlusLevel===130,sc.rawPlusLevel);
  ok('任务直挂后：原属性 -10 = 120',sc.rawAfterDirectQ1===120,sc.rawAfterDirectQ1);
  ok('任务直挂后：新属性 +10 = 10',sc.rawAfterDirectQ2===10,sc.rawAfterDirectQ2);
  ok('直挂与继承互斥：两属性合计不变 = 130（同一任务只计一次）',sc.pairSum===130,sc.pairSum);
  ok('习惯打卡不计分（加 log 后 qualRaw 不变）',sc.hasHabit===true&&sc.rawAfterHabit===120,{has:sc.hasHabit,raw:sc.rawAfterHabit});
  ok('习惯打卡不改变总产出（qualTotal 不变）',sc.qualTotalAfterHabit===sc.sumTotal,{before:sc.sumTotal,after:sc.qualTotalAfterHabit});
  ok('计分段清理干净（属性/关卡/任务全部移除）',sc.cleaned===true,sc.cleaned);

  // ---------- ③ 每日门槛 ----------
  sec('③ 每日行动力：8 个仍计分 / 9 个当天不计分 / 删记录即恢复');
  const g=o.gate||{};
  ok('当天恰 8 条 pomodoro',g.count8===8,g.count8);
  ok('8 个：dayOverCap = false（未超限）',g.overAt8===false,g.overAt8);
  ok('8 个：creditOnDate = true',g.creditAt8===true,g.creditAt8);
  ok('8 个：任务 10 + 关卡 100 = 110 计分',g.rawAt8===110,g.rawAt8);
  ok('加到 9 条',g.count9===9,g.count9);
  ok('9 个：dayOverCap = true',g.overAt9===true,g.overAt9);
  ok('9 个：creditOnDate = false',g.creditAt9===false,g.creditAt9);
  ok('9 个：当天完成的任务与关卡都不计分（0）',g.rawOverCap===0,g.rawOverCap);
  ok('空 completedAt（老数据）不受门槛影响 → 仍计 10',g.rawOverCapEmptyDate===10,g.rawOverCapEmptyDate);
  ok('删掉 1 条 → 回到 8 条',g.countAfterDel===8,g.countAfterDel);
  ok('删掉 1 条 → 分数自动恢复 110',g.rawRestored===110,g.rawRestored);
  ok('pomoCountOn 不计墓碑（打墓碑后 8→7）',
    g.hasTombTarget===true&&g.countWithTomb===7,g.countWithTomb);
  ok('墓碑记录不影响门槛判定（7 个 → 未超限）',g.creditWithTomb===true,g.creditWithTomb);
  ok('门槛段清理干净（番茄数回到基线）',g.cleaned===true,{cleaned:g.cleaned,base:g.baseCount});

  // ---------- ④ 完成日期 ----------
  sec('④ 完成日期：四条写入路径（setDone / completeDue / 看板 adv / onChange）');
  const d=o.date||{};
  const todayText=(sc&&sc.today)||null;
  ok('路径① setDone 完成 → status=已完成',!!d.setDoneOn&&d.setDoneOn.status==='已完成',d.setDoneOn);
  ok('路径① setDone 完成 → completedAt 写今天',!!d.setDoneOn&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.setDoneOn.completedAt)),d.setDoneOn);
  ok('路径① setDone 取消完成 → status 回退',!!d.setDoneOff&&d.setDoneOff.status==='待开始',d.setDoneOff);
  ok('路径① setDone 取消完成 → completedAt 清空',!!d.setDoneOff&&d.setDoneOff.completedAt==='',d.setDoneOff);
  ok('路径② completeDue → status=已完成',!!d.completeDue&&d.completeDue.status==='已完成',d.completeDue);
  ok('路径② completeDue → completedAt 写今天',!!d.completeDue&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.completeDue.completedAt)),d.completeDue);
  ok('路径③ 看板 task 有推进按钮（待开始）',d.advTaskBtn1===true,d.advTaskBtn1);
  ok('路径③ 看板 task 推进到「进行中」时**还不写**完成日期',
    !!d.advTaskMid&&d.advTaskMid.status==='进行中'&&d.advTaskMid.completedAt==='',d.advTaskMid);
  ok('路径③ 看板 task 推进到「已完成」→ 写完成日期',
    d.advTaskBtn2===true&&!!d.advTaskDone&&d.advTaskDone.status==='已完成'&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.advTaskDone.completedAt)),d.advTaskDone);
  ok('路径③ 看板 level 有推进按钮（规划）',d.advLevelBtn1===true,d.advLevelBtn1);
  ok('路径③ 看板 level 推进到「进行中」时还不写达成日期',
    !!d.advLevelMid&&d.advLevelMid.status==='doing'&&d.advLevelMid.achievedAt==='',d.advLevelMid);
  ok('路径③ 看板 level 推进到「已通关」→ 写达成日期（achievedAt）',
    d.advLevelBtn2===true&&!!d.advLevelDone&&d.advLevelDone.status==='done'&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.advLevelDone.achievedAt)),d.advLevelDone);
  ok('路径④ onChange 任务改「已完成」→ 写完成日期',
    !!d.onChangeTaskOn&&d.onChangeTaskOn.status==='已完成'&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.onChangeTaskOn.completedAt)),d.onChangeTaskOn);
  ok('路径④ onChange 任务改回「待开始」→ 清空完成日期',
    !!d.onChangeTaskOff&&d.onChangeTaskOff.status==='待开始'&&d.onChangeTaskOff.completedAt==='',d.onChangeTaskOff);
  ok('路径④ onChange 关卡退出 done → 清空达成日期',
    !!d.onChangeLevelOff&&d.onChangeLevelOff.status==='plan'&&d.onChangeLevelOff.achievedAt==='',d.onChangeLevelOff);
  ok('路径④ onChange 关卡改「done」→ 写达成日期',
    !!d.onChangeLevelOn&&d.onChangeLevelOn.status==='done'&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.onChangeLevelOn.achievedAt)),d.onChangeLevelOn);
  ok('完成日期段清理干净',d.cleaned===true,d.cleaned);

  // ---------- ⑤ UI ----------
  sec('⑤ 展示层：home 5 标签 / quality 页首 / 属性卡 / 表头 / focus / 概览 / 弹窗派生行');
  const u=o.ui||{};
  // 【2026-10-21·仪表盘 5 视图】home 3→5（删 nearlv；新增 本周行动/今日打卡/本周习惯）
  ok('仪表盘 5 个视图标签',(u.homeTabs||[]).length===5,u.homeTabs);
  ok('[反向] 标签条无「角色状态」',(u.homeTabs||[]).indexOf('角色状态')<0,u.homeTabs);
  ok('[反向] 标签条无「临近目标日」（已删）',(u.homeTabs||[]).indexOf('临近目标日')<0,u.homeTabs);
  ok('home 视图键 = acttoday,taskdue,weekact,todaycheck,weekhabit',
    JSON.stringify(u.homeKeys)===JSON.stringify(['acttoday','taskdue','weekact','todaycheck','weekhabit']),u.homeKeys);
  ok('quality 页首含「今日行动力」',u.qualHasAction===true,(u.qualHeader||'').slice(0,120));
  ok('quality 页首含「/ 8 番茄」',u.qualHasCap===true,(u.qualHeader||'').slice(0,120));
  ok('quality 页首含「最高档位」',u.qualHasTop===true,(u.qualHeader||'').slice(0,120));
  ok('quality 页首含「共 N 项属性」（N=属性数）',
    String(u.qualText||'').indexOf('共 '+u.qualCount+' 项属性')>=0,{text:(u.qualText||'').slice(0,120),n:u.qualCount});
  ok('属性卡数量 = 属性数',u.cardCount===u.qualCount,{cards:u.cardCount,quals:u.qualCount});
  ok('属性卡带档位 pill',u.card0RankPill===true,(u.card0||'').slice(0,80));
  ok('属性卡文本含档位字母（与 qualRank 同源）',
    !!u.card0Rank&&String(u.card0||'').indexOf(u.card0Rank)>=0,{rank:u.card0Rank,card:u.card0});
  ok('quality/list 表头含 说明/档位/总分/距下一档/关联关卡',
    ['说明','档位','总分','距下一档','关联关卡'].every(function(k){return (u.qualHeads||[]).indexOf(k)>=0}),u.qualHeads);
  ok('[反向] 表头无「底分 / 上限 / 达成率」旧字段',
    ['底分','上限','达成率'].every(function(k){return (u.qualHeads||[]).indexOf(k)<0}),u.qualHeads);
  ok('quality/list 行数 = 属性数',u.qualRows===u.qualCount,{rows:u.qualRows,quals:u.qualCount});
  ok('quality 两视图都无脏标记',
    (u.qualBad||[]).length===0&&(u.listBad||[]).length===0,{attrs:u.qualBad,list:u.listBad});
  ok('focus 页含「X / 8 个番茄」',u.focusHasCap===true,(u.focusText||'').slice(0,140));
  ok('task 表格无「奖励值」列',(u.taskHeads||[]).indexOf('奖励值')<0,u.taskHeads);
  ok('level 表格无「奖励值」列',(u.levelHeads||[]).indexOf('奖励值')<0,u.levelHeads);
  ok('概览四项 = 核心属性/属性总产出/最高档位/未挂属性关卡',
    JSON.stringify(u.ov)===JSON.stringify(['核心属性','属性总产出','最高档位','未挂属性关卡']),u.ov);
  ok('recordChips 三枚含 档位/总分/距下一档',
    ['档位','总分','距下一档'].every(function(k){return String(u.chips||'').indexOf(k)>=0}),u.chips);
  ok('[反向] recordChips 无「奖励值」',u.chipsHasReward===false,u.chips);
  ok('弹窗派生行含 档位/总分/距下一档/关联关卡',
    ['档位','总分','距下一档','关联关卡'].every(function(k){
      return (u.dlgRows||[]).some(function(r){return r[0]===k});
    }),u.dlgRows);
  ok('[反向] 弹窗派生行无「奖励值」',
    (u.dlgRows||[]).every(function(r){return r[0]!=='奖励值'}),u.dlgRows);
  ok('属性弹窗无脏标记',(u.dlgBad||[]).length===0,u.dlgBad);
  ok('超限态：当天番茄 = 9',u.overCount===9,u.overCount);
  ok('超限态：quality 页首出现「今日已超限」',u.overHint===true,(u.overHeader||'').slice(0,140));
  ok('超限态：提示为红字（内联 color）',u.overRed===true);
  ok('超限态：focus 页也提示「已超限，本日完成不计分」',
    String(u.focusOverText||'').indexOf('已超限')>=0,(u.focusOverText||'').slice(0,140));
  ok('UI 段清理干净（番茄数回到基线）',u.cleaned===true,{cleaned:u.cleaned,cnt:u.cnt});

  // ---------- ⑥ 结局 ----------
  sec('⑥ 结局：属性门槛文案引用常量 + endingProgress 仍可计算');
  const e=o.ending||{};
  ok('ending.qualityReqs 字段存在',e.hasField===true);
  ok('门槛文案含「任务10」',e.labelHasTask10===true,e.label);
  ok('门槛文案含「关卡100」',e.labelHasLevel100===true,e.label);
  ok('QUAL_WEIGHT 经暴露 API 读回 = {task:10,level:100}',
    JSON.stringify(e.weight)===JSON.stringify({task:10,level:100}),e.weight);
  ok('种子结局存在',e.hasEnding===true);
  ok('endingProgress 不抛错且 pct/total 为有限数字',e.progOk===true,e.prog);
  ok('endingProgress 无 NaN',!(e.progErr),e.progErr||e.prog);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
