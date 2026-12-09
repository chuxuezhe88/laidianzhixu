// ===== 【滴答二期】右栏详情面板（非模态就地编辑）=====
// 与弹窗的关系：ui.modal 与 ui.detail 互斥（openRecord 路由）。面板只在 >1080px 出现；
// 若打开后窗口变窄（resize 触发 refreshAll）→ renderDetail 自动把状态转成弹窗（"窄屏回落"）。
// 面板内的表单事件零分叉：data-pf / data-chk / data-tagq / data-kindnew 全都按 ui.sel 路由，与弹窗共用。
function closeDetail(){ui.detail=null;ui.msel=null;renderDetail()}
function detailHTML(d){
  var r=liveRec(d.ds,d.id);
  if(!r)return '';
  var title=(SCHEMA[d.ds]?SCHEMA[d.ds].label:'记录');
  // 【v71】详情面板头部保持原样（数据集名 + 记录名副标题）：这是面板自己的表头约定，
  //   port7 也锚着「面板含记录标题」这条契约（读的是 textContent，而大号标题在 input 的 value 里、
  //   不参与 textContent）。要动这里必须同时改 port7_probe，属于另一轮裁决，本轮不动。
  return '<div class="dp-head"><div class="dp-head-tx"><h2>'+esc(title)+'</h2><p>'+esc(recTitle(d.ds,r))+'</p></div>'
    +'<button class="nt-ibtn" data-act="detailclose" title="关闭">'+ic('close')+'</button></div>'
    +'<div class="dp-body">'+recordModalBody(d.ds,r)+'</div>'
    +'<div class="dp-foot">'
    +'<button class="nt-tb" data-act="modaldel" data-ds="'+d.ds+'" data-id="'+d.id+'" style="color:var(--red)">'+ic('trash')+' 删除</button>'
    +'<span class="sp"></span>'
    +'<button class="nt-new" data-act="detaildone">完成</button></div>';
}
function renderDetail(){
  var root=$('#detailPanel');if(!root)return;
  var nt=$('#nt');
  // 记录被删（墓碑）→ 自动关闭；窗口变窄 → 自动回落弹窗（弹窗由随后的 renderModal 渲染）
  if(ui.detail&&!liveRec(ui.detail.ds,ui.detail.id))ui.detail=null;
  if(ui.detail&&!detailFits()){ui.modal={type:'record',ds:ui.detail.ds,id:ui.detail.id};ui.detail=null}
  if(!ui.detail){
    if(root.innerHTML!=='')root.innerHTML='';
    if(nt)nt.classList.remove('detail-open');
    return;
  }
  root.innerHTML=detailHTML(ui.detail);
  if(nt)nt.classList.add('detail-open');
}
// 列表行与面板的对照高亮：唯一判定（tblHTML 行/子行 + 画廊卡片三处；原 groupHTML/timelineHTML 已删）
function rowSel(ds,id){return (ui.detail&&ui.detail.ds===ds&&ui.detail.id===id)?' sel':''}

// 数据集 → 页面/视图定位（供搜索跳转、快速新增使用）
function pageForDs(ds){
  var found=null;
  // 【第九批·第二回·2026-10-16】跳过只读聚合视图（calendar 日历 / orphanSet 未关联项）：
  //   它们是分析型容器（日历只显示选中日的行、未关联项只显示断链子集），不能作为「记录归属页」的落点。
  //   不加这两条过滤时：habitlog 会先命中 review 页的未关联打卡（olg）、再命中行动页的合并日历——
  //   搜索跳转 / 快速新建都会落错页；加上后 habitlog → checkin/logs、habit → habit/habits、level → level/board。
  PAGES.forEach(function(p){
    p.views.forEach(function(v){if(!found&&v.ds===ds&&v.type!=='calendar'&&v.type!=='orphanSet')found={page:p.id,tab:v.key}});
  });
  return found;
}
function viewForDs(ds){
  var v=null;
  // 【第九批·第二回】同 pageForDs：日历 / 未关联项视图不参与「取首个匹配视图」（无 newDef 语义，也不是记录列表）
  PAGES.forEach(function(p){p.views.forEach(function(x){if(!v&&x.ds===ds&&x.type!=='calendar'&&x.type!=='orphanSet')v=x})});
  return v;
}

// 【滴答二期·2026-10-13】详情面板宽度分界：>1080px 走非模态右栏（列表保持可见），
// 否则回落弹窗（"窄屏自动回落弹窗"）。分界与 CSS 的 @media(max-width:1080px) 兜底一致。
var DETAIL_MIN=1080;
function detailFits(){return window.innerWidth>DETAIL_MIN}
// 打开记录编辑器：宽屏 → 右栏详情面板；窄屏 → 弹窗。两条路共用同一表单渲染（recordModalBody）。
// ui.detail 与 ui.modal 互斥：路由时显式清掉另一侧，杜绝"面板弹窗同时在屏"的双真相。
function openRecord(ds,id){
  ui.sel={ds:ds,id:id};ui.tagQ={};ui.msel=null;
  if(detailFits()){ui.detail={ds:ds,id:id};ui.modal=null;}
  else{ui.detail=null;ui.modal={type:'record',ds:ds,id:id};}
  refreshAll();
}
// 搜索命中 → 跳到对应页面并选中记录（走同一路由：宽屏开面板，窄屏开弹窗）
function gotoRecord(ds,id){
  var loc=pageForDs(ds);
  if(loc){ui.page=loc.page;ui.tab[loc.page]=loc.tab}
  ui.search='';
  var sc=$('#ntScroll');if(sc)sc.scrollTop=0;
  openRecord(ds,id);
}
// 「本页该操作哪个数据集」的**唯一口径**（v72 抽出，页头与卡片头共用，禁止各写一份）：
//   ① 当前视图自带 ds → 就用它（最精确：正在看的这张表/看板属于谁就新建谁）；
//   ② 否则回落「本页第一个带 ds 的视图」（聚合视图如进度盘 / 主题反查没有 ds，
//      但它所在的页通常仍有某个数据集视图，页头按钮据此给出可用的新建入口）；
//   ③ 都没有 → ''（调用方据此不出按钮）。
function pageDsOf(p,v){
  var ds=(v&&v.ds)?v.ds:'';
  if(!ds&&p&&p.views)p.views.forEach(function(x){if(!ds&&x.ds)ds=x.ds});
  return ds;
}
// 快速新增是否可用＝「14 类里任意一类当前可创建」。
//   ⚠️ 不用 recordCreatable(ds) 逐个页面判断：快速新增弹面板里的 14 个类型**跨页**，
//     只要有一类能建，这颗按钮就该出现（否则手机端只读某页时按钮会整体消失，
//     用户到了可写的页反而找不到入口）。
function quickCreatable(){
  var i;
  for(i=0;i<QUICK_OPTS.length;i++){
    if(recordCreatable(QUICK_OPTS[i].ds))return true;
  }
  return false;
}
// 页面头主操作按钮（v72·需求 B：页头 = 快速新增 → 开面板，不再直达某数据集）
//   两道门，语义不同、缺一不可：
//     ① quickCreatable()＝**全局**判断（14 类里任意一类当前可建）。它回答「这颗按钮点了有没有东西可建」；
//     ② pageHasDs()    ＝**本页**判断。它回答「这个页面配不配有新建入口」。
//   只留 ① 的后果（v72 首版实测踩到）：「设置」页页头也长出了一颗「快速新增」——
//   设置页没有任何数据集，一个「新建记录」按钮出现在这里纯属噪音；v71 那格本来是空的，
//   长出来就是退步。两条是逻辑 AND，顺序无影响，但 ① 放前面能保住历史断言的锚点。
function pageHasDs(p){
  var has=false;
  if(p&&p.views)p.views.forEach(function(x){if(x&&x.ds)has=true});
  return has;
}
// 【v71·设置项 defPrio / defDate】新建记录的默认值叠加 —— **全站唯一入口**。
//   ⚠️ 不去逐个改 20 多个视图的 newDef：那是最典型的「改一处漏一处 = 设置不生效」。
//     三个"新建"链路（newRec / newRecForDs / quickCreate）拿到 def 之后统一走这里。
//   ⚠️ 空值 / 非法值不覆盖 newDef 已有的键：默认值只补空缺，绝不推翻视图自己的意图。
//   ⚠️ 只作用于**新建**：改默认值不会动任何已有记录（否则就是"改设置毁历史"）。
function applyNewDefaults(ds,def){
  var d=def||{};
  var s=(data&&data.settings)?data.settings:{};
  // ① 默认优先级：仅带 priority 字段的四个数据集（PRIO_DS 是唯一登记表）
  if(PRIO_DS[ds]&&s.defPrio&&PRIO_OPTS.indexOf(s.defPrio)>=0&&!d.priority)d.priority=s.defPrio;
  // ② 默认日期：任务写 due、行动写 dueDate（各自 DATE_F 主日期）
  var dk=(ds==='task')?'due':'';   // 【v120】行动不再默认写截止日；开始日期=创建日期
  if(dk&&s.defDate&&!d[dk]){
    if(s.defDate==='today')d[dk]=todayStr();
    else if(s.defDate==='tomorrow')d[dk]=addDays(todayStr(),1);
  }
  return d;
}
// 【v83】日报 / 周报由 ensureAutoReports 自动生成：当期已有就直接打开，避免同一天两条。
//   只认 daily(date=today) 与 weekly(week=本周)；其余数据集一律返回 false。
function openPeriodReport(ds){
  var k=(ds==='daily')?todayStr():((ds==='weekly')?weekKey():'');
  if(!k)return false;
  var hit=null;
  rawList(ds).forEach(function(x){
    if(hit||!x||x.deletedAt)return;
    if(ds==='daily'?x.date===k:x.week===k)hit=x;
  });
  if(!hit)return false;
  openRecord(ds,hit.id);
  return true;
}
function newRecForDs(ds){
  if(openPeriodReport(ds))return;
  if(!recordCreatable(ds)){toast('手机端此模块只读（到电脑上新建）');return}   // 【S2.5】
  var v=viewForDs(ds);
  if(v&&v.ds===ds){newRec(v);return}
  var r=Object.assign({id:uid(),updatedAt:nowMs(),deletedAt:''},applyNewDefaults(ds,{}));   // S1.2
  ensureRecordMeta(ds,r);
  dsList(ds).push(r);
  scheduleSave();toast('已新建');
  openRecord(ds,r.id);            // 【滴答二期】统一路由：宽屏开面板、窄屏开弹窗
}
// 快速新增：新建 → 切到该数据集所在页 → 打开记录编辑器（新建态，同样走路由）
function quickCreate(ds){
  if(!recordCreatable(ds)){toast('手机端此模块只读（到电脑上新建）');return}   // 【S2.5】
  var loc=pageForDs(ds),def={};
  if(loc){
    var p=pageOf(loc.page);
    p.views.forEach(function(v){if(v.key===loc.tab&&v.newDef)def=v.newDef()});
  }
  var r=Object.assign({id:uid(),updatedAt:nowMs(),deletedAt:''},applyNewDefaults(ds,def));   // S1.2
  ensureRecordMeta(ds,r);
  dsList(ds).push(r);
  if(loc){ui.page=loc.page;ui.tab[loc.page]=loc.tab;var sc=$('#ntScroll');if(sc)sc.scrollTop=0}
  scheduleSave();toast('已新建');
  openRecord(ds,r.id);            // 【滴答二期】统一路由
}
// 弹窗内删除：删完 refreshAll → renderModal 找不到记录即自动关闭
function modalDelete(ds,id){delRec(ds,id)}
function newRec(view){
  if(!view||!view.ds)return;
  if(!recordCreatable(view.ds)){toast('手机端此模块只读（到电脑上新建）');return}   // 【S2.5】
  var def=view.newDef?view.newDef():{};
  var r=Object.assign({id:uid(),updatedAt:nowMs(),deletedAt:''},applyNewDefaults(view.ds,def));   // S1.2
  ensureRecordMeta(view.ds,r);
  dsList(view.ds).push(r);
  scheduleSave();toast('已新建');
  openRecord(view.ds,r.id);       // 【滴答二期】统一路由：宽屏开面板、窄屏开弹窗
}
// 【S1.2】删除改为「写墓碑」：记录**留在数组里**（deletedAt 置位），同步时云端才知道这条被删了；
//   若物理删除，阶段 2 拉取会把云端副本合回来 → 记录复活。
//   用户视角仍是"删除"：渲染层统一用 liveList()/liveRec() 跳过墓碑。
// v134 删除守卫：结局→关卡→任务/习惯→行动 的层级。
// 父记录有活跃下级 → 只能把父记录状态改为「放弃」；子记录未开始才可删。
function activeChildrenOf(ds,id){
  if(ds==='ending')return liveRows(data.level.items).filter(function(l){return l.endingId===id});
  if(ds==='level')return liveRows(data.dev.tasks).filter(function(t){return t.levelId===id})
    .concat(liveRows(data.habit.defs).filter(function(h){return h.levelId===id}));
  if(ds==='task')return liveRows(data.dev.actions).filter(function(a){return a.taskId===id});
  if(ds==='habit')return liveRows(data.habit.logs).filter(function(l){return l.habitId===id});
  return [];
}
function deleteGuard(ds,id){
  var rec=liveRec(ds,id);
  if(!rec)return {ok:false,message:'记录不存在'};
  var kids=activeChildrenOf(ds,id);
  if(kids.length)return {ok:false,message:'存在 '+kids.length+' 条活跃下级，不能删除；请先把本条状态改为「放弃」。'};
  var lab=(SCHEMA[ds]&&SCHEMA[ds].label)||'记录';
  if(ds==='action'&&rec.taskId){
    var pt=liveRec('task',rec.taskId);
    if(pt&&rec.status!=='待办')return {ok:false,message:'「'+lab+'」已开始，不能删除；请先把状态改为「放弃」。'};
  }
  if(ds==='task'&&rec.levelId){
    var pl=liveRec('level',rec.levelId);
    if(pl&&rec.status!=='待开始')return {ok:false,message:'「'+lab+'」已开始，不能删除；请先把状态改为「放弃」。'};
  }
  if(ds==='habit'&&rec.levelId){
    var ph=liveRec('level',rec.levelId);
    if(ph&&activeChildrenOf('habit',id).length)return {ok:false,message:'「'+lab+'」已有打卡记录，不能删除；请先把状态改为「放弃」。'};
  }
  return {ok:true,message:''};
}
function delRec(ds,id){
  if(!recordCreatable(ds)){toast('手机端此模块只读（到电脑上删）');return false}   // 【S2.5】
  var guard=deleteGuard(ds,id);
  if(!guard.ok){toast(guard.message);return false}
  var arr=dsList(ds);
  // 【v73·记账·PRD 5.4】删除确认按宽度分叉：**窄屏弹、宽屏不弹**（只对 entry 生效）。
  //   理由：手机上误触概率高且误删后不易发现；宽屏有鼠标精度与详情面板的二次视线停留，
  //   弹确认只会拖慢高频的"记错了立刻删"。其余数据集两种宽度都弹（既有行为一字未改）。
  if(ds!=='entry'||mobileViewOn()){if(!confirm('确定删除这条「'+SCHEMA[ds].label+'」吗？'))return false;}

  var rec=findById(arr,id);
  if(!rec)return false;
  tomb(rec,true);
  if(ui.sel&&ui.sel.id===id)ui.sel=null;
  // 删除写在记录弹窗/详情面板里时，记录已变成墓碑；若继续显示旧弹窗，用户会以为“没反应”。
  if(ui.modal&&ui.modal.id===id)ui.modal=null;
  if(ui.detail&&ui.detail.id===id)ui.detail=null;
  scheduleSave();refreshAll();toast('已删除');
  return true;
}
// 墓碑收集：阶段 2 同步用（本版本渲染层不参与）


function setPage(id){
  ui.page=id;ui.search='';ui.sel=null;ui.modal=null;ui.detail=null;ui.mfilterOpen=false;
  var sc=$('#ntScroll');if(sc)sc.scrollTop=0;
  $('#nt').classList.remove('sideopen');
  refreshAll();
}
function refreshAll(){
  if(evalAchieve())scheduleSave();   // 成就自动解锁：满足条件即置 unlocked + unlockTime
  $('#appName').textContent=data.settings.name||APP_NAME;
  $('#appAvatar').textContent=(data.settings.name||APP_NAME).slice(0,1);
  // 面板先于弹窗渲染：renderDetail 可能在"窄屏回落"时把状态转成弹窗，renderModal 同帧接住。
  renderSide();renderTop();renderPage();renderDetail();renderModal();statusUI();
  reminderRefreshNativeStatus();
}
// 【D3 · 2026-11-18】局部重绘：跳过侧栏与顶栏，只重绘正文 / 详情 / 弹窗 + 状态徽标。
//   用途：高频、且**不会改变导航结构或标题**的交互（勾选完成态是第一例）。
//   与 refreshAll 的差别只有那两次 render 调用；evalAchieve 仍然保留 ——
//   一次勾选可能刚好触发成就解锁，跳过它会让「解锁」迟到到下一次整页刷新（数据会晚写）。
//   ⚠️ 会改 settings.name / 页面集合 / 侧栏计数的操作**必须**继续用 refreshAll。
function refreshPage(){
  if(evalAchieve())scheduleSave();
  renderPage();renderDetail();renderModal();statusUI();
}

IC.list='<path d="M4 6.5h16M4 12h16M4 17.5h16"/>';

// 【第八批·2026-10-15】addMemo()（#memoInput 回车 / #memoAdd 保存）随仪表盘「快速备忘」视图一并删除：
// 输入框已不存在，留着只是永不触发的死分支（memo 数据集随后也整套删除，见 STRUCT.lists 注释）。
// 【v78】列面板拖拽：原生 HTML5 DnD（只做桌面；触摸上 DnD 不触发，不可能误触）
//   守卫链是命门：非拖柄不进入、非面板不 preventDefault —— 漏一处就会把整页变成投递区，
//   或者被拖动的文本触发一次静默的列序变更（不报错、看不出来）。
// 【v82】文件落点守卫：把文件拖到窗口上，浏览器 / WebView2 默认会**导航**到该文件（白屏）。
//   只拦 types 含 'Files' 的 —— 无差别 preventDefault 会把页内文本拖拽与列面板拖拽一起吞掉。
//   ⚠️ 这也是 Windows 壳关掉原生拖放（dragDropEnabled:false）的前置：那之后 WebView2
//      会自己接管 CF_HDROP，页面上不拦就会跳页。
function dtHasFiles(dt){
  if(!dt||!dt.types)return false;
  for(var i=0;i<dt.types.length;i++){if(dt.types[i]==='Files')return true}
  return false;
}
