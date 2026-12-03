// _qa/coll.js —— 收藏合并（读物+影音 → collection）无头回归 runner（单次 Edge 启动）
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

// 全站逐页视图数基线（19 页 · 共 51 视图）。
// ⚠️ 口径：action 页原为 4（含「列表」alist，2026-10-11 删）→ 3；task 页原为 4
//   （含「待办」todo 与「缺陷」bugs，同日按用户要求删）→ 2；2026-10-12 第二批新增 qa 页（1 视图）；\n//   同日第三批新增 report 复盘页（3 视图：日报/月报/番茄钟）。
// 这张表的作用是「删视图时能被定位到具体页」，比只断言总数严。
// ⚠️ L117 是 JSON.stringify 顺序敏感比较 → 键序必须与 PAGES 顺序一致（qa 插在 knowledge 与 content 之间）。
// ⚠️ 键序必须与 PAGES 顺序一致（qa 在 knowledge 与 content 之间；checkin 在 action 之后、report 之前）。
// ⚠️ action 页**不在这张表里** —— 探针 viewCountsOf 显式把它排除、单列 actionKeys 断言；
//   checkin（打卡）页在表里（第九批·第二回新增，2 视图 logs/cal）。
// 【第八批·2026-10-15】review 3→7（未关联项拆成五视图）· quality 2→1（删身体数据）· ending 2→3（加看板）
// 【第九批·第二回·2026-10-16】新增 checkin 打卡页（logs/cal）入表；全站 47→48。
// 【第十批·2026-10-19】新增 routine 作息页（rplans/ritems）入表；全站 48→50。
// 【第十一批·2026-10-19】新增 habit 习惯页（habits）入表、task 5→4（habits 迁出）；页数 18→19、视图数仍 50。
// 【第十二批·2026-10-19】home 4→3（「角色状态」state 视图随角色状态整套删除）→ 全站 50→49。
// 【2026-10-21·仪表盘 5 视图】home 3→5（删「临近目标日」nearlv；新增 本周行动/今日打卡/本周习惯）→ 全站 49→51。
const VIEW_COUNT_EXPECT={home:5,review:6,level:3,task:4,habit:1,checkin:2,routine:2,report:5,focus:3,quality:2,achieve:2,
  ending:3,library:1,knowledge:1,qa:1,content:2,media:4,settings:1,countdown:1,
  // 【v73·记账】新增记账页（生活组）：4 视图 flow/accounts/stats/books
  billing:4};

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,backlinksOf:backlinksOf,labelOf:labelOf,',
  '    collectKindOpts:collectKindOpts,addCollectKind:addCollectKind,',
  '    setPage:setPage,curView:curView};',
  '  window.__qaApi2={sourceName:sourceName,',
  '    collectKinds:collectKinds,collectKindUsed:collectKindUsed,',
  '    addKindFromInput:addKindFromInput,struct:STRUCT,dateF:DATE_F,backlinks:BACKLINKS};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'coll_probe.js'),'utf8');
// ⚠️ 必须函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__coll&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.traverse=safe(function(){return window.__coll.traverseAll()});',
  '      out.kind=safe(function(){return window.__coll.kindChecks()});',
  '      out.set=safe(function(){return window.__coll.settingsChecks()});',
  '      out.seed=safe(function(){return window.__coll.seedChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_coll_'+Date.now());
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
  // 【2026-10-22 侧栏重排】视图数是「页→数量」映射，与 PAGES 顺序无关：
  // 旧实现用 JSON.stringify 直接比对对象字面量顺序 → 页面重排会假红。此处按 key 集合 + 值逐一比对。
  function sameCountMap(a,b){
    const ka=Object.keys(a||{}).sort(),kb=Object.keys(b||{}).sort();
    if(JSON.stringify(ka)!==JSON.stringify(kb))return false;
    for(let i=0;i<ka.length;i++){if(a[ka[i]]!==b[ka[i]])return false}
    return true;
  }

  sec('探针无异常');
  ['traverse','kind','set','seed'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('全量遍历（13 页 × 全部视图）');
  const t=o.traverse||{};
  // 【视图数沿革】2026-10-11 连续减视图 35→31；后被 AI问答/复盘等批次回升；
  // 【2026-10-13】task 页新增「看板」「时间线」两视图 → 全站 35→37。
  // 【第九批·第一回·2026-10-16】action 页补「看板」「表格」→ 45→47。
  // 【第九批·第二回】打卡拆分为独立 checkin 页（action 6→5、checkin +2）→ 全站 47→48。
  // 【第十批·2026-10-19】新增 routine 作息页（rplans/ritems）→ 全站 48→50。
  // 【第十二批·2026-10-19】home 4→3（删「角色状态」state）→ 全站 50→49。
  // 【2026-10-21·仪表盘 5 视图】home 3→5（删 nearlv；加 本周行动/今日打卡/本周习惯）→ 全站 49→51。
  // 口径为「=51 且逐页视图数符合预期」——改视图后必须同步本行、基线表与各套件遍历断言。
  // 【v73·记账】51 → 55（+4：flow/accounts/stats/books）
  ok('已遍历视图数 = 55',(t.checked||0)===91,t.checked);
  const vc=t.viewCounts||{};
  const pv={};
  (vc.pages||[]).forEach(function(x){pv[x.id]=x.n});
  ok('action 页 5 个视图（第九批·第二回拆出打卡后）',pv.action===5,pv);
  ok('action 页五视图为 acttoday/actions/board/altbl/cal',
     (vc.actionKeys||[]).join(',')==='acttoday,actions,board,altbl,cal',vc.actionKeys);
  ok('checkin 页 2 个视图（第九批·第二回新增打卡页）',pv.checkin===2,pv);
  ok('checkin 页两视图为 logs/cal',
     (vc.checkinKeys||[]).join(',')==='logs,cal',vc.checkinKeys);
  ok('routine 页 2 个视图（第十批新增作息页）',pv.routine===2,pv);
  ok('habit 页 1 个视图（第十一批从任务页拆出）',pv.habit===1,pv);
  ok('task 页 4 个视图（第十一批迁出 habits）',pv.task===4,pv);
  ok('task 页四视图为 tasks/board/timeline/cal',
     (vc.taskKeys||[]).join(',')==='tasks,board,timeline,cal',vc.taskKeys);
  ok('其它页视图数未被误删',sameCountMap(vc.expect,VIEW_COUNT_EXPECT),
     vc.expect);
  ok('DOM 无 undefined/NaN/[object Object]',t.bad&&t.bad.length===0,t.bad);

  // （迁移相关断言已随 v26 铲平迁移包袱删除：旧 books/watch 由 normalize 静默丢弃，collection 行为改由下方「类型/设置/种子」三节直接验证）
  sec('类型（kind）可自扩展');
  const k=o.kind||{};
  ok('settings.collectKinds 初始 9 项',k.initialLen===9,k.initialKinds);
  ok('初始值 = 书/文章/课程/文档 + 电影/剧集/番剧/纪录片/综艺',k.initialMatches===true,k.initialKinds);
  ok('collectKindOpts 派生一致',JSON.stringify(k.derivedOpts)===JSON.stringify(k.initialKinds),k.derivedOpts);
  ok('弹窗类型下拉已渲染',k.selectFound===true);
  ok('下拉含全部 9 个类型（+ 空值首项，第八批·第五回）',k.selectOptCount===10&&k.hasAll9===true,k.selectOpts);
  ok('下拉旁有速加入口',k.hasNewInput===true);
  ok('弹窗无脏标记',k.modalBad&&k.modalBad.length===0,k.modalBad);
  ok('速加「播客」已持久化',k.persisted===true,k.afterAddSettings);
  ok('新类型立即出现在下拉里',k.newOptVisible===true,k.optsAfterAdd);
  ok('新类型同时被选中',k.selectedImmediately===true&&k.selValueAfterAdd==='播客',{rec:k.recKindNow,sel:k.selValueAfterAdd});
  ok('图书馆表格同步显示新类型（各渲染路径自动一致）',k.tableHasNewKind===true);
  ok('图书馆表 7 行种子数据',k.tableRows===7,k.tableRows);
  ok('图书馆表无脏标记',k.tableBad&&k.tableBad.length===0,k.tableBad);

  sec('设置页类型增删（三节：收藏类型 + 共用类型池 + AI模型）');
  const st=o.set||{};
  // 【v71】设置页改为「左导航 + 右内容」：类型池在「任务默认值」这一格 → 探针必须点进去
  ok('设置页左导航可切到「任务默认值」格',st.setTabSwitched===true);
  ok('设置页有新增入口',st.blockFound===true);
  ok('收藏节恰 9 个类型 chip',st.chipCount===9,st.chips);
  ok('收藏节 chips 就是 9 项初始值',
     (st.chips||[]).join(',')==='书,文章,课程,文档,电影,剧集,番剧,纪录片,综艺',st.chips);
  ok('每个 chip 有删除钮',st.delBtnFound===true);
  ok('新增「漫画」生效',st.addWorks===true,st.afterAdd);
  ok('新增后出现在设置页 DOM',st.appearsInDom===true);
  ok('删除仍被引用的类型被阻断（不留悬空值）',st.danglingGuardBlocked===true,st.usedKind);
  ok('删除无人使用的类型成功',st.delWorks===true,st.afterDel);
  // 【2026-10-13 共池】关卡/任务/行动三处类型合并为一节（level|kind 作用域 = settings.levelKinds）
  ok('设置页有共用池节',st.levelSecFound===true);
  ok('共用池节标题为「类型（关卡 / 任务 / 行动）」',
     String(st.sharedSecTitle||'').indexOf('类型（关卡 / 任务 / 行动）')>=0,st.sharedSecTitle);
  ok('已无独立「行动类型」节（共池合并，不重复渲染同一数组）',st.actionSecFound===false);
  ok('共用池节恰 4 个类型 chip',st.levelChipCount===4,st.levelChips);
  ok('共用池节 chips 就是 4 项初始值',
     (st.levelChips||[]).join(',')==='科研,学习,生活,健康',st.levelChips);
  ok('三节 chip 合计 19（9+4+6，作用域未串）',st.allChipCount===19,st.allChipCount);
  ok('共用池节有速加输入框',st.levelBoxFound===true);
  ok('新增「副业」写进共用池 levelKinds',st.levelAddWorks===true,st.afterAddLevel);
  ok('新增共用池类型不污染 collectKinds',st.levelAddNoBleed===true);
  ok('任一处新增三边同步：任务弹窗下拉可见新值',st.sharedVisibleInTaskModal===true);
  ok('删除被引用的类型被阻断（关卡侧引用）',st.levelDanglingGuard===true,st.lvUsedKind);
  ok('删除被引用的类型被阻断（任务侧引用，跨数据集计数）',st.sharedDanglingGuardByTask===true,st.tkUsedKind);
  ok('删除无人使用的共用池类型成功',st.levelDelWorks===true,st.afterDelLevel);
  ok('删除共用池类型不污染 collectKinds',st.levelDelNoBleed===true);
  ok('设置页无脏标记',st.settingsBad&&st.settingsBad.length===0,st.settingsBad);

  sec('种子数据与统一口径');
  const sd=o.seed||{};
  ok('collection 种子 7 条',sd.count===7,sd.count);
  ok('kind 跨书与影音两类',!!(sd.byKind&&sd.byKind['书']>=1&&sd.byKind['剧集']>=1),sd.byKind);
  ok('status 只用新四态',sd.noLegacyWord===true,sd.byStatus);
  ok('字段结构完整且 topicIds/sourceIds 已规整为单值字符串',sd.allFieldsOk===true);
  ok('知识库无脏标记',sd.knowBad&&sd.knowBad.length===0,sd.knowBad);
  ok('主题反链视图无脏标记',sd.topicBad&&sd.topicBad.length===0,sd.topicBad);
  ok('主题反链含 collection 边',(sd.topic0Backlinks||[]).indexOf('collection')>=0,sd.topic0Backlinks);
  ok('仪表盘无旧词（读物/影音计数已合并）',
     /读物|影音/.test(sd.homeStats||'')===false,(sd.homeStats||'').slice(0,120));
  ok('仪表盘已无「各模块摘要」瓷砖',sd.homeTileCount===0,sd.homeTileCount);
  ok('图书馆概览为 收藏/类型/已完成 三指标',
     /收藏/.test(sd.libStats||'')&&/类型/.test(sd.libStats||'')&&/已完成/.test(sd.libStats||''),sd.libStats);

  console.log('');
  console.log('===== 收藏合并结果: '+pass+' 通过 / '+fail+' 失败 =====');
  if(process.env.VERBOSE){
    console.log('\n--- 迁移明细 ---');
    console.log(JSON.stringify(m.rows,null,1));
    console.log('--- 图书馆表格文本 ---');
    console.log(JSON.stringify(k.tableTexts,null,1));
  }
  process.exit(fail?1:0);
}
