// _qa/port1_probe.js —— Notion 移植·第一批 功能探针（注入到应用副本里运行）
// 口径：只验「新字段真的进了记录弹窗 / 新边真的出现在关联面板 / 新列真的进了表格配置」，
// 不重复 data.js 的静态断言。记录编辑器默认在 #detailPanel（滴答二期右栏面板；窄屏才回落 #modalRoot）。
// ⚠️ 标量字段（select/date/number/text/textarea）的控件带 data-pf="<key>"；
//    tags 字段渲染成一串 .nchip[data-act="tagtoggle"][data-key="<key>"]，**没有 data-pf**，须分开判。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(sel,root){return (root||document).querySelector(sel)}
  function $$(sel,root){return Array.prototype.slice.call((root||document).querySelectorAll(sel))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function esc2html(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;')}

  // 打开 ds 第 idx 条记录的弹窗，读出：标量字段 data-pf 集合 + 字段行标签序列 + tags chip 键
  function readModal(ds,idx){
    var api=A();
    var rec=api.dsList(ds)[idx||0];
    if(!rec)return null;
    var modal=$('#detailPanel');
    if(!modal)return {err:'no #detailPanel'};
    api.openRecord(ds,rec.id);
    var scope=$('#detailPanel');
    var pfs=$$('[data-pf]',scope).map(function(e){return e.getAttribute('data-pf')});
    var pfu={};pfs.forEach(function(k){pfu[k]=true});
    var chips=$$('.nchip[data-act="tagtoggle"]',scope).map(function(e){return e.getAttribute('data-key')});
    var chipu={};chips.forEach(function(k){chipu[k]=true});
    var labels=$$('.nprow .npk span',scope).map(tx);
    return {recId:rec.id,pf:pfu,pfList:pfs,chip:chipu,chipList:chips,labels:labels,bad:badTokens(scope)};
  }
  // 标量字段在弹窗（data-pf 或 tags chip 任一命中即算「字段已呈现」）
  function shown(R,k){return !!(R&&((R.pf&&R.pf[k])||(R.chip&&R.chip[k])))}
  function scalar(R,k){return !!(R&&R.pf&&R.pf[k])}
  function tagged(R,k){return !!(R&&R.chip&&R.chip[k])}

  // ---------- ① level 弹窗：priority(P0/P1/P2) / kind / achievedAt ----------
  function levelModal(){
    var R=readModal('level',0);if(!R)return {err:'no level rec'};
    if(R.err)return R;
    var scope=$('#detailPanel');
    var kindSel=null;
    $$('select[data-pf]',scope).forEach(function(s){if(s.getAttribute('data-pf')==='kind')kindSel=s});
    var kindOpts=kindSel?Array.prototype.slice.call(kindSel.options).map(function(o){return o.value}):[];
    var addBox=scope?scope.querySelector('.nt-kindnew[data-kindds="level"]'):null;
    return {
      priority:scalar(R,'priority'),kind:scalar(R,'kind'),achievedAt:scalar(R,'achievedAt'),
      name:scalar(R,'name'),qualityId:scalar(R,'qualityId'),
      priorityIsAfterStatus:(R.pfList.indexOf('priority')>R.pfList.indexOf('status')),
      kindIsAfterPriority:(R.pfList.indexOf('kind')>R.pfList.indexOf('priority')),
      achievedBeforeNote:(R.pfList.indexOf('achievedAt')>=0&&R.pfList.indexOf('achievedAt')<R.pfList.indexOf('note')),
      kindOpts:kindOpts,
      kindHas4:['科研','学习','生活','健康'].every(function(k){return kindOpts.indexOf(k)>=0}),
      kindNoOldLiteral:kindOpts.indexOf('关卡')<0&&kindOpts.indexOf('事件')<0,
      kindAddBoxFound:!!addBox,
      kindAddBoxDs:addBox?addBox.getAttribute('data-kindds'):null,
      allPf:R.pfList,labels:R.labels,bad:R.bad
    };
  }

  // ---------- ①b level 弹窗「类型速加」全链路（输入 → 回车 → 落库 → 选中 → 下拉出现 → 还原） ----------
  function levelKindAddFlow(){
    var api=A(),R={};
    var rec=api.dsList('level')[0];if(!rec)return {err:'no level rec'};
    var origKind=rec.kind;                     // ⚠️ 必须在改动前抓原值
    var origKinds=(api.data.settings.levelKinds||[]).slice();
    var origCollect=(api.data.settings.collectKinds||[]).slice();
    api.openRecord('level',rec.id);
    var scope=$('#detailPanel');
    var inp=scope?scope.querySelector('.nt-kindnew[data-kindds="level"]'):null;
    R.inputFound=!!inp;
    if(inp){inp.value='副业';dispatchEnter(inp)}
    R.levelKindsNow=(api.data.settings.levelKinds||[]).slice();
    R.persisted=R.levelKindsNow.indexOf('副业')>=0;
    R.noBleedToCollect=(api.data.settings.collectKinds||[]).indexOf('副业')<0;
    R.recKindNow=rec.kind;
    R.selectedImmediately=(rec.kind==='副业');
    // 下拉应已含新项且已选中
    var scope2=$('#detailPanel'),sel=null;
    $$('select[data-pf]',scope2).forEach(function(s){if(s.getAttribute('data-pf')==='kind')sel=s});
    R.optsAfterAdd=sel?Array.prototype.slice.call(sel.options).map(function(o){return o.value}):[];
    R.newOptVisible=R.optsAfterAdd.indexOf('副业')>=0;
    R.selValueAfterAdd=sel?sel.value:'';
    R.modalBad=badTokens(scope2);
    // 保存后仍在：直接读内存（等价于 scheduleSave 后持久化对象）
    R.stillAfterSave=((api.data.settings.levelKinds||[]).indexOf('副业')>=0)&&rec.kind==='副业';
    api.closeModal();
    // 还原
    api.data.settings.levelKinds=origKinds.slice();
    api.data.settings.collectKinds=origCollect.slice();
    rec.kind=origKind;
    api.refreshAll();
    R.restored=((api.data.settings.levelKinds||[]).join(',')===origKinds.join(','))&&rec.kind===origKind;
    return R;
  }

  // ---------- ①c collection.kind 原路径回归（也带 data-kindds="collection"） ----------
  function collectionKindRegression(){
    var api=A(),R={};
    var rec=api.dsList('collection')[0];if(!rec)return {err:'no collection rec'};
    api.openRecord('collection',rec.id);
    var scope=$('#detailPanel'),sel=null;
    $$('select[data-pf]',scope).forEach(function(s){if(s.getAttribute('data-pf')==='kind')sel=s});
    R.opts=sel?Array.prototype.slice.call(sel.options).map(function(o){return o.value}):[];
    R.has9=['书','文章','课程','文档','电影','剧集','番剧','纪录片','综艺'].every(function(k){return R.opts.indexOf(k)>=0});
    var box=scope?scope.querySelector('.nt-kindnew[data-kindds="collection"]'):null;
    R.addBoxFound=!!box;
    R.addBoxDs=box?box.getAttribute('data-kindds'):null;
    api.closeModal();
    return R;
  }
  function dispatchEnter(el){
    var ev;
    if(typeof KeyboardEvent==='function')ev=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
    else if(document.createEvent){ev=document.createEvent('Event');ev.initEvent('keydown',true,true);ev.keyCode=13;ev.key='Enter'}
    el.dispatchEvent(ev);
  }

  // ---------- ①d 孤儿值保护：kind 不在选项表内时，必须**追加**真 option、其余选项完好且被选中 ----------
  // 口径：先按正常值读一次下拉作为基线，再把记录 kind 改成表外的值读一次。
  //   断言 = 选项数 +1、基线选项**逐项保序存在**（首项不被顶替）、末项为孤儿值、select.value 为孤儿值。
  function kindSelect(ds,key){
    var scope=$('#detailPanel');if(!scope)return null;
    var sel=null;
    $$('select[data-pf]',scope).forEach(function(s){if(s.getAttribute('data-pf')===key)sel=s});
    if(!sel)return null;
    return {
      values:Array.prototype.slice.call(sel.options).map(function(o){return o.getAttribute('value')}),
      labels:Array.prototype.slice.call(sel.options).map(function(o){return o.textContent}),
      value:sel.value,index:sel.selectedIndex
    };
  }
  function orphanOne(ds,key,badVal){
    var api=A(),R={};
    var rec=api.dsList(ds)[0];if(!rec)return {err:'no rec '+ds};
    var orig=rec[key];                         // ⚠️ 改动前抓原值
    // 基线：原值合法（种子数据的 kind 都在表内）
    api.openRecord(ds,rec.id);
    var base=kindSelect(ds,key);
    R.base=base?base.values:null;
    R.baseCount=base?base.values.length:null;
    api.closeModal();
    // 孤儿场景
    rec[key]=badVal;
    api.openRecord(ds,rec.id);
    var o=kindSelect(ds,key);
    R.orphan=o?o.values:null;
    R.orphanCount=o?o.values.length:null;
    R.firstValue=o?o.values[0]:null;
    R.firstLabel=o?o.labels[0]:null;
    R.selValue=o?o.value:null;
    R.selIndex=o?o.index:null;
    R.lastValue=o?o.values[o.values.length-1]:null;
    if(base&&o){
      R.grewByOne=(o.values.length===base.values.length+1);
      // 基线选项必须**逐项保序**保留（用 getAttribute('value') 防 HTML 归一化差异）
      R.basePreserved=base.values.every(function(x,i){return o.values[i]===x});
      R.baseLabelsPreserved=base.labels.every(function(x,i){return o.labels[i]===x});
      R.firstNotClobbered=(o.values[0]===base.values[0]);
      R.orphanSelected=(o.value===badVal);
      R.orphanIsLast=(o.values[o.values.length-1]===badVal);
    }
    R.modalBad=badTokens($('#detailPanel'));
    api.closeModal();
    // 还原
    rec[key]=orig;
    api.refreshAll();
    R.restored=(rec[key]===orig);
    return R;
  }
  function orphanChecks(){
    return {level:orphanOne('level','kind','孤立值X'),collection:orphanOne('collection','kind','孤立值Y')};
  }

  // ---------- ② collection 弹窗：author/year/url（标量）+ taskIds/ideaIds/sourceIds（【2026-10-16】tags→select） ----------
  function collectionModal(){
    var R=readModal('collection',0);if(!R)return {err:'no collection rec'};
    if(R.err)return R;
    return {
      author:scalar(R,'author'),year:scalar(R,'year'),url:scalar(R,'url'),
      // 改单选后：字段走 [data-pf]（select 也带 data-pf）→ 用 scalar 检测；chip 计数应为 0
      taskIds:scalar(R,'taskIds'),ideaIds:scalar(R,'ideaIds'),
      taskChipCount:(R.chipList||[]).filter(function(k){return k==='taskIds'}).length,
      ideaChipCount:(R.chipList||[]).filter(function(k){return k==='ideaIds'}).length,
      sourceIdsStill:scalar(R,'sourceIds'),
      sourceChipCount:(R.chipList||[]).filter(function(k){return k==='sourceIds'}).length,
      refChipStill:(R.chipList||[]).indexOf('refIds')>=0,
      allPf:R.pfList,allChips:R.chipList,bad:R.bad
    };
  }

  // ---------- ③ note 弹窗：ideaIds ----------
  function noteModal(){
    var R=readModal('note',0);if(!R)return {err:'no note rec'};
    if(R.err)return R;
    return {ideaIds:tagged(R,'ideaIds'),sourceIdsStill:tagged(R,'sourceIds'),allChips:R.chipList,bad:R.bad};
  }

  // ---------- ④ topic 弹窗：createdAt ----------
  function topicModal(){
    var R=readModal('topic',0);if(!R)return {err:'no topic rec'};
    if(R.err)return R;
    return {createdAt:scalar(R,'createdAt'),allPf:R.pfList,bad:R.bad};
  }

  // ---------- ⑤ task / action / ending 新字段 ----------
  function otherModals(){
    var t=readModal('task',0),a=readModal('action',0),e=readModal('ending',0),R={};
    if(t&&!t.err){R.taskCompletedAt=scalar(t,'completedAt');R.taskBad=t.bad}
    if(a&&!a.err){R.actionCompletedAt=scalar(a,'completedAt');R.actionBad=a.bad}
    if(e&&!e.err){R.endingPriority=scalar(e,'priority');R.endingAchievedAt=scalar(e,'achievedAt');R.endingBad=e.bad}
    return R;
  }

  // ---------- ⑥ 可写性：改 level.priority 后落库并能还原（不改派生） ----------
  function writeabilityCheck(){
    var api=A(),R={};
    var lv=api.dsList('level')[0];if(!lv)return {err:'no level'};
    var before=lv.priority;
    lv.priority='P1';
    R.wrote=(lv.priority==='P1');
    lv.priority=before;
    R.restored=(lv.priority===before);
    // 新字段写入不得破坏派生（levelStats 仍可算）
    var st=null;try{st=api.levelStats?api.levelStats(lv.id):null}catch(e){R.statsErr=e.message}
    R.statsOk=(st===null)||(typeof st.pct==='number');
    return R;
  }

  // ---------- ⑦ BACKLINKS：新边存在 + 真查一次子项 ----------
  function backlinkChecks(){
    var api=A(),R={},bl=(window.__qaApi2&&window.__qaApi2.backlinks)||{};
    R.taskHasCollection=(bl.task||[]).some(function(e){return e.ds==='collection'&&e.fk==='taskIds'});
    R.ideaHasNote=(bl.idea||[]).some(function(e){return e.ds==='note'&&e.fk==='ideaIds'});
    R.ideaHasCollection=(bl.idea||[]).some(function(e){return e.ds==='collection'&&e.fk==='ideaIds'});
    R.ideaHasMplan=(bl.idea||[]).some(function(e){return e.ds==='mplan'&&e.fk==='ideaId'});
    // 真查：给 task 挂一条 collection.taskIds 指向它 → backlinksOf('task',id) 应命中 collection
    var task=api.dsList('task')[0],col=api.dsList('collection')[0];
    if(task&&col){
      var old=col.taskIds;
      col.taskIds=[task.id];
      var hit=api.backlinksOf('task',task.id);
      R.taskBacklinkHit=(hit||[]).some(function(g){return g.ds==='collection'});
      var labels={};hit.forEach(function(g){labels[g.label]=(g.rows||[]).length});
      R.taskBacklinkLabels=labels;
      col.taskIds=old;
      R.restored=(col.taskIds===old);
    }
    var idea=api.dsList('idea')[0],note=api.dsList('note')[0];
    if(idea&&note){
      var old2=note.ideaIds;
      note.ideaIds=[idea.id];
      var hit2=api.backlinksOf('idea',idea.id);
      R.ideaNoteHit=(hit2||[]).some(function(g){return g.ds==='note'});
      note.ideaIds=old2;
      R.ideaRestored=(note.ideaIds===old2);
    }
    return R;
  }

  // ---------- ⑧ 视图配置：新列 / 新 extra ----------
  function viewCfgChecks(){
    var api=A(),R={};
    function view(pageId,viewKey){
      var p=null;(api.PAGES||[]).forEach(function(x){if(x.id===pageId)p=x});
      if(!p)return null;var v=null;p.views.forEach(function(x){if(x.key===viewKey)v=x});return v;
    }
    var ll=view('level','list'),la=view('library','all'),el=view('ending','list'),tt=view('task','tasks'),lb=view('level','board');
    R.levelListCols=ll&&ll.cols;
    R.libraryAllCols=la&&la.cols;
    R.endingListCols=el&&el.cols;
    R.levelHasPriority=(R.levelListCols||[]).indexOf('priority')>=0;
    R.libraryHasAuthor=(R.libraryAllCols||[]).indexOf('author')>=0;
    R.libraryHasYear=(R.libraryAllCols||[]).indexOf('year')>=0;
    R.endingHasPriority=(R.endingListCols||[]).indexOf('priority')>=0;
    R.levelListHasRemain=!!(ll&&ll.extra&&ll.extra.some(function(e){return e.label==='剩余时间'}));
    R.taskHasCountdown=!!(tt&&tt.extra&&tt.extra.some(function(e){return e.label==='倒计时'}));
    // 剩余时间/倒计时的取值函数可跑（不抛）
    var lvl=api.dsList('level')[0],tk=api.dsList('task')[0];
    try{R.remainVal=(ll.extra.filter(function(e){return e.label==='剩余时间'})[0].get(lvl));R.remainThrew=null}
    catch(e){R.remainThrew=e.message}
    try{R.countdownVal=(tt.extra.filter(function(e){return e.label==='倒计时'})[0].get(tk));R.countdownThrew=null}
    catch(e){R.countdownThrew=e.message}
    // level/board 白名单必须含全部 3 个新键（否则弹窗静默丢字段）
    var wl=null;
    if(lb&&lb.sections){lb.sections.forEach(function(s){if(s.fields)wl=s.fields})}
    R.boardWhitelist=wl;
    R.whitelistHasPriority=!!(wl&&wl.indexOf('priority')>=0);
    R.whitelistHasKind=!!(wl&&wl.indexOf('kind')>=0);
    R.whitelistHasAchievedAt=!!(wl&&wl.indexOf('achievedAt')>=0);
    return R;
  }

  // ---------- ⑨ 全站遍历：15 页 × 全部视图无脏标记（回归兜底） ----------
  function traverseAll(){
    var api=A(),R={pages:0,views:0,bad:[]};
    (api.PAGES||[]).forEach(function(p){
      R.pages++;
      p.views.forEach(function(v){
        R.views++;
        try{api.setPage(p.id);api.ui.tab[p.id]=v.key;api.refreshAll()}catch(e){R.bad.push(p.id+'/'+v.key+':threw:'+e.message)}
        var host=$('#ntPage')||document.body;
        var b=badTokens(host);
        if(b.length)R.bad.push(p.id+'/'+v.key+':'+b.join(','));
      });
    });
    R.dirty=R.bad.length;
    return R;
  }

  window.__port1probe={
    levelModal:levelModal,collectionModal:collectionModal,noteModal:noteModal,
    topicModal:topicModal,otherModals:otherModals,writeabilityCheck:writeabilityCheck,
    backlinkChecks:backlinkChecks,viewCfgChecks:viewCfgChecks,traverseAll:traverseAll,
    levelKindAddFlow:levelKindAddFlow,collectionKindRegression:collectionKindRegression,
    orphanChecks:orphanChecks
  };
})();
