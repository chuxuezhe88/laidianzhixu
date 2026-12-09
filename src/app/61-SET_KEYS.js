var SET_KEYS={timeFmt:1,weekStartDay:1,defPrio:1,defDate:1,
  // 【v96·番茄钟】时长与两条自动衔接开关
  pomoFocus:1,pomoRest:1,pomoAutoRest:1,pomoAutoNext:1,
  // 【v134】行动提醒
  reminderOn:1,reminderSystem:1,reminderBackground:1,reminderAutostart:1};
function setSetting(key,v){
  if(!SET_KEYS[key])return;
  var val=(v==null?'':String(v));
  if(key==='pomoAutoRest'||key==='pomoAutoNext'||key==='reminderOn'||key==='reminderSystem'||key==='reminderBackground'||key==='reminderAutostart')val=Number(val)?1:0;
  if(key==='pomoFocus'||key==='pomoRest'){
    // 数值型：非法值不写入（保持原值），避免把计时器搞成 NaN
    var n=Math.round(Number(val));
    if(!isFinite(n)||n<1)return;
    val=n;
  }
  data.settings[key]=val;
  if(key==='reminderSystem'&&val===1)reminderRequestSystemPermission();
  if(key==='reminderBackground'&&val===1)reminderRequestBackgroundPermission();
  if(key==='reminderAutostart')reminderSetAutostart(val===1);
  if(key.indexOf('reminder')===0){reminderScheduleSync();reminderSyncBackgroundMode()}
  scheduleSave();
  refreshAll();
}
// 【v71·设置页】复制本机设备号：优先剪贴板 API，被拒时把值放进提示里让用户手动复制。
//   本应用要在 file:// 下双击可用，剪贴板 API 在非安全上下文里可能不存在 → 必须有兜底。
function copyDeviceId(){
  var txt=String(DEV_PREFIX);
  try{
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){toast('设备号已复制：'+txt)},function(){toast('请手动复制设备号：'+txt)});
      return;
    }
  }catch(e){note('devid.copy')}
  toast('请手动复制设备号：'+txt);
}
function onChange(e){
  var el=e.target;if(!el.getAttribute)return;
  // 【第八批·第五回】番茄钟「关联」下拉：只改 ui.fc.link（内存态+独立持久化），不碰 data、不整页重绘
  if(el.getAttribute('data-fclink')){
    fcState().link=el.value||'';
    fcPersist();
    return;
  }
  // 【v96.8】专注页的「本轮时长」下拉：写同一个 data.settings.pomoFocus（单一数据源），
  //   空闲且未计时 → 立即换成本轮时长；运行中/已走一截 → 只写设置，本轮不打断（提示下一轮生效）。
  if(el.getAttribute('data-fcdur')){
    var mins=Math.round(Number(el.value));
    if(!isFinite(mins)||mins<5||mins>180){toast('专注时长限 5–180 分钟');refreshAll();return}
    var st=fcState();
    var idle=(!st.running&&Number(st.elapsed||0)===0&&st.mode==='pomo');
    if(idle)ui.fc=fcFresh({mode:'pomo',link:st.link||''});
    setSetting('pomoFocus',mins);   // 内部完成 scheduleSave + refreshAll
    toast(idle?('本轮改为 '+mins+' 分钟'):('已设为 '+mins+' 分钟 · 下一轮生效（本轮不打断）'));
    return;
  }
  // 【v94】记账模块删除：「记一笔」弹层的方向切换分支（data-bfdir + billDraftSync）一并移除
  var chk=el.getAttribute('data-chk');

  if(chk){
    // 【第八批】「今日待打卡」勾选：不是改某条记录的完成态，而是**新建一条当天打卡记录**。
    // 与「打卡」按钮共用 checkinHabit 一条链路（内含手机端只读拦截 + 已打卡提示 + 落盘重绘）。
    if(chk==='checkin'){checkinHabit(el.getAttribute('data-id'));return}
    // 【S2.5】手机端写权限：勾选框只对可写数据集放行（拦截后重渲染复位视觉）
    if(!fieldWritable(chk,'_done')){refreshAll();return}
    // 【滴答式改造】按数据集分别映射：任务/行动/版本写 status（见 DONE_MAP），其余写 .done 布尔
    var rr=findById(dsList(chk),el.getAttribute('data-id'));
    setDone(chk,rr,el.checked);
    // 【D3】勾选只影响正文（行内徽标 / 完成日期 / 概览条），侧栏与顶栏不随之变化 →
    //   走局部重绘 refreshPage()，避免整页重建造成的滚动位置跳动与输入焦点丢失。
    scheduleSave();refreshPage();return;
  }
  // 【滴答一期】页级过滤条（可多条）：ui.filter[page] = {字段key: 值}
  var pgf=el.getAttribute&&el.getAttribute('data-pgfilter');
  // 【D3】页级筛选只改正文行集 → 局部重绘；侧栏/顶栏不随之变化
  if(pgf!=null){var mm=ui.filter[ui.page]=ui.filter[ui.page]||{};mm[pgf]=el.value;ui.sel=null;ui.detail=null;return refreshPage()}
  // 【v71·设置项】data-set：写 data.settings 的唯一通道。
  //   ⚠️ 刻意**新开一个属性**而不复用 data-pgfilter（那是页级筛选）：
  //     两者语义不同，共用一个属性会让"筛一下"变成"把筛选值写进设置"。
  var setK=el.getAttribute&&el.getAttribute('data-set');
  if(setK){setSetting(setK,el.value);return}
  // 【2026-10-27】视图级筛选条（data-vfilter）：状态按「页+视图」隔离存 ui.vfilter。
  //   ⚠️ 刻意用**新属性名**，不与 data-pgfilter 的页级 sel 处理器串味（两处 data-pgfilter 处理器保持原样）。
  var vfK=el.getAttribute&&el.getAttribute('data-vfilter');
  if(vfK){var vfV=curView();if(vfV)setVfilter(vfV,vfK,el.value);return}
  // 【VIEWCFG】分组/排序下拉。value==='off' 表示「不分组/默认排序」→ 清空该项。
  var vcK=el.getAttribute&&el.getAttribute('data-vcfg');
  if(vcK){
    var vv=curView();
    if(!vv||!vcfgAllowed(vv))return;
    var patch={};patch[vcK]=el.value;
    // 排序字段换了，方向复位为升序（保留旧方向会和用户的直觉冲突）
    if(vcK==='sortBy')patch.sortDir='asc';
    setVcfg(vv,patch);
    return;
  }
  // 【v77】列配置：勾选显示/隐藏（v77.1 起不再有行号开关）
  var colKey=el.getAttribute&&el.getAttribute('data-colkey');
  if(colKey){
    var cvv=curView();
    if(!cvv||!vcfgAllowed(cvv))return;
    var vc2=vcfgOf(cvv);
    var arr2=(vc2.cols&&vc2.cols.length)?vc2.cols.slice():(cvv.cols||[]).slice();
    var at2=arr2.indexOf(colKey);
    if(el.checked&&at2<0)arr2.push(colKey);
    if(!el.checked&&at2>=0)arr2.splice(at2,1);
    // 至少留一列：全隐藏会渲染出一张只剩「名称」的表，比报错更让人困惑
    if(!arr2.length){toast('至少保留一个字段');refreshAll();return}
    commitVcols(cvv,arr2,colKey);   // 【v78】保留面板滚动位置与焦点
    return;
  }
  // 【v102】下拉式多选：勾/取消只改数组 + 就地更新触发器文字（不整页重绘，保住连续勾选与滚动位置）
  var mselK2=el.getAttribute&&el.getAttribute('data-msel');
  if(mselK2&&ui.sel){
    if(!fieldWritable(ui.sel.ds,mselK2))return;
    var mselRec=findById(dsList(ui.sel.ds),ui.sel.id);if(!mselRec)return;
    var mselArr=isArr(mselRec[mselK2])?mselRec[mselK2].slice():[];
    var mselIx=mselArr.indexOf(el.value);
    if(el.checked&&mselIx<0)mselArr.push(el.value);
    if(!el.checked&&mselIx>=0)mselArr.splice(mselIx,1);
    mselRec[mselK2]=mselArr;scheduleSave();
    var mselF=fieldByKey(ui.sel.ds,mselK2);
    var mselTx=document.querySelector('[data-msel-tx="'+mselK2+'"]');
    if(mselF&&mselTx)mselTx.textContent=mselTriggerText(ui.sel.ds,mselF,mselArr)||('选择'+mselF.label+'…');
    var mselRow=el.closest?el.closest('.msel-row'):null;
    if(mselRow)mselRow.classList.toggle('on',!!el.checked);
    return;
  }
  // 【v102】下拉式多选的搜索框：只过滤列表行，不重绘
  var mselQ=el.getAttribute&&el.getAttribute('data-mselq');
  if(mselQ){
    ui.tagQ[mselQ]=el.value;
    var mselLow=String(el.value||'').toLowerCase();
    var mselRows=el.parentNode?el.parentNode.querySelectorAll('.msel-row'):[];
    for(var mri=0;mri<mselRows.length;mri++){
      var mtx2=(mselRows[mri].textContent||'').toLowerCase();
      mselRows[mri].style.display=(!mselLow||mtx2.indexOf(mselLow)>=0)?'':'none';
    }
    return;
  }
  var pk=el.getAttribute('data-key'),pq=el.getAttribute('data-preq');
  if(pk&&pq&&ui.sel){
    var rq2=findById(dsList(ui.sel.ds),ui.sel.id);if(!rq2)return;
    if(!isArr(rq2[pk]))rq2[pk]=[];
    var qi2=Number(el.getAttribute('data-idx')||0);
    if(!rq2[pk][qi2])rq2[pk][qi2]={qualityId:'',threshold:0};
    rq2[pk][qi2][pq]=(pq==='threshold')?(el.value===''?'':Number(el.value)):el.value;
    touch(rq2);                            // S1.2：字段变更即刷新时间戳
    scheduleSave();return;
  }
  var k=el.getAttribute('data-pf');
  if(k&&ui.sel){
    if(!fieldWritable(ui.sel.ds,k))return;   // 【S2.5】手机端写权限（字段级）
    var rec=findById(dsList(ui.sel.ds),ui.sel.id);if(!rec)return;
    var f=fieldByKey(ui.sel.ds,k);
    if(isSysReadonlyField(ui.sel.ds,f))return;   // 【v120】系统字段只读
    var nv=(f&&f.type==='number')?(el.value===''?'':Number(el.value)):el.value;
    if(ui.sel.ds==='task'&&k==='status'&&el.value==='已完成'&&taskCompleteBlocked(rec)){refreshAll();return}
    rec[k]=nv;
    touch(rec);                           // S1.2
    // 【素质 v2】手改状态时的完成日期联动：置完成 → 补完成日期（已填则不改）并检查当日番茄门槛；
    //   退出完成态 → 清空完成日期。日期字段本身不反向改 status（用户手填的日期优先，不被覆盖）。
    if(ui.sel.ds==='task'&&k==='status'){
      if(rec.status==='已完成'){if(taskCompleteLink(rec))toast('今日已超 8 个番茄，本次完成不计分');}
      else rec.completedAt='';
    }
    if(ui.sel.ds==='level'&&k==='status'){
      if(rec.status==='done'){if(levelCompleteLink(rec))toast('今日已超 8 个番茄，本次完成不计分');}
      else rec.achievedAt='';
    }
    // 【v116】放弃/搁置时间联动：进入对应状态写当天，离开清空
    if(ui.sel.ds==='action'&&k==='status'){
      if(rec.status==='放弃'){if(!rec.abandonedAt)rec.abandonedAt=todayStr();}
      else rec.abandonedAt='';
    }
    if(ui.sel.ds==='ending'&&k==='status'){
      if(rec.status==='已搁置'){if(!rec.shelvedAt)rec.shelvedAt=todayStr();}
      else rec.shelvedAt='';
    }
    // 【D3】行内编辑（表格/详情里的 select·date·number）：只改这一行与概览条 → 局部重绘
    if(f&&(f.type==='select'||f.type==='date'||f.type==='number'))refreshPage();
    else scheduleSave();
  }
}
function onInput(e){
  var el=e.target;if(!el.getAttribute)return;
  // 【v132.2】首页捕获：输入时只刷新预览 chips，不重绘（不打断 IME / 不丢焦点）。
  if(el.id==='captureText'){
    var cpBox=$('#capturePreview');
    if(cpBox)cpBox.innerHTML=capturePreviewHTML(parseCapture(el.value,todayStr()));
    return;
  }
  // 【多值字段搜索】只重绘该字段的芯片容器，**不动整个弹窗**——
  // 整块 innerHTML 重写会让输入框失焦、IME 中文输入被打断（每敲一个字就丢焦点）。
  var tq=el.getAttribute&&el.getAttribute('data-tagq');
  if(tq&&ui.sel){
    ui.tagQ[tq]=el.value;
    var ds=ui.sel.ds,f=fieldByKey(ds,tq);
    var box=el.parentNode.querySelector('.nt-tagwrap');
    if(f&&box){
      var curRec=findById(dsList(ds),ui.sel.id);
      var tmp=document.createElement('div');
      tmp.innerHTML=panelInput(ds,f,curRec?curRec[tq]:null,null);
      var nw=tmp.querySelector('.nt-tagwrap');
      var hint=tmp.querySelector('.hint');
      if(nw)box.parentNode.replaceChild(nw,box);
      else if(hint)box.parentNode.replaceChild(hint,box);
      else box.parentNode.removeChild(box);
    }
    return;
  }
  if(el.id==='searchInput'){
    var q=el.value;clearTimeout(searchTimer);
    searchTimer=setTimeout(function(){var box=$('#searchResults');if(box)box.innerHTML=searchResultsHTML(q)},180);
    return;
  }
  // 【v75·云同步】登录面板两个输入框：键入即写回状态。
  // 缺陷现场（2026-11-11 真机反馈）：点「获取验证码」后会 refreshAll() 重绘面板，
  // 而渲染用的是 syncState.formPhone，这个值从不在打字时更新 → 输入框被空值重建，
  // 用户刚填的邮箱当场消失，必须重填一次。
  // 修法：在输入阶段就把值存进状态（只存值、不重绘，因此不会打断输入法）。
  if(el.id==='syncEmail'){syncState.formEmail=el.value;return}
  if(el.id==='syncCode'){syncState.formCode=el.value;return}
  // 【v94】记账「记一笔」的金额实时反馈（data-bf / billAmtHint / billsave disabled）随模块删除
  var rk=el.getAttribute('data-key'),rq3=el.getAttribute('data-preq');
  if(rk&&rq3&&ui.sel){
    var rr2=findById(dsList(ui.sel.ds),ui.sel.id);if(!rr2)return;
    if(!isArr(rr2[rk]))rr2[rk]=[];
    var qi3=Number(el.getAttribute('data-idx')||0);
    if(!rr2[rk][qi3])rr2[rk][qi3]={qualityId:'',threshold:0};
    rr2[rk][qi3][rq3]=(rq3==='threshold')?(el.value===''?'':Number(el.value)):el.value;
    scheduleSave();return;
  }
  var k=el.getAttribute('data-pf');
  if(k&&ui.sel){
    if(!fieldWritable(ui.sel.ds,k))return;   // 【S2.5】手机端写权限（字段级）
    var rec=findById(dsList(ui.sel.ds),ui.sel.id);if(!rec)return;
    var f=fieldByKey(ui.sel.ds,k);
    if(isSysReadonlyField(ui.sel.ds,f))return;   // 【v120】系统字段只读
    var nv2=(f&&f.type==='number')?(el.value===''?'':Number(el.value)):el.value;
    rec[k]=nv2;
    scheduleSave();
  }
}
function onKeydown(e){
  if((e.metaKey||e.ctrlKey)&&(e.key==='k'||e.key==='K')){e.preventDefault();ui.modal={type:'search'};renderModal();return}
  // 【v132.2】首页捕获框：Enter 即捕获；输入法组合中的 Enter 不拦截。
  if(e.key==='Enter'&&!e.isComposing&&e.target&&e.target.id==='captureText'){
    e.preventDefault();captureSubmit();return;
  }
  // 【滴答式改造】列表顶部快捷输入条：回车即建记录
  if(e.key==='Enter'&&e.target&&e.target.getAttribute&&e.target.getAttribute('data-qadd')){
    e.preventDefault();
    var qds=e.target.getAttribute('data-qadd');
    quickAddCommit(qds,e.target.value);
    return;
  }
  // 【滴答一期】任务行内子行动速建：展开区输入框回车即建（挂到该任务下）
  if(e.key==='Enter'&&e.target&&e.target.getAttribute&&e.target.getAttribute('data-subqadd')){
    e.preventDefault();
    subQuickAdd(e.target.getAttribute('data-subqadd'),e.target.value);
    return;
  }
  // 【收藏合并 · 类型速加】类型下拉旁的输入框：回车即把新类型写进 settings 并选中它
  if(e.key==='Enter'&&e.target&&e.target.getAttribute&&e.target.getAttribute('data-kindnew')){
    e.preventDefault();
    addKindFromInput(e.target);
    return;
  }
  // 【v102】Esc 的第一优先级是收起下拉式多选（它只是行内展开，不该连带关掉整个面板）
  if(e.key==='Escape'&&ui.msel){e.preventDefault();ui.msel=null;return refreshAll()}
  // 【滴答二期】Esc 优先收弹窗，其次收面板；都没有则放行
  if(e.key==='Escape'&&(ui.modal||ui.detail)){e.preventDefault();closeModal();return}
  if(!ui.modal)return;
  if(e.key==='Tab'){
    var box=$('.modal');if(!box)return;
    var fs=$$('button,input,select,textarea,[tabindex]',box).filter(function(x){return !x.disabled});
    if(!fs.length)return;
    var first=fs[0],last=fs[fs.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    return;
  }
}
function manualSave(){doSave();toast('已保存')}
function saveAndExit(){doSave();showExit()}
function showExit(){
  var el=$('#exitScreen');if(!el)return;
  el.innerHTML='<div class="exit-card"><div class="exit-mark">'+ic('check')+'</div>'
    +'<strong>数据已保存，可以关闭此页</strong>'
    +'<p>下次双击打开「来点秩序」即可继续。</p>'
    +'<button class="nt-new" data-act="exitclose">返回工作台</button></div>';
  el.style.display='flex';
}
function hideExit(){var el=$('#exitScreen');if(el){el.style.display='none';el.innerHTML=''}}
function bindStatic(){
  // 【P0-A】幂等守卫：恢复态的「重试读取」会再走一次 boot()，监听器绝不能叠两遍
  //   （叠了就是一次点击触发两次 save/两次重绘）。
  if(_bound)return;
  _bound=true;
  $('#searchIc').innerHTML=ic('search');
  $('#btnQuickSide').innerHTML=ic('plus')+'<span>快速新增</span>';
  $('#btnCollapse').innerHTML=ic('panel');
  $('#btnBackup2').innerHTML=ic('down');
  $('#btnMenu').innerHTML=ic('menu');
  $('#btnCollapse').addEventListener('click',function(){ui.sidebarCollapsed=!ui.sidebarCollapsed;$('#nt').classList.toggle('collapsed',ui.sidebarCollapsed)});
  $('#btnMenu').addEventListener('click',function(){$('#nt').classList.toggle('sideopen')});
  $('#btnSearch').addEventListener('click',function(){ui.modal={type:'search'};renderModal()});
  $('#btnQuickSide').addEventListener('click',function(){ui.modal={type:'quick'};renderModal()});
  $('#btnManualSave').addEventListener('click',manualSave);
  $('#btnSaveExit').addEventListener('click',saveAndExit);
  $('#btnBackup2').addEventListener('click',backupClick);
  $('#reconnectBtn').addEventListener('click',reconnectFile);
  $('#fileInput').addEventListener('change',importJSON);
  document.addEventListener('click',onClick);
  window.addEventListener('wb-back',mobileBack);
  // 【v78】列面板拖拽：四个事件同一函数分派
  // 【v82】文件落点：只接 Files，挡住"拖文件进来就导航走"
  document.addEventListener('dragover',onFileDrag);
  document.addEventListener('drop',onFileDrag);
  document.addEventListener('change',onChange);
  document.addEventListener('input',onInput);
  document.addEventListener('keydown',onKeydown);
  // 【滴答二期】窗口缩到分界以下且面板开着 → 立刻重渲染（renderDetail 转弹窗，窄屏回落）
  window.addEventListener('resize',function(){if(ui.detail&&!detailFits())refreshAll()});
  window.addEventListener('beforeunload',function(){
    // 【M1】关窗前是「最后一秒改动」唯一可能丢的窗口。
    //   宿主写入是异步的，不保证在进程退出前完成 → 先同步落一份 localStorage 应急快照（带时间戳），
    //   下次启动时若发现它比数据文件新，就采纳它（见 bootWithHost 的取新原则）。
    if(store.mode==='host'&&HOST.bridge){
      // 【P0-A】应急快照走双槽：写失败也不会顶掉上一份好数据；时间戳只在写成功后打
      var ujH=null;try{ujH=JSON.stringify(data)}catch(err){pushErr('unload.serialize',err)}
      if(ujH&&slotWrite(ujH).ok)lsSet(LS_TS_KEY,String(Date.now()));
      try{HOST.bridge.writeDoc(JSON.stringify(data,null,2))}catch(err){pushErr('unload.hostwrite',err)}
    } else {
      var ujL=null;try{ujL=JSON.stringify(data)}catch(err){pushErr('unload.serialize',err)}
      if(ujL)slotWrite(ujL);
      if(store.mode==='file'&&store.handle&&store.handle.createWritable){
        try{store.handle.createWritable().then(function(w){w.write(JSON.stringify(data,null,2)).then(function(){w.close()})}).catch(function(e){pushErr('unload.filewrite',e)})}catch(err){pushErr('unload.filewrite',err)}
      }
    }
    // 【v74】这里是**唯一绕过 doSave 的落盘口**：最后 500ms 内的改动只在这条路径上落盘。
    //   不在这里推，用户"改完立刻回桌面"看到的就是上一版 —— 而那恰好是小组件最常见的场景。
    widgetPublish('unload');
  });
  widgetInstall();   // 【v74】切到桌面 / 切走 App 时再推一次（移动端比 beforeunload 可靠）
}
// ===== 【P0-A】加载守卫 + 恢复态 =====
// 旧行为的问题：loadLocal() 把「本来没有数据」与「有数据但读不出来」揉成同一个 null，
//   boot 再用「空就 seed」把 null 变成示例数据 → 500ms 后被写回 → 真实数据只剩一份坏副本。
// 现在：读不出来返回 ok:false，boot 直入恢复态（不 seed、不写盘、不连云），原文另存隔离副本。
var _bound=false;                 // bindStatic 幂等（恢复态重试会再走一次 boot）
var bootForceSeed=false;          // 只在恢复态「用示例数据开始」时置位
var recoverState=null;
function loadLocalStrict(){
  slotMigrate();
  var r=slotRead();
  if(r.ok)return {ok:true,data:r.data,slot:r.slot,raw:r.raw,errs:[]};
  var legacy=lsGet(LS_KEY);
  if(legacy){
    try{return {ok:true,data:JSON.parse(legacy),slot:'legacy',raw:legacy,errs:r.errs}}catch(e){note('load.legacy')}
    return {ok:false,data:null,slot:'legacy',raw:legacy,errs:r.errs};
  }
  // 「真的没有数据」的唯一判据：**两个槽都不存在，或只有空白**。
  //   只要槽里有字节却读不出来，就必须进恢复态 —— 否则「坏数据」和「首次启动」会被判成同一件事，
  //   而这正是旧代码 seed 覆盖真实数据的那一步（P0-A 的根因）。
  var sa=lsGet(LS_SLOT_A),sb=lsGet(LS_SLOT_B);
  var ra=(sa&&/[\S]/.test(sa))?sa:'';
  var rb=(sb&&/[\S]/.test(sb))?sb:'';
  if(!ra&&!rb)return {ok:true,data:null,slot:'',raw:null,errs:r.errs};
  return {ok:false,data:null,slot:r.slot,raw:(ra||rb),errs:r.errs};
}
// 兼容老调用方（bootWithHost 的「取新」判定）：读不出来时仍返回 null，但 boot 走的是 strict 版
function loadLocal(){
  var r=loadLocalStrict();
  if(!r.ok)return null;
  return r.data?normalize(r.data):null;
}
function recoverMetaHTML(info){
  var n=(info&&info.raw)?info.raw.length:0;
  // 【P0-A·桌面版】宿主壳可能只告诉我们"文件在、但读不出来"（Rust 侧已过滤掉坏原文），
  //   这时没有 raw 可展示/导出 —— 改为显示文件路径，并提供「打开所在文件夹」。
  if(!n&&info&&info.kind==='host'){
    return '<p class="recover-meta">数据文件：'+esc(HOST.path||'（路径未知）')
      +'<br>文件存在但读不出来（主文件与备份都已损坏）</p>';
  }
  var slots='';
  if(info&&info.errs&&info.errs.length){
    slots=info.errs.map(function(x){
      return (x.slot==='host'?'宿主数据文件':x.slot)+'：'+(x.why==='missing'?'空':'解析失败');
    }).join(' · ');
  }
  return '<p class="recover-meta">读到 '+n+' 字符'+(slots?('（'+slots+'）'):'')
    +'<br>损坏原文已另存：'+(_corruptKey?esc(_corruptKey):'无法写入本地存储（请立即导出）')+'</p>';
}
function renderRecover(){
  var old=$('#recoverRoot');
  if(old&&old.parentNode)old.parentNode.removeChild(old);
  var st=recoverState||{};
  var canReveal=!!(st.kind==='host'&&HOST.bridge&&HOST.bridge.reveal);
  var hasRaw=!!(st.raw&&String(st.raw).length);
  var d=document.createElement('div');
  d.className='exit-screen';d.id='recoverRoot';d.style.display='flex';
  d.innerHTML='<div class="exit-card"><div class="exit-mark">'+ic('db')+'</div>'
    +'<strong>数据读取失败，已进入恢复模式</strong>'
    +'<p>为避免覆盖，本次<b>没有写入任何内容</b>，也没有用示例数据顶替。</p>'
    +recoverMetaHTML(st)
    +'<div class="recover-acts">'
    +'<button class="nt-new" data-recov="retry">重试读取</button>'
    +(canReveal?'<button class="nt-tb" data-recov="reveal">打开数据文件所在文件夹</button>':'')
    +(hasRaw?'<button class="nt-tb" data-recov="export">导出损坏原文</button>':'')
    +'<button class="nt-tb" data-recov="sample">用示例数据开始</button>'
    +'</div></div>';
  document.body.appendChild(d);
  d.addEventListener('click',onRecoverClick);
}
function onRecoverClick(e){
  var t=e.target;
  var b=(t&&t.closest)?t.closest('[data-recov]'):null;
  if(!b)return;
  var a=b.getAttribute('data-recov');
  if(a==='retry')return recoverRetry();
  if(a==='reveal')return recoverReveal();
  if(a==='export')return recoverExport();
  if(a==='sample')return recoverSample();
}
// 进恢复态：原文先隔离（幂等）→ 建好按钮 → 只读界面。返回 false 便于断言与排查。
function startRecovery(info){
  recoverState=info||{};
  store.error='数据读取失败（已进入恢复模式）';
  store.saving=false;
  var raw=recoverState.raw||'';
  if(raw)quarantineRaw(raw,'load');
  bindStatic();
  renderRecover();
  try{statusUI()}catch(e){note('recover.statusui')}
  return false;
}
function recoverHide(){
  var el=$('#recoverRoot');
  if(el&&el.parentNode)el.parentNode.removeChild(el);
  recoverState=null;
}
// 【P0-A·桌面版】让用户直接看到那个文件在哪（宿主壳有 reveal 桥）。
//   读不出来时最有用的下一步往往不是"点我重试"，而是"把这个文件拷出来看看/换成备份"。
function recoverReveal(){
  var p=HOST.path||'';
  try{
    HOST.bridge.reveal(p);
    toast('已打开：'+(p||'数据文件所在目录'));
  }catch(e){
    pushErr('recover.reveal',e);
    toast('打不开文件夹：数据在 '+(p||'（路径未知）'));
  }
}
function recoverRetry(){
  // 【P0-A·桌面版】宿主模式先重试**宿主文件**（用户可能刚在外面修好/换过文件）：
  //   本机槽里的数据在这里不是权威，"再读一遍本地"对宿主用户没有意义。
  if(recoverState&&recoverState.kind==='host'&&HOST.bridge&&HOST.bridge.readDoc){
    HOST.bridge.readDoc().then(function(txt){
      var ok=false,doc=null;
      try{
        if(txt&&String(txt).trim()){doc=normalize(JSON.parse(txt));ok=true}
      }catch(e){note('recover.hostparse')}
      if(ok){
        HOST.corrupt=false;HOST.corruptKey='';
        recoverHide();
        HOST.loaded=doc;
        boot();
        return;
      }
      toast('数据文件仍然读不出来：原文已在内存里，点「导出损坏原文」先留档');
    }).catch(function(e){
      pushErr('recover.hostread',e);
      toast('读取数据文件失败：'+(e&&e.message||e));
    });
    return;
  }
  var r=loadLocalStrict();
  if(!r.ok){recoverState=r;renderRecover();toast('仍然读不出来：原文已保留，未写入任何内容');return}
  recoverHide();
  boot();
}
function recoverExport(){
  var raw=(recoverState&&recoverState.raw)||'';
  if(!raw){toast('没有可导出的内容');return}
  try{
    var blob=new Blob([raw],{type:'application/json'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='来点秩序-损坏数据-'+ymd(new Date())+'.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);if(a.parentNode)a.parentNode.removeChild(a)},1000);
    toast('已导出损坏原文');
  }catch(e){
    toast('导出被拦截：原文另存在 '+(_corruptKey||'本地存储失败')+'，请手动复制');
  }
}
function recoverSample(){
  var tail=_corruptKey?('原文已另存为：'+_corruptKey):'原文未能另存，将直接开始（不推荐）';
  if(!confirm('用示例数据开始？\n\n当前读不出来的数据不会被删除。\n'+tail))return;
  bootForceSeed=true;
  recoverHide();
  boot();
}
// 【P0-C】诊断页的「导出隔离副本」：把某一份损坏原文原样下成文件（便于外部挽救/送修）。
function exportCorrupt(key){
  var raw=key?lsGet(key):'';
  if(!raw){toast('隔离副本不存在（可能已被更新的副本挤掉）');return false}
  try{
    var blob=new Blob([raw],{type:'application/json'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='来点秩序-隔离副本-'+ymd(new Date())+'.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);if(a.parentNode)a.parentNode.removeChild(a)},1000);
    toast('已导出隔离副本');
  }catch(e){
    pushErr('corrupt.export',e);
    toast('导出被拦截：可复制键名 '+key+' 手动保存');
  }
  return true;
}
