// ===== 【2026-10-31】数据中转面板（用文本进出，替代被沙箱禁掉的文件选择器）=====
// 唯一存在理由：内嵌预览里浏览器不给文件选择器，也不保证 <a download> 能用。
// 于是把「文件」降级成「文本」：导出一段 JSON 文本供全选复制，导入时把那段文本粘回来。
// 约定：文本框 id 固定为 #jsonIOText（全文唯一），复制/载入都按 id 取，天然不会串味。
var JSONIO_TA_STYLE='width:100%;box-sizing:border-box;min-height:260px;font-family:ui-monospace,Menlo,Consolas,monospace;'
  +'font-size:12px;line-height:1.6;resize:vertical;padding:10px;border-radius:8px;'
  +'background:var(--bg2);color:inherit;border:1px solid var(--bd2)';
// body 生成器：out=只读全文（内容必须过 esc()，否则数据里的 < / & 会破坏这段拼接出来的 HTML）；
// in=空白文本框，draft 为面板重渲染时要保住的已粘贴文本（不可能含未转义字符，同样过 esc()）。
function jsonPanelBodyHTML(mode,draft){
  if(mode==='out'){
    return '<p class="hint" style="margin-bottom:8px;line-height:1.7">下面是当前全部数据的 JSON 文本（原样，可直接全选复制）。</p>'
      +'<textarea id="jsonIOText" data-jsonio="out" readonly spellcheck="false" rows="16"'
      +' style="'+JSONIO_TA_STYLE+'">'+esc(exportDocText())+'</textarea>';
  }
  var dv=(draft==null)?'':String(draft);
  return '<p class="hint" style="margin-bottom:8px;line-height:1.7">把之前导出的 JSON 文本整段粘贴到下面，点「载入」。</p>'
    +'<textarea id="jsonIOText" data-jsonio="in" spellcheck="false" rows="16"'
    +' placeholder="在这里粘贴 JSON 文本…" style="'+JSONIO_TA_STYLE+'">'+esc(dv)+'</textarea>';
}
function jsonPanelFooterHTML(mode){
  if(mode==='out'){
    return '<button class="nt-new" data-act="jsonsel">全选复制</button>'
      +'<button class="nt-tb" data-act="jsondl" style="border:1px solid var(--bd2);padding:5px 12px">下载文件</button>'
      +'<span class="sp"></span>'
      +'<button class="nt-tb" data-act="modalclose">关闭</button>';
  }
  return '<span class="sp"></span>'
    +'<button class="nt-new" data-act="jsonload">载入</button>'
    +'<button class="nt-tb" data-act="modalclose">关闭</button>';
}
// 取当前已渲染的草稿：只有当屏上的文本框**本来就是同一个模式**时才返回，
// 否则（例如从导出面板切到导入面板）会把上一屏的全文当成草稿灌进去。
function jsonDraftValue(mode){
  var ta=$('#jsonIOText');
  if(!ta||ta.getAttribute('data-jsonio')!==mode)return null;
  return String(ta.value||'');
}
function openJsonPanel(mode){
  var m=(mode==='out')?'out':'in';
  var isOut=(m==='out');
  openModal({type:'jsonio',mode:m,draft:null,wide:true,
    title:isOut?'导出数据（文本）':'从文本载入数据',
    desc:isOut?'复制下面的文本保存，或在独立窗口中下载文件':'把之前导出的 JSON 粘贴进来',
    body:jsonPanelBodyHTML(m,null),
    footer:jsonPanelFooterHTML(m)});
}
// 复制三级兜底（本 Bug 的核心诉求是「数据必须拿得出来」，所以任何一环失败都要给出下一步）。
// 顺序刻意是「同步优先」：① 先 focus+select（这一步必然成功，选中后用户随时能按 Ctrl+C）
// → ② document.execCommand('copy') 同步拿结果 → ③ 失败才试 navigator.clipboard。
// 反过来的坑（实测）：clipboard.writeText() 在某些环境里既不给成功也不给失败，Promise
// **永远不 settle** —— 若把提示挂在它的 then/catch 上，用户点了按钮会毫无反应。
// 因此这里一定先落地一句确定性的提示，异步复制成功后再把文案升级成「已复制到剪贴板」。
function jsonCopyText(){
  var ta=$('#jsonIOText');
  if(!ta){toast('请先打开「导出数据（文本）」面板');return}
  var txt=String(ta.value||'');
  try{ta.focus();ta.select()}catch(err0){note('jsonio.focus')}
  var copied=false;
  try{copied=document.execCommand('copy')}catch(err1){copied=false}
  if(copied){toast('已复制到剪贴板');return}
  // 文案要覆盖移动端：手机上没有 Ctrl+C，长按选中后按「复制」才是那条路。
  toast('已全选，请按 Ctrl+C 复制（手机长按选择「复制」）');
  if(navigator.clipboard&&navigator.clipboard.writeText){
    try{
      navigator.clipboard.writeText(txt).then(function(){toast('已复制到剪贴板')})
        .catch(function(e){note('jsonio.clipboard')});
    }catch(err2){note('jsonio.clipboard')}
  }
}
// 判断「这段 JSON 像不像本应用的数据」：真实导出（含一份**空数据**导出）一定带有 STRUCT
// 声明的顶层键（groups 的组名）。为什么必须有这道守卫：normalize 是**从 emptyData() 起底**的，
// 它会把任意对象补成「完整但为空」的数据集 —— 于是 JSON.parse('{}') / '[]' / '{"a":1}'
// 都能解析成功，随后 data 被静默清空并落盘，还弹一句「已从文本导入数据」，无提示、无撤销。
// 只认顶层键、不要求字段齐全：老版本导出的数据可能缺新字段，那是合法的。
// ⚠️ 已知不对称：本守卫目前只接在**文本面板**；importJSON（<input type=file> 那条老路径）
//   保持原行为不动（同样的隐患属既有行为，改它会牵动已通过的断言，不在本次范围）。
function looksLikeDataDoc(o){
  var u=unwrapExportDoc(o);
  if(!u||u.error)return false;
  o=u.data;
  if(!o||typeof o!=='object')return false;
  if(Object.prototype.toString.call(o)!=='[object Object]')return false;   // 排除数组 / null
  var names=STRUCT.lists.slice();
  Object.keys(STRUCT.groups).forEach(function(g){names.push(g)});
  for(var i=0;i<names.length;i++){
    if(Object.prototype.hasOwnProperty.call(o,names[i]))return true;
  }
  return false;
}
// 载入：解析 → 形状守卫 → normalize → 写回 data → 保存 → 重渲染 → 关面板。
// 解析失败 / 不像本应用数据时**绝不清空现有数据**、也不关面板（让用户能在原地改文本重试）。
function jsonLoadText(){
  var ta=$('#jsonIOText');
  if(!ta){toast('请先打开「从文本载入数据」面板');return}
  var txt=String(ta.value||'');
  if(!txt.replace(/\s+/g,'')){toast('请先粘贴 JSON 文本');return}
  var obj=null;
  try{obj=JSON.parse(txt)}catch(err){toast('文本不是有效的数据 JSON');return}
  if(!looksLikeDataDoc(obj)){toast('这段文本不像本应用的数据，已停止导入（现有数据未改动）');return}
  // 【P0-B】先预览再落：条数变化 + 将丢弃的字段都要让用户看一眼，取消可回到粘贴内容
  stageImport(obj,'粘贴文本',txt);
}
// 面板里的「下载文件」：顶层窗口里走原有 <a download>；沙箱里它可能被静默拦截，
// 所以补一句「没看到文件就用全选复制」，不让用户误以为已经拿到文件。
function jsonDownload(){
  try{exportJSON()}catch(e){toast('下载失败：'+((e&&e.message)||e));return}
  toast('已尝试下载；若没看到文件（内嵌预览常会拦截），请用「全选复制」保存文本');
}
function clearAll(){
  if(!confirm('确定清空全部数据吗？此操作可回滚（会自动留一份快照）。'))return;
  if(!confirm('再确认一次：所有模块的数据都会被清空。'))return;
  // 【P0-B】破坏性操作前留快照：清空后可在「设置 → 诊断」回滚
  var s=snapWrite('clear');
  data=emptyData();ui.sel=null;ui.detail=null;scheduleSave();refreshAll();
  toast(s.ok?'已清空（可在「设置 → 诊断」回滚）':'已清空（快照失败：'+s.err+'）');
}
function clearSample(){
  if(!confirm('确定清空所有示例数据吗？你自己录入的内容不会受影响。'))return;
  snapWrite('clear-sample');
  // 只删示例：遍历列表由 STRUCT 派生，杜绝漏改
  STRUCT.lists.forEach(function(k){data[k]=data[k].filter(function(x){return !x.sample})});
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(k){data[g][k]=data[g][k].filter(function(x){return !x.sample})});
  });
  ui.sel=null;ui.detail=null;scheduleSave();refreshAll();toast('示例数据已清空');
}
function resetDemo(){
  if(!confirm('用演示数据替换当前数据？当前数据会先留一份快照。'))return;
  var s=snapWrite('reset-demo');
  data=normalize(seed());
  ui.sel=null;ui.detail=null;scheduleSave();refreshAll();
  toast(s.ok?'已重置为演示数据（可在诊断页回滚）':'已重置为演示数据（快照失败：'+s.err+'）');
}
function factoryReset(){
  if(!confirm('彻底重置会删除数据、设置、快照、墓碑、视图配置和本地缓存，且不可恢复。继续？'))return;
  if(!confirm('最后确认：彻底重置后只能靠你自己备份的 JSON 恢复。继续？'))return;
  try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('wb_xiren_')===0)localStorage.removeItem(k)})}catch(e){note('factory.localstorage')}
  try{if(window.indexedDB&&indexedDB.deleteDatabase)indexedDB.deleteDatabase('wb_xiren_fs')}catch(e2){note('factory.idb')}
  data=normalize(emptyData());
  ui.sel=null;ui.detail=null;ui.impPending=null;
  try{scheduleSave()}catch(e3){note('factory.save')}
  toast('已彻底重置，正在重新载入');
  setTimeout(function(){try{location.reload()}catch(e4){note('factory.reload')}},600);
}
function snapDownload(key){
  if(!key||key.indexOf(SNAP_PREFIX)!==0){toast('快照不存在');return}
  var raw=lsGet(key);
  if(!raw){toast('快照不存在（可能已被更早的快照挤掉）');return}
  try{
    var blob=new Blob([raw],{type:'application/json'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='来点秩序-快照-'+String(key).slice(SNAP_PREFIX.length)+'.json';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){try{URL.revokeObjectURL(a.href)}catch(e){note('snap.revoke')}},1000);
    toast('已尝试下载快照');
  }catch(e){toast('快照下载失败：'+((e&&e.message)||e))}
}
function diagCopy(){
  var counts={};
  try{
    Object.keys(STRUCT.groups).forEach(function(g){
      STRUCT.groups[g].forEach(function(ds){counts[g+'/'+ds]=((data[g]||{})[ds]||[]).length});
    });
  }catch(e){note('diag.counts')}
  var payload={
    app:'来点秩序',
    version:(typeof APP_VERSION==='string'?APP_VERSION:''),
    dataVersion:(typeof DATA_VERSION!=='undefined'?DATA_VERSION:null),
    exportedAt:new Date().toISOString(),
    mode:store.mode,
    path:(store.path||''),
    lastSaved:store.lastSaved?store.lastSaved.toISOString():null,
    recordCounts:counts,
    snapshots:(typeof snapList==='function'?snapList():[]).map(function(s){return {ts:s.ts,tag:s.tag,bytes:s.bytes}}),
    errors:(typeof errList==='function'?errList().slice(0,20):[]).map(function(e){return {t:e.t,ctx:e.ctx,msg:e.msg}})
  };
  var txt=JSON.stringify(payload,null,2);
  var ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.focus();ta.select();
  var ok=false;try{ok=document.execCommand('copy')}catch(e2){ok=false}
  ta.remove();
  if(ok){toast('已复制脱敏诊断');return}
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(function(){toast('已复制脱敏诊断')},function(){toast('复制失败，请手动导出诊断')});
  }else{toast('复制失败，请手动导出诊断')}
}

var SCHEMA={
// 【2026-10-11】原 SCHEMA.todayitem（待办）与 SCHEMA.bug（缺陷）两条已删除。
// 【2026-10-12 铲平迁移包袱】连同 STRUCT 里的 today / dev.bugs 占位键与 migrateTodayBug() 一并删除；
// dsList('todayitem'/'bug') 仍走 rawList 的 undefined 分支返回 []，不抛错。
task:{label:'任务',list:function(){return data.dev.tasks},fields:function(){return[
  {key:'title',label:'标题',required:true,placeholder:'要做什么'},
  // 【v71·四象限】优先级唯一词表 = PRIO_OPTS（顶部常量，SCHEMA 求值时已可用）。
  //   ⚠️ 四处 priority（task / level / action / ending）必须**全部**指向它，
  //     漏一处就会只剩一个旧值 —— data.js 有反向断言锁死「不得残留旧的三元组（P0/P1/P2）」。
  //     ⚠️ 本注释刻意**不写**旧三元组的方括号字面量：注释里留一份，会让「扫全文」的反向
  //        断言与变异自证都命中它 → 假红 / 假绿。（全库该字面量应恒为 0 命中。）
  {key:'priority',label:'优先级',type:'select',options:function(){return PRIO_OPTS}},
  {key:'status',label:'状态',type:'select',options:['待开始','进行中','已完成','放弃']},
  // 【共用类型池·2026-10-13】任务「类型」与关卡/行动共用同一份池（settings.levelKinds）：
  // 任一处弹窗速加或设置页增删，三处的下拉即时同步显示（注册表见 KIND_LISTS 三条同键）。
  {key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('task','kind')},addNew:'新增类型…'},
  // 【v120】开始日期在截止日期之前（用户 2026-11-27 指定）
  {key:'startDate',label:'开始日期',type:'date',noDue:true},
  {key:'due',label:'截止日期',type:'date'},
  // 【2026-10-16】原「主题」字段（topicIds，多值外键）已删——用户要求「删除行动、任务模块的主题子字段」。
  //   注意：content.topics 数据集与主题库/反链均保留（笔记/收藏等仍在用），仅任务/行动卸掉该外键。
  {key:'levelId',label:'所属关卡',type:'select',options:function(){return levelOpts()}},
  // 【第四批·角色素质口径】直挂属性优先；未直挂则沿关卡继承（见 qualRaw）。仅单值归属，不参与数值双计。
  {key:'qualityId',label:'角色属性',type:'select',options:function(){return qualityOpts()}},
  // 【Notion 移植·第一批】完成日期（次要日期，不进 DATE_F）
// 【v103】sys:true = 由系统写、用户不填的字段（完成/达成/解锁时间、关联日报）→ 列面板折叠在底部、默认不进列
  // 【v114】系统生成字段统一排到基础段最后：备注在前，完成日期/关联月报在后。
  {key:'note',label:'备注',type:'textarea'},
  {key:'completedAt',label:'完成日期',type:'date',noDue:true,sys:true},
  // 【第三批·复盘】任务 → 月报（子持外键，故 BACKLINKS.monthly 登记「任务」边）
  // 【v114】关联月报由系统自动挂/不需要用户填 → sys:true（列面板收进底部系统字段组、默认不进列）。
  {key:'monthlyIds',label:'关联月报',type:'tags',options:function(){return monthlyOpts()}}]}},
release:{label:'版本',list:function(){return data.dev.releases},fields:function(){return[
  {key:'version',label:'版本号',required:true,placeholder:'如 v1.2'},
  {key:'planDate',label:'计划发布日',type:'date'},
  {key:'status',label:'状态',type:'select',options:['规划','开发中','已发布']}]}},
mediaplatform:{label:'平台',list:function(){return data.media.platforms},fields:function(){return[
  {key:'name',label:'平台名称',required:true,placeholder:'如 公众号 / 小红书 / B 站 / 抖音'},
  {key:'account',label:'账号 / 主页名',placeholder:'如 我的公众号'},
  {key:'url',label:'主页链接',type:'url',placeholder:'https://…'},
  {key:'followers',label:'粉丝数',type:'number'},
  {key:'note',label:'备注',type:'textarea'}]}},
idea:{label:'选题',list:function(){return data.media.ideas},fields:function(){return[
  // 【v85·五视图】选题原来没有日期字段 → 日历/时间线无从落格。补创建日（noDue）。
  {key:'createdAt',label:'创建日',type:'date',noDue:true},
  {key:'title',label:'标题 / 选题',required:true,placeholder:'打算写什么'},
  {key:'platformId',label:'投放平台',type:'select',options:function(){return mpOpts()}},
  // 【S1.6】创作侧接入主题外键（选题因此可参与主题聚合）
  {key:'topicIds',label:'主题标签',type:'tags',options:function(){return topicOpts()}},
  {key:'stage',label:'阶段',type:'select',options:IDEA_STAGES},
  // 【S1.5】来源回溯：这条选题来自哪本书/哪条笔记
  {key:'sourceIds',label:'关联图书馆',type:'tags',selbox:true,options:function(){return collectionOpts()}},
  {key:'note',label:'备注',type:'textarea'}]}},
mplan:{label:'排期',list:function(){return data.media.schedule},fields:function(){return[
  {key:'title',label:'内容标题',required:true},
  {key:'platformId',label:'平台',type:'select',options:function(){return mpOpts()}},
  // 【S1.8】真外键：取代原先靠标题字符串匹配的弱关联（改名即断链）
  {key:'ideaId',label:'对应选题',type:'select',options:function(){return ideaOpts()}},
  {key:'topicIds',label:'主题标签',type:'tags',selbox:true,options:function(){return topicOpts()}},
  {key:'planAt',label:'计划发布日',type:'date'},
  {key:'status',label:'状态',type:'select',options:PLAN_STATUS}]}},
mstat:{label:'数据',list:function(){return data.media.stats},fields:function(){return[
  {key:'title',label:'内容标题',required:true},
  {key:'platformId',label:'平台',type:'select',options:function(){return mpOpts()}},
  // 【S1.8】真外键：mstat → mplan
  {key:'mplanId',label:'对应排期',type:'select',options:function(){return mplanOpts()}},
  {key:'topicIds',label:'主题标签',type:'tags',selbox:true,options:function(){return topicOpts()}},
  {key:'date',label:'发布日期',type:'date',noDue:true},
  {key:'views',label:'阅读 / 播放量',type:'number',placeholder:'如 3200'},
  {key:'likes',label:'点赞',type:'number'},
  {key:'comments',label:'评论',type:'number'},
  {key:'shares',label:'转发 / 收藏',type:'number'},
  {key:'fans',label:'涨粉',type:'number'}]}},
// 【第八批·2026-10-15】SCHEMA.fitbody（身体数据）随子模块一并删除。
// 【收藏合并】原 watch（影音）+ book（读物）两个数据集已合并为统一收藏 collection。
// kind（类型）选项**从 data.settings.collectKinds 实时派生**（collectKindOpts）→ 用户在设置页或
// 记录弹窗里新增类型后，表格 / 分组下拉 / 弹窗 / 导出**全部自动同步**，无需各处维护。
collection:{label:'收藏',list:function(){return data.content.collection},fields:function(){return[
  {key:'name',label:'名称',required:true},
  {key:'kind',label:'类型',type:'select',options:function(){return collectKindOpts()},addNew:'新增类型…'},
  {key:'status',label:'状态',type:'select',options:COLLECT_STATUS},
  // 【v99】进度拆成两个数字 + 一条自动进度条（表格 extra / 详情 calc 共用 progressPct 一个口径）
  {key:'total',label:'总项',type:'number',placeholder:'如 12'},
  {key:'done',label:'完成项',type:'number',placeholder:'如 8'},
  {key:'prog',label:'进度',calc:function(r){
    var p=progressPct(r.done,r.total);
    return p==null?'—':(Number(r.done||0)+' / '+Number(r.total||0));
  }},
  {key:'rating',label:'评分（0-10）',type:'number'},
  // 【Notion 移植·第一批】读物/影音通用元数据：作者 / 年份 / 网址链接
  {key:'author',label:'作者',placeholder:'如 作者名'},
  {key:'year',label:'年份',type:'number',placeholder:'如 2024'},
  {key:'url',label:'网址链接',placeholder:'https://…'},
  // 【2026-10-16】主题标签：多选芯片(tags) → 单选下拉(select)，对齐「角色素质」格式（用户要求）
  {key:'topicIds',label:'主题标签',type:'select',options:function(){return topicOpts()}},
  // 【S1.3】时间维度：让收藏库能回答「我上个月完成了几个」（finishedAt = 读完日 / 看完日，合并后统一叫「完成日」）
  {key:'finishedAt',label:'完成日',type:'date',noDue:true,sys:true},
  // 【S1.5】来源回溯（【2026-10-16】tags → select 单选下拉；值格式不变 "类型:id"）
  // 【v99】来源=出版社/期刊/公众号（多选，指向上面的来源库）；旧的「收藏/笔记互指」语义取消
  // 【v102】selbox：外观/交互与「关联任务」的 select 一致（一个外框 + 箭头），但展开的是勾选列表 → 多选。
  //   ⚠️ 仍是 type:'tags'（数组）：改成 'select' 会被 normSelectFields 把数组规整成首元素，多值当场丢。
  {key:'pubIds',label:'来源',type:'tags',selbox:true,options:function(){return pubOpts()}},
  // 【Notion 移植·第一批】跨表关联：收藏 → 任务 / 内容选题（【2026-10-16】两者均 tags → select）
  {key:'taskIds',label:'关联任务',type:'select',options:function(){return taskOpts()}},
  {key:'ideaIds',label:'关联内容选题',type:'select',options:function(){return ideaOpts()}},
  // 【第三批·被引文献】收藏自关联（Notion「知识库」表的「被引文献」）。自反边：A.refIds 含 B → B 弹窗列出 A。
  // 【v99】双向引用：refIds = 我的「参考文献」（多选）；citedBy = 反查出来的「引证文献」（只读派生）
  // 【v102】同 pubIds：下拉式多选（selbox），值仍是数组
  {key:'refIds',label:'参考文献',type:'tags',selbox:true,options:function(){return collectionOpts()}},
  {key:'citedBy',label:'引证文献',calc:function(r){return citedByNames(r.id).join('、')}},
  // 【第四批·角色素质口径】收藏仅作**归属关联**，不参与数值累加（同行动）。
  {key:'qualityId',label:'角色属性',type:'select',options:function(){return qualityOpts()}},
  {key:'note',label:'备注',type:'textarea'}]}},
// 【v99】来源库：出版社 / 期刊 / 公众号。收藏的「来源」多选指向这里（不再是自由文本，也不再是收藏/笔记互指）。
source:{label:'来源',list:function(){return data.content.sources},fields:function(){return[
  {key:'name',label:'名称',required:true,placeholder:'如 中信出版社 / 三联生活周刊 / 某个公众号'},
  {key:'kind',label:'类型',type:'select',options:SOURCE_KINDS},
  {key:'url',label:'网址',type:'url',placeholder:'https://…'},
  {key:'note',label:'备注',type:'textarea'}]}},
// ↓↓↓ 一期·1.4 新增数据集（本步暂无页面，仅供 dsList/dsFields 派发时可用、不报错）↓↓↓
level:{label:'关卡',list:function(){return data.level.items},fields:function(){return[
  {key:'name',label:'名称',required:true,placeholder:'如一阶段目标'},
  {key:'status',label:'状态',type:'select',options:LEVEL_STATUS},
  // 【Notion 移植·第一批】优先级沿用任务优先级词表（用户 2026-10-12 确认）
  // 【v71·四象限】词表升级为 PRIO_OPTS（红/琥珀/绿/蓝四象限）
  {key:'priority',label:'优先级',type:'select',options:function(){return PRIO_OPTS}},
  // 【共用类型池·2026-10-13】关卡「类型」与任务/行动共用同一份池（settings.levelKinds）：起步 科研/学习/生活/健康、可自主添加
  {key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('level','kind')},addNew:'新增类型…'},
  {key:'startDate',label:'开始日期',type:'date',noDue:true},
  {key:'targetDate',label:'截止日期',type:'date'},
  {key:'endingId',label:'所属结局',type:'select',options:function(){return endingOpts()}},
  {key:'qualityId',label:'角色属性',type:'select',options:function(){return qualityOpts()}},
  // 【v114】系统生成字段排最后：备注在前，达成时间在后。
  {key:'note',label:'备注',type:'textarea'},
  // 【Notion 移植·第一批】达成时间（次要日期，不进 DATE_F）
  {key:'achievedAt',label:'通关日期',type:'date',noDue:true,sys:true},
  // 【v116】关卡 → 月报（系统关联；列面板底部、默认隐藏）
  {key:'monthlyIds',label:'关联月报',type:'tags',options:function(){return monthlyOpts()}}]}},
action:{label:'行动',list:function(){return data.dev.actions},fields:function(){return[
  {key:'name',label:'名称',required:true,placeholder:'这条任务下要做的一步'},
  // 【行动状态合并·2026-10-13】原「是否完成 done」+「推进状态（只存暂停）」合并为唯一「状态」五态；
  // 完成态判定与勾选框写入统一走 DONE_MAP('action')，记录里不再有第二个真相源（破 R4 的隐患随之消除）。
  {key:'status',label:'状态',type:'select',options:ACTION_STATUS},
  // 【v71·四象限】优先级词表 = PRIO_OPTS
  {key:'priority',label:'优先级',type:'select',options:function(){return PRIO_OPTS}},
  // 【共用类型池·2026-10-13】行动「类型」与关卡/任务共用同一份池（settings.levelKinds）：任一处新增三边同步
  {key:'kind',label:'类型',type:'select',options:function(){return kindOptsOf('action','kind')},addNew:'新增类型…'},
  // 【行动·①】拆成两个真date 字段。刻意不抄 Notion 的「2026/10/10 → 2026/10/18」区间文本：
  // 自由文本区间无法排序、无法判逾期、无法算「本周剩几件」，最终只会退化成只读字符串。
  {key:'startDate',label:'开始日',type:'date',placeholder:'可选',noDue:true},
  {key:'dueDate',label:'截止日',type:'date',placeholder:'可选·进 DATE_F 后可判逾期'},
  // 【v109】所属任务 / 角色素质放在日期之后、备注之前（用户指定顺序；弹窗与表格默认列共用）
  {key:'taskId',label:'所属任务',type:'select',options:function(){return taskOpts()}},
  // 【第四批·角色素质口径】行动仅作**归属关联**（在属性的「关联」区可见），不参与数值累加 —— 避免凭空发明权重。
  {key:'qualityId',label:'角色属性',type:'select',options:function(){return qualityOpts()}},
  {key:'note',label:'备注',type:'textarea'},
  // ⚠️ 原{key:'order',label:'排序',type:'number'} 已删除（用户 2026-10-11 拍板）。
  // 手填数字排序是「第二真相源」：它与派生排序（dueDate/优先级）并存时，用户改一个、界面排另一个，
  // 且永远说不清谁对。排序统一交给 VIEWCFG 的视图级配置（可排序候选从 dsFields 派生）。
  // 连带删除 views 里的 orderKey:'order' —— 否则 cmpBy 找不到字段会静默恒等，排序失效但无报错。
  // ⚠️ 原{key:'sourceIds',label:'灵感来源',…} 已删（2026-10-11，用户要求减字段）。
  // 行动的唯一父是 task，来源回溯挂在 task 层更合适；行动层这份只是重复登记。
  // 连带：BACKLINKS.collection/note 上那两条 {label:'行动',ds:'action',via:'sourceIds'} 一并删除（已成死边）。
  // 公共设施 sourceOpts/sourceIdsMatch/sourceName/fkName 保留 —— collection/note/idea 仍在用。
  // 【Notion 移植·第一批】完成日期（次要日期，不进 DATE_F）
// 【v103】sys:true = 由系统写、用户不填的字段（完成/达成/解锁时间、关联日报）→ 列面板折叠在底部、默认不进列
  {key:'completedAt',label:'完成日期',type:'date',noDue:true,sys:true},
  // 【第三批·复盘】行动 → 日报（子持外键，故 BACKLINKS.daily 登记「行动」边）
  // 【第九批·第一回·2026-10-16】用户要求「关联日报改为和所属任务一样的类型」→ tags 多选改 select 单选。
  //   历史数组值由 normSelectFields 在 normalize 自动规整为首元素；BACKLINKS.daily 走 linkMatch（数组/单值通吃）。
  {key:'dailyIds',label:'关联日报',type:'select',options:function(){return dailyOpts()}},
  // 【v116】放弃时间：状态改为「放弃」时写入，用于复盘摘要
  {key:'abandonedAt',label:'放弃时间',type:'date',noDue:true,sys:true}]}},
habit:{label:'习惯',list:function(){return data.habit.defs},fields:function(){return[
  {key:'name',label:'名称',required:true,placeholder:'如 健身 / 饮食记录'},
  // 【v116】删图标字段；新增状态（进行中/已完成）
  {key:'status',label:'状态',type:'select',options:['进行中','已完成','放弃']},
  {key:'freq',label:'频率',type:'select',options:HABIT_FREQ},
  // 【v111】条件字段：只在本频率下出现（showIf 由 baseSectionHTML 统一处理）。
  {key:'freqDays',label:'星期几',type:'tags',selbox:true,options:function(){return WEEKDAY_OPTS},
    showIf:function(r){return habitFreqInfo(r).kind==='custom'}},
  {key:'freqN',label:'间隔天数',type:'number',placeholder:'如 2（每 2 天一次）',
    showIf:function(r){return habitFreqInfo(r).kind==='everyN'}},
  {key:'freqWeekN',label:'每周次数',type:'number',placeholder:'如 3（每周做满 3 次）',
    showIf:function(r){return habitFreqInfo(r).kind==='weeklyN'}},
  {key:'levelId',label:'所属关卡',type:'select',options:function(){return levelOpts()}},
  {key:'startDate',label:'开始日',type:'date',noDue:true},
  // v134：习惯可以设截止日期或累计截止次数；只有状态=已完成才计入关卡进度。
  {key:'endDate',label:'目标截止日',type:'date'},
  {key:'targetCount',label:'累计打卡次数',type:'number',placeholder:'如 30（累计达到 30 次）'},
  {key:'target',label:'每次目标值',type:'number'},
  {key:'unit',label:'每次单位',placeholder:'如 克 / 次 / 分钟'},
  {key:'note',label:'备注',type:'textarea'}]}},
habitlog:{label:'打卡',list:function(){return data.habit.logs},fields:function(){return[
  {key:'habitId',label:'所属习惯',type:'select',options:function(){return habitOpts()}},
  {key:'date',label:'日期',type:'date',noDue:true},
  {key:'value',label:'数值',type:'number',placeholder:'可选，如热量/训练量/时长'},
  {key:'note',label:'备注',type:'textarea'}]}},
achieve:{label:'成就',list:function(){return data.achieve.items},fields:function(){return[
  {key:'name',label:'名称',required:true},
  {key:'desc',label:'说明',type:'textarea'},
  {key:'condType',label:'条件类型',type:'select',options:function(){return ACHIEVE_CONDS}},
  {key:'threshold',label:'阈值',type:'number'},
  {key:'rarity',label:'稀有度',type:'select',options:ACHIEVE_RARITY},
  {key:'unlocked',label:'是否解锁',type:'select',options:[{value:false,label:'未解锁'},{value:true,label:'已解锁'}]},
  // 【第四轮修复】unlockTime 是「解锁发生在哪天」的记录类日期，不是截止/计划日期 → noDue，
  // 否则已解锁成就在列表里会长期挂一个逾期红点。
  {key:'unlockTime',label:'解锁时间',type:'date',noDue:true,sys:true}]}},
ending:{label:'结局',list:function(){return data.ending.items},fields:function(){return[
  {key:'name',label:'名称',required:true},
  {key:'vision',label:'愿景',type:'textarea'},
  {key:'year',label:'目标年',type:'number'},
  {key:'status',label:'状态',type:'select',options:ENDING_STATUS},
  // 【Notion 移植·第一批】优先级沿用任务优先级词表（用户 2026-10-12 确认）
  // 【v71·四象限】词表升级为 PRIO_OPTS
  {key:'priority',label:'优先级',type:'select',options:function(){return PRIO_OPTS}},
  {key:'levelIds',label:'关联关卡',type:'tags',selbox:true,options:function(){return levelOpts()}},
  // v134：结局与成就互不关联（用户 2026-12-09 指定）；旧数据字段保留但不显示、不更新。
  // 门槛文案的分值引用 QUAL_WEIGHT（任务 10 / 关卡 100），不在 SCHEMA 里写死数字。
  {key:'qualityReqs',label:'属性门槛（任务'+QUAL_WEIGHT.task+' / 关卡'+QUAL_WEIGHT.level+'）',type:'reqs',options:function(){return qualityOpts()}},
  // 【Notion 移植·第一批】达成日期（次要日期，不进 DATE_F）
  {key:'achievedAt',label:'抵达日期',type:'date',noDue:true,sys:true},
  // 【v114】备注在前；月报是系统自动挂的关联 → sys:true 且排最后。
  {key:'note',label:'备注',type:'textarea'},
  // 【v116】结局 → 年报（原月报关联改年报；BACKLINKS.yearly 登记「结局」边）
  {key:'yearlyIds',label:'关联年报',type:'tags',options:function(){return yearlyOpts()}},
  // 【v116】搁置时间：状态改为「已搁置」时写入，用于复盘摘要
  {key:'shelvedAt',label:'搁置时间',type:'date',noDue:true,sys:true}]}},
quality:{label:'角色属性',list:function(){return data.quality.items},fields:function(){return[
  {key:'name',label:'属性名',required:true,placeholder:'如 力量 / 头脑 / 魅力'},
  // 【素质 v2】无手填底分、无上限：数值 100% 由任务（10 分）/ 关卡（100 分）派生。
  {key:'cur',label:'当前档位',calc:function(r){var v=qualValue(r);return qualRank(v)+' · '+v}},
  {key:'source',label:'说明',placeholder:'如 由任务 / 关卡产出自动累加'},
  // 【v85·五视图】给素质补两个字段，否则它出不了看板与日历（全站唯一没有日期也没有单值 select 的数据集）。
  //   kind：RPG 属性天然分簇，看板回答「我哪一类最弱」；「未分类」 置首让存量记录**诚实归位**，
  //        而不是被伪装成某一类。
  //   startDate：这条属性从哪天开始积累 —— 记录类日期，noDue，不判逾期。
  {key:'kind',label:'属性类别',type:'select',options:[{value:'力量',label:'力量'},{value:'头脑',label:'头脑'},{value:'魅力',label:'魅力'}]},
  {key:'startDate',label:'启用日',type:'date',noDue:true}]}},
note:{label:'笔记',list:function(){return data.content.notes},fields:function(){return[
  {key:'title',label:'标题',required:true},
  // 【v99】笔记类型提到第一行（用户要求：先分类，再写正文）。单值 select 仍是看板分列依据。
  {key:'kind',label:'笔记类型',type:'select',options:[{value:'未分类',label:'未分类'},{value:'摘录',label:'摘录'},{value:'想法',label:'想法'},{value:'方法',label:'方法'},{value:'资料',label:'资料'},{value:'收集箱',label:'收集箱'}]},
  {key:'body',label:'正文',type:'textarea'},
  // 【v99】三个关联一律单选（与 qa 侧四字段同口径），表格/卡片里显示名字而不是 id
  {key:'topicIds',label:'主题标签',type:'select',options:function(){return topicOpts()}},
  // 【v99】原「来源」指图书馆/笔记 → 改名「关联图书馆」单选；来源语义让给出版来源（收藏侧 pubIds）
  {key:'collectionId',label:'关联图书馆',type:'select',options:function(){return collectionOpts()}},
  {key:'ideaIds',label:'关联内容选题',type:'select',options:function(){return ideaOpts()}},
  {key:'qaIds',label:'关联问答库',type:'select',options:function(){return qaOpts()}},
  {key:'createdAt',label:'创建日',type:'date',noDue:true}]}},
topic:{label:'主题',list:function(){return data.content.topics},fields:function(){return[
  {key:'name',label:'名称',required:true},
  {key:'desc',label:'说明',type:'textarea'},
  // 【Notion 移植·第一批】创建日期（次要日期，不进 DATE_F）
  {key:'createdAt',label:'创建日期',type:'date',noDue:true}]}},
// 【第二批 · 问答库】对接用户原 Notion「问答库」表：标题/问题/模型/主题/关联内容选题/关联图书馆/关联关卡。
// 全部用现有原语：模型走可自增（kindOptsOf('qa','model')）；主题/选题/图书馆/关卡都是 tags 数组外键。
// body 与 createdAt 是「Notion 正文/创建时间不进导出」的等价物（按 note 的模式补：正文存 textarea、
// 创建时间用 date 字段），保证回答内容与提问时间不丢。
aimodel:{label:'AI模型',list:function(){return data.content.models},fields:function(){return[
  {key:'name',label:'模型名称',required:true,placeholder:'如 DeepSeek / GPT'},
  {key:'vendor',label:'提供方',placeholder:'如 深度求索 / OpenAI'},
  {key:'url',label:'官网 / 接口',type:'url',placeholder:'https://…'},
  {key:'note',label:'备注',type:'textarea'}]}},
qa:{label:'问答库',list:function(){return data.content.qa},fields:function(){return[
  {key:'title',label:'标题',required:true,placeholder:'这条问答的主体'},
  {key:'question',label:'问题',placeholder:'向模型提的问题'},
  {key:'model',label:'模型',type:'select',options:function(){return modelOpts()}},
  // 【2026-10-28】用户要求删除「回答」长文本字段（key=body）。
  //   残留的 body 键不做迁移（项目惯例：残留键不可见，加载时原样保留但不再渲染）；
  //   要清历史数据走「导出 JSON → 手工删键 → 导入」。
  // 【2026-10-28】新增网页链接（type:'url'）：只认 http/https，表格与输入框旁都可点开（见 safeUrl/linkHTML）。
  {key:'link',label:'网页链接',type:'url',placeholder:'https://…'},
  // 【2026-10-28】四个关联字段由多选 tags 改为与「模型」同款的单值下拉（用户要求）。
  //   ⚠️ key 保留原复数名（topicIds/ideaIds/collectionIds/levelIds）——它们同时是 BACKLINKS 的 fk 名
  //      与历史数据键，改名要同步迁移四处反链 + 老数据。先例：action.dailyIds（v52 改 select 单值仍保留复数键）。
  //   历史数组值由 normSelectFields 在 normalize 时自动取首元素，无需手工迁移；
  //   linkMatch 天生兼容单值 → 反链方向与命中口径零变化。
  {key:'topicIds',label:'主题',type:'select',options:function(){return topicOpts()}},
  {key:'ideaIds',label:'关联内容选题',type:'select',options:function(){return ideaOpts()}},
  {key:'collectionIds',label:'关联图书馆',type:'select',options:function(){return collectionOpts()}},
  {key:'levelIds',label:'关联关卡',type:'select',options:function(){return levelOpts()}},
  // 【2026-10-28】新增关联任务：单值外键指向 dev.tasks（backlink 边登记在 task 侧，见 BACKLINKS.task）。
  {key:'taskId',label:'关联任务',type:'select',options:function(){return taskOpts()}},
  {key:'createdAt',label:'提问日',type:'date',noDue:true}]}},
// 【第三批 · 复盘】日报 / 月报 / 番茄钟 三表（对接 Notion 被引用未提供的「日报 / 月报 / 番茄钟」）。
// daily.date 与 pomodoro.date 标 noDue:true —— 它们是「记录发生在哪天」，不是「截止/计划日期」，
// 不该被逾期红标（同 note.createdAt 等记录类日期口径）。
daily:{label:'日报',list:function(){return data.report.daily},fields:function(){return[
  {key:'date',label:'日期',type:'date',required:true,noDue:true},
  {key:'summary',label:'今日记录',type:'textarea',placeholder:'今天做了什么 / 想法'},
  {key:'monthKey',label:'关联月份',type:'text',sys:true,calc:function(r){return r&&r.date?String(r.date).slice(0,7):'—'}}]}},
monthly:{label:'月报',list:function(){return data.report.monthly},fields:function(){return[
  {key:'title',label:'标题',required:true,placeholder:'如 2026 年 10 月复盘'},
  {key:'month',label:'月份',placeholder:'如 2026-10'},
  {key:'summary',label:'总结 / 复盘',type:'textarea'},
  {key:'yearKey',label:'关联年份',type:'text',sys:true,calc:function(r){return r&&r.month?String(r.month).slice(0,4):'—'}}]}},
// 【v84·年报】与月报/周报同构：title 是显示名，year 是幂等判存键。
//   year 用**文本**不用 number：避免 normalize 的数字整形与空值 0 的歧义（与 monthly.month 同风格）。
//   ⚠️ 不进 DATE_F：'YYYY' 不是日期，登记了会让 parseDay() 拿到非法串并误判逾期（同 week/month）。
yearly:{label:'年报',list:function(){return data.report.yearly},fields:function(){return[
  {key:'title',label:'标题',required:true,placeholder:'如 2026 年度复盘'},
  {key:'year',label:'年份',placeholder:'如 2026'},
  {key:'summary',label:'年度记录',type:'textarea',placeholder:'这一年做了什么 / 最大的变化 / 明年想改什么'}]}},
pomodoro:{label:'番茄钟',list:function(){return data.report.pomodoro},fields:function(){return[
  {key:'date',label:'日期',type:'date',required:true,noDue:true},
  // 【第八批·第五回·2026-10-15】计时器产出字段：startAt/endAt 记录专注的时间段（'HH:MM' 文本，计时结束自动填）。
  // 与 date（哪一天）互补：date 供排序/日历口径，时间段供"这一天几点到几点在专注"。
  {key:'startAt',label:'开始',placeholder:'如 09:30'},
  {key:'endAt',label:'结束',placeholder:'如 10:15'},
  {key:'minutes',label:'时长（分钟）',type:'number',placeholder:'如 25'},
  {key:'actionId',label:'关联行动',type:'select',options:function(){return actionOpts()}},
  // 【第八批·第五回】可关联打卡：番茄钟挂到某条 habitlog 上（回链边在 BACKLINKS.habitlog）——
  // "这次专注是配合哪个习惯的打卡"。选项=最近 40 条打卡记录（倒序），见 habitlogOpts。
  {key:'habitlogId',label:'关联打卡',type:'select',options:function(){return habitlogOpts()}},
  {key:'note',label:'备注'}]}},
// 【v73·记账】四个数据集。全部**纯新增**，不动任何既有 SCHEMA 条目。
//   ⚠️ order 字段存在的理由：账本/分类的展示顺序没有第二套派生排序与之竞争（不像 action.order
//     当年与 dueDate/优先级打架），且**必须存** —— B 型同步按 id 合并、不保证数组顺序跨设备一致，
//      靠"插入顺序"决定展示顺序会让两台设备看到的顺序不同。
//   ⚠️ 原记账四个数据集（ledger / account / billcat / entry）已随记账模块在 v94 整块删除；
//      「金额存整数分（type:'money'）」的存储约定仍留在 cellHTML 的 money 分支（现无字段使用）。
};
// 注：ending 的 levelIds、book/note 的 topicIds 属「数组型外键」，由页面层统一走 linkMatch 处理，
// 不进 SCHEMA（单值 select 无法承载多值），故此处不列。
// dsList 保持原始数组引用（写入路径 push/length 重排依赖这一点，**不可改成过滤后的新数组**）。
// 墓碑过滤由 delRec 在删除时做「本地移除」保证；存活的记录里不会有墓碑，
// 阶段 2 同步合并时才需要区分，那时用 isGone() 判定，不在本层过滤。
