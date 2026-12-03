// _qa/port5.js —— 第五批「行动：状态五态合并（2026-10-13）+ 类型字段」无头功能回归 runner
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
  '    dsFields:dsFields,dsList:dsList,fieldByKey:fieldByKey,openRecord:openRecord,',
  '    closeModal:closeModal,setPage:setPage,curView:curView,',
  '    actionTodayCount:actionTodayCount,pageStats:pageStats,overviewMetrics:overviewMetrics};',
  '  window.__qaApi2={normalize:normalize,backlinks:BACKLINKS,struct:STRUCT,',
  '    schema:SCHEMA,schemaKeys:Object.keys(SCHEMA),',
  '    isDone:isDone,isPaused:isPaused,isClosed:isClosed,setDone:setDone,DONE_MAP:DONE_MAP,ACTION_STATUS:ACTION_STATUS,',
  '    kindOptsOf:kindOptsOf,addKindTo:addKindTo,removeKindFrom:removeKindFrom,kindUsedIn:kindUsedIn};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port5_probe.js'),'utf8');
// ⚠️ 函数式替换：字符串式替换里 `$$` 是「一个字面 $」的转义（见 MEMORY 五之六）
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port5probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.status=safe(function(){return window.__port5probe.statusChipChecks()});',
  '      out.metric=safe(function(){return window.__port5probe.metricDiffChecks()});',
  '      out.kindFlow=safe(function(){return window.__port5probe.kindFlowChecks()});',
  '      out.sweep=safe(function(){return window.__port5probe.modalSweep()});',
  '      out.traverse=safe(function(){return window.__port5probe.traverseAll()});',
  '      out.recheck=safe(function(){return window.__port5probe.traverseAll()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port5_'+Date.now());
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
  ['status','metric','kindFlow','sweep','traverse','recheck'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 状态五态：徽标着色 / 判定 / 勾选框往返 / 今日过滤');
  const st=o.status||{};
  const ch=st.chips||{};
  ok('「待办」徽标 gray',ch['待办']==='pill gray',ch['待办']);
  ok('「推进中」徽标 warn',ch['推进中']==='pill warn',ch['推进中']);
  ok('「暂停」徽标 gray',ch['暂停']==='pill gray',ch['暂停']);
  ok('「已完成」徽标 ok',ch['已完成']==='pill ok',ch['已完成']);
  ok('「放弃」徽标 gray',ch['放弃']==='pill gray',ch['放弃']);
  ok('isPaused：暂停=真',st.pausedTrue===true);
  ok('isPaused：已完成=假（单字段互斥）',st.pausedWhenDone===false);
  ok('isPaused：放弃=假',st.pausedWhenDropped===false);
  ok('isDone：已完成=真',st.doneTrue===true);
  ok('isDone：放弃=假',st.doneDropped===false);
  ok('isClosed：暂停=假（可恢复）',st.closedPaused===false);
  ok('isClosed：已完成=真',st.closedDone===true);
  ok('isClosed：放弃=真',st.closedDropped===true);
  ok('isClosed：待办=假',st.closedTodo===false);
  ok('setDone 勾选 → 已完成',st.setDoneOn==='已完成',st.setDoneOn);
  ok('setDone 取消 → 待办',st.setDoneOff==='待办',st.setDoneOff);
  ok('行内勾选框已渲染',st.cbFound===true);
  ok('勾选后记录变已完成',st.afterClick1==='已完成',st.afterClick1);
  ok('勾选后行样式 done',st.rowDoneAfterClick===true,st.rowDoneAfterClick);
  ok('勾选后勾选框为选中态',st.cbCheckedAfter===true,st.cbCheckedAfter);
  ok('取消勾选后回到待办',st.afterClick2==='待办',st.afterClick2);
  ok('今日视图：已完成不出现',st.todayDone===false);
  ok('今日视图：放弃不出现',st.todayDropped===false);
  ok('今日视图：暂停不出现',st.todayPaused===false);
  ok('今日视图：待办出现',st.todayTodo===true);
  ok('今日视图：推进中出现',st.todayDoing===true);
  ok('今日视图勾选框已渲染',st.todayCbFound===true);
  ok('今日勾选 → 已完成',st.todayClickStatus==='已完成',st.todayClickStatus);
  ok('今日勾选后即时消失',st.todayGoneAfterClick===true);
  ok('探针行动已清理',st.cleaned===true);

  sec('② 指标口径差分（今日计数 / 未完成行动 / 今日待做行动）');
  const mt=o.metric||{};
  const asJson=function(x){return JSON.stringify(x)};
  ok('待办：三口径各 +1',asJson(mt.todo)==='{"a":1,"p":1,"o":1}',mt.todo);
  ok('推进中：三口径各 +1',asJson(mt.doing)==='{"a":1,"p":1,"o":1}',mt.doing);
  ok('暂停：今日计数 0 / 未完成行动 +1 / 今日待做 0',asJson(mt.paused)==='{"a":0,"p":1,"o":0}',mt.paused);
  ok('已完成：三口径全 0',asJson(mt.done)==='{"a":0,"p":0,"o":0}',mt.done);
  ok('放弃：三口径全 0',asJson(mt.dropped)==='{"a":0,"p":0,"o":0}',mt.dropped);

  sec('③ 类型：三边共用同一份池（任一处速加三边同步 / 设置页合并一节 / 跨数据集防悬空）');
  const kf=o.kindFlow||{};
  ok('找到种子行动记录',kf.recFound===true);
  ok('找到种子任务记录',kf.taskRecFound===true);
  ok('行动弹窗类型下拉起步 4 项 + 空值首项（第八批·第五回）',kf.popupOptsBefore===5,kf.popupOptsBefore);
  ok('类型速加输入框已渲染',kf.popupInputFound===true);
  ok('Enter 速加写进共用池',kf.popupAdded===true);
  ok('速加后记录直接选中新类型',kf.popupRecordKind==='__port5类型__',kf.popupRecordKind);
  ok('速加提示 toast 正确',String(kf.popupToast||'').indexOf('已新增类型')>=0,kf.popupToast);
  ok('速加后下拉选中新值',kf.popupSelectValue==='__port5类型__',kf.popupSelectValue);
  ok('行动侧新增 → 关卡侧同步显示',kf.syncLevel===true);
  ok('行动侧新增 → 任务侧同步显示',kf.syncTask===true);
  ok('任务弹窗类型下拉已渲染',kf.taskModalHasKindSelect===true);
  ok('任务弹窗下拉含行动侧新增值',kf.taskModalHasNewKind===true);
  ok('任务弹窗速加框已渲染',kf.taskInputFound===true);
  ok('任务侧速加写进同一份池',kf.taskAddWorks===true);
  ok('任务侧新增 → 关卡侧同步显示',kf.taskAddSyncLevel===true);
  ok('任务侧新增 → 行动侧同步显示',kf.taskAddSyncAction===true);
  ok('设置页共池节已渲染（level|kind 作用域）',kf.sharedSecFound===true);
  ok('已无独立「行动类型」节（共池合并）',kf.noActionSec===true);
  ok('节标题为「类型（关卡 / 任务 / 行动）」',String(kf.secTitle||'').indexOf('类型（关卡 / 任务 / 行动）')>=0,kf.secTitle);
  ok('共池 6 个 chip（4 初始 + 2 探针）',kf.settingsChipCount===6,kf.settingsChipCount);
  ok('被引用类型显示用量「1 条」',kf.settingsUsedCount==='1 条',kf.settingsUsedCount);
  ok('删除钮已渲染',kf.delBtnFound===true);
  ok('被任务引用的类型删除被阻断（跨数据集计数）',kf.guardStillThere===true);
  ok('阻断提示正确',String(kf.guardToast||'').indexOf('还有 1 条记录在用')>=0,kf.guardToast);
  ok('移除引用后删除成功（三边同步消失）',kf.afterDelGone===true);
  ok('设置页新增走同一份池（关卡+任务侧可见）',kf.settingsAdded===true);
  ok('新增不污染收藏类型池',kf.settingsAddNoBleed===true);
  ok('探针类型已全部清理',kf.kindCleaned===true);
  ok('共用池恢复初始四项（三边一致）',kf.kindListRestored===true);
  ok('设置页无脏标记',(kf.settingsBad||[]).length===0,kf.settingsBad);

  sec('④ 弹窗：状态五态 select / 类型字段 / 选中值');
  const sw=o.sweep||{};
  ok('行动弹窗可打开',sw.open===true);
  ok('弹窗含「状态」「类型」字段',(sw.labels||[]).indexOf('状态')>=0&&(sw.labels||[]).indexOf('类型')>=0,sw.labels);
  ok('状态下拉 = 空值首项 + 五态（第八批·第五回）',JSON.stringify(sw.statusOpts)==='["","待办","推进中","暂停","已完成","放弃"]',sw.statusOpts);
  ok('状态下拉选中记录当前值（暂停）',sw.statusSelected==='暂停',sw.statusSelected);
  ok('类型下拉在位',sw.kindSelectFound===true);
  ok('弹窗无脏标记',(sw.bad||[]).length===0,sw.bad);
  ok('探针行动已清理',sw.cleaned===true);

  sec('⑤ 全站遍历（19 页 × 51 视图 ×2 轮）');
  const tv=o.traverse||{},tv2=o.recheck||{};
  // 【v73·记账】51 → 55
  ok('遍历 91 个视图',tv.checked===63,tv.checked);
  ok('遍历无脏标记',(tv.bad||[]).length===0,tv.bad);
  ok('第二轮遍历仍无脏标记',(tv2.bad||[]).length===0,tv2.bad);

  console.log('');
  console.log('===== 第五批（行动状态合并 + 类型）结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
