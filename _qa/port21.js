// _qa/port21.js —— 【2026-10-20】第十四批无头回归 runner：
//   结局/成就门槛「按新分值重算（预览 + 确认 + 幂等）」+ 属性页「近 30 天历史趋势」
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
  '    qualRaw:qualRaw,qualValue:qualValue,qualRank:qualRank,qualTopRank:qualTopRank,',
  '    pomoCountOn:pomoCountOn,dayOverCap:dayOverCap,creditOnDate:creditOnDate,',
  '    achieveValue:achieveValue,evalAchieve:evalAchieve,',
  '    qualOldComposition:qualOldComposition,previewQualityRecalc:previewQualityRecalc,',
  '    applyQualityRecalc:applyQualityRecalc,previewAchieveUnlock:previewAchieveUnlock,',
  '    qFactorText:qFactorText,qRecalcHTML:qRecalcHTML,',
  '    qualTrendData:qualTrendData,qualTrendSVG:qualTrendSVG,qualityHeadHTML:qualityHeadHTML,qualityTrendHTML:qualityTrendHTML,customHTML:customHTML};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port21_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port21probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.seed=safe(function(){return window.__port21probe.seedChecks()});',
  '      out.compo=safe(function(){return window.__port21probe.compoChecks()});',
  '      out.prev=safe(function(){return window.__port21probe.previewChecks()});',
  '      out.apply=safe(function(){return window.__port21probe.applyChecks()});',
  '      out.trend=safe(function(){return window.__port21probe.trendChecks()});',
  '      out.svg=safe(function(){return window.__port21probe.svgChecks()});',
  '      out.ui=safe(function(){return window.__port21probe.uiChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port21_'+Date.now());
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
  ['seed','compo','prev','apply','trend','svg','ui'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  const sd=o.seed||{},cp=o.compo||{},pv=o.prev||{},ap=o.apply||{},tr=o.trend||{},sg=o.svg||{},ui=o.ui||{};

  // ---------- ① 种子构成 ----------
  sec('① 种子构成：qualOldComposition 按旧口径（任务20 / 关卡100 / 打卡15）重建');
  ok('种子三属性齐备（头脑/力量/魅力）',sd.hasSeed===true,sd.hasSeed);
  ok('种子 settings.qualityMigratedAt 初始为空',sd.markerInit==='',sd.markerInit);
  ok('头脑：旧任务分 = 20（1 条已完成 × 20）',!!sd.head&&sd.head.task===20,sd.head);
  ok('头脑：旧关卡分 = 0（关卡未通关）',!!sd.head&&sd.head.level===0,sd.head);
  ok('头脑：旧打卡分 = 45（3 次 × 15）',!!sd.head&&sd.head.habit===45,sd.head);
  ok('头脑：total = 65',!!sd.head&&sd.head.total===65,sd.head);
  ok('头脑：newEq = 10（任务/2 + 关卡）',!!sd.head&&sd.head.newEq===10,sd.head);
  ok('头脑：factor ≈ 0.1538（10/65）',!!sd.head&&sd.head.factor===0.1538,sd.head&&sd.head.factor);
  ok('头脑：note 为空（有产出且新口径可达）',!!sd.head&&sd.head.note==='',sd.head&&sd.head.note);
  ok('力量：无历史 → total 0',!!sd.power&&sd.power.total===0,sd.power);
  ok('力量：无历史 → factor = 0.5（任务权重估算）',!!sd.power&&sd.power.factor===0.5,sd.power);
  ok('力量：无历史 → note 含「无历史产出」',!!sd.power&&String(sd.power.note).indexOf('无历史产出')>=0,sd.power&&sd.power.note);
  ok('魅力：同样走无历史分支（factor 0.5）',!!sd.charm&&sd.charm.factor===0.5&&sd.charm.total===0,sd.charm);

  // ---------- ② 种子预览 ----------
  sec('② 种子预览：rows 恰 1 条（旧 30 → 新 5），预览前后数据零变化');
  ok('preview.at = 空串（未重算）',sd.at==='',sd.at);
  ok('种子结局属性门槛恰 1 条 → rows.length = 1',sd.rowCount===1,sd.rowCount);
  ok('noReqs = 0（无非法 req）',sd.noReqs===0,sd.noReqs);
  ok('achieveUnlock 为数字（不抛错）',sd.achieveUnlockType==='number',sd.achieveUnlockType);
  const r0=(sd.rows||[])[0]||null;
  ok('row.endingName = 成为独立开发者',!!r0&&r0.endingName==='成为独立开发者',r0);
  ok('row.qualityName = 头脑',!!r0&&r0.qualityName==='头脑',r0);
  ok('row.idx = 0',!!r0&&r0.idx===0,r0);
  ok('row.old = 30（旧门槛）',!!r0&&r0.old===30,r0);
  ok('row.new = 5（30 × 0.1538 四舍五入）',!!r0&&r0.new===5,r0);
  ok('row.factor ≈ 0.1538',!!r0&&r0.factor===0.1538,r0&&r0.factor);
  ok('预览后 ending.qualityReqs[0].threshold 仍为 30',sd.thAfterPreview===30,sd.thAfterPreview);
  ok('预览后 settings.qualityMigratedAt 仍为空',sd.markerAfterPreview==='',sd.markerAfterPreview);
  ok('预览是纯只读（JSON.stringify(data) 前后一致）',sd.pure===true);

  // ---------- ③ 构造三类属性 ----------
  sec('③ 构造属性：混合（230/150）/ 只打卡（45/0 → factor 1）/ 无历史（0 → 0.5）');
  const mx=cp.mixed||{},ho=cp.habitOnly||{},em=cp.empty||{};
  ok('混合：旧任务分 = 100（5 × 20）',mx.task===100,mx);
  ok('混合：旧关卡分 = 100',mx.level===100,mx);
  ok('混合：旧打卡分 = 30（2 × 15）',mx.habit===30,mx);
  ok('混合：total = 230',mx.total===230,mx);
  ok('混合：newEq = 150（100/2 + 100）',mx.newEq===150,mx);
  ok('混合：factor ≈ 0.6522（150/230）',mx.factor===0.6522,mx.factor);
  ok('混合：新口径 qualRaw = 150（5×10 + 100）',cp.mixedRaw===150,cp.mixedRaw);
  ok('只打卡：total = 45 / newEq = 0',ho.total===45&&ho.newEq===0,ho);
  ok('只打卡：factor = 1（新口径产出为 0 → 门槛保持原值）',ho.factor===1,ho.factor);
  ok('只打卡：note 含「仍不可达」',String(ho.note).indexOf('仍不可达')>=0,ho.note);
  ok('无历史：total = 0 / newEq = 0 / factor = 0.5',em.total===0&&em.newEq===0&&em.factor===0.5,em);
  ok('无历史：note 含「无历史产出」',String(em.note).indexOf('无历史产出')>=0,em.note);
  ok('属性不存在：全 0 + factor 0.5（不抛错）',
    !!cp.unknown&&cp.unknown.total===0&&cp.unknown.factor===0.5,cp.unknown);
  ok('构造段清理干净（属性/关卡各 3 条）',cp.cleaned===true);

  // ---------- ④ 预览 ----------
  sec('④ 预览：逐条 old→new、跳过非法 req、不写任何数据');
  ok('预览只读（JSON 前后一致）',pv.pure===true);
  ok('rows = 3（混合 / 只打卡 / 无历史各 1 条）',pv.n===3,pv.n);
  ok('noReqs = 2（threshold=0 + 属性不存在）',pv.noReqs===2,pv.noReqs);
  ok('old 顺序 = 230,45,20',J(pv.old)===J([230,45,20]),pv.old);
  ok('new 顺序 = 150,45,10（230×0.652→150 · 45×1→45 · 20×0.5→10）',
    J(pv.news)===J([150,45,10]),pv.news);
  ok('idx 顺序 = 0,1,2（指向 req 原始下标）',J(pv.idx)===J([0,1,2]),pv.idx);
  ok('qualityName 与构造属性一致',J(pv.qnames)===J(['__p21pvMixed','__p21pvHabit','__p21pvEmpty']),pv.qnames);
  ok('endingName 取结局名称',J(pv.endingNames)===J(['__p21end','__p21end','__p21end']),pv.endingNames);
  ok('qFactorText 两位小数 = 0.65 / 1.00 / 0.50',J(pv.ft)===J(['0.65','1.00','0.50']),pv.ft);
  ok('只打卡行不带备注（newEq=0 才有「仍不可达」，此处 newEq=0 → 应带）',
    String((pv.notes||[])[1]).indexOf('仍不可达')>=0,(pv.notes||[])[1]);
  ok('无历史行备注含「无历史产出」',String((pv.notes||[])[2]).indexOf('无历史产出')>=0,(pv.notes||[])[2]);
  ok('预览不写 threshold（仍为 230/45/20）',J(pv.thAfter)===J([230,45,20]),pv.thAfter);
  ok('预览不写 marker',pv.markerAfter==='',pv.markerAfter);

  // ---------- ⑤ 应用 ----------
  sec('⑤ 应用：写入 + touch + marker=today + 二次幂等 + rows=0 仍写 marker');
  ok('应用前阈值 = 230,20',J(ap.before)===J([230,20]),ap.before);
  ok('首次 apply 返回写入条数 2',ap.n===2,ap.n);
  ok('写入后阈值 = 150,10',J(ap.after)===J([150,10]),ap.after);
  ok('写入后 marker = today',ap.markerIsToday===true,ap.marker);
  ok('写入后 ending.updatedAt 被 touch 刷新',ap.touched===true,ap.touched);
  ok('二次 apply 返回 0（幂等闸门生效）',ap.n2===0,ap.n2);
  ok('二次 apply 后阈值不再变化（仍 150,10）',J(ap.after2)===J([150,10]),ap.after2);
  ok('二次 apply 后 marker 不变',ap.marker2===ap.marker,ap.marker2);
  ok('marker 非空时 preview.rows = 0',ap.rowsWhenMigrated===0,ap.rowsWhenMigrated);
  ok('marker 非空时 preview.at = marker 值',ap.atWhenMigrated===ap.marker,ap.atWhenMigrated);
  ok('清空 marker → 预览恢复 2 条（闸门就是 marker 本身）',ap.rowsAfterMarkerClear===2,ap.rowsAfterMarkerClear);
  ok('rows=0 时 apply 返回 0',ap.nZero===0,ap.nZero);
  ok('rows=0 时 apply **仍写** marker（工程师当前行为·观察项）',ap.markerZeroIsToday===true,ap.markerZero);

  // ---------- ⑥ 成就 ----------
  sec('⑥ 成就：previewAchieveUnlock 只算不写，apply 后 evalAchieve 才解锁，阈值（次数）不变');
  ok('预览计数 = 1（只计 locked 且达标）',ap.achPreview===1,ap.achPreview);
  ok('预览不写 achieve（JSON 前后一致）',ap.achPreviewPure===true);
  ok('预览后成就仍 locked',ap.achStillLocked===true);
  ok('预览不动已解锁成就的 unlockTime',ap.achAutoUnlockTime===true);
  ok('apply 后 evalAchieve 解锁该成就',ap.achUnlockedAfter===true);
  ok('成就 threshold（次数口径）未被换算',ap.achThAfter===true);
  ok('apply 不动已解锁成就',ap.achAutoKept===true);

  // ---------- ⑦ 趋势 ----------
  sec('⑦ 趋势：30 天窗口 / 三条路径 / 门槛 / undated / 纯派生 / 排序');
  ok('dates 长度 = 30',tr.datesLen===30,tr.datesLen);
  ok('dates 严格升序',tr.datesAsc===true);
  ok('dates[0] = today-29',tr.firstDate===tr.expFirst,{got:tr.firstDate,want:tr.expFirst});
  ok('dates[末] = today',tr.lastDate===tr.expLast,{got:tr.lastDate,want:tr.expLast});
  ok('series 长度 = 属性数（1）',tr.seriesLen===1,tr.seriesLen);
  ok('每属性 values 长度 = 30',tr.valuesLen===30,tr.valuesLen);
  ok('空世界：last = qualRaw = 0',tr.baseLast===0&&tr.baseRaw===0,{last:tr.baseLast,raw:tr.baseRaw});
  ok('空世界：undated = 0',tr.baseUndated===0,tr.baseUndated);
  ok('继承任务 +10：last = 10 = qualRaw',tr.inhLast===10&&tr.inhRaw===10,{last:tr.inhLast,raw:tr.inhRaw});
  ok('继承任务使曲线上升（今日 > 昨日）',tr.inhRise===true);
  ok('窗口首日为 0（无历史）',tr.inhFlatBefore===true);
  ok('直挂同一任务不双计：last 仍 10 = qualRaw',tr.directLast===10&&tr.directRaw===10,{last:tr.directLast,raw:tr.directRaw});
  ok('习惯打卡不计分：last 仍 10',tr.habitLast===10,tr.habitLast);
  ok('习惯打卡不影响 qualRaw（仍 10）',tr.habitRaw===10,tr.habitRaw);
  ok('无日期存量：undated = 10',tr.undatedSum===10,tr.undatedSum);
  ok('无日期存量：qualRaw = 20（10 有日期 + 10 无日期）',tr.undatedRaw===20,tr.undatedRaw);
  ok('无日期存量：末点 = 20 = qualRaw',tr.undatedLast===20,tr.undatedLast);
  ok('无日期存量不产生日期突起（今日之前恒为 10）',tr.undatedFlatBeforeToday===true);
  ok('无日期存量：今日值 = 20',tr.undatedToday===20,tr.undatedToday);
  ok('窗口前（-40 天）计入起点：首日 = 20',tr.preWinStart===20,tr.preWinStart);
  ok('窗口前：末点 = 30 = qualRaw',tr.preWinLast===30&&tr.preWinRaw===30,{last:tr.preWinLast,raw:tr.preWinRaw});
  ok('窗口前：不重复计 undated（仍 10）',tr.preWinUndated===10,tr.preWinUndated);
  ok('窗口前：窗口内无突起（首日与昨日同为 20）',tr.preWinNoSpike===true);
  ok('days=1：dates 与 values 长度均 1',tr.oneLen===1&&tr.oneVals===1,{d:tr.oneLen,v:tr.oneVals});
  ok('days=1：last = qualRaw',tr.oneLast===tr.oneRaw,{last:tr.oneLast,raw:tr.oneRaw});
  ok('days=0：按默认 30 天（Number(0)||30 的兜底语义）',tr.zeroDefaultLen===30,tr.zeroDefaultLen);
  ok('days=-7：回落到 1 天',tr.negLen===1,tr.negLen);
  ok('趋势是纯派生（调用前后 JSON 一致）',tr.pure===true);
  ok('series 按 last 降序',tr.sortOk===true,tr.sortLasts);

  // ---------- ⑧ 门槛联动 ----------
  sec('⑧ 趋势×每日门槛：8 个仍计分 / 9 个当天不计分 / 删 1 条即恢复');
  ok('当天 8 条 pomodoro',tr.gCount8===8,tr.gCount8);
  ok('8 个：未超限',tr.gOver8===false,tr.gOver8);
  ok('8 个：qualRaw = 10（任务计入）',tr.gRaw8===10,tr.gRaw8);
  ok('8 个：趋势末点 = 10',tr.gTrend8===10,tr.gTrend8);
  ok('加到 9 条',tr.gCount9===9,tr.gCount9);
  ok('9 个：超限',tr.gOver9===true,tr.gOver9);
  ok('9 个：qualRaw = 0（当天完成不计分）',tr.gRaw9===0,tr.gRaw9);
  ok('9 个：趋势末点 = 0（曲线不上升）',tr.gTrend9===0,tr.gTrend9);
  ok('9 个：末点不高于前一日',tr.gTrendNotRise===true);
  ok('删掉 1 条 → 8 条',tr.gCountBack===8,tr.gCountBack);
  ok('删掉 1 条 → qualRaw 恢复 10',tr.gRawBack===10,tr.gRawBack);
  ok('删掉 1 条 → 趋势末点恢复 10',tr.gTrendBack===10,tr.gTrendBack);
  ok('删掉 1 条 → 曲线重新上升',tr.gTrendRiseBack===true);

  // ---------- ⑨ SVG ----------
  sec('⑨ SVG：720×240 / 5 网格 / 3 日期 / 每属性 1 polyline + 1 圆点 / 无 NaN');
  ok('每属性 1 条 polyline（2 属性 → 2 条）',sg.poly===2,sg.poly);
  ok('每属性 1 个 circle（2 属性 → 2 个）',sg.circle===2,sg.circle);
  ok('每属性 1 个 title（2 属性 → 2 个）',sg.title===2,sg.title);
  ok('5 条横向网格线',sg.grid===5,sg.grid);
  ok('Y 轴 5 刻度 + X 轴 3 日期 = 8 个 text',sg.texts===8,sg.texts);
  ok('viewBox = 0 0 720 240',sg.hasVB===true);
  ok('SVG 无 undefined / NaN / Infinity',(sg.bad||[]).length===0,sg.bad);
  ok('图例含两条属性名',sg.legendHasName===true);
  ok('title 内含「100 分」',String((sg.titleScores||[]).join('|')).indexOf('100 分')>=0,sg.titleScores);
  ok('title 内含「10 分」',String((sg.titleScores||[]).join('|')).indexOf('10 分')>=0,sg.titleScores);
  ok('无 undated 时不出现起点提示',sg.noUndatedHint===true);
  ok('末点圆点 cy 由 last 决定（100 → 14 · 10 → 190.4）',
    J(sg.circles)===J(sg.expCy),{got:sg.circles,want:sg.expCy});
  ok('折线末点 y 与圆点 cy 一致（同一 last 口径）',
    Array.isArray(sg.polyLast)&&sg.polyLast.length===2&&
    Math.abs(sg.polyLast[0]-sg.circles[0])<0.11&&Math.abs(sg.polyLast[1]-sg.circles[1])<0.11,
    {poly:sg.polyLast,circle:sg.circles});
  ok('有 undated 时提示「无完成日期的历史记录已计入起点」',sg.undatedHint===true);
  ok('全 0 时显示空态提示（不画折线）',sg.zeroHint===true);
  ok('全 0 时输出不含 svg',sg.zeroNoSvg===true);
  ok('无属性时 qualityHTML 早返回空态',sg.noAttrEmpty===true);
  ok('无属性时不渲染趋势块',sg.noAttrNoTrend===true);
  ok('超大值：qualRaw = 1000',sg.bigValue===1000,sg.bigValue);
  ok('超大值：轴上限 1000（出现 1000 刻度）',sg.bigTop===true);
  ok('超大值：四分之一刻度 250',sg.bigQuarter===true);
  ok('超大值：无 NaN/Infinity',(sg.bigBad||[]).length===0,sg.bigBad);
  ok('属性名含「<b>&"」→ 标签被转义（&lt;b&gt;）',sg.escEscaped===true);
  ok('属性名含「<b>」→ 不产生裸标签',sg.escNoRawTag===true);
  ok('属性名含引号 → 引号/& 被转义',sg.escQuot===true);
  ok('days=1 仍输出 svg',sg.day1HasSvg===true);
  ok('days=1 无 NaN',sg.day1NoBad===true);

  // ---------- ⑩ 页面接线 ----------
  sec('⑩ 页面接线：quality 趋势段 + 设置页「数值口径重算」预览→取消→确认');
  ok('quality/attrs 出现「历史趋势（近 30 天）」',ui.head===true);
  ok('quality 页 polyline 数 = 属性数',ui.poly===ui.qualCount,{poly:ui.poly,quals:ui.qualCount});
  ok('quality 页无脏标记',(ui.attrsBad||[]).length===0,ui.attrsBad);
  ok('设置页出现「数值口径重算」卡片',ui.cardShown===true);
  ok('未重算：只有「预览重算」按钮',ui.cardHasPreviewBtn===true);
  ok('未重算：无「确认写入」按钮',ui.cardNoApplyBtn===true);
  ok('卡片说明引用 QUAL_WEIGHT（任务 10 / 关卡 100）',
    String(ui.cardText||'').indexOf('任务 10')>=0&&String(ui.cardText||'').indexOf('关卡 100')>=0,ui.cardText);
  ok('卡片说明保留旧口径（任务 20 / 关卡 100 / 打卡 15）',
    String(ui.cardText||'').indexOf('任务 20')>=0&&String(ui.cardText||'').indexOf('打卡 15')>=0,ui.cardText);
  ok('预览：渲染表格',ui.pvHasTable===true);
  ok('预览表头 = 结局/属性/旧门槛/系数/新门槛/备注',
    J(ui.pvHeads)===J(['结局','属性','旧门槛','系数','新门槛','备注']),ui.pvHeads);
  ok('预览行 6 列（结局/属性/旧/系数/新/备注）',(ui.pvCells||[]).length===6,ui.pvCells);
  ok('预览行系数 = 0.50',ui.pvHasFactor===true);
  ok('预览行新门槛 = 15（30 × 0.5）',ui.pvHasNew===true,ui.pvCells);
  ok('预览不写阈值（仍 30）',ui.pvThUnchanged===true);
  ok('预览出现「预计解锁 N 个」提示',ui.pvHasAchieveHint===true);
  ok('预览出现「确认写入」按钮',ui.pvHasApplyBtn===true);
  ok('预览出现「取消」按钮',ui.pvHasCancelBtn===true);
  ok('预览卡片无脏标记',(ui.pvNoBad||[]).length===0,ui.pvNoBad);
  ok('取消：回到「预览重算」按钮',ui.cancelBtnBack===true);
  ok('取消：表格消失',ui.cancelNoTable===true);
  ok('取消：阈值仍 30',ui.cancelThUnchanged===true);
  ok('取消：marker 仍为空',ui.cancelMarker==='',ui.cancelMarker);
  ok('确认写入：阈值 30 → 15',ui.applyTh===true);
  ok('确认写入：marker = today',ui.applyMarkerToday===true,ui.applyMarker);
  ok('确认写入后卡片显示「已于 DATE 重算」',ui.appliedHint===true,ui.appliedText);
  ok('确认写入后无任何重算按钮',ui.appliedNoBtn===true);
  ok('确认写入后无预览表',ui.appliedNoTable===true);
  ok('确认写入后卡片无脏标记',(ui.appliedNoBad||[]).length===0,ui.appliedNoBad);
  ok('再次进入设置页：无按钮（幂等闸门在渲染层生效）',ui.reenterNoBtn===true);
  ok('再次进入设置页：仍显示「已于…」',ui.reenterHint===true);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
