function topicLinkText(ds,id){var a=childrenOf(ds,'topicIds',id).map(function(r){return recTitle(ds,r)});return a.length?cut(a.slice(0,2).join('、'),28)+(a.length>2?' +'+(a.length-2):''):'—';}
function rawList(ds){var sc=SCHEMA[ds];return sc?sc.list():[]}
function dsList(ds){return rawList(ds)}
// 统计/概览唯一口径：墓碑与「放弃」都不进活跃统计；需要墓碑本身时用 tombstoneCount。
function isAbandoned(rec){return !!(rec&&rec.status==='放弃')}
function liveRows(list){return (list||[]).filter(function(r){return !isGone(r)&&!isAbandoned(r)})}
function liveCount(list){return liveRows(list).length}
// 【v120】记录元数据：createdAt 日期串、updatedAt 毫秒时间戳；统一给所有数据集补两个系统字段。
function metaDateStr(v){
  if(v==null||v==='')return '';
  if(typeof v==='number'&&isFinite(v))return ymd(new Date(v));
  var s=String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):'';
}
function createdDateOf(r){return metaDateStr(r&&r.createdAt)}
function updatedDateOf(r){return metaDateStr(r&&r.updatedAt)}
var META_CREATED_FIELD={key:'createdAt',label:'创建日期',type:'date',noDue:true,sys:true,
  calc:function(r){return createdDateOf(r)||updatedDateOf(r)}};
var META_UPDATED_FIELD={key:'updatedAt',label:'更新日期',type:'date',noDue:true,sys:true,
  calc:function(r){return updatedDateOf(r)||createdDateOf(r)}};
function dsFields(ds){
  var sc=SCHEMA[ds];if(!sc)return [];
  var base=sc.fields(),out=[];var hasC=false,hasU=false;
  base.forEach(function(f){
    if(!f)return;
    if(f.key==='createdAt'){
      var nf={};for(var k in f)nf[k]=f[k];
      nf.label='创建日期';nf.sys=true;nf.noDue=true;
      out.push(nf);hasC=true;return;
    }
    if(f.key==='updatedAt'){hasU=true;out.push(f);return}
    out.push(f);
  });
  if(!hasC)out.push(META_CREATED_FIELD);
  if(!hasU)out.push(META_UPDATED_FIELD);
  return out;
}
function ensureRecordMeta(ds,r){
  if(!r||typeof r!=='object')return false;
  var ch=false;
  // 历史/导入/示例记录可能没有 id：没有 id 的按钮会传 undefined，打开与删除都会静默失效。
  if(!r.id){r.id=uid();ch=true}
  if(!createdDateOf(r)){r.createdAt=updatedDateOf(r)||todayStr();ch=true}
  if((ds==='task'||ds==='action')&&!r.startDate){r.startDate=createdDateOf(r);ch=true}
  return ch;
}
function fieldOpts(f){return typeof f.options==='function'?f.options():(f.options||[])}

function mediaPlatName(id){var n='';data.media.platforms.forEach(function(p){if(!isGone(p)&&p.id===id)n=p.name});return n}
function mpOpts(){return liveRows(data.media.platforms).map(function(p){return{value:p.id,label:p.name}})}
// 【一期·1.4】新增数据集的名称解析与下拉选项（供 SCHEMA 外键 select 与 LABELERS 使用）
function levelName(id){var n='';data.level.items.forEach(function(l){if(!isGone(l)&&l.id===id)n=l.name});return n}
function endingName(id){var n='';data.ending.items.forEach(function(e){if(!isGone(e)&&e.id===id)n=e.name});return n}
function habitName(id){var n='';data.habit.defs.forEach(function(h){if(!isGone(h)&&h.id===id)n=h.name});return n}
// 【第十批】作息表名解析（时段的 planId 外键 → 显示名，供表格/反链/表格列共用）
// 【第八批·第五回】打卡记录的可读名（「MM-DD 习惯名」）——番茄钟关联下拉与 labeler 共用。
function habitlogLabel(id){
  var hit=null;data.habit.logs.forEach(function(l){if(!isGone(l)&&l.id===id)hit=l});
  if(!hit)return '';
  return (hit.date||'').slice(5)+' '+(habitName(hit.habitId)||'');
}
function devTaskName(id){var n='';data.dev.tasks.forEach(function(t){if(!isGone(t)&&t.id===id)n=t.title});return n}
function levelOpts(){return liveRows(data.level.items).map(function(l){return{value:l.id,label:l.name||'未命名'}})}
// 【角色属性】属性下拉：带「（未指定）」空选项，可取消已挂属性
function qualityOpts(){var o=[{value:'',label:'（未指定）'}];liveRows(data.quality.items).forEach(function(q){o.push({value:q.id,label:q.name||'未命名'})});return o}
function endingOpts(){return liveRows(data.ending.items).map(function(e){return{value:e.id,label:e.name||'未命名'}})}
function taskOpts(){return liveRows(data.dev.tasks).map(function(t){return{value:t.id,label:t.title||'未命名'}})}
function habitOpts(){return liveRows(data.habit.defs).map(function(h){return{value:h.id,label:h.name||'未命名'}})}
// 【第十批】作息表下拉（时段表单的「所属作息表」）
// 【一期·第四步】主题 / 成就的名称解析与下拉（主题反链与结局双关联要用）
function topicName(id){var n='';data.content.topics.forEach(function(t){if(!isGone(t)&&t.id===id)n=t.name});return n}
function achieveName(id){var n='';data.achieve.items.forEach(function(a){if(!isGone(a)&&a.id===id)n=a.name});return n}
function topicOpts(){return liveRows(data.content.topics).map(function(t){return{value:t.id,label:t.name||'未命名'}})}
function achieveOpts(){return liveRows(data.achieve.items).map(function(a){return{value:a.id,label:a.name||'未命名'}})}
// 【第二批·问答库】收藏 / 问答 的名称解析与下拉（qa 的「关联图书馆」与 note 的「关联问答库」要用）
function collectionName(id){var n='';data.content.collection.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.name});return n}
function qaName(id){var n='';data.content.qa.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.title});return n}
function collectionOpts(){return liveRows(data.content.collection).map(function(x){return{value:x.id,label:x.name||'未命名'}})}
function qaOpts(){return liveRows(data.content.qa).map(function(x){return{value:x.id,label:x.title||'未命名'}})}
// 【v94】记账四张表的名称解析与下拉（billLedgerName/billAcctName/billCatName/…Opts）随模块删除
// 【第三批·复盘】行动 / 日报 / 月报 的名称解析与下拉
function actionName(id){var n='';data.dev.actions.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.name});return n}
function dailyName(id){var n='';data.report.daily.forEach(function(x){if(!isGone(x)&&x.id===id)n='日报 · '+(x.date||'无日期')});return n}
function monthlyName(id){var n='';data.report.monthly.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.title});return n}
function actionOpts(){return liveRows(data.dev.actions).map(function(x){return{value:x.id,label:x.name||'未命名'}})}
// 【第八批·第五回·2026-10-15】打卡选项：最近 40 条打卡记录（日期倒序），label=「MM-DD 习惯名」——
// 供番茄钟「关联打卡」下拉用（habitlog 记录会逐日累积，全量列出没有意义）。
function habitlogOpts(){
  return liveRows(data.habit.logs).slice().sort(function(a,b){
    var x=a.date||'',y=b.date||'';
    return x<y?1:(x>y?-1:0);
  }).slice(0,40).map(function(l){
    return {value:l.id,label:(l.date||'').slice(5)+' '+(habitName(l.habitId)||'未关联')};
  });
}
function dailyOpts(){return liveRows(data.report.daily).map(function(x){return{value:x.id,label:'日报 · '+(x.date||'无日期')}})}
function monthlyOpts(){return liveRows(data.report.monthly).map(function(x){return{value:x.id,label:x.title||'未命名'}})}
function yearlyOpts(){return liveRows(data.report.yearly).map(function(x){return{value:x.id,label:x.title||'未命名'}})}
// 【第三批·番茄钟】某条行动下的专注总分钟数（纯派生，供 ROLLUPS 与行内 chip 共用，口径唯一）
function pomoMinutes(actionId){
  var m=0;
  data.report.pomodoro.forEach(function(p){if(p&&p.actionId===actionId)m+=Number(p.minutes||0)});
  return m;
}
// 【可自增类型 · 通用化 2026-10-12】「类型」选项的**唯一权威源 = data.settings[<存储键>]**。
// KIND_LISTS 注册表把 (ds,key) → settings 存储键 + 首次初始值；运行期一律走 kindOptsOf()。
// 于是表格列、分组下拉、记录弹窗、导出全部自动同步，无需各自维护一份。
// 现覆盖 5 条注册、3 份池：收藏类型 collection|kind（9 项）· **关卡/任务/行动共池**（4 项起步：
//    level|kind + task|kind + action|kind 三条注册指向同一存储键 levelKinds —— 用户 2026-10-13 拍板
//    「共用同一份池、在任一处新增三边同步显示」）· AI 模型 qa|model（6 项，可自主添加）。
// ⚠️ 多个 (ds,key) 共用同一存储键时，kindUsedIn 必须**按整池**统计（见其实现），
//    否则删除某类型只算单数据集用量 → 另两处的引用会漏判成悬空值。
var KIND_LISTS={
  'collection|kind':{s:'collectKinds',init:function(){return COLLECT_KINDS_INIT}},
  'level|kind':{s:'levelKinds',init:function(){return LEVEL_KINDS_INIT}},
  'task|kind':{s:'levelKinds',init:function(){return LEVEL_KINDS_INIT}},
  'action|kind':{s:'levelKinds',init:function(){return LEVEL_KINDS_INIT}}
};
function kindDefOf(ds,key){return KIND_LISTS[String(ds)+'|'+String(key)]||null}
function kindListOf(ds,key){
  var d=kindDefOf(ds,key);if(!d)return [];
  var k=data&&data.settings&&data.settings[d.s];
  if(Object.prototype.toString.call(k)==='[object Array]'&&k.length)return k;
  return d.init();               // 旧数据（无该字段）回落初始值，不空下拉
}
function kindOptsOf(ds,key){return kindListOf(ds,key).slice()}
function modelOpts(){
  var seen={},out=[];
  function push(nm){nm=String(nm==null?'':nm).replace(/^\s+|\s+$/g,'');if(nm&&!seen[nm]){seen[nm]=1;out.push({value:nm,label:nm})}}
  (data.content.models||[]).forEach(function(x){if(!isGone(x))push(x.name)});
  (data.content.qa||[]).forEach(function(x){if(!isGone(x))push(x.model)});
  return out;
}
function addKindTo(ds,key,v){
  var d=kindDefOf(ds,key);if(!d)return null;        // 未注册的 ds|key 一律不处理
  var nm=String(v==null?'':v).replace(/^\s+|\s+$/g,'');
  if(!nm)return null;
  if(!isArr(data.settings[d.s]))data.settings[d.s]=d.init().slice();
  if(data.settings[d.s].indexOf(nm)>=0)return nm;
  data.settings[d.s].push(nm);
  return nm;
}
function removeKindFrom(ds,key,v){
  var d=kindDefOf(ds,key);if(!d)return;
  if(!isArr(data.settings[d.s]))data.settings[d.s]=d.init().slice();
  data.settings[d.s]=data.settings[d.s].filter(function(x){return x!==v});
}
// 【共用池·2026-10-13】引用计数按**整个池**统计：凡注册到同一存储键的 (ds,key) 全部计入。
// 共池下单数据集口径不够用——删除某类型时若只数本表用量，另两个数据集的引用会被漏判成悬空值。
function kindUsedIn(ds,key,v){
  var d0=kindDefOf(ds,key);if(!d0)return 0;
  var n=0;
  Object.keys(KIND_LISTS).forEach(function(kk){
    if(KIND_LISTS[kk].s!==d0.s)return;                  // 只统计同池（同存储键）的注册
    var parts=kk.split('|');
    dsList(parts[0]).forEach(function(r){if(r&&r[parts[1]]===v)n++});
  });
  return n;
}
// —— 收藏类型：保留为薄包装（行为逐字不变），SCHEMA.collection.kind / 设置页 / 删除守卫仍调它 ——
function collectKinds(){return kindListOf('collection','kind')}
function collectKindOpts(){return kindOptsOf('collection','kind')}
function addCollectKind(v){return addKindTo('collection','kind',v)}
function collectKindUsed(kind){return kindUsedIn('collection','kind',kind)}
// 弹窗「类型速加」输入框回车：写入 settings → 选中新类型 → 清空输入框 → 重绘（下拉即含新项）
// ds 优先取输入框自带的 data-kindds，缺失时回落当前编辑记录所属 ds。
function addKindFromInput(el){
  var key=el.getAttribute('data-kindnew');
  var ds=el.getAttribute('data-kindds')||(ui.sel&&ui.sel.ds);
  if(ds&&!fieldWritable(ds,key))return;   // 【S2.5】手机端写权限
  var nm=(ds&&kindDefOf(ds,key))?addKindTo(ds,key,el.value):null;
  el.value='';
  if(!nm)return;
  if(ui.sel&&key){
    var rec=findById(dsList(ui.sel.ds),ui.sel.id);
    if(rec){rec[key]=nm;touch(rec)}       // 直接选中新类型，省一次再点下拉
  }
  scheduleSave();refreshAll();
  toast('已新增类型「'+nm+'」');
}
// 【S1.5】来源下拉：收藏 / 笔记 两类（跨数据集，用类型前缀区分同名）
// value 编码为 "类型:id"（如 collection:abc），linkMatch 侧用 sourceIdsMatch 解析，避免与普通外键混淆
function sourceOpts(){
  var o=[],push=function(ds,list,label){
    list.forEach(function(r){
      if(isGone(r))return;
      o.push({value:ds+':'+r.id,label:label+' · '+recTitle(ds,r)});
    });
  };
  push('collection',data.content.collection,'收藏');
  push('note',data.content.notes,'笔记');
  return o;
}
// 【S1.5】sourceIds 的匹配：元素形如 "book:xxx"，取冒号后的 id 比较
function sourceIdsMatch(rec,via,parentId){
  if(!rec)return false;
  var arr=rec[via];
  if(arr==null||arr==='')return false;
  // 【2026-10-16】兼容两种形状：数组（note 侧 tag 多选 / 历史数据）与单值字符串（collection 侧已改 select 单选）
  var list=Object.prototype.toString.call(arr)==='[object Array]'?arr:[arr];
  return list.some(function(v){
    if(v==null)return false;
    var s=String(v),i=s.lastIndexOf(':');
    var id=i>=0?s.slice(i+1):s;
    return id===parentId;
  });
}
// 来源 id → 所属数据集与记录（用于名称解析与反链渲染）
function sourceRef(v){
  if(v==null)return null;
  var s=String(v),i=s.lastIndexOf(':');
  var ds=(i>=0)?s.slice(0,i):'';
  var id=(i>=0)?s.slice(i+1):s;
  return {ds:ds,id:id};
}
function sourceName(v){
  var ref=sourceRef(v);if(!ref)return '';
  var list=ref.ds?dsList(ref.ds):[];
  var rec=findById(list,ref.id);
  return rec?recTitle(ref.ds,rec):'';
}
// 【v99】来源库（出版社/期刊/公众号）：collection.pubIds 指向这里
function pubOpts(){
  return data.content.sources.filter(function(s){return !isGone(s)}).map(function(s){
    return {value:s.id,label:(s.kind?('['+s.kind+'] '):'')+recTitle('source',s)};
  });
}
function pubName(id){var n='';data.content.sources.forEach(function(s){if(!isGone(s)&&s.id===id)n=recTitle('source',s)});return n}
// 【S1.8】选题 / 排期 下拉
function ideaName(id){var n='';data.media.ideas.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.title});return n}
function mplanName(id){var n='';data.media.schedule.forEach(function(x){if(!isGone(x)&&x.id===id)n=x.title});return n}
function ideaOpts(){return liveRows(data.media.ideas).map(function(x){return{value:x.id,label:x.title||'未命名'}})}
function mplanOpts(){return liveRows(data.media.schedule).map(function(x){return{value:x.id,label:x.title||'未命名'}})}
function optLabel(opts){return function(v){
  var lab='';
  opts.forEach(function(o){var val=(typeof o==='object')?o.value:o;if(String(val)===String(v))lab=(typeof o==='object')?o.label:o});
  return lab||(v==null?'':String(v));
}}
function boolLabel(v){return v?'是':'否'}

var LABELERS={
 idea:{platformId:mediaPlatName},mplan:{platformId:mediaPlatName,ideaId:ideaName},mstat:{platformId:mediaPlatName,mplanId:mplanName},
 level:{status:optLabel(LEVEL_STATUS),endingId:endingName,qualityId:qualityName},
 // 【第四批·素质口径】三个新 qualityId 字段都是单值 select，走 labelOf → 不挂就显示原始 id
 // 【共用池·2026-10-13】task.kind 与 action 同款：值与显示名一致 → 直传（同 collection.kind 口径）
 task:{levelId:levelName,qualityId:qualityName,kind:function(v){return v==null?'':String(v)}},
 // 【行动状态合并·2026-10-13】done 标签器删除（字段已删）；status 五态与 kind 均为「值与显示名一致」，
// 直接原样直传（同 collection.kind 的口径），孤儿旧值也不会显示成空白。
action:{taskId:devTaskName,status:function(v){return v==null?'':String(v)},kind:function(v){return v==null?'':String(v)},qualityId:qualityName,
  // 【第九批·第一回】dailyIds 改 select 后，表格/只读等 labelOf 路径需要名称解析（原 tags 时代走 fkName 专门分支）
  dailyIds:dailyName},
 habit:{freq:optLabel(HABIT_FREQ),levelId:levelName},
 habitlog:{habitId:habitName},
 // 【第十批·2026-10-19】作息：dayType 是静态枚举（值与显示名一致，仍走 optLabel 兜底）；
 //   时段的两个外键都要解析成名字（表格 / 只读 / 反链共用这条）。
 achieve:{rarity:optLabel(ACHIEVE_RARITY),condType:optLabel(ACHIEVE_CONDS),unlocked:boolLabel},
 ending:{status:optLabel(ENDING_STATUS)},
// kind 的选项是用户自扩展的动态数组，labeler 不能像静态枚举那样预编译 ——
// 直接原样返回字符串值（选项值与显示名本就相同），并挡掉 null/undefined。
 collection:{kind:function(v){return v==null?'':String(v)},status:optLabel(COLLECT_STATUS),qualityId:qualityName,
  // 【2026-10-16】四字段改 select 后，表格/只读等 labelOf 路径需要名称解析（原 tags 时代走 fkName 的芯片路径）
  topicIds:topicName,pubIds:pubName,taskIds:devTaskName,ideaIds:ideaName},
  // 【2026-10-28】qa 四字段改 select + 新增关联任务、网页链接：单值 select 走 labelOf，
  //   不挂这条就会在表格/只读/反链里显示原始 id（同 collection 四字段改 select 时的处理，见上一条）。
  //   link 是 url 类型，不走 labelOf（由 linkHTML 渲染），故不登记。
  qa:{topicIds:topicName,ideaIds:ideaName,collectionIds:collectionName,levelIds:levelName,taskId:devTaskName},
 // 【v99】笔记的三个关联改单选 + 新增关联图书馆：select 只有登记 Labellers 才显示名字
 note:{topicIds:topicName,ideaIds:ideaName,qaIds:qaName,collectionId:collectionName},
 topic:{},
 // 【第三批】番茄钟的 actionId 是单值 select，走 labelOf → 不加这条就会显示原始 id
 // 【第八批·第五回】habitlogId 同理（显示「MM-DD 习惯名」）
 pomodoro:{actionId:actionName,habitlogId:habitlogLabel},
 // 【v94】记账四个数据集的 LABELERS 登记（ledger/account/billcat/entry）随模块删除
};
function labelOf(ds,key,val){var m=LABELERS[ds],f=m&&m[key];if(f)return f(val)||'';return (val==null?'':String(val))}
