// _qa/probe.js —— 注入到应用副本里的探针（独立文件，读入内联，禁止用 Node 字符串拼接）
// 用法：Node 侧读本文件 → 作为一个 script 块插到应用 body 结束标签之前
// ⚠️ 本文件内禁止出现 script 闭合标签样式的子串（会截断内联脚本块）——注释里也别写。
// ⚠️ 必须在 boot 包裹的 __qaExpose 之后运行；探针自身等 data 就绪后再断言。
(function(){
  var MAXW=1500;
  function waitData(cb){
    var t=0;
    (function poll(){
      if(window.__api&&window.__api.data){cb();return}
      if(t++>MAXW){console.log('PROBE_TIMEOUT');return}
      setTimeout(poll,20);
    })();
  }
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function badTokens(root){
    // ⚠️ root 可能为 null（选择器全落空）→ 必须兜底，否则报 "reading 'indexOf'" 假失败
    var txt=(root&&root.textContent)?root.textContent:'',hits=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(tk){
      if(txt.indexOf(tk)>=0)hits.push(tk);
    });
    return hits;
  }
  function A(){return window.__api}

  function pagesAndViews(){
    var out=[],api=A();
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        out.push({pageId:p.id,pageLabel:p.label,viewKey:v.key,viewLabel:v.label,ds:v.ds||null});
      });
    });
    return out;
  }

  // 主内容容器：应用真实 id 是 ntPage（.nt-main 是外层列容器，不是内容区）
var MAIN_SEL='#ntPage';
  function traverseAll(){
    var api=A();
    var main=$(MAIN_SEL);
    var BAD=[],count=0;
    pagesAndViews().forEach(function(pv){
      try{
        // ⚠️ 必须先设 page 再设 tab：curView() 依赖 pageOf(ui.page) 找到页面，
        //    page 为无效 id 时 curView 返回 null → 渲染链 indexOf 报错。
        api.ui.page=pv.pageId;
        api.ui.tab[pv.pageId]=pv.viewKey;
        api.refreshAll();
        count++;
        var hits=badTokens(main);
        if(hits.length)BAD.push({at:pv.pageId+'/'+pv.viewKey,hits:hits});
      }catch(e){
        BAD.push({at:pv.pageId+'/'+pv.viewKey,hits:['THROW:'+e.message],stack:(e.stack||'').split('\n').slice(0,5)});
      }
    });
    return {checked:count,bad:BAD};
  }

  function recordFields(ds){
    // 只返回 SCHEMA 里声明的字段 key（不含 calc），用于验证弹窗可见性
    var f=A().dsFields(ds);
    return f.filter(function(x){return !x.calc}).map(function(x){return x.key});
  }

  function modalFields(ds,id){
    var api=A();
    // ⚠️ 必须给真实存在的 id：用 __missing__ 打不开弹窗，会误判成「字段为空」
    var list=api.dsList?api.dsList(ds):null;
    if(!list||!list.length)return {err:'no records in '+ds};
    var rid=id||list[0].id;
    api.openRecord(ds,rid);
    // 【滴答二期】记录编辑器默认落在右栏详情面板 #detailPanel；窄屏（≤1080）才回落 #modalRoot 弹窗。
    // 套件窗口 1414px → 这里必须锁 #detailPanel：路由若被改坏（例如 openRecord 恒开弹窗）会立刻变红。
    var root=$('#detailPanel');
    if(!root)return {err:'no detailPanel'};
    var labels=$$('.npk',root).map(function(e){
      var sp=e.querySelector('span');return sp?sp.textContent.trim():e.textContent.trim();
    });
    var bad=badTokens(root);
    // tags 型字段渲染成 .nchip[data-act="tagtoggle"]（不是 select），单独计数供删字段断言用
    var srcChips=$$('.nchip[data-act="tagtoggle"][data-key="sourceIds"]',root).length;
    if(api.closeModal)api.closeModal();
    return {labels:labels,bad:bad,recId:rid,srcChips:srcChips};
  }

  // 阶段 1 专项探针
  function s1Checks(){
    var R={},api=A();
    // S1.5 note.sourceIds 存在
    R.noteHasSourceIds=recordFields('note').indexOf('sourceIds')>=0;
    // S1.6 创作侧三表 topicIds
    R.ideaHasTopicIds=recordFields('idea').indexOf('topicIds')>=0;
    R.mplanHasTopicIds=recordFields('mplan').indexOf('topicIds')>=0;
    R.mstatHasTopicIds=recordFields('mstat').indexOf('topicIds')>=0;
    // S1.3 book/watch 日期
    R.bookHasAcquired=recordFields('book').indexOf('acquiredAt')>=0;
    R.bookHasFinished=recordFields('book').indexOf('finishedAt')>=0;
    R.watchHasAcquired=recordFields('watch').indexOf('acquiredAt')>=0;
    R.watchHasFinished=recordFields('watch').indexOf('finishedAt')>=0;
    // S1.8 真外键字段
    R.mplanHasIdeaId=recordFields('mplan').indexOf('ideaId')>=0;
    R.mstatHasMplanId=recordFields('mstat').indexOf('mplanId')>=0;
    // S1.1 uid 设备前缀
    var id1=api.uid();
    R.uidSample=id1;
    R.devId=api.devId||'(none)';
    R.uidHasDevPrefix=!!(api.devId&&String(id1).indexOf(String(api.devId))===0);
    // S1.2 元数据
    R.dateFBook=api.DATE_F.book||'(missing)';
    R.dateFWatch=api.DATE_F.watch||'(missing)';
    R.s1MetaOnSample=(function(){
      // 抽一条 book 与一条 idea 看是否带 updatedAt/deletedAt
      var b=(api.data.content.books||[])[0]||{};
      var i=(api.data.media.ideas||[])[0]||{};
      return {bookUpdatedAt:('updatedAt' in b),bookDeletedAt:('deletedAt' in b),
              ideaUpdatedAt:('updatedAt' in i),ideaDeletedAt:('deletedAt' in i)};
    })();
    // S1.8 BACKLINKS 不再用 match
    var bl=api.BACKLINKS||{};
    R.blIdeaMatch=(bl.idea&&bl.idea[0]&&bl.idea[0].match)||'(none)';
    R.blMplanMatch=(bl.mplan&&bl.mplan[0]&&bl.mplan[0].match)||'(none)';
    R.blIdeaFk=(bl.idea&&bl.idea[0]&&bl.idea[0].fk)||'(none)';
    R.blMplanFk=(bl.mplan&&bl.mplan[0]&&bl.mplan[0].fk)||'(none)';
    // BACKLINKS.topic 是否含创作侧三表
    R.blTopicDs=(bl.topic||[]).map(function(e){return e.ds});
    return R;
  }

  // 改名不断链验证：改 mplan.title，mstat 是否仍挂在其下
  function renameLinkTest(){
    var api=A();
    var plans=api.data.media.schedule,stats=api.data.media.stats;
    if(!plans.length||!stats.length)return {skip:'no data'};
    // ⚠️ 必须按 mplanId 找对应的那条 mstat，不能假定 stats[0] 就挂在 plans[0] 下
    var results=[];
    plans.forEach(function(p){
      var sts=stats.filter(function(s){return s.mplanId===p.id});
      var blBefore=api.backlinksOf('mplan',p.id).length;
      var old=p.title;
      p.title=old+'__RENAME_TEST';
      var blAfter=api.backlinksOf('mplan',p.id).length;
      p.title=old;
      var blRestored=api.backlinksOf('mplan',p.id).length;
      results.push({planTitle:p.title,mstatCount:sts.length,blBefore:blBefore,
                    blAfterRename:blAfter,blRestored:blRestored,
                    ok:(blBefore===blAfter&&blAfter===blRestored)});
    });
    var allLinked=stats.filter(function(s){return !!s.mplanId}).length;
    return {plans:plans.length,stats:stats.length,statsWithMplanId:allLinked,
            perPlan:results,pass:results.every(function(r){return r.ok})};
  }

  // 【S1.7】选题话题迁移验证
  function topicMigration(){
    var api=A();
    var ideas=api.data.media.ideas||[],topics=api.data.content.topics||[];
    var withTopicIds=0,srcRemaining=0;
    ideas.forEach(function(i){if(isArrT(i.topicIds)&&i.topicIds.length)withTopicIds++;
      if(i.topic&&String(i.topic).trim())srcRemaining++});
    return {ideas:ideas.length,topics:topics.length,withTopicIds:withTopicIds,srcRemaining:srcRemaining,
            topicNames:topics.map(function(t){return t.name})};
  }

  // 【S1.2】墓碑验证：删除后记录仍在数组里但不再渲染
  // 【2026-11-18 修复「空转的断言」】旧版把页面切到 media/plan 再数 #ntPage tr 的条数，
  //   但 v85 之后视图 key 已改（plan 不再存在）→ 切到的根本不是排期表 → 行数不变 →
  //   这条断言在基线上就恒为 pass:false，而且**没有任何套件因此变红**，等于没有断言。
  //   现在改为：自建一条夹具记录 → 在 action/act_tbl（确定的表格视图）上按 data-id 判定，
  //   不依赖 seed、不依赖"当前页恰好是那张表"，并在结束时把夹具删掉。
  function tombstoneTest(){
    var api=A(),B=window.__qaApi2;
    if(!B)return {err:'qaApi2 missing'};
    if(!B.tombstone)return {err:'tombstone missing',api2Keys:Object.keys(B)};
    var list=api.dsList('action');
    if(!list)return {err:'dsList(action) missing'};
    var rec={id:api.uid(),name:'__tomb_probe__',title:'__tomb_probe__',status:'待办',taskId:'',
      startDate:'2026-01-01',dueDate:'',kind:'',note:'',updatedAt:Date.now(),deletedAt:''};
    list.push(rec);
    var myId=rec.id;
    function rowsOfProbe(){
      return [].slice.call(document.querySelectorAll('#ntPage tr[data-id]'))
        .filter(function(tr){return tr.getAttribute('data-id')===myId}).length;
    }
    api.ui.page='action';api.ui.tab.action='act_tbl';api.refreshAll();
    var domBefore=rowsOfProbe();
    B.tombstone(rec,true);
    api.refreshAll();
    var domAfterTomb=rowsOfProbe();
    var stillInArray=list.some(function(x){return x.id===myId});
    var goneFlag=B.isGone(rec);
    var backlinked=api.backlinksOf('action',myId).length;   // 墓碑记录不应出现在反链里
    B.tombstone(rec,false);            // 还原
    api.refreshAll();
    var domRestored=rowsOfProbe();
    // 清夹具：不从数组里删掉会污染后续所有"行动总数"类断言
    var idx=list.indexOf(rec);
    if(idx>=0)list.splice(idx,1);
    api.refreshAll();
    var domCleaned=rowsOfProbe();
    return {domRowsBefore:domBefore,domRowsAfterTomb:domAfterTomb,domRowsRestored:domRestored,
            domRowsCleaned:domCleaned,stillInArray:stillInArray,isGone:goneFlag,
            backlinksWhileTombed:backlinked,
            pass:(domBefore===1&&domAfterTomb===0&&domRestored===1&&domCleaned===0&&
                  stillInArray&&goneFlag&&backlinked===0)};
  }

  function isArrT(v){return Object.prototype.toString.call(v)==='[object Array]'}

  // ===== 行动专项（行动·①~⑤）行为断言 =====
  // 目的：证明「真能用」，不是「字段写进去了」。每条都实际改数据 → 渲染 → 断言 DOM。
  function actionChecks(){
    var api=A(),B=window.__qaApi2,R={};
    var acts=api.data.dev.actions||[];
    // 造一条干净的测试行动（直接入数据层，不走 UI，避免依赖点击顺序）
    // 【行动状态合并·2026-10-13】done 布尔已删 → 唯一「状态」字段（初始 '待办'）
    var a={id:api.uid(),name:'__QA行动__',status:'待办',priority:'P1',
           startDate:'2026-01-01',dueDate:'2099-12-31',
           updatedAt:Date.now(),deletedAt:''};
    acts.push(a);
    // ① 日期：DATE_F 挂上 → 徽标应显示截止日文本，且不进逾期红
    R.dateF=api.DATE_F.action||'(missing)';
    // ⚠️ childMetaHTML 返回的是一串 .nt-chip，外面**没有** .nt-chips 容器
    //    （.nt-chips 只用于 chips 行），所以抓整行文本而不是 .nt-chips。
    var meta=function(){api.refreshAll();var n=document.querySelector('.nt-li[data-id="'+a.id+'"]');return n?n.textContent:''};
    api.ui.page='action';api.ui.tab.action='actions';api.refreshAll();
    R.chipsWithDates=meta();
    R.startDateNotMain=(api.DATE_F.action!=='startDate');
    // 逾期：用过去日期 → 应出现 clock 图标 / 红标
    a.dueDate='2000-01-01';R.chipsOverdue=meta();
    a.dueDate='2099-12-31';
    // ② 状态五态（合并后唯一字段）：选项表 + 五态徽标 + 判定函数 + setDone 双向
    // ⚠️ options 既可能是数组（静态枚举，如 ACTION_STATUS）也可能是函数（动态派生，如 kind）→ 统一取值器
    var optOf=function(f){return f?(typeof f.options==='function'?f.options():(f.options||[])):null};
    var sf=api.dsFields('action').filter(function(f){return f.key==='status'})[0];
    R.statusOpts=optOf(sf);
    a.status='待办';R.chipsTodo=meta();
    a.status='推进中';R.chipsDoing=meta();
    a.status='暂停';R.chipsPaused=meta();
    R.isPausedFlag=B.isPaused?B.isPaused(a):'(no api)';
    a.status='已完成';R.chipsDone=meta();
    R.isDoneFlag=B.isDone?B.isDone('action',a):'(no api)';
    R.pausedButDone=B.isPaused?B.isPaused(a):'(no api)';   // 已完成 ≠ 暂停（单一字段后结构上互斥）
    a.status='放弃';R.chipsDropped=meta();
    R.isDoneDropped=B.isDone?B.isDone('action',a):'(no api)';  // 放弃不算完成
    // setDone 双向：勾选写 '已完成'、取消写 '待办'（off 值必须落在选项表内）
    // 【第九批·第一回·2026-10-16】联动：勾选 → 完成日期=执行动作的当天；取消 → 完成日期清空
    B.setDone('action',a,true);R.setDoneOn=a.status;R.setDoneOnDate=a.completedAt;
    B.setDone('action',a,false);R.setDoneOff=a.status;R.setDoneOffDate=a.completedAt;
    var d0=new Date(),pd0=function(x){return x<10?'0'+x:''+x};
    R.today0=d0.getFullYear()+'-'+pd0(d0.getMonth()+1)+'-'+pd0(d0.getDate());
    // ③ [已删] 行动·来源回溯：action.sourceIds（灵感来源）字段已于 2026-10-11 删除，
    //    对应 BACKLINKS.collection/note 上那两条 {label:'行动',ds:'action',via:'sourceIds'}
    //    反向边也一并删除（已成死边）。本段不再测「行动挂收藏→反链」——该功能已不存在；
    //    字段缺失由下方弹窗段的反向断言（「灵感来源」不再出现）守护。
    // ④ 优先级徽标
    a.priority='P0';R.chipsP0=meta();
    a.priority='P2';R.chipsP2=meta();
    a.priority='';R.chipsNoPrio=meta();
    // 今日视图口径：已完成 / 放弃 / 暂停 都不出现；待办 / 推进中 出现（必须切到 today 视图）
    a.priority='P1';a.dueDate='2099-12-31';
    api.ui.tab.action='acttoday';
    var inToday=function(){api.refreshAll();return document.querySelector('#ntPage').textContent.indexOf('__QA行动__')>=0};
    a.status='已完成';R.doneInToday=inToday();
    a.status='放弃';R.droppedInToday=inToday();
    a.status='暂停';R.pausedInToday=inToday();
    a.status='待办';R.todoInToday=inToday();
    a.status='推进中';R.doingInToday=inToday();
    // ⑤ 类型（关卡/任务/行动**共用同一份池**）：起步四项 + 任一处可自增 + 三边同步 + 弹窗速加 + 计数/删除
    var kf=api.dsFields('action').filter(function(f){return f.key==='kind'})[0];
    var tf=api.dsFields('task').filter(function(f){return f.key==='kind'})[0];
    R.kindOpts=optOf(kf);
    R.taskKindOpts=optOf(tf);
    R.kindAdded=B.addKindTo('action','kind','__探针品类__');
    R.kindOptsAfter=B.kindOptsOf('action','kind');
    // 三边同步：在「行动」侧新增 → 关卡/任务侧下拉同时可见（同一存储键 levelKinds）
    R.kindSharedLevel=B.kindOptsOf('level','kind').indexOf('__探针品类__')>=0;
    R.kindSharedTask=B.kindOptsOf('task','kind').indexOf('__探针品类__')>=0;
    a.kind='__探针品类__';api.refreshAll();
    api.openRecord('action',a.id);
    var mroot=document.querySelector('#detailPanel');
    var ksel=mroot?mroot.querySelector('select[data-pf="kind"]'):null;
    R.kindQuickAdd=!!(mroot&&mroot.querySelector('input[data-kindnew="kind"][data-kindds="action"]'));
    if(ksel){
      var hit=null;
      Array.prototype.slice.call(ksel.options).forEach(function(o){if(o.selected)hit=o.value});
      R.kindSelectValue=hit;
    }
    R.kindUsed=B.kindUsedIn('action','kind','__探针品类__');
    if(api.closeModal)api.closeModal();
    a.kind='';
    B.removeKindFrom('action','kind','__探针品类__');
    R.kindRemoved=B.kindOptsOf('action','kind').indexOf('__探针品类__')<0;
    R.kindRemovedEverywhere=B.kindOptsOf('level','kind').indexOf('__探针品类__')<0&&B.kindOptsOf('task','kind').indexOf('__探针品类__')<0;
    // 清理
    acts.pop();
    api.refreshAll();
    R.cleaned=(api.data.dev.actions||[]).indexOf(a)<0;
    return R;
  }

  window.__probe={
    pagesAndViews:pagesAndViews,
    traverseAll:traverseAll,
    recordFields:recordFields,
    modalFields:modalFields,
    s1Checks:s1Checks,
    renameLinkTest:renameLinkTest,
    topicMigration:topicMigration,
    tombstoneTest:tombstoneTest,
    actionChecks:actionChecks,
    badTokens:badTokens,
    ready:true
  };
})();