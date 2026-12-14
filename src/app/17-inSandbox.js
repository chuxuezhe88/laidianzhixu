// ===== 【2026-10-31·内嵌预览（iframe 沙箱）】文件选择器禁用的兜底 =====
// 事故背景：本文件被放进 WorkBuddy 预览面板（<iframe sandbox>）后，点「选择数据文件」就报
//   "Failed to execute 'showSaveFilePicker' on 'Window': Sandboxed documents aren't
//    allowed to show a file picker."
// 两个容易踩空的点：
//   ① 这是 Promise 的**异步拒绝**（SecurityError），不是同步抛错 —— 所以 HAS_FS
//      （只判断 API 是否存在）永远为真，按钮照常渲染，点了才炸；
//   ② 同一环境下 <a download> 也可能被静默拦截（取决于 sandbox 有没有 allow-downloads），
//      因此旧的 exportJSON() 降级路径在沙箱里**同样不可靠**，用户实际拿不出数据。
// 结论：不能靠「藏按钮」修，必须给一条纯文本的进出通道（见 openJsonPanel）。
function inSandbox(){
  // 只比较 window.self 与 window.top 的**引用**，不读顶层窗口的任何属性（document /
  // location 之类跨域访问会抛 SecurityError），比较引用则永远安全。
  // 判为真的含义：本页跑在某个子框架里（内嵌预览）；判不出来时按「是」处理更安全，
  // 因为文本面板在顶层窗口里同样能用，而选择器在沙箱里必炸。
  try{return window.self!==window.top}catch(e){return true}
}
// 文件选择器失败的三种口径，处理方式完全不同，必须先归类再动手。
//   abort   = 用户自己点了取消 → 必须**静默**（弹「连接失败」等于把取消说成故障）
//   sandbox = 沙箱/内嵌预览禁止弹选择器 → 改走文本中转面板兜底
//   other   = 其余真错误 → 中文前缀 + 原始 message（便于排查，不丢原始信息）
function fsErrInfo(e){
  var name=(e&&e.name)?String(e.name):'';
  var message=(e&&e.message)?String(e.message):String(e==null?'':e);
  // abort 的 msg 刻意给个**非空**值：本函数是公开契约，不能靠调用方「记得先 return」保命。
  // 万一哪个调用点漏判/调换了分支顺序，也只会弹一句「已取消」，而不是用空串把用户刚看到的
  // 提示洗掉（QA 实测过 toast('') 会把文案清成 ""）。
  if(name==='AbortError')return {kind:'abort',msg:'已取消'};
  // ⚠️【实测校正·别再按旧注释理解】真实沙箱场景里，真正兜住 SecurityError 的是下面的
  //   inFrame（子框架判断），**不是**这两条正则：QA 把 /cross.?origin/i 整条删掉后，
  //   真实 sandbox iframe 的断言照样全绿。
  //   两条正则的真实分工：
  //     · /sandbox/i       —— 「sandbox 且没给 allow-same-origin」时的精确文案，命中即沙箱；
  //     · /cross.?origin/i —— 只对「**顶层窗口**收到 cross-origin 文案」这种现实中不存在的
  //                           组合起作用（真实跨域子框架里 inFrame 已经兜住了，正则可有可无）。
  //   保留它无害，但**不能**再拿它当「沙箱能被兜住」的论据（本项目被过时注释坑过一次）。
  if(name==='SecurityError'){
    if(/sandbox/i.test(message)||/cross.?origin/i.test(message)){
      return {kind:'sandbox',msg:'当前页面在内嵌预览里，浏览器禁止弹出文件选择器'};
    }
    // typeof 守卫：本函数要能被单独抽出来做行为重放（测试里不带 inSandbox 也能跑）。
    var inFrame=(typeof inSandbox==='function')?inSandbox():true;
    if(inFrame)return {kind:'sandbox',msg:'当前页面在内嵌预览里，浏览器禁止弹出文件选择器'};
  }
  return {kind:'other',msg:'无法打开文件选择器：'+message};
}
// 三个文件入口共用的失败处理（mode 决定兜底面板是导出还是导入：
// 连接/打开 = 'in'（把数据弄进来），备份 = 'out'（把数据拿出去））。
// 结构刻意写成「按 kind 显式分支、每个分支各自 return」：不依赖「先 return abort、剩下的
// 自然落到 other」这种隐式顺序。契约变了、顺序被调换时也只会弹错文案，绝不会静默失效。
function fsErrRoute(mode,e){
  var info=fsErrInfo(e);
  if(info.kind==='abort'){
    // 用户点了取消：什么都不做（不弹提示、不开面板）
    return;
  }
  if(info.kind==='sandbox'){
    toast('当前页面在内嵌预览里，浏览器禁止弹出文件选择器；已为你打开「数据中转」面板');
    openJsonPanel(mode);
    return;
  }
  // other（以及任何将来新增的未知 kind）：只弹归类好的中文文案，绝不开面板。
  toast(info.msg||'无法打开文件选择器');
}

function tryReconnect(){
  try{
    idbGet('fileHandle').then(function(h){
      if(!h||!h.queryPermission)return;
      h.queryPermission({mode:'readwrite'}).then(function(p){
        if(p==='granted'){
          store.handle=h;store.mode='file';store.path=h.name;
          h.getFile().then(function(f){return f.text()}).then(function(txt){
            if(txt&&txt.trim()){data=normalize(JSON.parse(txt));}
          }).catch(function(e){pushErr('reconnect.file',e)}).then(function(){refreshAll();doSave()});
        }else{
          store.pending=h;statusUI();
        }
      }).catch(function(e){pushErr('reconnect.perm',e)});
    }).catch(function(e){pushErr('reconnect.idb',e)});
  }catch(e){pushErr('reconnect.boot',e)}
}
function reconnectFile(){
  var h=store.pending;if(!h)return;
  h.requestPermission({mode:'readwrite'}).then(function(p){
    if(p!=='granted'){toast('未获得文件访问权限');return}
    store.handle=h;store.mode='file';store.path=h.name;store.pending=null;
    h.getFile().then(function(f){return f.text()}).then(function(txt){
      if(txt&&txt.trim()){data=normalize(JSON.parse(txt));}
      statusUI();refreshAll();doSave();toast('已恢复连接数据文件');
    }).catch(function(){toast('读取文件失败')});
  }).catch(function(){toast('恢复连接失败，请重新选择数据文件')});
}
function pickDataFile(){
  // 【v87·入口合并】原「连接数据文件」+「打开已有文件」合成一个入口。
  //   为什么能合：FSA 没有「选择或创建」的统一 API，但 showSaveFilePicker 天然两用 ——
  //   输一个新文件名就是新建（浏览器当场落一个 0 字节文件），选中已有文件就是打开（浏览器先问「要替换吗」）。
  //   ⚠️ 铁律：**先 getFile() 读原内容，再 createWritable()**。截断只发生在 createWritable，
  //      读在它之前 → 用户的旧数据绝不会因为「误点连接」被静默抹掉（这正是老 connectNewFile 的隐患：
  //      它不读原文件，直接 doSave() 覆盖）。
  //   ⚠️ 宿主模式（M1）直接早退：数据文件由桌面壳固定在 %APPDATA%，这里换文件会把 doSave
  //      的宿主分支带歪（store.mode 一旦变成 file，写入就不再走 writeDoc）。
  if(nativeFileImport())return;
  if(store.mode==='host'){
    toast(HOST.path?('桌面版的数据文件固定在 '+HOST.path+'，不在这里换'):'桌面版的数据文件由应用管理，不在这里换');
    return;
  }
  // 【2026-10-31·入口口径统一】!HAS_FS 原本只有一句「请用 Edge 或 Chrome」——诚实但没用：
  // 沙箱预览 + 无 FS API（Firefox / Safari / API 被策略禁用）时用户照样拿不出数据，而同一环境
  // 下「导出」已改走文本面板 → 三个按钮三种反应。这里只在**沙箱**分支改道，非沙箱的旧
  // 行为（含下面那句原文案）一模一样。
  // 沙箱分支的提示与 fsErrRoute 的沙箱分支**逐字一致**：同一根因只允许有一套说法，日后改文案
  // 一处改完全站一致；否则「点了没反应」和「先说原因再开面板」会变成两种体验。
  if(!HAS_FS){
    if(inSandbox()){
      toast('当前页面在内嵌预览里，浏览器禁止弹出文件选择器；已为你打开「数据中转」面板');
      openJsonPanel('in');
      return;
    }
    toast('当前浏览器不支持写入本地文件，请用 Edge 或 Chrome 打开');return;
  }
  window.showSaveFilePicker({suggestedName:'来点秩序-数据.json',types:FS_TYPES}).then(function(h){
    // 先读。读失败**不能**一律当新文件 —— 否则会把一个读不出来的文件静默覆盖掉
    return h.getFile().then(function(f){return f.text()}).catch(function(e1){
      if(e1&&e1.name==='NotFoundError')return '';   // 浏览器尚未落盘的新文件，按空文件处理
      throw e1;                                     // 其余读失败交给 fsErrRoute，绝不当新文件
    }).then(function(txt){return {h:h,txt:String(txt||'')}});
  }).then(function(r){
    var h=r.h,txt=r.txt,obj=null,shape=false,replaced=false;
    if(txt.replace(/\s+/g,'')){
      try{obj=JSON.parse(txt)}catch(e2){obj=null}
      shape=looksLikeDataDoc(obj);          // 只认 STRUCT 顶层键：老数据缺字段也算合法
      if(shape){
        if(!confirm('这个文件里已经有数据。\n继续会用它的内容替换你当前正在编辑的数据，确定吗？'))return null;
        data=normalize(unwrapExportDoc(obj).data);replaced=true;
      }else{
        // 有内容但不像本应用数据：不静默毁掉它，问一次再当新文件用
        if(!confirm('这个文件里有内容，但不像本应用的数据。\n继续会用当前数据覆盖它，确定吗？'))return null;
      }
    }
    store.handle=h;store.mode='file';store.path=h.name;store.pending=null;
    return idbSet('fileHandle',h).then(function(){return doSave()});
  }).then(function(done){
    if(done===null)return;   // 确认框里点了取消：data 与 store 一个字节都没动
    refreshAll();
    toast(replaced?'已从文件载入数据':'已连接数据文件，之后会自动保存');
  }).catch(function(e){fsErrRoute('in',e)});
}
function nativeFileBridge(){
  try{var h=window.WBWidget;return (h&&typeof h.pickJson==='function'&&typeof h.saveJson==='function')?h:null}catch(e){return null}
}
function nativeFileExport(){
  var b=nativeFileBridge();if(!b)return false;
  window.__wbFileCb=function(ok,text,reason){
    if(ok){toast('已导出到所选文件');return}
    if(reason==='canceled')toast('已取消导出');
    else if(reason==='write')toast('写入文件失败，原文件可能未改动，请重试');
    else if(reason==='picker')toast('无法打开保存选择器');
    else toast('导出失败，请重试');
  };
  try{b.saveJson('来点秩序-'+todayStr()+'.json',exportDocText(),'__wbFileCb')}catch(e){toast('导出失败：'+((e&&e.message)||e));return true}
  return true;
}
function nativeFileImport(){
  var b=nativeFileBridge();if(!b)return false;
  window.__wbFileCb=function(ok,text,reason){
    if(!ok){
      if(reason==='empty')toast('文件为空，现有数据未改动');
      else if(reason==='too_large')toast('文件过大（上限 32MB），现有数据未改动');
      else if(reason==='read')toast('读取文件失败，现有数据未改动');
      else if(reason==='picker')toast('无法打开文件选择器');
      else if(reason==='canceled')toast('已取消导入');
      else toast('导入失败，现有数据未改动');
      return;
    }
    var obj=null;try{obj=JSON.parse(String(text||''))}catch(e){toast('文件不是有效的数据 JSON，现有数据未改动');return}
    var u=unwrapExportDoc(obj);
    if(u.error){toast('这个导出文件版本过新，当前软件无法导入；现有数据未改动');return}
    if(!looksLikeDataDoc(obj)){toast('这个文件不像本应用的数据，现有数据未改动');return}
    stageImport(obj,'Android 文件',String(text||''));
  };
  try{b.pickJson('__wbFileCb')}catch(e){toast('无法打开文件选择器：'+((e&&e.message)||e));return true}
  return true;
}
function exportJSON(){
  if(nativeFileExport())return;
  // 【M2】宿主模式：<a download> 在 WebView2 里会被静默忽略，必须换成系统能力
  if(store.mode==='host'&&HOST.bridge&&HOST.bridge.saveText){
    HOST.bridge.saveText('来点秩序-'+todayStr()+'.json',exportDocText())
      .then(function(fp){
        if(!fp){toast('已取消导出');return}
        HOST.lastExport=fp;
        toast('已导出到 '+fp);
      })
      .catch(function(err){
        toast('导出失败：'+(err&&err.message||err));
        openJsonPanel('out');
      });
    return;
  }
  // 【v87】以前这里无条件 toast「已导出 JSON 文件」—— 在 <a download> 被拦的环境里就是**谎报成功**。
  //   防「被拦」不能在本函数里一刀切早退：文本面板的「下载文件」(jsondl) 就是「明知可能被拦也试一次
  //   + 提示用全选复制」的诚实出口，拦掉它等于砍掉最后一条退路（sandbox_probe ⑦b 实测红过）。
  //   所以改道放在**入口**：data-act="export" 在沙箱里改道面板，顶栏 #btnBackup2 走带判断的包装。
  // 浏览器路径：<a download> 被拦时不会抛错，try/catch 只是兜底（Blob 创建失败等）。
  try{
    var blob=new Blob([exportDocText()],{type:'application/json'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='来点秩序-'+todayStr()+'.json';
    document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1000);
    toast('已导出 JSON 文件');
  }catch(e){
    toast('导出失败，已为你打开「数据中转」面板');
    openJsonPanel('out');
  }
}
// 【v87】顶栏导出按钮（#btnBackup2）的入口函数：
//   沙箱里 <a download> 可能被静默拦截（取决于 sandbox 有没有 allow-downloads）→ 先改道文本面板。
//   不把这段判断塞进 exportJSON：文本面板的「下载文件」要能真的试一次下载（它自会提示可能被拦）。
function backupClick(){
  if(inSandbox()){openJsonPanel('out');return}
  exportJSON();
}
// 文件导入统一入口。
//   strict=true 只给**拖放**用：多一道 looksLikeDataDoc 形状守卫。
//   ⚠️ 为什么两条路不一致：<input type=file> 是既有路径，looksLikeDataDoc 的不对称已记录在
//      该函数头注释里，不在本次改；但「把文件拖到窗口上」比「点按钮选文件」更容易误触，
//      所以新增入口从严 —— 宁可拒掉一个可疑文件，也不要静默把数据清空。
// ===== 【P0-B】导入两段式：先算（stage）→ 人确认 → 再落（apply）=====
// 旧行为：解析成功就 data=normalize(obj) 并落盘，无预览、无快照 —— 导错一次就回不了头。
// 现在：stageImport 只算不写（算出条数变化 + 将被白名单丢弃的字段），applyImport 落地前留快照。
function stageImport(obj,source,draft){
  var u=unwrapExportDoc(obj);
  if(u.error){toast('这个导出文件版本过新，当前软件无法导入；现有数据未改动');return false}
  obj=u.data;
  if(!obj||typeof obj!=='object'){toast('这份内容不是数据对象，未导入');return false}
  var rep=normalizeReport(obj);
  var rows=[];
  Object.keys(STRUCT.groups).forEach(function(g){
    STRUCT.groups[g].forEach(function(kk){
      var ds=(typeof SYNC_DSMAP!=='undefined'&&SYNC_DSMAP[g+'/'+kk])||kk;
      var b=((data[g]||{})[kk]||[]).length,a=((rep.doc[g]||{})[kk]||[]).length;
      if(b!==a)rows.push({label:(SECT2[ds]||ds),before:b,after:a});
    });
  });
  STRUCT.lists.forEach(function(k){
    var b=(data[k]||[]).length,a=(rep.doc[k]||[]).length;
    if(b!==a)rows.push({label:'顶层 '+k,before:b,after:a});
  });
  ui.impPending={doc:rep.doc,rows:rows,dropped:rep.dropped,source:source||'',draft:(draft==null?'':draft)};
  openModal({type:'imp',title:'导入预览',wide:true,
    desc:'合并会保留现有记录并加入导入记录；覆盖会替换全部数据。两种方式都会先留一份快照，可在「设置 → 诊断」回滚',
    body:impBodyHTML(),footer:impFooterHTML()});
  return true;
}
function impBodyHTML(){
  var p=ui.impPending||{rows:[],dropped:[]};
  var h='<p class="hint" style="margin:0 0 10px">来源：'+esc(p.source||'未知')+'</p>';
  if(p.rows.length){
    h+='<div style="display:grid;gap:2px">'+p.rows.map(function(r){
      return '<div style="display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--bd);padding:4px 0">'
        +'<span>'+esc(r.label)+'</span><b>'+r.before+' → '+r.after+'</b></div>';
    }).join('')+'</div>';
  } else {
    h+='<p class="hint">条数没有变化（可能只是字段内容不同）</p>';
  }
  if(p.dropped.length){
    h+='<div style="margin-top:14px"><b style="color:var(--amber)">这版软件不认识以下字段，导入会丢弃：</b>'
      +'<ul style="margin:6px 0 0 18px;line-height:1.7">'
      +p.dropped.slice(0,12).map(function(d){return '<li>'+esc(d.path)+'（'+d.n+' 条）</li>'}).join('')
      +(p.dropped.length>12?('<li>…共 '+p.dropped.length+' 项</li>'):'')
      +'</ul></div>';
  }
  return h;
}
function impFooterHTML(){
  return '<button class="nt-tb" data-act="impcancel">取消</button>'
    +'<span class="sp"></span>'
    +'<button class="nt-tb" data-act="impmerge" style="border:1px solid var(--bd2);padding:5px 12px">合并导入</button>'
    +'<button class="nt-new" data-act="impok">覆盖导入</button>';
}
function mergeImportedDoc(inc){
  // 导入不是云同步：没有共同祖先，使用 updatedAt 较新者；本地设置保持不变。
  var res=syncMerge(null,data,inc);
  var out=res.doc;
  if(data&&data.settings)out.settings=syncCopy(data.settings)||data.settings;
  return out;
}
function applyImport(mode,opts){
  var p=ui.impPending;
  if(!p){closeModal();return false}
  var merge=(mode==='merge');
  // 覆盖是破坏性操作：预览之后再做一次明确确认；合并不替换现有数据，不额外弹。
  if(!merge&&!(opts&&opts.confirmed)){
    if(!confirm('覆盖导入会用文件内容替换当前全部数据。\n当前数据会先留一份快照，确定继续吗？'))return false;
  }
  // 备份失败必须中止：没有可回退快照时不允许改数据。
  var s=snapWrite(merge?'import-merge':'import-overwrite');
  if(!s.ok){
    toast('导入前的数据备份失败（'+s.err+'），已中止；现有数据未改动');
    return false;
  }
  var next=null;
  try{
    next=normalize(merge?mergeImportedDoc(p.doc):p.doc);
  }catch(e){
    pushErr('import.normalize',e);
    toast('导入数据无法整理，已中止；现有数据未改动');
    return false;
  }
  data=next;
  ui.impPending=null;
  scheduleSave();refreshAll();closeModal();
  var what=merge?'已合并导入':'已覆盖导入';
  toast(what+'（导入前的数据已留快照，可在「设置 → 诊断」回滚）');
  return true;
}
function cancelImport(){
  var p=ui.impPending;
  ui.impPending=null;
  // 从文本面板进来的：把粘贴的内容塞回文本框，别让用户重新粘一次
  if(p&&p.source==='粘贴文本'&&p.draft){
    openJsonPanel('in');
    var ta=$('#jsonIOText');
    if(ta&&!ta.value)ta.value=p.draft;
    return;
  }
  closeModal();
}
function importDataFromFile(f,strict){
  if(!f)return;
  var rd=new FileReader();
  rd.onload=function(){
    var obj=null;
    try{obj=JSON.parse(rd.result)}catch(err){pushErr('import.parse',err,f&&f.name);toast('文件格式不对，导入失败');return}
    if(strict&&!looksLikeDataDoc(obj)){toast('这个文件不像本应用的数据，现有数据未改动');return}
    // 【P0-B】不再直接改数据：先进预览（条数变化 + 将丢弃字段）
    stageImport(obj,'文件 '+((f&&f.name)||''),'');
  };
  rd.readAsText(f);
}
function importJSON(e){
  var f=e.target.files&&e.target.files[0];
  if(f)importDataFromFile(f,false);
  e.target.value='';
}

