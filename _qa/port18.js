// _qa/port18.js —— 【2026-10-19】第十一批无头回归 runner（任务 / 习惯拆分为两个模块）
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
  '    dsList:dsList,openRecord:openRecord,closeModal:closeModal,setPage:setPage,',
  '    recTitle:recTitle,todayStr:todayStr,pageForDs:pageForDs,viewForDs:viewForDs,',
  '    hasLogToday:hasLogToday};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'port18_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__port18probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>300){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,5)}}}',
  '      out.struct=safe(function(){return window.__port18probe.structureChecks()});',
  '      out.metric=safe(function(){return window.__port18probe.metricChecks()});',
  '      out.modal=safe(function(){return window.__port18probe.modalChecks()});',
  '      out.flt=safe(function(){return window.__port18probe.filterChecks()});',
  '      out.chk=safe(function(){return window.__port18probe.checkinChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },600);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_port18_'+Date.now());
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
  ['struct','metric','modal','flt','chk'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+JSON.stringify(o[k].stack)):'')));
  });

  sec('① 结构：导航两模块 / task 4 视图 / habit 1 视图 / 归属页');
  const s=o.struct||{};
  ok('侧栏「任务」入口渲染',s.navTaskOk===true,s.navTask);
  ok('侧栏「习惯」入口渲染（新模块）',s.navHabitOk===true,s.navHabit);
  ok('[反向] 「任务」入口不再带「习惯」二字',s.navTaskHasHabit===false,s.navTask);
  ok('task 页 4 个标签',Array.isArray(s.taskVtabs)&&s.taskVtabs.length===4,s.taskVtabs);
  ok('task 页标签 = 任务/看板/时间线/日历',JSON.stringify(s.taskVtabs)===JSON.stringify(['任务','看板','时间线','日历']),s.taskVtabs);
  ok('task 页过滤 = 关卡 + 类型',JSON.stringify(s.taskFilterKeys)===JSON.stringify(['levelId','kind']),s.taskFilterKeys);
  ok('task 概览不再含「习惯」',String(s.taskAside||'').indexOf('习惯')<0,s.taskAside);
  ok('task 页无脏标记',(s.taskBad||[]).length===0,s.taskBad);
  ok('habit 页 1 个标签',Array.isArray(s.habitVtabs)&&s.habitVtabs.length===1,s.habitVtabs);
  ok('habit 页标签 = 习惯',JSON.stringify(s.habitVtabs)===JSON.stringify(['习惯']),s.habitVtabs);
  ok('habit 页过滤仅关卡',JSON.stringify(s.habitFilterKeys)===JSON.stringify(['levelId']),s.habitFilterKeys);
  ok('habit 表格 2 行（种子习惯）',s.habitRows===2,s.habitRows);
  ok('habit 行含 健身 / 饮食记录',['健身','饮食记录'].every(function(k){return (s.habitTitles||[]).indexOf(k)>=0}),s.habitTitles);
  ok('habit 表格含 所属关卡/频率/连续/今日',['所属关卡','频率','连续','今日'].every(function(k){return String(s.habitHead||'').indexOf(k)>=0}),s.habitHead);
  ok('habit 概览含 习惯/今日已打卡/关联关卡',['习惯','今日已打卡','关联关卡'].every(function(k){return String(s.habitAside||'').indexOf(k)>=0}),s.habitAside);
  ok('habit 页无脏标记',(s.habitBad||[]).length===0,s.habitBad);
  ok('pageForDs(habit) → habit/habits',s.pdHabit==='habit/habits',s.pdHabit);
  ok('viewForDs(habit) → habits/table',s.vdHabit==='habits/table',s.vdHabit);
  ok('[反向] pageForDs(task) 不指向 habit 页',!!s.pdTask&&String(s.pdTask).indexOf('habit')<0,s.pdTask);
  // 【2026-10-28】原断言要求「task 在 checkin 之前且中间只有 action/habit」——成长组重排后
  //   已不存在（v63 备份上同样恒红＝陈旧断言）。语义不降级：改为「打卡 → 专注 → 任务 → 习惯」
  //   的相对位置（任务紧跟在专注之后、习惯紧跟任务），并打印实际索引备查。
  ok('PAGES 相对顺序 = 打卡在任务之前，且任务 → 习惯相邻',
    s.orderOk===true,{order:s.order,idx:s.orderIdx});

  sec('② 概览口径：任务三项 / 习惯三项');
  const m=o.metric||{};
  ok('task 概览 = 任务未完成/逾期任务/任务总数',
    ['任务未完成','逾期任务','任务总数'].every(function(k){return String(m.taskAside||'').indexOf(k)>=0}),m.taskAside);
  ok('[反向] task 概览无「今日未打卡」',String(m.taskAside||'').indexOf('今日未打卡')<0,m.taskAside);
  ok('habit 概览 = 习惯/今日已打卡/关联关卡',
    ['习惯','今日已打卡','关联关卡'].every(function(k){return String(m.habitAside||'').indexOf(k)>=0}),m.habitAside);

  sec('③ 习惯弹窗白名单随视图迁入 + 新建');
  const md=o.modal||{};
  ok('种子习惯存在',md.hasHb===true);
  ok('弹窗含「习惯设置」分节',md.hasHabitSet===true,(md.detail||'').slice(0,120));
   // 【v71·E1】标题字段大号化后不再有「名称」标签行 → 白名单 7 个标签 + 1 个 nprow-title
  ok('七个属性标签全在（标题字段已改为大号行）',md.fields===true,(md.detail||'').slice(0,160));
  ok('标题字段走 .nprow-title .npin（大号层级生效）',md.titleBig===true);
  ok('弹窗含「关联」分节',md.hasLinks===true);
  ok('记录级 chip（频率/连续）仍渲染',md.hasChips===true);
  ok('弹窗无脏标记',(md.detailBad||[]).length===0,md.detailBad);
  ok('habit 页有「新建」入口',md.hasNewBtn===true);
  ok('新建后习惯 +1',md.newDelta===1,md.newDelta);
  ok('新建直接打开编辑面板',md.newOpened===true);
  ok('新习惯默认开始日 = 今天',md.newStart===md.today,{got:md.newStart,today:md.today});

  sec('④ 页级过滤彼此独立（task 两维 / habit 仅关卡）');
  const f=o.flt||{};
  ok('task 页 2 条过滤下拉',f.taskSelCount===2,f.taskSelCount);
  ok('过滤键 = levelId + kind',JSON.stringify(f.taskSelKeys)===JSON.stringify(['levelId','kind']),f.taskSelKeys);
  ok('任务按类型过滤 → 1 行',f.taskComboRows===1,f.taskComboRows);
  ok('[反向] 切到习惯页不继承任务页过滤 → 2 行',f.habitRowsAfterTaskFilter===2,f.habitRowsAfterTaskFilter);
  ok('习惯页按关卡过滤 → 1 行',f.habitLevelRows===1,f.habitLevelRows);
  ok('[反向] 回任务页 → 过滤状态保留（仍 1 行）',f.taskRowsBack===1,f.taskRowsBack);
  ok('任务页类型下拉值仍为「科研」',f.taskKindKept==='科研',f.taskKindKept);

  sec('⑤ 习惯页打卡入口');
  const c=o.chk||{};
  ok('找到未打卡的习惯（种子：饮食记录）',c.target==='饮食记录',c.target);
  ok('该行有「打卡」按钮',c.hasBtn===true);
  ok('点击后新增 1 条打卡记录',c.logDelta===1,c.logDelta);
  ok('日志 habitId/date 正确',c.logOk===true);
  ok('重渲染后显示「已打卡」',c.donePill===true);
  ok('该行「打卡」按钮消失',c.btnGone===true);
  ok('打卡后无脏标记',(c.bad||[]).length===0,c.bad);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
