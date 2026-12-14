// ============================================================================

// 记录编辑弹窗内容：三节制 + 记录级子标签 + inline 关联条（原右侧面板内容原样搬入）
function recordModalBody(ds,r){
  // 【v115】习惯详情：月历/统计/设置；新建（无 id）仍走默认三节表单
  if(ds==='habit'&&r&&r.id)return habitModalBody(r);
  var h=recordChips(ds,r);
  h+=mobileReadonlyBanner(ds);       // 【S2.5】手机端只读模块的说明条
  h+=subTabsHTML(ds);
  // 【v116】日报/月报/年报：只读复盘摘要（完成/超时/放弃），可一键追加到总结
  if((ds==='daily'||ds==='monthly'||ds==='yearly')&&r&&r.id)h+=reviewDigestHTML(ds,r);
  var v=viewForDs(ds);
  var secs=(v&&v.sections)?v.sections:defaultSections(ds,r);
  // 【v71·E1 修复·段序】属性段（第一行就是大号标题）在前 → 派生统计在后 → 关联最后。
  //   defaultSections 把 derived 排在 base 之前，于是打开记录先看到「进度与统计」、再看到标题，
  //   信息层级是倒的，与「对齐示例的信息层级」这条需求相悖。
  //   改这一处的**效果**：本函数被两个表面共用 —— recordModalHTML（记录弹窗）与
  //     detailHTML 的 .dp-body（右侧详情面板）。所以这里的重排**会同时作用于弹窗与详情面板**。
  //     这是有意的：同一个编辑器换个壳而已，两个表面段序一致才不会让人换个屏就找不到东西。
  //   为什么不去改 defaultSections：它全站只有本函数这一个调用点，改它与改本处的效果完全相同
  //     —— 没必要动两层；且本函数的入口还有 v.sections 分支，重排放在「已取得 secs 之后」
  //     才能把两条来源（视图自带 sections / defaultSections 兜底）都覆盖到。
  //   事实校正（2026-11-03）：port7 没有任何**段序**断言 —— 它覆盖的是面板结构 / 布局测量 /
  //     就地编辑 / 记录切换 / 删除 / 窄屏回落 / 脏值扫描。其中读面板文本的三条
  //     （面板头显示数据集标签、面板含记录标题、openRecord 新记录 → 面板就地切换）依赖的是
  //     dp-head 的 <p>：记录名在文本里，而大号标题在 input 的 value 里、不参与 textContent。
  //     所以这里的段序调整不会碰 port7 任何断言；但反过来，若删掉 dp-head 的 <p>，
  //     上面三条会立刻变红（已实测）。
  //   ⚠️ 本段注释刻意不写行号：改代码后行号必漂（本项目已发生多次），函数名足够定位。
  //   段内保持原有相对顺序（三趟稳定分拣，不排序、不改 sec 对象）。
  var ordered=[];
  secs.forEach(function(sec){if(sec.kind!=='derived'&&sec.kind!=='links')ordered.push(sec)});
  secs.forEach(function(sec){if(sec.kind==='derived')ordered.push(sec)});
  secs.forEach(function(sec){if(sec.kind==='links')ordered.push(sec)});
  ordered.forEach(function(sec){
    if(sec.kind==='links')h+=linksSectionHTML(ds,r);
    else if(sec.kind==='derived')h+=derivedSectionHTML(ds,r,sec);
    else h+=baseSectionHTML(ds,r,sec);
  });
  h+=sysMetaHTML(ds,r);
  return h;
}

// 全局搜索：跨全部数据集模糊匹配标题 / 正文，按数据集分组，限条数
function searchBlob(ds,r){
  var s='';
  dsFields(ds).forEach(function(f){
    var v=r[f.key];
    if(typeof v==='string')s+=' '+v;
  });
  return s;
}
function globalSearch(q){
  var key=String(q||'').trim().toLowerCase();
  if(!key)return [];
  var groups=[];
  Object.keys(SCHEMA).forEach(function(ds){
    var hits=[];
    dsList(ds).forEach(function(r){
      if(hits.length>=8)return;
      var hay=recTitle(ds,r)+' '+searchBlob(ds,r);
      if(hay.toLowerCase().indexOf(key)>=0)hits.push(r);
    });
    if(hits.length)groups.push({ds:ds,label:SCHEMA[ds].label,rows:hits});
  });
  return groups;
}
function searchResultsHTML(q){
  if(!q||!String(q).trim())return '<div class="search-hint">输入关键词，搜索全部页面里的记录。</div>';
  var groups=globalSearch(q);
  if(!groups.length)return '<div class="search-hint">没有找到匹配内容。</div>';
  var h='';
  groups.forEach(function(g){
    h+='<div class="search-group"><div class="search-group-title">'+esc(g.label)+' <span class="hint">'+g.rows.length+'</span></div>';
    g.rows.forEach(function(r){
      h+='<div class="search-item" data-act="gotorec" data-ds="'+g.ds+'" data-id="'+r.id+'"><span class="t">'+esc(cut(recTitle(g.ds,r)||'未命名',56))+'</span>'+ic('chev')+'</div>';
    });
    h+='</div>';
  });
  return h;
}

// 快速新增可选类型
// 【2026-10-11 删待办数据集】原 {ds:'todayitem',label:'今日待办'} 一项已删；
// 快捷新增里不再出现「待办」「缺陷」字样。
var QUICK_OPTS=[
  // —— 成长 ——
  {ds:'level',icon:'game',label:'关卡',desc:'一个成长阶段目标',g:'成长'},
  {ds:'task',icon:'check',label:'任务',desc:'关卡下要交付的结果',g:'成长'},
  {ds:'habit',icon:'dumb',label:'习惯',desc:'要持续的日常',g:'成长'},
  {ds:'action',icon:'clock',label:'行动',desc:'任务下要做的一步',g:'成长'},
  {ds:'habitlog',icon:'check',label:'打卡',desc:'习惯今天的一次记录',g:'成长'},
  {ds:'pomodoro',icon:'timer',label:'专注',desc:'一次专注记录（番茄或正计时）',g:'成长'},
  {ds:'daily',icon:'page',label:'日报',desc:'当天的复盘（已有则直接打开）',g:'成长'},
  {ds:'weekly',icon:'page',label:'周报',desc:'本周复盘（已有则直接打开）',g:'成长'},
  {ds:'monthly',icon:'chart',label:'月报',desc:'一个月度复盘',g:'成长'},
  // —— 角色 ——
  {ds:'achieve',icon:'star',label:'成就',desc:'一个待解锁成就',g:'角色'},
  {ds:'ending',icon:'brief',label:'结局',desc:'一个人生愿景',g:'角色'},
  {ds:'quality',icon:'chart',label:'角色属性',desc:'一条角色属性',g:'角色'},
  // —— 内容 ——
  {ds:'collection',icon:'db',label:'图书馆',desc:'一本收藏的书 / 影音',g:'内容'},
  {ds:'note',icon:'page',label:'笔记',desc:'记一条知识笔记',g:'内容'},
  {ds:'qa',icon:'chat',label:'问答库',desc:'向 AI 提一个问题',g:'内容'},
  {ds:'source',icon:'tag',label:'来源',desc:'出版社 / 期刊 / 公众号',g:'内容'},
  {ds:'topic',icon:'tag',label:'主题',desc:'一个新的主题词',g:'内容'},
  {ds:'idea',icon:'pen',label:'选题',desc:'一个待写的选题',g:'内容'},
  {ds:'mplan',icon:'clock',label:'发布排期',desc:'一个发布计划',g:'内容'},
  {ds:'mstat',icon:'chart',label:'数据',desc:'一条内容数据',g:'内容'},
  {ds:'mediaplatform',icon:'db',label:'平台',desc:'一个内容平台',g:'内容'},
  {ds:'aimodel',icon:'chat',label:'AI模型',desc:'一个 AI 模型',g:'内容'}
  // ⚠️ 记账四类（ledger/account/billcat/entry）刻意不在此列：
  //   它们走右下角「记一笔」悬浮按钮，两个入口必然分叉（qa73/v73 有反向断言守着）。
  // ⚠️ routineitem（时段）也不在此列：时段必须挂在某张作息表下，速建会产出无 planId 的孤儿。
];


// 弹窗基础框：标题 + 描述 + 关闭按钮 + 内容 + 底部
function modalFrame(o){
  return '<div class="modal-backdrop'+(o.mobileFull?' modal-mobile-full':'')+'" data-mask="1">'
    +'<div class="modal'+(o.wide?' modal-wide':'')+'" role="dialog" aria-modal="true">'
    +'<div class="modal-header"><div class="modal-head-tx"><h2>'+esc(o.title)+'</h2>'+(o.desc?'<p>'+esc(o.desc)+'</p>':'')+'</div>'
    +'<button class="nt-ibtn" data-act="modalclose" title="关闭">'+ic('close')+'</button></div>'
    +'<div class="modal-body">'+(o.body||'')+'</div>'
    +(o.footer?('<div class="modal-footer">'+o.footer+'</div>'):'')
    +'</div></div>';
}
// 【v71·E1】弹窗头部只留数据集名（「任务」）+ 关闭按钮，**不再传 desc**。
//   原因：正文第一行已经是大号标题输入（.nprow-title），头部再挂一遍记录名 = 同一个名字出现两次。
//   ⚠️ 只改本函数的入参，不动 modalFrame —— 它还被搜索 / 快速新增 / 数据中转三个面板复用，
//     那三处没有「正文里也有同名字段」的问题，desc 是有效信息，不该跟着一起删。
function recordModalHTML(m){
  var r=liveRec(m.ds,m.id);
  if(!r)return '';
  var title=(SCHEMA[m.ds]?SCHEMA[m.ds].label:'记录');
  // 【S2.5】手机端对不可创建/删除的数据集隐藏删除钮（结构只读）
  var delBtn=recordCreatable(m.ds)?('<button class="nt-tb" data-act="modaldel" data-ds="'+m.ds+'" data-id="'+m.id+'" style="color:var(--red)">'+ic('trash')+' 删除</button>'):'';
  var footer=delBtn
    +'<span class="sp"></span>'
    +'<button class="nt-tb" data-act="modalcancel">取消</button>'
    +'<button class="nt-new" data-act="modalsave">保存</button>';
  return modalFrame({title:title,wide:true,mobileFull:isMobileShell(),body:recordModalBody(m.ds,r),footer:footer});
}
function searchModalHTML(){
  var body='<div class="search-box">'+ic('search')+'<input id="searchInput" data-autofocus placeholder="输入关键词，搜索全部内容…" autocomplete="off"><kbd>Esc</kbd></div>'
    +'<div class="search-results" id="searchResults">'+searchResultsHTML('')+'</div>';
  return modalFrame({title:'搜索所有内容',desc:'跨全部数据集匹配标题与正文',wide:true,body:body});
}
function quickModalHTML(){
  // 【v83】按侧栏分组加小标题（成长 / 角色 / 内容）：24 类平铺会找不到；组序 = QUICK_OPTS 数组序。
  var inner='',last='';
  QUICK_OPTS.forEach(function(o){
    if(!recordCreatable(o.ds))return;   // 【S2.5】手机端隐藏不可创建的类型
    if(o.g&&o.g!==last){last=o.g;inner+='<div class="quick-gtitle">'+esc(o.g)+'</div>'}
    inner+='<button class="quick-card" data-act="quickpick" data-ds="'+o.ds+'">'
      +'<span class="quick-ic">'+ic(o.icon)+'</span>'
      +'<span class="quick-tx"><strong>'+esc(o.label)+'</strong><small>'+esc(o.desc)+'</small></span>'
      +'</button>';
  });
  return modalFrame({title:'快速新增',desc:'选择要新建的内容类型',wide:true,body:'<div class="quick-grid">'+inner+'</div>'});
}

// 渲染弹窗（refreshAll 时同步调用）
