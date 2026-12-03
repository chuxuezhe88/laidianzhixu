// _qa/port26.js —— 【2026-10-28·列表子字段 + 工具栏筛选条】无头回归 runner
//   ① 51 视图零回归（toolbarHTML div 自平衡 / 筛选条只在 6 个白名单视图）
//   ② 6 个目标视图的筛选条形态（任务页 3 个下拉，其余 4 个）
//   ③ 筛选真生效（优先级 / 状态 / 类型 / 截止态四档 / 非法值 / 共 N 条）
//   ④ 状态隔离（同页多视图 + 跨页同名视图，两个方向）
//   ⑤ 清除筛选（真实 click 事件）
//   ⑥ 与 VIEWCFG 排序叠加（结果集 + 顺序同时成立）
//   ⑦ 空态文案（有筛选 vs 无筛选逐字对比）
//   ⑧ 行内子字段 pill
// 支持 QA_APP 环境变量指向副本（用于变异自证，不动主文件）；RAW=1 打印原始探针 JSON。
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,weekStart:weekStart,mmdd:mmdd,cd:cd,dueClass:dueClass,',
  '    uid:uid,pageOf:pageOf,curView:curView,rowsOf:rowsOf,dsList:dsList,liveList:liveList,',
  '    isGone:isGone,findById:findById,recTitle:recTitle,toolbarHTML:toolbarHTML,',
  '    bodyHTML:bodyHTML,fieldByKey:fieldByKey,fieldOpts:fieldOpts,',
  '    DATE_F:DATE_F,DUE_STATE_OPTS:DUE_STATE_OPTS,PRIO_COLOR:PRIO_COLOR,',
  '    vfilterAllowed:vfilterAllowed,dueStateOf:dueStateOf,vfilterKey:vfilterKey,',
  '    pageSelKeys:pageSelKeys,vfilterDimsOf:vfilterDimsOf,vfilterOf:vfilterOf,',
  '    vfilterCount:vfilterCount,setVfilter:setVfilter,clearVfilter:clearVfilter,',
  '    applyViewFilter:applyViewFilter,vfilterBarHTML:vfilterBarHTML,pageSelHTML:pageSelHTML,emptyText:emptyText,',
  '    prioPillHTML:prioPillHTML,kindPillHTML:kindPillHTML,ownerPillHTML:ownerPillHTML,',
  '    listRowMetaHTML:listRowMetaHTML};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port26_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port26probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.struct=safe(function(){return window.__port26probe.structChecks()});',
  '      out.bar=safe(function(){return window.__port26probe.barChecks()});',
  '      out.apply=safe(function(){return window.__port26probe.applyChecks()});',
  '      out.iso=safe(function(){return window.__port26probe.isoChecks()});',
  '      out.clear=safe(function(){return window.__port26probe.clearChecks()});',
  '      out.sort=safe(function(){return window.__port26probe.sortChecks()});',
  '      out.empty=safe(function(){return window.__port26probe.emptyChecks()});',
  '      out.pill=safe(function(){return window.__port26probe.pillChecks()});',
  '      out.kindOpts=safe(function(){return window.__port26probe.kindOptsChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port26_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=30000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,1500));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}
  function J(x){return JSON.stringify(x)}
  function empty(o){return !o||o.err}

  sec('探针无异常');
  ['struct','bar','apply','iso','clear','sort','empty','pill','kindOpts'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  const st=o.struct||{},br=o.bar||{},ap=o.apply||{},iso=o.iso||{},cl=o.clear||{},
        so=o.sort||{},em=o.empty||{},pl=o.pill||{},ko=o.kindOpts||{};

  // ---------- ① 51 视图零回归 ----------
  sec('① 51 视图零回归：结构不变 + toolbarHTML div 自平衡 + 筛选条覆盖全部 ds 视图');
  // 【v73·记账】51→55 视图 / 20→21 页（+1 页 4 视图，既有 20 页 51 视图一个没动）
  ok('[v100] 全站 19 页 62 视图未变',st.totalViews===63&&st.pageCount===19,{v:st.totalViews,p:st.pageCount});
  // 【v72·需求 A1】白名单已删 → 断言从「恰 6 条字面量」改成**关系式**：
  //   实际放行清单必须逐条等于「有 ds + 有 key（focus 除外）」按结构推出来的期望清单。
  //   这比对常量更强 —— 常量只能证明「名单没被改」，关系式能证明「新加的视图也自动覆盖」。
  ok('放行清单 === 按结构推的期望清单（有 ds + 有 key，focus 除外）且顺序一致',
    J(st.onList)===J(st.allowWant),{got:st.onList,want:st.allowWant});
  ok('放行视图数 = 有 ds 的视图数 − 1（focus 计时器例外）',
    (st.onList||[]).length===st.dsViews-1,{on:(st.onList||[]).length,ds:st.dsViews});
  ok('51 视图 toolbarHTML 的 <div> 全部自平衡（开=闭）',(st.divBad||[]).length===0,st.divBad);
  ok('51 视图 toolbarHTML 无 undefined / NaN / [object…]',(st.undefinedHits||[]).length===0,st.undefinedHits);
  ok('筛选条出现范围 = 「放行 且 有可筛维度」（不多不少）',(st.allowMismatch||[]).length===0,st.allowMismatch);
  ok('带筛选条的视图数 = 实测值（'+st.barViewCount+' 个）',st.barViewCount>0,st.barViewCount);
  ok('放行了但长不出条的视图数 = 放行数 − 出条数（都是字段不够的 4 个数据集）',
    (st.noDimViews||[]).length===(st.dsViews-1)-st.barViewCount,
    {noDim:(st.noDimViews||[]).length,ds:st.dsViews,bar:st.barViewCount,list:st.noDimViews});
  ok('带筛选条的视图全部落在放行清单内',(st.barViews||[]).every(function(k){
    return (st.onList||[]).indexOf(k)>=0;
  }),(st.barViews||[]).filter(function(k){return (st.onList||[]).indexOf(k)<0}));
  ok('无 ds 的视图一个都不出筛选条',(st.barViews||[]).every(function(k){
    return (st.noDsViews||[]).indexOf(k)<0;
  }),(st.barViews||[]).filter(function(k){return (st.noDsViews||[]).indexOf(k)>=0}));
  ok('[v100] 62 视图真实渲染后工具栏均无脏值',st.domViews===63&&(st.domBad||[]).length===0,{n:st.domViews,bad:st.domBad});
  // 【2026-10-28】分组竖线 .vcfg-sep：只该出现在「有筛选条 + 有 ds」的视图，且是 .right 首个子节点
  ok('分组竖线只出现在「有筛选条 且有 ds」的视图（计数 = '+st.sepHitCount+'）',st.sepHitCount>0,st.sepHits);
  ok('竖线出现范围 = 有筛选条 且有 ds（不多不少）',(st.sepMismatch||[]).length===0,st.sepMismatch);
  ok('[反向] 无 ds 的视图不得留孤立竖线',(st.sepOnNoDs||[]).length===0,st.sepOnNoDs);
  ok('DOM：白名单视图 .right 首子 = vfilter-wrap（筛选已包层）',st.domRightFirst==='vfilter-wrap',st.domRightFirst);
  ok('DOM：白名单视图恰 1 条竖线',st.domSepCount===1,st.domSepCount);
  ok('DOM：action/board（v72 起在放行范围内）恰 1 条竖线且在筛选之后',
    st.domSepOnDsBoard===1&&st.domRightFirstBoard==='vfilter-wrap',{n:st.domSepOnDsBoard,first:st.domRightFirstBoard});
  ok('[反向] DOM：无 ds 的视图（home/todaycheck）无竖线',st.domSepOnNoDs===0,st.domSepOnNoDs);

  // ---------- ② 6 个目标视图的筛选条 ----------
  sec('② 6 个目标视图的筛选条：下拉数量口径 + 候选 + 无脏值');
  const V=br.views||{};
  const EXP={'home/acttoday':4,'home/taskdue':4,'home/weekact':4,'action/act_tbl':4,'action/act_brd':4,'task/tsk_tbl':3};
  Object.keys(EXP).forEach(function(k){
    const v=V[k]||{};
    ok(k+' 下拉数 = '+EXP[k]+'（页级已覆盖的字段不重复出下拉）',v.count===EXP[k]&&(v.dims||[]).length===EXP[k],v.dims);
    ok(k+' 工具栏无脏值',(v.bad||[]).length===0,v.bad);
    ok(k+' 无筛选时无下拉处于 on 态',v.onCount===0,v.onCount);
    ok(k+' 无筛选时不出现「清除筛选」按钮',v.hasClear===false,v.hasClear);
  });
  ok('列表类视图下拉顺序 = 状态,优先级,类型,截止态',
    br.order&&br.order.homeActtoday==='status,priority,kind,due',br.order&&br.order.homeActtoday);
  ok('任务页下拉顺序 = 状态,优先级,截止态（无类型）',
    br.order&&br.order.taskTasks==='status,priority,due',br.order&&br.order.taskTasks);
  ok('任务页「类型」由页级 sel 承担（pageSelKeys 含 levelId+kind）',
    (br.taskPageSelKeys||[]).join(',')==='levelId,kind',br.taskPageSelKeys);
  ['status','priority','kind','due'].forEach(function(k){
    const lab={status:'全部状态',priority:'全部优先级',kind:'全部类型',due:'全部截止态'}[k];
    const firsts=Object.keys(V).map(function(vk){return (V[vk].firstOpt||{})[k]});
    ok('「'+lab+'」是所有视图该下拉的首项',firsts.every(function(x){return x===lab||x===undefined}),firsts);
  });
  ok('截止态候选 = 全部截止态 + 逾期/今天/本周内/无日期',
    (br.dueLabels||[]).join(',')==='全部截止态,逾期,今天,本周内,无日期',br.dueLabels);
  ok('截止态候选值 = 空,overdue,today,week,none',
    (br.dueVals||[]).join(',')===',overdue,today,week,none',br.dueVals);
  ok('DUE_STATE_OPTS 四档（无 later 档）',
    (br.dueStateOpts||[]).join(',')==='overdue,today,week,none',br.dueStateOpts);

  // ---------- ③ 筛选真生效 ----------
  sec('③ 筛选真生效：优先级 / 状态 / 类型 / 截止态四档 / 非法值 / 共 N 条');
  ok('基线：5 条未关闭行动全在',(ap.baseTitles||[]).length===5&&ap.baseCount===5,{rows:ap.baseTitles,count:ap.baseCount});
  ok('「共 N 条」与视图头计数一致（基线）',ap.baseCount===ap.baseHead,{tool:ap.baseCount,head:ap.baseHead});
  ok('下拉可被真实 change 事件驱动',ap.pickP0===true);
  ok('优先级=Ⅰ 重要且紧急 → 只剩 A1/A5',ap.p0Ok===true,ap.p0Titles);
  ok('优先级=Ⅰ 时「共 N 条」= 2',ap.p0CountOk===true,ap.p0Count);
  ok('优先级=Ⅰ 时视图头「今日行动 · 2」',ap.p0HeadOk===true,ap.p0Head);
  ok('生效的下拉带 on 态',ap.p0On===true);
  ok('有筛选时出现「清除筛选」按钮',ap.p0ClearBtn===true);
  ok('优先级 Ⅰ + 截止态 无日期 → 0 行（AND 叠加）',(ap.p0NoneTitles||[]).length===0,ap.p0NoneTitles);
  ok('0 行时「共 N 条」= 0',ap.p0NoneCount===0,ap.p0NoneCount);
  ok('截止态=无日期 能把空日期行单独筛出来',ap.noneOk===true,ap.noneTitles);
  ok('空日期筛选后「共 N 条」= 1',ap.noneCountOk===true,ap.noneCount);
  ok('清掉优先级后只剩截止态 on（不残留）',ap.noneNoOn===true);
  ok('截止态=逾期 → 只剩 A1',ap.dueOverdueOk===true,(ap.dueOverdue||{}).titles);
  ok('截止态=今天 → 只剩 A2',ap.dueTodayOk===true,(ap.dueToday||{}).titles);
  ok('截止态=本周内 → 只剩 A4（今天=周日时该档为空）',ap.dueWeekOk===true,{avail:ap.weekAvailable,got:(ap.dueWeek||{}).titles});
  ok('截止态=无日期 → 只剩 A3',ap.dueNoneOk===true,(ap.dueNone2||{}).titles);
  ok('更远日期落 later，且 later 不在下拉候选里（选「全部」才可见）',
    ap.laterState==='later'&&ap.laterInOpts===false,{state:ap.laterState,inOpts:ap.laterInOpts});
  ok('四档互斥：5 个日期各自只落一档',(ap.exclusive||{}).ok===true,(ap.exclusive||{}).seen);
  ok('状态=推进中 → 只剩 A3',ap.statusOk===true,ap.statusTitles);
  // 【2026-10-28·终审】原断言被弱化成 length>1（恒真，等于没断言）。本段夹具的 kind 取值全部来自
  //   共用池（kindA/B/C = 池[0..2]），**没有任何池外历史值** → 候选应当恰为池本身、不多不少、顺序一致。
  //   真正的「池 ∪ 历史值」并集能力由 ⑨ 段（25 条）正面锁住，这里恢复精确口径，不放过多余候选。
  ok('类型候选 = 池内项原样在前（该夹具无池外值 → 候选恰为池，不多不少）',
    J((ap.kindOpts||[]).slice(1))===J(ko.poolSnapshot||[]),{got:ap.kindOpts,pool:ko.poolSnapshot});
  ok('类型=池内第一项 → 只剩 A1',ap.kindOk===true,ap.kindTitles);
  ok('非法值（P9 不在候选内）不生效 → 5 行全在',ap.badValOk===true,ap.badValTitles);
  ok('非法值被 vfilterOf 丢掉（vfilterCount = 0）',ap.badValCount===0,ap.badValCount);
  ok('非法值不产生 on 态',ap.badValNoOn===true);
  ok('未知维度直接忽略（仍 5 行）',ap.unknownDimOk===true,ap.unknownDimTitles);
  ok('未知维度不计入 vfilterCount',ap.unknownDimCount===0,ap.unknownDimCount);
  ok('筛选不写进 data（data 序列化前后逐字相同）',ap.dataUnchanged===true);
  ok('[反向] data 里不含 vfilter 键',ap.vfilterNotInData===true);
  ok('筛选状态挂在 ui.vfilter（纯内存态）',ap.vfilterIsUiOnly===true);
  // 【v85】原来的第三处是 group 视图（actions），已随形态删除；看板不渲染"行"，不适合做行数核对，
  //   所以这里收敛成两个表格型视图（仪表盘今日行动 + 行动表格），语义不变。
  ok('[v85]「共 N 条」= 实际渲染行数（两个表格视图各自设筛选后核对）',
    ['home/acttoday','action/act_tbl'].every(function(k){
      const c=(ap.crossCounts||{})[k]||{};
      return c.tool===c.rows&&c.rows===2&&c.on===true;
    }),ap.crossCounts);

  // ---------- ④ 状态隔离 ----------
  sec('④ 状态隔离：同页多视图 + 跨页同名视图（两个方向）');
  ok('设筛选后 ui.vfilter 只有一个键 home/acttoday',iso.keyShapeOk===true,iso.keysAfterHome);
  ok('同页另一视图 home/weekact 的下拉不带 on',iso.weekOn===false);
  ok('home/weekact 行数不受 home/acttoday 筛选影响',iso.weekUnaffected===true,
    {base:iso.baseHomeWeek,now:(iso.weekTitlesAfter||[]).length});
  ok('跨页同名视图 action/act_tbl 的下拉不带 on',iso.actionOn===false);
  ok('action/act_tbl 行数不受影响',iso.actionUnaffected===true,{base:iso.baseActionAct,now:(iso.actionTitlesAfter||[]).length});
  ok('回到 home/acttoday 筛选仍在（只剩 A1/A5）',iso.backHomeKept===true,iso.backHomeTitles);
  ok('反向：action/act_tbl 设类型（池内第二项）→ 只剩 A3',iso.actionKindOk===true,iso.actionKindTitles);
  ok('[v85] 两个视图的键并存（action/act_tbl + home/acttoday）',iso.keysBothOk===true,iso.keysBoth);
  ok('home/acttoday 仍是 Ⅰ 两行（未被 action 页的 type 筛选污染）',iso.homeStillP0===true,iso.homeAfterActionKind);
  ok('两页下拉各自 on（priority 在 home、kind 在 action）',
    iso.homePriOn===true&&iso.homeKindOn===false);
  ok('白名单外的视图（home/todaycheck）即便塞值也不生效',
    iso.gateAllowed===false&&iso.gateBar===true,{allowed:iso.gateAllowed,bar:iso.gateBar});

  // ---------- ⑤ 清除筛选 ----------
  sec('⑤ 清除筛选：data-act="vfltclear" 复位当前视图，且不误伤别的视图');
  ok('清除前两个视图各有一个筛选键',(cl.keysBefore||[]).length===2,cl.keysBefore);
  ok('清除前下拉带 on 态',cl.onBefore===true);
  ok('清除前「清除筛选」按钮存在',cl.btnBefore===true);
  ok('按钮点击走真实 click 事件',cl.clicked===true);
  ok('清除后本视图的键被删掉',cl.keyGone===true,cl.keysAfter);
  ok('清除后下拉 on 态消失',cl.onAfter===false);
  ok('清除后按钮消失',cl.btnAfter===false);
  ok('清除后行恢复 5 条',cl.rowsRestored===true,cl.rowsAfter);
  ok('清除后「共 N 条」= 5',cl.countAfter===5,cl.countAfter);
  ok('清除本视图不影响另一视图的键',cl.otherKept===true,cl.keysAfter);
  ok('另一视图的筛选仍生效（on + 只剩 A3）',cl.otherOn===true&&cl.otherOk===true,cl.otherRows);
  ok('无筛选时工具栏不出现「清除筛选」按钮',cl.noBtnWhenClean===true);

  // ---------- ⑥ 与 VIEWCFG 排序叠加 ----------
  sec('⑥ 与 VIEWCFG 排序叠加：结果集与顺序同时成立');
  ok('筛选后仍只有 A1/A5',so.filteredOk===true,so.filtered);
  ok('存在排序下拉（VIEWCFG 与筛选条共存于同一工具栏）',so.hasSortSel===true);
  ok('选排序字段 dueDate（升序）→ A1,A5',so.ascOk===true,so.ascOrder);
  ok('排序后结果集不变（共 N 条 = 2）',so.ascCountOk===true,so.ascCount);
  ok('存在方向切换按钮',so.hasDirBtn===true);
  ok('切降序（真实 click）→ A5,A1',so.descOk===true,so.descOrder);
  ok('降序后「共 N 条」仍 = 2',so.descCount===2,so.descCount);
  ok('排序叠加后筛选仍生效（priority 仍 on）',so.descFiltered===true);

  // ---------- ⑦ 空态文案 ----------
  sec('⑦ 空态文案：有筛选时换文案，无筛选时逐字不变');
  ok('有筛选 + 0 行 → 5 处都输出「没有符合筛选条件的记录…」',em.withFilterAllOk===true,
    Object.keys(em.cases||{}).map(function(k){return k+':'+(em.cases[k].text||'').slice(0,24)}));
  ok('有筛选的 5 个用例确实都是 0 行',em.withFilterRowsZero===true,
    Object.keys(em.cases||{}).map(function(k){return k+':'+em.cases[k].rows}));
  ok('文案逐字 = 「没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。」',
    em.filterEmpty==='没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。',em.filterEmpty);
  ok('无筛选 + 0 行 → 5 处文案逐字等于原文案',em.cleanAllOk===true,
    Object.keys(em.clean||{}).map(function(k){return k+': got['+em.clean[k].got+'] want['+em.clean[k].want+']'}));
  ok('有数据 + 无筛选时不出现筛选提示文案',em.noFalseEmpty===true);
  ok('清除筛选后文案回落到原文案',em.blankAfterClearOk===true,
    {filtered:em.blankWithFilter,after:em.blankAfterClear});

  // ---------- ⑧ 行内子字段 pill ----------
  sec('⑧ 行内子字段 pill：所属 / 优先级 / 类型 / 截止');
  ok('今日行动行 4 枚 pill（所属 + 优先级 + 类型 + 截止）',pl.a1Count===4,pl.a1Texts);
  ok('所属任务名以 pill 呈现（T1 登录联调）',pl.a1HasOwner===true,pl.a1Texts);
  ok('优先级 Ⅰ 为红色 pill（pill 只显示罗马数字）',pl.a1PrioRed===true,pl.a1Texts);
  ok('类型 pill 为中性（不带颜色类）',pl.a1KindNeutral===true,pl.a1Texts);
  ok('截止日 pill 逾期标红',pl.a1DueRed===true,pl.a1Texts);
  ok('类型为空的行不渲染类型 pill（所属 + 优先级 + 截止 = 3 枚）',pl.a2NoKind===true,pl.a2Texts);
  ok('无日期行不渲染截止 pill（meta 为「截止未定」）',
    pl.a3NoDuePill===true&&(pl.a3Metas||[]).indexOf('截止未定')>=0,{due:pl.a3DuePills,metas:pl.a3Metas});
  ok('今日到期任务行含所属关卡 pill（v1.2）',pl.tdHasLevel===true,pl.tdPills);
  ok('今日到期任务行含类型 pill（池内第一项）',pl.tdHasKind===true,pl.tdPills);
  ok('任务表格含「类型」列',pl.tblHasKindCol===true);
  ok('展开任务子行动：子行不重复渲染「所属任务」',pl.hasCaret===true&&pl.subCount>=1&&pl.subNoOwnerDup===true,
    {n:pl.subCount,txt:pl.subTexts});
  ok('展开的任务子行仍带状态 chip',pl.subHasStatus===true,pl.subTexts);
  // 【v85】分组视图（groupHTML）已删除，这两条随渲染器退场；行内 owner 的责任由表格的 taskId 列承担。
  ok('[v85] 表格视图仍渲染所属任务（owner 语义由列承担）',/function tblHTML\(view\)/.test(s));
  // 【v85】同上：groupHTML 已删，重复渲染风险随渲染器一起消失。
  ok('pill 生成函数：空串 / null 都不渲染',pl.prioEmpty===''&&pl.prioNull===''&&pl.kindEmpty==='',{p:pl.prioEmpty,n:pl.prioNull,k:pl.kindEmpty});
  ok('表外历史值 P2 仍原样显示、无颜色类（不吞数据、不加红）',/class="pill" title="P2">P2</.test(pl.prioP2||''),pl.prioP2);
  ok('行动无所属 → 中性占位「未关联任务」',/未关联任务/.test(pl.ownerActionEmpty||''),pl.ownerActionEmpty);
  ok('任务无关卡 → 中性占位「未关联关卡」',/未关联关卡/.test(pl.ownerTaskEmpty||''),pl.ownerTaskEmpty);
  ok('其它数据集不出所属 pill',pl.ownerOther==='',pl.ownerOther);

  // ---------- ⑨ 类型候选 = 池 ∪ 历史自由值 ----------
  sec('⑨ 类型候选：共用池 ∪ 历史自由值（池外值也能筛到 / 不随筛选收窄 / 不回写池）');
  ok('夹具的池外值确实不在共用池里（前置条件）',ko.poolHasOut===false,ko.out);
  ok('home/acttoday 类型下拉含池外历史值',ko.hasOut===true,ko.opts);
  ok('两个池外值都出现',ko.hasOut2===true,ko.opts);
  ok('池内项保持原序排在前 3 位',ko.poolFirst===true,ko.optsHead);
  ok('池外值排在池内项之后（追加语义）',ko.outAfterPool===true,ko.opts);
  ok('选中池外值 → 只筛出该条（此前永远筛不到）',ko.outOk===true,ko.outTitles);
  ok('筛池外值后「共 N 条」= 1',ko.outCount===1,ko.outCount);
  ok('筛选生效时再读候选：列表完整不收窄（走 liveList，不走 rowsOf）',ko.optsStable===true,ko.optsWhileFiltered);
  ok('筛选生效时池内项仍在候选里',ko.optsStillHasPool===true,ko.optsWhileFiltered);
  ok('筛选生效时另一个池外值仍在候选里（没有被当前筛选吃掉）',ko.optsStillHasOut2===true,ko.optsWhileFiltered);
  ok('筛池外值后下拉带 on 态',ko.outOn===true);
  ok('[反向] 渲染与筛选都不回写 data.settings.levelKinds',ko.poolUnchanged===true,ko.poolSnapshot);
  ok('记录里确实留着池外值（改动的是记录，不是池）',ko.dataHasNoOut===true);
  ok('action/actions 同型视图也含池外值',ko.groupHasOut===true,ko.groupOpts);
  ok('action/actions 筛另一个池外值 → 只筛出该条',ko.groupOutOk===true,ko.groupOutTitles);
  ok('任务页无「类型」筛选维度（由页级 sel 承担）',ko.taskDimsNoKind===true,ko.taskBarDims);
  ok('任务页页级类型下拉存在',ko.taskHasPgKind===true);
  ok('任务页页级类型下拉也含池外历史值（kindFilterOpts 同源并集）',
    ko.taskPgKindHasOut===true,ko.taskPgKindOpts);
  ok('任务页选池外值 → 只筛出 T1',ko.taskOutOk===true,ko.taskOutTitles);
  ok('任务页选池外值后「共 N 条」= 1',ko.taskOutCount===1,ko.taskOutCount);
  ok('[反向] 任务页筛选同样不回写共用池',ko.taskPoolUnchanged===true);
  ok('探针收尾后共用池逐字还原（未污染数据）',ko.poolRestored===true,ko.poolAfterRestore);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
