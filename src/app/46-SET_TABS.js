// ============================================================================
// 【v71·设置页】左侧分类导航 + 右侧内容
// 视图从 3 个（数据文件 / 偏好 / 数据概览）收敛成 1 个（设置）：页签条不是导航的正确位置。
//   · 三组信息原本要靠点三次页签才能"看全一眼"，且每加一组设置就多一个页签，页签条会无限变长；
//   · 改成页内左导航后，页签条永远只有一个「设置」，新增分组只往 SET_TABS 里加一行。
// ⚠️ ui.setTab 是**纯内存态**（不进 data、不持久化）：它是"我正在看哪一格"的一次性视角。
// ⚠️ 左导航项用 data-settab（切换 tab），设置项的控件用 data-set（写 data.settings）——
//    **刻意不复用 data-pgfilter**：那是页级筛选的处理器，语义完全不同，串味会把筛选写进设置。
var SET_TABS=[
  {key:'account',label:'账户',icon:'check'},
  {key:'data',label:'数据与备份',icon:'db'},
  {key:'trash',label:'回收站',icon:'trash'},
  {key:'def',label:'任务默认值',icon:'sort'},
  // 【v113】类型池从模块页收回，集中管理
  {key:'types',label:'类型选项',icon:'tag'},
  {key:'datetime',label:'日期与时间',icon:'clock'},
  // 【v134】行动提醒
  {key:'remind',label:'提醒',icon:'clock'},
  // 【v96】番茄钟的时长与自动衔接
  {key:'focus',label:'专注',icon:'timer'},
  {key:'over',label:'数据概览',icon:'chart'},
  // 【P0-C】诊断：存储状态 / 快照回滚 / 损坏隔离副本 / 错误留痕。出问题先看这一格。
  {key:'diag',label:'诊断',icon:'gear'},
  {key:'appear',label:'外观',icon:'moon'},
  {key:'about',label:'关于',icon:'page'}
];
function setTabOf(){
  var k=ui.setTab||'account';
  var hit=false;
  SET_TABS.forEach(function(t){if(t.key===k)hit=true});
  if(!hit){ui.setTab='account';return 'account'}
  return k;
}
// 行式设置：左标签 + 右控件（复用 .nprow / .npk / .npv，不新造一套视觉）
function setRowHTML(label,ctrl,hint){
  return '<div class="nprow"><div class="npk"><span>'+esc(label)+'</span></div>'
    +'<div class="npv">'+ctrl
    +(hint?('<div class="hint" style="margin-top:3px;line-height:1.6">'+esc(hint)+'</div>'):'')
    +'</div></div>';
}
// 设置项下拉：唯一写入通道 = data-set（见 onChange 的 set 分支）
function setSelHTML(key,opts,cur){
  return '<select class="nt-tsel" data-set="'+esc(key)+'">'+opts.map(function(o){
    return '<option value="'+esc(o.value)+'"'+(String(o.value)===String(cur==null?'':cur)?' selected':'')+'>'+esc(o.label)+'</option>';
  }).join('')+'</select>';
}
// 记录总数（「本机数据」一行用）：全部数据集长度之和，派生不落库
function setTotalRecs(){
  var n=0;
  Object.keys(SCHEMA).forEach(function(ds){n+=liveCount(dsList(ds))});
  return n;
}
// —— ① 账户与安全（只做真能用的：不做灰按钮）——
function setAccountHTML(){
  // 【v83】账户格只负责「身份与同步」：设备号、上次同步、云同步表单（含登录/退出）。
  //   原来那行「云同步手机号」已整行删除 —— 它与 syncSectionHTML 的已登录态是同一件事，
  //   两处并存的结果是「已登录 / 退出登录」各渲染两次，改一处必漏一处。
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>账户</h3><p>登录、设备与同步状态；文件与备份在「数据与备份」</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('本机设备号',
    '<code class="set-code">'+esc(DEV_PREFIX)+'</code>'
      +'<button class="nt-tb" data-act="setcopydev" style="margin-left:8px">复制</button>',
    '每条记录的 id 都带这个前缀，两台设备的记录不会互相覆盖');
  h+=setRowHTML('上次同步',
    syncMeta.lastSyncAt?('<b>'+esc(syncTimeText(syncMeta.lastSyncAt))+'</b>'):'<span class="muted">—</span>',
    '从未同步过（或未连接云服务）时显示「—」');
  h+=setRowHTML('数据与备份',
    '<button class="nt-tb" data-settab="data" style="border:1px solid var(--bd2);padding:5px 12px">前往「数据与备份」</button>',
    '共 '+setTotalRecs()+' 条记录；导出 / 导入 / 清空数据都在那一格');
  h+='</div></section>'
    // 云同步表单全站只在这里出现一次（已登录态自带邮箱与退出登录）
    +syncSectionHTML()
    +'<p class="hint" style="line-height:1.8">本应用没有密码、双重验证、第三方登录与 API 口令'
    +'——登录只用邮箱验证码，其余不提供。</p>';
  return h;
}
// —— ② 日期与时间 ——
function setDateTimeHTML(){
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>日期与时间</h3><p>时间怎么写、一周从哪天起、日历标什么</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('时间格式',
    setSelHTML('timeFmt',[{value:'24',label:'24 小时制（14:30）'},{value:'12',label:'12 小时制（下午 2:30）'}],data.settings.timeFmt),
    '影响番茄钟与记录里的时间显示格式');
  h+=setRowHTML('一周从哪天开始',
    setSelHTML('weekStartDay',[{value:'mon',label:'周一'},{value:'sun',label:'周日'}],data.settings.weekStartDay),
    '影响仪表盘「本周行动 / 本周习惯」的区间与周报的周期编号');
  // 【v93】「日历显示周序号 / 日历标注节假日」两个开关随日历视图一起删除
  //   —— 视图没了，开关还能点就是死控件（和 v77/v90/v91 同一条理由）。
  h+='</div></section>';
  return h;
}
// —— ②c 【v134】行动提醒 ——
function setRemindHTML(){
  var yn=[{value:'1',label:'开'},{value:'0',label:'关'}];
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>行动提醒</h3><p>只提醒未完成、未放弃的行动；截止日当天 09:00 起汇总一次</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('行动提醒',
    setSelHTML('reminderOn',yn,data.settings.reminderOn),
    '首页显示「今天 N 个行动到期」提醒条；关闭后不显示');
  h+=setRowHTML('系统通知',
    setSelHTML('reminderSystem',yn,data.settings.reminderSystem),
    '应用运行时发送 Windows / Android 系统通知；关闭时只有应用内提醒');
  h+=setRowHTML('后台提醒',
    setSelHTML('reminderBackground',yn,data.settings.reminderBackground),
    'v136：Android 使用系统闹钟，Windows 关闭窗口后托盘运行；需同时开启系统通知；华为/荣耀还需在系统设置允许自启动');
  h+=setRowHTML('开机启动',
    setSelHTML('reminderAutostart',yn,data.settings.reminderAutostart),
    '仅 Windows；与后台提醒一起使用时，登录后隐藏到托盘');
  h+=setRowHTML('当前状态',
    '<span id="reminderNativeStatus" class="hint">检查中…</span>'
      +'<button class="nt-tb" data-act="reminderstatus" type="button" style="margin-left:8px;border:1px solid var(--bd2);padding:3px 8px">刷新</button>',
    'Android：通知/精确闹钟权限；Windows：托盘与开机启动状态');
  h+=setRowHTML('提醒时间',
    '<b>09:00</b>',
    'MVP 固定时间，不新增提醒时间字段；错过时下次打开补提醒');
  h+=setRowHTML('测试通知',
    '<button class="nt-tb" data-act="remindertest" type="button" style="border:1px solid var(--bd2);padding:5px 12px">发送测试通知</button>',
    '先开启系统通知；Windows / Android 应用运行时生效');
  h+='</div></section>';
  return h;
}
// 两个下拉都只作用于**新建**：改默认值不会动任何已有记录（否则就是「改设置毁历史」）。
// —— ②b 【v96】专注（番茄钟）：时长 + 两条自动衔接 ——
//   时长只影响「下一次开始」的计时长度；已经在跑的计时不受影响（改设置不撕毁当前这一轮）。
function setFocusHTML(){
  var cfg=fcCfg();
  var focusOpts=[15,25,30,45,60].map(function(n){return {value:String(n),label:n+' 分钟'}});
  var restOpts=[5,10,15,20,30].map(function(n){return {value:String(n),label:n+' 分钟'}});
  function sel(key,opts,cur){
    var h='<select class="nt-tsel" data-set="'+key+'">';
    opts.forEach(function(o){
      h+='<option value="'+esc(o.value)+'"'+(String(cur)===String(o.value)?' selected':'')+'>'+esc(o.label)+'</option>';
    });
    return h+'</select>';
  }
  var onoff=[{value:'1',label:'开'},{value:'0',label:'关'}];
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>专注（番茄钟）</h3><p>一轮多久、休息多久、到点之后接不接着走</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('专注时长',sel('pomoFocus',focusOpts,cfg.focus),'一次番茄的长度（5–180 分钟，按分钟取整）');
  h+=setRowHTML('休息时长',sel('pomoRest',restOpts,cfg.rest),'番茄结束后的休息长度（1–60 分钟）');
  h+=setRowHTML('番茄后自动休息',sel('pomoAutoRest',onoff,cfg.autoRest),'关掉后：番茄记录完就停在「结束」状态，等你按开始');
  h+=setRowHTML('休息后自动下一个',sel('pomoAutoNext',onoff,cfg.autoNext),'关掉后：休息结束就停下，不自动开下一个番茄');
  h+='</div></section>';
  return h;
}
function setDefHTML(){
  var pOpts=[{value:'',label:'不预填'}];
  PRIO_OPTS.forEach(function(x){pOpts.push({value:x,label:x})});
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>任务默认值</h3><p>新建记录时的预填值；只影响以后新建的，不改已有记录</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('默认优先级',
    setSelHTML('defPrio',pOpts,data.settings.defPrio),
    '新建任务 / 关卡 / 行动 / 结局时预填四象限里的哪一档');
  h+=setRowHTML('默认日期',
    setSelHTML('defDate',[{value:'today',label:'今天'},{value:'tomorrow',label:'明天'},{value:'',label:'不预填'}],data.settings.defDate),
    '新建任务时预填截止日期、新建行动时预填截止日');
  h+='</div></section>';
  // 【v113】类型池已集中到「类型选项」一格（原来 v83 曾迁到模块页工具栏），本格只剩两行默认值。
  return h;
}
// —— ④ 数据与备份（原「数据文件」页签，逐字搬出，零改动）——
function setDataHTML(){
  // 【2026-10-31·内嵌预览】沙箱文档里文件选择器被浏览器硬禁（异步 SecurityError），
  // 按钮仍在但点了没用 → 必须提前说明「为什么不能用」和「该怎么办」，否则用户只会反复点。
  var sbxNote=inSandbox()
    ?('<p class="hint" style="margin-top:12px;line-height:1.7">'
      +'<b>当前处于内嵌预览</b>：本页跑在 iframe 预览面板里，浏览器安全策略禁止沙箱文档弹出文件选择器，'
      +'所以「选择数据文件」拿不到文件窗口（点了会给出提示并自动打开文本面板）。'
      +'请改用下面的「导出 JSON / 导入 JSON」——它们在这里会以文本面板方式打开，把 JSON 文本全选复制出去即可备份，'
      +'需要恢复时再把文本粘贴回来；想用原来的文件窗口，请在独立浏览器窗口中直接打开本文件。'
      +'</p>')
    :'';
  var nf=!!nativeFileBridge();
  return capPanelHTML()
    // 【v87·入口合并】7 个 → 4 个：
    //   「连接数据文件」+「打开已有文件」→「选择数据文件」（桌面端一个 picker 两用，先读后写，见 pickDataFile）
    //   「另存为备份」→ 并入「导出 JSON」（两者内容逐字节相同，只差文件名前缀）
    //   「打开校准区」→ 挪到「数据概览」格（它是数据治理工具，不是数据存取）
    +'<div class="row">'
    +(nf?'':'<button class="nt-new" data-act="pickfile">选择数据文件</button>')
    +'<button class="nt-tb" data-act="export" style="border:1px solid var(--bd2);padding:5px 12px">导出 JSON</button>'
    +'<button class="nt-tb" data-act="import" style="border:1px solid var(--bd2);padding:5px 12px">导入 JSON</button>'
    +'<button class="nt-tb" data-act="clear" style="border:1px solid var(--red);color:var(--red);padding:5px 12px">清空数据</button>'
    +'<button class="nt-tb" data-act="resetdemo" style="border:1px solid var(--bd2);padding:5px 12px">重置演示数据</button>'
    +'<button class="nt-tb" data-act="factoryreset" style="border:1px solid var(--red);color:var(--red);padding:5px 12px">彻底重置</button></div>'
    +sbxNote
    +'<p class="hint" style="margin-top:12px;line-height:1.7">'
    +((store.mode==='file'||store.mode==='host')?('当前数据文件：<b>'+esc(store.path)+'</b>　每次改动都会自动写入它；要备份就直接复制这个文件。')
      :(nf?'数据保存在 Android 应用私有存储；用下方「导出 JSON」做备份，换机时用「导入 JSON」恢复。'
        :'当前未连接数据文件，数据暂存在浏览器里。点「选择数据文件」选个位置，之后每次改动都会自动存成电脑上的独立文件。'))
    +'</p>'
    // 【v83】云同步表单已移到「账户」：这里只留一行指路，不再渲染第二份登录 UI。
    +'<div class="row" style="margin-top:12px;align-items:center">'
    +'<button class="nt-tb" data-settab="account" style="border:1px solid var(--bd2);padding:5px 12px">前往「账户」登录</button>'
    +'<span class="hint">邮箱登录 / 退出 / 立即同步都在「账户」那一格</span></div>'
    // 【v83】数值口径重算从「任务默认值」迁到这里：它改写的是**历史记录**（结局属性门槛），
    //   与校准区同族，属数据治理；放在「新建预填」那一格是语义错位。
    +qRecalcHTML();
}
// —— ⑤ 数据概览 ——
function setOverHTML(){
  var ov=[['关卡',liveCount(data.level.items)],['任务',liveCount(data.dev.tasks)],['行动',liveCount(data.dev.actions)],
    ['习惯',liveCount(data.habit.defs)],['打卡',liveCount(data.habit.logs)],
    // 【第十批】作息（设置页数据概览）
    ['成就',liveCount(data.achieve.items)],['结局',liveCount(data.ending.items)],['角色属性',liveCount(data.quality.items)],
    ['收藏',liveCount(data.content.collection)],['笔记',liveCount(data.content.notes)],['主题',liveCount(data.content.topics)],
    ['来源',liveCount(data.content.sources)],['问答库',liveCount(data.content.qa)],
    ['日报',liveCount(data.report.daily)],['月报',liveCount(data.report.monthly)],['番茄钟',liveCount(data.report.pomodoro)],
    // 【v71】周报 / 倒数纪念日（新增数据集必须在概览里可见 —— 这是「全链路登记」的最后一环）
    ['年报',liveCount(data.report.yearly)],
    // 【v94】记账四行（账本/账户/分类/流水）随模块删除
    ['自媒体平台',liveCount(data.media.platforms)],['选题',liveCount(data.media.ideas)],['排期',liveCount(data.media.schedule)],['数据记录',liveCount(data.media.stats)]];
  return '<div class="nt-tblwrap"><table class="nt-tbl"><tbody>'+ov.map(function(r){
    return '<tr><td>'+esc(r[0])+'</td><td style="text-align:right;color:var(--tx2)">'+r[1]+'</td></tr>';
  }).join('')+'</tbody></table></div>'
    // 【v87】校准区入口从「数据与备份」挪到这里：概览回答「有多少」，校准区回答「哪里没挂上」，
    //   同一个「看数据」动作的上下一步。仍用 data-page（跨页跳转），不用 data-settab（只在本页切格）。
    +'<div class="row" style="margin-top:14px;align-items:center">'
    +'<button class="nt-tb" data-page="review" style="border:1px solid var(--bd2);padding:5px 12px">打开校准区</button>'
    +'<span class="hint">查未关联的记录、看全链总览与进度盘（数据治理工具，不进侧栏）</span></div>'
    // 【E2】删除标记（墓碑）清理。为什么默认不露给已同步用户：
    //   墓碑是云同步「A 型并集永不复活」的粘滞凭证；另一台设备若超过窗口期没同步，
    //   清掉墓碑会让那条删除记录在下次合并时**复活**。所以只对"从未同步过"的库开放。
    +(function(){
      var gone=tombstoneCount();
      if(!gone)return '';
      if(syncMeta.rev!==0){
        return '<div class="row" style="margin-top:10px;align-items:center">'
          +'<span class="hint">库里有 '+gone+' 条删除标记（云同步靠它防复活，已同步过故不提供批量清理）</span></div>';
      }
      return '<div class="row" style="margin-top:10px;align-items:center">'
        +'<button class="nt-tb" data-act="compact" style="border:1px solid var(--bd2);padding:5px 12px">清理 90 天前的删除标记</button>'
        +'<span class="hint">共 '+gone+' 条；只影响「删除过且超过 90 天」的记录，正常数据不受影响</span></div>';
    })();
}
// —— ⑥ 外观（主题 / 外观 / 工作台名称 / 清空示例）——
// 【v85】角色素质页头：属性面板视图删掉后，总分/档位/进度/30 天趋势必须有落点。
//   放在 bodyHTML 的页级分支里（与 habit 同一模式），5 个视图共用。
function qualityHeadHTML(){
  var items=liveList('quality'),tot=0,tierCnt={},i;
  QUAL_TIERS.forEach(function(t){tierCnt[t]=0});   // QUAL_TIERS 是字符串数组（['D','C',…]），不是对象
  var top=null;
  items.forEach(function(q){
    var v=qualValue(q);tot+=v;
    var p=qualTierProgress(v);tierCnt[p.rank]=(tierCnt[p.rank]||0)+1;
    if(!top||v>top.v)top={q:q,v:v,p:p};
  });
  var h='<div class="nt-hintbar" style="margin-bottom:12px;display:block;line-height:1.9">';
  h+='<div><b>'+items.length+'</b> 项属性 · 总分 <b>'+tot+'</b> · 今日番茄 '+pomoCountOn(todayStr())+' / '+POMO_CAP+'</div>';
  h+='<div class="hint">'+(top?('最高：'+esc(top.q.name||'未命名')+' '+top.p.rank+' 档 · '+top.v+' 分，距下一档 '
    +(top.p.top?'已满级':(qualNextGap(top.v)+' 分'))):'还没有属性')+'</div>';
  if(top&&!top.p.top){
    h+='<div style="margin:6px 0">'+barHTML(top.p.pct)+'</div>';
  }
  h+='<div class="hint">'+(QUAL_TIERS.map(function(t){return t+' '+(tierCnt[t]||0)}).join(' · '))+'</div>';
  h+='</div>';
  return h;
}
// 【v92】趋势图从页头挪到**视图下面**（用户要求"视图在上面、趋势图在下面"）。
//   拆成两个函数而不是加个参数：统计条是"一眼看总分/档位"，随页头常在顶部；
//   趋势图是"需要横向比较时才看"，放在列表之后不挡视线。
function qualityTrendHTML(){
  return '<div style="border:1px solid var(--bd);border-radius:10px;padding:14px;margin-top:14px">'
    +'<div class="hint" style="margin-bottom:8px">属性总分趋势（近 30 天）</div>'+qualTrendSVG(30)+'</div>';
}
// 风格卡的缩略排版图：只用 CSS 画“骨骼”，不截图、不引外链。
//   t1=顶部日条 / t2=捕获 / t3~t5=正文块 / t6=底部；具体格线由 27-home-desk.css 按风格给。
function styleThumbHTML(v){
  var h='<span class="style-thumb th-'+esc(v)+'" aria-hidden="true">';
  for(var i=1;i<=6;i++)h+='<i class="t'+i+'"></i>';
  return h+'</span>';
}
function setAppearHTML(){
  // 【v84·颜色三态】「主题」改名「颜色」，三档可点（用户拍板）。
  //   三张卡的顺序/文案/图标全部取自 THEME_OPTS —— 不要在模板里再写一份，
  //   否则加一档时两处必漂移。
  //   外观固定为 Notion 笔记，保持只读说明卡；不再提供流光玻璃皮肤。
  var tp=themePref(),hs=homeStylePref(),h='';
  h+='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>颜色</h3><p>深色 / 浅色 / 跟随系统</p></div></div>'
    +'<div class="sec-body"><div class="quick-grid appear-grid">';
  THEME_OPTS.forEach(function(o){
    var on=(o.v===tp);
    h+='<button class="quick-card theme-opt'+(on?' on':'')+'" data-act="theme" data-v="'+o.v+'"'
      +' aria-pressed="'+(on?'true':'false')+'">'
      +'<span class="quick-ic">'+ic(o.icon)+'</span>'
      +'<span class="quick-tx"><strong>'+esc(o.label)+'</strong><small>'+esc(o.desc)+'</small></span></button>';
  });
  h+='</div><p class="hint" style="margin-top:10px">'
    +'「跟随系统」会随操作系统的亮色 / 暗色自动切换。仅影响外观，不影响数据。</p></div></section>';
  // 【v132.2】风格：第三档外观偏好，顺序/文案/缩略图全部取自 HOME_STYLE_OPTS。
  //   选中只写 localStorage 并切 .home 的排版 class，不改数据、不刷新整页。
  h+='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>风格</h3><p>首页排版方式；三档共用同一份数据</p></div></div>'
    +'<div class="sec-body"><div class="style-grid">';
  HOME_STYLE_OPTS.forEach(function(o){
    var son=(o.v===hs);
    h+='<button class="quick-card style-opt'+(son?' on':'')+'" data-act="hstyle" data-v="'+o.v+'"'
      +' aria-pressed="'+(son?'true':'false')+'">'
      +styleThumbHTML(o.v)
      +'<span class="quick-tx"><strong>'+esc(o.label)+'</strong><small>'+esc(o.desc)+'</small></span></button>';
  });
  h+='</div><p class="hint" style="margin-top:10px">当前：<b id="styleNow">'+esc(homeStyleLabel(hs))+'</b>。'
    +'选中即保存，回「仪表盘」即可看到新排版。仅影响外观，不影响数据。</p></div></section>';
  h+='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>外观</h3><p>固定 Notion 笔记模式</p></div></div>'
    +'<div class="sec-body"><div class="quick-grid appear-grid">'
    +'<div class="quick-card appear-opt on">'
    +'<span class="quick-ic">'+ic('page')+'</span>'
    +'<span class="quick-tx"><strong>Notion 笔记</strong><small>中性底色 + 细线框 + 无玻璃模糊</small></span></div>'
    +'</div><p class="hint" style="margin-top:10px">'
    +'基础皮肤固定为 Notion 笔记：亮 / 暗由上方「颜色」决定，首页排版由上方「风格」决定。仅影响外观，不影响数据。</p></div></section>'
    +'<div class="row">工作台名称 <input class="nt-tsel" id="setName" value="'+esc(data.settings.name||'')+'"><button class="nt-new" data-act="savename">保存名称</button></div>'
    +'<div class="row" style="margin-top:16px"><button class="nt-tb" data-act="clearsample" style="border:1px solid var(--bd2);padding:5px 12px">清空示例数据</button><span class="hint">只删示例，你自己录入的内容不受影响</span></div>';
  return h;
}
// —— ⑦ 关于 ——
function setAboutHTML(){
  var vn=0;
  PAGES.forEach(function(p){vn+=p.views.length});
  var h='<section class="sec-card" style="margin-bottom:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>关于</h3><p>本地优先的单文件工作台</p></div></div>'
    +'<div class="sec-body">';
  h+=setRowHTML('应用名',esc(data.settings.name||APP_NAME));
  h+=setRowHTML('版本',esc(APP_VERSION),'版本号在这里唯一权威；反馈问题时请报这个号');
  h+=setRowHTML('检查更新',updRowHTML(),'只做提示，不自动下载 / 不自动安装；每 24 小时最多自动检查一次');
  h+=setRowHTML('规模',esc(PAGES.length+' 个页面 · '+vn+' 个视图'));
  h+=setRowHTML('数据存在哪',
    '<span class="hint">浏览器本地存储（自动）+ 你可选的 JSON 数据文件</span>',
    '不上传任何服务器；云同步只在你自己登录后、且两层数据都按记录 id 合并');
  // 【v72·需求 C / v87 更新】导出入口只存在于「数据与备份」（备份已并入导出）；
  //   这里的指路文案必须与按钮名逐字一致，否则用户按文案去别的格找，找不到同一个按钮名。
  h+=setRowHTML('怎么备份',
    '<span class="hint">「数据与备份 → 导出 JSON」</span>',
    '单文件应用 = 整个程序就是一个 html 文件，数据另存一份就齐了');
  h+='</div></section>';
  return h;
}
// —— 诊断（P0-C）：出问题时先看这一格 ——
//   「失败可见」是这个应用的数据安全前提：没有这一页，快照/隔离副本/错误日志都等于不存在。
function diagTimeText(ts){
  var n=Number(ts)||0;
  if(!n)return '—';
  var d=new Date(n);
  function z(x){return (x<10?'0':'')+x}
  return (d.getMonth()+1)+'月'+d.getDate()+'日 '+z(d.getHours())+':'+z(d.getMinutes())+':'+z(d.getSeconds());
}
function setDiagHTML(){
  var h='<section class="sec-card" style="margin-bottom:16px"><div class="sec-head"><div class="sec-tx">'
    +'<h3>诊断</h3><p>存储状态、可回滚快照、损坏隔离副本、最近的错误留痕</p></div>'
    +'<button class="nt-tb" data-act="diagcopy">复制脱敏诊断</button></div><div class="sec-body">';
  // ① 存储
  var ptr=slotCur(),raw=ptr?lsGet(slotKey(ptr)):'';
  h+=setRowHTML('存储',
    '<b>'+esc(store.mode==='host'?'宿主数据文件':(store.mode==='file'?'数据文件':'浏览器本地'))+'</b>'
      +(store.error?(' · <b style="color:var(--red)">'+esc(store.error)+'</b>'):''),
    '槽位 '+esc(ptr||'未初始化')+(raw?(' · '+Math.round(raw.length/1024)+' KB'):'')
      +' · 墓碑 '+(typeof tombstoneCount==='function'?tombstoneCount():0)+' 条'
      +' · 上次保存 '+(store.lastSaved?esc(diagTimeText(store.lastSaved.getTime())):'—')
      +' · 快照占用 '+(typeof snapSize==='function'?Math.round(snapSize()/1024):0)+' KB');
  // ①.5 数据结构迁移（v106）：本次会话最近一次迁移的 from/to、逐条改了多少、原文是否留档
  var mig=store.migrated;
  h+=setRowHTML('数据结构',
    mig?('<b>v'+esc(String(mig.from))+' → v'+esc(String(mig.to))+'</b> · '+esc(diagTimeText(mig.ts))
      +(mig.steps.length?(' · '+mig.steps.map(function(s){
        return esc(s.label)+'：改 '+s.changed+' 条'+(s.unparsed?('，无法解析 '+s.unparsed+' 条'):'');
      }).join('；')):'')
      +(mig.stash?('<div class="hint" style="margin-top:4px">迁移前原文已留档（'+Math.round(mig.stashBytes/1024)+' KB，键 '+esc(LS_MIGRATE_KEY)+'）</div>')
        :('<div class="hint" style="margin-top:4px;color:var(--red)">未留档：'+esc(mig.stashErr||'原因未知')+'</div>')))
    :'<span class="muted">当前 v'+esc(String(DATA_VERSION))+'（本次会话没有发生迁移）</span>');
  // ② 快照（可回滚）
  var snaps=snapList();
  h+=setRowHTML('快照（最多 3 份）',
    snaps.length?('<div style="display:grid;gap:6px">'+snaps.map(function(s){
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">'
        +'<span>'+esc(diagTimeText(s.ts))+' · '+esc(s.tag||'op')+' · '+Math.round(s.bytes/1024)+' KB</span>'
        +'<span style="display:flex;gap:6px">'
        +'<button class="nt-tb" data-act="snapdownload" data-key="'+esc(s.key)+'">下载</button>'
        +'<button class="nt-tb" data-act="snaprestore" data-key="'+esc(s.key)+'">恢复</button></span></div>';
    }).join('')+'</div>')
      :'<span class="muted">还没有快照（导入 / 清空 / 恢复前会自动留一份）</span>');
  // ②.5 移动端原生影子：localStorage 损坏时仍可从私有影子恢复
  if(typeof isMobileShell==='function'&&isMobileShell()){
    var sb=window.WBWidget||window.AndroidWidget||window.HarmonyWidget;
    if(sb&&typeof sb.readData==='function'){
      h+=setRowHTML('原生影子备份','<button class="nt-tb" data-act="restoreshadow">从影子恢复</button>',
        '独立于浏览器 localStorage；恢复前同样会先留快照');
    }
  }
  // ③ 损坏隔离副本（只可能在"数据读不出来"时产生）
  var cks=corruptKeys();
  h+=setRowHTML('损坏隔离副本',
    cks.length?('<div style="display:grid;gap:6px">'+cks.map(function(k){
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">'
        +'<span style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;word-break:break-all">'+esc(k)+'</span>'
        +'<button class="nt-tb" data-act="corruptexport" data-key="'+esc(k)+'">导出</button></div>';
    }).join('')+'</div>')
      :'<span class="muted">没有（数据能正常读取时不会产生）</span>');
  // ④ 错误留痕（环形 50 条，最新在前）
  var errs=errList().slice().reverse();
  h+=setRowHTML('最近错误（最多 50 条）',
    errs.length?(('<div style="display:grid;gap:4px;max-height:240px;overflow:auto">'
      +errs.slice(0,20).map(function(e){
        return '<div style="font-size:12px;line-height:1.6;color:var(--tx2)">'
          +esc(diagTimeText(e.t))+' · <b style="color:var(--tx)">'+esc(e.ctx)+'</b> · '+esc(e.msg)+'</div>';
      }).join('')+'</div>'
      +(errs.length>20?('<div class="hint" style="margin-top:4px">…共 '+errs.length+' 条（只显示最近 20 条）</div>'):''))
      +'<button class="nt-tb" data-act="errclear" style="margin-top:8px">清空日志</button>')
      :'<span class="muted">没有记录</span>');
  // ⑤ 预期内失败（聚合计数）：剪贴板不支持 / 焦点打不上 / dropEffect 设不上都算正常分支，
  //   只计数不进错误环 —— 否则一次会话就能把上面 50 条挤满噪音，真正的故障反而被冲掉。
  var notes=noteList(),nkeys=Object.keys(notes);
  h+=setRowHTML('预期内失败（聚合）',
    nkeys.length?('<div style="display:grid;gap:4px">'+nkeys.map(function(k){
      return '<div style="font-size:12px;line-height:1.6;color:var(--tx2)"><b style="color:var(--tx)">'
        +esc(k)+'</b> · '+Number(notes[k])+' 次</div>';
    }).join('')+'</div><button class="nt-tb" data-act="noteclear" style="margin-top:8px">清零</button>')
      :'<span class="muted">没有计数（这些分支平时不触发）</span>');
  h+='</div></section>';
  return h;
}
// —— 设置页装配：左导航 + 右内容 ——
function settingsHTML(){
  var on=setTabOf();
  var h='<div class="set-shell"><nav class="set-nav">';
  SET_TABS.forEach(function(t){
    h+='<div class="set-navitem'+(t.key===on?' on':'')+'" data-settab="'+t.key+'">'+ic(t.icon)+'<span>'+esc(t.label)+'</span></div>';
  });
  h+='</nav><div class="set-body">';
  if(on==='account')h+=setAccountHTML();
  else if(on==='datetime')h+=setDateTimeHTML();
  else if(on==='remind')h+=setRemindHTML();
  else if(on==='focus')h+=setFocusHTML();   // 【v96】番茄钟时长与自动衔接
  else if(on==='def')h+=setDefHTML();
  else if(on==='types')h+=typesSettingsHTML();
  else if(on==='data')h+=setDataHTML();
  else if(on==='trash')h+=setTrashHTML();
  else if(on==='over')h+=setOverHTML();
  else if(on==='diag')h+=setDiagHTML();     // 【P0-C】
  else if(on==='appear')h+=setAppearHTML();
  else h+=setAboutHTML();
  h+='</div></div>';
  return h;
}
// 兼容入口：v70 及以前是三个 custom 视图（data / pref / over），v71 起只剩 settings 一视图。
//   三个旧 kind 仍保留映射 —— 外部（测试 / 用户书签）按旧 kind 取渲染结果不会炸。
function customHTML(kind){
  if(kind==='data')return setDataHTML();
  if(kind==='pref')return setAppearHTML();
  if(kind==='over')return setOverHTML();
  return settingsHTML();
}
// 【B 期·6】视图渲染器分发表
// 【第八批·2026-10-15】删 today/memo/summary/orphan 四条（对应视图已删），
// 新增 actToday / dueTask / nearLevel / orphanSet 四条（仪表盘三视图 + 校准区五视图共用后者）。
// 【2026-10-21】nearLevel 删除，新增 weekAction / todayCheckin / weekHabits 三条（仪表盘 5 视图）。
