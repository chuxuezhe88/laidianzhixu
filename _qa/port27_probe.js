// _qa/port27_probe.js —— 【2026-10-28·终验】本轮三项收尾的**证伪探针**（页面内执行，结果交 port27.js 断言）
//   ① 类型候选并集：5 个视图筛选条 + 任务页页级「全部类型」都要出现池外历史值；
//      候选**不被自己的筛选吃掉**；筛选真生效（行数 / 共 N 条）；清空恢复；
//      data.settings.levelKinds 前**后逐字一致**（不许回写）。
//   ② 全站 51 视图 kind 控件唯一性：任何视图出现 2 个 kind 下拉即判红（给扫出明细，不在探针里判死）。
//   ③ 分组竖线 .vcfg-sep：白名单恰 1 条 / 其余 0 条（含 checkin/logs、action/board、task/board 这类
//      「有分组排序但没有筛选条」的视图）；必须是**独立元素**（span + 有尺寸 + 无伪元素规则）。
//   ④ 51 视图 toolbarHTML 的 <div> 自平衡（回归守卫）。
// 探针只**测量**，判定与文案全在 port27.js（红/绿可读）。ES5，不用箭头函数 / let / const。
(function(){
  'use strict';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function J(x){return JSON.stringify(x)}
  function goto(pg,key){var api=A();api.setPage(pg);api.ui.tab[pg]=key;api.refreshAll()}
  function listRows(){return $$('#ntPage .page-primary .nt-li')}
  function tblRows(){return $$('#ntPage .page-primary table.nt-tbl tbody tr.row')}
  function rowTitles(){
    var rows=listRows();
    if(!rows.length)rows=tblRows();
    return rows.map(function(el){return tx(el)});
  }
  function toolCount(){
    var m=tx($('#ntPage .nt-tool .left')).match(/共\s*(\d+)\s*条/);
    return m?Number(m[1]):null;
  }
  function vsel(k){return $('#ntPage .nt-tool select[data-vfilter="'+k+'"]')}
  function psel(k){return $('#ntPage .nt-tool select[data-pgfilter="'+k+'"]')}
  function optVals(el){
    if(!el)return null;
    return $$('option',el).map(function(o){return String(o.getAttribute('value')==null?'':o.getAttribute('value'))});
  }
  function optLabels(el){
    if(!el)return null;
    return $$('option',el).map(tx);
  }
  function fire(el){
    var ev=document.createEvent('Event');
    ev.initEvent('change',true,true);
    el.dispatchEvent(ev);
  }
  function chooseEl(el,val){
    if(!el)return false;
    el.value=val;
    fire(el);
    return true;
  }
  function choose(k,val){return chooseEl(vsel(k),val)}
  function choosePg(k,val){return chooseEl(psel(k),val)}
  function cleanState(){
    var api=A();
    api.ui.vfilter={};
    api.ui.filter={};
    api.refreshAll();
  }
  function snap(){
    var api=A();
    return {a:api.data.dev.actions,t:api.data.dev.tasks,
      vf:JSON.parse(J(api.ui.vfilter||{})),fl:JSON.parse(J(api.ui.filter||{})),
      pool:JSON.parse(J(api.data.settings.levelKinds||[]))};
  }
  function restore(s){
    var api=A();
    api.data.dev.actions=s.a;api.data.dev.tasks=s.t;
    api.ui.vfilter=s.vf;api.ui.filter=s.fl;
    api.data.settings.levelKinds=s.pool;
    api.refreshAll();
  }
  // 结果集精确等于 codes（数量一致 + 前缀命中 + 无重复）
  function only(titles,codes){
    if(!Array.isArray(titles)||titles.length!==codes.length)return false;
    var i,j,seen={};
    for(i=0;i<codes.length;i++){
      var hit=false;
      for(j=0;j<titles.length;j++)if(titles[j].indexOf(codes[i])===0)hit=true;
      if(!hit)return false;
    }
    for(i=0;i<titles.length;i++){
      var c=titles[i].slice(0,2);
      if(seen[c])return false;
      seen[c]=1;
    }
    return true;
  }

  // ===== 夹具：行动一条池外值 + 任务一条池外值（两条不同的自由值，用来验证数据集不相串）=====
  function fixture(){
    var api=A(),R={};
    var t=api.todayStr();
    var pool=(api.data.settings.levelKinds||[]).slice();
    R.kindPool0=pool[0]||'科研';
    R.freeA='池外·行动X';       // 只出现在 action 上（A1）
    R.freeB='池外·行动Y';       // 第二条池外值（A3）——用来验证「筛 A 的时候 B 不能被筛没」
    R.freeT='池外·任务T';       // 只出现在 task 上
    R.kindPool1=pool[1]||'学习'; // 记录里**故意重复池内值**（A2）——去重断言靠它咬合
    var lvId=(api.data.level.items[0]||{}).id||'';
    api.data.dev.tasks=[
      {id:api.uid(),title:'T1 登录联调',status:'待开始',priority:'Ⅰ 重要且紧急',due:api.addDays(t,-1),levelId:lvId,kind:R.freeT,note:''},
      {id:api.uid(),title:'T2 首页组件',status:'推进中',priority:'Ⅱ 重要不紧急',due:api.addDays(t,2),levelId:'',kind:'',note:''}
    ];
    function mkAct(name,status,due,prio,kind,taskId){
      return {id:api.uid(),name:name,status:status,taskId:taskId||'',startDate:t,
        dueDate:due,qualityId:'',priority:prio,kind:kind,completedAt:'',note:''};
    }
    api.data.dev.actions=[
      mkAct('A1 逾期','待办',api.addDays(t,-3),'Ⅰ 重要且紧急',R.freeA,api.data.dev.tasks[0].id),
      mkAct('A2 今天','待办',t,'Ⅱ 重要不紧急',R.kindPool1,''),
      mkAct('A3 无日期','推进中','','Ⅱ 重要不紧急',R.freeB,'')
    ];
    return R;
  }

  var VIEWS_WITH_KIND=[
    ['home','acttoday','action'],['home','taskdue','task'],['home','weekact','action'],
    ['action','acttoday','action'],['action','actions','action']
  ];
  // 【v72·需求 A1】原 WHITELIST（六条 home/action/task 视图）已删：
  //   竖线判据改为按 toolbarHTML 的那条条件现推（见 sweepChecks 里的 wantWhitelist），
  //   常量留着只会变成第二份真相 —— 所以这里不再定义，任何硬编码名单都会随时间失同步。

  // ===== ① 类型候选并集（5 个视图筛选条 + 任务页页级 sel）=====
  function unionChecks(){
    var api=A(),R={};
    var s=snap();
    cleanState();
    var poolJson0=J(api.data.settings.levelKinds||[]);
    R.poolJson0=poolJson0;
    var fx=fixture();
    R.freeA=fx.freeA;R.freeB=fx.freeB;R.freeT=fx.freeT;
    R.poolHasFreeA=(api.data.settings.levelKinds||[]).indexOf(fx.freeA)>=0;
    R.poolHasFreeT=(api.data.settings.levelKinds||[]).indexOf(fx.freeT)>=0;
    R.poolLen=(api.data.settings.levelKinds||[]).length;

    // ---- 5 个视图筛选条 ----
    R.views={};
    VIEWS_WITH_KIND.forEach(function(x){
      goto(x[0],x[1]);
      var el=vsel('kind'),ds=x[2];
      var vals=optVals(el),labs=optLabels(el);
      var want=(ds==='task')?fx.freeT:fx.freeA;
      var other=(ds==='task')?fx.freeA:fx.freeT;
      R.views[x[0]+'/'+x[1]]={
        hasSel:!!el,
        hasWant:vals?vals.indexOf(want)>=0:false,
        hasOther:vals?vals.indexOf(other)>=0:null,
        nOpt:(vals||[]).length,
        labs:(labs||[]).slice(0,6),
        vals:vals
      };
    });
    // 池内项保持原序排在前（首项是「全部类型」占位）
    var homeVals=(R.views['home/acttoday']||{}).vals||[];
    var pool=(api.data.settings.levelKinds||[]);
    R.poolFirstHead=homeVals.slice(1,1+pool.length).join(',');
    R.poolFirstOk=R.poolFirstHead===pool.join(',');
    // 无重复：候选里每个 value 只能出现一次（去重 seen 生效）
    R.dupVals=(function(){
      var seen={},dup=[];
      homeVals.forEach(function(v){
        if(!v)return;
        if(seen[v])dup.push(v);
        seen[v]=1;
      });
      return dup;
    })();

    // ---- 选池外值 → 真生效 ----
    cleanState();
    goto('home','acttoday');
    R.baseTitles=rowTitles().slice();
    R.baseCount=toolCount();
    R.pickFreeA=choose('kind',fx.freeA);
    R.pickedTitles=rowTitles().slice();
    R.pickedOk=only(R.pickedTitles,['A1']);
    R.pickedCount=toolCount();
    R.pickedCountOk=R.pickedCount===R.pickedTitles.length&&R.pickedCount===1;
    R.onState=(function(){var e=vsel('kind');return e?String(e.className||'').split(/\s+/).indexOf('on')>=0:false})();
    // 候选不被自己的筛选吃掉
    R.optsWhileFiltered=optVals(vsel('kind'));
    R.keepSelf=(R.optsWhileFiltered||[]).indexOf(fx.freeA)>=0;
    R.keepOther=(R.optsWhileFiltered||[]).indexOf(fx.freeB)>=0;   // 别的记录的池外值也不能筛没
    R.keepPool=(R.optsWhileFiltered||[]).indexOf(fx.kindPool0)>=0;
    R.keepSameCount=(R.optsWhileFiltered||[]).length===homeVals.length;
    // 清空恢复
    choose('kind','');
    R.restoredTitles=rowTitles().slice();
    R.restoredOk=R.restoredTitles.length===R.baseTitles.length&&toolCount()===R.baseCount;
    R.clearedOpts=optVals(vsel('kind'));

    // ---- 任务页页级「全部类型」 ----
    cleanState();
    goto('task','tasks');
    var pe=psel('kind');
    R.taskPg={hasSel:!!pe,vals:optVals(pe),labels:optLabels(pe)};
    R.taskPgHasFreeT=(R.taskPg.vals||[]).indexOf(fx.freeT)>=0;
    R.taskPgHasFreeA=(R.taskPg.vals||[]).indexOf(fx.freeA)>=0;   // 跨数据集不应串味
    R.taskBaseTitles=rowTitles().slice();
    R.taskBaseCount=toolCount();
    R.taskPick=choosePg('kind',fx.freeT);
    R.taskPickedTitles=rowTitles().slice();
    R.taskPickedOk=only(R.taskPickedTitles,['T1']);
    R.taskPickedCount=toolCount();
    R.taskPgOptsWhileFiltered=optVals(psel('kind'));
    R.taskKeepSelf=(R.taskPgOptsWhileFiltered||[]).indexOf(fx.freeT)>=0;
    R.taskKeepPool=(R.taskPgOptsWhileFiltered||[]).indexOf(fx.kindPool0)>=0;
    choosePg('kind','');
    R.taskRestoredOk=rowTitles().length===R.taskBaseTitles.length&&toolCount()===R.taskBaseCount;

    // ---- 池没被回写（关键反向断言）----
    R.poolJson1=J(api.data.settings.levelKinds||[]);
    R.poolUnchanged=R.poolJson1===R.poolJson0;
    R.recordsHaveFree=J(api.data.dev.actions).indexOf('"kind":"'+fx.freeA+'"')>=0;

    cleanState();
    restore(s);
    return R;
  }

  // ===== ②③④ 51 视图一次性扫描：kind 控件唯一性 / 竖线 / div 自平衡 =====
  function sweepChecks(){
    var api=A(),R={};
    var s=snap();
    cleanState();
    R.rows=[];R.divBad=[];R.sepBad=[];R.sepMulti=[];R.kindMulti=[];
    R.sepDomBad=[];R.sepDomMulti=[];
    R.viewCount=0;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        api.ui.page=p.id;   // vfilterAllowed / pageSelKeys / vfilterDimsOf 都读 ui.page
        var id=p.id+'/'+v.key;
        R.viewCount++;
        var html='';
        var err=null;
        try{html=api.toolbarHTML(p,v)||''}catch(e){err=String(e&&e.message||e)}
        var open=(html.match(/<div\b/g)||[]).length,
            close=(html.match(/<\/div>/g)||[]).length;
        if(err||open!==close)R.divBad.push(id+':开'+open+'/闭'+close+(err?('/ERR '+err):''));
        var sepStr=(html.match(/<span class="vcfg-sep"><\/span>/g)||[]).length;
        var kindStr=(html.match(/data-vfilter="kind"/g)||[]).length
                   +(html.match(/data-pgfilter="kind"/g)||[]).length;
        // 真实渲染：竖线在 DOM 里是否唯一 / 是否是独立元素
        var domSep=[],kindDom=0;
        try{
          goto(p.id,v.key);
          domSep=$$('#ntPage .nt-tool .vcfg-sep');
          kindDom=$$('#ntPage .nt-tool select[data-vfilter="kind"]').length
                 +$$('#ntPage .nt-tool select[data-pgfilter="kind"]').length;
        }catch(e2){R.divBad.push(id+':RENDER ERR '+String(e2&&e2.message||e2))}
        // 【v72·需求 A1】白名单已删 → 竖线判据改为**结构推导**：
        //   竖线 = 「有筛选条（vfilterBarHTML 非空）」∩「有 ds（右侧 vcfg 有内容）」。
        //   与 toolbarHTML 里的条件 `(fb&&vcfgAllowed(v))` 一一对应 —— 断言不再锚名字，
        //   而是锚那个条件本身，新加视图自动纳入、不需要回来补名单。
        var wantWhitelist=((api.vfilterBarHTML(v,api.pageSelHTML(p,v))||'')!=='')&&!!v.ds;
        var rec={id:id,whitelist:wantWhitelist,sepStr:sepStr,sepDom:domSep.length,
          kindStr:kindStr,kindDom:kindDom,
          allSelDom:$$('#ntPage .nt-tool select').length};
        // 竖线判据：应出竖线 → 恰好 1 条（串 + DOM）；不该出 → 0 条（串 + DOM 都 0）
        if(wantWhitelist){
          if(sepStr!==1||domSep.length!==1)R.sepBad.push(id+':str='+sepStr+',dom='+domSep.length);
          if(domSep.length>1)R.sepMulti.push(id+':'+domSep.length);
        }else{
          if(sepStr!==0||domSep.length!==0)R.sepDomBad.push(id+':str='+sepStr+',dom='+domSep.length);
        }
        // 独立元素核对（只在白名单视图上有意义）
        if(domSep.length===1){
          var el0=domSep[0];
          var right=el0.parentNode;
          var first=right&&right.children?right.children[0]:null;
          var cs=window.getComputedStyle(el0);
          var before=window.getComputedStyle(el0,'::before');
          var after=window.getComputedStyle(el0,'::after');
          rec.sep={
            tag:el0.tagName,
            cls:String(el0.className||''),
            w:el0.getBoundingClientRect().width,
            h:el0.getBoundingClientRect().height,
            childNodes:el0.childNodes.length,
            isFirstOfRight:!!(first&&first===el0),
            parentCls:String((right&&right.className)||''),
            display:cs?cs.display:null,
            beforeContent:before?String(before.content):null,
            afterContent:after?String(after.content):null
          };
        }
        if(kindDom>1)R.kindMulti.push(id+' dom='+kindDom);
        if(kindStr>1)R.kindMulti.push(id+' str='+kindStr);
        R.rows.push(rec);
      });
    });
    // 任务页工具栏形态：2 个页级（levelId/kind）+ 3 个视图级（status/priority/due）= 5 个下拉，kind 恰 1
    goto('task','tasks');
    R.taskNeedle={
      pgAll:$$('#ntPage .nt-tool select[data-pgfilter]').length,
      pgKeys:$$('#ntPage .nt-tool select[data-pgfilter]').map(function(e){return e.getAttribute('data-pgfilter')}),
      vAll:$$('#ntPage .nt-tool select[data-vfilter]').length,
      vKeys:$$('#ntPage .nt-tool select[data-vfilter]').map(function(e){return e.getAttribute('data-vfilter')}),
      allSel:$$('#ntPage .nt-tool select').length,
      modeSel:$$('#ntPage .nt-tool select[data-vmode]').length,
      kindCtl:$$('#ntPage .nt-tool select[data-pgfilter="kind"],#ntPage .nt-tool select[data-vfilter="kind"]').length
    };
    // 5 个「历史值视图」的 kind 下拉各自恰 1
    R.kindPerView={};
    VIEWS_WITH_KIND.forEach(function(x){
      goto(x[0],x[1]);
      R.kindPerView[x[0]+'/'+x[1]]={
        vf:$$('#ntPage .nt-tool select[data-vfilter="kind"]').length,
        pg:$$('#ntPage .nt-tool select[data-pgfilter="kind"]').length
      };
    });
    // CSS 里不得给 .vcfg-sep 挂伪元素（否则「竖线」其实是伪元素画的，独立元素判据失效）
    R.pseudoRules=[];
    Array.prototype.forEach.call(document.styleSheets,function(ss){
      var rules=null;
      try{rules=ss.cssRules}catch(e){return}
      if(!rules)return;
      Array.prototype.forEach.call(rules,function(r){
        var t=String(r.selectorText||'');
        if(t.indexOf('vcfg-sep')>=0&&/(^|:|\s):(before|after)/.test(t))R.pseudoRules.push(t);
      });
    });
    cleanState();
    var cur=A().ui;cur.page='home';cur.tab.home='acttoday';A().refreshAll();
    restore(s);
    return R;
  }

  window.__port27probe={
    unionChecks:unionChecks,
    sweepChecks:sweepChecks,
    poolNow:function(){return JSON.stringify(A().data.settings.levelKinds||[])},
    meta:function(){
      var api=A(),n=0;
      api.PAGES.forEach(function(p){n+=p.views.length});
      // 【v72·需求 A1】VFILTER_ON 白名单已删 → 这里不再读它，改给实测放行数
      var allowed=0;
      api.PAGES.forEach(function(p){p.views.forEach(function(v){if(api.vfilterAllowed(v))allowed++})});
      return {views:n,pages:api.PAGES.length,allowed:allowed};
    }
  };
})();
