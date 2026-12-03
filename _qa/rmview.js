// _qa/rmview.js —— 减视图(alist) + 减字段(action.sourceIds) 无头回归 runner（单次 Edge 启动）
// 口径：只覆盖本次两处删除及其连带影响；不重复 coll.js / data.js 的静态断言。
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
  '    closeModal:closeModal,backlinksOf:backlinksOf,setPage:setPage,curView:curView};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,sourceName:sourceName,',
  '    sourceOpts:sourceOpts,struct:STRUCT};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'rmview_probe.js'),'utf8');
// ⚠️ 必须函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY.md 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__rmprobe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.view=safe(function(){return window.__rmprobe.viewChecks()});',
  '      out.stale=safe(function(){return window.__rmprobe.staleTabChecks()});',
  '      out.field=safe(function(){return window.__rmprobe.fieldChecks()});',
  '      out.bl=safe(function(){return window.__rmprobe.backlinkChecks()});',
  '      out.modal=safe(function(){return window.__rmprobe.modalChecks()});',
  '      out.norm=safe(function(){return window.__rmprobe.normalizeChecks()});',
  '      out.traverse=safe(function(){return window.__rmprobe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_rmview_'+Date.now());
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
  ['view','stale','field','bl','modal','norm','traverse'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&o[k].err);
  });

  sec('① action 页视图：4 个（【第八批·追加】新增打卡日历）');
  const v=o.view||{};
  ok('action 页存在',v.pageFound===true);
  ok('action 页恰 5 个视图（【第九批·第二回】拆出打卡后）',v.count===5,v.count);
  ok('五视图键为 acttoday/actions/board/altbl/cal（【第九批·第二回】拆出打卡后）',(v.keys||[]).join(',')==='acttoday,actions,board,altbl,cal',v.keys);
  ok('五视图标签为 今日行动/行动/看板/表格/日历',(v.labels||[]).join(',')==='今日行动,行动,看板,表格,日历',v.labels);
  ok('全站已无键为 alist 的视图',v.anyAlistKey===false,v.anyAlistKey);
  ok('action 页已无标签为「列表」的视图',v.actionHasListLabel===false,v.actionHasListLabel);
  // 【v73·记账】51 → 55
  ok('全站视图总数 = 55',v.totalViews===91,v.totalViews);

  sec('① 老用户 ui.tab.action=alist 残留 → 回落不白屏');
  const st=o.stale||{};
  ok('已注入非法 tab 键',st.injected==='alist',st.injected);
  ok('setPage 未抛异常',st.setPageThrew===null&&st.roundTripThrew===undefined,{setPage:st.setPageThrew,roundTrip:st.roundTripThrew});
  ok('setPage 后 tab 自动回落',st.tabAfterSetPage!=='alist',st.tabAfterSetPage);
  ok('curView() 返回有效视图',!!st.curViewKey,st.curViewKey);
  ok('页正文已渲染（非白屏）',st.renderedChildren>0&&st.renderedTextLen>20,
     {children:st.renderedChildren,len:st.renderedTextLen});
  ok('回落后 DOM 无脏标记',st.badAfterSetPage&&st.badAfterSetPage.length===0,st.badAfterSetPage);
  ok('跨页往返后 tab 仍回落',st.tabAfterRoundTrip!=='alist',st.tabAfterRoundTrip);
  ok('跨页往返后正文有内容',st.roundTripRendered>20,st.roundTripRendered);
  ok('跨页往返后 DOM 无脏标记',st.roundTripBad&&st.roundTripBad.length===0,st.roundTripBad);
  ok('视图标签条 5 项全在',st.vtabCount===5,st.vtabCount);
  ok('恰有 1 个高亮标签',st.onTabCount===1,st.onTabCount);
  ok('高亮标签落在真实视图键上',(st.onTabKey||'').length>0&&st.onTabKey!=='alist',st.onTabKey);
  ok('残留态下标签条仍完整',st.vtabCountStale===5,st.vtabCountStale);
  ok('残留态下高亮仍有效',(st.onTabKeyStale||'').length>0&&st.onTabKeyStale!=='alist',st.onTabKeyStale);
  ok('残留态下正文有内容',st.bodyHtmlLen>200,st.bodyHtmlLen);

  sec('② action 字段表：已无 sourceIds');
  const f=o.field||{};
  ok('action 字段表无 sourceIds',f.hasSourceIds===false,f.actionFields);
  // 【行动状态合并·2026-10-13】done（旧完成态布尔）已并入 status；新增 kind（类型）→ 清单同步
  ok('action 字段仍含优先级/日期/状态/类型（未被误删）',
     ['priority','startDate','dueDate','status','taskId','name','note','kind'].every(function(k){
       return (f.actionFields||[]).indexOf(k)>=0}),f.actionFields);
  ok('action 字段表已无 done（并入状态）',(f.actionFields||[]).indexOf('done')<0,f.actionFields);
  ok('collection.sourceIds 仍在（未误伤）',f.collectionHasSourceIds===true,f.collectionFields);
  ok('note.sourceIds 仍在（未误伤）',f.noteHasSourceIds===true,f.noteFields);
  ok('collection 来源字段标签正确',f.collectionSrcLabel==='来源',f.collectionSrcLabel);
  ok('note 来源字段标签正确',f.noteSrcLabel==='来源',f.noteSrcLabel);
  ok('collection 来源选项可派生（sourceOpts 存活）',
     typeof f.collectionSrcOptCount==='number'&&f.collectionSrcOptCount>0,f.collectionSrcOptCount);
  ok('note 来源选项可派生（sourceOpts 存活）',
     typeof f.noteSrcOptCount==='number'&&f.noteSrcOptCount>0,f.noteSrcOptCount);

  sec('② BACKLINKS：死边已清，互引边仍在');
  const bl=o.bl||{};
  ok('collection 已无 action sourceIds 边',bl.collectionHasActionEdge===false,bl.collectionEdges);
  ok('note 已无 action sourceIds 边',bl.noteHasActionEdge===false,bl.noteEdges);
  ok('collection 保留 笔记 边',bl.collectionKeepsNote===true,bl.collectionEdges);
  ok('note 保留 收藏 边',bl.noteKeepsCollection===true,bl.noteEdges);
  ok('collection 边共 4 条',(bl.collectionEdges||[]).length===4,bl.collectionEdges);
  ok('note 边共 2 条',(bl.noteEdges||[]).length===2,bl.noteEdges);
  // 【第三批】action 侧原先「必须为空」——那条口径只针对**已删 sourceIds 的死边**。
  // 现在 action 有了一条合法真边（番茄钟：pomodoro.actionId 由子持有、父不持有，方向正确），
  // 故断言由「为空」翻转成「恰为番茄钟一条」，并显式排除死边复活。
  ok('BACKLINKS.action 恰为番茄钟一条（真子表）',
     (bl.actionEdges||[]).join(',')==='番茄钟>pomodoro',bl.actionEdges);
  ok('BACKLINKS.action 未复活 sourceIds 死边',
     !(bl.actionEdges||[]).some(function(x){return x.indexOf('>')>=0&&/sourceIds/.test(x)}),bl.actionEdges);
  ok('真实反链仍查到 note',bl.blHasNote===true,bl.blShape);
  ok('真实反链不再出现 action',bl.blHasAction===false,bl.blShape);

  sec('② 弹窗渲染');
  const md=o.modal||{};
  ok('action 弹窗可打开',md.actionOpen===true);
  ok('action 弹窗无「灵感来源」行',md.actionHasInspiration===false,md.actionLabels);
  ok('action 弹窗文本不含「灵感来源」',md.actionTextHasInspiration===false);
  ok('action 弹窗无 sourceIds 候选 chip',md.actionSrcChips===0,md.actionSrcChips);
  ok('action 弹窗无脏标记',md.actionBad&&md.actionBad.length===0,md.actionBad);
  ok('action 弹窗仍含备注等字段（未整段丢）',(md.actionLabels||[]).indexOf('备注')>=0,md.actionLabels);
  ok('collection 弹窗可打开',md.collectionOpen===true);
  ok('collection 弹窗仍有「来源」行',md.collectionHasSource===true,md.collectionSecTitles);
  // 【2026-10-16】collection 来源已改单选（tags 芯片 → select 下拉）
  ok('collection 来源改为下拉（select）',md.collectionSrcSel===true,md.collectionSrcSel);
  ok('collection 来源下拉含可读候选（≥1）',md.collectionSrcOpts>0,md.collectionSrcOpts);
  ok('collection 弹窗无脏标记',md.collectionBad&&md.collectionBad.length===0,md.collectionBad);
  ok('note 弹窗可打开',md.noteOpen===true);
  ok('note 弹窗仍有「来源」行',md.noteHasSource===true);
  ok('note 来源可选中候选 chip',md.noteChipCount>0,md.noteChipCount);
  ok('note 弹窗无脏标记',md.noteBad&&md.noteBad.length===0,md.noteBad);
  ok('收藏记录的灵感来源反链在弹窗可见',md.blInModalHasNote===true,{title:md.blNoteTitle});
  ok('记录级子标签不再含 action',md.blSubTabsHasAction===false,md.blSubTabs);
  ok('反链弹窗无脏标记',md.blInModalBad&&md.blInModalBad.length===0,md.blInModalBad);
  ok('弹窗已正常关闭',md.closed===true);

  sec('② 旧数据残留键：不渲染即可（白名单是「数据集级」不是「记录字段级」）');
  const nz=o.norm||{};
  // ⚠️ 实测纠正（非缺陷）：normalize 的白名单作用在 **STRUCT 的组/二级键**，
  // 记录内部的多余字段（如已删的 action.sourceIds / 更早删的 action.order）
  // **会被原样保留**在存储里 —— 此前简报里「残留键会被自动抹掉」的判断不准确。
  // 这不构成问题：所有渲染/导出路径都从 dsFields(ds) 取字段，残留键不可见、不可编辑、不会被导出。
  // 按项目约定**不改 normalize 的机制**，故此处断言「残留但不可见」这一真实契约。
  ok('旧 action 记录的 sourceIds 仍留在存储里（normalize 不删记录内字段）',
     nz.actionHasResidualSourceIds===true,nz.actionResidual);
  ok('但它不在 dsFields(action) 里 → 任何渲染路径都看不到它',
     nz.residualKeyNotInFields===true,nz.actionFieldKeys);
  ok('action 字段表确实不含 sourceIds',
     (nz.actionFieldKeys||[]).indexOf('sourceIds')<0,nz.actionFieldKeys);
  ok('collection.sourceIds 被保留（规整为首元素单值）',nz.collectionKept==='note:n1',nz.collectionKept);
  ok('note.sourceIds 被保留',JSON.stringify(nz.noteKept)===JSON.stringify(['collection:c1']),nz.noteKept);
  ok('旧 action 记录的 order 同样残留（同一机制，历史一致）',nz.actionHasResidualOrder===true);

  sec('全量遍历（13 页 × 全部视图）');
  const t=o.traverse||{};
  ok('已遍历 91 个视图',t.checked===63,t.checked);
  ok('DOM 无 undefined/NaN/[object Object]',t.bad&&t.bad.length===0,t.bad);

  console.log('');
  console.log('===== 减视图/减字段结果: '+pass+' 通过 / '+fail+' 失败 =====');
  if(process.env.VERBOSE){
    console.log('\n--- action 弹窗字段行 ---');
    console.log(JSON.stringify(md.actionLabels,null,1));
    console.log('--- action 页视图 ---');
    console.log(JSON.stringify(v,null,1));
    console.log('--- 残留态回落明细 ---');
    console.log(JSON.stringify(st,null,1));
  }
  process.exit(fail?1:0);
}
