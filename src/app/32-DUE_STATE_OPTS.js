// ============================================================================
// 【2026-10-27·列表子字段 + 工具栏筛选】视图级筛选引擎
// ----------------------------------------------------------------------------
// 三条硬约束（与产品确认口径一致，后续改动不要破）：
//   ① 筛选状态存 UI 层：ui.vfilter['<页id>/<视图key>'] = {维度: 值}。**绝不写进 data**
//      （data 会被持久化 + 云端同步，把「我正在筛什么」写进去等于污染数据）；
//      也刻意不落 localStorage —— 筛选是一次性视角，刷新即复位（与 ui.filter 同口径）。
//   ② 过滤只加在 rowsOf 这一层（全站唯一取数口）→「共 N 条」/ 表格 / 分组 / 看板 / 日历
//      的口径自动一致，不需要逐个渲染器各接一遍。
//   ③ 截止态是**派生维度**（记录里没有这个字段）：四档互斥 —— 逾期 / 今天 / 本周内（今天
//      之后到本周日）/ 无日期。空日期必须能被单独筛出来（'none' 档），否则「漏填截止日」
//      的记录无从清理。
// 生效范围（本次确认）：仪表盘三列表 + 任务页表格 + 行动页两视图。其余视图不显示筛选条，
//   也不参与过滤（不改变它们既有行为）。
// 【v72·需求 A1】原白名单常量 VFILTER_ON（六条 home/action/task 视图）**整体删除**：
//   用户要求筛选条覆盖全部有 ds 的视图。闸门改为「结构条件」而不是「名单」——
//   名单是必然失同步的一处（每次加视图都要回去补一行，漏了就静默没有筛选条）。
//   删除后仍保留一处例外：focus（番茄计时器界面），它不吃 rowsOf，给条等于给假控件。
var DUE_STATE_OPTS=[{value:'overdue',label:'逾期'},{value:'today',label:'今天'},
  {value:'week',label:'本周内'},{value:'none',label:'无日期'}];
// 各维度在下拉里的「全选」文案（值空 = 该维度不筛）
//   ⚠️ 前四条是逐字锚定过的（port26 断言「全部状态 / 全部优先级 / 全部类型 / 全部截止态」），
//      不许改成「全部+字段名」的通用拼接 —— 那会把「全部状态」变成别的字样。
//   v72 新增的维度走通用拼接「全部+字段标签」（f 由调用方传入），不再逐条写死。
function vfilterLabel(key,f){
  if(key==='status')return '全部状态';
  if(key==='priority')return '全部优先级';
  if(key==='kind')return '全部类型';
  if(key==='due')return '全部截止态';
  if(key==='tier')return '全部档位';
  return '全部'+((f&&f.label)?f.label:key);
}
// 截止态判定的唯一实现（空日期 → 'none'；本周内 = 今天之后到本周日；
//   更远的日期归 'later' —— 它不属于四档任何一档，任何筛选都不会命中它，选「全部」才可见）。
function dueStateOf(d){
  if(!d)return 'none';
  var t=todayStr();
  if(d<t)return 'overdue';
  if(d===t)return 'today';
  if(d<=addDays(weekStart(),6))return 'week';
  return 'later';
}
// 生效范围闸门（v72 起 = 结构条件，不再是白名单）
//   ① 必须有 ds（面板类聚合视图没有「记录集」，筛它没有意义）；
//   ② 必须有 key（vfilterKey 要用它拼「页/视图」复合键，缺了就会把不同视图串成一格）；
//   ③ 排除 type==='focus'：番茄计时器是**一个状态机**（ui.fc + localStorage），
//      渲染完全不经过 rowsOf —— 给它一条筛选条，用户筛了发现计时界面毫毛不变，
//      会以为「筛选坏了」，比不显示更糟。
//   ⚠️ 曾经这里还要求 view.type!=='orphanSet'/'quality'/'achieve' 之类，
//      那是取数改造前的旧顾虑；v72 已把这三类渲染器改成吃 rowsOf（见各函数内注释），
//      条件因此可以纯结构化。
function vfilterAllowed(view){
  if(!view||!view.ds||!view.key)return false;
  if(view.type==='focus'||view.type==='reportstat')return false;   // 【v84】聚合视图不吃筛选
  return true;
}
// 存储键：页 + 视图（同页多视图互不串味；跨页同名视图也互不串味）
function vfilterKey(view){
  if(!view||!view.key)return '';
  return String(ui.page==null?'':ui.page)+'/'+String(view.key);
}
// 当前页**页级过滤条**已覆盖的字段（p.sel 的 key）：
//   同一个字段绝不出两个下拉 —— 两个控件＝两个状态各自为政（一个选 P0、一个选 P1 就永远空列表），
//   而用户看不出是谁在起效。任务页的「全部关卡 / 全部类型」因此不再重复出「类型」下拉。
function pageSelKeys(){
  var p=pageOf(ui.page),keys=[];
  if(!p||!p.sel)return keys;
  var sels=isArr(p.sel)?p.sel:[p.sel];
  sels.forEach(function(sl){if(sl&&sl.key)keys.push(String(sl.key))});
  return keys;
}
// 【2026-10-28】类型维度的候选 ＝ 共用池 ∪ 记录里出现过的历史自由值。
//   为什么需要：kind 的 options 走 kindOptsOf() 只读共用池（data.settings.levelKinds），池外的
//   历史值（旧版本 / 导入 / 手改留下的）在行内 pill 看得见，却永远筛不到 —— 下拉里没有它就选不出来。
//   取数口径：**liveList(ds) 全量去墓碑**，刻意不走 rowsOf —— 若跟着当前筛选走，一设筛选候选
//   就被筛没了，用户再也选不回来（这是最容易写错的一处）。
//   ⚠️ 只做展示层并集，**绝不回写 data.settings.levelKinds**（那是持久化数据 + 会进云端同步；
//      一次渲染就把用户没同意过的值永久塞进类型池 = 污染数据）。
function vfilterKindOpts(ds){
  var out=[],seen={};
  function push(v,label){
    var k=String(v==null?'':v);
    if(!k)return;
    if(Object.prototype.hasOwnProperty.call(seen,k))return;
    seen[k]=1;
    out.push({value:k,label:String(label==null?k:label)});
  }
  // ① 共用池在前，保持池的**原顺序**（常用项永远排前面，不被历史值打散）
  var f=fieldByKey(ds,'kind');
  if(f){
    fieldOpts(f).forEach(function(o){
      if(o&&typeof o==='object')push(o.value,o.label==null?o.value:o.label);
      else push(o,o);
    });
  }
  // ② 历史自由值追加在后，按**首次出现顺序**（记录数组顺序），与池重复的自动跳过
  liveList(ds).forEach(function(r){
    if(r)push(r.kind,r.kind);
  });
  return out;
}
// 【2026-10-28】页级过滤条「全部类型」用的**同源薄包装**：与视图筛选条共用同一份并集口径
//   （池 ∪ 历史自由值），全站只有 vfilterKindOpts 一份集合逻辑，这里只做命名解耦 ——
//   任务页 sel 读它就不用直接依赖一个叫 vfilter* 的函数。返回值形状就是 sel.opts 要的
//   [{value,label}]，调用方**不要再包一层 map**（否则 O(n) 变 O(n×池)）。
function kindFilterOpts(ds){return vfilterKindOpts(ds)}
// 【v72·需求 A1·补】通用三维（status / priority / kind）之外，各 ds 自己登记「还能按什么筛」。
// ----------------------------------------------------------------------------
// 为什么需要这张表：vfilterDimsOf 原先只认 status/priority/kind (+ DATE_F 派生 due)，
//   于是 11 个有 ds 的视图「放行了却长不出筛选条」—— 用户点开看到的是「已支持筛选」的视图
//   却没有筛选控件，等于需求没达成。这 7 个视图的字段里其实有现成的 select，只是名字不叫那三个。
// ⚠️ 三条纪律：
//   ① **不把** status/priority/kind 塞进来 —— 那三者的顺序被 port26 的断言逐字锚着
//      （列表类视图必须是「状态,优先级,类型,截止态」），混进来就会打乱既有顺序。
//   ② 只登记**单值 select**（tags / reqs 是多值，用「相等」筛会一条都命中不了）。
//   ③ 候选值一律走 fieldOpts（与表单下拉同源），不另抄一份枚举。
//   ⚠️ topic.color 的候选是**原始英文值**（gray/blue/green/amber/red/purple），没有中英映射 ——
//      与产品既有约定一致：记录表单里的颜色下拉、主题反链上的颜色 pill 显示的也是这些原始值。
//      要中文得先给 SCHEMA 加一层 label，那是改产品模型，不在本轮范围。
// ⚠️ 整张表写成**一行**是有原因的：_qa/data.js 有一条守门断言「BACKLINKS 无重复 idea 键」，
//   它按「行首空白 + idea:[」全文计数（防止两个 idea 边互相覆盖）。表里若让该片段单独占一行，
//   就会被那条断言当成「BACKLINKS 里出现了第二个 idea 键」而误报。一行写完即绕开这个坑。
// 仍然没登记的 4 个 ds（report/monthly、report/weekly、content/topics、media/platform）：
//   它们的字段只有「名称 + 正文」或「名称」本身，**没有任何可筛维度**。
//   不为凑数硬加字段 —— 那是改 SCHEMA、动产品模型，属于另一轮决策。
// 【v99】来源库不登记 VFILTER_EXTRA：它有 kind 字段 → 上面的通用规则已经自动给出「类型」筛选，
//   再登记一次就是两个同名下拉（port27 的 kind 唯一性守卫会红）。
var VFILTER_EXTRA={idea:['stage'],achieve:['rarity','unlocked']};
// 【v94】记账删除：原 entry/billcat 两条筛选维度随数据集移除
//   · entry 的三个维度都是单值 select ✅；amount(money) / note(textarea) / date 不进筛选。
//   · **ledgerId 刻意不登记**：账本切换是页级语义（跨 4 个视图共享的一个弹层）。若同时进视图筛选条，
//     就会出现「弹层选了账本 A、筛选条选了账本 B → 列表空，且用户看不出谁生效」——
//     这正是 pageSelKeys() 那段注释明令禁止的"同一字段两个控件、两个状态各自为政"。
//   · account.kind 走通用「类型」维度，无需在这里登记。

// quality 的「档位」是**派生维度**（记录里没有这个字段，值由 qualRank 算出来）：
//   与「截止态」同类 —— due 也是派生的。角色模块被用户点名，两个视图都不能空着。
function qualTierOpts(){
  var out=[];
  QUAL_TIERS.forEach(function(t){out.push({value:t,label:t+' 档'})});
  return out;
}
// 该视图可筛的维度：按 ds 是否真有该字段决定（例如习惯没有 kind → 不出「类型」下拉）
function vfilterDimsOf(view){
  var ds=view&&view.ds,out=[];
  if(!ds)return out;
  var covered=pageSelKeys();
  ['status','priority','kind'].forEach(function(k){
    if(covered.indexOf(String(k))>=0)return;      // 页级过滤条已覆盖 → 不重复造第二个控件
    var f=fieldByKey(ds,k);
    if(!f)return;
    var opts=[];
    if(k==='kind'){
      // 类型：候选并入记录里的历史自由值（池外值也能筛到），口径见 vfilterKindOpts
      opts=vfilterKindOpts(ds);
    }else{
      // 状态 / 优先级：固定枚举，保持原样（没有自由值问题，不扩大改动面）
      fieldOpts(f).forEach(function(o){
        var v=(o&&typeof o==='object')?String(o.value==null?'':o.value):String(o==null?'':o);
        var l=(o&&typeof o==='object')?String(o.label==null?v:o.label):v;
        if(v)opts.push({value:v,label:l});
      });
    }
    if(!opts.length)return;
    out.push({key:k,label:vfilterLabel(k),opts:opts});
  });
  // ② 各 ds 自带的额外维度（见 VFILTER_EXTRA 的三条纪律）
  (VFILTER_EXTRA[ds]||[]).forEach(function(k){
    if(covered.indexOf(String(k))>=0)return;
    var f=fieldByKey(ds,k);
    if(!f)return;
    var opts=[];
    fieldOpts(f).forEach(function(o){
      var v=(o&&typeof o==='object')?String(o.value==null?'':o.value):String(o==null?'':o);
      var l=(o&&typeof o==='object')?String(o.label==null?v:o.label):v;
      if(v!==''&&opts.every(function(x){return x.value!==v}))opts.push({value:v,label:l});
    });
    if(!opts.length)return;
    out.push({key:k,label:vfilterLabel(k,f),opts:opts});
  });
  // ③ 派生维度：quality 档位（记录里没有 tier 字段，值 = qualRank(qualValue(rec))）
  if(ds==='quality')out.push({key:'tier',label:vfilterLabel('tier'),opts:qualTierOpts()});
  // 【v73·记账·裁决 1】流水**不**出「截止态」维度：
  //   due 的语义是"这件事要在此之前完成"。一笔 2020 年的支出被判「逾期」是语义错误 ——
  //   它不是待办，是已经发生的事实。用**裸字符串**而不是新全局常量：本函数会被 data.js 用
  //   固定依赖表 new Function(...) 编译，新增自由标识符会直接 ReferenceError。
  // 【v85】判据从「ds!=='entry'」改成「主日期不是 noDue」：
  //   v85 给 5 个数据集补了 noDue 主日期，沿用旧判据会让「图书馆/笔记/成就/结局/主题/选题」
  //   长出「逾期」筛选 —— 一本 2020 年读完的书被判逾期是语义错误（同 entry 的老注释）。
  var _dfK=DATE_F[ds],_dfF=_dfK?fieldByKey(ds,_dfK):null;
  //   entry 仍要显式排除：它的 date 不是 noDue（一笔账发生在哪天是事实），但「逾期」对流水无意义。
  if(_dfK&&_dfF&&!_dfF.noDue&&ds!=='entry')out.push({key:'due',label:vfilterLabel('due'),opts:DUE_STATE_OPTS});

  return out;
}
// 读当前视图的筛选：每次读都过一遍候选校验（字段/选项被删后自动失效，绝不渲染到已不存在的值上）
function vfilterOf(view){
  var out={},k=vfilterKey(view);
  if(!k)return out;
  var raw=ui.vfilter[k];
  if(!raw||typeof raw!=='object')return out;
  vfilterDimsOf(view).forEach(function(d){
    var v=raw[d.key];
    if(typeof v!=='string'||!v)return;
    var hit=false;
    d.opts.forEach(function(o){if(o.value===v)hit=true});
    if(hit)out[d.key]=v;
  });
  return out;
}
function vfilterCount(view){
  var m=vfilterOf(view),n=0;
  Object.keys(m).forEach(function(k){if(m[k])n++});
  return n;
}
// 写一个维度（空值 = 清除该维度）。全空则删键，避免 ui.vfilter 里堆空对象。
function setVfilter(view,key,val){
  var k=vfilterKey(view);
  if(!k||!key)return;
  var m=ui.vfilter[k]||{};
  if(val)m[key]=String(val);else delete m[key];
  var n=0;
  Object.keys(m).forEach(function(x){if(m[x])n++});
  if(n)ui.vfilter[k]=m;else delete ui.vfilter[k];
  refreshPage();   // 【D3】视图级筛选只影响正文行集
}
function clearVfilter(view){
  var k=vfilterKey(view);
  if(!k)return;
  delete ui.vfilter[k];
  refreshPage();   // 【D3】
}
// rowsOf 里的应用点：与页级 sel / view.filter 是纯 AND 叠加（先后顺序不影响结果集）
function applyViewFilter(rows,view){
  if(!vfilterAllowed(view))return rows;
  var vs=vfilterOf(view),keys=[],ds=view.ds,df=DATE_F[ds];
  Object.keys(vs).forEach(function(k){if(vs[k])keys.push(k)});
  if(!keys.length)return rows;
  return rows.filter(function(r){
    var i,k,v;
    for(i=0;i<keys.length;i++){
      k=keys[i];v=vs[k];
      // 截止态：走唯一判定 dueStateOf（口径等同 dueClass/cd 的今天/逾期边界）
      if(k==='due'){
        if(!df||dueStateOf(r[df])!==v)return false;
      }else if(k==='tier'){
        // 档位：派生判定，唯一口径 qualRank(qualValue(rec))，与属性面板显示的档位同源
        if(qualRank(qualValue(r))!==v)return false;
      }else if(String(r[k]==null?'':r[k])!==v)return false;
    }
    return true;
  });
}
// 工具栏上的筛选条：复用 VIEWCFG 那套 .vcfg / .vcfg-sel(.on) / .vcfg-btn，不新造视觉语言。
//   「有筛选生效」= 对应下拉带 .on 蓝边 + 末尾出现「清除筛选」按钮。
function vfilterBarHTML(view,prefixHTML){
  if(!vfilterAllowed(view))return '';
  var dims=vfilterDimsOf(view);
  if(!dims.length&&!prefixHTML)return '';
  var cur=vfilterOf(view),n=vfilterCount(view);
  var h='<span class="vcfg-lab">筛选</span>'+(prefixHTML||'');
  dims.forEach(function(d){
    h+='<select class="vcfg-sel'+(cur[d.key]?' on':'')+'" data-vfilter="'+esc(d.key)+'" title="'+esc(d.label)+'">';
    h+='<option value="">'+esc(d.label)+'</option>';
    d.opts.forEach(function(o){
      h+='<option value="'+esc(o.value)+'"'+(o.value===cur[d.key]?' selected':'')+'>'+esc(o.label)+'</option>';
    });
    h+='</select>';
  });
  if(n)h+='<button class="vcfg-btn" data-act="vfltclear" title="清除本视图筛选">清除筛选</button>';
  return h;
}
// 空态文案的唯一出口：**有筛选或有搜索**时不再说「还没有内容，点新建」（那是误导 —— 内容其实存在，
//   只是被筛掉/搜不到），改为提示换条件 / 清除筛选 / 清空搜索；两者都没有时沿用各渲染器原有的文案。
//   【v73·终验修正】原来只看筛选不看搜索：在流水页搜 'zzzz' → 0 行 → 显示「本月还没有流水，点右下角
//   「记一笔」开始。」，用户会以为**流水丢了**。emptyText 服务于 42 个视图，所以这一处必须三态。
//   硬约束：① esc(q) 必须转义（返回值被拼进 innerHTML，用户输入直出就是注入点）；
//          ② 无搜索无筛选时必须 return fallback 逐字不变（各渲染器的原文案有断言锚着）；
//          ③ 两者同时成立给**合并**文案（用户可能忘了自己还开着筛选）；
//          ④ 搜索分支必须要求 **view.ds** —— rowsOf 是搜索的唯一消费口，而它需要 ds 才有对象可取。
//             不带 ds 的视图（当前只有「统计」）压根不吃 ui.search：对它说「没有匹配「x」的记录，
//             清空搜索框」是假话（清空也不会变），必须原样返回 fallback。
function emptyText(view,fallback){
  var q=String(ui.search==null?'':ui.search).replace(/^\s+|\s+$/g,'');
  var f=!!(view&&vfilterAllowed(view)&&vfilterCount(view)>0);
  if(q&&f)return '没有同时符合搜索与筛选条件的记录，试试清空搜索或清除筛选。';
  if(q&&view&&view.ds)return '没有匹配「'+esc(q)+'」的记录，换个关键词，或清空搜索框。';
  if(f)return '没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。';
  return fallback;
}

// 【v85】「形态」已整块移除：视图在 PAGES 里显式声明 type（table/board/gallery/calendar/timeline）。
//   历史包袱：v72 曾用 ui.vmode 做「同一声明视图的临时变形」，但 5 种形态藏在一次性内存态里 ——
//   用户看不到全部视图、也没法给某个形态单独配列。v85 改成显式视图后，vcfg/vfilter 仍按
//   view.key 索引，形态相关的键（vmodeKey）随之消失。
// 看板分列依据的唯一口径：VCFG 分组 > view.boardBy > 第一个「真有可选值」的可分组字段
//   ⚠️ 必须兜底到 groupableKeys 里的字段：boardHTML 里 fieldOpts(fieldByKey(ds,by))
//      在 f 为 undefined 时会抛 TypeError 整页白屏（不是渲染成空列，是白屏）。
//   ⚠️ 还必须要求字段是**单值 select 且有选项**：boardHTML 的分列判据是「r[by] === 选项值」
//      的**相等比较**。tags / reqs 这类多值字段（如 note.topicIds 是数组）永远不等于任何字符串
//      → 所有列都 0 条 → 整个看板零张卡片：记录全"消失"，比白屏更难查（页面看起来正常，只是空）。
//      这种 ds 应当直接不让选看板。
function boardOptsOK(ds,key){
  var f=fieldByKey(ds,key);
  if(!f||f.type!=='select')return false;
  return fieldOpts(f).length>0;
}
function boardFieldOf(view){
  if(!view||!view.ds)return '';
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  var by=(vc&&vc.groupBy)||view.boardBy||'';
  var gk=groupableKeys(view.ds),i;
  if(by&&gk.indexOf(by)>=0&&boardOptsOK(view.ds,by))return by;
  for(i=0;i<gk.length;i++){
    if(boardOptsOK(view.ds,gk[i]))return gk[i];
  }
  return '';
}
// 【v77】某数据集的「名称来源字段」：名称列显示的就是它。
//   为什么要单独抽出来：note/topic 等的 TITLE 是 'title'，若再把它当普通列勾出来，
//   表格里会出现「名称」和「标题」两列、内容一模一样（2026-11-12 用户截图为证）。
//   TITLEFN 的数据集（habitlog/pomodoro）没有单一字段，返回空串 = 不排除任何列。
function titleKeyOf(ds){return TITLE[ds]||''}
// 【v77】表格列源唯一入口：优先用户配置的列（vc.cols），否则用视图自带的 view.cols。
//   ⚠️ 刻意**不**在这里回落默认列：那会改变既有视图的默认列，属于「顺手改行为」。
//   v85 起每个 table 视图都在 PAGES 里显式声明 cols，不再有「形态切换时现算默认列」这条路径。
//   返回的是**字段对象**，调用方（tblHTML）不用再 map 一次。
// 【v104】状态字段统一排在最前：用户口径——字段里有「状态」就排在题名/名称之后、其它字段之前，
//   并且默认显示（默认列本来就含 status；这里只负责顺序）。列面板 / 表格 / 卡片三处共用这一条，
//   否则「拖动调顺序」和显示顺序会各说各话。

// 【v118】字段按类别固定顺序：核心 → 时间 → 归属 → 内容 → 系统；同类内按 SCHEMA 声明顺序。
var FIELD_CATS=[['core','核心'],['time','时间'],['rel','归属'],['content','内容'],['sys','系统']];
var REL_CAT_KEYS={dailyIds:1,monthlyIds:1,yearlyIds:1};
var SYS_META_KEYS={createdAt:1,updatedAt:1,completedAt:1,achievedAt:1,unlockTime:1,abandonedAt:1,shelvedAt:1,monthKey:1,yearKey:1};
function fieldCatOf(ds,f){
  if(!f)return 'content';
  // 【v120】关联日报/月报/年报归「归属」，其余系统字段归「系统」
  if(REL_CAT_KEYS[f.key])return 'rel';
  if(SYS_META_KEYS[f.key]||f.sys)return 'sys';
  var tk=titleKeyOf(ds);
  if(f.key===tk||f.key==='status'||f.key==='priority')return 'core';
  if(f.type==='date'||f.type==='time')return 'time';
  if(f.type==='select'||f.type==='tags'||f.type==='reqs')return 'rel';
  return 'content';
}
function fieldCatRank(ds,f){var c=fieldCatOf(ds,f),i;for(i=0;i<FIELD_CATS.length;i++)if(FIELD_CATS[i][0]===c)return i;return 4}
function isSysReadonlyField(ds,f){return !!f&&fieldCatOf(ds,f)==='sys'}
function sortKeysByCat(ds,keys){
  var idx={};dsFields(ds).forEach(function(f,i){idx[f.key]=i});
  return (keys||[]).slice().sort(function(a,b){
    var fa=fieldByKey(ds,a),fb=fieldByKey(ds,b);
    var ra=fieldCatRank(ds,fa),rb=fieldCatRank(ds,fb);
    if(ra!==rb)return ra-rb;
    // 核心类内部：状态 → 优先级 → 其它（再按 SCHEMA 顺序）
    if(ra===0){var sa=a==='status'?0:(a==='priority'?1:2),sb=b==='status'?0:(b==='priority'?1:2);if(sa!==sb)return sa-sb}
    return (idx[a]==null?999:idx[a])-(idx[b]==null?999:idx[b]);
  });
}
function colsOf(view){
  var ds=view.ds||'';
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  var tk=titleKeyOf(ds);
  var keys=sortKeysByCat(ds,((vc&&vc.cols&&vc.cols.length)?vc.cols:(view.cols||[])));
  return keys.filter(function(k){return k!==tk}).map(function(k){return fieldByKey(ds,k)}).filter(Boolean);
}
// —— 行内子字段的三种 pill 输出（优先级 / 类型 / 所属）——
// 统一在这里产出：空值不渲染 pill（优先级/类型），所属空值给中性灰字（不留空白）。
// 【v94】单值 pill：本周行动行内状态用。原定义随记账渲染文件一起消失，
//   这里按「值直接显示、有语义色就上色」的口径补回（与 cardMeta 的 status pill 同源规则）。
function valPill(v){
  if(v==null||v==='')return '';
  var lab=String(v), c=STCOLOR[lab]||'';
  return '<span class="pill'+(c?' '+c:'')+'">'+esc(lab)+'</span>';
}
function prioPillHTML(v){
  if(v==null||v==='')return '';
  var c=PRIO_COLOR[String(v)]||'';
  // 【v71·四象限】文案用罗马数字（prioShort），全称挂 title —— 表格列里四个字会把整列撑开。
  //   prioShort 对表外的历史自由值原样返回，所以老数据依旧可读（不是被吞掉）。
  return '<span class="pill'+(c?' '+c:'')+'" title="'+esc(String(v))+'">'+esc(prioShort(v))+'</span>';
}
function kindPillHTML(v){
  if(v==null||v==='')return '';
  return '<span class="pill">'+esc(String(v))+'</span>';
}
// 所属：行动 → 所属任务名（devTaskName）；任务 → 所属关卡名（levelName）。
//   空值仍输出一枚**中性灰 pill** 作占位（「未关联任务 / 未关联关卡」）——
//   需求要求不显示空白；用 pill 而非纯文字，是为了让「所属」这一列在行内的视觉位置稳定
//   （有值时是 pill、没值时也是 pill，宽度变化不会让后面的优先级/截止日跳位）。
function ownerPillHTML(ds,r){
  if(ds==='action'){
    var tn=devTaskName(r&&r.taskId);
    return '<span class="pill">'+esc(tn||'未关联任务')+'</span>';
  }
  if(ds==='task'){
    var ln=levelName(r&&r.levelId);
    // 有值时沿用原有蓝色（与既有「所属关卡」pill 同色）；占位用中性灰，避免空值被误读成一个关卡
    return '<span class="pill'+(ln?' blue':'')+'">'+esc(ln||'未关联关卡')+'</span>';
  }
  return '';
}
// 【2026-10-27】分组列表的行内 meta ＝ 所属（行动→任务 / 任务→关卡）+ childMetaHTML（状态/优先级/类型/截止日/专注）。
//   ⚠️ 所属只在这一层补：tblHTML 的子行动行是**嵌在父任务行下面**的，那里再显示一次所属任务就是重复渲染。
function listRowMetaHTML(ds,r){
  return ownerPillHTML(ds,r)+childMetaHTML(ds,r);
}
function rowsOf(view){
  var rows=liveList(view.ds).slice();
  // 【滴答一期】页级过滤条支持**多维度**：sel 可为单对象（兼容原媒体页）或数组；值存 ui.filter[page]={字段:值}。
  // ⚠️ 字段不存在的视图不参与该过滤——避免共页视图（习惯没有 kind）被清空。
  var sels=pageOf(ui.page).sel;
  if(sels&&!isArr(sels))sels=[sels];
  var flt=ui.filter[ui.page];
  if(sels&&flt&&typeof flt==='object'){
    sels.forEach(function(sl){
      if(!sl.test&&!fieldByKey(view.ds,sl.key))return;
      var fv=flt[sl.key];      if(fv==null||fv==='')return;
      // 【三期】多值字段（如 topicIds）按「命中即保留」收窄：统一走 linkMatch（数组含值 / 单值相等）。
      rows=rows.filter(sl.test?function(r){return sl.test(r,fv,view)}:function(r){return linkMatch(r,sl.key,fv)});
    });
  }
  if(view.filter)rows=rows.filter(view.filter);
  // 【2026-10-27】视图级筛选（工具栏 data-vfilter）：与页级 sel / view.filter 纯 AND 叠加。
  //   ⚠️ 必须留在**取数层**：「共 N 条」、表格、分组、看板、日历明细全部走 rowsOf，口径才唯一。
  rows=applyViewFilter(rows,view);
  var q=(ui.search||'').trim().toLowerCase();
  if(q)rows=rows.filter(function(r){return String(recTitle(view.ds,r)).toLowerCase().indexOf(q)>=0});
  // 已放弃不是墓碑：默认活跃列表隐藏；显式按状态筛「放弃」或搜索时仍可找到。
  var vf=vfilterOf(view)||{};
  var pf=(ui.filter[ui.page]||{}).status||'';
  if(!q&&pf!=='放弃'&&vf.status!=='放弃')rows=rows.filter(function(r){return !isAbandoned(r)});
  // 【第八批·第五回·2026-10-15】vcfg 排序在取数层统一生效（优先级：vcfg 显式配置 > view.sortFn > DATE_F 默认）：
  //   之前排序只在 tblHTML/groupHTML 各自消费（白名单 2 个视图），本回全站放开后**在这一处接入**——
  //   日历明细、看板列内、时间线、今日行动、断点列表等**所有 rowsOf 消费方自动获得**（不逐渲染器补）。
  //   未配置时零变化（vc.sortBy 为空 → 逐 field 回落原逻辑）。
  var vc=vcfgAllowed(view)?vcfgOf(view):null;
  if(vc&&vc.sortBy)rows.sort(cmpBy(view.ds,vc.sortBy,vc.sortDir));
  else if(view.sortFn)rows.sort(view.sortFn);
  else{
    var df=DATE_F[view.ds];
    if(df)rows.sort(function(a,b){
      var x=a[df]||'',y=b[df]||'';
      if(!x&&!y)return 0;if(!x)return 1;if(!y)return -1;
      return x<y?1:(x>y?-1:0);
    });
  }
  return rows;
}
function cd(d){
  if(!d)return '未定';
  var t=todayStr();
  if(d<t)return '逾期 '+Math.round((parseDay(t)-parseDay(d))/86400000)+' 天';
  if(d===t)return '今天';
  return Math.round((parseDay(d)-parseDay(t))/86400000)+' 天后';
}
