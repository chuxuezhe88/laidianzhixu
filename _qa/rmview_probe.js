// _qa/rmview_probe.js —— 减视图 / 减字段专项探针（注入到应用副本）
// 覆盖两件事：① action 页「列表」视图已删（含老用户 ui.tab.action='alist' 残留的回落）
//           ② action 的 sourceIds 字段已删（且未误伤 collection/note 的同构字段与反链）
// ⚠️ 本文件禁止出现 script 闭合标签样式子串（会截断内联脚本块），注释里也别写。
(function(){
  var MAXW=1500;
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(e){return e?(e.textContent||'').replace(/\s+/g,' ').trim():''}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',hits=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(tk){
      if(t.indexOf(tk)>=0)hits.push(tk);
    });
    return hits;
  }
  function A(){return window.__api}
  function B(){return window.__qaApi2}

  function waitData(cb){
    var t=0;
    (function poll(){
      if(window.__api&&window.__api.data){cb();return}
      if(t++>MAXW){console.log('PROBE_TIMEOUT');return}
      setTimeout(poll,20);
    })();
  }

  // ---------- 1) action 页视图清单 ----------
  function viewChecks(){
    var api=A(),R={};
    var page=api.PAGES.filter(function(p){return p.id==='action'})[0];
    R.pageFound=!!page;
    R.keys=page.views.map(function(v){return v.key});
    R.labels=page.views.map(function(v){return v.label});
    R.count=page.views.length;
    // 全站口径：确认没有**任何**页还存在键 alist / 标签「列表」在 action 页
    R.anyAlistKey=false;
    R.actionHasListLabel=false;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        if(v.key==='alist')R.anyAlistKey=true;
        if(p.id==='action'&&v.label==='列表')R.actionHasListLabel=true;
      });
    });
    R.totalViews=0;
    api.PAGES.forEach(function(p){R.totalViews+=p.views.length});
    return R;
  }

  // ---------- 2) 老用户 ui.tab.action='alist' 残留 → 必须回落，不白屏 ----------
  // 这是删视图的核心风险点：真跑一遍「写入非法 tab 键 → 切页 → 刷新」。
  function staleTabChecks(){
    var api=A(),R={};
    var main=$('#ntPage');

    // 2a. 直接切到 action 页，此时 ui.tab.action 是合法键
    api.setPage('action');
    R.okPage=api.ui.page==='action';

    // 2b. 模拟老用户 localStorage 残留：把 tab 指向已删除的视图键
    api.ui.tab.action='alist';
    R.injected=api.ui.tab.action;
    // 2c. 重新切页（走 setPage → refreshAll 全链）+ 显式刷新，两条路径都要试
    var threw=null;
    try{api.setPage('action')}catch(e){threw=e.message}
    R.setPageThrew=threw;
    R.tabAfterSetPage=api.ui.tab.action;
    R.curViewKey=(function(){var v=api.curView();return v?v.key:null})();
    R.renderedChildren=main.children.length;
    R.renderedTextLen=tx(main).length;
    R.badAfterSetPage=badTokens(main);

    // 2d. 切到别的页再切回来（跨页往返，最贴近真实使用）
    api.setPage('home');
    api.ui.tab.action='alist';
    try{api.setPage('action')}catch(e){R.roundTripThrew=e.message}
    R.tabAfterRoundTrip=api.ui.tab.action;
    R.roundTripRendered=tx(main).length;
    R.roundTripBad=badTokens(main);
    // vtabs 高亮必须落在某个真实视图上
    R.onTabCount=$$('#ntPage .nt-vtab.on').length;
    R.onTabKey=(function(){var e=$('#ntPage .nt-vtab.on');return e?e.getAttribute('data-vtab'):null})();
    R.vtabCount=$$('#ntPage .nt-vtab').length;

    // 2e. 非法 tab 键也不能让「视图标签条」整体消失
    api.ui.tab.action='alist';
    api.refreshAll();
    R.vtabCountStale=$$('#ntPage .nt-vtab').length;
    R.onTabKeyStale=(function(){var e=$('#ntPage .nt-vtab.on');return e?e.getAttribute('data-vtab'):null})();
    R.bodyHtmlLen=(main.innerHTML||'').length;

    // 2f. 还原
    api.setPage('action');
    return R;
  }

  // ---------- 3) action 字段表 ----------
  function fieldChecks(){
    var api=A(),R={};
    R.actionFields=api.dsFields('action').map(function(f){return f.key});
    R.hasSourceIds=R.actionFields.indexOf('sourceIds')>=0;
    // 反向断言：collection / note 的同构字段必须仍在
    R.collectionFields=api.dsFields('collection').map(function(f){return f.key});
    R.noteFields=api.dsFields('note').map(function(f){return f.key});
    R.collectionHasSourceIds=R.collectionFields.indexOf('sourceIds')>=0;
    R.noteHasSourceIds=R.noteFields.indexOf('sourceIds')>=0;
    R.collectionSrcLabel=(function(){
      var f=api.dsFields('collection').filter(function(x){return x.key==='sourceIds'})[0];
      return f?f.label:null})();
    R.noteSrcLabel=(function(){
      var f=api.dsFields('note').filter(function(x){return x.key==='sourceIds'})[0];
      return f?f.label:null})();
    // 选项仍能派生（公共设施 sourceOpts 未被误删）
    R.collectionSrcOptCount=(function(){
      var f=api.dsFields('collection').filter(function(x){return x.key==='sourceIds'})[0];
      try{return f.options().length}catch(e){return 'ERR:'+e.message}})();
    R.noteSrcOptCount=(function(){
      var f=api.dsFields('note').filter(function(x){return x.key==='sourceIds'})[0];
      try{return f.options().length}catch(e){return 'ERR:'+e.message}})();
    return R;
  }

  // ---------- 4) BACKLINKS 死边已清 / 互引边仍在 ----------
  function backlinkChecks(){
    var api=A(),b=B(),R={};
    R.collectionEdges=(b.backlinks.collection||[]).map(function(e){return e.label+'>'+e.ds});
    R.noteEdges=(b.backlinks.note||[]).map(function(e){return e.label+'>'+e.ds});
    R.actionEdges=(b.backlinks.action||[]).map(function(e){return e.label+'>'+e.ds});
    R.collectionHasActionEdge=(b.backlinks.collection||[]).some(function(e){return e.ds==='action'});
    R.noteHasActionEdge=(b.backlinks.note||[]).some(function(e){return e.ds==='action'});
    R.collectionKeepsNote=!R.collectionHasActionEdge&&R.collectionEdges.indexOf('笔记>note')>=0;
    R.noteKeepsCollection=R.noteEdges.indexOf('收藏>collection')>=0;

    // 真实反链：造一条「笔记 → 收藏」的 sourceIds，开收藏记录看反链
    var col=api.dsList('collection')[0];
    var notes=api.dsList('note');
    R.backup=notes.map(function(n){return n.sourceIds});
    if(col&&notes.length){
      notes[0].sourceIds=['collection:'+col.id];
      var bl=api.backlinksOf('collection',col.id)||[];
      R.blShape=bl.map(function(g){return g.label+':'+g.ds+':'+g.rows.length});
      R.blHasNote=bl.some(function(g){return g.ds==='note'&&g.rows.length>0});
      R.blHasAction=bl.some(function(g){return g.ds==='action'});
    }
    // 还原
    notes.forEach(function(n,i){n.sourceIds=R.backup[i]});
    return R;
  }

  // ---------- 5) 弹窗：action 无「灵感来源」行；collection/note 的「来源」行仍在且可选 ----------
  function modalChecks(){
    var api=A(),R={};
    var modal=$('#detailPanel');

    // ⚠️ 字段行没有 data-fkey：结构是 .nprow > (.npk > span=字段标签) + .npv。
    // sourceIds 是 type:'tags' → 渲染成一串 .nchip[data-act="tagtoggle"][data-key="sourceIds"]，
    // **不是 <select>**（见 panelInput 的 tags 分支）。别按 select 去找。
    function openAndRead(ds){
      var rec=api.dsList(ds)[0];
      if(!rec)return null;
      api.openRecord(ds,rec.id);
      var secTitles=$$('.npsect span',modal).map(tx);
      var labels=$$('.nprow .npk span',modal).map(tx);
      var srcChips=$$('.nchip[data-act="tagtoggle"][data-key="sourceIds"]',modal);
      // 【2026-10-16】collection 侧 sourceIds 已改单选（select）→ 额外探测下拉的存在与可选数
      var srcSel=modal.querySelector('select[data-pf="sourceIds"]');
      var srcOpts=srcSel?Array.prototype.slice.call(srcSel.options).filter(function(o){return o.value}).length:0;
      return {
        rec:rec,
        secTitles:secTitles,
        labels:labels,                       // 第2节所有字段的标签文本
        hasInspiration:labels.indexOf('灵感来源')>=0,
        hasSource:labels.indexOf('来源')>=0,
        chipCount:srcChips.length,
        chipTexts:srcChips.map(tx),
        srcSelPresent:!!srcSel,
        srcSelOpts:srcOpts,
        subTabs:$$('[data-subtab]',modal).map(function(e){return e.getAttribute('data-subtab')}),
        text:tx(modal),
        bad:badTokens(modal)
      };
    }

    // 5a. action 弹窗：不得出现「灵感来源」
    api.setPage('action');
    var a=openAndRead('action');
    R.actionOpen=!!a;
    R.actionLabels=a?a.labels:[];
    R.actionSecTitles=a?a.secTitles:[];
    R.actionHasInspiration=a?a.hasInspiration:null;
    R.actionTextHasInspiration=a?(a.text.indexOf('灵感来源')>=0):null;
    R.actionSrcChips=a?a.chipCount:null;
    R.actionBad=a?a.bad:null;

    // 5b. collection 弹窗：「来源」行仍在，且能选出选项
    api.setPage('library');
    var c=openAndRead('collection');
    R.collectionOpen=!!c;
    R.collectionHasSource=c?c.hasSource:null;
    R.collectionSecTitles=c?c.secTitles:[];
    R.collectionChipCount=c?c.chipCount:null;
    R.collectionChipSample=c?(c.chipTexts.slice(0,3)):null;
    R.collectionSrcSel=c?c.srcSelPresent:null;
    R.collectionSrcOpts=c?c.srcSelOpts:null;
    R.collectionBad=c?c.bad:null;

    // 5c. note 弹窗：「来源」行仍在
    api.setPage('knowledge');
    var n=openAndRead('note');
    R.noteOpen=!!n;
    R.noteHasSource=n?n.hasSource:null;
    R.noteChipCount=n?n.chipCount:null;
    R.noteBad=n?n.bad:null;

    // 5d. 收藏记录的灵感来源反链在弹窗「关联」节可见（未被误伤）
    var col=api.dsList('collection')[0],notes=api.dsList('note');
    var bk=notes.map(function(x){return x.sourceIds});
    if(col&&notes.length){
      notes[0].sourceIds=['collection:'+col.id];
      api.openRecord('collection',col.id);
      R.blSubTabs=$$('[data-subtab]',modal).map(function(e){return e.getAttribute('data-subtab')});
      R.blInModalText=tx(modal);
      // 反链行里的子记录标题（cut 到 40 字符，取笔记标题前 6 字做包含判定）
      var frag=String(notes[0].title||'').slice(0,4);
      R.blNoteTitle=frag;
      R.blInModalHasNote=!!frag&&R.blInModalText.indexOf(frag)>=0;
      // 记录级子标签里不得再有 action
      R.blSubTabsHasAction=R.blSubTabs.indexOf('action')>=0;
      R.blInModalBad=badTokens(modal);
    }
    notes.forEach(function(x,i){x.sourceIds=bk[i]});

    api.closeModal();
    R.closed=!api.ui.modal;
    return R;
  }

  // ---------- 6) 全量遍历（13 页 × 全部视图），断言无脏标记 ----------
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
          BAD.push({at:p.id+'/'+v.key,hits:['THROW:'+e.message]});
        }
      });
    });
    return {checked:count,bad:BAD};
  }

  // ---------- 7) normalize 白名单：旧数据里的 action.sourceIds 残留键被抹掉 ----------
  function normalizeChecks(){
    var api=A(),b=B(),R={};
    try{
      var old={version:1,dev:{tasks:[],actions:[
        {id:'a1',name:'旧行动',taskId:'',done:false,status:'',priority:'',
         startDate:'',dueDate:'',sourceIds:['collection:xxx'],note:'',order:99}
      ],bugs:[],releases:[]},
        content:{collection:[{id:'c1',name:'旧收藏',sourceIds:['note:n1'],kind:'书',status:'未开始'}],
                 notes:[{id:'n1',title:'旧笔记',sourceIds:['collection:c1'],createdAt:'2026-01-01'}],
                 topics:[],books:[],}};
      var n=b.normalize(old);
      var a=n.dev.actions[0];
      R.actionHasResidualSourceIds=Object.prototype.hasOwnProperty.call(a,'sourceIds');
      R.actionResidual=String(a.sourceIds);
      R.actionHasResidualOrder=Object.prototype.hasOwnProperty.call(a,'order');
      // 残留键虽在存储里，但不在 dsFields → 所有渲染路径（弹窗/表格/搜索）都看不到它
      R.actionFieldKeys=A().dsFields('action').map(function(f){return f.key});
      R.residualKeyNotInFields=R.actionFieldKeys.indexOf('sourceIds')<0;
      // 反向断言：collection/note 的 sourceIds 必须被保留（白名单没误伤）
      R.collectionKept=n.content.collection[0].sourceIds;
      R.noteKept=n.content.notes[0].sourceIds;
    }catch(e){R.err=e.message}
    return R;
  }

  window.__rmprobe={
    waitData:waitData,viewChecks:viewChecks,staleTabChecks:staleTabChecks,
    fieldChecks:fieldChecks,backlinkChecks:backlinkChecks,modalChecks:modalChecks,
    traverseAll:traverseAll,normalizeChecks:normalizeChecks,ready:true
  };
})();
