// ⚠️ 【自证统计口径·2026-11-04】不要用 `grep ✅` 判断这套件是否通过：
//   每个变异体自己都会打一行 ✅（目标断言已捕获），所以「锚点缺失 / 构造失败」时，
//   日志里照样有 ✅ —— 用 grep 统计会把它当成绿（实测踩过）。
//   正确姿势：① 看**退出码**（锚点缺失计入 bad → exit 1）；
//             ② 或跑 `node _qa/mut_audit.js`（会显式打 `❌ 锚点缺失：<套件>:<变异 id>`）。
//   锚点缺失必须显式判红：变异体构造不出来 = 这条覆盖等于不存在，比断言松更隐蔽。
// _qa/mut11_dyn.js —— 第八批（2026-10-15）的**动态变异自证**：变异副本（临时文件）交给 port11 实跑，断言必须变红。
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'..');
const APP=path.join(ROOT,'工作生活台.html');
const real=fs.readFileSync(APP,'utf8');

const mutations=[
  {n:'D1 今日到期任务放宽为「含已完成」',
   from:"filter:function(r){var td=todayStr();return !!r.due&&r.due<=td&&!isDone('task',r)}",
   to:"filter:function(r){var td=todayStr();return !!r.due&&r.due<=td}",
   expect:['不含「今天到期已完成」','不含「逾期已完成」','视图计数 = 2']},
  {n:'D5 今日到期任务日期不再标红',
   from:"+'<span class=\"meta\" style=\"color:var(--red)\">'+esc(r.due)+' · '+esc(cd(r.due))+'</span></div>';",
   to:"+'<span class=\"meta\">'+esc(r.due)+' · '+esc(cd(r.due))+'</span></div>';",
   expect:['日期标红（内联 var(--red)）']},
  {n:'D6 actTodayFilter 漏掉暂停（暂停项重新进今日）',
   from:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;",
   to:"function actTodayFilter(r){\n  if(isClosed(r))return false;",
   expect:['暂停不出现','两次渲染计数一致']},
  {n:'D7 actTodayFilter 重新排除父任务已完成',
   from:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;\n  return true;\n}",
   to:"function actTodayFilter(r){\n  if(isClosed(r))return false;\n  if(isPaused(r))return false;\n  var tk=findById(data.dev.tasks,r.taskId);\n  if(tk&&tk.status==='已完成')return false;\n  return true;\n}",
   expect:['父任务已完成的行动仍出现']},
  // 【v86 退役】D8：打卡四档区（view.checkin）的测点在 act_logs，port11 已不覆盖该区；四档区现有 data.js 的 act_logs 静态锚守

  // {n:'D8 打卡视图关掉「今日待打卡」勾选区',
  //  from:"  if(view.checkin)h+=checkinTodoHTML();",
  //  to:"",
  //  expect:['打卡视图顶部有「今日待打卡」区','待打卡习惯渲染了勾选框']},

  {n:'D9 onChange 的 checkin 拦截被删（勾选不再打卡）',
   from:"    if(chk==='checkin'){checkinHabit(el.getAttribute('data-id'));return}\n",
   to:"",
   expect:['勾选 → 新建 1 条打卡','打完卡 → 待打卡计数 -1']},
  {n:'D10 校准区「关卡」视图错挂到 task（跨数据集串味）',
   from:"  {key:'olv',label:'关卡',type:'orphanSet',ds:'level'},",
   to:"  {key:'olv',label:'关卡',type:'orphanSet',ds:'task'},",
   expect:['关卡视图只显示关卡类断点']},
  {n:'D11 校准区「行动」视图错挂到 habit',
   from:"  {key:'oac',label:'行动',type:'orphanSet',ds:'action'},",
   to:"  {key:'oac',label:'行动',type:'orphanSet',ds:'habit'},",
   expect:['行动视图只显示行动类断点']},
  // 【素质 v2·2026-10-19】锚点改 quality/list 的新 newDef（base/max 已删）
  // 【v86 退役】D12：身体数据（fitbody）v42 已整套删除，视图复活无对象；反向守卫由 data.js 的 mustNot 承担

  // {n:'D12 身体数据视图复活（子模块删除被回退）',
  //  from:"    newDef:function(){return{source:'由任务 / 关卡产出自动累加'}}}]},",
  //  to:"    newDef:function(){return{source:'由任务 / 关卡产出自动累加'}}},\n  {key:'body',label:'身体数据',type:'table',ds:'fitbody',cols:['weight']}]},",
  //  expect:['quality 页 2 个视图','视图标签 = 属性面板,列表']},

  // 【v86 退役】D13：结局看板 key 已改 end_brd，且「看板必须声明 boardBy」由 mut35:N2 覆盖

  // {n:'D13 结局看板退化成表格（分列消失）',
  //  from:"  {key:'board',label:'看板',type:'board',ds:'ending',boardBy:'status',",
  //  to:"  {key:'board',label:'看板',type:'table',ds:'ending',cols:['year'],",
  //  expect:['4 个状态列','3 张卡片分列（3 列各 1 张，已搁置列空）']},
  // // 【2026-10-21·仪表盘 5 视图】home 末视图改为 weekhabit → 复活锚点同步

  {n:'D14 仪表盘「快速备忘」视图复活（memodel 死入口回归）',
   from:"  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   to:"  {key:'memo',label:'快速备忘',type:'memo'},\n  {key:'weekhabit',label:'本周习惯',type:'weekHabits'}]},",
   expect:['视图标签无「快速备忘」','五视图键 = acttoday,taskdue,weekact,todaycheck,weekhabit']},
  // 【第八批·第四回】锚点改 v45 后的「侧区先放概览」头部
  {n:'D15 侧区「需要关注」卡复活（需求①回退）',
   from:"function asideHTML(p,v){\n  var h=overviewStripHTML(p)?secCard({title:'概览',desc:'本页只读聚合',body:overviewStripHTML(p)}):'';",
   to:"function asideHTML(p,v){\n  if(p.id==='home')return secCard({title:'需要关注',desc:'到期与临近事项',body:''});\n  var h=overviewStripHTML(p)?secCard({title:'概览',desc:'本页只读聚合',body:overviewStripHTML(p)}):'';",
   expect:['侧区「需要关注」卡已删（侧区仅 1 张，且标题=概览）']},
  {n:'D16 侧区「今日待打卡」卡复活',
   from:"  if(p.id==='achieve')return h+secCard({title:'最近解锁',desc:'已解锁的成就',body:miniList(data.achieve.items.filter(function(a){return !!a.unlocked}),'achieve','还没有解锁成就')});",
   to:"  if(p.id==='home')return h+secCard({title:'今日待打卡',desc:'今天还没打卡的习惯',body:miniList(data.habit.defs.filter(function(hb){return !hasLogToday(hb.id)}),'habit','')});\n  if(p.id==='achieve')return h+secCard({title:'最近解锁',desc:'已解锁的成就',body:miniList(data.achieve.items.filter(function(a){return !!a.unlocked}),'achieve','还没有解锁成就')});",
   expect:['侧区「今日待打卡」卡已删（侧区仅「概览」1 张）']},
  // 【v86 退役】D17：打卡日历已并入 action/act_cal（含 calMerge）；日历渲染器由 mut35_dyn:D6 覆盖

  // {n:'D17 打卡日历退化成表格（月历网格消失；第九批·第一回起带 calMerge，锚点同步）',
  //  from:"  {key:'cal',label:'日历',type:'calendar',ds:'habitlog',calMerge:['action']}]},",
  //  to:"  {key:'cal',label:'日历',type:'table',ds:'habitlog',cols:['date']}]},",
  //  expect:['月历网格存在','7 个星期表头']},

  {n:'D18 月历不再按打卡数高亮',
   from:"nt-calcell'+(cn?' on':'')",
   to:"nt-calcell'+(cn?'':'')",
   expect:['今天格子标 on（有打卡或行动）','高亮格数 = 本月有记录（打卡或行动）的天数']},
  {n:'D19 memo 数据集复活（STRUCT.lists 加回 memo）',
   from:"  lists:[],",
   to:"  lists:['memo'],",
   expect:['运行期 data 无 memo 顶层键']},
  {n:'D20 仪表盘「各模块摘要」卡复活',
   from:"  var out=h+pageGridHTML(main,asideHTML(p,v),p.id==='review'?'wide':'');",
   to:"  if(p.id==='home')h+=secCard({title:'各模块摘要',desc:'共 '+PAGES.length+' 个页面的入口与当前状态',body:''});\n  var out=h+pageGridHTML(main,asideHTML(p,v),p.id==='review'?'wide':'');",
   expect:['页面文本无「各模块摘要」标题','页面文本无该卡 desc']},
  {n:'D21 校准区 over 视图复活（全链总览回到左侧）',
   from:"  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},",
   to:"  {key:'olg',label:'打卡',type:'orphanSet',ds:'habitlog'},\n  {key:'over',label:'全链总览',type:'review'},",
   expect:['review 页 6 个视图','over（全链总览）已不在视图里']},
  {n:'D22 侧区「全链总览」卡被删',
   from:"  if(p.id==='review')return h+secCard({title:'全链总览',desc:'只读总览，不做录入',body:reviewHTML()});",
   to:"",
   expect:['侧区恰 2 张卡片（= 概览 + 全链总览）']},
  // 【v86 退役】D23：任务日历 key 已改 tsk_cal；同上由 mut35_dyn:D6 覆盖

  // {n:'D23 任务日历退化成表格',
  //  from:"  {key:'cal',label:'日历',type:'calendar',ds:'task',calField:'due'}]},",
  //  to:"  {key:'cal',label:'日历',type:'table',ds:'task',cols:['due']}]},",
  //  expect:['任务日历有月历网格','任务日历 7 个星期表头']},

  {n:'D24 侧区 quality 卡复活',
   from:"  if(p.id==='review')return h+secCard({title:'全链总览',desc:'只读总览，不做录入',body:reviewHTML()});",
   to:"  if(p.id==='quality')return h+secCard({title:'未挂 / 属性失效的关卡',desc:'未挂属性，或属性已被删除',body:miniList(data.level.items.filter(qualityMissing),'level','')});\n  if(p.id==='review')return h+secCard({title:'全链总览',desc:'只读总览，不做录入',body:reviewHTML()});",
   expect:['侧区卡已删（属性面板视图下仅 1 张「概览」）']},
  // 【v86 退役】D25：素质表格 key 已改 qua_tbl；视图存在性由 data.js 五视图签名守（mut35:N6）

  // {n:'D25 素质表格视图被删',
  //  from:"{key:'list',label:'列表',type:'table',ds:'quality',cols:['source'],",
  //  to:"{key:'list',label:'列表',type:'quality',ds:'quality',",
  //  expect:['表格视图渲染出表','表头含四个派生列（档位/总分/距下一档/关联关卡）']},
  // // 【第八批·第四回·续】结构回归：toolbarHTML 漏闭 → page-grid 被吞进 nt-tool，port11 结构段应抓到

  {n:'D26 toolbarHTML 漏闭 nt-tool（吞正文的结构 bug 回归）',
   from:"  return h+'</div>';\n}\n// —— 闸门：凡有数据源（view.ds）的视图都开放分组/排序配置 ——",
   to:"  return h;\n}\n// —— 闸门：凡有数据源（view.ds）的视图都开放分组/排序配置 ——",
   expect:['page-grid 父级 = #ntPage（不在 nt-tool 内）','page-grid 不在 nt-tool 内（吞并回流已修复）']},
  // 【第八批·第五回】动态变异（配 port12）
  {n:'D27 番茄结束不落记录（fcCommit 被摘）',
   from:"  if(mins>=1){fcCommit(mins);toast('已记入专注 '+mins+' 分钟')}",
   to:"  if(mins>=1){toast('已记入专注 '+mins+' 分钟')}",
   suite:'port12.js',
   expect:['结束 → 新增 1 条记录']},
  {n:'D28 select 空选项补位被删（未选择假显示第一项）',
   from:"  var emptyOpt=hasEmptyOpt?'':'<option value=\"\"'+emptyOptSel+'></option>';\n",
   to:"  var emptyOpt='';\n",
   suite:'port12.js',
   expect:['status 首项 = 空值']},
  // 【v86 退役】D29：vcfgAllowed 白名单已整块删除（全站放开）；收窄方向由 mut35:N14 的竖线门槛覆盖

  // {n:'D29 vcfgAllowed 收窄（原白名单外视图不出配置条）',
  //  from:"function vcfgAllowed(view){return !!view.ds}",
  //  to:"function vcfgAllowed(view){return view.key==='tasks'}",
  //  suite:'port12.js',
  //  expect:['level/board（原白名单外）出现配置条']}

  ];

  function runOne(file,suite){
  return new Promise(function(resolve){
    // 【第八批·第五回】suite 可选：默认 port11；第五回的新变异挂 port12（m.suite 指定）
    const p=spawn(process.execPath,[path.join(__dirname,suite||'port11.js')],
      {env:Object.assign({},process.env,{QA_APP:file}),stdio:['ignore','pipe','pipe']});
    let out='';
    p.stdout.on('data',function(d){out+=d.toString()});
    p.on('close',function(code){resolve({code:code,out:out})});
  });
  }

  (async function(){
  let bad=0;
  for(const m of mutations){
    if(real.indexOf(m.from)<0){console.log('[!!] 变异源串找不到: '+m.n);bad++;continue}
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wbqamut11_'));
    const file=path.join(dir,'app.html');
    let mut=real.replace(m.from,function(){return m.to});
    if(m.also)m.also.forEach(function(x){mut=mut.replace(x.from,function(){return x.to})});
    fs.writeFileSync(file,mut,'utf8');
    const r=await runOne(file,m.suite);
    const failLines=r.out.split('\n').filter(function(l){return l.indexOf('[FAIL]')>=0});
    const caught=m.expect.every(function(x){return failLines.some(function(l){return l.indexOf(x)>=0})});
    console.log((r.code!==0&&caught?'[OK]':'[!!]')+' '+m.n+'  exit='+r.code+'  捕获 '+failLines.length+' 条');
    failLines.slice(0,6).forEach(function(l){console.log('  ↳ '+l.trim())});
    if(!(r.code!==0&&caught))bad++;
    try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}
  }
  console.log(bad?('===== 动态变异自证: '+bad+' 处未咬合 ====='):('===== 动态变异自证: '+mutations.length+'/'+mutations.length+' 均被捕获 ✅ ====='));
  process.exit(bad?1:0);
  })();
