// ============================================================================
// 【M1】壳的识别有三条路，顺序重要：
//   ① 桥对象 WBHost —— 最可靠，但壳可能还没来得及注入
//   ② Tauri 全局 __TAURI__ —— Tauri 2 在 Windows 上 origin 是 http://tauri.localhost（协议 http:），
//      靠 ③ 认不出来。少了这条，桌面端会被当成「网页(https)」，能力面板与状态栏文案全错。
//   ③ tauri: 协议 —— macOS/Linux 与早期写法
//   ⚠️ 函数体必须短：data.js 有「runMode 开头 260/320 字符内必须出现 tauri: / file:」的距离断言，
//      在这里堆注释会把断言顶出去（实测踩过一次）。说明一律写在外面。
function runMode(){
  if(window.WBHost)return 'shell';          // 桌面壳（桥名不能是 WBWidget）
  if(window.WBWidget||window.AndroidWidget||window.HarmonyWidget)return 'android';
  if(window.__TAURI__&&window.__TAURI__.core)return 'shell';
  if(location.protocol==='tauri:')return 'shell';
  if(inSandbox())return 'sandbox';
  if(location.protocol==='file:')return 'file';
  if(location.protocol==='http:'||location.protocol==='https:')return 'web';
  return 'other';
}
var RUN_MODE_TXT={shell:'桌面应用',android:'Android 应用',web:'网页（https）',file:'本地文件（file://）',sandbox:'内嵌预览',other:'未知环境'};
function capRows(){
  var m=runMode(),rows=[],why='';
  if(!syncOnline())why='浏览器把 file:// 视为不透明来源（Origin: null），跨域请求会被拒；改用 https 地址打开，或改用桌面应用';
  else if(!syncConfigured())why='未配置同步地址与密钥';
  else if(m==='sandbox')why='预览面板里不发起网络请求';
  rows.push({k:'云端同步',ok:syncUsable()&&m!=='sandbox',why:why});
  var nativeFile=!!nativeFileBridge();
  why='';
  if(nativeFile)why='';
  else if(inSandbox())why='内嵌预览禁止弹出文件选择器';
  else if(!HAS_FS)why='当前浏览器不支持文件选择器';
  rows.push({k:nativeFile?'Android 文件选择器':'连接本地数据文件',ok:nativeFile||(!!HAS_FS&&!inSandbox()),why:why});
  rows.push({k:'导出 / 导入 JSON',ok:m!=='sandbox',why:m==='sandbox'?'改用文本面板复制粘贴':''});
  return rows;
}
function capPanelHTML(){
  var m=runMode(),rows=capRows(),bad=[];
  rows.forEach(function(r){if(!r.ok)bad.push(r)});
  if(!bad.length)return '<p class="hint" style="margin-bottom:12px">当前运行方式：<b>'+RUN_MODE_TXT[m]+'</b> · 全部能力可用</p>';
  var h='<div class="nt-hintbar" style="margin-bottom:12px;display:block;line-height:1.8">'
    +'<div style="margin-bottom:4px">当前运行方式：<b>'+RUN_MODE_TXT[m]+'</b></div>';
  bad.forEach(function(r){h+='<div>· '+esc(r.k)+' 不可用 —— '+esc(r.why||'')+'</div>'});
  return h+'</div>';
}
function syncErrMsg(e){
  var k=(e&&e.kind)||'';
  if(k==='unauthenticated'||k==='invalid_grant')return '请重新登录';
  if(k==='network'||k==='backend-unavailable')return '网络不可用，稍后再试';
  return (e&&e.message)?String(e.message):'操作失败，稍后再试';
}
// 【2026-10-27】SDK 全部源都失败时的提示：带上试过的 CDN 主机名，便于判断是哪个域被墙
function syncSdkFailMsg(){
  var t=(_cloudSdkTried&&_cloudSdkTried.length)?('，已试 '+_cloudSdkTried.join(' / ')):'';
  return '云服务不可用：同步组件加载失败'+t+'。请检查网络后重试';
}
function syncTimeText(ts){
  if(!ts)return '';
  var d=Math.max(0,Math.floor((Date.now()-ts)/1000));
  if(d<60)return '刚刚';
  if(d<3600)return Math.floor(d/60)+' 分钟前';
  if(d<86400)return Math.floor(d/3600)+' 小时前';
  return Math.floor(d/86400)+' 天前';
}
function syncMask(u){
  if(!u)return '';
  var p=u.phone||u.phone_number||u.mobile||'';
  if(!p)return u.email||u.nickname||'已登录';
  var s=String(p);
  return s.length>=7?(s.slice(0,3)+'****'+s.slice(-4)):s;
}
function syncStatusText(){
  if(!syncOnline())return '当前为本地文件模式：同步仅在在线地址（https）可用，本机数据不受影响。';
  if(!syncConfigured())return '云服务尚未开通。数据仍双份保存在本机（数据文件 + 浏览器存储）。';
  // 【2026-10-27】多源全部失败：明确告知是「组件加载」而非「没开通」，避免误判成服务挂了
  if(syncState.sdk==='unavailable')return '同步组件加载失败（CDN 不可达）：数据仍双份保存在本机，刷新页面可重试。';
  if(!syncState.session)return syncState.lastMsg||'未登录：登录后自动在两端同步。';
  var bits=[];
  bits.push(syncMeta.dirty?'本机有改动待同步':'已与云端一致');
  bits.push('版本 '+syncMeta.rev);
  return bits.join(' · ');
}
function syncStatusUI(){
  var lst=$('#localStateText');if(!lst)return;
  if(store.error){lst.textContent='自动保存失败';lst.title='';return}
  // 【v80】拆开三种「没有云同步」：没配置 / 协议不允许 / 有配置但未登录。
  //   原来一律写「仅保存在这台电脑」，把「file:// 下被浏览器禁掉」也说成了正常状态。
  if(!syncConfigured()){
    if(runMode()==='file'){
      lst.textContent='本地打开 · 无云同步';
      lst.title='file:// 下浏览器禁止跨域请求，且当前未配置云同步；本地数据不受影响。';
    }else{
      lst.textContent='未配置云同步';
      lst.title='当前构建没有配置云服务；本地数据不受影响。';
    }
    return;
  }
  if(!syncOnline()){
    lst.textContent=(runMode()==='file')?'本地打开 · 无云同步':'云同步不可用';
    lst.title='file:// 下浏览器禁止跨域请求，云同步无法启用。改用 https 地址打开，或改用桌面应用。';
    return;
  }
  lst.title='';
  lst.textContent=syncState.session?(syncMeta.dirty?'云端同步 · 有改动待传':'云端已同步'):'云同步 · 未登录';
}
function syncMarkDirty(){
  if(!syncUsable())return;
  if(!syncMeta.dirty){syncMeta.dirty=true;saveSyncMeta()}
  syncStatusUI();
  if(syncState.session)syncDebouncePush(4000);
}
function syncDebouncePush(ms){
  if(!syncUsable()||!syncState.session)return;
  clearTimeout(syncPushTimer);
  syncPushTimer=setTimeout(function(){
    if(!syncState.session||syncState.busy)return;
    syncPush({auto:true});
  },ms||4000);
}

// —— SDK 懒加载（运行期注入；多源依次回退；全失败/超时静默返回 null，绝不阻塞启动）——
function ensureCloud(){
  if(!syncConfigured())return Promise.resolve(null);   // 未开通：一律短路（即便缓存过客户端）
  if(_cloudClient)return Promise.resolve(_cloudClient);
  if(_cloudLoading)return _cloudLoading;
  _cloudLoading=new Promise(function(resolve){
    var done=false,stopAt=Date.now()+CLOUD_SDK_DEADLINE;
    function fin(c){if(done)return;done=true;resolve(c)}
    function init(){
      try{
        _cloudClient=window.WorkBuddyCloud.createWorkBuddyCloud({
          endpoint:CLOUD_CFG.endpoint,
          oauthRelayBaseUrl:CLOUD_CFG.oauthRelayBaseUrl,
          publishableKey:CLOUD_CFG.publishableKey});
      }catch(e){_cloudClient=null}
      fin(_cloudClient);
    }
    if(window.WorkBuddyCloud){init();return}
    var queue=(typeof CLOUD_SDK_URLS!=='undefined'&&CLOUD_SDK_URLS.length)?CLOUD_SDK_URLS.slice(0):[CLOUD_SDK_URL];
    _cloudSdkTried=[];
    function next(){
      if(done)return;
      if(window.WorkBuddyCloud){init();return}
      if(!queue.length||Date.now()>stopAt){fin(null);return}
      var url=queue.shift();
      _cloudSdkTried.push(String(url).replace(/^https?:\/\/([^\/]+)[\s\S]*$/,'$1'));
      var settled=false,timer=null,sc=null;
      function giveup(){
        if(settled)return; settled=true;
        if(timer)clearTimeout(timer);
        // 半截失败的 script 节点留在 head 里是哑弹，摘掉
        if(sc&&sc.parentNode){try{sc.parentNode.removeChild(sc)}catch(e){note('sdk.cleanup')}}
        next();
      }
      try{
        sc=document.createElement('script');
        sc.async=true;sc.src=url;
        // 载入成功但没装出全局（CDN 返回了错误页）也继续换源
        sc.onload=function(){if(settled)return;settled=true;if(timer)clearTimeout(timer);if(window.WorkBuddyCloud){init()}else{next()}};
        sc.onerror=function(){giveup()};
        document.head.appendChild(sc);
      }catch(e){giveup();return}
      timer=setTimeout(giveup,CLOUD_SDK_TIMEOUT);
    }
    next();
  }).then(function(c){
    syncState.sdk=c?'ready':'unavailable';
    if(!c)_cloudLoading=null;
    return c;
  });
  return _cloudLoading;
}

// —— 登录（邮箱验证码；地址原样传给 SDK，由 SDK 走 email 通道发信）——
function syncFetchSession(){
  return ensureCloud().then(function(c){
    if(!c)return null;
    return c.auth.getSession().then(function(r){
      var s=(r&&r.data)||null;
      syncState.session=s;
      syncState.user=s?(s.user||null):null;
      return s;
    })['catch'](function(){return null});
  });
}
// 邮箱打码：ab***@example.com（留首 2 位与域名，方便确认填对了）
//   短名（≤2 字）只留首字：a***@x.com，避免把整个用户名暴露出来。
function syncMaskEmail(e){
  var s=String(e==null?'':e),at=s.indexOf('@');
  if(at<1)return s;
  var u=s.slice(0,at),d=s.slice(at);
  return (u.length<=2?(u.slice(0,1)+'***'):(u.slice(0,2)+'***'))+d;
}
function syncSendCode(email){
  return ensureCloud().then(function(c){
    if(!c)return {ok:false,msg:syncSdkFailMsg()};
    var p=String(email==null?'':email).replace(/\s+/g,'');
    // 校验只做「像邮箱」的最低要求：真正的合法性由服务商判定（不替它做 RFC 校验）。
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p))return {ok:false,msg:'请输入正确的邮箱地址'};
    return c.auth.sendOtp({email:p}).then(function(r){
      if(r&&r.error)return {ok:false,msg:syncErrMsg(r.error)};
      var d=(r&&r.data)||{};
      syncState.pendingOtp={email:p,verificationId:d.verificationId,isExistingUser:d.isExistingUser};
      return {ok:true,msg:'验证码已发送到 '+syncMaskEmail(p)+'，请查收邮件'};
    })['catch'](function(){return {ok:false,msg:'网络不可用，稍后再试'}});
  });
}
function syncVerify(email,code){
  return ensureCloud().then(function(c){
    if(!c)return {ok:false,msg:syncSdkFailMsg()};
    var p=String(email==null?'':email).replace(/\s+/g,'');
    var pend=syncState.pendingOtp;
    if(!pend||pend.email!==p)return {ok:false,msg:'请先获取该邮箱的验证码'};
    var tk=String(code==null?'':code).replace(/\s+/g,'');
    if(!tk)return {ok:false,msg:'请输入验证码'};
    return c.auth.verifyOtp({email:p,verificationId:pend.verificationId,
      isExistingUser:pend.isExistingUser,token:tk}).then(function(r){
      if(r&&r.error)return {ok:false,msg:syncErrMsg(r.error)};
      syncState.pendingOtp=null;
      return syncFetchSession().then(function(){return {ok:true,msg:'登录成功'}});
    })['catch'](function(){return {ok:false,msg:'网络不可用，稍后再试'}});
  });
}
function syncSignOut(){
  return ensureCloud().then(function(c){
    if(!c){syncState.session=null;syncState.user=null;return {ok:true,msg:'已退出登录'}}
    return c.auth.signOut().then(function(r){
      syncState.session=null;syncState.user=null;return {ok:true,msg:'已退出登录'};
    })['catch'](function(){syncState.session=null;syncState.user=null;return {ok:true,msg:'已退出登录'}});
  });
}

// —— 云端单文档读写（PostgREST；owner_id 由 DEFAULT/RLS 管，客户端绝不发送）——
function cloudGetDoc(c){
  return c.database.from(SYNC_TABLE).select('*').maybeSingle().then(function(r){
    if(r&&r.error)throw r.error;
    return (r&&r.data)||null;
  });
}
function cloudInsert(c,doc,rev){
  return c.database.from(SYNC_TABLE).insert({doc:doc,rev:rev}).select().then(function(r){
    if(r&&r.error)throw r.error;
    return (r.data&&r.data[0])||null;
  });
}
function cloudCas(c,doc,fromRev){
  return c.database.from(SYNC_TABLE).update({doc:doc,rev:fromRev+1,updated_at:new Date().toISOString()})
    .eq('rev',fromRev).select().then(function(r){
      if(r&&r.error)throw r.error;
      return !!(r.data&&r.data.length);
    });
}

// —— 合并引擎（纯函数；四型规则见文件头注释）——
function syncIndex(arr){var m={};if(arr)arr.forEach(function(r){if(r&&r.id!=null)m[r.id]=r});return m}
function syncNewer(l,r){return (Number(l&&l.updatedAt)||0)>=(Number(r&&r.updatedAt)||0)?l:r}
function syncMergeList(path,lArr,rArr,bArr,isB,conflicts){
  var lm=syncIndex(lArr),rm=syncIndex(rArr),bm=syncIndex(bArr),ids={},out=[];
  (lArr||[]).forEach(function(r){ids[r.id]=1});
  (rArr||[]).forEach(function(r){ids[r.id]=1});
  for(var id in ids){if(!Object.prototype.hasOwnProperty.call(ids,id))continue;
    var l=lm[id],r=rm[id],b=bm[id];
    if(l&&!r){out.push(l);continue}
    if(r&&!l){out.push(r);continue}
    if(!l||!r)continue;
    // 墓碑粘滞：任一侧已删除 → 删除不回生（验收：一端删除不被另一端复活）
    if(l.deletedAt||r.deletedAt){
      out.push((l.deletedAt&&r.deletedAt)?syncNewer(l,r):(l.deletedAt?l:r));
      continue;
    }
    if(!isB){out.push(syncNewer(l,r));continue}   // A 型：静默新者胜
    var bt=b?(Number(b.updatedAt)||0):null;
    if(bt===null){out.push(syncEq(l,r)?l:syncNewer(l,r));continue}   // 无共同祖先：无法判向，静默取新
    var lc=((Number(l.updatedAt)||0)>bt),rc=((Number(r.updatedAt)||0)>bt);
    if(lc&&rc&&!syncEq(l,r)){
      conflicts.push({path:path,id:id,local:l,remote:r,base:b||null});
      out.push(l);                                 // 先放本端；用户三选一后再覆盖
      continue;
    }
    if(lc&&!rc){out.push(l);continue}
    if(rc&&!lc){out.push(r);continue}
    out.push(l);
  }
  return out;
}
function syncMerge(base,local,remote){
  var res={doc:syncCopy(local)||local,conflicts:[],notes:[]};
  var out=res.doc;
  // D 结构型：settings 整份覆盖（能判向判向；判不了以云端为准——拉取语义）
  var bS=base?base.settings:null,lS=local.settings,rS=remote.settings;
  if(!syncEq(lS,rS)){
    if(bS&&syncEq(lS,bS))out.settings=rS;
    else if(bS&&syncEq(rS,bS))res.notes.push('设置以本机为准（云端未改）');
    else if(!bS)out.settings=rS;
    else{out.settings=rS;res.notes.push('设置两端都改过：已按云端覆盖')}
  }
  if(remote&&remote.version!=null&&(out.version==null||remote.version>out.version))out.version=remote.version;
  Object.keys(STRUCT.groups).forEach(function(g){
    if(!out[g])out[g]={};
    STRUCT.groups[g].forEach(function(ds){
      var p=g+'/'+ds,t=SYNC_TYPES[p];
      if(!t)return;
      out[g][ds]=syncMergeList(p,local[g]?local[g][ds]:null,remote[g]?remote[g][ds]:null,
        base&&base[g]?base[g][ds]:null,t==='B',res.conflicts);
    });
  });
  return res;   // ⚠️ 原顶层数组（lists）合并分支随 memo 数据集删除而移除，见 SYNC_TYPES 上方注释
}
function syncArrByPath(doc,path){
  if(path.indexOf('/')<0){if(!doc[path])doc[path]=[];return doc[path]}
  var ps=path.split('/');
  if(!doc[ps[0]])doc[ps[0]]={};
  if(!doc[ps[0]][ps[1]])doc[ps[0]][ps[1]]=[];
  return doc[ps[0]][ps[1]];
}
function syncApplyChoices(merged,choices){
  merged.conflicts.forEach(function(cf){
    var arr=syncArrByPath(merged.doc,cf.path),i=-1;
    for(var ix=0;ix<arr.length;ix++){if(arr[ix].id===cf.id){i=ix;break}}
    var ch=choices[cf.path+'|'+cf.id]||'local';
    if(ch==='remote'){
      if(i>=0)arr[i]=cf.remote;
    } else if(ch==='both'){
      if(i>=0)arr[i]=cf.local;
      var cp=syncCopy(cf.remote)||cf.remote;
      cp.id=uid();cp.updatedAt=nowMs();
      var sds=SYNC_DSMAP[cf.path],tf=sds?(TITLE[sds]||null):null;
      if(tf&&cp[tf]!=null&&cp[tf]!=='')cp[tf]=String(cp[tf])+'（冲突副本）';
      arr.push(cp);
    } else {
      if(i>=0)arr[i]=cf.local;
    }
  });
}

// —— 快照与撤销（合并/采用云端前先快照本机；「撤销」恢复快照）——
function syncSnapshotUndo(){
  syncState.undo={doc:syncCopy(data),
    meta:{rev:syncMeta.rev,base:syncCopy(syncMeta.base),dirty:syncMeta.dirty}};
}
function syncRestoreUndo(){
  var u=syncState.undo;if(!u)return;
  data=normalize(u.doc);
  scheduleSave();                      // 先触发保存（会顺带把 dirty 置位），再按快照覆盖元数据
  syncMeta.rev=u.meta.rev;syncMeta.base=u.meta.base;syncMeta.dirty=u.meta.dirty;
  syncState.undo=null;saveSyncMeta();refreshAll();
  toast('已撤销上次合并');
}
// 本机是否仍为「未动过的初始示例」（所有记录带 sample 标记 → 可静默采用云端）
function syncIsPristine(){
  var pristine=true,any=false;
  STRUCT.lists.forEach(function(k){(data[k]||[]).forEach(function(r){any=true;if(!r.sample)pristine=false})});
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(ds){(data[g][ds]||[]).forEach(function(r){any=true;if(!r.sample)pristine=false})});
  });
  return !any||pristine;
}
function syncFmtTs(ts){
  var n=Number(ts)||0;if(!n)return '未知时间';
  var d=new Date(n);
  function z(x){return (x<10?'0':'')+x}
  return (d.getMonth()+1)+'月'+d.getDate()+'日 '+z(d.getHours())+':'+z(d.getMinutes());
}
function syncCommitMerge(merged,row,choices){
  if(choices)syncApplyChoices(merged,choices);
  syncSnapshotUndo();
  data=normalize(merged.doc);
  syncMeta.rev=row.rev;
  syncMeta.base=row.doc;          // 云端本次版本成为新的共同祖先（合并结果稍后自动回传）
  syncMeta.dirty=true;
  saveSyncMeta();
  scheduleSave();refreshAll();syncStatusUI();
  toast('已合并云端数据（可撤销）');
  syncDebouncePush(800);
  return {ok:true,msg:'已合并'};
}
function syncAdoptRemote(row){
  syncSnapshotUndo();
  data=normalize(row.doc);
  scheduleSave();                      // 先触发保存（会顺带把 dirty 置位），再按"已采用"覆盖元数据
  syncMeta.rev=row.rev;syncMeta.base=row.doc;syncMeta.dirty=false;syncMeta.lastSyncAt=Date.now();
  saveSyncMeta();refreshAll();syncStatusUI();
  toast('已采用云端数据（可撤销）');
  return {ok:true,msg:'已采用云端'};
}
function syncPullMerge(opts){
  opts=opts||{};
  if(!syncOnline())return Promise.resolve({ok:false,msg:'本地文件模式：同步不可用'});
  syncState.busy=true;
  return ensureCloud().then(function(c){
    if(!c){syncState.busy=false;if(opts.manual)toast('云服务未开通');return {ok:false,msg:'未开通'}}
    return syncFetchSession().then(function(s){
      if(!s){syncState.busy=false;if(opts.manual)toast('请先登录');return {ok:false,msg:'未登录'}}
      return cloudGetDoc(c).then(function(row){
        if(!row||!row.doc){syncState.busy=false;return syncPush(opts)}   // 云端没数据 → 改推送
        // 首次同步（本机无共同祖先）且云端已有数据 → 先定基
        if(syncMeta.base===null&&syncMeta.rev===0){
          if(syncIsPristine()){syncState.busy=false;return syncAdoptRemote(row)}
          if(!syncMeta.firstDeclined){
            syncState.firstPull={row:row};
            ui.modal={type:'syncfirst'};renderModal();refreshAll();
            syncState.busy=false;
            return {ok:true,msg:'待选择'};
          }
        }
        if(row.rev===syncMeta.rev&&!syncMeta.dirty){syncState.busy=false;return {ok:true,msg:'已是最新'}}
        var merged=syncMerge(syncMeta.base,data,row.doc);
        if(merged.conflicts.length){
          syncState.mergePending={merged:merged,row:row};
          ui.modal={type:'syncconflict'};renderModal();refreshAll();
          syncState.busy=false;
          return {ok:true,msg:'有 '+merged.conflicts.length+' 处冲突待选择'};
        }
        syncState.busy=false;
        return syncCommitMerge(merged,row);
      })['catch'](function(){syncState.busy=false;if(opts.manual)toast('网络不可用，稍后再试');return {ok:false,msg:'网络不可用'}});
    });
  });
}
function syncPush(opts){
  opts=opts||{};
  if(!syncOnline())return Promise.resolve({ok:false,msg:'本地文件模式：同步不可用'});
  syncState.busy=true;
  return ensureCloud().then(function(c){
    if(!c){syncState.busy=false;return {ok:false,msg:'未开通'}}
    return syncFetchSession().then(function(s){
      if(!s){syncState.busy=false;return {ok:false,msg:'未登录'}}
      var att=0;
      function attempt(){
        att++;
        return cloudGetDoc(c).then(function(row){
          if(!row){
            return cloudInsert(c,data,1).then(function(){
              syncMeta.rev=1;syncMeta.base=syncCopy(data);syncMeta.dirty=false;syncMeta.lastSyncAt=Date.now();
              saveSyncMeta();syncStatusUI();syncState.busy=false;
              return {ok:true,msg:'已上传（首次建立）'};
            })['catch'](function(){
              if(att<3)return attempt();
              syncState.busy=false;
              return {ok:false,msg:'上传失败，稍后再试'};
            });
          }
          if(row.rev!==syncMeta.rev){
            // 云端已被另一台设备更新 → 先拉合并（合并路径自会安排回传）
            syncState.busy=false;
            return syncPullMerge({auto:true}).then(function(r){
              return {ok:false,msg:'云端有新数据：'+(r&&r.msg||'已合并，稍后自动重传')};
            });
          }
          return cloudCas(c,data,row.rev).then(function(okRows){
            if(!okRows){if(att<3)return attempt();syncState.busy=false;return {ok:false,msg:'同步冲突，稍后再试'}}
            syncMeta.rev=row.rev+1;syncMeta.base=syncCopy(data);syncMeta.dirty=false;syncMeta.lastSyncAt=Date.now();
            saveSyncMeta();syncStatusUI();syncState.busy=false;
            return {ok:true,msg:'已同步到云端'};
          })['catch'](function(){if(att<3)return attempt();syncState.busy=false;return {ok:false,msg:'网络不可用，稍后再试'}});
        })['catch'](function(){syncState.busy=false;return {ok:false,msg:'网络不可用，稍后再试'}});
      }
      return attempt();
    });
  });
}
// 开机自动（不阻塞启动、失败静默）：拉会话 → 拉合并（必要时弹冲突/首并）→ 脏则回传
function syncAutoRun(){
  if(!syncUsable())return;
  syncFetchSession().then(function(s){
    if(!s)return;
    syncPullMerge({auto:true}).then(function(){
      if(syncMeta.dirty&&syncState.session&&!syncState.mergePending&&!syncState.firstPull)syncDebouncePush(1500);
    });
  })['catch'](function(){});
}

// —— 同步区 UI（设置页「数据文件」内 + 冲突/首并弹窗）——
function syncCountDoc(doc){
  var n=0;
  try{
    STRUCT.lists.forEach(function(k){n+=(doc[k]||[]).length});
    Object.keys(STRUCT.groups).forEach(function(g){
      STRUCT.groups[g].forEach(function(ds){n+=((doc[g]||{})[ds]||[]).length});
    });
  }catch(e){note('sync.count')}
  return n;
}
function syncSectionHTML(){
  var h='<section class="sec-card" style="margin-top:16px">'
    +'<div class="sec-head"><div class="sec-tx"><h3>云同步</h3><p>手机 ⇄ 电脑一份数据（登录后自动同步）</p></div></div>'
    +'<div class="sec-body">';
  if(!syncOnline()){
    h+='<p class="hint">当前以<b>本地文件</b>方式打开，云同步仅在在线地址（https）可用。<br>'
      +'本机数据不受影响；在在线地址打开本应用后，这里会出现邮箱登录与同步按钮。</p>';
  } else if(!syncConfigured()){
    h+='<p class="hint">云服务尚未开通：数据仍双份保存在本机（数据文件 + 浏览器存储）。<br>'
      +'开通后此处会出现邮箱登录与同步按钮，两台设备即可共用同一份数据。</p>'
      +'<div class="row" style="margin-top:8px"><button class="nt-tb" data-act="syncretry">重新检测开通状态</button></div>';
  } else if(!syncState.session){
    h+='<div class="row">邮箱 <input class="nt-tsel" id="syncEmail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" style="max-width:220px" value="'+esc(syncState.formEmail||'')+'">'
      +'<button class="nt-tb" data-act="syncsend">获取验证码</button></div>';
    h+='<div class="row" style="margin-top:8px">验证码 <input class="nt-tsel" id="syncCode" inputmode="numeric" maxlength="6" placeholder="邮箱验证码" style="max-width:120px" value="'+esc(syncState.formCode||'')+'">'
      +'<button class="nt-new" data-act="syncverify">登录 / 注册</button></div>';
    h+='<p class="hint" style="margin-top:8px">'+esc((syncState.sdk==='unavailable')
      ? '同步组件加载失败（各 CDN 均不可达）：本机数据不受影响。检查网络后点下方重新检测。'
      : (syncState.lastMsg||'同一邮箱＝同一个人的数据；新邮箱首次登录即注册。'))+'</p>';
    if(syncState.sdk==='unavailable'){
      h+='<div class="row" style="margin-top:8px"><button class="nt-tb" data-act="syncretry">重新检测同步组件</button></div>';
    }
  } else {
    h+='<div class="row"><span class="pill">已登录 '+esc(syncMask(syncState.user))+'</span>'
      +'<button class="nt-new" data-act="syncnow">立即同步</button>'
      +'<button class="nt-tb" data-act="syncout">退出登录</button>'
      +(syncState.undo?'<button class="nt-tb" data-act="syncundone">撤销上次合并</button>':'')+'</div>';
    h+='<p class="hint" style="margin-top:8px">'+esc(syncStatusText())+'</p>';
  }
  h+='</div></section>';
  return h;
}
function syncConflictHTML(){
  var cfs=(syncState.mergePending&&syncState.mergePending.merged.conflicts)||[];
  var h='<p class="hint">下列记录在云端与本机都被改过。逐条选择保留哪一边（默认：本端）。'
    +'选「两个都留」时，云端版本会以「冲突副本」存入。</p>';
  cfs.forEach(function(cf,ix){
    var sds=SYNC_DSMAP[cf.path]||'';
    var label=(SCHEMA[sds]&&SCHEMA[sds].label)||sds||cf.path;
    var title=sds?(recTitle(sds,cf.local)||'未命名'):'记录';
    h+='<div class="sync-cf"><div class="sync-cf-t"><b>'+esc(label)+'</b> · '+esc(cut(String(title),46))+'</div>'
      +'<label><input type="radio" name="syncCf'+ix+'" value="local" checked> 用本端（'+esc(syncFmtTs(cf.local.updatedAt))+'）</label>'
      +'<label><input type="radio" name="syncCf'+ix+'" value="remote"> 用云端（'+esc(syncFmtTs(cf.remote.updatedAt))+'）</label>'
      +'<label><input type="radio" name="syncCf'+ix+'" value="both"> 两个都留（云端版本存为「冲突副本」）</label>'
      +'</div>';
  });
  var footer='<button class="nt-tb" data-act="synccfcancel">取消（暂不同步）</button><span class="sp"></span>'
    +'<button class="nt-new" data-act="synccfapply">应用合并</button>';
  return modalFrame({title:'同步冲突：留哪一边？',desc:'共 '+cfs.length+' 处（两端都改过这些记录）',wide:true,body:h,footer:footer});
}
function syncFirstHTML(){
  var row=syncState.firstPull&&syncState.firstPull.row;
  var n=row?syncCountDoc(row.doc):0;
  var h='<p class="hint">云端已有数据（版本 '+esc(String(row?row.rev:0))+' · 约 '+n+' 条记录），而本机也有自己的数据。</p>'
    +'<p class="hint">· <b>采用云端</b>：用云端数据替换本机（本机当前数据会先做快照，可撤销）<br>'
    +'· <b>合并两边</b>：按 id 并集合并，内容/收集类记录两边都保留</p>';
  var footer='<button class="nt-tb" data-act="syncfirstcancel">暂不处理</button><span class="sp"></span>'
    +'<button class="nt-tb" data-act="syncfirstmerge">合并两边</button>'
    +'<button class="nt-new" data-act="syncfirsttake">采用云端数据</button>';
  return modalFrame({title:'首次同步：云端已有数据',desc:'选择本机与云端的首建关系',wide:true,body:h,footer:footer});
}

// —— 最小数据访问口（同步会**整体替换 data 引用**；对外读取一律走这里拿最新引用）——
function syncDataGet(){return data}
function syncDataSet(o){data=normalize(o);scheduleSave();refreshAll();syncStatusUI()}

