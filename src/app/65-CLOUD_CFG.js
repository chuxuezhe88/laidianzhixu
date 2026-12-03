// ============================================================================

// —— publicConfig 四字段（公开基线默认留空；需要云同步时由部署者自行填写）——
// 不随公开源码分发作者自己的资源 id / endpoint / publishableKey。
var CLOUD_CFG={resourceId:'',endpoint:'',oauthRelayBaseUrl:'',publishableKey:''};
// 【2026-11-18 工程整改 C1】SDK 本地化：不再运行时从 CDN 拉 @dev
//   —— 原来三个源都是 @dev 通道（未钉版本），且"单文件零外链"的声明与事实不符；
//      国内 jsdelivr 被阻断还要靠三个镜像兜底。
//   现在钉死版本、文件随包发布（vendor/workbuddy-cloud-sdk/0.1.4），由 tools/build.mjs 复制进四份制品目录。
//   ⚠️ 路径是**相对制品**的：根 / dist / assets / rawfile 各自目录下都有 vendor/<ver>/。
//      版本号只在这里出现一次；升级见 vendor 里的 SHA256.txt。
var CLOUD_SDK_URL='vendor/workbuddy-cloud-sdk/0.1.4/index.global.js';
// 回退表保留（机制不变，便于将来换源）；本地化后只有一项。
var CLOUD_SDK_URLS=[CLOUD_SDK_URL];
var CLOUD_SDK_TIMEOUT=6000;    // 单源超时（原 15000 是单源总超时）
var CLOUD_SDK_DEADLINE=18000;  // 全源累计上限
var _cloudSdkTried=[];         // 失败诊断用：本次试过哪些源
var SYNC_LS_KEY='wb_xiren_sync_v1';
var SYNC_TABLE='wb_sync_docs';

// —— 四型登记（STRUCT 驱动；data.js 静态断言「全数据集必分型」）——
// A 集合并集：内容/收集类，append 为主，同一条双改静默取新（永不弹窗）
// B 单值型：日程/状态类，同一条两端都改过 → 三选一（本端/云端/两个都留）
var SYNC_TYPES={
  'media/platforms':'A','media/ideas':'A','media/schedule':'A','media/stats':'A',
  'dev/tasks':'B','dev/releases':'B','dev/actions':'B',
  'level/items':'B','habit/defs':'B','habit/logs':'B',
  'achieve/items':'A','ending/items':'A','quality/items':'B',
  'content/collection':'A','content/notes':'A','content/topics':'A','content/qa':'A',
  // 【v99】来源库：用户手工维护的清单，按 B 型（两侧都可能改名/补类型）
  'content/sources':'B','content/models':'A',
  'report/daily':'A','report/monthly':'A','report/pomodoro':'A',
  // 【v71】周报（同日报/月报：收集类，A 型并集）· 纪念日（用户手工维护的日期清单，A 型并集即可）
  //   ⚠️ 漏登记 = 云同步静默跳过该数据集（不报错、不提示），且有「全数据集必分型」静态断言会红。
  'report/yearly':'A'};
// ⚠️ 原 SYNC_LISTS_TYPES（顶层数组数据集的合并类型表）随 memo 数据集删除一并移除：
//    STRUCT.lists 现为空 → 顶层数组路径不存在 → 该表与其合并分支都是零引用死代码。
//    （若将来再引入顶层数组数据集，需同时恢复本表与下面 syncMergeDoc 里的 lists 合并分支。）
// 路径 → 单数 ds（供标题与「冲突副本」后缀取名；与 SCHEMA/TITLE 对齐）
var SYNC_DSMAP={
  'media/platforms':'mediaplatform','media/ideas':'idea','media/schedule':'mplan','media/stats':'mstat',
  'dev/tasks':'task','dev/releases':'release','dev/actions':'action',
  'level/items':'level','habit/defs':'habit','habit/logs':'habitlog',
  'achieve/items':'achieve','ending/items':'ending','quality/items':'quality',
  'content/collection':'collection','content/notes':'note','content/topics':'topic','content/qa':'qa','content/models':'aimodel',
  'content/sources':'source',
  'report/daily':'daily','report/monthly':'monthly','report/pomodoro':'pomodoro',
  // 【v71】周报 / 纪念日（冲突副本取名用；与 SCHEMA/TITLE 的 ds 名对齐）
  'report/yearly':'yearly'};

// —— 同步元数据（独立键；base=上一次与云端一致时的快照，作合并的共同祖先）——
var syncMeta=(function(){
  try{var raw=localStorage.getItem(SYNC_LS_KEY);if(raw){var m=JSON.parse(raw);
    return {rev:(typeof m.rev==='number')?m.rev:0,base:m.base||null,dirty:!!m.dirty,
      lastSyncAt:Number(m.lastSyncAt)||0,firstDeclined:!!m.firstDeclined}}}catch(e){pushErr('sync.meta.load',e)}
  return {rev:0,base:null,dirty:false,lastSyncAt:0,firstDeclined:false};
})();
function saveSyncMeta(){try{localStorage.setItem(SYNC_LS_KEY,JSON.stringify(syncMeta))}catch(e){pushErr('sync.meta.save',e)}}
function syncCopy(o){try{return JSON.parse(JSON.stringify(o))}catch(e){return null}}
function syncEq(a,b){try{return JSON.stringify(a)===JSON.stringify(b)}catch(e){return a===b}}

// —— 运行时状态（全部内存态；绝不持久化 token/验证码）——
var syncState={sdk:'idle',session:null,user:null,busy:false,lastMsg:'',formEmail:'',formCode:'',
  conflicts:null,mergePending:null,firstPull:null,undo:null,pendingOtp:null};
var _cloudClient=null,_cloudLoading=null,syncPushTimer=null;

// —— 环境与配置判定 ——
// 在线协议：http(s) + tauri。
//   tauri: 是 macOS / Linux / iOS 壳的 origin（Windows / Android 才是 http://tauri.localhost）。
//   只认 http(s) 的话，同一份页面拿到 macOS 上会让云同步**静默停用**，
//   而 runMode() 也会落进「未知环境」——功能没了还不报错。
//   ⚠️ 认了 tauri: 只等于把闸门打开：真正的跨域仍要靠壳里把 window.fetch 换成 Tauri http 插件，
//     否则后端仍会按 Origin: tauri://localhost 判 CORS。
function protoOnline(p){return p==='https:'||p==='http:'||p==='tauri:'}
function syncOnline(){return protoOnline(location.protocol)}
function syncConfigured(){return !!(CLOUD_CFG.endpoint&&CLOUD_CFG.publishableKey)}
function syncUsable(){return syncOnline()&&syncConfigured()}

