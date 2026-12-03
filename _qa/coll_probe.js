// _qa/coll_probe.js —— 收藏合并专项探针（注入到应用副本）
// ⚠️ 本文件禁止出现 script 闭合标签样式子串（会截断内联脚本块），注释里也别写。
(function(){
  var MAXW=1500;
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function badTokens(root){
    var txt=(root&&root.textContent)?root.textContent:'',hits=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(tk){
      if(txt.indexOf(tk)>=0)hits.push(tk);
    });
    return hits;
  }
  function isArrT(v){return Object.prototype.toString.call(v)==='[object Array]'}
  function A(){return window.__api}

  function waitData(cb){
    var t=0;
    (function poll(){
      if(window.__api&&window.__api.data){cb();return}
      if(t++>MAXW){console.log('PROBE_TIMEOUT');return}
      setTimeout(poll,20);
    })();
  }

  // ---- 全量遍历（自包含，不依赖 probe.js —— probe.js 里有已失效的 book/watch 断言）----
  function traverseAll(){
    var api=A(),main=$('#ntPage'),BAD=[],count=0;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        try{
          api.ui.page=p.id;
          api.ui.tab[p.id]=v.key;
          api.refreshAll();
          count++;
          var hits=badTokens(main);
          if(hits.length)BAD.push({at:p.id+'/'+v.key,hits:hits});
        }catch(e){
          BAD.push({at:p.id+'/'+v.key,hits:['THROW:'+e.message],stack:(e.stack||'').split('\n').slice(0,5)});
        }
      });
    });
    return {checked:count,bad:BAD,viewCounts:viewCountsOf()};
  }

  // 逐页视图清单（供「视图数被误删」这类断言定位到具体页，而不是只看总数）
  function viewCountsOf(){
    var api=A(),pages=[],act=[],tk=[],ck=[];
    api.PAGES.forEach(function(p){
      pages.push({id:p.id,n:p.views.length});
      if(p.id==='action')act=p.views.map(function(v){return v.key});
      // 【2026-10-11 删待办/缺陷】task 页键序也纳入断言，防止删错视图或顺序漂移
      if(p.id==='task')tk=p.views.map(function(v){return v.key});
      // 【第九批·第二回·2026-10-16】checkin（打卡）页键序断言（拆页改造的守卫）
      if(p.id==='checkin')ck=p.views.map(function(v){return v.key});
    });
    var expect={};
    pages.forEach(function(x){if(x.id!=='action')expect[x.id]=x.n});
    return {pages:pages,actionKeys:act,checkinKeys:ck,taskKeys:tk,expect:expect};
  }

  function goto(pid,vkey){
    var api=A();
    api.ui.page=pid;api.ui.tab[pid]=vkey;api.refreshAll();
    return $('#ntPage');
  }

  // ===== ① [已删] migrateCollection 迁移校验整块已随 v26 铲平迁移包袱删除 =====
  //  （收藏合并后的统一口径改由 seed/normalize 直接保证，不再有迁移函数可测）

  // ===== ② 类型（kind）可自扩展 =====
  function kindChecks(){
    var api=A(),R={};
    R.initialKinds=(api.data.settings.collectKinds||[]).slice();
    R.initialLen=R.initialKinds.length;
    R.expected9=['书','文章','课程','文档','电影','剧集','番剧','纪录片','综艺'];
    R.initialMatches=(JSON.stringify(R.initialKinds)===JSON.stringify(R.expected9));
    R.derivedOpts=(api.collectKindOpts?api.collectKindOpts():[]).slice();

    // 打开一条 collection 记录弹窗，读类型下拉的 option 列表
    var list=api.data.content.collection;
    if(!list.length)return {err:'no collection records'};
    var rid=list[0].id;
    api.openRecord('collection',rid);
    var root=$('#detailPanel');
    var sel=null;
    if(root){
      var sels=$$('select',root);
      for(var i=0;i<sels.length;i++){
        if(sels[i].getAttribute('data-pf')==='kind'){sel=sels[i];break}
      }
    }
    R.selectFound=!!sel;
    R.selectOpts=sel?Array.prototype.slice.call(sel.options).map(function(o){return o.value}):[];
    R.selectOptCount=R.selectOpts.length;
    R.hasAll9=R.expected9.every(function(k){return R.selectOpts.indexOf(k)>=0});
    R.hasNewInput=!!(root&&root.querySelector('[data-kindnew="kind"]'));
    R.modalBad=badTokens(root);

    // 速加：在输入框输入自定义类型 + 回车 → 应立刻出现在下拉里并被选中
    var inp=root?root.querySelector('[data-kindnew="kind"]'):null;
    var rec=B_find(api,rid);
    // ⚠️ 原始 kind 必须**在改动前**抓下来。rec 就是 list[rid] 那条，
    //    改动后再读 list[0].kind 拿到的是已被改过的值 → 还原失败、
    //    表现为后续「kind 跨书与影音两类」莫名少一类。
    var origKind=rec?rec.kind:'';
    R.origKind=origKind;
    if(inp){
      inp.value='播客';
      B_dispatchEnter(inp);
    }
    R.afterAddSettings=(api.data.settings.collectKinds||[]).slice();
    R.persisted=R.afterAddSettings.indexOf('播客')>=0;
    R.recKindNow=rec?rec.kind:'(no rec)';
    R.selectedImmediately=(rec&&rec.kind==='播客');
    var root2=$('#detailPanel');
    var sel2=null;
    if(root2){
      var sels2=$$('select',root2);
      for(var j=0;j<sels2.length;j++){
        if(sels2[j].getAttribute('data-pf')==='kind'){sel2=sels2[j];break}
      }
    }
    R.optsAfterAdd=sel2?Array.prototype.slice.call(sel2.options).map(function(o){return o.value}):[];
    R.newOptVisible=R.optsAfterAdd.indexOf('播客')>=0;
    R.selValueAfterAdd=sel2?sel2.value:'';
    // 表格视图也要跟着显示新类型（所有渲染路径自动同步的口径）
    var main=goto('library','all');
    R.tableHasNewKind=(main.textContent.indexOf('播客')>=0);
    R.tableRows=$$('#ntPage .nt-tbl tbody tr',main).length;
    R.tableBad=badTokens(main);
    R.tableTexts=$$('#ntPage .nt-tbl tbody tr',main).map(function(tr){return tr.textContent.replace(/\s+/g,' ').trim()}).slice(0,12);
    api.closeModal();

    // 复原：删掉测试类型并还原该记录
    api.data.settings.collectKinds=R.initialKinds.slice();
    if(rec)rec.kind=origKind;
    api.refreshAll();
    R.restoredKinds=(api.data.settings.collectKinds||[]).slice();
    R.restoredRecKind=rec?rec.kind:'(gone)';
    return R;
  }
  function B_find(api,id){
    var l=api.dsList('collection'),r=null;
    l.forEach(function(x){if(x.id===id)r=x});
    return r;
  }
  function B_dispatchEnter(inp){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    else if(document.createEvent){ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.keyCode=13;ev.key='Enter'}
    inp.dispatchEvent(ev);
  }

  // ===== ③ 设置页类型增删（现四节：收藏类型 + 关卡类型 + 行动类型 + AI模型）=====
  // 【2026-10-12 通用化】设置页从「单节收藏类型」变为「两节」→ chip 计数必须**按节作用域**。
  // 【2026-10-13】新增行动类型节（与关卡同款机制、独立一份池）→ 断言同步扩展，口径不变。
  // ⚠️ 每次点击 kindadd/kinddel 都会 refreshAll() 重建 #ntPage 内的 DOM →
  //    缓存下来的 sec/按钮引用会变detached，后续点击静默失效。故**每步都重新查询**。
  function secOf(main,scope){
    var inp=main.querySelector('[data-kindadd="'+scope+'"]');
    return (inp&&inp.closest)?inp.closest('.sec-card'):null;
  }
  function chipsOf(main,scope){
    var s=secOf(main,scope);
    return s?Array.prototype.slice.call(s.querySelectorAll('.nt-kindchip .n')).map(function(e){return e.textContent}):[];
  }
  function addVia(main,scope,val){
    var s=secOf(main,scope);if(!s)return false;
    var box=s.querySelector('[data-kindadd="'+scope+'"]');
    var btn=s.querySelector('[data-act="kindadd"]');
    if(!box||!btn)return false;
    box.value=val;B_click(btn);return true;
  }
  function delVia(main,scope,val){
    var s=secOf(main,scope);if(!s)return false;
    var b=s.querySelector('[data-act="kinddel"][data-v="'+val+'"]');
    if(!b)return false;
    B_click(b);return true;
  }
  function settingsChecks(){
    var api=A(),R={};
    // 【v71·设置页左导航】设置页由 3 视图收敛为 1 视图（set），类型池（kindsHTML）随
    //   「任务默认值」这一格渲染 → 必须先点左侧导航切到该格，否则读到的是「账户与安全」。
    var main=goto('settings','set');
    var tabBtn=main?main.querySelector('[data-settab="def"]'):null;
    if(tabBtn){
      tabBtn.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
      main=$('#ntPage');
    }
    R.setTabSwitched=!!tabBtn;   // 【v71】左导航存在且可点（新增断言用）
    R.blockFound=!!(main&&main.querySelector('[data-act="kindadd"]'));
    R.collectionSecFound=!!secOf(main,'collection|kind');
    R.levelSecFound=!!secOf(main,'level|kind');
    // 收藏节：仍应恰 9 项；共用池节（level|kind 作用域）：应恰 4 项
    R.chips=chipsOf(main,'collection|kind');
    R.chipCount=R.chips.length;
    R.levelChips=chipsOf(main,'level|kind');
    R.levelChipCount=R.levelChips.length;
    // 【共池·2026-10-13】关卡/任务/行动共池 → 三节合并为一节；不得再有独立 action|kind 节
    R.actionSecFound=!!secOf(main,'action|kind');
    var lsec=secOf(main,'level|kind');
    R.sharedSecTitle=lsec&&lsec.querySelector('.sec-head h3')?lsec.querySelector('.sec-head h3').textContent:'';
    R.allChipCount=main?main.querySelectorAll('.nt-kindchip').length:0;
    R.delBtnFound=!!(main&&main.querySelector('[data-act="kinddel"]'));

    // 新增（收藏节）→ refresh 后重新查询
    R.addWorks=false;
    if(addVia(main,'collection|kind','漫画')){
      R.afterAdd=(api.data.settings.collectKinds||[]).slice();
      R.addWorks=R.afterAdd.indexOf('漫画')>=0;
      R.appearsInDom=(main.textContent.indexOf('漫画')>=0);
      R.delUnusedFound=!!secOf(main,'collection|kind').querySelector('[data-act="kinddel"][data-v="漫画"]');
    }
    // 新增（共用池节）→ 写进 levelKinds；不得污染 collectKinds；且三处弹窗同源可见
    R.levelAddWorks=false;
    if(addVia(main,'level|kind','副业')){
      R.afterAddLevel=(api.data.settings.levelKinds||[]).slice();
      R.levelAddWorks=R.afterAddLevel.indexOf('副业')>=0;
      R.levelAddNoBleed=(api.data.settings.collectKinds||[]).indexOf('副业')<0;
      var lvSec=secOf(main,'level|kind');
      R.levelDelUnusedFound=!!(lvSec&&lvSec.querySelector('[data-act="kinddel"][data-v="副业"]'));
      // 「在任一处新增三边同步显示」：任务弹窗的真实下拉里必须能看到新值
      var t0=api.data.dev.tasks[0];
      if(t0){
        api.openRecord('task',t0.id);
        var tsel=document.querySelector('#detailPanel select[data-pf="kind"]');
        R.sharedVisibleInTaskModal=(function(){
          if(!tsel)return false;var has=false;
          Array.prototype.slice.call(tsel.options).forEach(function(o){if(o.value==='副业')has=true});
          return has;
        })();
        api.closeModal();
      }
    }
    R.levelBoxFound=!!(secOf(main,'level|kind')&&secOf(main,'level|kind').querySelector('[data-kindadd="level|kind"]'));

    // 删除一个仍被记录引用的类型 → 必须被阻断（不能静默留悬空值）
    var usedKind=null;
    (api.data.content.collection||[]).forEach(function(x){if(x.kind){usedKind=x.kind;return false}});
    R.usedKind=usedKind;
    var kinds=(api.data.settings.collectKinds||[]).slice();
    if(usedKind){delVia(main,'collection|kind',usedKind)}
    R.danglingGuardBlocked=usedKind?((api.data.settings.collectKinds||[]).indexOf(usedKind)>=0):false;

    // 共用池节：种子里 level 无 kind → 临时给一条挂上，才能验证同款守卫；测完还原
    var lv=api.data.level.items[0];
    var lvOld=lv?lv.kind:undefined;
    if(lv)lv.kind='科研';
    api.refreshAll();
    delVia(main,'level|kind','科研');
    R.lvUsedKind=lv?'科研':null;
    R.levelDanglingGuard=lv?((api.data.settings.levelKinds||[]).indexOf('科研')>=0):false;
    if(lv)lv.kind=lvOld;
    api.refreshAll();

    // 【共池·跨数据集守卫】任务引用中的类型，从设置页（level|kind 作用域）删除同样必须被拦
    var tk=api.data.dev.tasks[0];
    var tkOld=tk?tk.kind:undefined;
    if(tk)tk.kind='副业';
    api.refreshAll();
    delVia(main,'level|kind','副业');
    R.tkUsedKind=tk?'副业':null;
    R.sharedDanglingGuardByTask=tk?((api.data.settings.levelKinds||[]).indexOf('副业')>=0):false;
    if(tk){if(tkOld===undefined){delete tk.kind}else{tk.kind=tkOld}}
    api.refreshAll();

    // 删除一个无人使用的类型 → 应真正删除（收藏节）
    B_stubConfirm(true);
    delVia(main,'collection|kind','漫画');
    R.afterDel=(api.data.settings.collectKinds||[]).slice();
    R.delWorks=(api.data.settings.collectKinds||[]).indexOf('漫画')<0;
    // 删除无人使用的共用池类型 → 应真正删除，且不得影响 collectKinds
    var lvKinds=(api.data.settings.levelKinds||[]).slice();
    delVia(main,'level|kind','副业');
    R.afterDelLevel=(api.data.settings.levelKinds||[]).slice();
    R.levelDelWorks=(api.data.settings.levelKinds||[]).indexOf('副业')<0;
    R.levelDelNoBleed=(api.data.settings.collectKinds||[]).indexOf('副业')<0;
    B_stubConfirm(null);
    R.settingsBad=badTokens(main);

    // 复原
    api.data.settings.collectKinds=kinds.slice();
    api.data.settings.levelKinds=lvKinds.slice();
    api.refreshAll();
    return R;
  }
  function B_click(el){
    if(!el)return;
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  }
  function B_stubConfirm(v){
    if(v===null){window.confirm=window.__qaRealConfirm;return}
    if(!window.__qaRealConfirm)window.__qaRealConfirm=window.confirm;
    window.confirm=function(){return v};
  }

  // ===== ④ 种子数据与统一口径 =====
  function seedChecks(){
    var api=A(),R={};
    var l=api.data.content.collection||[];
    R.count=l.length;
    R.byKind={};R.byStatus={};
    l.forEach(function(x){R.byKind[x.kind]=(R.byKind[x.kind]||0)+1;R.byStatus[x.status]=(R.byStatus[x.status]||0)+1});
    R.noLegacyWord=l.every(function(x){
      return ['想读','在读','读完','弃读','想看','在看','看完','弃了'].indexOf(x.status)<0});
    R.allFieldsOk=l.every(function(x){
      // 【2026-10-16】topicIds/sourceIds 已改单选（select）→ normalize 规整后应为**字符串**（空串或 id）；
      //   本探针跑在 boot 之后，数据已过 normalize → 断言字符串即同时验证「数组→首元素」规整生效。
      return typeof x.name==='string'&&('kind' in x)&&('status' in x)
        &&typeof x.topicIds==='string'&&typeof x.sourceIds==='string';
    });
    // ⚠️ 本探针的 $$ 是**单参**（无 root 参数），且没有 tx() 助手 → 一律用 textContent
    // 【第八批·第三回】仪表盘「各模块摘要」瓷砖墙已删 → 原「从瓷砖里读图书馆计数」的取数路径没了。
    //   该断言的本意是「收藏合并后仪表盘不再出现读物/影音旧词」，改为直接读整页文本守同一件事。
    R.homeStats=(function(){return goto('home','acttoday').textContent.replace(/\s+/g,' ').slice(0,600)})();
    R.homeTileCount=$$('.summary-tile').length;
    R.libStats=(function(){var m=goto('library','all');return m.textContent.replace(/\s+/g,' ').slice(0,400)})();
    var ks=goto('knowledge','notes');R.knowBad=badTokens(ks);
    var tp=goto('content','back');R.topicBad=badTokens(tp);
    R.topicBackText=tp.textContent.replace(/\s+/g,' ').slice(0,300);
    // 主题反链应能看到收藏
    var t0=(api.data.content.topics||[])[0];
    R.topic0Backlinks=t0?(api.backlinksOf?api.backlinksOf('topic',t0.id).map(function(g){return g.ds}):[]):[];
    return R;
  }

  window.__coll={
    waitData:waitData,traverseAll:traverseAll,
    kindChecks:kindChecks,settingsChecks:settingsChecks,seedChecks:seedChecks,
    badTokens:badTokens,ready:true
  };
})();
