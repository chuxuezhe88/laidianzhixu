// _qa/port9_probe.js —— 阶段2「云同步」功能探针（注入到应用副本里运行）
// 运行形态：① http:// + Mock SDK（主测：合并引擎/推拉 CAS/冲突三选一/降级/手机白名单）
//           ② file:// + 已配置（门控：同步入口关闭并说明）
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function S(){return window.__api.sync}
  function M(){return window.__mockCloud}
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  // 【v71】设置页 3 视图 → 1 视图：旧键 pref/data/over 映射到页内左导航格 ui.setTab
  function goto(pg,tab){var api=A();if(pg==='settings'){api.ui.setTab=({pref:'def',data:'data',over:'over'})[tab]||'account';tab='set'}api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}

  // —— 测试用文档构造（结构完整，便于 syncMerge 遍历 STRUCT）——
  function mkDoc(x){
    x=x||{};
    return {
      version:(x.version!=null?x.version:1),
      settings:x.settings||{name:'T'},
      media:{platforms:[],ideas:[],schedule:[],stats:[]},
      dev:{tasks:x.tasks||[],releases:[],actions:[]},
      level:{items:[]},habit:{defs:[],logs:[]},
      achieve:{items:[]},ending:{items:[]},quality:{items:[]},
      content:{collection:[],notes:x.notes||[],topics:[],qa:[]},
      report:{daily:[],monthly:[],pomodoro:[]}
    };
  }
  function note(id,txt,ts,tomb){return {id:id,title:txt,body:'',updatedAt:ts,deletedAt:tomb?'2026-01-01':''}}
  function task(id,txt,ts,st){return {id:id,title:txt,status:st||'待办',updatedAt:ts,deletedAt:''}}
  function findIn(arr,id){var hit=null;(arr||[]).forEach(function(r){if(r.id===id)hit=r});return hit}
  function resetSync(){
    var s=S();
    s.state.session=null;s.state.pendingOtp=null;s.state.undo=null;
    s.state.mergePending=null;s.state.firstPull=null;s.state.busy=false;s.state.formEmail='';s.state.formCode='';
    var m=s.meta;m.rev=0;m.base=null;m.dirty=false;m.lastSyncAt=0;m.firstDeclined=false;s.saveMeta();
    var mc=M();mc.row=null;mc.session=null;mc.authCalls=[];mc.fail=false;
  }

  // ===== ① 配置与 SDK 装配 =====
  function cfgChecks(){
    var R={},s=S();
    R.cfg=s.cfg;
    R.configured=s.configured();
    R.online=s.online();
    R.usable=s.usable();
    R.sdkTimeout=s.sdkTimeout();
    return Promise.resolve(s.ensureCloud()).then(function(c){
      R.cloudReady=!!c;
      R.mockOpts=window.__mockOpts||null;
      R.optsHasEndpoint=!!(window.__mockOpts&&window.__mockOpts.endpoint);
      R.optsHasKey=!!(window.__mockOpts&&window.__mockOpts.publishableKey);
      R.optsHasRelay=!!(window.__mockOpts&&window.__mockOpts.oauthRelayBaseUrl);
      return R;
    });
  }

  // ===== ② 合并引擎（纯函数，四型逐一验证）=====
  function mergeChecks(){
    var s=S(),R={};
    // A 集合并集：两端各加一条 → 两条都在，永不弹
    var base=mkDoc({}),local=mkDoc({notes:[note('n1','本机笔记',200)]}),remote=mkDoc({notes:[note('n2','云端笔记',150)]});
    var m1=s.merge(base,local,remote);
    R.aUnionBoth=!!(findIn(m1.doc.content.notes,'n1')&&findIn(m1.doc.content.notes,'n2'));
    R.aUnionNoConflict=m1.conflicts.length===0;
    // A 同 id 双改 → 静默新者胜（本机 200 > 云端 100）
    var m2=s.merge(mkDoc({notes:[note('n1','v0',50)]}),mkDoc({notes:[note('n1','本机改',200)]}),mkDoc({notes:[note('n1','云端改',100)]}));
    R.aNewerWins=(findIn(m2.doc.content.notes,'n1')||{}).title==='本机改';
    R.aNoConflict2=m2.conflicts.length===0;
    // A 墓碑粘滞：本机删（updatedAt 200），云端改（updatedAt 300）→ 删除不被复活
    var m3=s.merge(mkDoc({notes:[note('n1','v0',50)]}),mkDoc({notes:[note('n1','本机删',200,true)]}),mkDoc({notes:[note('n1','云端改了',300)]}));
    var n3=findIn(m3.doc.content.notes,'n1');
    R.tombStoneSticky=!!(n3&&n3.deletedAt);
    R.tombNoResurrect=(n3||{}).title!=='云端改了';
    // B 双改 → 冲突；单侧改 → 不冲突
    var mb=mkDoc({tasks:[task('t1','v0',100)]});
    var ml=mkDoc({tasks:[task('t1','本机改',200)]});
    var mr=mkDoc({tasks:[task('t1','云端改',150)]});
    var m4=s.merge(mb,ml,mr);
    R.bConflictCount=m4.conflicts.length;
    R.bConflictPath=(m4.conflicts[0]||{}).path;
    R.bConflictId=(m4.conflicts[0]||{}).id;
    var m5=s.merge(mb,mkDoc({tasks:[task('t1','本机改',200)]}),mkDoc({tasks:[task('t1','v0',100)]}));
    R.bOneSideLocal=m5.conflicts.length===0&&(findIn(m5.doc.dev.tasks,'t1')||{}).title==='本机改';
    var m6=s.merge(mb,mkDoc({tasks:[task('t1','v0',100)]}),mkDoc({tasks:[task('t1','云端改',150)]}));
    R.bOneSideRemote=m6.conflicts.length===0&&(findIn(m6.doc.dev.tasks,'t1')||{}).title==='云端改';
    // 无共同祖先（base=null）：B 双改也不弹，静默取新
    var m7=s.merge(null,ml,mr);
    R.noBaseSilent=m7.conflicts.length===0&&(findIn(m7.doc.dev.tasks,'t1')||{}).title==='本机改';
    // D 结构型：仅本机改→保本机；仅云端改→取云端；两端都改→云端覆盖+note
    var m8=s.merge(mkDoc({settings:{name:'A'}}),mkDoc({settings:{name:'B'}}),mkDoc({settings:{name:'A'}}));
    R.dLocalOnly=m8.doc.settings.name==='B';
    var m9=s.merge(mkDoc({settings:{name:'A'}}),mkDoc({settings:{name:'A'}}),mkDoc({settings:{name:'C'}}));
    R.dRemoteOnly=m9.doc.settings.name==='C';
    var m10=s.merge(mkDoc({settings:{name:'A'}}),mkDoc({settings:{name:'B'}}),mkDoc({settings:{name:'C'}}));
    R.dBothRemoteWins=m10.doc.settings.name==='C';
    R.dNote=m10.notes.length>=1;
    // C 派生不存：输出里没有派生字段（xp/进度不进文档）
    R.cNoDerived=(m1.doc.xp===undefined&&m1.doc.totalXp===undefined);
    // 应用三选一：remote / local / both（both 新增副本 + 改名后缀）
    var mc2=s.merge(mb,ml,mr);
    s.applyChoices(mc2,{'dev/tasks|t1':'remote'});
    R.choiceRemote=(findIn(mc2.doc.dev.tasks,'t1')||{}).title==='云端改';
    var mc3=s.merge(mb,ml,mr);
    s.applyChoices(mc3,{'dev/tasks|t1':'local'});
    R.choiceLocal=(findIn(mc3.doc.dev.tasks,'t1')||{}).title==='本机改';
    var mc4=s.merge(mb,ml,mr);
    s.applyChoices(mc4,{'dev/tasks|t1':'both'});
    var ta=findIn(mc4.doc.dev.tasks,'t1'),tb=null;
    mc4.doc.dev.tasks.forEach(function(r){if(r.id!=='t1')tb=r});
    R.choiceBothKeep=mc4.doc.dev.tasks.length===2;
    R.choiceBothTitles=!!(ta&&tb&&ta.title==='本机改'&&String(tb.title).indexOf('云端改')===0&&String(tb.title).indexOf('（冲突副本）')>=0);
    R.choiceBothNewId=!!(tb&&tb.id!=='t1');
    return R;
  }

  // ===== ③ 推拉链路（Mock 云：登录门 → 首推 → CAS → 并发合并 → 墓碑传播）=====
  function pushPullChecks(){
    var s=S(),R={},api=A();
    resetSync();
    var chain=Promise.resolve();
    // (a) 未登录 → 推送被门拦
    chain=chain.then(function(){return s.push({})}).then(function(r){R.pushNoLogin=r.ok===false;});
    // (b) 登录流：非法邮箱不发请求
    chain=chain.then(function(){return s.sendCode('not-an-email')}).then(function(r){
      R.badEmailBlocked=r.ok===false;
      R.noSendForBadEmail=M().authCalls.length===0;
    });
    // (c) 正确邮箱 → 原样传递（不改大小写、不加任何前缀）
    chain=chain.then(function(){return s.sendCode('qa@example.com')}).then(function(r){
      R.sendOk=r.ok===true;
      R.emailPassedRaw=(M().authCalls[0]||[])[1]&&M().authCalls[0][1].email==='qa@example.com';
      R.noPhoneKey=!!((M().authCalls[0]||[])[1]||{}).phone===false;
    });
    // (d) 换邮箱后直接验证 → 被拒（复用 pending 语义）
    chain=chain.then(function(){return s.verify('other@example.com','1234')}).then(function(r){R.wrongEmailRejected=r.ok===false;});
    // (e) 正确验证 → 会话建立
    chain=chain.then(function(){return s.verify('qa@example.com','1234')}).then(function(r){
      R.verifyOk=r.ok===true;
      R.sessionSet=!!s.state.session;
      R.verifyPayloadOk=(function(){
        var call=M().authCalls.filter(function(c){return c[0]==='verifyOtp'})[0];
        return !!(call&&call[1]&&call[1].email==='qa@example.com'&&call[1].verificationId&&call[1].token==='1234');
      })();
    });
    // (f) 首推 → 云端建立 rev1
    chain=chain.then(function(){return s.push({})}).then(function(r){
      R.firstPush=r.ok===true;
      R.cloudRev1=!!(M().row&&M().row.rev===1);
      R.metaRev1=s.meta.rev===1;
      R.metaBaseSet=!!s.meta.base;
      R.metaClean=s.meta.dirty===false;
    });
    // (g) 本地改动 → dirty → CAS 推 rev2
    chain=chain.then(function(){
      // 【第八批·追加】原探针用的是 memo（顶层数组数据集，第八批已整套删除）
      // → 改用同为 A 型（并集·墓碑粘滞）的 content/notes 承载同一套推拉/合并/墓碑断言，语义等价。
      api.data.content.notes.push({id:'m_p9',title:'探针笔记',body:'',topicIds:[],updatedAt:Date.now(),deletedAt:''});
      s.markDirty();
      R.dirtyAfterEdit=s.meta.dirty===true;
      return s.push({});
    }).then(function(r){
      R.casPush=r.ok===true;
      R.cloudRev2=!!(M().row&&M().row.rev===2);
      R.noteInCloud=((M().row.doc.content||{}).notes||[]).some(function(x){return x.id==='m_p9'});
    });
    // (h) 云端并发写（外部把 rev 提到 5）→ 推送触发先合并再回传
    chain=chain.then(function(){
      var ext=s.meta.base?JSON.parse(JSON.stringify(s.meta.base)):mkDoc({});
      ext.content.notes.push({id:'m_ext',title:'另一台设备写的',body:'',topicIds:[],updatedAt:Date.now(),deletedAt:''});
      M().row={doc:ext,rev:5};
      s.dataGet().content.notes.push({id:'m_p9b',title:'本机第二笔',body:'',topicIds:[],updatedAt:Date.now(),deletedAt:''});
      s.markDirty();
      return s.push({});
    }).then(function(r){
      R.mergeHappened=!!(r&&r.ok===false&&String(r.msg).indexOf('云端有新数据')>=0);
      R.mergedBothNote=(function(){
        var ids={};(s.dataGet().content.notes||[]).forEach(function(x){ids[x.id]=1});
        R.noteIdsAfter=Object.keys(ids);
        return !!ids['m_ext']&&!!ids['m_p9b'];
      })();
      return s.push({});
    }).then(function(r2){
      R.autoReconverged=!!(r2&&r2.ok&&M().row&&M().row.rev>=6);
      R.mergedRevAtLeast6=!!(M().row&&M().row.rev>=6);
    });
    // (i) 墓碑传播：云端删掉 m_ext → 拉取后本机不再出现，且不被复活
    chain=chain.then(function(){
      var doc=JSON.parse(JSON.stringify(s.meta.base));
      ((doc.content||{}).notes||[]).forEach(function(x){if(x.id==='m_ext'){x.deletedAt='2026-10-13';x.updatedAt=Date.now()+5}});
      M().row={doc:doc,rev:(M().row.rev+1)};
      return s.pull({auto:true});
    }).then(function(){
      R.tombGone=!s.dataGet().content.notes.some(function(x){return x.id==='m_ext'&&!x.deletedAt});
      R.tombStaysGone=(function(){var hit=null;s.dataGet().content.notes.forEach(function(x){if(x.id==='m_ext')hit=x});return hit?!!hit.deletedAt:true})();
    });
    // (j) 连续拉取 → 已是最新
    chain=chain.then(function(){return s.pull({auto:true})}).then(function(r){
      R.upToDate=!!(r&&(r.msg==='已是最新'||r.ok===true));
    });
    // 清场：撤掉探针备忘（本机+云端下次推送自然带上）
    chain=chain.then(function(){
      ['m_p9','m_p9b'].forEach(function(id){
        var arr=s.dataGet().content.notes;
        for(var i=arr.length-1;i>=0;i--){if(arr[i].id===id)arr.splice(i,1)}
      });
      api.refreshAll();
    });
    return chain.then(function(){return R});
  }

  // ===== ④ 冲突三选一（UI 全链路 + 撤销）=====
  function conflictFlowChecks(){
    var s=S(),R={},api=A();
    resetSync();
    var chain=Promise.resolve();
    // 造一个真实任务并推上云端 → 以它的首次快照为 base
    var tid=null;
    chain=chain.then(function(){
      return s.sendCode('qa@example.com').then(function(){return s.verify('qa@example.com','1234')});
    }).then(function(){
      var t=api.dsList('task')[0];tid=t.id;
      return s.push({});
    }).then(function(){
      // 双改：本机改标题（updatedAt 更新），云端也改（更晚）——用未来时间戳保证双向都判"改过"
      var t=api.dsList('task')[0];
      t.title='本机版标题';t.updatedAt=Date.now()+1000;
      var doc=JSON.parse(JSON.stringify(M().row.doc));
      doc.dev.tasks.forEach(function(x){if(x.id===tid){x.title='云端版标题';x.updatedAt=Date.now()+2000}});
      M().row={doc:doc,rev:(M().row.rev+1)};
      return s.pull({auto:true});
    }).then(function(r){
      R.conflictModal=(api.ui.modal&&api.ui.modal.type==='syncconflict');
      R.modalHasRadios=$$('#modalRoot input[type="radio"]').length>=3;
      R.modalHasApply=!!$('#modalRoot [data-act="synccfapply"]');
      R.modalHasCancel=!!$('#modalRoot [data-act="synccfcancel"]');
      return null;
    });
    // 选择「用云端」→ 应用合并 → 撤销
    chain=chain.then(function(){
      var radio=$('#modalRoot input[value="remote"]');
      if(radio)radio.checked=true;
      var btn=$('#modalRoot [data-act="synccfapply"]');
      if(btn)btn.click();
    }).then(function(){
      var t=null;api.dsList('task').forEach(function(x){if(x.id===tid)t=x});
      R.remoteApplied=!!(t&&t.title==='云端版标题');
      R.undoAvailable=!!s.state.undo;
      R.baseAdvanced=!!s.meta.base;
      // 触发一次渲染以拿到撤销按钮
      goto('settings','account');   // 云同步（含撤销按钮）在账户格
      R.undoBtnShown=!!$('#ntPage [data-act="syncundone"]');
      var ub=$('#ntPage [data-act="syncundone"]');
      if(ub)ub.click();
    }).then(function(){
      var t=null;api.dsList('task').forEach(function(x){if(x.id===tid)t=x});
      R.undoneBackToLocal=!!(t&&t.title==='本机版标题');
      R.undoConsumed=!s.state.undo;
    });
    // 再来一次：选「两个都留」
    chain=chain.then(function(){
      var t=null;api.dsList('task').forEach(function(x){if(x.id===tid)t=x});
      t.title='本机版B';t.updatedAt=Date.now()+1000;
      var doc=JSON.parse(JSON.stringify(M().row.doc));
      doc.dev.tasks.forEach(function(x){if(x.id===tid){x.title='云端版B';x.updatedAt=Date.now()+2000}});
      M().row={doc:doc,rev:(M().row.rev+1)};
      s.meta.rev=M().row.rev-1; // 让 pull 认为需要合并
      return s.pull({auto:true});
    }).then(function(){
      var radio=$('#modalRoot input[value="both"]');
      if(radio)radio.checked=true;
      var btn=$('#modalRoot [data-act="synccfapply"]');
      if(btn)btn.click();
    }).then(function(){
      var copies=api.dsList('task').filter(function(x){return String(x.title).indexOf('云端版B')===0});
      R.bothKept=copies.length>=1;
      R.bothSuffix=copies.some(function(x){return String(x.title).indexOf('（冲突副本）')>=0});
      // 清场：把冲突副本移除 + 标题还原
      var arr=api.dsList('task');
      for(var i=arr.length-1;i>=0;i--){if(String(arr[i].title).indexOf('（冲突副本）')>=0)arr.splice(i,1)}
      var t=null;arr.forEach(function(x){if(x.id===tid)t=x});
      if(t)t.title='登录接口联调';
      api.refreshAll();
    });
    chain=chain.then(function(){return s.signOut()}).then(function(){R.signedOut=!s.state.session;});
    return chain.then(function(){return R});
  }

  // ===== ⑤ 首次同步定基（纯净机静默采用 / 非纯净弹选择 / 暂缓不扰）=====
  function firstPullChecks(){
    var s=S(),R={},api=A();
    resetSync();
    var chain=Promise.resolve();
    // (a) 本机是初始示例（全部 sample）→ 静默采用云端
    chain=chain.then(function(){
      // 备份本机真实数据
      R.backupLocal=JSON.parse(JSON.stringify({data:s.dataGet()}));
      // 造"纯净本机"：全部记录带 sample
      var pure=JSON.parse(JSON.stringify(s.dataGet()));
      var walk=function(arr){arr.forEach(function(r){if(r&&typeof r==='object')r.sample=true})};
      // 【第八批·追加】原 `['memo'].forEach(...)` 一行随顶层数组数据集删除而移除：
      //   STRUCT.lists 已空 → 所有记录都在分组里，下方的分组 walk 已全覆盖。
      Object.keys(pure).forEach(function(g){
        if(g==='settings'||g==='version')return;
        var grp=pure[g];
        if(!grp||typeof grp!=='object')return;
        Object.keys(grp).forEach(function(kk){if(Array.isArray(grp[kk]))walk(grp[kk])});
      });
      s.setData(pure);
      var cloudDoc=JSON.parse(JSON.stringify(pure));
      cloudDoc.content.notes.push({id:'m_cloud',title:'云端独有',body:'',topicIds:[],updatedAt:Date.now(),deletedAt:''});
      M().row={doc:cloudDoc,rev:3};
      M().session={user:{phone:'13800138000'}};s.state.session=M().session;
      R.localPristine=s.isPristine();
      return s.pull({auto:true});
    }).then(function(r){
      R.pristineAdopted=!!(r&&r.ok&&s.dataGet().content.notes.some(function(x){return x.id==='m_cloud'}));
      R.adoptRevSet=s.meta.rev===3;
      R.adoptClean=s.meta.dirty===false;
    });
    // (b) 非纯净 + 云端有数据 → 弹「首次同步」选择
    chain=chain.then(function(){
      resetSync();
      M().session={user:{phone:'13800138000'}};s.state.session=M().session;
      M().row={doc:JSON.parse(JSON.stringify(s.dataGet())),rev:4};
      return s.pull({auto:true});
    }).then(function(){
      R.firstModalShown=!!(api.ui.modal&&api.ui.modal.type==='syncfirst');
      R.firstModalHasTake=!!$('#modalRoot [data-act="syncfirsttake"]');
      R.firstModalHasMerge=!!$('#modalRoot [data-act="syncfirstmerge"]');
      var c=$('#modalRoot [data-act="syncfirstcancel"]');
      if(c)c.click();
      R.declinedFlag=s.meta.firstDeclined===true;
    });
    chain=chain.then(function(){return s.signOut()}).then(function(){R.cleanupOk=true});
    return chain.then(function(){return R});
  }

  // ===== ⑥ 降级（未开通 / file:// 门控由 file 模式专测）=====
  function degradeChecks(){
    var s=S(),R={},api=A();
    resetSync();
    var ep=s.cfg.endpoint;
    s.cfg.endpoint='';
    R.blankUnusable=s.usable()===false&&s.configured()===false;
    return s.pull({manual:true}).then(function(r){
      R.blankPullBlocked=r.ok===false&&r.msg==='未开通';
      // 设置页文案
      goto('settings','account');   // 云服务文案在账户格
      var t=tx($('#ntPage'));
      R.sectionShowsUnconfigured=t.indexOf('云服务尚未开通')>=0;
      R.sectionNoLoginInput=!$('#syncEmail');
      s.cfg.endpoint=ep;
      R.restored=s.configured()===true;
      return R;
    });
  }

  // ===== ⑦ 手机端白名单（S2.5）=====
  function mobileChecks(){
    var api=A(),R={};
    var origIW=window.innerWidth;
    function fakeW(v){try{Object.defineProperty(window,'innerWidth',{configurable:true,get:function(){return v}});return window.innerWidth===v}catch(e){return 'ERR'}}
    // 【v80 起】权限判据是「原生移动壳」而不是窗口宽度：这里注入 WBWidget 桩；宽度只影响拖柄/confirm 形态
    var hadHost=Object.prototype.hasOwnProperty.call(window,'WBWidget');
    try{window.WBWidget={}}catch(e){}
    R.fakeWorks=fakeW(800)===true&&!!window.WBWidget;
    // (a) 任务页：勾选框可点（完成态白名单）/ 速建隐藏 / 新建隐藏；版本类勾选框禁用
    goto('task','tasks');
    var row=$('#ntPage tr.row[data-ds="task"]');
    R.taskCheckboxEnabled=!!(row&&row.querySelector('input[data-chk="task"]:not([disabled])'));
    R.releaseCanCreate=S().recordCreatable('release')===true;
    R.taskQuickAddVisible=!!$('#ntPage [data-qadd="task"]');
    R.taskNewBtnVisible=!!$('#ntPage [data-act="new"]');
    // (b) 只读模块编辑器（关卡）：控件层全只读（无 data-pf 输入）+ 只读提示
    var lv=api.dsList('level')[0];
    api.openRecord('level',lv.id);
    R.levelModalOpen=!!$('#modalRoot .modal');
    R.levelEditableInputs=$$('#modalRoot [data-pf]').length>0;
    R.levelRoText=$$('#modalRoot .npcalc.ro').length>0;
    R.levelInputCount=$$('#modalRoot [data-pf]').length;
    R.levelBodyText=(($('#modalRoot .modal-body')||{}).innerText||'').slice(0,200);
    R.levelNoHintbar=!$('#modalRoot .nt-hintbar');
    api.closeModal();
    // (b2) 任务编辑器：仅白名单控件（status 下拉）可写，其余只读；非全只读 → 无说明条
    var t=api.dsList('task')[0];
    api.openRecord('task',t.id);
    R.taskModalOpen=!!$('#modalRoot .modal');
    R.taskPfList=$$('#modalRoot [data-pf]').map(function(e){return e.getAttribute('data-pf')});
    R.taskAllFieldsWritable=R.taskPfList.indexOf('title')>=0&&R.taskPfList.indexOf('status')>=0;
    R.taskHasStatusSel=!!$('#modalRoot select[data-pf="status"]');
    R.taskTitleWritable=!!$('#modalRoot input[data-pf="title"]');
    R.taskNoBanner=!$('#modalRoot .nt-hintbar');
    api.closeModal();
    // (b3) 表格/看板在移动端只定位，不内联删除/推进
    goto('task','tsk_tbl');
    R.mobileTableDeleteHidden=$$('#ntPage [data-act="del"]').length===0;
    goto('task','tsk_brd');
    R.mobileBoardInlineHidden=$$('#ntPage [data-act="adv"],#ntPage [data-act="del"]').length===0;
    goto('task','tsk_tbl');
    // (b4) 结局属性门槛：移动端可折叠行
    var en=api.dsList('ending')[0];
    if(en){if(!en.qualityReqs||!en.qualityReqs.length)en.qualityReqs=[{qualityId:'',threshold:80}];api.openRecord('ending',en.id);R.reqfoldCount=$$('#modalRoot details.reqfold').length;api.closeModal();}
    // (c) 行动编辑器：可写（有输入）
    var a=api.dsList('action')[0];
    api.openRecord('action',a.id);
    R.actionHasStatusSelect=!!$('#modalRoot select[data-pf="status"]');
    R.actionNoHintbar=!$('#modalRoot .nt-hintbar');
    api.closeModal();
    // (d) 收藏编辑器：只有 状态/进度/评分 可写，其余只读
    var c=api.dsList('collection')[0];
    api.openRecord('collection',c.id);
    R.collectionStatusSelect=!!$('#modalRoot select[data-pf="status"]');
    R.collectionKindWritable=!!$('#modalRoot select[data-pf="kind"]');
    R.collectionNameWritable=!!$('#modalRoot input[data-pf="name"]');
    api.closeModal();
    // (e) 写作层设防：直呼创建入口被拦
    var before=api.dsList('task').length;
    R.quickAddAllowed=api.quickAddCommit('task','手机加任务')===true;
    R.taskCountIncreased=api.dsList('task').length===before+1;
    R.allModulesCreate=S().recordCreatable('level')===true&&S().recordCreatable('action')===true&&S().recordCreatable('release')===true;
    // (f) 恢复桌面宽度：任务编辑器恢复输入（桌面 >1080 走右栏面板，两容器都要查）
    fakeW(origIW);
    api.openRecord('task',t.id);
    R.desktopHasInputs=$$('#detailPanel [data-pf],#modalRoot [data-pf]').length>0;
    R.desktopNoHintbar=!$('#detailPanel .nt-hintbar')&&!$('#modalRoot .nt-hintbar');
    api.closeModal();
    R.iwBack=window.innerWidth===origIW;
    try{if(hadHost)window.WBWidget=undefined;else delete window.WBWidget}catch(e){}
    return R;
  }

  // ===== ⑧ file:// 门控（file 模式专用）=====
  function fileModeChecks(){
    var s=S(),R={},api=A();
    R.online=s.online();
    R.usable=s.usable();
    goto('settings','data');
    var t=tx($('#ntPage'));
    R.showsLocalOnly=t.indexOf('本地文件')>=0;
    R.noLoginInputs=!$('#syncEmail');
    R.statusText=s.statusText();
    return Promise.resolve(s.pull({manual:true})).then(function(r){
      R.pullBlocked=r.ok===false;
      return R;
    });
  }

  window.__port9probe={
    cfgChecks:cfgChecks,mergeChecks:mergeChecks,pushPullChecks:pushPullChecks,
    conflictFlowChecks:conflictFlowChecks,firstPullChecks:firstPullChecks,
    degradeChecks:degradeChecks,mobileChecks:mobileChecks,fileModeChecks:fileModeChecks,
    badTokens:badTokens
  };
})();
