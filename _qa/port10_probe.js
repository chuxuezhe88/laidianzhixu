// _qa/port10_probe.js —— 外观两态（默认=流光玻璃）/ 删除热量目标 / 任务看板与时间线功能探针
// 口径：真实点击 + 真实渲染断言；所有探针数据用完即清、现场还原。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  function A(){return window.__api}
  function B(){return window.__qaApi2}
  function $(s){return document.querySelector(s)}
  function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  // 【v71】设置页 3 视图 → 1 视图：旧键 pref/data/over 映射到页内左导航格 ui.setTab
  function goto(pg,tab){var api=A();if(pg==='settings'){api.ui.setTab=({pref:'appear',data:'data',over:'over'})[tab]||'account';tab='set'}api.setPage(pg);api.ui.tab[pg]=tab;api.refreshAll()}
  function appOpt(v){return $$('#ntPage .appear-opt').filter(function(e){return e.getAttribute('data-v')===v})[0]}
  function onOpts(){return $$('#ntPage .appear-opt').filter(function(e){return e.className.indexOf(' on')>=0})}

  // ===== ① 外观两态（【2026-10-15】默认＝流光玻璃）：真实点击往返（流光玻璃[默认] ↔ Notion 笔记）=====
  // 【2026-10-30】默认外观改为 Notion 笔记（深色），流光玻璃转为可选皮肤。
  //   本段验证：① 首帧就是 notebook；② 卡片只剩一张且是只读展示块（不是按钮）；
  //   ③ 老偏好不再生效（残留 liquid / 非法值 / 未设置，一律读成 notebook）。
  function appearChecks(){
    var api=A(),q=B(),R={};
    var KEY='wb_xiren_appearance_v1';
    R.firstFrameAttr=document.documentElement.getAttribute('data-appearance');
    var orig=null;
    try{orig=localStorage.getItem(KEY)}catch(e){}
    try{
      goto('settings','pref');
      R.cardCount=$$('#ntPage .appear-opt').length;
      R.buttonCount=$$('#ntPage button.appear-opt').length;
      // ⚠️ 必须只看**卡片**里有没有 Notion，不能扫整页文字：
      //    说明文案里写着「Notion 笔记皮肤已移除」，扫整页会把「已删除」误判成「还在」。
      R.hasNotebook=$$('#ntPage .appear-opt').some(function(e){return tx(e).indexOf('Notion')>=0});
      R.hasLiquidCard=$$('#ntPage .appear-opt').some(function(e){return tx(e).indexOf('流光玻璃')>=0});
      R.hintOnly=tx($('#ntPage')).indexOf('固定 Notion 笔记模式')>=0;
      R.highlighted=$$('#ntPage .appear-opt.on').length;
      // 【v84】getAppearance 已删。这里验的是「旧偏好键不能再改皮肤」——
      //   直接读 attribute：三种 localStorage 状态下都必须是 liquid。
      try{localStorage.setItem(KEY,'liquid')}catch(e){}
      R.getStaleLiquid=document.documentElement.getAttribute('data-appearance');
      try{localStorage.setItem(KEY,'oops')}catch(e){}
      R.getIllegal=document.documentElement.getAttribute('data-appearance');
      try{localStorage.removeItem(KEY)}catch(e){}
      R.getUnset=document.documentElement.getAttribute('data-appearance');
      R.attrNow=document.documentElement.getAttribute('data-appearance');
    }finally{
      try{if(orig==null)localStorage.removeItem(KEY);else localStorage.setItem(KEY,orig)}catch(e){}
      api.refreshAll();
    }
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ② 删除热量目标：设置页无痕 =====
  function dietGoneChecks(){
    var api=A(),R={};
    goto('settings','pref');
    var t=tx($('#ntPage'));
    R.noTargetText=t.indexOf('目标热量')<0;
    R.noSetTarget=!$('#setTarget');
    R.noSaveBtn=!$('#ntPage [data-act="savetarget"]');
    R.nameInputStill=!!$('#setName');
    R.clearsampleStill=!!$('#ntPage [data-act="clearsample"]');
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  // ===== ③ 任务看板：三列 + 推进链 + 卡片开面板 =====
  function boardChecks(){
    var api=A(),R={};
    var tk=api.dsList('task')[0];
    R.tkFound=!!tk;
    if(!tk)return R;
    var orig=tk.status;
    try{
      tk.status='待开始';api.refreshAll();
      goto('task','tsk_brd');
      R.colCount=$$('#ntPage .nt-col').length;
      R.colHeads=$$('#ntPage .nt-col-h').map(tx);
      function cardOf(){return $$('#ntPage .nt-card').filter(function(c){return c.getAttribute('data-id')===tk.id})[0]}
      var card=cardOf();
      R.cardFound=!!card;
      var cols=$$('#ntPage .nt-col');
      R.cardInFirstCol=!!(card&&cols[0]&&card.parentNode===cols[0]);
      var adv=card?card.querySelector('[data-act="adv"]'):null;
      R.advFound=!!adv;
      R.advText=adv?tx(adv):'';
      if(adv)adv.click();
      R.afterAdv=tk.status;
      var card2=cardOf();
      var adv2=card2?card2.querySelector('[data-act="adv"]'):null;
      R.adv2Text=adv2?tx(adv2):'';
      if(adv2)adv2.click();
      R.afterAdv2=tk.status;
      var card3=cardOf();
      R.noMoreBtn=card3?!card3.querySelector('[data-act="adv"]'):null;
      if(card3)card3.click();
      R.panelOpened=!!$('#detailPanel .dp-head');
      if(api.closeModal)api.closeModal();
      R.bad=badTokens($('#ntPage'));
    }finally{
      tk.status=orig;api.refreshAll();
    }
    return R;
  }

  // ===== ④ 任务时间线：due 升序 / 空最后 / 逾期着色 / 行开面板 =====
  function timelineChecks(){
    var api=A(),R={};
    var now=Date.now();
    var t1={id:api.uid(),title:'__p10早__',due:'2000-01-01',status:'待开始',priority:'',levelId:'',kind:'',updatedAt:now,deletedAt:''};
    var t2={id:api.uid(),title:'__p10晚__',due:'2099-12-31',status:'进行中',priority:'',levelId:'',kind:'',updatedAt:now,deletedAt:''};
    var t3={id:api.uid(),title:'__p10无__',due:'',status:'待开始',priority:'',levelId:'',kind:'',updatedAt:now,deletedAt:''};
    api.dsList('task').push(t1,t2,t3);
    try{
      goto('task','tsk_tl');
      // ⚠️ 侧区「今日到期任务」用同一套 .nt-li 渲染 → 必须排除 .page-aside 内的行
      var lis=$$('#ntPage .nt-list .nt-li[data-ds="task"]').filter(function(li){return !li.closest('.page-aside')});
      var iZ=-1,iW=-1,iN=-1;
      lis.forEach(function(li,i){
        var s=tx(li);
        if(s.indexOf('__p10早__')>=0)iZ=i;
        if(s.indexOf('__p10晚__')>=0)iW=i;
        if(s.indexOf('__p10无__')>=0)iN=i;
      });
      R.found=[iZ>=0,iW>=0,iN>=0];
      R.idx={z:iZ,w:iW,n:iN};
      R.orderOk=(iZ>=0&&iW>=0&&iN>=0&&iZ<iW&&iW<iN);
      var liZ=lis[iZ],liN=lis[iN];
      R.overdueRed=!!(liZ&&liZ.querySelector('.gt.red'));
      R.overdueHint=tx(liZ).indexOf('逾期')>=0;
      R.emptyDateDash=!!(liN&&tx(liN.querySelector('.gt')).indexOf('—')>=0);
      R.hasStatusPill=!!(liZ&&liZ.querySelector('.pill'));
      if(liZ)liZ.click();
      R.panelOpened=!!$('#detailPanel .dp-head');
      if(api.closeModal)api.closeModal();
      R.bad=badTokens($('#ntPage'));
    }finally{
      var arr=api.dsList('task');
      [t1.id,t2.id,t3.id].forEach(function(id){
        for(var i=arr.length-1;i>=0;i--){if(arr[i].id===id)arr.splice(i,1)}
      });
      api.refreshAll();
      R.cleaned=!arr.some(function(r){return String(r.title||'').indexOf('__p10')===0});
    }
    return R;
  }

  // ===== ⑤ 遍历抽查（task 四视图 + 偏好页）与视图标签数 =====
  function sweepChecks(){
    var api=A(),R={},bad=[];
    [['task','tasks'],['task','tsk_brd'],['task','tsk_tl'],['habit','habits'],['settings','pref']].forEach(function(pair){
      goto(pair[0],pair[1]);
      var h=badTokens($('#ntPage'));
      if(h.length)bad.push({at:pair.join('/'),hits:h});
    });
    R.bad=bad;
    goto('task','tasks');
    R.vtabCount=$$('#ntPage .nt-vtab').length;
    R.vtabLabels=$$('#ntPage .nt-vtab').map(tx);
    goto('settings','pref');
    return R;
  }

  // ===== ⑥ 表格几何：单元格必须横向排列（2026-10-13 修复的回归防护）=====
  // 背景：裸 .row{display:flex} 曾把 <tr class="row"> 覆盖成 flex → 全部单元格纵向堆叠、列失去对齐
  // （自 v17 前即存在，测试只扫文本 token 抓不到）。本段**自动遍历全站视图**：凡出现
  // 「table.nt-tbl + 数据行 tr.row」的视图均纳入几何检查（不硬编码清单，未来新增表格自动覆盖）。
  function tableGeomChecks(){
    var api=A(),R={},list=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        api.setPage(p.id);api.ui.tab[p.id]=v.key;api.refreshAll();
        var tbl=$('#ntPage table.nt-tbl');
        if(!tbl)return;                       // 该视图无表格 → 跳过
        var tr=tbl.querySelector('tbody tr.row');
        if(!tr)return;                        // 有表无数据行 → 跳过（如空态）
        try{
          var tds=Array.prototype.slice.call(tr.children);
          var r0=tds[0]?tds[0].getBoundingClientRect():null;
          var r1=tds[1]?tds[1].getBoundingClientRect():null;
          var wrap=tbl.parentNode;
          list.push({
            at:p.id+'/'+v.key,
            trDisplay:getComputedStyle(tr).display,
            tdDisplay:tds[0]?getComputedStyle(tds[0]).display:null,
            tdCount:tds.length,
            sameY:!!(r0&&r1&&Math.abs(r0.top-r1.top)<2),
            xAsc:!!(r0&&r1&&r1.left>r0.left),
            wrap:!!(wrap&&String(wrap.className||'').indexOf('nt-tblwrap')>=0),
            wrapOverflow:wrap?getComputedStyle(wrap).overflowX:null
          });
        }catch(e){list.push({at:p.id+'/'+v.key,err:e.message})}
      });
    });
    R.list=list;
    R.bad=badTokens($('#ntPage'));
    return R;
  }

  window.__port10probe={
    appearChecks:appearChecks,
    dietGoneChecks:dietGoneChecks,
    boardChecks:boardChecks,
    timelineChecks:timelineChecks,
    sweepChecks:sweepChecks,
    tableGeomChecks:tableGeomChecks
  };
})();
