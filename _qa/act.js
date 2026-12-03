// _qa/act.js —— 行动专项行为断言（单次 Edge 启动，最小负载）
// 目的：单独验证行动·①~⑤ 在真实浏览器里「能用」，避开 run.js 全量套件的启动开销。
// 【2026-10-13】行动「是否完成 + 推进状态」合并为五态「状态」；新增「类型」（与关卡同款机制）。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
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
  '    dsFields:dsFields,dsList:dsList,backlinksOf:backlinksOf,openRecord:openRecord,closeModal:closeModal,',
  '    DATE_F:DATE_F,recTitle:recTitle};',
  '  window.__qaApi2={isPaused:isPaused,isDone:isDone,setDone:setDone,',
  '    sourceName:sourceName,liveList:liveList,isGone:isGone,',
  '    kindOptsOf:kindOptsOf,addKindTo:addKindTo,removeKindFrom:removeKindFrom,kindUsedIn:kindUsedIn};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'</'+'script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>200){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      try{ out.action=window.__probe.actionChecks(); }catch(e){ out.action={err:e.message,stack:(e.stack||"").split("\\n").slice(0,4)} }',
  '      try{ out.modalAction=window.__probe.modalFields("action"); }catch(e){ out.modalAction={err:e.message} }',
  '      try{ out.traverse=window.__probe.traverseAll(); }catch(e){ out.traverse={err:e.message} }',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },400);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'</'+'script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_act_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=6000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.on('data',function(d){dom+=d.toString()});
p.stderr.on('data',function(d){err+=d.toString()});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},150000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,200));return}
  const txt=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt.slice(0,600));return}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  const a=o.action||{};
  // 探针段若抛错会以 {err,stack} 形式返回 → 必须先暴露，否则断言全部显示为"字段缺失"（掩盖真因）
  if(a.err){console.log('PROBE ERROR(actionChecks): '+a.err);console.log(JSON.stringify(a.stack||[]));}
  console.log('===== 行动·① 日期维度 =====');
  ok('DATE_F.action 已挂',a.dateF==='dueDate',a.dateF);
  ok('startDate 未被当成主日期',a.startDateNotMain===true);
  ok('徽标含截止日',/\d{2}-\d{2}|\d{4}-\d{2}-\d{2}|天后/.test(String(a.chipsWithDates)),a.chipsWithDates);
  ok('过去日期判逾期(带 clock)',String(a.chipsOverdue).indexOf('逾期')>=0||String(a.chipsOverdue).indexOf('clock')>=0,a.chipsOverdue);
  console.log('===== 行动·② 状态（五态合并，2026-10-13） =====');
  ok('状态选项为五态（待办/推进中/暂停/已完成/放弃）',
     JSON.stringify(a.statusOpts)===JSON.stringify(['待办','推进中','暂停','已完成','放弃']),a.statusOpts);
  ok('「待办」徽标显示',String(a.chipsTodo).indexOf('待办')>=0,a.chipsTodo);
  ok('「推进中」徽标显示',String(a.chipsDoing).indexOf('推进中')>=0,a.chipsDoing);
  ok('「暂停」徽标显示',String(a.chipsPaused).indexOf('暂停')>=0,a.chipsPaused);
  ok('「已完成」徽标显示',String(a.chipsDone).indexOf('已完成')>=0,a.chipsDone);
  ok('「放弃」徽标显示',String(a.chipsDropped).indexOf('放弃')>=0,a.chipsDropped);
  ok('isPaused 判定为真（暂停态）',a.isPausedFlag===true,a.isPausedFlag);
  ok('已完成时不判暂停（单一字段互斥）',a.pausedButDone===false,a.pausedButDone);
  ok('isDone 判定为真（已完成态）',a.isDoneFlag===true,a.isDoneFlag);
  ok('放弃不算完成（isDone=false）',a.isDoneDropped===false,a.isDoneDropped);
  ok('setDone 勾选 → 写「已完成」',a.setDoneOn==='已完成',a.setDoneOn);
  ok('setDone 取消 → 写「待办」（off 值在选项表内）',a.setDoneOff==='待办',a.setDoneOff);
  ok('setDone 勾选 → 完成日期=执行动作的当天（【第九批·第一回】联动）',a.setDoneOnDate===a.today0,{got:a.setDoneOnDate,exp:a.today0});
  ok('setDone 取消 → 完成日期清空（联动对称）',a.setDoneOffDate==='',a.setDoneOffDate);
  ok('已完成不进今日待办',a.doneInToday===false,a.doneInToday);
  ok('放弃不进今日待办',a.droppedInToday===false,a.droppedInToday);
  ok('暂停不进今日待办',a.pausedInToday===false,a.pausedInToday);
  ok('待办进今日待办',a.todoInToday===true,a.todoInToday);
  ok('推进中进今日待办',a.doingInToday===true,a.doingInToday);
  console.log('===== 行动·③ 来源回溯 [已删字段，不再测] =====');
  console.log('  [SKIP] action.sourceIds（灵感来源）已于 2026-10-11 删除，反向断言见弹窗段');
  console.log('===== 行动·④ 优先级 =====');
  ok('P0 有徽标',String(a.chipsP0).indexOf('P0')>=0,a.chipsP0);
  ok('P2 有徽标',String(a.chipsP2).indexOf('P2')>=0,a.chipsP2);
  ok('清空优先级不报错',a.chipsNoPrio!==null&&a.chipsNoPrio!==undefined,a.chipsNoPrio);
  console.log('===== 行动·⑤ 类型（关卡/任务/行动共用同一份池） =====');
  ok('类型起步四项（科研/学习/生活/健康）',
     JSON.stringify(a.kindOpts)===JSON.stringify(['科研','学习','生活','健康']),a.kindOpts);
  ok('任务也有类型字段（同池起步四项）',
     JSON.stringify(a.taskKindOpts)===JSON.stringify(['科研','学习','生活','健康']),a.taskKindOpts);
  ok('类型可自增（addKindTo 写入共用池 settings.levelKinds）',a.kindAdded==='__探针品类__',a.kindAdded);
  ok('自增后行动侧选项表含新类型',(a.kindOptsAfter||[]).indexOf('__探针品类__')>=0,a.kindOptsAfter);
  ok('自增后关卡侧同步显示（同池）',a.kindSharedLevel===true,a.kindSharedLevel);
  ok('自增后任务侧同步显示（同池）',a.kindSharedTask===true,a.kindSharedTask);
  ok('详情面板类型速加入口已渲染（data-kindds=action）',a.kindQuickAdd===true);
  ok('记录当前值在编辑器中选中显示',a.kindSelectValue==='__探针品类__',a.kindSelectValue);
  ok('kindUsedIn 计数正确（1 条在用）',a.kindUsed===1,a.kindUsed);
  ok('删除类型后三边同步移除',a.kindRemoved===true&&a.kindRemovedEverywhere===true,
     {action:a.kindRemoved,levelTask:a.kindRemovedEverywhere});
  console.log('===== 记录编辑器字段(R5) =====');
  const lb=(o.modalAction&&o.modalAction.labels)||[];
  // ⚠️ 2026-10-11：「灵感来源」（action.sourceIds）已从断言清单移除 —— 字段已删。
  // 【2026-10-13】「是否完成 / 推进状态」合并为「状态」；新增「类型」→ 清单同步。
  // 其余字段必须仍在（防"删一个字段顺手整段删掉"）。
  ['开始日','截止日','状态','类型','优先级'].forEach(function(k){
    ok('弹窗含「'+k+'」',lb.indexOf(k)>=0,lb);
  });
  // 反向断言：已删字段/旧 label 不得再出现
  ok('弹窗已无「灵感来源」（字段已删）',lb.indexOf('灵感来源')<0,lb);
  ok('弹窗已无「是否完成」（已并入状态）',lb.indexOf('是否完成')<0,lb);
  ok('弹窗已无「推进状态」（重命名为状态）',lb.indexOf('推进状态')<0,lb);
  ok('弹窗已无 sourceIds 候选 chip',(o.modalAction&&o.modalAction.srcChips===0),o.modalAction&&o.modalAction.srcChips);
  ok('弹窗无脏标记',(o.modalAction&&o.modalAction.bad||[]).length===0,o.modalAction&&o.modalAction.bad);
  console.log('===== 全量遍历 =====');
  ok('遍历无脏标记',o.traverse&&o.traverse.bad&&o.traverse.bad.length===0,o.traverse&&o.traverse.bad);
  console.log('===== 测试数据清理 =====');
  ok('临时行动已移除',a.cleaned===true);
  console.log('');
  console.log('===== 行动套件结果: '+pass+' 通过 / '+fail+' 失败 =====');
  process.exit(fail?1:0);
}
