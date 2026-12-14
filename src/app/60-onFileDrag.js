function onFileDrag(e){
  if(e.type!=='dragover'&&e.type!=='drop')return;
  if(!dtHasFiles(e.dataTransfer))return;
  e.preventDefault();
  if(e.type!=='drop'){
    try{e.dataTransfer.dropEffect='copy'}catch(err){note('dnd.effect')}
    return;
  }
  var f=e.dataTransfer.files&&e.dataTransfer.files[0];
  if(!f)return;
  if(!/\.json$/i.test(f.name||'')){toast('只支持 .json 数据文件');return}
  importDataFromFile(f,true);
}
// ===== 【P3-A】动作分派 =====
// 从 onClick 整块搬出来的（原来是 if(act){ 280 行 }）：onClick 现在只负责"找目标 + 分派"。
// ⚠️ 每个分支的 return 语义必须原样保留：不少分支靠提前 return 挡住后续的页面跳转。
//   p 是当前页（dprev/dnext/dtoday 用），id/ds/key 是 data-* 属性 —— 都在这里现算，
//   与搬走前完全一致（搬移由 tools/codemod-dispatch.mjs 完成，逐字节可复核）。
function dispatchAction(a,act){
  var id=act.getAttribute('data-id'),ds=act.getAttribute('data-ds'),key=act.getAttribute('data-key');
  var p=pageOf(ui.page);
  if(a==='done')return completeDue(key,id);
  if(a==='postpone')return postponeDue(key,id);
  if(a==='new')return (ds?newRecForDs(ds):newRec(curView()));
  // 【v94】记账五个 action（billnew/billsave/bmprev/bmnext/bmtoday）随模块删除

  if(a==='updcheck')return updateCheck(true);   // 【v107】关于页手动检查更新
  if(a==='quicknew')return newRecForDs(ds);
  if(a==='del')return delRec(ds,id);
  if(a==='open')return openRecord(ds,id);
  // 【v134】详情「关联」里的任务/习惯等行：显式入口，避免依赖 data-open 冒泡
  if(a==='relopen')return openRecord(ds,id);
  if(a==='rowexp'){
    // 【滴答一期】任务行展开/收起子行动（纯内存态；ui.expand 归键 '<ds>:<id>'）
    var ek=(act.getAttribute('data-ds')||'')+':'+id;
    ui.expand[ek]=!ui.expand[ek];
    return refreshAll();
  }
  if(a==='adv'){
    var kind=act.getAttribute('data-kind');
    var over=false;   // 【素质 v2】本次推进是否落在「当日超 8 番茄」的日期上（超限 → 不计分）
    if(kind==='idea'){var it=findById(data.media.ideas,id);if(it){var i=IDEA_STAGES.indexOf(it.stage||'灵感');if(i<IDEA_STAGES.length-1){it.stage=IDEA_STAGES[i+1];scheduleSave();refreshAll();toast('已推进到「'+it.stage+'」')}}}
    else if(kind==='level'){var lv=findById(data.level.items,id);if(lv){var nx=LEVEL_NEXT[lv.status||'plan'];if(nx){lv.status=nx;if(nx==='done'&&levelCompleteLink(lv))over=true;scheduleSave();refreshAll();
      toast(over?'今日已超 8 个番茄，本次完成不计分':'已推进到「'+labelOf('level','status',nx)+'」')}}}
    // 【2026-10-13】任务看板推进：待开始 → 进行中 → 已完成（链末端无 next，按钮本就不渲染，这里再兜一层）
    else if(kind==='task'){var tk=findById(data.dev.tasks,id);if(tk){var tn=TASK_NEXT[tk.status||'待开始'];if(tn){if(tn==='已完成'&&taskCompleteBlocked(tk))return;tk.status=tn;if(tn==='已完成'&&taskCompleteLink(tk))over=true;scheduleSave();refreshAll();
      toast(over?'今日已超 8 个番茄，本次完成不计分':'已推进到「'+tn+'」')}}}
    // 【第九批·第一回】行动看板推进：待办 → 推进中 → 已完成。
    // 【第九批·第二回·2026-10-16】推进到「已完成」改走 actionCompleteLink 统一入口（补完成日期 + 自动关联当日日报）。
    else if(kind==='action'){var ac=findById(data.dev.actions,id);if(ac){var an=ACTION_NEXT[ac.status||'待办'];if(an){ac.status=an;if(an==='已完成')actionCompleteLink(ac);scheduleSave();refreshAll();toast('已推进到「'+an+'」')}}}
    return;
  }
  if(a==='checkin')return checkinHabit(act.getAttribute('data-habit'));
  // 【v134】首页行动提醒
  if(a==='reminderopen')return reminderOpenUI();
  if(a==='reminderdismiss')return reminderDismissUI();
  if(a==='remindertest')return reminderTestUI();
  if(a==='reminderstatus'){reminderRefreshNativeStatus();return}
  // 【v115】习惯月历：翻月 / 点日期补或取消打卡
  if(a==='focusgran'){ui.focusGran=act.getAttribute('data-v')||'day';refreshAll();return}
  if(a==='hbprev'||a==='hbnext'){
    ui.hbMonth=addMonthsKey(ui.hbMonth||todayStr().slice(0,7),a==='hbnext'?1:-1);
    refreshAll();return;
  }
  if(a==='hbtoggle')return toggleHabitLog(act.getAttribute('data-habit'),act.getAttribute('data-date'));
  // 【v116】复盘摘要 → 追加到总结（不覆盖手写内容）
  if(a==='rdfill'){
    var rdDs=ui.sel?ui.sel.ds:(ui.modal&&ui.modal.ds),rdId=ui.sel?ui.sel.id:(ui.modal&&ui.modal.id);
    if(!rdDs||!rdId)return;
    var rdRec=findById(dsList(rdDs),rdId);
    if(!rdRec)return;
    var rdTxt=reviewDigestText(rdDs,rdRec);
    if(!rdTxt){toast('周期内没有可统计的内容');return}
    rdRec.summary=(rdRec.summary?String(rdRec.summary).replace(/\s+$/,'')+'\n\n':'')+rdTxt;
    touch(rdRec);scheduleSave();refreshAll();toast('已填入总结');return;
  }
  // 【第八批·第五回】番茄钟计时器动作（focus 页）
  if(a==='fcmode')return fcSetMode(act.getAttribute('data-m'));
  if(a==='fcstart')return fcStart();
  if(a==='fcpause')return fcPause();
  if(a==='fcfinish')return fcFinish();
  if(a==='fcreset')return fcReset();
  if(a==='tagtoggle'){
    if(!ui.sel)return;
    var rec=findById(dsList(ui.sel.ds),ui.sel.id);if(!rec)return;
    var tkey=act.getAttribute('data-key'),tid=act.getAttribute('data-tagid');
    if(!fieldWritable(ui.sel.ds,tkey))return;   // 【S2.5】手机端写权限（tags 字段级）
    var tarr=isArr(rec[tkey])?rec[tkey]:[];
    var ix=tarr.indexOf(tid);
    if(ix>=0)tarr.splice(ix,1);else tarr.push(tid);
    rec[tkey]=tarr;scheduleSave();refreshAll();return;
  }
  if(a==='search'){ui.modal={type:'search'};return renderModal()}
  if(a==='quick'){ui.modal={type:'quick'};return renderModal()}
  if(a==='gotorec')return gotoRecord(ds,id);
  if(a==='quickpick')return quickCreate(ds);
  if(a==='modalclose'||a==='modalcancel')return closeModal();
  if(a==='modalsave'){doSave();closeModal();toast('已保存');return}
  if(a==='modaldel')return modalDelete(ds,id);
  // 【P0-B/P0-C】导入预览 / 快照回滚 / 隔离副本导出 / 错误日志
  if(a==='impok')return applyImport('overwrite');
  if(a==='impmerge')return applyImport('merge');
  if(a==='impcancel')return cancelImport();
  if(a==='snaprestore')return snapRestore(act.getAttribute('data-key'));
  if(a==='restoreshadow')return nativeShadowRestore();
  if(a==='corruptexport')return exportCorrupt(act.getAttribute('data-key'));
  if(a==='errclear'){errClear();refreshAll();toast('错误日志已清空');return}
  if(a==='noteclear'){noteClear();refreshAll();toast('预期内失败计数已清零');return}
  // 【滴答二期】面板收尾：× 关闭；「完成」＝落盘 + 关闭（与 modalsave 同语义）
  if(a==='detailclose')return closeDetail();
  if(a==='detaildone'){doSave();closeDetail();toast('已保存');return}
  if(a==='reqadd'){
    if(!ui.sel)return;
    var ra=findById(dsList(ui.sel.ds),ui.sel.id);if(!ra)return;
    if(!fieldWritable(ui.sel.ds,key))return;   // 【S2.5】手机端写权限
    if(!isArr(ra[key]))ra[key]=[];
    ra[key].push({qualityId:'',threshold:0});
    scheduleSave();refreshAll();return;
  }
  if(a==='reqdel'){
    if(!ui.sel)return;
    var rd=findById(dsList(ui.sel.ds),ui.sel.id);if(!rd)return;
    if(!fieldWritable(ui.sel.ds,key))return;   // 【S2.5】手机端写权限
    if(!isArr(rd[key]))rd[key]=[];
    rd[key].splice(Number(act.getAttribute('data-idx')||0),1);
    scheduleSave();refreshAll();return;
  }
  if(a==='exitclose')return hideExit();
  if(a==='pickfile')return pickDataFile();
  if(a==='export')return inSandbox()?openJsonPanel('out'):exportJSON();
  if(a==='import'){if(nativeFileImport())return;return inSandbox()?openJsonPanel('in'):$('#fileInput').click()}
  // 【2026-10-31】数据中转面板（文本进出）：全选复制 / 下载文件 / 从文本载入
  if(a==='jsonsel')return jsonCopyText();
  if(a==='mfilter'){ui.mfilterOpen=!ui.mfilterOpen;refreshPage();return}
  if(a==='mfilterclose'){ui.mfilterOpen=false;refreshPage();return}
  if(a==='sideclose'){$('#nt').classList.remove('sideopen');return}
  if(a==='jsondl')return jsonDownload();
  if(a==='jsonload')return jsonLoadText();
  if(a==='clear')return clearAll();
  if(a==='resetdemo')return resetDemo();
  if(a==='factoryreset')return factoryReset();
  if(a==='captureadd')return captureSubmit();
  if(a==='inboxconvert')return inboxConvertUI(id,act.getAttribute('data-target'));
  if(a==='execdone')return completeNow(act.getAttribute('data-type'),id);
  if(a==='dayclose')return dayCloseFill();
  if(a==='trashrestore')return trashRestoreUI(act.getAttribute('data-ds'),id);
  if(a==='trashpurge')return trashPurgeUI(act.getAttribute('data-ds'),id);
  if(a==='trashclear')return trashClearUI();
  if(a==='trashcompact')return trashCompactUI();
  if(a==='diagcopy')return diagCopy();
  if(a==='snapdownload')return snapDownload(key);
  if(a==='clearsample')return clearSample();
  // 【E2】清理 90 天前的删除标记（墓碑）。只在「从未同步过」时暴露，理由见函数头注释。
  if(a==='compact')return compactTombstonesUI();
  // 【2026-10-28·偏好收敛】appear 切换分支已删除；当前只保留颜色切换
  // 【S2·云同步】登录 / 同步 / 冲突三选一 / 首并定基 / 撤销
  if(a==='syncsend'){
    var spEl=$('#syncEmail');
    // 防御：粘贴 / 自动填充不会触发 input 事件时，这里再从 DOM 补一次（v75）
    if(spEl&&spEl.value)syncState.formEmail=spEl.value;
    syncSendCode(syncState.formEmail||(spEl&&spEl.value)).then(function(r){syncState.lastMsg=r.msg;toast(r.msg);refreshAll()});
    return;
  }
  if(a==='syncverify'){
    var svEl=$('#syncCode');
    syncState.formCode=svEl?svEl.value:syncState.formCode;
    var svE=syncState.formEmail||(($('#syncEmail')||{}).value);
    syncVerify(svE,svEl&&svEl.value).then(function(r){syncState.lastMsg=r.msg;toast(r.msg);refreshAll();if(r.ok)syncAutoRun()});
    return;
  }
  if(a==='syncout'){syncSignOut().then(function(r){toast(r.msg||'已退出登录');refreshAll()});return}
  if(a==='syncnow'){
    if(syncState.busy){toast('正在同步…');return}
    syncPullMerge({manual:true}).then(function(r){
      if(r&&r.msg&&!syncState.mergePending&&!syncState.firstPull)toast(r.msg);
      refreshAll();
    });
    return;
  }
  if(a==='syncretry'){location.reload();return}
  if(a==='synccfapply'){
    var cfChoices={},cfList=(syncState.mergePending&&syncState.mergePending.merged.conflicts)||[];
    cfList.forEach(function(cf,ix){
      var el=document.querySelector('input[name="syncCf'+ix+'"]:checked');
      cfChoices[cf.path+'|'+cf.id]=el?el.value:'local';
    });
    var mp=syncState.mergePending;syncState.mergePending=null;
    if(mp)syncCommitMerge(mp.merged,mp.row,cfChoices);
    closeModal();refreshAll();
    return;
  }
  if(a==='synccfcancel'){syncState.mergePending=null;closeModal();toast('已取消（数据未改动）');return}
  if(a==='syncfirsttake'){var fr=syncState.firstPull;syncState.firstPull=null;if(fr)syncAdoptRemote(fr.row);closeModal();return}
  if(a==='syncfirstmerge'){var fr2=syncState.firstPull;syncState.firstPull=null;closeModal();if(fr2)syncCommitMerge(syncMerge(null,data,fr2.row),fr2.row);return}
  if(a==='syncfirstcancel'){syncMeta.firstDeclined=true;saveSyncMeta();syncState.firstPull=null;closeModal();toast('已暂缓首次同步');return}
  if(a==='syncundone'){syncRestoreUndo();return}
  if(a==='kindadd'){
    var scope=act.getAttribute('data-scope')||'collection|kind';
    var sp=scope.split('|');
    var nk=document.querySelector('[data-kindadd="'+scope+'"]')||$('#newKind');
    var added=addKindTo(sp[0],sp[1],nk&&nk.value);
    if(!added){toast('请输入类型名');return}
    scheduleSave();refreshAll();toast('已新增类型「'+added+'」');return;
  }
  if(a==='kinddel'){
    var dscope=act.getAttribute('data-scope')||'collection|kind';
    var dp=dscope.split('|'),dds=dp[0],dkey=dp[1];
    var dk=act.getAttribute('data-v');
    if(!dk)return;
    var used=kindUsedIn(dds,dkey,dk);
    // 悬空防线：还有记录在用时**明确提示并阻断**，不做「静默删选项留悬空值」。
    // 记录本身仍可保留（其 kind 值原样存在，panelInput 会补孤儿项显示），但用户必须先改挂。
    if(used>0){
      toast('还有 '+used+' 条记录在用「'+dk+'」，请先在记录弹窗里改成别的类型');
      return;
    }
    if(!confirm('确定删除类型「'+dk+'」吗？'))return;
    removeKindFrom(dds,dkey,dk);
    scheduleSave();refreshAll();toast('已删除类型「'+dk+'」');return;
  }
  // 【v84】复盘趋势：切换聚合粒度（纯内存态，重绘一次就好）
  if(a==='rgran'){
    var gv=act.getAttribute('data-v');
    if(gv==='day'||gv==='month'||gv==='year'){ui.reportGran=gv;refreshAll()}
    return;
  }
  // 【v84】颜色三档：只改 attribute 与三张卡的选中态，不整页重绘（无数据变更，重绘会丢滚动）
  if(a==='theme'){
    var tpv=setThemePref(act.getAttribute('data-v'));
    var tcards=document.querySelectorAll('.theme-opt');
    for(var tci=0;tci<tcards.length;tci++){
      var ton=(tcards[tci].getAttribute('data-v')===tpv);
      if(ton)tcards[tci].classList.add('on');else tcards[tci].classList.remove('on');
      tcards[tci].setAttribute('aria-pressed',ton?'true':'false');
    }
    toast('颜色：'+(tpv==='light'?'浅色':(tpv==='auto'?'跟随系统':'深色')));
    return;
  }
  // 【v132.2】首页风格三档：与颜色同款局部更新 —— 只切卡片选中态与根属性，不整页重绘。
  if(a==='hstyle'){
    var hsv=setHomeStylePref(act.getAttribute('data-v'));
    var hcards=document.querySelectorAll('.style-opt');
    for(var hci=0;hci<hcards.length;hci++){
      var hon=(hcards[hci].getAttribute('data-v')===hsv);
      if(hon)hcards[hci].classList.add('on');else hcards[hci].classList.remove('on');
      hcards[hci].setAttribute('aria-pressed',hon?'true':'false');
    }
    var hsNow=$('#styleNow');if(hsNow)hsNow.textContent=homeStyleLabel(hsv);
    toast('风格：'+homeStyleLabel(hsv)+' · 回仪表盘查看');
    return;
  }
  if(a==='savename'){data.settings.name=(($('#setName')||{}).value||'').trim()||APP_NAME;scheduleSave();refreshAll();toast('名称已保存');return}
  // 【v71·设置页 · 账户与安全】复制本机设备号（DEV_PREFIX 只读，不能改——改了等于换设备身份）
  if(a==='setcopydev'){copyDeviceId();return}
  // 【素质 v2·数值口径重算】预览（只算不写）/ 确认写入（幂等）/ 取消
  if(a==='qrecalcpreview'){qRecalcPreview=previewQualityRecalc();refreshAll();return}
  if(a==='qrecalcapply'){applyQualityRecalc();qRecalcPreview=null;refreshAll();return}
  if(a==='qrecalccancel'){qRecalcPreview=null;refreshAll();return}
  if(a==='dprev'){ui.pdate[p.dnav]=addDays(ui.pdate[p.dnav]||todayStr(),-1);return refreshAll()}
  if(a==='dnext'){ui.pdate[p.dnav]=addDays(ui.pdate[p.dnav]||todayStr(),1);return refreshAll()}
  if(a==='dtoday'){ui.pdate[p.dnav]=todayStr();return refreshAll()}
  // 【VIEWCFG】方向切换 / 清除配置
  if(a==='vcgdir'||a==='vcgclear'){
    var vvv=curView();
    if(!vvv||!vcfgAllowed(vvv))return;
    if(a==='vcgclear'){delete ui.vcfg[vvv.key];saveVcfg();refreshAll();toast('已恢复默认分组与排序');return}
    var cv=vcfgOf(vvv);
    setVcfg(vvv,{sortDir:(cv.sortDir==='desc')?'asc':'desc'});
    return;
  }
  // 【v78】表格列配置：展开面板；排序改由拖柄完成（▲▼ 已删除，见 vcolsPanelHTML 头注释）
  if(a==='vccols'){ui.vcols=!ui.vcols;return refreshAll()}
  // 【v103】列面板底部的「系统字段」组：默认折叠（ui.vcolsSys=null → 有系统列在显示时自动展开）
  if(a==='vcolssys'){
    var vsw=curView();if(!vsw||!vcfgAllowed(vsw))return;
    var shownW=vcolsArrOf(vsw);
    var anyW=dsFields(vsw.ds).some(function(f){return f.sys&&shownW.indexOf(f.key)>=0});
    var nowOpen=(ui.vcolsSys==null)?anyW:!!ui.vcolsSys;
    ui.vcolsSys=!nowOpen;
    var pn=$('[data-vcols-panel]'),stTop=pn?pn.scrollTop:0;
    refreshAll();
    var pn2=$('[data-vcols-panel]');if(pn2)pn2.scrollTop=stTop;
    return;
  }
  // 【v102】下拉式多选：同一个控件点第二次收起（只允许同时展开一张列表）
  if(a==='mselopen'){var mselK=act.getAttribute('data-key');ui.msel=(ui.msel===mselK?null:mselK);return refreshAll()}
  // 【v90】卡片视图（看板/画廊）的「恢复默认字段」：把 cols 清成 null → 回落各自的固定 meta。
  //   表格不需要这个按钮：它的"默认"就是 view.cols，取消全部勾选本来就会回落到那里。
  if(a==='vccolsclr'){
    var vcclr=curView();
    if(vcclr)setVcfg(vcclr,{cols:null});
    return refreshAll();
  }
  if(a==='grptoggle'){
    // 折叠态直接改 ui.vcfg：这里拿不到 view 对象，且 setVcfg 会做一次多余的候选校验
    var gvk=act.getAttribute('data-vk'),gbk=act.getAttribute('data-bk');
    if(!gvk||gbk==null)return;
    var gvc=ui.vcfg[gvk]||{};
    gvc.collapsed=gvc.collapsed||{};
    gvc.collapsed[gbk]=gvc.collapsed[gbk]?0:1;
    ui.vcfg[gvk]=gvc;saveVcfg();refreshAll();
    return;
  }
  // 【2026-10-27】清除本视图的工具栏筛选（只清 UI 态，不碰 data）
  if(a==='vfltclear'){
    var vfv=curView();
    if(!vfv)return;
    clearVfilter(vfv);
    toast('已清除本视图筛选');
    return;
  }
  // 【P3-A】未登记的动作：以前是**静默什么都不做**（按钮点了没反应，也查不到原因）。
  //   现在留一条痕（进设置→诊断），配合 _qa/p3_actions.js 的"字面量必须有处理器"静态检查。
  pushErr('dispatch.unknown',new Error('未知动作: '+a));
  return false;
}
function onClick(e){
  var t=e.target;
  // 【v102】下拉式多选：点列表外先收起（延后一帧再重绘，避免把这次点击的目标拆掉）
  if(ui.msel&&t.closest&&!t.closest('[data-mselwrap]')){
    ui.msel=null;
    setTimeout(function(){refreshAll()},0);
  }
  if(t.getAttribute&&t.getAttribute('data-mask')){return closeModal()}
  // 【M2】外链：WebView2 里 <a target="_blank"> 不会拉起系统浏览器（点了完全没反应）。
  //   宿主模式下一律拦下来交给系统，**必须给失败反馈** —— 静默失败比打不开更糟。
  if(store.mode==='host'&&HOST.bridge&&HOST.bridge.openUrl){
    var ext=t.closest?t.closest('a[target="_blank"]'):null;
    if(ext){
      e.preventDefault();
      var href=ext.getAttribute('href')||'';
      HOST.bridge.openUrl(href).catch(function(err){
        toast('打开链接失败：'+(err&&err.message||err));
      });
      return;
    }
  }
  var act=t.closest?t.closest('[data-act]'):null;
  if(act)return dispatchAction(act.getAttribute('data-act'),act);
  if(t.closest&&t.closest('[data-vcdrag]'))return;   // 【v78】拖柄不是点击目标
  var pi=t.closest?t.closest('[data-page]'):null;
  // 【v77】别名锚点：data-alias 优先（被合并的旧 id 落到新页）
  // 【P3-C】导航项已改成 <a href="#页id">：这里必须拦掉默认跳转，否则会改地址栏、留历史记录。
  if(pi){e.preventDefault();return setPage(pi.getAttribute('data-alias')||pi.getAttribute('data-page'))}
  // 【v71·设置页】左侧分类导航（也用于「去登录」这种跨格跳转）。
  //   ⚠️ 用独立的 data-settab 属性，不与 data-act / data-pgfilter / data-subtab 串味：
  //     data-subtab 是"记录级子标签"（ui.sub[ds]），语义完全不同。
  var sbt=t.closest?t.closest('[data-settab]'):null;
  if(sbt){
    ui.setTab=sbt.getAttribute('data-settab')||'account';
    return refreshAll();
  }
  var hm=t.closest?t.closest('[data-home]'):null;
  if(hm)return setPage('home');
  var vt=t.closest?t.closest('[data-vtab]'):null;
  if(vt){
    ui.tab[pageOf(ui.page).id]=vt.getAttribute('data-vtab');
    ui.search='';ui.sel=null;ui.detail=null;ui.mfilterOpen=false;   // 【滴答二期】切视图收面板（列表已换语境）
    return refreshAll();
  }
  var st=t.closest?t.closest('[data-subtab]'):null;
  if(st){
    if(ui.sel)ui.sub[ui.sel.ds]=st.getAttribute('data-subtab');
    return refreshAll();
  }
  var blm=t.closest?t.closest('[data-blmore]'):null;
  if(blm){var bk=blm.getAttribute('data-blmore');ui.collapsed[bk]=!ui.collapsed[bk];return refreshAll()}
  if(t.closest&&t.closest('input,select,textarea,label'))return;
  var ro=t.closest?t.closest('[data-open]'):null;
  if(ro)return openRecord(ro.getAttribute('data-ds'),ro.getAttribute('data-id'));
}
// 【v71·设置项写入】把 data-set 的值落进 data.settings，然后落盘 + 整页重绘。
//   · 值域白名单：只认 SET_KEYS 里的键 —— 防止任何拼错的 data-set 悄悄往 settings 里塞野键
//     （settings 是键级白名单，野键本来也会在下次 normalize 时被丢掉，但那已经是"存了下又丢了"的假象）。
//   · 数值型键（番茄钟的 pomoAutoRest / pomoAutoNext）统一转 Number：select 的 value 恒为字符串，
//     不转会写出 '1'/'0'，虽能比较但会让导出的 JSON 出现同键两种类型。
