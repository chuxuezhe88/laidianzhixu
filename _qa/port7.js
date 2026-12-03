// _qa/port7.js —— 滴答二期「右侧详情面板」无头功能回归 runner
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
  '    closeModal:closeModal,closeDetail:closeDetail,recTitle:recTitle,DETAIL_MIN:DETAIL_MIN};',
  '  window.__qaApi2={liveList:liveList,isGone:isGone,tomb:tomb,renderDetail:renderDetail,detailFits:detailFits};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port7_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port7probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.open=safe(function(){return window.__port7probe.openChecks()});',
  '      var rid=out.open&&out.open.recAId;',
  '      out.edit=safe(function(){return window.__port7probe.editChecks(rid)});',
  '      out.switch0=safe(function(){return window.__port7probe.switchAndCloseChecks(rid)});',
  '      var bid=out.switch0&&out.switch0.bId;',
  '      out.del=safe(function(){return window.__port7probe.deleteChecks(rid,bid)});',
  '      out.narrow=safe(function(){return window.__port7probe.narrowChecks(rid)});',
  '      out.pgswitch=safe(function(){return window.__port7probe.pageSwitchChecks(rid)});',
  '      out.sweep=safe(function(){return window.__port7probe.sweepChecks(rid)});',
  '      setTimeout(function(){',
  '        out.prep=safe(function(){return window.__port7probe.prepareLayout(rid)});',
  '        setTimeout(function(){',
  '          out.layout=safe(function(){return window.__port7probe.layoutChecks(rid)});',
  '          out.clean=safe(function(){return window.__port7probe.cleanup()});',
  '          var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '          document.body.appendChild(pre);',
  '        },600);',
  '      },600);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port7_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=20000',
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
  ['open','edit','switch0','del','narrow','pgswitch','sweep','prep','layout','clean'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 面板开启：点行 → 第三列滑出（无遮罩 / 列表保持 / 行高亮）');
  const op=o.open||{};
  ok('探针记录已建',op.made===true);
  ok('列表行已找到',op.rowFound===true);
  ok('列表含该记录名',op.listHasName===true);
  ok('点击行后进入面板态（#nt.detail-open）',op.detailOpen===true);
  ok('面板主体已渲染',op.panelBody===true);
  ok('面板头显示数据集标签「行动」',op.panelLabel==='行动',op.panelLabel);
  ok('面板含记录标题',op.panelHasTitle===true);
  ok('无任何弹窗遮罩（非模态）',op.noBackdrop===true);
  ok('弹窗容器保持空（双容器互斥）',op.modalRootEmpty===true);
  ok('ui.detail 已置位',op.uiDetail===true);
  ok('ui.modal 保持空',op.uiModalNull===true);
  ok('ui.sel 指向该记录',op.uiSelSame===true);
  ok('列表保持可见（行仍在 #ntPage）',op.listStillVisible===true);
  ok('打开行有唯一高亮 .sel',op.selHighlight===true&&op.selCount===1,{hi:op.selHighlight,n:op.selCount});
  ok('结构：面板位于正文右侧（推挤式，不覆盖）',op.structureOK===true);
  ok('面板 DOM 无脏标记',(op.panelBad||[]).length===0,op.panelBad);

  sec('② 就地编辑：真实 change/input 写记录、面板不关、行态联动');
  const ed=o.edit||{};
  ok('状态下拉已渲染',ed.statusSelFound===true);
  ok('change 后记录写为「已完成」',ed.recStatus==='已完成',ed.recStatus);
  ok('编辑后面板仍开（不弹不跳）',ed.stillOpen===true);
  ok('ui.detail 保持',ed.uiDetailKept===true);
  ok('行同步 done 且保持高亮',ed.rowDoneSel===true);
  ok('名称输入框已渲染',ed.nameInputFound===true);
  ok('input 事件直写记录（改名生效）',ed.recNameNow==='__port7行动甲·改名__',ed.recNameNow);
  ok('改回原名生效',ed.nameRestored===true);
  ok('行内徽标联动显示「已完成」',ed.rowChipDone===true);
  ok('编辑后面板无脏标记',(ed.panelBad2||[]).length===0,ed.panelBad2);

  sec('③ 面板内切换记录 + 关闭三途径（X / Esc / 完成）');
  const sc=o.switch0||{};
  ok('openRecord 新记录 → 面板就地切换',sc.switched===true);
  ok('切换后行高亮跟随新记录',sc.switchHighlight===true);
  ok('全站恰一个面板主体',sc.stillExactlyOnePanel===true);
  ok('X 关闭钮已渲染',sc.xBtnFound===true);
  ok('X 关闭：类名/状态/DOM 三清',sc.xClosed===true);
  ok('关闭后可再打开（幂等）',sc.escReopened===true);
  ok('Esc 关闭面板（弹窗联动清）',sc.escClosed===true);
  ok('「完成」钮已渲染',sc.doneBtnFound===true);
  ok('「完成」关闭生效',sc.doneClosed===true);
  ok('「完成」伴随「已保存」toast',String(sc.doneToast||'').indexOf('已保存')>=0,sc.doneToast);

  sec('④ 面板内删除：墓碑化 + 面板自愈关闭 + 行消失');
  const dl=o.del||{};
  ok('面板页脚删除钮已渲染',dl.delBtnFound===true);
  ok('删除后面板自动关闭（记录没了）',dl.afterDelPanelClosed===true);
  ok('记录已墓碑化（deletedAt 置位）',dl.recTombstoned===true);
  ok('列表不再出现该行',dl.rowGone===true);
  ok('还原后行回来（清墓碑生效）',dl.restored===true);
  ok('乙记录未受牵连',dl.bExists===true);

  sec('⑤ 窄屏回落：伪宽 → 弹窗旧语义完整；宽→窄 resize 自动转弹窗');
  const nw=o.narrow||{};
  ok('innerWidth 伪造技法可用',nw.fakeWorks===true,nw.fakeWorks);
  ok('窄屏 openRecord → 弹窗',nw.narrowModal===true);
  ok('窄屏不开面板',nw.narrowPanelClosed===true);
  ok('窄屏态 ui.modal 置位 / ui.detail 为空',nw.narrowUiModal===true&&nw.narrowUiDetail===true);
  ok('弹窗回退语义：表单在',nw.narrowModalHasForm===true);
  ok('弹窗回退语义：保存钮在',nw.narrowModalHasSave===true);
  ok('弹窗回退语义：取消钮在',nw.narrowModalHasCancel===true);
  ok('窄屏 Esc 收弹窗',nw.narrowEscClosed===true);
  ok('还原宽度后可开面板',nw.widePanel===true);
  ok('宽度变窄 + resize 事件 → 自动转弹窗（回落）',nw.convertedByResize===true);
  ok('转换后面板 DOM 已清空',nw.convertedPanelCleared===true);
  ok('转换后弹窗表单完整',nw.convertedModalHasForm===true);
  ok('innerWidth 已还原',nw.iwRestored===true);
  ok('收尾态干净（无弹窗无面板）',nw.cleanState===true);

  sec('⑥ 页面 / 视图切换收面板');
  const ps=o.pgswitch||{};
  ok('切页前面板在开',ps.openBefore===true);
  ok('setPage 后自动收面板',ps.closedBySetPage===true);
  ok('切视图前面板在开',ps.openBefore2===true);
  ok('视图标签已找到（首个 vtab；「今日行动」视图 v85 已删）',ps.vtabFound===true);
  ok('点视图标签后自动收面板',ps.closedByViewTab===true);

  sec('⑦ 面板打开时的脏标记扫描');
  const sw=o.sweep||{};
  ok('面板无脏标记',(sw.bad||[]).length===0,sw.bad);
  ok('列表无脏标记',(sw.badList||[]).length===0,sw.badList);
  ok('列表行保持存在',sw.listIntact===true);
  ok('关闭后进入收态',sw.closed===true);

  sec('⑧ 布局测量（过渡结束后）：第三列 ≈400px、列表区未压没、面板贴右缘');
  const ly=o.layout||{};
  ok('测量时面板处于打开态',ly.open===true);
  ok('网格为三列',ly.gridCols===3,ly.gridCols);
  ok('第三列宽 ≈400px',ly.thirdColIs400===true,{last:ly.lastCol,w:ly.lastColWidth});
  ok('正文滚动列仍可用（≥360px）',ly.listAreaVisible===true,ly.scrollWidth);
  ok('面板贴齐窗口右缘',ly.panelRightAligned===true);

  sec('⑨ 清理');
  const cl=o.clean||{};
  ok('探针记录已全部移除',cl.cleaned===true,{removed:cl.removed});
  ok('清理后面板关闭',cl.panelClosed===true);

  console.log('');
  console.log('===== 滴答二期（右侧详情面板）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
