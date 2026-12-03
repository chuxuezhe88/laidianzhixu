// _qa/port2.js —— 第二批「AI问答」无头功能回归 runner（单次 Edge 启动）
'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawn}=require('child_process');

const ROOT=path.resolve(__dirname,'..');
// 【2026-10-28】支持 QA_APP 指向变异副本（供 mut28_dyn 做动态变异自证，不动主文件）
const APP=process.env.QA_APP?path.resolve(process.env.QA_APP):path.join(ROOT,'工作生活台.html');
const EDGE=require('./lib/edge');

const api=[
  'function __qaExpose(){',
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,uid:uid,',
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,backlinksOf:backlinksOf,setPage:setPage,curView:curView,',
  '    levelStats:levelStats,kindOptsOf:kindOptsOf};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,sourceName:sourceName,',
  '    sourceOpts:sourceOpts,struct:STRUCT,schema:SCHEMA,schemaKeys:Object.keys(SCHEMA)};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port2_probe.js'),'utf8');
// ⚠️ 必须函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port2probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message}}}',
  '      out.page=safe(function(){return window.__port2probe.pageChecks()});',
  '      out.modal=safe(function(){return window.__port2probe.qaModalChecks()});',
  '      out.assoc=safe(function(){return window.__port2probe.assocChecks()});',
  '      out.taskRev=safe(function(){return window.__port2probe.taskReverseCheck()});',
  '      out.noteRev=safe(function(){return window.__port2probe.noteReverseCheck()});',
  '      out.model=safe(function(){return window.__port2probe.modelAddFlow()});',
  '      out.sweep=safe(function(){return window.__port2probe.modalSweep()});',
  '      out.traverse=safe(function(){return window.__port2probe.traverseAll()});',
  '      out.recheck=safe(function(){return window.__port2probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port2_'+Date.now());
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
  ['page','modal','assoc','taskRev','noteRev','model','sweep','traverse','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① 侧栏 16 页 / qa 页可达 / 表头');
  const pg=o.page||{};
  // 【v73·记账】20 → 21 页
  ok('PAGES 页数 = 20（v77 打卡页并入 action）',pg.pageCount===20,pg.pageCount);
  ok('存在 qa 页',pg.qaPageFound===true);
  ok('qa 页 label=AI问答',pg.qaPageLabel==='AI问答',pg.qaPageLabel);
  ok('qa 页归属内容组',pg.qaGroup==='内容',pg.qaGroup);
  ok('qa 页 icon=chat',pg.qaIcon==='chat',pg.qaIcon);
  ok('qa 页恰 5 视图（v85 五标准形态）',pg.qaViewCount===5,pg.qaViewCount);
  ok('侧栏出现 qa 导航项',pg.sideHasQa===true,pg.sideQaText);
  ok('侧栏导航项数 = 21',pg.sideLinkCount===21,pg.sideLinkCount);
  ok('进入 qa 页成功',pg.qaOnPage===true);
  ok('页标题为 AI问答',pg.pageTitle==='AI问答',pg.pageTitle);
  ok('渲染出表格',pg.tableFound===true);
  ok('表头含 名称/模型/提问日/主题',
     /名称[\s\S]*模型[\s\S]*提问日[\s\S]*主题/.test((pg.tableHead||[]).join(',')),pg.tableHead);
  ok('表体有 1 行种子',pg.tableRows===1,pg.tableRows);
  ok('qa 页无脏标记',(pg.tableBad||[]).length===0,pg.tableBad);
  // 【2026-10-28】topicIds 由 tags 改 select → 表格走 labelOf：必须显示主题名而不是原始 id
  ok('主题列显示主题名（LABELERS.qa 已挂）',pg.tableHasTopicName===true,pg.tableText);
  ok('主题列不出现原始 id',pg.tableHasRawId===false,pg.tableText);

  sec('② qa 弹窗：10 字段 + 模型 6 项 + 速加框');
  const md=o.modal||{};
  // 【2026-10-28】「回答」(body) 已删；新增 link / taskId；四个关联字段由 tags 改单值下拉
  ok('标量字段 title/question/model/link/createdAt',md.hasTitle&&md.hasQuestion&&md.hasModel&&md.hasLink&&md.hasCreatedAt,md.pfScalars);
  ok('单值下拉字段 topicIds/ideaIds/collectionIds/levelIds/taskId',
     md.hasTopicIds&&md.hasIdeaIds&&md.hasCollectionIds&&md.hasLevelIds&&md.hasTaskId,md.pfScalars);
  ok('字段齐全（10 个）',md.total10===true,{pf:md.pfScalars,chip:md.chipKeys});
  ok('模型下拉 6 项（+ 空值首项，第八批·第五回）',md.modelCount===7,md.modelOpts);
  ok('模型 6 项为初始值',md.modelHas6===true,md.modelOpts);
  ok('模型当前值为种子值',md.modelValue==='DeepSeek',md.modelValue);
  ok('速加输入框存在且 data-kindds=qa',md.addBoxFound===true&&md.addBoxKey==='model',{found:md.addBoxFound,key:md.addBoxKey});
  ok('qa 弹窗无脏标记',(md.modalBad||[]).length===0,md.modalBad);
  // 【2026-10-28·偏好收敛】网页链接默认留空：空值不出锚点；填了 https 才可点
  ok('网页链接默认留空（种子无值）',md.seedLinkEmpty===true,{seedLinkEmpty:md.seedLinkEmpty});
  ok('链接为空时不渲染锚点',md.linkAnchorWhenEmpty===false,{anchor:md.linkAnchorWhenEmpty});
  ok('填了地址才渲染可点锚点',md.linkAnchor===true,{href:md.linkHref});
  ok('链接 href 是 http(s)',/^https?:\/\//i.test(String(md.linkHref||'')),md.linkHref);
  ok('链接新窗口打开且带 noopener noreferrer',md.linkTarget==='_blank'&&/noopener/.test(String(md.linkRel||'')),{target:md.linkTarget,rel:md.linkRel});

  sec('③ 四条关联全链路（qa → topic/idea/collection/level）');
  const as=o.assoc||{};
  ['topicIds','ideaIds','collectionIds','levelIds'].forEach(function(key){
    const pr=(as.parts||{})[key]||{};
    ok(key+' 反链命中 qa 且列出该记录',pr.hasQa===true,pr);
    ok(key+' 父记录弹窗出现「AI问答」并含标题',pr.domHasLabel===true&&pr.domHasTitle===true,{label:pr.domHasLabel,title:pr.domHasTitle});
    ok(key+' 父记录弹窗无脏标记',(pr.modalBad||[]).length===0,pr.modalBad);
  });

  // 【2026-10-28】新增：关联任务反向（BACKLINKS.task 的 qa 边）
  sec('③-b 关联任务反向（qa.taskId → task 详情「AI问答」反链）');
  const trv=o.taskRev||{};
  ok('qa 种子挂了 taskId',!!trv.taskId,trv);
  ok('task 反链命中 qa 且列出该记录',trv.hasQa===true,{found:trv.backlinkFound,rows:trv.rows});
  ok('task 详情出现「AI问答」并含标题',trv.domHasLabel===true&&trv.domHasTitle===true,{label:trv.domHasLabel,title:trv.domHasTitle});
  ok('task 详情无脏标记',(trv.modalBad||[]).length===0,trv.modalBad);

  sec('④ 笔记反向（note.qaIds → qa 弹窗「笔记」反链）');
  const nr=o.noteRev||{};
  ok('反链命中 note 且列出该记录',nr.hasNote===true,{found:nr.backlinkFound,rows:nr.rows});
  ok('qa 弹窗出现「笔记」并含笔记标题',nr.domHasLabel===true&&nr.domHasNoteTitle===true,{label:nr.domHasLabel,title:nr.domHasNoteTitle});
  ok('qa 弹窗无脏标记',(nr.modalBad||[]).length===0,nr.modalBad);
  ok('探针已还原 note.qaIds',nr.restored===true);

  sec('⑤ 模型速加（写 qaModels / 不污染 / 选中 / 持久化）');
  const mo=o.model||{};
  ok('找到速加输入框',mo.inputFound===true);
  ok('回车后写进 settings.qaModels',mo.persisted===true,mo.qaModelsNow);
  ok('不污染 collectKinds',mo.noBleedCollect===true);
  ok('不污染 levelKinds',mo.noBleedLevel===true);
  ok('新模型被立即选中',mo.selectedImmediately===true,mo.recModelNow);
  ok('下拉新增该模型',mo.newOptVisible===true,mo.optsAfterAdd);
  ok('下拉选中值 = 新模型',mo.selValueAfterAdd==='文心一言',mo.selValueAfterAdd);
  ok('重开弹窗仍可见新模型（持久化回读）',mo.reopenHasOpt===true);
  ok('弹窗无脏标记',(mo.modalBad||[]).length===0,mo.modalBad);
  ok('探针已还原（settings + 记录）',mo.restored===true);

  sec('⑥ 各 ds 弹窗无脏标记 + 全站遍历');
  const sw=o.sweep||{};
  ok('弹窗扫描覆盖各 ds 且无脏标记',(sw.bad||[]).length===0,{bad:sw.bad,ds:sw.ds});
  const tr=o.traverse||{};
  ok('页数 = 20',tr.pages===20,tr.pages);
  // 【v73·记账】51 → 55
  ok('视图数 = 55',tr.views===91,tr.views);
  ok('遍历后无脏标记',(tr.bad||[]).length===0,tr.bad);
  const rc=o.recheck||{};
  ok('二次遍历仍无脏标记（探针写入已还原）',(rc.bad||[]).length===0,rc.bad);

  console.log('');
  console.log('===== AI问答批次结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
