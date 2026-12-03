// _qa/port26_probe.js —— 【2026-10-28·列表子字段 + 工具栏筛选条】功能探针
// 覆盖：① 51 视图零回归（toolbarHTML div 自平衡 / 筛选条只在 6 个白名单视图）
//       ② 6 个目标视图的筛选条形态（下拉数量口径：任务页 3 个，其余 4 个）
//       ③ 筛选真生效（优先级 / 状态 / 类型 / 截止态四档 / 非法值 / 共 N 条）
//       ④ 状态隔离（同页多视图 + 跨页同名视图，两个方向）
//       ⑤ 清除筛选（真实 click 事件）
//       ⑥ 与 VIEWCFG 排序叠加（结果集 + 顺序同时成立）
//       ⑦ 空态文案（有筛选 vs 无筛选逐字对比）
//       ⑧ 行内子字段 pill（所属 / 优先级 / 类型 / 截止）
// 口径：全部用真实渲染 + 真实 change/click 事件；探针数据用完即还原，绝不写回主文件。
// ⚠️ 本文件禁止出现 script 闭合标签样式的子串（会截断内联脚本块）。
(function(){
  'use strict';
  var FILTER_EMPTY='没有符合筛选条件的记录，换个条件，或点工具栏的「清除筛选」。';
  function A(){return window.__api}
  function $(s,r){return (r||document).querySelector(s)}
  function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
  function tx(el){return (el&&el.textContent||'').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'')}
  function J(x){return JSON.stringify(x)}
  function badTokens(root){
    var t=(root&&root.textContent)?root.textContent:'',out=[];
    ['undefined','NaN','[object Object]','[object Array]'].forEach(function(b){if(t.indexOf(b)>=0)out.push(b)});
    return out;
  }
  function goto(pg,key){var api=A();api.setPage(pg);api.ui.tab[pg]=key;api.refreshAll()}
  function main(){return $('#ntPage .page-primary')}
  function listRows(){return $$('#ntPage .page-primary .nt-li')}
  function tblRows(){return $$('#ntPage .page-primary table.nt-tbl tbody tr.row')}
  function rowTitles(){
    var lr=listRows();
    if(lr.length)return lr.map(function(e){var t=$('span.t',e);return t?tx(t):tx(e)});
    return tblRows().map(function(e){
      var n=$('.nm',e);
      return n?tx($('.nt-nm-txt',n)||n):tx(e);
    });
  }
  function barEl(){return $('#ntPage .nt-tool .left')}
  function barText(){return tx(barEl())}
  function vsel(k){return $('#ntPage .nt-tool select[data-vfilter="'+k+'"]')}
  function vdims(){return $$('#ntPage .nt-tool select[data-vfilter]').map(function(e){return e.getAttribute('data-vfilter')})}
  function von(k){var e=vsel(k);return e?String(e.className||'').split(/\s+/).indexOf('on')>=0:false}
  function optLabels(k){var e=vsel(k);return e?$$('option',e).map(tx):null}
  function optVals(k){var e=vsel(k);return e?$$('option',e).map(function(o){return o.getAttribute('value')}):null}
  function clearBtn(){return $('#ntPage .nt-tool button[data-act="vfltclear"]')}
  function toolCount(){
    var m=barText().match(/共 (\d+) 条/);
    return m?Number(m[1]):null;
  }
  function headCount(re){
    var g=$$('#ntPage .page-primary .gline');
    if(!g.length)return null;
    var m=tx(g[0]).match(re);
    return m?Number(m[1]):null;
  }
  function emptyNow(){var e=$('#ntPage .page-primary .empty');return e?tx(e):null}
  function choose(k,val){
    var e=vsel(k);
    if(!e)return false;
    e.value=val;
    var ev=document.createEvent('Event');
    ev.initEvent('change',true,true);
    e.dispatchEvent(ev);
    return true;
  }
  function clickEl(e){
    if(!e)return false;
    var ev=document.createEvent('Event');
    ev.initEvent('click',true,true);
    e.dispatchEvent(ev);
    return true;
  }
  function clearAllVf(){var api=A();api.ui.vfilter={};api.refreshAll()}
  function vfState(){var api=A();return JSON.parse(J(api.ui.vfilter||{}))}
  function vfKeys(){return Object.keys(vfState()).sort()}
  function snap(){
    var api=A();
    return {a:api.data.dev.actions,t:api.data.dev.tasks,
      lv:api.data.level.items,
      vf:JSON.parse(J(api.ui.vfilter||{})),
      vc:JSON.parse(J(api.ui.vcfg||{}))};
  }
  function restore(s){
    var api=A();
    api.data.dev.actions=s.a;api.data.dev.tasks=s.t;api.data.level.items=s.lv;
    api.ui.vfilter=s.vf;api.ui.vcfg=s.vc;
    api.refreshAll();
  }
  // ===== 夹具：覆盖 优先级 四象限（Ⅰ/Ⅱ/Ⅳ） × 状态 × 类型 × 截止态四档（+ later 一档）=====
  function mkAct(api,name,status,due,prio,kind,taskId){
    return {id:api.uid(),name:name,status:status,taskId:taskId||'',startDate:api.todayStr(),
      dueDate:due,qualityId:'',priority:prio,kind:kind,completedAt:'',note:''};
  }
  function fixture(){
    var api=A(),R={};
    var t=api.todayStr(),ws=api.weekStart(),we=api.addDays(ws,6);
    R.t=t;R.ws=ws;R.we=we;
    R.weekDue=(t<we)?api.addDays(t,1):null;      // 本周内（今天之后到周日）；今天=周日时无此档
    R.laterDue=api.addDays(we,1);                // 下周一 → later（任何一档都筛不到）
    var lvId=(api.data.level.items[0]||{}).id||'';
    // 类型（kind）候选 = 共用池 ∪ 记录里出现过的历史自由值（vfilterKindOpts）。
    //   夹具主用池内值（保证与「池顺序在前」的口径对齐）；池外值另设一条专门用例，
    //   见 kindOptsChecks —— 那条用例证明「历史自由值也能筛到」。
    var kinds=(api.data.settings&&api.data.settings.levelKinds)||[];
    R.kindA=kinds[0]||'科研';
    R.kindB=kinds[1]||'学习';
    R.kindC=kinds[2]||'生活';
    var t1={id:api.uid(),title:'T1 登录联调',status:'待开始',priority:'Ⅰ 重要且紧急',due:api.addDays(t,-1),levelId:lvId,kind:R.kindA,note:''};
    var t2={id:api.uid(),title:'T2 首页组件',status:'推进中',priority:'Ⅱ 重要不紧急',due:api.addDays(t,2),levelId:'',kind:'',note:''};
    var t3={id:api.uid(),title:'T3 数据迁移',status:'已完成',priority:'Ⅳ 不重要不紧急',due:'',levelId:'',kind:R.kindC,note:''};
    api.data.dev.tasks=[t1,t2,t3];
    // 状态一律用 ACTION_STATUS 的真实词表（'推进中'，不是'进行中'——写错会让 select.value 落空，
    // 造出「筛选不生效」的假红）
    api.data.dev.actions=[
      mkAct(api,'A1 逾期','待办',api.addDays(t,-3),'Ⅰ 重要且紧急',R.kindA,t1.id),
      mkAct(api,'A2 今天','待办',t,'Ⅱ 重要不紧急','',''),
      mkAct(api,'A3 无日期','推进中','','Ⅱ 重要不紧急',R.kindB,''),
      mkAct(api,'A4 本周内','待办',R.weekDue||R.laterDue,'Ⅳ 不重要不紧急','',''),
      mkAct(api,'A5 更远','待办',R.laterDue,'Ⅰ 重要且紧急','','')
    ];
    return R;
  }
  function idxOf(titles,code){
    for(var i=0;i<titles.length;i++)if(titles[i].indexOf(code)===0)return i;
    return -1;
  }
  function only(titles,codes){
    // 结果集精确等于 codes（数量一致 + 无重复 + 无多无少）
    if(titles.length!==codes.length)return false;
    var i,seen={};
    for(i=0;i<codes.length;i++)if(idxOf(titles,codes[i])<0)return false;
    for(i=0;i<titles.length;i++){
      var c=titles[i].slice(0,2);
      if(seen[c])return false;
      seen[c]=1;
    }
    return true;
  }

  // ===== ① 51 视图零回归 =====
  function structChecks(){
    var api=A(),R={};
    var n=0;
    api.PAGES.forEach(function(p){n+=p.views.length});
    R.totalViews=n;R.pageCount=api.PAGES.length;
    // 【v72·需求 A1】VFILTER_ON 白名单已删 → onList 不再是常量，改为**实测放行清单**。
    //   同时给出 allowWant（按结构条件独立推一遍的期望值），runner 用它做「不多不少」的对账。
    R.onList=[];R.allowWant=[];R.noDsViews=[];R.dsViews=0;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        var k=p.id+'/'+v.key;
        api.ui.page=p.id;                 // vfilterAllowed 只读 view，不读 ui.page，但保持一致
        if(v.ds)R.dsViews++;
        else R.noDsViews.push(k);
        if(v.ds&&v.key&&v.type!=='focus')R.allowWant.push(k);
        if(api.vfilterAllowed(v))R.onList.push(k);
      });
    });
    R.onMissing=[];
    R.onList.forEach(function(k){
      var parts=String(k).split('/'),pg=null,hit=false;
      api.PAGES.forEach(function(p){if(p.id===parts[0])pg=p});
      if(pg)pg.views.forEach(function(v){if(v.key===parts[1])hit=true});
      if(!hit)R.onMissing.push(k);
    });
    R.barViews=[];R.divBad=[];R.undefinedHits=[];R.allowMismatch=[];R.toolChars=[];
    R.sepHits=[];R.sepMismatch=[];R.sepOnNoDs=[];R.noDimViews=[];
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        api.ui.page=p.id;   // vfilterAllowed / pageSelKeys 读 ui.page
        var html='';
        try{html=api.toolbarHTML(p,v)||''}
        catch(e){R.divBad.push(p.id+'/'+v.key+':ERR '+e.message);return}
        var open=(html.match(/<div\b/g)||[]).length,
            close=(html.match(/<\/div>/g)||[]).length;
        if(open!==close)R.divBad.push(p.id+'/'+v.key+' 开'+open+'/闭'+close);
        if(html.indexOf('undefined')>=0||html.indexOf('NaN')>=0||html.indexOf('[object')>=0)
          R.undefinedHits.push(p.id+'/'+v.key);
        var bar=!!api.vfilterBarHTML(v,api.pageSelHTML(p,v)),allowed=!!api.vfilterAllowed(v);
        // 【v72】bar 与 allowed 不再等价：放行只代表「可以筛」，真正出条还要求「有可筛维度」
        //   （11 个数据集的字段里既无 status/priority/kind，也没有登记 DATE_F 主日期 →
        //    vfilterDimsOf 返回空 → vfilterBarHTML 返回空）。这里按条件本身对账，不按名单。
        var dimsN=api.vfilterDimsOf(v).length,hasPage=!!api.pageSelHTML(p,v);
        if(bar!==(allowed&&(dimsN>0||hasPage)))R.allowMismatch.push(p.id+'/'+v.key+':bar='+bar+',allowed='+allowed+',dims='+dimsN);
        if(bar)R.barViews.push(p.id+'/'+v.key);
        if(allowed&&!bar)R.noDimViews.push(p.id+'/'+v.key);
        // 分组竖线：应恰好出现在「有筛选条 且 有 ds（右侧 vcfg 有内容）」的视图，且是 .right 首个子节点
        var ri=html.indexOf('class="right"');
        var sep=ri>=0&&/<span class="vcfg-sep"><\/span>/.test(html.slice(ri));
        if(sep)R.sepHits.push(p.id+'/'+v.key);
        var wantSep=bar&&!!v.ds;
        if(sep!==wantSep)R.sepMismatch.push(p.id+'/'+v.key+':sep='+sep+',want='+wantSep);
        if(sep&&!v.ds)R.sepOnNoDs.push(p.id+'/'+v.key);   // 无 ds 视图留孤立竖线 = 一票否决
        R.toolChars.push(html.length);
      });
    });
    R.barViewCount=R.barViews.length;
    R.sepHitCount=R.sepHits.length;
    api.ui.page='home';
    // 全站真实渲染一遍 .nt-tool（不看字符串，看解析后的 DOM）
    R.domBad=[];R.domViews=0;
    api.PAGES.forEach(function(p){
      p.views.forEach(function(v){
        try{
          goto(p.id,v.key);
          R.domViews++;
          var tb=$('#ntPage .nt-tool');
          if(!tb){R.domBad.push(p.id+'/'+v.key+':无工具栏');return}
          var bad=badTokens(tb);
          if(bad.length)R.domBad.push(p.id+'/'+v.key+':'+bad.join(','));
        }catch(e){R.domBad.push(p.id+'/'+v.key+':ERR '+e.message)}
      });
    });
    R.bad=badTokens($('#ntPage'));
    // 竖线的 DOM 侧核对（字符串侧已全量覆盖）：白名单视图 .right 首子 = span.vcfg-sep
    goto('home','acttoday');
    var right=$$('#ntPage .nt-tool .right > *');
    R.domRightFirst=right.length?String(right[0].className||''):null;
    R.domSepCount=$$('#ntPage .nt-tool .vcfg-sep').length;
    // 【v72】action/board 现在**属于**放行范围（有 ds → 出筛选条 + 出竖线）：
    //   这条断言方向反转，改成「有 ds 的视图 .right 首子 = 竖线」，锁住「不该漏线」这一侧。
    goto('action','board');
    R.domSepOnDsBoard=$$('#ntPage .nt-tool .vcfg-sep').length;
    R.domRightFirstBoard=(function(){
      var r=$$('#ntPage .nt-tool .right > *');
      return r.length?String(r[0].className||''):null;
    })();
    // 无 ds 的视图：左右都没有内容，不得有竖线
    goto('home','todaycheck');
    R.domSepOnNoDs=$$('#ntPage .nt-tool .vcfg-sep').length;
    api.ui.page='home';api.ui.tab.home='acttoday';api.refreshAll();
    return R;
  }

  // ===== ② 6 个目标视图的筛选条形态 =====
  function barChecks(){
    var api=A(),R={views:{},order:{}};
    var T=[['home','acttoday',4],['home','taskdue',4],['home','weekact',4],
           ['action','act_tbl',4],['action','act_brd',4],['task','tsk_tbl',3]];
    var s=snap();
    clearAllVf();
    T.forEach(function(x){
      goto(x[0],x[1]);
      var dims=vdims(),o={dims:dims,expect:x[2],count:dims.length,opts:{},firstOpt:{}};
      dims.forEach(function(k){o.opts[k]=optLabels(k);o.firstOpt[k]=(o.opts[k]||[])[0]});
      o.barText=barText();
      o.hasClear=!!clearBtn();
      o.onCount=$$('#ntPage .nt-tool select[data-vfilter].on').length;
      o.bad=badTokens($('#ntPage .nt-tool'));
      o.head=tx($('#ntPage .page-primary .gline'));
      R.views[x[0]+'/'+x[1]]=o;
    });
    R.order.homeTaskdue=R.views['home/taskdue'].dims.join(',');
    R.order.taskTasks=R.views['task/tsk_tbl'].dims.join(',');
    R.order.homeActtoday=R.views['home/acttoday'].dims.join(',');
    // 截止态下拉的候选值（用任务页那份）
    goto('task','tasks');
    R.dueVals=optVals('due');
    R.dueLabels=optLabels('due');
    R.dueStateOpts=(api.DUE_STATE_OPTS||[]).map(function(o){return o.value});
    R.dueStateLabels=(api.DUE_STATE_OPTS||[]).map(function(o){return o.label});
    // 任务页「类型」由页级 sel 承担 → 筛选条里不得有 kind
    R.taskPageSelKeys=(api.pageSelKeys?api.pageSelKeys():[]).slice();
    goto('home','acttoday');
    restore(s);
    return R;
  }

  // ===== ③ 筛选真生效 =====
  function applyChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    var dataBefore=J(api.data);
    goto('home','acttoday');
    R.baseTitles=rowTitles();
    R.baseCount=toolCount();
    R.baseHead=headCount(/今日行动 · (\d+)/);
    // ---- 优先级 P0 ----
    R.pickP0=choose('priority','Ⅰ 重要且紧急');
    R.p0Titles=rowTitles();
    R.p0Ok=only(R.p0Titles,['A1','A5']);
    R.p0Count=toolCount();
    R.p0CountOk=R.p0Count===2;
    R.p0Head=headCount(/今日行动 · (\d+)/);
    R.p0HeadOk=R.p0Head===2;
    R.p0On=von('priority');
    R.p0ClearBtn=!!clearBtn();
    // ---- 叠加截止态 none（P0 且无日期 → 0 行）----
    R.pickNone=choose('due','none');
    R.p0NoneTitles=rowTitles();
    R.p0NoneCount=toolCount();
    R.p0NoneEmpty=emptyNow();
    // 清掉优先级，只留「无日期」
    choose('priority','');
    R.noneTitles=rowTitles();
    R.noneOk=only(R.noneTitles,['A3']);
    R.noneCount=toolCount();
    R.noneCountOk=R.noneCount===1;
    R.noneNoOn=!von('priority')&&von('due');
    // ---- 截止态逐档（独立oracle）----
    function dueCase(v){
      clearAllVf();
      if(!choose('due',v))return null;
      return {titles:rowTitles(),count:toolCount(),head:headCount(/今日行动 · (\d+)/)};
    }
    R.dueOverdue=dueCase('overdue');
    R.dueOverdueOk=only((R.dueOverdue||{}).titles||[],['A1']);
    R.dueToday=dueCase('today');
    R.dueTodayOk=only((R.dueToday||{}).titles||[],['A2']);
    R.dueWeek=dueCase('week');
    R.weekAvailable=!!fx.weekDue;
    R.dueWeekOk=R.weekAvailable?only((R.dueWeek||{}).titles||[],['A4']):((R.dueWeek||{}).titles||[]).length===0;
    R.dueNone2=dueCase('none');
    R.dueNoneOk=only((R.dueNone2||{}).titles||[],['A3']);
    // later 档：任何下拉候选都不含它，选「全部」才可见 → A5 只在无筛选时出现
    R.laterInOpts=(api.DUE_STATE_OPTS||[]).some(function(o){return o.value==='later'});
    R.laterState=(function(){
      try{return api.dueStateOf(fx.laterDue)}catch(e){return 'ERR '+e.message}
    })();
    // 四档互斥：同一条记录只能落一档
    R.exclusive=(function(){
      var vals=['overdue','today','week','none'],seen={},okAll=true;
      [api.addDays(fx.t,-3),fx.t,fx.weekDue,fx.laterDue,''].forEach(function(d){
        var st=api.dueStateOf(d);
        seen[st]=(seen[st]||0)+1;
        if(vals.indexOf(st)<0&&st!=='later')okAll=false;
      });
      return {ok:okAll,seen:seen};
    })();
    // ---- 状态 ----
    clearAllVf();
    choose('status','推进中');
    R.statusTitles=rowTitles();
    R.statusOk=only(R.statusTitles,['A3']);
    // ---- 类型（候选只来自 settings.levelKinds 池）----
    clearAllVf();
    R.kindOpts=optLabels('kind');
    R.kindPick=choose('kind',fx.kindA);
    R.kindTitles=rowTitles();
    R.kindOk=only(R.kindTitles,['A1']);
    // ---- 非法值（不在候选内）不生效 ----
    clearAllVf();
    api.ui.vfilter['home/acttoday']={priority:'P9'};
    api.refreshAll();
    R.badValTitles=rowTitles();
    R.badValOk=only(R.badValTitles,['A1','A2','A3','A4','A5']);
    R.badValCount=api.vfilterCount(api.curView());
    R.badValNoOn=!von('priority');
    // ---- 未知维度直接忽略 ----
    api.ui.vfilter['home/acttoday']={nope:'1'};
    api.refreshAll();
    R.unknownDimTitles=rowTitles();
    R.unknownDimOk=only(R.unknownDimTitles,['A1','A2','A3','A4','A5']);
    R.unknownDimCount=api.vfilterCount(api.curView());
    // ---- ui.vfilter 不落 data（纯内存态）----
    R.dataUnchanged=(J(api.data)===dataBefore);
    R.vfilterNotInData=(J(api.data).indexOf('"vfilter"')<0);
    R.vfilterIsUiOnly=!!api.ui.vfilter;
    // ---- 共 N 条 = 实际行数（每个视图各自设同一个筛选，逐视图核对）----
    clearAllVf();
    R.crossCounts={};
    [['home','acttoday'],['action','act_tbl'],['action','act_brd']].forEach(function(x){
      clearAllVf();
      goto(x[0],x[1]);
      choose('priority','Ⅱ 重要不紧急');
      R.crossCounts[x[0]+'/'+x[1]]={rows:rowTitles().length,tool:toolCount(),titles:rowTitles(),on:von('priority')};
    });
    clearAllVf();
    restore(s);
    return R;
  }

  // ===== ④ 状态隔离 =====
  function isoChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    // 三个视图各自的全量基线
    goto('home','acttoday');R.baseHomeAct=rowTitles().length;
    goto('home','weekact');R.baseHomeWeek=rowTitles().length;R.weekTitles=rowTitles();
    goto('action','acttoday');R.baseActionAct=rowTitles().length;
    // ---- 在 home/acttoday 设「优先级 P0」----
    goto('home','acttoday');
    choose('priority','Ⅰ 重要且紧急');
    R.setTitles=rowTitles();
    R.keysAfterHome=vfKeys();
    R.keyShapeOk=vfKeys().join(',')==='home/acttoday';
    // 同页多视图：home/weekact 不受影响
    goto('home','weekact');
    R.weekOn=von('priority');
    R.weekTitlesAfter=rowTitles();
    R.weekUnaffected=(R.weekTitlesAfter.length===R.baseHomeWeek);
    R.weekKeys=vfKeys();
    // 跨页同名视图：action/act_tbl 不受影响
    goto('action','acttoday');
    R.actionOn=von('priority');
    R.actionTitlesAfter=rowTitles();
    R.actionUnaffected=(R.actionTitlesAfter.length===R.baseActionAct);
    // 回到 home/acttoday：筛选还在
    goto('home','acttoday');
    R.backHomeTitles=rowTitles();
    R.backHomeKept=only(R.backHomeTitles,['A1','A5']);
    // ---- 反向：在 action/act_tbl 设「类型=学习」，home/acttoday 不受影响 ----
    goto('action','acttoday');
    choose('kind',fx.kindB);
    R.actionKindTitles=rowTitles();
    R.actionKindOk=only(R.actionKindTitles,['A3']);
    R.keysBoth=vfKeys();
    R.keysBothOk=vfKeys().join(',')==='action/act_tbl,home/acttoday';
    goto('home','acttoday');
    R.homeAfterActionKind=rowTitles();
    R.homeStillP0=only(R.homeAfterActionKind,['A1','A5']);
    R.homePriOn=von('priority');
    R.homeKindOn=von('kind');
    // VFILTER_ON 之外的视图：即便 ui.vfilter 里塞了值也不得生效（闸门）
    goto('home','todaycheck');
    api.ui.vfilter['home/todaycheck']={status:'已完成'};
    api.refreshAll();
    R.gateAllowed=api.vfilterAllowed(api.curView());
    R.gateBar=(api.vfilterBarHTML(api.curView())||'')==='';
    clearAllVf();
    restore(s);
    return R;
  }

  // ===== ⑤ 清除筛选 =====
  function clearChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    // 两个视图各设一个筛选：清一个不能动另一个
    goto('home','acttoday');choose('priority','Ⅰ 重要且紧急');
    goto('action','acttoday');choose('kind',fx.kindB);
    R.keysBefore=vfKeys();
    goto('home','acttoday');
    R.onBefore=von('priority');
    R.rowsBefore=rowTitles();
    R.btnBefore=!!clearBtn();
    R.clicked=clickEl(clearBtn());
    R.keysAfter=vfKeys();
    R.keyGone=(R.keysAfter.indexOf('home/acttoday')<0);
    R.onAfter=von('priority');
    R.btnAfter=!!clearBtn();
    R.rowsAfter=rowTitles();
    R.rowsRestored=R.rowsAfter.length===5;
    R.countAfter=toolCount();
    R.otherKept=vfKeys().join(',')==='action/act_tbl';
    // 另一个视图的筛选仍然生效（下拉 on + 行仍在收窄）
    goto('action','acttoday');
    R.otherOn=von('kind');
    R.otherRows=rowTitles();
    R.otherOk=only(R.otherRows,['A3']);    // 无筛选时工具栏不该出现「清除筛选」按钮
    clearAllVf();
    goto('home','acttoday');
    R.noBtnWhenClean=!clearBtn();
    restore(s);
    return R;
  }

  // ===== ⑥ 与 VIEWCFG 排序叠加 =====
  function sortChecks(){
    var api=A(),R={};
    var s=snap();
    fixture();
    clearAllVf();
    api.ui.vcfg={};
    goto('home','acttoday');
    R.defaultOrder=rowTitles();
    choose('priority','Ⅰ 重要且紧急');
    R.filtered=rowTitles();
    R.filteredOk=only(R.filtered,['A1','A5']);
    R.defaultFilteredOrder=R.filtered.join(',');
    // 选排序字段 dueDate（升序）
    var ssel=$('#ntPage .nt-tool select[data-vcfg="sortBy"]');
    R.hasSortSel=!!ssel;
    if(ssel){
      ssel.value='dueDate';
      var ev=document.createEvent('Event');ev.initEvent('change',true,true);ssel.dispatchEvent(ev);
    }
    R.ascOrder=rowTitles();
    R.ascOk=R.ascOrder.join(',')==='A1 逾期,A5 更远';
    R.ascCount=toolCount();
    R.ascCountOk=R.ascCount===2;
    // 切降序（真实 click）
    var dir=$('#ntPage .nt-tool button[data-act="vcgdir"]');
    R.hasDirBtn=!!dir;
    R.dirClicked=clickEl(dir);
    R.descOrder=rowTitles();
    R.descOk=R.descOrder.join(',')==='A5 更远,A1 逾期';
    R.descCount=toolCount();
    R.descFiltered=von('priority');
    R.vcfgState=J(api.ui.vcfg['acttoday']||{});
    api.ui.vcfg={};
    clearAllVf();
    restore(s);
    return R;
  }

  // ===== ⑦ 空态文案 =====
  function emptyChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    R.cases={};
    function grab(name,pg,key){
      goto(pg,key);
      R.cases[name]={text:emptyNow(),count:toolCount(),rows:rowTitles().length};
    }
    // (a) 有筛选 + 0 行 → 统一「没有符合筛选条件的记录…」
    //     acttoday：优先级 P2 且 截止态=今天 → 0 行
    goto('home','acttoday');choose('priority','Ⅳ 不重要不紧急');choose('due','today');
    grab('acttodayHome','home','acttoday');
    //     weekact：截止态=无日期（本事就不进本周）→ 0 行
    goto('home','weekact');choose('due','none');
    grab('weekactHome','home','weekact');
    //     taskdue：截止态=无日期 → 0 行
    goto('home','taskdue');choose('due','none');
    grab('taskdueHome','home','taskdue');
    //     action/actions（分组）：状态=放弃 → 0 行
    goto('action','actions');choose('status','放弃');
    grab('actionsPage','action','actions');
    //     task/tsk_tbl（表格）：截止态=今天 → T1(-1)/T2(+2)/T3('') 都不命中 → 0 行
    goto('task','tasks');choose('due','today');
    grab('tasksPage','task','tasks');
    R.filterEmpty=FILTER_EMPTY;
    R.withFilterAllOk=Object.keys(R.cases).every(function(k){return R.cases[k].text===FILTER_EMPTY});
    R.withFilterRowsZero=Object.keys(R.cases).every(function(k){return R.cases[k].rows===0});
    // (b) 无筛选 + 0 行 → 必须逐字等于各渲染器原文案
    clearAllVf();
    var rawA=api.data.dev.actions,rawT=api.data.dev.tasks;
    api.data.dev.actions=[];api.data.dev.tasks=[];
    R.clean={};
    ['home/acttoday:今天没有待做的行动，好轻松。',
     'home/weekact:本周没有到期的行动。',
     'home/taskdue:今天没有到期任务。',
     'action/actions:还没有内容，点右上角「新建」添加第一条。',
     'task/tsk_tbl:还没有内容，点右上角「新建」添加第一条。'].forEach(function(line){
      var p=line.split(':'),pv=p[0].split('/'),want=p.slice(1).join(':');
      goto(pv[0],pv[1]);
      R.clean[pv[0]+'/'+pv[1]]={got:emptyNow(),want:want,ok:emptyNow()===want,rows:rowTitles().length};
    });
    R.cleanAllOk=Object.keys(R.clean).every(function(k){return R.clean[k].ok});
    // (c) 有数据 + 无筛选 → 不出现筛选提示文案
    api.data.dev.actions=rawA;api.data.dev.tasks=rawT;
    goto('home','acttoday');
    R.noFalseEmpty=(emptyNow()!==FILTER_EMPTY);
    // (d) 筛选被清掉后文案回落到原文案：先把 actions 清空再设筛选→清除
    api.data.dev.actions=[];
    goto('home','acttoday');choose('priority','Ⅰ 重要且紧急');
    R.blankWithFilter=emptyNow();
    clickEl(clearBtn());
    R.blankAfterClear=emptyNow();
    R.blankAfterClearOk=R.blankAfterClear==='今天没有待做的行动，好轻松。';
    R.fxWeekDue=!!fx.weekDue;
    restore(s);
    return R;
  }

  // ===== ⑧ 行内子字段 pill =====
  function pillChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    function pillsOf(row){
      if(!row)return null;
      return $$('.pill',row).map(function(p){return {t:tx(p),c:String(p.className||'')}});
    }
    function metasOf(row){
      if(!row)return null;
      return $$('.meta',row).map(tx);
    }
    function rowAt(pre){
      var titles=rowTitles(),els=listRows();
      if(!els.length)els=tblRows();
      for(var i=0;i<titles.length;i++)if(titles[i].indexOf(pre)===0)return els[i]||null;
      return null;
    }
    var ownerName='T1 登录联调';   // 所属 pill = 父任务的标题原文（devTaskName 返回 title）
    // ---- 今日行动：所属 + 优先级 + 类型 + 截止（kind 空 → 不渲染）----
    goto('home','acttoday');
    var a1=rowAt('A1'),a2=rowAt('A2'),a3=rowAt('A3');
    R.a1Pills=pillsOf(a1);
    R.a1Texts=(R.a1Pills||[]).map(function(p){return p.t});
    R.a1HasOwner=(R.a1Pills||[]).filter(function(p){return p.t===ownerName}).length===1;
    R.a1PrioRed=(R.a1Pills||[]).filter(function(p){return p.t==='Ⅰ'&&/ red/.test(' '+p.c)}).length===1;
    R.a1KindNeutral=(R.a1Pills||[]).filter(function(p){return p.t===fx.kindA&&!/ red| blue| warn| gray/.test(' '+p.c)}).length===1;
    R.a1DueRed=(R.a1Pills||[]).filter(function(p){return /逾期/.test(p.t)&&/ red/.test(' '+p.c)}).length===1;
    R.a1Count=(R.a1Pills||[]).length;
    R.a2Texts=(pillsOf(a2)||[]).map(function(p){return p.t});
    R.a2NoKind=(R.a2Texts||[]).indexOf('')<0&&(R.a2Texts||[]).length===3;  // 所属 + P1 + 截止
    R.a3Metas=metasOf(a3);
    R.a3DuePills=(pillsOf(a3)||[]).filter(function(p){return /\d\d-\d\d|逾期|今天|天后/.test(p.t)}).map(function(p){return p.t});
    R.a3NoDuePill=R.a3DuePills.length===0;
    // ---- 今日到期任务：所属关卡（空值中性占位）+ 优先级 + 类型 ----
    goto('home','taskdue');
    R.taskdueTitles=rowTitles();
    var td=rowAt('T1');
    R.tdPills=(pillsOf(td)||[]).map(function(p){return p.t});
    R.tdHasLevel=(R.tdPills||[]).indexOf('v1.2')>=0;
    R.tdHasKind=(R.tdPills||[]).indexOf(fx.kindA)>=0;
    // 空关卡 → 中性占位「未关联关卡」
    goto('task','tasks');
    R.taskRows=rowTitles();
    R.tblHasKindCol=$$('#ntPage table.nt-tbl thead th').map(tx).indexOf('类型')>=0;
    // 展开 T1 的子行动（必须点 T1 那一行的折叠箭头——默认序首行是 T2，它没有子行动）
    var t1row=rowAt('T1');
    var caret=t1row?$('.nt-caret',t1row):null;
    R.hasCaret=!!caret;
    if(caret){
      clickEl(caret);
      var subs=$$('#ntPage table.nt-tbl tbody tr.nt-subrow').filter(function(tr){return String(tr.className).indexOf('nt-subadd')<0});
      R.subCount=subs.length;
      R.subTexts=subs.map(tx);
      R.subNoOwnerDup=R.subTexts.length>0&&R.subTexts.every(function(t){return t.indexOf(ownerName)<0});
      R.subHasStatus=R.subTexts.some(function(t){return t.indexOf('待办')>=0});
      clickEl($('#ntPage table.nt-tbl tbody tr .nt-caret'));
    }
    // ---- 分组视图（action/actions）：owner = 所属任务名 ----
    goto('action','actions');
    R.groupTitles=rowTitles();
    R.groupHasOwner=(function(){
      var rows=listRows();
      for(var i=0;i<rows.length;i++){
        var ps=pillsOf(rows[i])||[];
        for(var j=0;j<ps.length;j++)if(ps[j].t===ownerName)return true;
      }
      return false;
    })();
    R.groupOwnerCount=(function(){
      var n=0,rows=listRows();
      for(var i=0;i<rows.length;i++){
        var ps=pillsOf(rows[i])||[];
        for(var j=0;j<ps.length;j++)if(ps[j].t===ownerName)n++;
      }
      return n;   // A1 是唯一挂在该任务下的行动 → 恰好 1 次，不重复渲染
    })();
    // ---- 行为级：pill 生成函数（空值不渲染 / 有值才渲染）----
    R.prioEmpty=api.prioPillHTML('');
    R.prioNull=api.prioPillHTML(null);
    // 【v71】刻意传一个**表外历史值** 'P2'：验证旧数据不会被吞、也不会被误染成红/琥珀
    R.prioP2=api.prioPillHTML('P2');
    R.kindEmpty=api.kindPillHTML('');
    R.ownerActionEmpty=api.ownerPillHTML('action',{id:'x',taskId:''});
    R.ownerTaskEmpty=api.ownerPillHTML('task',{id:'x',levelId:''});
    R.ownerOther=api.ownerPillHTML('note',{id:'x'});
    clearAllVf();
    restore(s);
    return R;
  }

  // ===== ⑨ 类型候选 = 共用池 ∪ 历史自由值（vfilterKindOpts）=====
  // 为什么单列一节：这是 2026-10-28 的新语义 —— 池外历史值在行内 pill 看得见，却曾经永远筛不到。
  //   四条硬约束：① 池在前保原序 ② 历史值按首次出现顺序追加 ③ 候选**不随当前筛选收窄**（走 liveList，不走 rowsOf）
  //   ④ 绝不回写 data.settings.levelKinds（持久化+云同步，一次渲染不能污染数据）
  function kindOptsChecks(){
    var api=A(),R={};
    var s=snap();
    var fx=fixture();
    clearAllVf();
    var OUT='池外历史值X';       // 刻意不在共用池里
    var OUT2='池外历史值Y';
    R.out=OUT;
    R.poolHasOut=((api.data.settings.levelKinds)||[]).indexOf(OUT)>=0;
    // 造两条池外值记录（A1 改池外、A5 改另一个池外值），并保留一条池内值（A3=kindB）
    api.data.dev.actions.forEach(function(a){
      if(a.name.indexOf('A1')===0)a.kind=OUT;
      if(a.name.indexOf('A5')===0)a.kind=OUT2;
    });
    // ---- home/acttoday：候选含池外值，且池内项在前 ----
    goto('home','acttoday');
    R.opts=optLabels('kind');
    R.hasOut=R.opts.indexOf(OUT)>=0;
    R.hasOut2=R.opts.indexOf(OUT2)>=0;
    R.optsHead=(R.opts||[]).slice(1,4);        // 首项是「全部类型」占位，池内项从第 2 项起
    R.poolFirst=(R.opts||[]).slice(1,4).join(',')===(((api.data.settings.levelKinds)||[]).slice(0,3).join(','));
    R.outAfterPool=(R.opts||[]).indexOf(OUT)>(R.opts||[]).indexOf(fx.kindB);
    // ---- 选中池外值 → 只筛出该条 ----
    R.pickOut=choose('kind',OUT);
    R.outTitles=rowTitles();
    R.outOk=only(R.outTitles,['A1']);
    R.outCount=toolCount();
    // ---- 候选不随筛选收窄（liveList 而非 rowsOf）：筛选生效时再读候选，仍应完整 ----
    R.optsWhileFiltered=optLabels('kind');
    R.optsStable=(R.optsWhileFiltered||[]).join(',')===(R.opts||[]).join(',');
    R.optsStillHasPool=(R.optsWhileFiltered||[]).indexOf(fx.kindB)>=0;
    R.optsStillHasOut2=(R.optsWhileFiltered||[]).indexOf(OUT2)>=0;
    R.outOn=von('kind');
    // ---- 不回写共用池 ----
    R.poolUnchanged=((api.data.settings.levelKinds)||[]).indexOf(OUT)<0;
    R.dataHasNoOut=J(api.data).indexOf('"kind":"'+OUT+'"')>=0;   // 记录里有（正常）
    R.poolSnapshot=((api.data.settings.levelKinds)||[]).slice();
    // ---- 另一页同型视图（action/actions）也通 ----
    clearAllVf();
    goto('action','actions');
    R.groupOpts=optLabels('kind');
    R.groupHasOut=(R.groupOpts||[]).indexOf(OUT)>=0;
    choose('kind',OUT2);
    R.groupOutTitles=rowTitles();
    R.groupOutOk=only(R.groupOutTitles,['A5']);
    // ---- 任务页：kind 由页级 sel 承担。2026-10-28 起该 sel 也走 kindFilterOpts（= 同一份并集），
    //   所以池外值在任务页**也能筛到**；本段正向锁住这个能力（若回退成纯池，断言立即变红）。----
    clearAllVf();
    api.data.dev.tasks[0].kind=OUT;      // T1 也塞一个池外值
    goto('task','tasks');
    var pgSel=$('#ntPage .nt-tool select[data-pgfilter="kind"]');
    R.taskHasPgKind=!!pgSel;
    R.taskPgKindOpts=pgSel?$$('option',pgSel).map(function(o){return o.getAttribute('value')}):null;
    R.taskPgKindLabels=pgSel?$$('option',pgSel).map(tx):null;
    R.taskPgKindHasOut=(R.taskPgKindOpts||[]).indexOf(OUT)>=0;
    R.taskBarDims=vdims().join(',');
    R.taskDimsNoKind=(vdims()||[]).indexOf('kind')<0;
    if(pgSel){
      pgSel.value=OUT;
      var ev=document.createEvent('Event');
      ev.initEvent('change',true,true);
      pgSel.dispatchEvent(ev);
      R.taskOutTitles=rowTitles();
      R.taskOutOk=only(R.taskOutTitles,['T1']);
      R.taskOutCount=toolCount();
    }
    R.taskPoolUnchanged=((api.data.settings.levelKinds)||[]).indexOf(OUT)<0;
    clearAllVf();
    restore(s);
    // ---- 恢复后候选回归（确认探针没把数据改脏）----
    R.poolAfterRestore=((A().data.settings.levelKinds)||[]).slice();
    R.poolRestored=J(R.poolAfterRestore)===J(R.poolSnapshot);
    return R;
  }

  window.__port26probe={
    structChecks:structChecks,
    barChecks:barChecks,
    applyChecks:applyChecks,
    isoChecks:isoChecks,
    clearChecks:clearChecks,
    sortChecks:sortChecks,
    emptyChecks:emptyChecks,
    pillChecks:pillChecks,
    kindOptsChecks:kindOptsChecks
  };
})();
