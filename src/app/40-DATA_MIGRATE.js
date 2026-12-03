// ============================================================================
// 【v106】数据结构迁移 v1 → v2
//
// 为什么需要：normalize 是**白名单重建**——未声明的键静默丢弃、旧形态的值不会自己变形。
//   以前每次改结构只能「清空示例数据重来」；有了这一层，旧数据在进入 normalize **之前**
//   先按 version 逐级升级，升级失败则原样返回、不写版本、不落盘。
//
// 三条纪律：
//   ① 只做「改名 / 搬位置 / 补默认值」，不在这里删数据 —— 删除仍交给 normalize；
//      报告里会列出"改了几条 / 几条解析不了"，原文另有迁移快照。
//   ② 每条迁移必须幂等：目标字段已存在就跳过（云同步合并 / 多次加载会重复跑）。
//   ③ 迁移前原文留档（LS_MIGRATE_KEY），留档失败也继续迁移，但报告里写明失败原因。
// ============================================================================

var DATA_VERSION=7;
var LS_MIGRATE_KEY='wb.data.pre-migrate';
var LS_MIGRATE_LIMIT=2*1024*1024;   // 超过 2 MB 不留档（localStorage 配额优先），报告里注明

// 收藏项「进度」自由文本 → 总项/完成项（v99 的拆分）。
//   v99 之前 collection.progress 是手填字符串（"第 8 集 / 共 12 集"），v99 改成 total/done 两个数字。
//   能解析的搬过去；解析不了的只计数，不猜、不丢（原文在迁移快照里）。
function migrateParseProgress(txt){
  var s=String(txt==null?'':txt).trim().replace(/\s+/g,' ');
  if(!s)return null;
  var m;
  // "第 8 集 / 共 12 集"、"第 8 集/共 12 集"
  if((m=/^第\s*(\d+)\s*[集话期章节]?\s*[\/／、,，]\s*(?:共\s*)?(\d+)\s*[集话期章节]?$/.exec(s))){
    return {done:Number(m[1]),total:Number(m[2])};
  }
  // "8 / 12"、"8/12"
  if((m=/^(\d+)\s*[\/／]\s*(\d+)$/.exec(s))){
    return {done:Number(m[1]),total:Number(m[2])};
  }
  // "共 12 集"
  if((m=/^共\s*(\d+)\s*[集话期章节]?$/.exec(s))){
    return {done:0,total:Number(m[1])};
  }
  return null;
}

var MIGRATIONS={
  2:function(d,rep){
    // 数据路径是 content.collection **数组本身**（SCHEMA 的 list 直接返回 data.content.collection），
    //   不是 {items:[…]}；早期样例数据/导出里可能还带着 items 壳，这里两种都认。
    var colRaw=d.content&&d.content.collection;
    var items=Array.isArray(colRaw)?colRaw:((colRaw&&Array.isArray(colRaw.items))?colRaw.items:[]);
    var changed=0,unparsed=0,hadOld=0;
    items.forEach(function(it){
      if(!it||typeof it!=='object')return;
      // 幂等：已经迁过（total/done 任一有值），或者本来就是新数据
      var hasNew=(it.total!=null&&it.total!=='')||(it.done!=null&&it.done!=='');
      if(hasNew)return;
      var txt=String(it.progress==null?'':it.progress);
      if(!txt.trim())return;
      hadOld++;
      var v=migrateParseProgress(txt);
      if(!v){unparsed++;return}
      it.total=v.total;
      it.done=Math.max(0,Math.min(v.total,v.done));
      changed++;
    });
    rep.push({step:2,label:'收藏进度：自由文本 → 总项/完成项',hadOld:hadOld,changed:changed,unparsed:unparsed});
  },
  // 【v108】作息遗留的记录级字段：normalize 只重建容器、不剥未知记录键，
  //   所以字段删除必须走这里，否则旧数据里的键会一直留在 JSON 里。
  3:function(d,rep){
    var defs=(d.habit&&d.habit.defs)||[],logs=(d.habit&&d.habit.logs)||[];
    var hadOld=0;
    defs.forEach(function(r){
      if(!r||typeof r!=='object')return;
      ['isMain','pool'].forEach(function(k){if(Object.prototype.hasOwnProperty.call(r,k)){delete r[k];hadOld++}});
    });
    logs.forEach(function(r){
      if(!r||typeof r!=='object')return;
      ['grade','offAt'].forEach(function(k){if(Object.prototype.hasOwnProperty.call(r,k)){delete r[k];hadOld++}});
    });
    rep.push({step:3,label:'作息遗留字段：档位/实际关机/主指标/券池',hadOld:hadOld,changed:hadOld,unparsed:0});
  },
  // 【v116】习惯删图标/补状态；结局月报→年报；放弃/搁置时间回填。
  4:function(d,rep){
    var changed=0;
    var defs=(d.habit&&d.habit.defs)||[];
    defs.forEach(function(h){
      if(!h||typeof h!=='object')return;
      if(Object.prototype.hasOwnProperty.call(h,'icon')){delete h.icon;changed++}
      if(h.status!=='进行中'&&h.status!=='已完成'){h.status='进行中';changed++}
    });
    var monthly=(d.report&&d.report.monthly)||[],yearly=(d.report&&d.report.yearly)||[];
    var mmap={};monthly.forEach(function(m){if(m&&m.id)mmap[m.id]=String(m.month||'').slice(0,4)});
    (d.ending&&d.ending.items||[]).forEach(function(e){
      if(!e||typeof e!=='object')return;
      if(Object.prototype.hasOwnProperty.call(e,'monthlyIds')){
        var old=Array.isArray(e.monthlyIds)?e.monthlyIds:(e.monthlyIds?[e.monthlyIds]:[]);
        var ys=[];
        old.forEach(function(mid){var y=mmap[mid];if(y&&ys.indexOf(y)<0)ys.push(y)});
        var yids=[];
        ys.forEach(function(y){
          var hit=null;yearly.forEach(function(x){if(!hit&&x&&String(x.year)===y)hit=x});
          if(!hit){hit={id:uid(),title:y+' 年度复盘',year:y,summary:''};yearly.push(hit)}
          yids.push(hit.id);
        });
        delete e.monthlyIds;
        e.yearlyIds=yids;changed++;
      }
      if(e.status==='已搁置'&&!e.shelvedAt){e.shelvedAt=e.updatedAt?ymd(new Date(e.updatedAt)):todayStr();changed++}
      if(e.status!=='已搁置'&&e.shelvedAt){e.shelvedAt='';changed++}
    });
    (d.dev&&d.dev.actions||[]).forEach(function(a){
      if(!a||typeof a!=='object')return;
      if(a.status==='放弃'&&!a.abandonedAt){a.abandonedAt=a.updatedAt?ymd(new Date(a.updatedAt)):todayStr();changed++}
      if(a.status!=='放弃'&&a.abandonedAt){a.abandonedAt='';changed++}
    });
    rep.push({step:4,label:'v116：习惯状态/图标、结局年报、放弃与搁置时间',hadOld:changed,changed:changed,unparsed:0});
  },
  // 【v120】所有记录补 createdAt；任务/行动补开始日期（缺失时=创建日期）。
  5:function(d,rep){
    var changed=0;
    Object.keys(STRUCT.groups).forEach(function(g){
      STRUCT.groups[g].forEach(function(k){
        var arr=(d[g]&&d[g][k])||[];
        arr.forEach(function(r){if(ensureRecordMeta(k,r))changed++});
      });
    });
    rep.push({step:5,label:'v120：创建/更新日期元数据、任务/行动开始日期',hadOld:changed,changed:changed,unparsed:0});
  },
  // 【v123】角色属性：删除示例属性（力量/头脑/魅力）并清理悬挂关联；旧类别映射到新三类。
  6:function(d,rep){
    var changed=0,removed={};
    var qs=(d.quality&&d.quality.items)||[];
    var keep=[];
    qs.forEach(function(q){
      if(!q||typeof q!=='object')return;
      if(q.sample&&['力量','头脑','魅力'].indexOf(q.name)>=0){removed[q.id]=1;changed++;return}
      if(q.kind){var map={体能:'力量',心智:'头脑',社交:'魅力',意志:'力量'};if(map[q.kind]){q.kind=map[q.kind];changed++}}
      keep.push(q);
    });
    d.quality=d.quality||{};d.quality.items=keep;
    function clearRefs(ds,key){
      (ds||[]).forEach(function(r){if(r&&removed[r[key]]){r[key]='';changed++}});
    }
    clearRefs(d.level&&d.level.items,'qualityId');
    clearRefs(d.dev&&d.dev.tasks,'qualityId');
    clearRefs(d.dev&&d.dev.actions,'qualityId');
    clearRefs(d.content&&d.content.collection,'qualityId');
    (d.ending&&d.ending.items||[]).forEach(function(e){
      if(!e||!e.qualityReqs)return;
      var reqs=Array.isArray(e.qualityReqs)?e.qualityReqs:[];
      var nq=reqs.filter(function(x){return !(x&&removed[x.qualityId])});
      if(nq.length!==reqs.length){e.qualityReqs=nq;changed++}
    });
    rep.push({step:6,label:'v123：删除示例角色属性并清理关联',hadOld:changed,changed:changed,unparsed:0});
  },
  // 【v124】收藏去收藏日、主题去颜色、选题灵感来源改图书馆、AI模型建数据集。
  7:function(d,rep){
    var changed=0;
    (d.content&&d.content.collection||[]).forEach(function(c){if(c&&Object.prototype.hasOwnProperty.call(c,'acquiredAt')){delete c.acquiredAt;changed++}});
    (d.content&&d.content.topics||[]).forEach(function(t){if(t&&Object.prototype.hasOwnProperty.call(t,'color')){delete t.color;changed++}});
    (d.media&&d.media.ideas||[]).forEach(function(it){
      if(!it||!it.sourceIds)return;
      var old=Array.isArray(it.sourceIds)?it.sourceIds:(it.sourceIds?[it.sourceIds]:[]);
      var keep=[];
      old.forEach(function(v){var s=String(v==null?'':v),i=s.lastIndexOf(':'),ds=i>=0?s.slice(0,i):'',id=i>=0?s.slice(i+1):s;
        if((!ds||ds==='collection')&&findById((d.content&&d.content.collection)||[],id))keep.push(id);
      });
      if(JSON.stringify(keep)!==JSON.stringify(old)){it.sourceIds=keep;changed++}
    });
    var models=(d.content&&d.content.models)||[];
    var existing={};models.forEach(function(m){if(m&&m.name)existing[m.name]=1});
    var seeds=((d.settings&&d.settings.qaModels)||[]).slice();
    (d.content&&d.content.qa||[]).forEach(function(q){if(q&&q.model)seeds.push(q.model)});
    seeds.forEach(function(nm){nm=String(nm==null?'':nm).replace(/^\s+|\s+$/g,'');if(nm&&!existing[nm]){existing[nm]=1;models.push({id:uid(),name:nm,vendor:'',url:'',note:''});changed++}});
    d.content=d.content||{};d.content.models=models;
    if(d.settings&&Object.prototype.hasOwnProperty.call(d.settings,'qaModels')){delete d.settings.qaModels;changed++}
    rep.push({step:7,label:'v124：删除收藏日/主题颜色，迁移灵感来源与AI模型',hadOld:changed,changed:changed,unparsed:0});
  }
};

// 迁移前留档：单槽覆盖（同一次会话里多次迁移，保留最近一次迁移前的原文）。
function migrateStash(doc,from,to){
  var raw;
  try{raw=JSON.stringify(doc)}catch(e){pushErr('migrate.stash',e);return {ok:false,err:'序列化失败'}}
  if(raw.length>LS_MIGRATE_LIMIT){
    return {ok:false,err:'原文 '+Math.round(raw.length/1024)+' KB，超过留档上限 '+Math.round(LS_MIGRATE_LIMIT/1024)+' KB'};
  }
  try{
    var payload={ts:Date.now(),from:from,to:to,bytes:raw.length,doc:doc};
    if(!lsSet(LS_MIGRATE_KEY,JSON.stringify(payload)))return {ok:false,err:'本地存储写入失败'};
    return {ok:true,bytes:raw.length};
  }catch(e){pushErr('migrate.stash',e);return {ok:false,err:'留档异常'}}
}

// 唯一入口：normalize 的第一行调用。返回同一个对象（迁移就地把旧形态变形）。
//   · 非对象 / 版本缺失按 v1 处理；
//   · 版本 >= DATA_VERSION 原样返回（**不降级**：新版本 App 的数据在旧版里只读，不被改写）；
//   · 任何一步抛错：原样返回（不写版本、不落盘），由 normalize 的白名单兜底。
function migrateDoc(o){
  if(!o||typeof o!=='object')return o;
  var from=Number(o.version);
  if(!isFinite(from)||from<1)from=1;
  if(from>=DATA_VERSION)return o;
  var before=null;
  try{before=JSON.parse(JSON.stringify(o))}catch(e){before=null}
  var rep=[];
  for(var v=from+1;v<=DATA_VERSION;v++){
    var fn=MIGRATIONS[v];
    if(!fn)continue;
    try{fn(o,rep)}catch(e){pushErr('migrate.step'+v,e);return o}
  }
  o.version=DATA_VERSION;
  var stash=before?migrateStash(before,from,DATA_VERSION):{ok:false,err:'没有原文副本'};
  store.migrated={from:from,to:DATA_VERSION,ts:Date.now(),steps:rep,
    stash:!!stash.ok,stashBytes:stash.bytes||0,stashErr:stash.ok?'':(stash.err||'')};
  note('data.migrate');
  return o;
}
