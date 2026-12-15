function normalize(o){
  // 【v106】先按 version 升级旧形态，再进白名单重建：normalize 是本地库 / 导入 / 云同步 / 快照恢复的
  //   唯一收口，迁移挂在这里才能保证每个入口都经过它（挂 boot 会漏掉导入与云端拉取）。
  o=migrateDoc(o);
  var b=emptyData();
  if(!o||typeof o!=='object')return b;
  var d={version:(o.version!=null?o.version:b.version)};
  // 【2026-10-13】settings 改为**白名单式**：只保留 emptyData 声明的键——删字段=真删，
  // 旧数据里的残留键（dietTarget / actionKinds 等）加载即丢弃、保存不回写。
  d.settings={};
  Object.keys(b.settings).forEach(function(k){
    d.settings[k]=(o.settings&&o.settings[k]!=null)?o.settings[k]:b.settings[k];
  });
  // 【v81·改名】老库的默认名迁移：只认**完全等于**旧默认值的，自定义名一律不碰。
  //   放 normalize 而不是 boot：它是所有入口的唯一收口（本地库 / 导入 / 云同步拉取 / 文件恢复），
  //   只挂 boot 的话云端拉回旧名会当场复活旧品牌。幂等，故不需要迁移标记键。
  //   已知取舍：用户手输恰好等于旧默认值时会被再改一次。
  if(d.settings.name===APP_NAME_LEGACY)d.settings.name=APP_NAME;
  // 顶层数组：由 STRUCT.lists 派生
  STRUCT.lists.forEach(function(k){d[k]=normList(o[k])});
  // 分组白名单：仅保留 STRUCT.groups 声明的组与二级键；
  // 未声明的顶层组（如旧数据里的 consult/review/diet）与未知二级键一律丢弃
  Object.keys(STRUCT.groups).forEach(function(g){
    var src=o[g]||{};d[g]={};
    STRUCT.groups[g].forEach(function(kk){
      d[g][kk]=normList(src[kk]);
      // 【P2-B·单测抓到的真 bug】这里原来直接传 kk（'tasks' / 'entries'），而 SCHEMA 的键是**单数**
      //   （'task' / 'entry'）→ dsFields() 恒返回 [] → 下面两个规整函数**从来没生效过**（静默 no-op）。
      //   与下一段注释描述的是同一个坑，只是当时只修了优先级那一条。
      var ds=dsOfPath(g+'/'+kk);
      normSelectFields(ds,d[g][kk]);   // 【2026-10-16】单值字段的历史数组值规整（多选→单选的结构适配）
      // 【v73·记账】money 字段只做「必须是整数字面量」的整形，**绝不**做「浮点元 → 分」的猜测式迁移
      normMoneyFields(ds,d[g][kk]);
      // 【v71】优先级历史值 P0/P1/P2 → 四象限（幂等：映射后的值不再命中 PRIO_OLD）
      normPrioFields(g+'/'+kk,d[g][kk]);
      // 【v120】元数据兜底：迁移按容器键可能拿不到单数 ds，这里用 dsOfPath 再跑一遍
      d[g][kk].forEach(function(r){ensureRecordMeta(ds,r)});
    });
  });
  return d;
}
// STRUCT 路径 → SCHEMA 的 ds（'dev/tasks' → 'task'）。
//   唯一权威是 SYNC_DSMAP（65 片）；PRIO_PATH 是它的小弟（只覆盖带 priority 的四张表）。
//   normalize 只在 boot / 导入 / 云拉取 / 文件恢复时被调用，那时两张表都已就绪。
function dsOfPath(p){
  if(typeof SYNC_DSMAP!=='undefined'&&SYNC_DSMAP[p])return SYNC_DSMAP[p];
  if(typeof PRIO_PATH!=='undefined'&&PRIO_PATH[p])return PRIO_PATH[p];
  return p;
}
// 【v71·四象限迁移】历史 P0/P1/P2 → 新四象限词表。
//   · 只扫 PRIO_DS 里的四个数据集（登记在顶部常量区，与 SCHEMA 的四份 priority 字段一一对应）
//   · **幂等**：映射后的值不再出现在 PRIO_OLD 的键里，重复加载 / 反复 normalize 结果恒定
//   · 不在 PRIO_OLD 里的值（用户手填的自由文本）原样保留 —— 宁可显示成旧词，也不静默丢数据
function normPrioFields(path,list){
  // 入参是 STRUCT 路径（'dev/tasks' 等）；PRIO_PATH 反查出 ds 名后再查 PRIO_DS。
  //   顶层数组（STRUCT.lists）目前为空，若将来引入，可在此直接用 ds 名作 path。
  var ds=PRIO_PATH[path]||path;
  if(!PRIO_DS[ds])return;                     // 该数据集没有 priority 字段 → 直接跳过
  list.forEach(function(r){
    if(!r||typeof r!=='object')return;
    var v=r.priority;
    if(v==null||v==='')return;
    var nv=PRIO_OLD[String(v)];
    if(nv)r.priority=nv;
  });
}
// 【2026-10-16】类型规整：SCHEMA 声明为 select 的字段，若数据是数组（只可能来自「多选 tags → 单选 select」
//   的结构调整，如图书馆的 主题标签/来源/关联任务/关联内容选题），取首元素落为单值。
//   ⚠️ 这是**结构适配**而非"内容迁移"：不这么做，单值控件在各渲染路径上会拿到数组（显示不一致、编辑即截断）。
//   放在 normalize 里收口 = 加载即规整，所有消费方（面板/表格/只读/反链）自动一致，无需散点兼容。
//   ⚠️ 反向不做（tags 字段的字符串值不强制转数组——linkMatch/渲染两端本就兼容单值）。
function normSelectFields(ds,list){
  var sel={};
  dsFields(ds).forEach(function(f){if(f.type==='select')sel[f.key]=true});
  if(!Object.keys(sel).length)return;
  list.forEach(function(r){
    if(!r||typeof r!=='object')return;
    Object.keys(sel).forEach(function(k){
      if(Object.prototype.toString.call(r[k])==='[object Array]')r[k]=r[k].length?r[k][0]:'';
    });
  });
}
// 【v73·记账】money 字段的加载期整形。
//   ⚠️ 刻意**只取整、不乘 100**：记账是本轮新增数据集，不存在"历史数据是元"这件事；
//     一旦在这里写 Math.round(v*100)，已按分存好的 1768 会被放大成 176800 —— 静默差 100 倍，
//     而且只有用户核对银行卡时才会发现。空值保持空（不补 0：'' 与 0 是两回事）。
function normMoneyFields(ds,list){
  var ok={};
  dsFields(ds).forEach(function(f){if(f.type==='money')ok[f.key]=true});
  if(!Object.keys(ok).length)return;
  list.forEach(function(r){
    if(!r||typeof r!=='object')return;
    Object.keys(ok).forEach(function(k){
      var v=r[k];
      if(v===''||v==null)return;                    // 空保持空（不补 0）
      var n=Number(v);
      if(!isFinite(n)){r[k]='';return}              // 脏值清零而不是存 NaN
      r[k]=Math.round(n);                           // 只取整，不乘 100
    });
  });
}
// 【S1.2】数组规范化 + 补齐记录级元数据。
// ⚠️ normalize 是白名单：未声明的键会被丢弃 → updatedAt/deletedAt 必须在这里显式补齐，
//    否则旧数据迁移后没有时间戳，同步的"哪一端更新"无从判断（阶段 2 的 B 型冲突判定依赖它）。
// deletedAt 默认 ''（存活），isGone() 才是"已删除"的唯一判定口径。
function normList(arr){
  var out=Array.isArray(arr)?arr:[];
  out.forEach(function(r){
    if(!r||typeof r!=='object')return;
    if(r.updatedAt==null)r.updatedAt=nowMs();
    if(r.deletedAt==null)r.deletedAt='';
  });
  return out;
}

function idbOpen(){return new Promise(function(res,rej){var r=indexedDB.open('wb_xiren_fs',1);r.onupgradeneeded=function(){r.result.createObjectStore('kv')};r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}})}
function idbSet(k,v){return idbOpen().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=function(){res()};tx.onerror=function(){rej(tx.error)}})})}
function idbGet(k){return idbOpen().then(function(db){return new Promise(function(res,rej){var tx=db.transaction('kv','readonly');var q=tx.objectStore('kv').get(k);q.onsuccess=function(){res(q.result)};q.onerror=function(){rej(q.error)}})})}

// ===== 【P0-A · 双槽存储】写新槽 → 回读校验 → 翻指针 =====
// 为什么：整份 JSON 写单个键没有原子性。写一半（配额满 / 断电 / 进程被杀）就得到一个半截字符串，
//   下次启动 JSON.parse 失败 → 旧代码 loadLocal 返回 null → boot 的「空就 seed」兜底用示例数据顶替 →
//   500ms 后 scheduleSave 把示例数据写回同一个键，真实数据从此只剩一份坏副本。
// 做法：A / B 两槽交替写；指针只在「新槽回读长度一致且能 JSON.parse」之后才翻。
//   读失败时回落另一槽；两槽都坏 → 交给恢复态（startRecovery），既不 seed 也不写盘。
// 兼容：老键 wb_xiren_data_v1 降级为「迁移源 + 只读回落」，不再作为写入目标（老键不删）。
var LS_SLOT_A='wb_xiren_data_A',LS_SLOT_B='wb_xiren_data_B',LS_SLOT_PTR='wb_xiren_ptr_v1';
var SLOT_MAX_BYTES=4*1024*1024;          // 单槽预检上限（双槽 × 4MB 仍在常见 10MB 配额内）
var CORRUPT_PREFIX='wb_xiren_corrupt_';  // 损坏原文隔离键前缀
var CORRUPT_MAX=3;                       // 最多留 3 份，最旧的先删（原文只在本机，绝不外传）

var _lsErr=null;
function lsGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function lsSet(k,v){try{localStorage.setItem(k,v);return true}catch(e){_lsErr=e;return false}}
function lsDel(k){try{localStorage.removeItem(k)}catch(e){note('ls.del')}}
function lsErrName(){return (_lsErr&&(_lsErr.name||String(_lsErr.code)))||'write-failed'}
function slotKey(s){return s==='B'?LS_SLOT_B:LS_SLOT_A}
function slotOther(s){return s==='B'?'A':'B'}
function slotCur(){var p=lsGet(LS_SLOT_PTR);return (p==='A'||p==='B')?p:''}
// 写一槽并（默认）翻指针。target 显式给出时写它，否则写「非当前槽」。
// 返回 {ok,slot,err}：err 为 'overflow' / 'write' / 'readback' / 'ptr'，成功时为空串。
function slotWrite(json,target){
  var to=target||slotOther(slotCur()||'A');
  if(!json)return {ok:false,slot:to,err:'empty'};
  if(json.length>SLOT_MAX_BYTES)return {ok:false,slot:to,err:'overflow'};
  if(!lsSet(slotKey(to),json))return {ok:false,slot:to,err:'write',detail:lsErrName()};
  var back=lsGet(slotKey(to));
  if(back==null)return {ok:false,slot:to,err:'readback',detail:'missing'};
  if(back.length!==json.length)return {ok:false,slot:to,err:'readback',detail:'length'};
  try{JSON.parse(back)}catch(e){return {ok:false,slot:to,err:'readback',detail:'parse'}}
  if(!lsSet(LS_SLOT_PTR,to))return {ok:false,slot:to,err:'ptr',detail:lsErrName()};
  return {ok:true,slot:to,err:''};
}
// 读：指针槽优先，失败回落另一槽。返回 {ok,slot,raw,data,errs}
function slotRead(){
  var cur=slotCur(),order=cur?[cur,slotOther(cur)]:['A','B'],errs=[];
  for(var i=0;i<order.length;i++){
    var raw=lsGet(slotKey(order[i]));
    if(raw==null){errs.push({slot:order[i],why:'missing'});continue}
    try{return {ok:true,slot:order[i],raw:raw,data:JSON.parse(raw),errs:errs}}
    catch(e){errs.push({slot:order[i],why:'parse',msg:String(e&&e.message||e)})}
  }
  return {ok:false,slot:'',raw:null,data:null,errs:errs};
}
// 迁移：无指针且有老键 → 老键内容搬进 A 槽并翻指针。**先校验再搬**：坏的老键绝不被复制进槽。
function slotMigrate(){
  if(slotCur())return {migrated:false,reason:'has-ptr'};
  var raw=lsGet(LS_KEY);
  if(!raw)return {migrated:false,reason:'no-legacy'};
  try{JSON.parse(raw)}catch(e){return {migrated:false,reason:'legacy-corrupt'}}
  var r=slotWrite(raw,'A');
  return {migrated:!!r.ok,reason:r.ok?'ok':r.err};
}
// 损坏原文隔离：另存为 corrupt_<ts>-<tag>，最多 3 份；**绝不覆盖、绝不删除原文**
var _corruptRaw='',_corruptKey='';
function quarantineRaw(raw,tag){
  if(!raw)return '';
  if(raw===_corruptRaw&&_corruptKey)return _corruptKey;   // 同一份原文只存一次（幂等）
  var key=CORRUPT_PREFIX+Date.now()+'-'+(tag||'load');
  if(!lsSet(key,raw))return '';
  _corruptRaw=raw;_corruptKey=key;
  var keys=corruptKeys();
  while(keys.length>CORRUPT_MAX)lsDel(keys.shift());
  return key;
}
function corruptKeys(){
  var out=[];
  try{
    for(var i=0;i<localStorage.length;i++){
      var k=localStorage.key(i);
      if(k&&k.indexOf(CORRUPT_PREFIX)===0)out.push(k);
    }
  }catch(e){note('corrupt.scan')}
  out.sort();      // 前缀后是 13 位毫秒时间戳，同长度下字典序即时间序
  return out;
}

// ===== 【P0-C · 错误可见】环形日志 =====
// 为什么：全站原有 38 处 catch 空吞，共同后果是「界面正常、数据没写成」，用户与开发者都拿不到线索。
// 这里给一条最小通路：失败留痕（环形 50 条）+ 设置页「诊断」可查 + 可清空。
// ⚠️ 纪律：**新增 catch 一律用 safe(ctx,fn,fallback)**，不再写空 catch（详见 docs/开发方案 §11）。
var ERR_KEY='wb_xiren_err_v1',ERR_MAX=50;
function errList(){
  var raw=lsGet(ERR_KEY);
  if(!raw)return [];
  try{var a=JSON.parse(raw);return Object.prototype.toString.call(a)==='[object Array]'?a:[]}catch(e){return []}
}
function pushErr(ctx,err,extra){
  var rec={t:Date.now(),ctx:String(ctx||''),
    msg:String((err&&(err.message||err.name))||err||'').slice(0,300),
    ver:(typeof APP_VERSION==='undefined'?'':APP_VERSION)};
  if(extra)rec.x=String(extra).slice(0,200);
  var a=errList();a.push(rec);
  while(a.length>ERR_MAX)a.shift();
  lsSet(ERR_KEY,JSON.stringify(a));   // 日志写不进去也不能拖垮主流程
  return rec;
}
// 唯一兜底出口：失败留痕 + 返回 fallback。数据路径上的 catch 必须走这里。
function safe(ctx,fn,fallback){
  try{return fn()}catch(e){pushErr(ctx,e);return fallback}
}
function errClear(){lsDel(ERR_KEY)}
// 【P0-C·收口】note(ctx)：记录一次「预期内失败」的聚合计数（能力探测 / 非关键 UI）。
//   与 safe() 的分工必须清楚：safe = **意外**失败（留全文进错误环）；note = **预期**失败（只 +1）。
//   为什么要分开：浏览器不支持剪贴板、焦点打不上、dropEffect 设不上，都是正常分支；
//   若一律进错误环，一次会话就能把 50 条挤满噪音，真正的故障反而被冲掉。
//   有了 note，「空 catch」在源码里就没有存在理由了 —— 由 _qa/p0_silentcatch.js 守着。
var NOTE_KEY='wb_xiren_note_v1',NOTE_MAX=20;
function noteList(){
  var raw=lsGet(NOTE_KEY);
  if(!raw)return {};
  try{var o=JSON.parse(raw);return (o&&typeof o==='object')?o:{}}catch(e){return {}}
}
function note(ctx){
  var o=noteList(),k=String(ctx||'other');
  o[k]=(Number(o[k])||0)+1;
  var keys=Object.keys(o);
  if(keys.length>NOTE_MAX)keys.slice(0,keys.length-NOTE_MAX).forEach(function(x){delete o[x]});
  lsSet(NOTE_KEY,JSON.stringify(o));
}
function noteClear(){lsDel(NOTE_KEY)}

// ===== 【P0-B · 快照环】破坏性操作前留一份可回滚的整库副本 =====
// 边界（破坏性 = 导入 / 清空 / 批量清墓碑）：每次操作前一份，最多 3 份、总量 2MB（超了从最旧删）。
//   为什么要有：导入是唯一"一条命令换掉整个库"的操作，没有快照就只能靠用户自己导出过。
//   为什么只 3 份：快照和双槽共用同一份 localStorage 配额（5~10MB），不能把它们吃光。
var SNAP_PREFIX='wb_xiren_snap_',SNAP_MAX=3,SNAP_TOTAL=2*1024*1024;
function snapKeys(){
  var out=[];
  try{
    for(var i=0;i<localStorage.length;i++){
      var k=localStorage.key(i);
      if(k&&k.indexOf(SNAP_PREFIX)===0)out.push(k);
    }
  }catch(e){note('snap.scan')}
  out.sort();   // 前缀后是 13 位毫秒时间戳，同长度下字典序即时间序
  return out;
}
function snapSize(){
  var n=0;
  snapKeys().forEach(function(k){var v=lsGet(k);if(v)n+=v.length});
  return n;
}
function snapTrim(){
  var keys=snapKeys();
  while(keys.length>SNAP_MAX)lsDel(keys.shift());
  keys=snapKeys();
  while(keys.length>1&&snapSize()>SNAP_TOTAL){lsDel(keys.shift());keys=snapKeys()}
}
function snapWrite(tag){
  var json=null;
  try{json=JSON.stringify(data)}catch(e){pushErr('snap.serialize',e);return {ok:false,err:'serialize'}}
  var key=SNAP_PREFIX+Date.now()+'-'+(tag||'op');
  if(!lsSet(key,json))return {ok:false,err:'write'};
  snapTrim();
  return {ok:true,key:key,bytes:json.length};
}
// 最新在前
function snapList(){
  return snapKeys().map(function(k){
    var v=lsGet(k)||'';
    var parts=k.slice(SNAP_PREFIX.length).split('-');
    return {key:k,ts:Number(parts[0])||0,tag:String(parts[1]||''),bytes:v.length};
  }).reverse();
}
function snapRestore(key){
  var raw=lsGet(key);
  if(!raw){toast('快照不存在（可能已被更早的快照挤掉）');return false}
  var doc=null;
  try{doc=JSON.parse(raw)}catch(e){pushErr('snap.restore',e);toast('快照无法解析，未做任何改动');return false}
  // 恢复本身也会覆盖当前状态：先留一份，失败就中止。
  var back=snapWrite('before-restore');
  if(!back.ok){toast('当前状态备份失败（'+back.err+'），未恢复；现有数据未改动');return false}
  var next=null;
  try{next=normalize(doc)}catch(e){pushErr('snap.restore.normalize',e);toast('快照无法整理，未做任何改动');return false}
  data=next;
  scheduleSave();refreshAll();
  toast('已恢复快照（当前状态也已留档）');
  return true;
}

// 【P0-B】导入预览要回答两件事：会丢什么、条数怎么变。
//   normalize 是**数据集级白名单**，未声明的键一律静默丢弃 —— 这里把丢弃项显式算出来，
//   不改 normalize 本身的行为（它仍被同步/恢复等路径复用）。
function structHasDs(g,kk){
  var a=STRUCT.groups[g];
  return !!(a&&a.indexOf(kk)>=0);
}
function normalizeReport(o){
  var doc=normalize(o),dropped=[];
  if(o&&typeof o==='object'){
    if(o.settings&&typeof o.settings==='object'){
      Object.keys(o.settings).forEach(function(k){
        if(!Object.prototype.hasOwnProperty.call(doc.settings,k))dropped.push({path:'设置 / '+k,n:1});
      });
    }
    Object.keys(o).forEach(function(k){
      if(k==='version'||k==='settings'||k.charAt(0)==='_')return;   // _export 描述文件，不算丢
      if(STRUCT.lists.indexOf(k)>=0)return;
      if(STRUCT.groups[k]){
        var g=o[k];
        if(g&&typeof g==='object'){
          Object.keys(g).forEach(function(kk){
            if(structHasDs(k,kk))return;
            var v=g[kk];
            dropped.push({path:k+' / '+kk,n:isArr(v)?v.length:1});
          });
        }
        return;
      }
      var vv=o[k];
      dropped.push({path:k,n:isArr(vv)?vv.length:1});
    });
  }
  return {doc:doc,dropped:dropped};
}

var saveTimer=null;
function scheduleSave(){store.error='';clearTimeout(saveTimer);saveTimer=setTimeout(doSave,500);statusUI();syncMarkDirty()}
// 【E1 · 2026-11-18】数据体积护栏。
//   背景：整份 JSON 单文档、每次保存全文重写；localStorage 约 5–10 MB 且**没有配额预检**。
//   失败形态不是"变慢"，而是某天早上"保存失败"且无自救路径。
//   这里：① 3 MB 起提示（不阻断保存）② 配额类错误给可读文案 ③ 每天只提示一次。
var DOC_WARN_BYTES=3*1024*1024;
var _docWarnDay='';
function docSizeHint(n){
  if(!n||n<DOC_WARN_BYTES)return '';
  return '数据已到 '+(n/1024/1024).toFixed(1)+' MB：建议「数据与备份 → 导出 JSON」留一份，或改存数据文件';
}
function noteDocSize(n){
  var hint=docSizeHint(n);
  if(!hint)return;
  var d=todayStr();
  if(_docWarnDay===d)return;              // 一天只打扰一次
  _docWarnDay=d;
  try{toast(hint)}catch(e){note('toast')}
}
function isQuotaError(e){
  var n=(e&&(e.name||e.code))||'';
  return n==='QuotaExceededError'||n==='NS_ERROR_DOM_QUOTA_REACHED'||n===22||n===1014;
}
function saveErrText(e,fallback){
  if(isQuotaError(e))return '本地存储已满：请导出 JSON 或连接数据文件（否则新改动存不下）';
  return fallback+(e&&e.message?('：'+e.message):'');
}
function doSave(){
  store.saving=true;statusUI();
  var p;
  var json=null;
  try{json=JSON.stringify(data)}catch(e){store.error='数据序列化失败：'+(e&&e.message||e);store.saving=false;statusUI();return Promise.resolve()}
  noteDocSize(json.length);
  if(store.mode==='host'&&HOST.bridge){
    // 【M1】宿主模式：只写 %APPDATA% 下的 data.json（单一事实源），不写 localStorage
    p=HOST.bridge.writeDoc(JSON.stringify(data,null,2)).then(function(info){
      if(info){store.path=info.path||store.path;HOST.path=store.path;HOST.modified=Number(info.modified)||0}
      try{localStorage.removeItem(LS_TS_KEY)}catch(e){note('ls.ts.clear')}
      // 【P0-A·桌面版】接管落盘成功：坏文件已被这份好数据替换，清掉"待回填"标记。
      //   HOST.corrupt 保留到本次会话结束 —— 状态栏需要说明「本会话发生过接管」。
      HOST.needFlush=false;
    }).catch(function(e){
      store.error=saveErrText(e,'写入数据文件失败');
      // 【兜底】宿主写失败也必须留一份 localStorage —— 绝不静默丢数据
      // 【P0-A】改走双槽：回读校验通过才翻指针，半截写入不会把上一份好数据顶掉
      var hf=slotWrite(json);
      if(hf.ok)lsSet(LS_TS_KEY,String(Date.now()));
    });
  } else {
    // 【P0-A】双槽写入。双槽放不下（配额只够一份）时**退化为单槽原地覆盖**（旧行为），
    //   并置 store.degraded —— 让状态栏说「已保存（单份）」，而不是让保存整个失败。
    var sr=slotWrite(json);
    if(!sr.ok){
      var dk=slotKey(slotCur()||'A');
      if(lsSet(dk,json)){store.degraded=true;store.error=''}
      else store.error=saveErrText({name:(sr.err==='overflow'?'QuotaExceededError':(sr.detail||sr.err))},'本地存储写入失败');
    } else store.degraded=false;
    if(store.mode==='file'&&store.handle&&store.handle.createWritable){
      p=store.handle.createWritable().then(function(w){return w.write(JSON.stringify(data,null,2)).then(function(){return w.close()})})
        .catch(function(e){store.error=saveErrText(e,'写入文件失败')});
    } else p=Promise.resolve();
  }
  // v136.3：先落完整影子，再推快照。影子失败时 shadow_ok=false，原生不会拿旧数据投影。
  nativeShadowWrite(json); // 【v130】Android 私有影子：主存储之外再留一份完整 JSON
  widgetPublish('save');   // 【v74】同步 void，刻意不进下面这条 Promise 链（宿主卡住不能拖住“保存中”）
  try{reminderScheduleSync()}catch(e){note('reminder.schedule.save')}   // W2：数据变化后重排原生提醒
  return Promise.resolve(p).then(function(){store.lastSaved=new Date();store.saving=false;statusUI()});
}
// 【E2 · 2026-11-18】墓碑（删除标记）治理。
//   为什么不能自动清：墓碑是云同步「A 型并集永不复活」的粘滞凭证 ——
//   另一台设备若超过清理窗口没同步，清掉墓碑会让那条删除记录在下次合并时**复活**。
//   所以：只在「从未同步过」（syncMeta.rev===0）时提供手动入口；已同步的库只显示数量。
function eachDsList(fn){
  STRUCT.lists.forEach(function(k){fn(data[k],k)});
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(kk){fn(data[g][kk],g+'/'+kk)});
  });
}
function tombstoneCount(){
  var n=0;
  eachDsList(function(list){if(isArr(list))list.forEach(function(r){if(isGone(r))n++})});
  return n;
}
// 清掉 deletedAt 早于 days 天的墓碑；返回清除条数。默认 90 天。
function compactTombstones(days){
  var cut=nowMs()-(days||90)*86400000, n=0;
  eachDsList(function(list){
    if(!isArr(list))return;
    for(var i=list.length-1;i>=0;i--){
      var r=list[i];
      if(r&&r.deletedAt&&Number(r.deletedAt)<cut){list.splice(i,1);n++}
    }
  });
  return n;
}
function compactTombstonesUI(){
  if(syncMeta.rev!==0){toast('已同步过云端的库不提供批量清理（会让删除复活）');return}
  if(!confirm('清理 90 天前的删除标记？只删除「已删且超 90 天」的记录，正常内容不受影响。'))return;
  var n=compactTombstones(90);
  if(n){scheduleSave();refreshAll();toast('已清理 '+n+' 条删除标记')}
  else toast('没有超过 90 天的删除标记');
}
// 【v130】导出包装：文件元信息与用户数据分离；导入兼容旧的无包装文档。
var EXPORT_FORMAT='laidian',EXPORT_VERSION=1;
function exportDocText(){
  var o;
  try{o=JSON.parse(JSON.stringify(data))}catch(e){o=data}
  var env={format:EXPORT_FORMAT,exportVersion:EXPORT_VERSION,appVersion:APP_VERSION,
    schemaVersion:Number((o&&o.version)||DATA_VERSION)||DATA_VERSION,
    exportedAt:new Date().toISOString(),data:o};
  return JSON.stringify(env,null,2);
}
// 返回 {data,meta,error}；旧格式返回原对象，未知未来包装返回 error。
function unwrapExportDoc(o){
  if(!o||typeof o!=='object')return {data:o,meta:null,error:'not_object'};
  if(o.format===EXPORT_FORMAT&&o.data&&typeof o.data==='object'){
    var ev=Number(o.exportVersion)||0;
    if(ev>EXPORT_VERSION)return {data:null,meta:o,error:'unsupported_export'};
    return {data:o.data,meta:o,error:''};
  }
  return {data:o,meta:null,error:''};
}
function backupTimeText(){
  if(store.error)return store.error;
  // 【P0-A·桌面版】宿主文件坏了、由本机数据接管：说清楚，别让用户以为一切正常
  if(HOST.corrupt)return '数据文件曾损坏：本会话已用本机数据接管（原文已隔离）';
  if(!store.lastSaved)return '等待首次备份';
  var d=store.lastSaved;
  return '备份于 '+(d.getMonth()+1)+'月'+d.getDate()+'日 '+pad(d.getHours())+':'+pad(d.getMinutes());
}
function statusUI(){
  // 顶栏保存状态徽标：自动保存 / 保存中 / 已保存 / 保存失败
  var b=$('#saveStatusBadge');
  if(b){
    var cls='',txt='自动保存';
    if(store.error){cls='err';txt='保存失败'}
    else if(store.saving){txt='保存中'}
    // 【P0-A】配额只够一份时退化为单槽覆盖：照样保存，但必须说真话（不再有第二份可回落）
    else if(store.degraded){txt='已保存（单份）'}
    else if(store.mode==='file'&&store.lastSaved){cls='ok';txt='已保存'}
    b.className='save-badge'+(cls?(' '+cls):'');b.textContent=txt;
  }
  // 侧栏底部：状态点 + 保存状态 + 备份时间（【S2】同步态并入文案：云端已同步 / 有改动待传 / 未登录）
  var ls=$('#localState');
  if(ls)ls.className='local-state'+(store.error?' err':((store.mode==='file'||store.lastSaved)?' ok':''));
  syncStatusUI();
  var bt=$('#backupTime');
  if(bt)bt.textContent=backupTimeText();
  var f=$('#fileName');
  if(f)f.textContent=((store.mode==='file'||store.mode==='host'))?('数据文件：'+store.path):'暂存浏览器';
  var rb=$('#reconnectBtn');
  if(rb)rb.style.display=store.pending?'':'none';
}

var toastTimer=null;
var searchTimer=null;
function toast(msg){var el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(function(){el.classList.remove('show')},2200)}

var HAS_FS=!!(window.showSaveFilePicker&&window.showOpenFilePicker);
var FS_TYPES=[{description:'JSON 数据文件',accept:{'application/json':['.json']}}];

