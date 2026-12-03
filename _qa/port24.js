// _qa/port24.js —— 【2026-10-21】第十一批·追补无头回归 runner：适用日「法定工作日 / 非法定工作日」
// 覆盖：① 选项 / 下拉 / hint；② isStatutoryWorkday（显式日期 + 全年扫描 + 回落年份）；
//   ③ routineApplies（两新档 + 旧档语义不变 + date 参数）；④ 与徽标 / 习惯时段 / 渲染联动。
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
  '    dsList:dsList,dsFields:dsFields,openRecord:openRecord,closeModal:closeModal,',
  '    todayStr:todayStr,hasLogToday:hasLogToday,ROUTINE_DAYS:ROUTINE_DAYS,',
  '    isStatutoryWorkday:isStatutoryWorkday,routineApplies:routineApplies,',
  '    routineDueCount:routineDueCount,routineSlotForHabit:routineSlotForHabit};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port24_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port24probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.opt=safe(function(){return window.__port24probe.optionChecks()});',
  '      out.stat=safe(function(){return window.__port24probe.statChecks()});',
  '      out.ap=safe(function(){return window.__port24probe.appliesChecks()});',
  '      out.wire=safe(function(){return window.__port24probe.wiringChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port24_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=15000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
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
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1200));process.exit(1)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  ['opt','stat','ap','wire'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  // ---------------------------------------------------------------- ① 选项
  sec('① 选项：ROUTINE_DAYS 六档 / 下拉 / hint');
  const p1=o.opt||{};
  const DAYS=['每天','工作日','法定工作日','周末','非法定工作日','自定义'];
  ok('ROUTINE_DAYS 可读',Array.isArray(p1.days),p1.days);
  ok('ROUTINE_DAYS 恰 6 项',(p1.days||[]).length===6,p1.days);
  ok('ROUTINE_DAYS 顺序 = 每天/工作日/法定工作日/周末/非法定工作日/自定义',
    JSON.stringify(p1.days)===JSON.stringify(DAYS),p1.days);
  ok('含「法定工作日」',(p1.days||[]).indexOf('法定工作日')>=0,p1.days);
  ok('含「非法定工作日」',(p1.days||[]).indexOf('非法定工作日')>=0,p1.days);
  ok('[反向] 无重复档',new Set(p1.days||[]).size===(p1.days||[]).length,p1.days);
  ok('「自定义」仍是末位',(p1.days||[])[(p1.days||[]).length-1]==='自定义',p1.days);
  ok('作息表面板有「适用日」下拉',p1.hasSel===true);
  // select 首位是空值项（第八批约定：未选择显示空白），其后才是 6 档
  const opts=p1.opts||[];
  ok('下拉选项 = 空值首项 + 6 档（共 7）',opts.length===7,opts);
  ok('下拉首项为空值',opts[0]==='',opts[0]);
  ok('下拉 6 档顺序与 ROUTINE_DAYS 完全一致',
    JSON.stringify(opts.slice(1))===JSON.stringify(DAYS),opts.slice(1));
  ok('下拉文案 = 值（optLabel 生效，中文可直接读）',
    JSON.stringify(p1.optTexts)===JSON.stringify([''].concat(DAYS)),p1.optTexts);
  ok('已有记录回显所选「法定工作日」',p1.selValue==='法定工作日',p1.selValue);
  ok('下拉可切换到「非法定工作日」（不是死文本）',p1.switchVal==='非法定工作日',p1.switchVal);
  ok('面板无脏值',(p1.dirty||[]).length===0,p1.dirty);
  ok('作息页出现口径 hint',!!p1.hint&&p1.hint.length>10,p1.hint);
  ok('hint 提到「2026 年放假安排」',(p1.hint||'').indexOf('2026')>=0,p1.hint);
  ok('hint 提到「调休上班日」',(p1.hint||'').indexOf('调休')>=0,p1.hint);
  ok('hint 提到「其他年份回落」',(p1.hint||'').indexOf('回落')>=0,p1.hint);
  ok('hint 同时点名两个新档',(p1.hint||'').indexOf('法定工作日')>=0&&(p1.hint||'').indexOf('非法定工作日')>=0,p1.hint);
  ok('作息页无脏值',(p1.pageBad||[]).length===0,p1.pageBad);
  ok('空列表时 hint 仍在（早退分支不吃 hint）',!!p1.emptyHint&&(p1.emptyHint||'').indexOf('2026')>=0,p1.emptyHint);
  ok('空列表时显示「还没有作息表」',(p1.emptyText||'').indexOf('还没有作息表')>=0);
  ok('空列表时无脏值',(p1.emptyBad||[]).length===0,p1.emptyBad);

  // ------------------------------------------------------- ② 法定工作日判定
  sec('② isStatutoryWorkday：显式日期');
  const p2=o.stat||{};
  const D=p2.d||{};
  ok('2026-10-22（周四）→ 上班',D['2026-10-22']===true,D['2026-10-22']);
  ok('2026-10-24（普通周六）→ 休',D['2026-10-24']===false,D['2026-10-24']);
  ok('2026-10-10（周六调休上班）→ 上班',D['2026-10-10']===true,D['2026-10-10']);
  ok('2026-10-01（国庆周四）→ 休',D['2026-10-01']===false,D['2026-10-01']);
  ok('2026-10-04（国庆周日）→ 休',D['2026-10-04']===false,D['2026-10-04']);
  ok('2026-01-04（周日调休上班）→ 上班',D['2026-01-04']===true,D['2026-01-04']);
  ok('2026-02-15（春节周日）→ 休',D['2026-02-15']===false,D['2026-02-15']);
  ok('2026-02-14（周六调休上班）→ 上班',D['2026-02-14']===true,D['2026-02-14']);
  ok('2026-02-28（周六调休上班）→ 上班',D['2026-02-28']===true,D['2026-02-28']);
  ok('2026-05-09（周六调休上班）→ 上班',D['2026-05-09']===true,D['2026-05-09']);
  ok('2026-09-20（周日调休上班）→ 上班',D['2026-09-20']===true,D['2026-09-20']);
  ok('2026-04-04（清明周六）→ 休',D['2026-04-04']===false,D['2026-04-04']);
  ok('2026-05-01（劳动周五）→ 休',D['2026-05-01']===false,D['2026-05-01']);
  ok('2026-06-19（端午周五）→ 休',D['2026-06-19']===false,D['2026-06-19']);
  ok('2026-09-25（中秋周五）→ 休',D['2026-09-25']===false,D['2026-09-25']);
  ok('2026-01-01（元旦周四）→ 休',D['2026-01-01']===false,D['2026-01-01']);
  ok('2026-12-31（普通周四）→ 上班',D['2026-12-31']===true,D['2026-12-31']);
  ok('2027-03-05（周五）→ 上班（回落）',D['2027-03-05']===true,D['2027-03-05']);
  ok('2027-03-06（周六）→ 休（回落）',D['2027-03-06']===false,D['2027-03-06']);

  sec('② isStatutoryWorkday：全年集合（33 节假日 + 6 调休）');
  ok('2026 年扫到 365 天',p2.y2026Days===365,p2.y2026Days);
  ok('2026 全年逐日与独立 oracle 完全一致（0 处差异）',p2.y2026DiffN===0,p2.y2026Diff);
  ok('2026 年被判「上班」的周六日 = 6 个调休日（集合相等）',
    JSON.stringify((p2.weekendTrue||[]).slice().sort())===
      JSON.stringify(['2026-01-04','2026-02-14','2026-02-28','2026-05-09','2026-09-20','2026-10-10']),p2.weekendTrue);
  ok('2026 年被判「休」的周一至周五 = 节假日中的工作日（33 天集合相等）',
    JSON.stringify((p2.weekdayFalse||[]).slice().sort())===
      JSON.stringify((p2.weekdayFalseExpect||[]).slice().sort()),
    {got:(p2.weekdayFalse||[]).length,exp:(p2.weekdayFalseExpect||[]).length});
  ok('33 个法定节假日全部判「休」',(p2.holiBad||[]).length===0,p2.holiBad);
  ok('6 个调休上班日全部判「上班」',(p2.workBad||[]).length===0,p2.workBad);
  ok('2028 全年与「周一至周五」规则一致（无内置年份 → 回落，0 处差异）',p2.y2028DiffN===0,p2.y2028Diff);
  // 【v86】2027 已接年表：与纯回落恰差 23 天（18 落在工作日的节假日 + 5 落在周末的调休）。
  //   这条同时当「忘了补表」的运行期守卫 —— 某年补表后这里会立刻从 0 变 23。
  ok('2027 已内置年表 → 与纯回落恰差 23 天（18 + 5）',p2.y2027OffN===23,p2.y2027OffN);
  ok('无参调用 = 按今天判定',p2.noArg===p2.oracleToday,{got:p2.noArg,exp:p2.oracleToday,today:p2.today});
  ok('无参调用返回严格布尔',p2.noArgType==='boolean',p2.noArgType);
  ok('null 参 = 按今天判定',p2.nullArg===p2.oracleToday,p2.nullArg);
  ok("'' 参 = 按今天判定",p2.emptyArg===p2.oracleToday,p2.emptyArg);
  ok('undefined 参 = 按今天判定',p2.undefArg===p2.oracleToday,p2.undefArg);
  ok('乱码日期不抛错、返回布尔、无 NaN',p2.badArg&&!p2.badArg.err&&p2.badArg.t==='boolean'&&p2.badArg.v!=='NaN',p2.badArg);
  ok('oracle 侧节假日 33 天 / 调休 6 天（与源码表规模对齐）',p2.holiN===33&&p2.workN===6,{h:p2.holiN,w:p2.workN});

  // ------------------------------------------------------- ③ routineApplies
  sec('③ routineApplies(p,date)：两新档 + 旧档不变 + date 参数');
  const p3=o.ap||{};
  const A3=p3.d||{};
  const legalCases=[['2026-10-22',true],['2026-10-24',false],['2026-10-10',true],
    ['2026-10-01',false],['2026-02-15',false],['2026-10-04',false]];
  legalCases.forEach(function(c){
    const r=A3[c[0]]||{};
    ok('法定工作日 @ '+c[0]+' → '+c[1],r.legal===c[1],r.legal);
  });
  legalCases.forEach(function(c){
    const r=A3[c[0]]||{};
    ok('非法定工作日 @ '+c[0]+' → '+(!c[1]),r.illegal===!c[1],r.illegal);
  });
  ok('2026 全年「法定工作日」与 oracle 一致（0 处差异）',p3.legalYearDiff===0,p3.legalYearDiff);
  ok('2026 全年「非法定工作日」恰为补集（0 处差异）',p3.illegalYearDiff===0,p3.illegalYearDiff);
  ok('[旧语义] 2026-10-10「工作日」= false（周六，旧档不认调休）',p3.l1010work===false,p3.l1010work);
  ok('[旧语义] 2026-10-10「周末」= true',p3.l1010weekend===true,p3.l1010weekend);
  ok('[旧语义] 2026-10-22「工作日」= true（周四）',p3.l1022work===true,p3.l1022work);
  ok('[旧语义] 2026-10-01「工作日」= true（国庆周四，旧档不识别节假日）',p3.l1001work===true,p3.l1001work);
  ok('[旧语义] 2026-10-01「周末」= false（周四）',p3.l1001weekend===false,p3.l1001weekend);
  ok('[旧语义] 2026-10-04「周末」= true（国庆周日）',p3.l1004weekend===true,p3.l1004weekend);
  ok('[旧语义] 2026-02-15「工作日」= false（春节周日）',p3.l0215work===false,p3.l0215work);
  ok('[回落年份] 2027-03-05「工作日」= true',p3.l0110work===true,p3.l0110work);
  ok('[回落年份] 2027-03-06「周末」= true',p3.l0110weekend===true,p3.l0110weekend);
  ok('「每天」带日期 = true',p3.dailyDated===true,p3.dailyDated);
  ok('「每天」不带日期 = true',p3.dailyNoDate===true,p3.dailyNoDate);
  ok('空 dayType（不设适用日）= true',p3.emptyDated===true,p3.emptyDated);
  ok('「自定义」不自动判定 = false',p3.customDated===false,p3.customDated);
  ok('未知档回落 true（不倒致漏做）',p3.unknownDated===true,p3.unknownDated);
  ok('p=null 不抛错且 = true',p3.nullPlan===true,p3.nullPlan);
  ok('不传 date 的「法定工作日」= 按今天判定',
    p3.noDateLegal===p3.oracleToday,{got:p3.noDateLegal,exp:p3.oracleToday,today:p3.today});
  ok('不传 date 的「非法定工作日」= 今天取反',
    p3.noDateIllegal===!p3.oracleToday,{got:p3.noDateIllegal,exp:!p3.oracleToday});
  ok('不传 date 的「工作日」= 按今天周几（旧口径默认今天）',
    p3.noDateWork===((p3.todayWd>=1&&p3.todayWd<=5)),{got:p3.noDateWork,wd:p3.todayWd});
  ok('date 参数真生效（周六 10-10 与周四 10-22 结果相反）',
    p3.l1010work===false&&p3.l1022work===true,{sat:p3.l1010work,thu:p3.l1022work});

  // ------------------------------------------------------- ④ 联动
  sec('④ 联动：徽标计数 / 习惯时段 / 卡片「今日适用」');
  const p4=o.wire||{};
  const AT=p4.applyType||'适用档', ST=p4.skipType||'不适用档';
  // 【v86】夹具已改为「按今天自动选档」，断言只说性质：一档适用、另一档不适用。
  ok('前提：今天（'+(p4.today||'')+'）判定 = '+(p4.legalToday?'法定工作日':'非法定工作日')
    +'，夹具据此自适应',typeof p4.legalToday==='boolean',p4.legalToday);
  ok('夹具前基线上报（无脏）',typeof p4.base==='number',p4.base);
  ok(AT+'表 + 已到点未打卡 → 计入 1 条',p4.dueLegal-p4.base===1,{base:p4.base,got:p4.dueLegal});
  ok(AT+'表的时段被 routineSlotForHabit 取到',p4.slotLegalOk===true,p4.slotLegal);
  ok(AT+'表卡片显示「今日适用」pill',p4.cardLegalToday===true,p4.cardLegal);
  ok('渲染无脏值（'+AT+'表）',(p4.badLegal||[]).length===0,p4.badLegal);
  ok(ST+'表 → 不计入（回到基线）',p4.dueIllegal===p4.base,{base:p4.base,got:p4.dueIllegal});
  ok(ST+'表 → routineSlotForHabit 跳过',p4.slotIllegal===null,p4.slotIllegal);
  ok(ST+'表卡片不显示「今日适用」',p4.cardIllegalToday===false,p4.cardIllegal);
  ok('渲染无脏值（'+ST+'表）',(p4.badIllegal||[]).length===0,p4.badIllegal);
  ok('夹具清理后计数回到基线',p4.afterClean===p4.base,{base:p4.base,got:p4.afterClean});
  ok('夹具零残留（习惯 / 作息表 / 时段）',p4.cleaned===true);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
