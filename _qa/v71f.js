// _qa/v71f.js —— 【v71】证伪 runner（无头 Edge）：只认「值真的变了 / 界面真的变了」
// 与 v71.js 的分工：v71.js 是工程师自证的收口套件；本套件专门**找反例**——
//   ① 四个数据集的优先级下拉逐个真渲染（少改一处肉眼看不出来）
//   ② 历史映射走 normalize 全链路（复现「传 tasks 而非 task → 静默失效」的失败模式）
//   ③ 排序权重（含表外值 P9 在两个方向上的位次一致性）
//   ④ 纪念日边界（3 天三档 / 每年已过未过 / 2-29 平年 / 跨年日期差）
//   ⑤ 周报（自动建 / 幂等 / 墓碑不复活 / 不带 sample / weekKey 跨年两种周起始口径）
//   ⑥ 设置（1 视图 7 格真切换 / 6 项真生效 / 真落盘）
//   ⑦ 账户与安全（未登录 + 已登录两态 / 无灰按钮）
//   ⑧ 弹窗层级（头部只有数据集名 / 内容超长粘底）
//   ⑨ 图书馆（快速新增 → 真建库 → 真落盘 → 真渲染）
// 支持 QA_APP 环境变量指向副本（变异自证用）；RAW=1 打印原始探针 JSON。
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,SCHEMA:SCHEMA,STRUCT:STRUCT,TITLE:TITLE,',
  '    QUICK_OPTS:QUICK_OPTS,SET_TABS:SET_TABS,syncState:syncState,LS_KEY:LS_KEY,',
  '    DEV_PREFIX:DEV_PREFIX,APP_VERSION:APP_VERSION,',
  '    refreshAll:refreshAll,setPage:setPage,openRecord:openRecord,closeModal:closeModal,',
  '    closeDetail:closeDetail,newRec:newRec,quickCreate:quickCreate,newRecForDs:newRecForDs,',
  '    todayStr:todayStr,addDays:addDays,parseDay:parseDay,ymd:ymd,mmdd:mmdd,',
  '    weekStart:weekStart,weekStartOf:weekStartOf,weekKey:weekKey,weekRange:weekRange,',
  '    weekNoOf:weekNoOf,weekActionFilter:weekActionFilter,',
  '    fmtTime:fmtTime,applyNewDefaults:applyNewDefaults,normalize:normalize,',
  '    normPrioFields:normPrioFields,dsFields:dsFields,dsList:dsList,rawList:rawList,',
  '    findById:findById,fieldByKey:fieldByKey,cmpBy:cmpBy,',
  '    prioPillHTML:prioPillHTML,prioShort:prioShort,PRIO_OPTS:PRIO_OPTS,PRIO_RANK:PRIO_RANK,',
  '    PRIO_OLD:PRIO_OLD,PRIO_DS:PRIO_DS,PRIO_PATH:PRIO_PATH,',
  '    ensureAutoReports:ensureAutoReports,',
  '    ensureDailyReport:ensureDailyReport,ensureMonthReport:ensureMonthReport,',
  '    todayStr:todayStr,',
  '    loadLocal:loadLocal,doSave:doSave,',
  '    getSaveTimer:function(){return saveTimer}};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'v71f_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v71fprobe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.prio=safe(function(){return window.__v71fprobe.prioDatasetChecks()});',
  '      out.map=safe(function(){return window.__v71fprobe.mapChecks()});',
  '      out.order=safe(function(){return window.__v71fprobe.orderChecks()});',
  '      out.pill=safe(function(){return window.__v71fprobe.pillChecks()});',
  '      out.shell=safe(function(){return window.__v71fprobe.settingsShellChecks()});',
  '      out.acct=safe(function(){return window.__v71fprobe.accountStateChecks()});',
  '      out.effect=safe(function(){return window.__v71fprobe.settingEffectChecks()});',
  '      out.modal=safe(function(){return window.__v71fprobe.modalChecks()});',
  '      out.lib=safe(function(){return window.__v71fprobe.libraryChecks()});',
  '      safe(function(){return window.__v71fprobe.persistChecks(function(R){',
  '        out.persist=R;',
  '        var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '        document.body.appendChild(pre);',
  '      })});',
  '    },900);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v71f_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=40000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',errTxt='';
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){errTxt+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(errTxt||'').slice(0,300));process.exit(1)}
  const txt2=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt2)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt2.slice(0,1500));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

const J=x=>JSON.stringify(x);
const SK=['prio','map','order','pill','shell','acct','effect','modal','lib'];

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+J(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}

  sec('探针无异常');
  SK.concat(['persist']).forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  if(SK.concat(['persist']).some(function(k){return !o[k]||o[k].err})){
    console.log('\n========== 汇总 ==========');
    console.log('PASS '+pass+' / FAIL '+fail);
    process.exit(1);
  }
  const WANT=['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急'];

  // ---------- P 四象限四处下拉 ----------
  const pr=o.prio;
  sec('① 四象限：四个数据集的优先级下拉（少改一处即红）');
  ok('PRIO_DS 登记恰 4 个数据集 task/level/action/ending',
    J(pr.prioDs)===J(['action','ending','level','task']),pr.prioDs);
  ['task','level','action','ending'].forEach(function(ds){
    ok('SCHEMA['+ds+'].priority 下拉 = 四象限四值',
      J(pr.schema[ds])===J(WANT),pr.schema[ds]);
  });
  ['task','level','action','ending'].forEach(function(ds){
    var got=pr.editor[ds]||[];
    ok('真实编辑器 '+ds+' 的优先级 <select> 含四象限四值',
      WANT.every(function(v){return got.indexOf(v)>=0}),got);
    ok('真实编辑器 '+ds+' 的 <select> 不再有 P0/P1/P2',
      !got.some(function(v){return /^P\d$/.test(v)}),got);
  });
  ['task','level','action','ending'].forEach(function(ds){
    ok(ds+' 编辑器无脏值',(pr.editorDirty[ds]||[]).length===0,pr.editorDirty[ds]);
  });

  // ---------- M 历史映射 ----------
  const mp=o.map;
  sec('② 历史映射：P0/P1/P2 必须**真的变成**四象限（不是函数存在）');
  ok('normalize：task 侧 P0 → Ⅰ',mp.map.task==='Ⅰ 重要且紧急',mp.map);
  ok('normalize：action 侧 P2 → Ⅳ',mp.map.action==='Ⅳ 不重要不紧急',mp.map);
  ok('normalize：level 侧 P1 → Ⅱ',mp.map.level==='Ⅱ 重要不紧急',mp.map);
  ok('normalize：ending 侧 P0 → Ⅰ（第四个数据集不能漏）',mp.map.ending==='Ⅰ 重要且紧急',mp.map);
  ok('幂等：连跑两次四个数据集结果恒定',
    mp.idem.task&&mp.idem.action&&mp.idem.level&&mp.idem.ending,mp.idem);
  ok('自由值「高」原样保留',mp.free[0]==='高',mp.free);
  ok('表外值 P9 原样保留（不吞数据）',mp.free[1]==='P9',mp.free);
  ok('空值保持空（不映射成 Ⅰ）',mp.free[2]==='',mp.free);
  ok('无 priority 字段的记录不被凭空加值',mp.free[3]==null,mp.free);
  ok('PRIO_PATH 的值正好覆盖 PRIO_DS 四个 ds（登记自洽）',mp.pathCoversDs===true,
    {path:mp.pathVals,ds:pr.prioDs});
  Object.keys(mp.pathExists).forEach(function(k){
    ok('STRUCT 路径「'+k+'」真实存在（否则映射永远不命中）',mp.pathExists[k]===true,mp.pathExists[k]);
  });
  ok('[机制复现] 传 STRUCT 二级键 tasks → 映射静默不发生（这就是当初的坑）',
    mp.wrongPathSilent==='P0',mp.wrongPathSilent);
  ok('传正确 STRUCT 路径 dev/tasks → P0 变 Ⅰ',mp.rightPathMaps==='Ⅰ 重要且紧急',mp.rightPathMaps);
  ok('boot 同款表达式 normalize() 之后 P1 已变 Ⅱ',mp.loadPath==='Ⅱ 重要不紧急',mp.loadPath);

  // ---------- O 排序权重 ----------
  const od=o.order;
  sec('③ 排序权重：Ⅰ→Ⅳ / 空值恒最后 / 表外值位次');
  ok('升序 = Ⅰ Ⅱ Ⅲ Ⅳ',J(od.asc)===J(WANT),od.asc);
  ok('降序 = Ⅳ Ⅲ Ⅱ Ⅰ',J(od.desc)===J(WANT.slice().reverse()),od.desc);
  ok('升序空值恒最后',J(od.ascEmpty)===J(['Ⅰ 重要且紧急','Ⅲ 不重要紧急','']),od.ascEmpty);
  ok('降序空值恒最后（不受方向影响）',J(od.descEmpty)===J(['Ⅲ 不重要紧急','Ⅰ 重要且紧急','']),od.descEmpty);
  ok('升序：表外 P9 在已知四值之后、空值之前',
    J(od.ascUnknown)===J(['Ⅰ 重要且紧急','Ⅳ 不重要不紧急','P9','']),od.ascUnknown);
  ok('两个表外值视为相等（保持原相对顺序）',J(od.ascTwoUnknown)===J(['P9','高']),od.ascTwoUnknown);
  // 【回归守卫·v71 已修复，禁止回退】降序时表外值曾被 rev 一起反转 → 跑到已知四值前面。
  //   空值被刻意定锚在最后（不受方向影响），表外值必须同样享受「位置与方向无关」的待遇，
  //   否则同一份数据换方向看，「历史自由值」的位置从最末跳到最前，违反「表外值排在已知四值之后」。
  //   修复形态：未知值分支提前 return（不乘 rev）。⚠️ 断言体自缺陷期起一字未改。
  ok('[回归守卫] 降序：表外 P9 仍应在已知四值之后（升/降序位次应一致）',
    od.descUnknown[2]==='P9',od.descUnknown);

  // ---------- L 徽标 ----------
  const pl=o.pill;
  sec('④ 徽标：罗马数字 + title 全称 + 四象限配色');
  ok('prioShort 四值 → Ⅰ/Ⅱ/Ⅲ/Ⅳ',J(pl.shortIdx)===J(['Ⅰ','Ⅱ','Ⅲ','Ⅳ']),pl.shortIdx);
  ok('prioShort 表外值原样返回',pl.shortFree==='P9',pl.shortFree);
  ok('prioShort 空值 → 空串',pl.shortEmpty==='',pl.shortEmpty);
  const wantPill={
    'Ⅰ 重要且紧急':'<span class="pill red" title="Ⅰ 重要且紧急">Ⅰ</span>',
    'Ⅱ 重要不紧急':'<span class="pill warn" title="Ⅱ 重要不紧急">Ⅱ</span>',
    'Ⅲ 不重要紧急':'<span class="pill green" title="Ⅲ 不重要紧急">Ⅲ</span>',
    'Ⅳ 不重要不紧急':'<span class="pill blue" title="Ⅳ 不重要不紧急">Ⅳ</span>'
  };
  WANT.forEach(function(v){
    ok('prioPillHTML「'+v+'」= 罗马数字 + title 全称 + 配色',pl.html[v]===wantPill[v],pl.html[v]);
  });
  const quadPills=(pl.render||[]).filter(function(x){return WANT.indexOf(x.ti)>=0});
  ok('真实表格渲染出 ≥4 枚四象限 pill（含种子数据）',quadPills.length>=4,quadPills.length);
  WANT.forEach(function(v){
    const hit=quadPills.filter(function(x){return x.ti===v})[0];
    ok('渲染「'+v+'」只显示罗马数字「'+v.charAt(0)+'」',!!hit&&hit.t===v.charAt(0),hit);
    ok('渲染「'+v+'」带对应配色类',!!hit&&hit.c.indexOf(wantPill[v].match(/pill (\w+)/)[1])>=0,hit);
  });
  ok('徽标页无脏值',(pl.renderDirty||[]).length===0,pl.renderDirty);


  // ---------- W 周报 ----------
  const sh=o.shell;
  ok('设置页恰 1 视图',sh.viewCount===1,sh.viewLabels);
  ok('[v96.1] 左导航条目与标签一一对齐（条数随 SET_TABS，不写死）',
   sh.navCount===sh.navLabels.length&&sh.navLabels.every(function(x){return !!x&&x.length>1}),sh.navLabels);
  ok('[v96.1] 首项仍是账户、末项仍是关于（顺序的端点锚）',
    sh.navLabels[0]==='账户'&&sh.navLabels[sh.navLabels.length-1]==='关于',sh.navLabels);
  ok('默认落在「账户」',sh.defaultOn==='账户',sh.defaultOn);
  ok('两段壳 .set-shell 存在',sh.hasShell===true);
  (sh.tabs||[]).forEach(function(t){
    ok('点第 '+(t.i+1)+' 格「'+t.label+'」→ on 类跟着切',t.on===t.label,{want:t.label,got:t.on});
    ok('「'+t.label+'」右侧内容非空（'+t.len+' 字节）',t.len>40,t.len);
    ok('「'+t.label+'」无脏值',(t.dirty||[]).length===0,t.dirty);
  });
  ok('8 格内容两两不同（不是同一块内容复用）',(sh.bodyDistinct||[]).length===0,sh.bodyDistinct);
  ok('账户与安全含必写 hint（邮箱/密码/2FA/第三方/API 口令）',sh.accHint===true);
  ok('账户与安全显示本机设备号前缀',sh.accDevice===true);
  // 【v72·需求 C】5 项 → 4 项：删除与「数据与备份」重复的「备份与还原」「本机数据（清空）」两行。
  // 【v83】「云同步手机号」那行已删：它与云同步卡片的已登录态重复，手机号只在卡片里出现一次
  ok('账户三项真入口齐全（设备/上次同步/前往数据与备份）',
    sh.accItems.设备&&sh.accItems.同步&&sh.accItems.备份入口,sh.accItems);
  ok('账户恰 3 个 .nprow（删掉重复的手机号行）',sh.accRowCount===3,sh.accRowCount);
  ok('账户与安全 0 个 export / import / clear 按钮（不再复制「数据与备份」的控件）',
    sh.accNoExportClear===0,sh.accNoExportClear);
  ok('「前往『数据与备份』」按钮恰 1 个且走 data-settab="data"',sh.accGotoCount===1,sh.accGotoCount);
  ok('账户区不再有「备份与还原 / 本机数据 / 清空数据」整行入口',
    (sh.accNoOldCopy||[]).length===0,{bad:sh.accNoOldCopy,rows:sh.accRowLabels});
  ok('账户与安全无「即将上线/敬请期待」式灰话术',(sh.accGray||[]).length===0,sh.accGray);
  ok('账户与安全无灰按钮（disabled / off / pointer-events:none / 无 data-act）',
    (sh.accDisabledBtns||[]).length===0,sh.accDisabledBtns);
  // 【v83】「去登录」跳转已取消：登录表单直接放在账户格里，不再需要跨格跳。
  //   两格互跳的指路按钮改由 data.js 的静态断言守（数据格 → 账户、账户 → 数据）。

  const ac=o.acct;
  sec('⑦b 账户与安全：未登录 / 已登录两态都要能渲染');
  // 【v83】账户格改为「设备号 / 上次同步 / 数据指路 + 云同步卡片」：
  //   · 原来是「未登录 + 去登录（跳数据格）」，现在登录表单直接在本格，没有跳转了；
  //   · file:// 下 syncSectionHTML 只出「本地模式」说明，登录后的掩码/退出按钮在 https 分支，
  //     本探针跑在 file://，只能验到「两态都不炸、手机号不裸露」。
  ok('未登录：账户格渲染出云同步卡片（file:// 为本地模式说明）',ac.loggedOut.syncCard===true,ac.loggedOut);
  ok('未登录：无脏值（syncState.user 为空不抛错）',(ac.loggedOut.dirty||[]).length===0,ac.loggedOut.dirty);
  ok('已登录：手机号被掩码（不裸露 13812345678）',ac.loggedIn.noRawPhone===true,ac.loggedIn);
  ok('已登录：无脏值',(ac.loggedIn.dirty||[]).length===0,ac.loggedIn.dirty);

  // ---------- 6 个设置项真生效 ----------
  const ef=o.effect;
  sec('⑧ 6 个设置项真生效（不是只写进配置）');
  ok('timeFmt=24 → 14:30',ef.fmt24==='14:30',ef.fmt24);
  ok('timeFmt=12 → 下午 2:30',ef.fmt12==='下午 2:30',ef.fmt12);
  ok('12 制上午档 09:05 → 上午 9:05',ef.fmt12Am==='上午 9:05',ef.fmt12Am);
  ok('12 制正午 12:00 → 下午 12:00',ef.fmt12Noon==='下午 12:00',ef.fmt12Noon);
  ok('12 制 00:10 → 上午 12:10',ef.fmt12Mid==='上午 12:10',ef.fmt12Mid);
  ok('非法值原样返回（--:--）',ef.fmtBad==='--:--',ef.fmtBad);
  ok('番茄钟记录页：12 制下渲染成「下午 2:30」',
    ef.pomoCell12.has12===true&&ef.pomoCell12.has24===false,ef.pomoCell12);
  ok('切 12 制后存储仍是 24 制（startAt 仍 14:30）',ef.pomoStoreStill24==='14:30',ef.pomoStoreStill24);
  ok('切回 24 制后渲染恢复 14:30（可逆）',
    ef.pomoCell24.has24===true&&ef.pomoCell24.has12===false,ef.pomoCell24);
  ok('weekStartDay=mon → 窗口周一→周日',
    (function(){var d=new Date(ef.diffDates.mon.ws+'T00:00:00');return d.getDay()===1})(),ef.diffDates.mon);
  ok('weekStartDay=sun → 窗口周日→周六',
    (function(){var d=new Date(ef.diffDates.sun.ws+'T00:00:00');return d.getDay()===0})(),ef.diffDates.sun);
  ok('两窗口确实不同（对称差两天都存在）',
    !!ef.diffDates.sunOnly&&!!ef.diffDates.monOnly,ef.diffDates);
  ok('本周行动过滤：mon 口径下「周一独有」命中、「太阳独有」不命中',
    ef.filterMon&&ef.filterMon.a===false&&ef.filterMon.b===true,ef.filterMon);
  ok('本周行动过滤：sun 口径下「太阳独有」命中、「周一独有」不命中',
    ef.filterSun&&ef.filterSun.a===true&&ef.filterSun.b===false,ef.filterSun);
  ok('仪表盘真实渲染：mon 口径「本周行动」卡里只出现「周一独有」',
    ef.renderMon&&ef.renderMon.found===true&&ef.renderMon.monOnly===true&&ef.renderMon.sunOnly===false,ef.renderMon);
  ok('仪表盘真实渲染：sun 口径「本周行动」卡里只出现「太阳独有」',
    ef.renderSun&&ef.renderSun.found===true&&ef.renderSun.sunOnly===true&&ef.renderSun.monOnly===false,ef.renderSun);
  // 【v93】日历已删：showWeekNo / showHoliday 两条渲染断言随之移除
  ok('defPrio 预填 task.priority',ef.defTask.priority==='Ⅲ 不重要紧急',ef.defTask);
  ok('defPrio 预填 level.priority',ef.defLevel.priority==='Ⅲ 不重要紧急',ef.defLevel);
  ok('defPrio 预填 action.priority',ef.defAction.priority==='Ⅲ 不重要紧急',ef.defAction);
  ok('defPrio 预填 ending.priority',ef.defEnding.priority==='Ⅲ 不重要紧急',ef.defEnding);
  ok('无 priority 字段的 note 不被加 priority',J(ef.defNote)===J({}),ef.defNote);
  ok('defDate=tomorrow 预填 task.due = 明天',ef.defTask.due===ef.tomorrow,{got:ef.defTask.due,want:ef.tomorrow});
  ok('defDate 不再预填 action.dueDate',!ef.defAction.dueDate,{got:ef.defAction.dueDate});
  ok('空值不覆盖 newDef：priority 保留 Ⅰ',ef.noOverride.priority==='Ⅰ 重要且紧急',ef.noOverride);
  ok('空值不覆盖 newDef：dueDate 保留 2030-01-01',ef.noOverride.dueDate==='2030-01-01',ef.noOverride);
  ok('空值不覆盖 newDef：行动 status「待办」没被冲掉',ef.noOverride.status==='待办',ef.noOverride);
  ok('空值不覆盖 newDef：startDate 没被冲掉',ef.noOverride.startDate==='2020-01-01',ef.noOverride);
  ok('defDate="" → 不预填任务日期',!ef.defNoDate.due,ef.defNoDate);
  ok('defDate="" → 不预填行动日期',!ef.defNoDateAction.dueDate,ef.defNoDateAction);
  ok('defPrio="" → 不预填优先级',!ef.defEmpty.priority,ef.defEmpty);
  ok('真实链路 newRec：新建任务恰 +1 条',ef.newRec.n===1,ef.newRec);
  ok('真实链路 newRec：预填 defPrio = Ⅳ',ef.newRec.prio==='Ⅳ 不重要不紧急',ef.newRec);
  ok('真实链路 newRec：预填 defDate = 今天',ef.newRec.due===ef.newRec.today,ef.newRec);

  const pe=o.persist;
  sec('⑨ 设置真落盘（scheduleSave 防抖 500ms 后 localStorage 里必须有）');
  ok('6 个设置项控件存在（timeFmt）',pe.ctrlExists===true);
  ok('改 timeFmt 下拉 → data.settings 立即变 12',pe.written.timeFmt==='12',pe.written);
  ok('改 defPrio 下拉 → data.settings 变 Ⅱ',pe.written.defPrio==='Ⅱ 重要不紧急',pe.written);
  ok('改完挂了防抖定时器（scheduleSave 被调用）',pe.pending===true,pe.pending);
  ok('落盘后 localStorage.settings.timeFmt = 12',pe.persisted.timeFmt==='12',pe.persisted);
  ok('落盘后 localStorage.settings.defPrio = Ⅱ',pe.persisted.defPrio==='Ⅱ 重要不紧急',pe.persisted);

  // ---------- D 弹窗层级 ----------
  const md=o.modal;
  sec('⑩ 弹窗层级：头部只有数据集名 / 标题大号行 / 三钮 / 粘底');
  ok('弹窗能打开',md.opened===true);
  ok('头部标题 = 数据集名「任务」',md.headH2==='任务',md.headH2);
  ok('头部不再有 desc 副标题',md.headHasP===false,md.headHasP);
  ok('头部不再重复记录名',md.headHasRecordName===false,md.headText);
  // 【回归守卫·v71 已修复，禁止回退】「正文第一行是大号标题」曾未达成：派生统计段排在属性段之前，
  //   打开记录先看到「进度与统计」再看到 19px 标题 → 层级是倒的。
  //   修复形态：recordModalBody 内三趟稳定分拣 base → derived → links（defaultSections 未动）。
  //   ⚠️ 断言体自缺陷期起一字未改。
  ok('[回归守卫] 正文第一行就是大号标题（.nprow-title 之前不应有其它段）',
    /nprow-title/.test(md.titleFirst||''),{firstRow:md.titleFirst,order:md.orderProof});
  // v71 裁决：桌面端详情面板头部**保持不变**（数据集名 + 记录名副标题），port7 锚着这条契约。
  //   这里把它锁住，防止将来有人「顺手统一」把面板副标题也删掉。
  ok('详情面板头部仍显示记录名（数据集名 + 记录名副标题，v71 裁决不变）',
    md.detail&&md.detail.opened===true&&md.detail.h2==='任务'&&md.detail.hasRecName===true,
    md.detail);
  // 【v71 裁决·补齐覆盖】详情面板正文段序 = 属性 → 统计 → 关联（与弹窗一致，**不分岔**）。
  //   背景：recordModalBody 是弹窗与面板**共用**的（.dp-body 直接调它），段序修复必然连带面板；
  //     裁决结果=保持现状不分岔（同一函数输出两种层级，认知负担更大）。
  //   ⚠️ 这处契约**此前无任何断言覆盖**（port7 只有「面板含记录标题」与「面板就地切换」，
  //     没有任何段序断言）——所以 port7 82/0 证明不了段序没破。本条是新增覆盖。
  //   ⚠️ 判据写成「相对顺序」而不是写死段标题数组：属性段必须第 1，「统计」必须早于「关联」，
  //     这样以后段标题文案改了也不会假红（避免把断言做成实现快照）。
  ok('详情面板正文段序 = 属性 → 统计 → 关联（与弹窗一致，v71 裁决定案）',(function(){
    var s=(md.detail&&md.detail.sects)||[];
    if(s.length<2)return false;
    var iD=s.indexOf('进度与统计'),iL=s.indexOf('关联'),iB=-1;
    for(var i=0;i<s.length;i++){if(s[i]!=='进度与统计'&&s[i]!=='关联'){iB=i;break}}
    if(iB!==0)return false;                 // 属性段必须在最前
    if(iD>=0&&iL>=0)return iD<iL;           // 统计必须早于关联
    return iD>0||iL>0;
  })(),{sects:md.detail&&md.detail.sects,titleRowIdx:md.detail&&md.detail.titleRowIdx});
  ok('恰 1 个大号标题行',md.titleRows===1,md.titleRows);
  ok('标题行内是大号输入框 .npin',md.titleHasInput===true);
  ok('标题行不再带 .npk 标签',md.titleNoLabel===true);
  ok('底部三钮齐全：删除 / 取消 / 保存',
    (md.footerBtns||[]).join(',')==='删除,取消,保存',md.footerBtns);
  ok('底部栏 position:sticky',md.footerSticky==='sticky',md.footerSticky);
  ok('正文确实超长（可滚）',md.stickyProof&&md.stickyProof.overflow>0,md.stickyProof);
  ok('正文滚到底后底部栏仍完整可见（真粘底）',
    md.stickyProof&&md.stickyProof.visible===true,md.stickyProof);
  ok('弹窗无脏值',(md.dirty||[]).length===0,md.dirty);

  // ---------- B 图书馆 ----------
  const lb=o.lib;
  sec('⑪ 图书馆：快速新增入口 + 点了真能建库落盘');
  ok('快速新增里有「图书馆」',lb.hasLib===true,lb.quickOpts);
  ok('快速新增面板渲染出图书馆卡片',lb.cardExists===true);
  ok('卡片文案含「图书馆」',(lb.cardLabel||'').indexOf('图书馆')>=0,lb.cardLabel);
  ok('点了之后 ui.sel 指向 collection',lb.selDs==='collection',lb.selDs);
  ok('点了之后真的先建出一条 collection 记录',lb.selIsNew===true);
  ok('新建编辑器里有名称输入框',lb.inputExists===true);
  ok('输入即写进 data（真实 input 事件）',lb.liveName==='图书馆探针·书',lb.liveName);
  ok('底部有保存/完成钮',/保存|完成/.test(lb.saveBtnText||''),lb.saveBtnText);
  ok('保存后 collection 恰 +1 条',lb.added===1,{n:lb.afterN,a:lb.added});
  ok('保存后已落盘到 localStorage',lb.persisted===true);
  ok('图书馆页真实渲染出这条',lb.pageShows===true);
  ok('图书馆页无脏值',(lb.pageDirty||[]).length===0,lb.pageDirty);

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  if(process.env.SHOW_EXTRA){
    console.log('\n---- 附加取证 ----');
    console.log('排序(降序含P9): '+J(o.order.descUnknown));
    console.log('跨年差异: '+J(o.weekly.crossYearDiff));
    console.log('映射机制: wrongPath='+J(o.map.wrongPathSilent)+' rightPath='+J(o.map.rightPathMaps));
  }
  process.exit(fail?1:0);
}
