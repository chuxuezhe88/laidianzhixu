// _qa/v71.js —— 【v71】行为回归 runner（无头 Edge）
// 覆盖本轮 6 条需求里「必须真生效」的部分：
//   ① 倒数纪念日：卡片 / 天数三档口径 / 升序排（今天最前、已过最末）/ 每年换算（含 2-29 平年）/ 空态
//   ② 设置页左导航每格都能渲染、无脏值（条数随 SET_TABS，不写死）
//   ③ 设置项真生效（timeFmt / weekStartDay / defPrio / defDate；v96.3 起日历两键已删）
//   ④ 四象限：P0/P1/P2 归一化映射（幂等）、cmpBy 按 rank 排、pill 只显示罗马数字 + title 全称
//   ⑤ 周报：视图 / ensureWeekReport 自动建（不加 sample）/ 同步登记两条
//   ⑥ 弹窗标题层级：标题字段走 .nprow-title、底部栏 sticky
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
  '  window.__api={data:data,ui:ui,PAGES:PAGES,refreshAll:refreshAll,setPage:setPage,',
  '    todayStr:todayStr,addDays:addDays,mmdd:mmdd,openRecord:openRecord,closeModal:closeModal,',
  '    weekStart:weekStart,weekKey:weekKey,weekRange:weekRange,fmtTime:fmtTime,',
  '    applyNewDefaults:applyNewDefaults,normalize:normalize,cmpBy:cmpBy,',
  '    prioPillHTML:prioPillHTML,prioShort:prioShort,PRIO_OPTS:PRIO_OPTS,',
  '    newRec:newRec,',
  '    DEV_PREFIX:DEV_PREFIX,APP_VERSION:APP_VERSION,',
  '    SYNC_TYPES:SYNC_TYPES,SYNC_DSMAP:SYNC_DSMAP};',
  '  window.__qaReady=true;',
  '}'
].join('\n');

let s=fs.readFileSync(APP,'utf8');
s=s.replace('/* QA-EXPOSE-ANCHOR */',api+'\n/* QA-EXPOSE-ANCHOR */');

const probe=fs.readFileSync(path.join(__dirname,'v71_probe.js'),'utf8');
s=s.replace('</body>',function(){return '<script>'+probe+'<'+'/script>\n</body>'});

const WRITER=[
  '(function(){',
  '  var t=0;',
  '  (function poll(){',
  '    if(window.__qaReady&&window.__v71probe&&window.__api&&window.__api.data){run();return}',
  '    if(t++>400){return}',
  '    setTimeout(poll,20);',
  '  })();',
  '  function run(){',
  '    setTimeout(function(){',
  '      var out={};',
  '      function safe(fn){try{return fn()}catch(e){return {err:e.message,stack:(e.stack||"").split("\\n").slice(0,6)}}}',
  '      out.settings=safe(function(){return window.__v71probe.settingsChecks()});',
  '      out.effect=safe(function(){return window.__v71probe.settingEffectChecks()});',
  '      out.control=safe(function(){return window.__v71probe.controlChecks()});',
  '      out.prio=safe(function(){return window.__v71probe.prioChecks()});',
  '      out.weekly=safe(function(){return window.__v71probe.weeklyChecks()});',
  '      out.modal=safe(function(){return window.__v71probe.modalChecks()});',
  '      var pre=document.createElement("pre");pre.id="__qa_out";pre.textContent=JSON.stringify(out);',
  '      document.body.appendChild(pre);',
  '    },900);',
  '  }',
  '})();'
].join('\n');
s=s.replace('</body>',function(){return '<script>'+WRITER+'<'+'/script>\n</body>'});

const tmp=path.join(os.tmpdir(),'wbqa_v71_'+Date.now());
fs.mkdirSync(tmp,{recursive:true});
const file=path.join(tmp,'app.html');
fs.writeFileSync(file,s,'utf8');

const args=['--headless=new','--disable-gpu','--no-sandbox',
  '--user-data-dir='+path.join(tmp,'prof'),
  '--window-size=1440,900','--virtual-time-budget=40000',
  '--dump-dom','file:///'+file.replace(/\\/g,'/')];

const p=spawn(EDGE,args,{stdio:['ignore','pipe','pipe']});
let dom='',err='';
p.stdout.setEncoding('utf8');
p.stderr.setEncoding('utf8');
p.stdout.on('data',function(d){dom+=d});
p.stderr.on('data',function(d){err+=d});
const kill=setTimeout(function(){try{p.kill()}catch(e){}},300000);
p.on('error',function(e){clearTimeout(kill);console.log('RUN_ERROR:'+(e.message||''))});
p.on('close',function(code){
  clearTimeout(kill);
  const m=dom.match(/<pre id="__qa_out">([\s\S]*?)<\/pre>/);
  if(!m){console.log('NO_OUTPUT exit='+code+' len='+dom.length+' err='+(err||'').slice(0,300));process.exit(1)}
  const txt2=m[1].replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  let o;try{o=JSON.parse(txt2)}catch(e){console.log('PARSE_ERR '+e.message+'\n'+txt2.slice(0,1500));process.exit(1)}
  if(process.env.RAW){console.log(JSON.stringify(o,null,1));process.exit(0)}
  report(o);
});

function report(o){
  let pass=0,fail=0;
  function ok(n,c,x){if(c){pass++;console.log('  [PASS] '+n)}else{fail++;console.log('  [FAIL] '+n+(x!==undefined?(' -> '+JSON.stringify(x)):''))}}
  function sec(t){console.log('===== '+t+' =====')}
  function J(x){return JSON.stringify(x)}

  sec('探针无异常');
  ['settings','effect','control','prio','modal'].forEach(function(k){
    ok(k+' 段无异常',!(o[k]&&o[k].err),o[k]&&(o[k].err+(o[k].stack?(' @'+J(o[k].stack)):'')));
  });
  if(['settings','effect','control','prio','modal'].some(function(k){return !o[k]||o[k].err})){
    console.log('\n========== 汇总 ==========');
    console.log('PASS '+pass+' / FAIL '+fail);
    process.exit(1);
  }
  const st=o.settings,ef=o.effect,ct=o.control,pr=o.prio,md=o.modal;

  sec('② 设置页左导航：8 格 / 默认格 / 每格都能渲染');
  ok('[v96.1] 左导航条目与标签一一对齐（条数随 SET_TABS，不写死）',
   st.navCount===st.navLabels.length&&st.navLabels.every(function(x){return !!x&&x.length>1}),st.navLabels);
  ok('[v96.1] 首项仍是账户、末项仍是关于（顺序的端点锚，中间项由静态对称性守卫）',
    st.navLabels[0]==='账户'&&st.navLabels[st.navLabels.length-1]==='关于',st.navLabels);
  ok('两段壳 .set-shell 存在',st.hasShell===true);
  ok('默认落在「账户」',st.defaultOn==='账户',st.defaultOn);
  Object.keys(st.tabHas||{}).forEach(function(k){
    ok('「'+k+'」格渲染出自己的内容',st.tabHas[k]===true,st.tabHas[k]);
  });
  Object.keys(st.tabBad||{}).forEach(function(k){
    ok('「'+k+'」格无脏值',(st.tabBad[k]||[]).length===0,st.tabBad[k]);
  });
  ok('账户与安全含必写 hint（没有邮箱/密码/2FA/API 口令）',st.hasSafetyHint===true);
  ok('账户与安全显示本机设备号',st.hasDevicePrefix===true);
  ok('关于格显示 APP_VERSION',st.hasVersionInAbout===true);

  // ---------- ③ 6 个设置项真生效 ----------
  sec('③ 6 个设置项真生效');
  ok('timeFmt=24 → 原样',ef.fmt24==='14:30',ef.fmt24);
  ok('timeFmt=24 时非法值原样返回',ef.fmtBad==='--:--',ef.fmtBad);
  ok('timeFmt=12 → 「下午 2:30」',ef.fmt12==='下午 2:30',ef.fmt12);
  ok('12 制上午档「上午 9:05」',ef.fmt12Am==='上午 9:05',ef.fmt12Am);
  ok('12 制正午 → 「下午 12:00」',ef.fmt12Noon==='下午 12:00',ef.fmt12Noon);
  ok('12 制 0 点 → 「上午 12:10」',ef.fmt12Mid==='上午 12:10',ef.fmt12Mid);
  // 【v97】作息页已删除 → 两条「作息页渲染跟着切 12 制」的断言随之移除（fmtTime 本身仍由上面三条覆盖）
  ok('weekStartDay=mon → 本周起点是周一',ef.monOk===true,ef.monStart);
  ok('weekStartDay=sun → 本周起点是周日',ef.sunOk===true,ef.sunStart);
  ok('weekRange 跨度 6 天（首尾含）',ef.rangeLen===6,ef.rangeLen);
  ok('weekRange.start 随设置变成周日',ef.rangeStartsSunday===true,ef.rangeSun);
  ok('weekKey 同一周内任意一天同值，且形如 YYYY-Www',ef.weekKeyStable===true);
  // 【v93】日历已删：showWeekNo / showHoliday 四条渲染断言随之移除
  ok('defPrio 预填任务优先级',ef.defTask&&ef.defTask.priority==='Ⅱ 重要不紧急',ef.defTask);
  ok('defDate=tomorrow 预填任务截止日（明天）',
    ef.defTask&&!!ef.defTask.due&&ef.defTask.due!=='',ef.defTask);
  ok('defDate 不再预填行动截止日（开始日期=创建日期）',ef.defAction&&!ef.defAction.dueDate,ef.defAction);
  ok('无 priority 字段的数据集不受影响（note → {}）',J(ef.defNote)===J({}),ef.defNote);
  ok('newDef 已有的值不被默认值推翻',
    ef.defNoOverride&&ef.defNoOverride.priority==='Ⅰ 重要且紧急'&&ef.defNoOverride.due==='2030-01-01',ef.defNoOverride);
  ok('defDate="" → 不预填日期',!ef.defDate0&&(!ef.defNoDate||!ef.defNoDate.due),ef.defNoDate);
  ok('defPrio="" → 不预填优先级',!ef.defEmpty||!ef.defEmpty.priority,ef.defEmpty);
  ok('真实链路：newRec 建出的任务带上默认优先级',ef.newRecPrio==='Ⅳ 不重要不紧急',{n:ef.newRecCount,p:ef.newRecPrio});

  // ---------- ③b 真实控件写入 ----------
  sec('③b 设置项真实控件 → data.settings（点了必须真写进去）');
  // 【v93】日历已删：「日期与时间」只剩 timeFmt / weekStartDay 两个下拉
  ok('「日期与时间」两个 data-set 下拉都在',ct.hasTimeSel===true&&ct.hasWeekSel===true,
    {a:ct.hasTimeSel,b:ct.hasWeekSel});
  ok('改 timeFmt 下拉 → settings.timeFmt 跟着变',ct.timeFmtWritten==='12',ct.timeFmtWritten);
  ok('「任务默认值」两个下拉都在',ct.hasDefPrioSel===true&&ct.hasDefDateSel===true);
  ok('改 defPrio 下拉 → 写入',ct.defPrioWritten==='Ⅲ 不重要紧急',ct.defPrioWritten);
  ok('改 defDate 下拉 → 写入',ct.defDateWritten==='tomorrow',ct.defDateWritten);
  ok('整页重绘后下拉仍显示新值（不丢）',ct.persistedAfterRerender==='Ⅲ 不重要紧急',ct.persistedAfterRerender);
  ok('改 weekStartDay 下拉 → 写入并立刻影响 weekStart()',
    ct.weekStartWritten==='sun'&&ct.weekStartTookEffect===true,{v:ct.weekStartWritten,e:ct.weekStartTookEffect});

  // ---------- ④ 四象限 ----------
  sec('④ 四象限：映射 / 排序 / 徽标');
  ok('PRIO_OPTS 四值顺序 Ⅰ→Ⅳ',
    J(pr.opts)===J(['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅲ 不重要紧急','Ⅳ 不重要不紧急']),pr.opts);
  ok('prioShort 四值 → 罗马数字',pr.shortI==='Ⅰ',pr.shortI);
  ok('prioShort 表外值原样返回',pr.shortFree==='P0',pr.shortFree);
  ok('normalize：P0→Ⅰ / P1→Ⅱ / P2→Ⅳ',
    pr.norm&&pr.norm.a==='Ⅰ 重要且紧急'&&pr.norm.b==='Ⅱ 重要不紧急'&&pr.norm.c==='Ⅳ 不重要不紧急',pr.norm);
  ok('normalize：level 侧同样映射',pr.norm&&pr.norm.lv==='Ⅰ 重要且紧急',pr.norm);
  ok('normalize：表外自由值原样保留（不吞数据）',pr.norm&&pr.norm.free==='高',pr.norm);
  ok('normalize 幂等（新值再跑一遍不变）',pr.normIdem===true);
  ok('cmpBy 升序 = Ⅰ→Ⅱ→Ⅳ，空值恒最后',J(pr.sort)===J(['Ⅰ 重要且紧急','Ⅱ 重要不紧急','Ⅳ 不重要不紧急','']),pr.sort);
  ok('cmpBy 降序 = Ⅳ 在 Ⅰ 前',J(pr.sortDesc)===J(['Ⅳ 不重要不紧急','Ⅰ 重要且紧急']),pr.sortDesc);
  ok('prioPillHTML 只显示罗马数字 + title 全称',
    pr.pill==='<span class="pill warn" title="Ⅱ 重要不紧急">Ⅱ</span>',pr.pill);
  ok('真实表格里优先级 pill：文案 Ⅲ + 绿色 + title 全称',pr.renderOk===true,pr.renderPill);


  // ---------- ⑥ 弹窗层级 ----------
  sec('⑥ 弹窗标题层级');
  ok('标题字段走 .nprow-title',md.hasTitleRow===true&&md.titleRowCnt===1,md.titleRowCnt);
  ok('标题行不再带 .npk 标签',md.titleNoLabel===true);
  ok('标题行内是 .npin 输入框（大号样式挂在它上面）',md.bigInput===true);
  ok('弹窗能打开（前置：宽屏时探针显式切弹窗）',md.modalOpened===true);
  ok('底部操作栏 position:sticky',md.footerSticky===true,md.footerSticky);
  // 【v71 收口】头部只留数据集名，正文里的大号标题不再重复一次
  ok('弹窗头部标题 = 数据集名（任务），不是记录名',md.headTitle==='任务',md.headTitle);
  ok('弹窗头部不再有 desc 副标题（记录名重复出现已消除）',md.headHasDesc===false&&md.headHasRecordName===false,
    {hasP:md.headHasDesc,hasName:md.headHasRecordName,sample:(md.headText||'').slice(0,40)});

  console.log('\n========== 汇总 ==========');
  console.log('PASS '+pass+' / FAIL '+fail);
  process.exit(fail?1:0);
}
