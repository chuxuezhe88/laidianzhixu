// _qa/port8.js —— 主题标签体系无头回归 runner（三期建；【2026-10-16】task/action 卸载后重构）
// 覆盖：note 侧 tags 芯片挂/摘 + 反链渲染（笔记/收藏组）+ linkMatch 多值语义 + task/action 卸载守卫。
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
  '    dsList:dsList,dsFields:dsFields,openRecord:openRecord,setPage:setPage,',
  '    closeModal:closeModal,recTitle:recTitle};',
  '  window.__qaApi2={linkMatch:linkMatch,topicOpts:topicOpts};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port8_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port8probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.tag=safe(function(){return window.__port8probe.tagChipChecks()});',
  '      out.back=safe(function(){return window.__port8probe.backlinkChecks()});',
  '      out.unload=safe(function(){return window.__port8probe.taskActionUnloadChecks()});',
  '      out.gate=safe(function(){return window.__port8probe.gateChecks()});',
  '      out.sweep=safe(function(){return window.__port8probe.sweepChecks()});',
  '      out.clean=safe(function(){return window.__port8probe.cleanup()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port8_'+Date.now());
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
  ['tag','back','unload','gate','sweep','clean'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 主题挂载：笔记编辑器 tags 芯片 真实点击挂 / 摘');
  const tg=o.tag||{};
  ok('主题芯片已渲染（note.topicIds）',tg.chipFound===true);
  ok('初始未挂（无 on / 无 ✓）',tg.offInit===true);
  ok('点击后记录挂上主题',tg.added===true);
  ok('点击后芯片为 on',tg.onAfterAdd===true);
  ok('on 芯片带 ✓ 前缀',tg.checkMark===true);
  ok('再点一次即摘下',tg.removed===true);
  ok('摘下后芯片回到 off',tg.offAfterRemove===true);
  ok('编辑器无脏标记',(tg.panelBad||[]).length===0,tg.panelBad);

  sec('② 反链：主题「关联」区 笔记 / 收藏 两组 + 子标签过滤 + 多值命中');
  const bk=o.back||{};
  ok('探针标题非空（防退化假断言）',!!(bk.noteTitle&&bk.noteTitle!=='未命名'&&bk.collTitle&&bk.collTitle!=='未命名'),{n:bk.noteTitle,c:bk.collTitle});
  ok('关联区含「笔记」组',bk.hasNoteEdge===true);
  ok('关联区含「收藏」组',bk.hasCollEdge===true);
  ok('[2026-10-16] 关联区已无「任务」组',bk.noTaskEdge===true);
  ok('[2026-10-16] 关联区已无「行动」组',bk.noActionEdge===true);
  ok('[2026-10-16] 子标签条已无「任务」',bk.noTaskSubtab===true);
  ok('[2026-10-16] 子标签条已无「行动」',bk.noActionSubtab===true);
  ok('笔记组内列出挂着该主题的笔记',bk.showsNoteChild===true);
  ok('收藏组内列出挂着该主题的收藏',bk.showsCollChild===true);
  ok('主题编辑器无脏标记',(bk.panelBad||[]).length===0,bk.panelBad);
  ok('子标签「笔记」已渲染',bk.subtabFound===true);
  ok('点子标签后只显示笔记组',bk.subtabNoteOnly===true);
  ok('★ 多值命中：同一笔记在第二个主题的反链里也出现',bk.multiHitShowsNote===true);
  ok('第二主题不误显仅挂第一主题的收藏',bk.multiHitNoColl===true);
  ok('多值主题面板无脏标记',(bk.panelBad2||[]).length===0,bk.panelBad2);

  sec('③ task/action 卸载守卫：编辑器无主题芯片 + 页面无主题过滤条');
  const un=o.unload||{};
  ok('任务编辑器不再有主题芯片',un.taskNoChip===true);
  ok('任务编辑器无脏标记',(un.taskPanelBad||[]).length===0,un.taskPanelBad);
  ok('行动编辑器不再有主题芯片',un.actionNoChip===true);
  ok('行动编辑器无脏标记',(un.actionPanelBad||[]).length===0,un.actionPanelBad);
  ok('任务页过滤条恰 2 条（levelId/kind）',un.taskSelCount===2,un.taskSelKeys);
  ok('任务页无「主题」过滤条',un.taskNoTopicSel===true);
  ok('行动页恰 0 条过滤条（sel 已删）',un.actionSelCount===0,un.actionSelCount);
  ok('行动页无「主题」过滤条',un.actionNoTopicSel===true);
  ok('页面无脏标记',(un.bad||[]).length===0,un.bad);

  sec('④ 字段闸门回归：无该字段的视图不出过滤条');
  const gt=o.gate||{};
  ok('打卡视图（habitlog）不渲染过滤条',gt.logsSelects===0,gt.logsSelects);
  ok('打卡视图仍有内容',gt.logsHasRows===true);
  ok('习惯页只有 1 条过滤（levelId）',gt.habitsSelects===1,gt.habitsSelects);

  sec('⑤ 脏标记扫描');
  const sw=o.sweep||{};
  ok('主题编辑器无脏标记',(sw.topicBad||[]).length===0,sw.topicBad);
  ok('任务列表无脏标记',(sw.taskBad||[]).length===0,sw.taskBad);
  ok('今日视图无脏标记',(sw.actionBad||[]).length===0,sw.actionBad);

  sec('⑥ 清理');
  const cl=o.clean||{};
  ok('探针主题已移除',cl.topicsLeft===0,cl.topicsLeft);
  ok('列表无探针残留文本',cl.noProbeText===true);
  ok('清理后首页无脏标记',(cl.homeBad||[]).length===0,cl.homeBad);

  console.log('');
  console.log('===== 主题标签体系结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
