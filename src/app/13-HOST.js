// ===== 【M1·数据不丢】宿主数据文件（Tauri 桌面壳）=====
//   为什么要它：localStorage 只有约 10MB 且落在 WebView2 的 EBWebView 目录里，用户找不到、
//   也没法单独备份；桌面端的主存储必须是 %APPDATA% 下的一个真实文件。
//   ⚠️ 桥名恒为 WBHost：页面用 WBWidget 认「手机壳」并切只读，桌面壳绝不能同名。
//   ⚠️ 写入失败时**必须**回退 localStorage：宁可多一份副本，也不能静默丢数据。
var HOST={ready:false,bridge:null,path:'',modified:0,err:'',loaded:null,needFlush:false,lastExport:'',
  // 【P0-A·桌面版】下面几个是"宿主文件坏了"这条路径的状态（见 bootWithHost 的解析失败分支）
  corrupt:false,corruptKey:'',recovery:null,fileSize:0};
var LS_TS_KEY='wb_xiren_data_ts';   // localStorage 应急快照的时间戳（只在关窗前写入）
function hostBridge(){
  try{
    if(window.WBHost&&window.WBHost.writeDoc)return window.WBHost;
    var T=window.__TAURI__;
    if(T&&T.core&&T.core.invoke){
      var b={
        info:function(){return T.core.invoke('doc_info')},
        readDoc:function(){return T.core.invoke('doc_read')},
        writeDoc:function(x){return T.core.invoke('doc_write',{content:x})},
        // 【M2】外链与导出 —— 这两条在 WebView2 里靠浏览器原生能力都会「点了没反应」
        openUrl:function(u){return T.core.invoke('open_url',{url:u})},
        saveText:function(n,c){return T.core.invoke('save_text',{name:n,content:c})},
        reveal:function(x){return T.core.invoke('reveal_path',{path:x})}
      };
      return b;
    }
  }catch(e){note('host.bridge')}
  return null;
}
// 启动前置：有宿主就读宿主，没有就照旧走浏览器路径。
//   取新原则：宿主是正式路径；localStorage 只在「关窗前最后几秒」可能比它新，
//   所以仅当 LS 时间戳明显更大时才采纳 LS，其余一律以宿主为准。
function bootWithHost(){
  var b=hostBridge();
  if(!b){boot();return}
  HOST.bridge=b;
  var step;
  try{step=b.info()}catch(e){step=null}
  Promise.resolve(step).catch(function(){return null}).then(function(info){
    if(info){HOST.path=info.path||'';HOST.modified=Number(info.modified)||0;HOST.fileSize=Number(info.size)||0}
    return b.readDoc();
  }).then(function(txt){
    var hostData=null,hostOk=false,hostBad=false;
    if(txt&&String(txt).trim()){
      try{hostData=normalize(JSON.parse(txt));hostOk=true}
      catch(e){HOST.err='数据文件解析失败';hostBad=true}
    } else if(HOST.fileSize>0){
      // 【P0-A·桌面版·**真实路径**】桌面壳的 doc_read 在「主文件与备份都解析失败」时返回 None ——
      //   坏数据在 Rust 那层就被过滤掉了，JS **拿不到原文**，只能靠 info.size 判
      //   「文件在，但读不出来」。不判这一条就会照旧 seed，并把示例数据写进那份还能救的文件
      //   （原子写还会把坏主文件轮换成 bak，顶掉上一份好备份）。
      HOST.err='数据文件存在但读不出来（主文件与备份都已损坏）';
      hostBad=true;
    }
    // 【P0-A·桌面版】宿主文件坏了 —— 这条路径无头浏览器永远走不到（hostBridge() 在浏览器里返回 null），
    //   而它和浏览器存储那个 bug 是同一个形状：不留档就用别的数据把它盖掉。
    //   ① 先隔离原文（内存里也留一份，供恢复态导出）；② 有本机数据才接管；③ 两边都没有 → 进恢复态，
    //   **绝不 seed**（否则任何一次保存都会把示例数据写进这份还能救的文件）。
    if(hostBad){
      HOST.corrupt=true;
      HOST.corruptKey=quarantineRaw(String(txt||''),'host');   // 拿不到原文时是空串（恢复态改用"打开文件夹"）
    }
    var lsTs=0;try{lsTs=Number(localStorage.getItem(LS_TS_KEY))||0}catch(e){note('host.lastts')}
    var localData=loadLocal();
    if(hostOk&&!(localData&&lsTs>HOST.modified+1000)){HOST.loaded=hostData}
    else if(localData){HOST.loaded=localData;HOST.needFlush=true}   // 首次迁移 / 损坏后由本机数据接管
    else if(hostBad){HOST.recovery={ok:false,raw:(txt==null?'':String(txt)),slot:'host',kind:'host',errs:[{slot:'host',why:'parse'}]}}
    store.mode='host';store.path=HOST.path||'';
    HOST.ready=true;
    boot();
  }).catch(function(e){
    HOST.err=String(e&&e.message||e);
    store.mode='host';   // 仍标 host：写入走兜底，状态栏会报错而不是假装成功
    boot();
  });
}
// 【2026-10-27】vfilter：工具栏「视图级筛选」的 UI 态（键＝'页id/视图key'）。纯内存态 ——
//   不进 data（data 会被持久化 + 云端同步）、也不进 localStorage；刷新即复位，与 ui.filter 同口径。
var ui={page:'home',tab:{},sub:{},filter:{},vfilter:{},pdate:{},collapsed:{},vcfg:{},tagQ:{},msel:null,vcolsSys:null,expand:{},sel:null,search:'',sidebarCollapsed:false,modal:null,detail:null,fc:null,mfilterOpen:false};
// 【v71】设置页左侧分类导航的当前格（纯内存态：不持久化、不进 data，刷新回到「账户与安全」）。
//   单独一行赋值而不是塞进上面那个字面量 —— 上面那行的精确形态被静态断言锚定着。
ui.setTab='account';
// 【v73·记账】月游标（纯内存态：不持久化、不进 data，刷新回到本月）。
//   与 ui.setTab 同一先行先例：单独一行赋值，绝不塞进上面那个被静态断言锚定的字面量。
// 【v84·复盘趋势】粒度（纯内存态：不持久化、不进 data/settings，刷新回到「周」）。
ui.reportGran='month';


