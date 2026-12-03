// _qa/port1.js —— Notion 移植·第一批（加字段/加边）无头功能回归 runner（单次 Edge 启动）
// 口径：只覆盖本批新增字段/边/列的**运行时可见性**，不重复 data.js 的静态断言。
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,backlinksOf:backlinksOf,setPage:setPage,curView:curView,',
  '    levelStats:levelStats};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,sourceName:sourceName,',
  '    sourceOpts:sourceOpts,struct:STRUCT};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port1_probe.js'),'utf8');
// ⚠️ 必须函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY.md 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port1probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message}}}',
  '      out.traverse=safe(function(){return window.__port1probe.traverseAll()});',
  '      out.level=safe(function(){return window.__port1probe.levelModal()});',
  '      out.collection=safe(function(){return window.__port1probe.collectionModal()});',
  '      out.note=safe(function(){return window.__port1probe.noteModal()});',
  '      out.topic=safe(function(){return window.__port1probe.topicModal()});',
  '      out.other=safe(function(){return window.__port1probe.otherModals()});',
  '      out.write=safe(function(){return window.__port1probe.writeabilityCheck()});',
  '      out.bl=safe(function(){return window.__port1probe.backlinkChecks()});',
  '      out.cfg=safe(function(){return window.__port1probe.viewCfgChecks()});',
  '      out.lvKind=safe(function(){return window.__port1probe.levelKindAddFlow()});',
  '      out.colKind=safe(function(){return window.__port1probe.collectionKindRegression()});',
  '      out.orphan=safe(function(){return window.__port1probe.orphanChecks()});',
  '      out.recheck=safe(function(){return window.__port1probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port1_'+Date.now());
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
  ['traverse','level','collection','note','topic','other','write','bl','cfg','lvKind','colKind','orphan','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① 全站遍历 20 页 × 51 视图（含新字段渲染）');
  const tr=o.traverse||{};
  // 【v73·记账】20 → 21 页
  ok('页数 = 21',tr.pages===21,tr.pages);
  // 【v73·记账】51 → 55
  ok('视图数 = 55',tr.views===91,tr.views);
  ok('遍历后无脏标记',(tr.bad||[]).length===0,tr.bad);
  const rc=o.recheck||{};
  ok('二次遍历仍无脏标记（写入探针已还原）',(rc.bad||[]).length===0,rc.bad);

  sec('② A. level 弹窗：priority / kind / achievedAt');
  const lv=o.level||{};
  ok('level 弹窗含 priority',lv.priority===true,lv.pfList);
  ok('level 弹窗含 kind',lv.kind===true,lv.pfList);
  ok('level 弹窗含 achievedAt',lv.achievedAt===true,lv.pfList);
  ok('原有字段未丢（name/qualityId）',lv.name===true&&lv.qualityId===true,lv.pfList);
  ok('priority 排在 status 之后',lv.priorityIsAfterStatus===true,lv.pfList);
  ok('kind 排在 priority 之后',lv.kindIsAfterPriority===true,lv.pfList);
  ok('achievedAt 排在 note 之前',lv.achievedBeforeNote===true,lv.pfList);
  ok('level 弹窗无脏标记',(lv.bad||[]).length===0,lv.bad);

  sec('③ A. collection 弹窗：author / year / url / taskIds / ideaIds');
  const co=o.collection||{};
  ok('collection 弹窗含 author',co.author===true,co.allPf);
  ok('collection 弹窗含 year',co.year===true,co.allPf);
  ok('collection 弹窗含 url',co.url===true,co.allPf);
  // 【2026-10-16】taskIds/ideaIds/sourceIds 已改单选（tags → select）
  ok('collection 弹窗含 taskIds（select）',co.taskIds===true,co.allPf);
  ok('collection 弹窗含 ideaIds（select）',co.ideaIds===true,co.allPf);
  ok('taskIds/ideaIds 为下拉而非芯片',co.taskChipCount===0&&co.ideaChipCount===0,{t:co.taskChipCount,i:co.ideaChipCount});
  ok('未误伤 sourceIds（仍在且为下拉）',co.sourceIdsStill===true&&co.sourceChipCount===0,{p:co.allPf,c:co.sourceChipCount});
  ok('对照：refIds 被引文献仍是芯片（tags 未动）',co.refChipStill===true,co.allChips);
  ok('collection 弹窗无脏标记',(co.bad||[]).length===0,co.bad);

  sec('③ A. note 弹窗：ideaIds');
  const no=o.note||{};
  ok('note 弹窗含 ideaIds（tags）',no.ideaIds===true,no.allChips);
  ok('未误伤 note.sourceIds',no.sourceIdsStill===true,no.allChips);
  ok('note 弹窗无脏标记',(no.bad||[]).length===0,no.bad);

  sec('③ A. topic 弹窗：createdAt');
  const tp=o.topic||{};
  ok('topic 弹窗含 createdAt',tp.createdAt===true,tp.allPf);
  ok('topic 弹窗无脏标记',(tp.bad||[]).length===0,tp.bad);

  sec('③ A. task / action / ending 新字段');
  const ot=o.other||{};
  ok('task 弹窗含 completedAt',ot.taskCompletedAt===true,ot.taskBad);
  ok('action 弹窗含 completedAt',ot.actionCompletedAt===true,ot.actionBad);
  ok('ending 弹窗含 priority',ot.endingPriority===true,ot.endingBad);
  ok('ending 弹窗含 achievedAt',ot.endingAchievedAt===true,ot.endingBad);

  sec('④ 新字段可写且可还原');
  const wr=o.write||{};
  ok('level.priority 可写',wr.wrote===true);
  ok('写后可还原',wr.restored===true);
  ok('写入未破坏派生（levelStats 可用）',wr.statsOk===true,wr.statsErr);

  sec('⑤ C. BACKLINKS 新边 + 真实反链命中');
  const bl=o.bl||{};
  ok('BACKLINKS.task 有 collection 边',bl.taskHasCollection===true);
  ok('BACKLINKS.idea 有 note 边',bl.ideaHasNote===true);
  ok('BACKLINKS.idea 有 collection 边',bl.ideaHasCollection===true);
  ok('BACKLINKS.idea 保留 mplan 边',bl.ideaHasMplan===true);
  ok('真查：task 反链命中 collection',bl.taskBacklinkHit===true,bl.taskBacklinkLabels);
  ok('task 反链标签为「关联收藏」',bl.taskBacklinkLabels&&bl.taskBacklinkLabels['关联收藏']===1,bl.taskBacklinkLabels);
  ok('探针写入已还原',bl.restored===true);
  ok('真查：idea 反链命中 note',bl.ideaNoteHit===true);
  ok('idea 探针写入已还原',bl.ideaRestored===true);

  sec('⑥ D. 视图列/extra 配置');
  const cfg=o.cfg||{};
  ok('level/list cols 含 priority',cfg.levelHasPriority===true,cfg.levelListCols);
  ok('library/all cols 含 author',cfg.libraryHasAuthor===true,cfg.libraryAllCols);
  ok('library/all cols 含 year',cfg.libraryHasYear===true,cfg.libraryAllCols);
  ok('ending/list cols 含 priority',cfg.endingHasPriority===true,cfg.endingListCols);
  ok('level/list extra 含「剩余时间」',cfg.levelListHasRemain===true);
  ok('task/tasks extra 含「倒计时」',cfg.taskHasCountdown===true);
  ok('「剩余时间」取值不抛',cfg.remainThrew===null,cfg.remainThrew);
  ok('「倒计时」取值不抛',cfg.countdownThrew===null,cfg.countdownThrew);
  ok('level/board 白名单含 priority',cfg.whitelistHasPriority===true,cfg.boardWhitelist);
  ok('level/board 白名单含 kind',cfg.whitelistHasKind===true,cfg.boardWhitelist);
  ok('level/board 白名单含 achievedAt',cfg.whitelistHasAchievedAt===true,cfg.boardWhitelist);

  sec('⑦ level「类型」可自增（用户确认：科研/学习/生活/健康 + 自主添加）');
  ok('kind 下拉含 4 项初始值',lv.kindHas4===true,lv.kindOpts);
  ok('kind 下拉不再含旧字面量（关卡/事件）',lv.kindNoOldLiteral===true,lv.kindOpts);
  ok('弹窗有类型速加输入框',lv.kindAddBoxFound===true);
  ok('速加输入框带 data-kindds="level"',lv.kindAddBoxDs==='level',lv.kindAddBoxDs);

  sec('⑦b level 类型速加全链路（输入→回车→落库→选中→下拉出现→还原）');
  const lk=o.lvKind||{};
  ok('找到速加输入框',lk.inputFound===true);
  ok('回车后写进 settings.levelKinds',lk.persisted===true,lk.levelKindsNow);
  ok('不污染 collectKinds（作用域正确）',lk.noBleedToCollect===true);
  ok('新类型被立即选中为该记录的值',lk.selectedImmediately===true,lk.recKindNow);
  ok('下拉新增该项',lk.newOptVisible===true,lk.optsAfterAdd);
  ok('下拉选中值 = 新类型',lk.selValueAfterAdd==='副业',lk.selValueAfterAdd);
  ok('保存后仍在',lk.stillAfterSave===true);
  ok('弹窗无脏标记',(lk.modalBad||[]).length===0,lk.modalBad);
  ok('探针已还原（settings + 记录）',lk.restored===true);

  sec('⑦c collection.kind 原路径回归（通用化未破坏收藏类型）');
  const ck=o.colKind||{};
  ok('collection kind 下拉含原 9 项',ck.has9===true,ck.opts);
  ok('collection 速加框仍在',ck.addBoxFound===true);
  ok('collection 速加框带 data-kindds="collection"',ck.addBoxDs==='collection',ck.addBoxDs);

  sec('⑧ 孤儿值保护（记录 kind 不在选项表内 → 追加真 option 并选中，其余选项完好）');
  function orphanSec(label,R){
    ok(label+' 基线下拉存在',Array.isArray(R&&R.base)&&R.base.length>0,R&&R.base);
    ok(label+' 孤儿场景选项数 = 基线 + 1',R.grewByOne===true,{base:R.baseCount,orphan:R.orphanCount});
    ok(label+' 基线选项逐项保序保留（首项未被顶替）',R.basePreserved===true,R.orphan);
    ok(label+' 基线选项**文字**也逐项保留',R.baseLabelsPreserved===true,null);
    ok(label+' 首项 value 未被顶成孤儿值',R.firstNotClobbered===true,R.firstValue);
    ok(label+' 孤儿值被选中',R.orphanSelected===true,R.selValue);
    ok(label+' 孤儿值是追加的末项',R.orphanIsLast===true,R.lastValue);
    ok(label+' 弹窗无脏标记',(R.modalBad||[]).length===0,R.modalBad);
    ok(label+' 探针已还原',R.restored===true);
  }
  const orph=o.orphan||{};
  ok('orphan 段无异常',!(orph.err),orph.err);
  orphanSec('level.kind',orph.level||{});
  orphanSec('collection.kind',orph.collection||{});

  console.log('');
  console.log('===== Notion 第一批移植结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
